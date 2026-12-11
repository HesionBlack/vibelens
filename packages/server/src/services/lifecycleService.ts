import fs from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import {
  LIFECYCLE_STAGES_CATALOG,
  type AssertionDiff,
  type ConsoleLogEntry,
  type CreateDecisionInput,
  type CreateLifecycleEventInput,
  type CreateStepEvidenceInput,
  type DecisionCategory,
  type DecisionDetailDTO,
  type DecisionStatus,
  type DevTaskDTO,
  type EvidenceArtifactDTO,
  type HumanActionItemDTO,
  type LifecycleEventDTO,
  type LifecycleEventType,
  type LifecycleOverviewDTO,
  type LifecycleStageId,
  type LifecycleStageStateDTO,
  type LifecycleStageStatus,
  type LifecycleStepEvidenceDTO,
  type LinkedCaseEvidenceDTO,
  type ModuleDeliverySummaryDTO,
  type NetworkErrorEntry,
  type Priority,
  type ProjectDecisionDTO,
  type ReleaseReportDTO,
  type ResultStatus,
  type StageChecklistItem,
  type StepEvidenceEntityType,
  type StepEvidenceStatus,
  type TaskDetailDTO,
  type TaskOwnerType,
  type TaskStatus,
  type UpdateDevTaskInput,
  type UpdateLifecycleStageInput,
  type UpsertDevTaskInput,
  type VersionStatus,
} from '@vibelens/shared';
import type { PlatformService } from './platformService.js';
import type { ArtifactStorage } from '../storage/artifacts.js';
import type { SseBus } from '../events/sseBus.js';

type Row = Record<string, unknown>;

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

const STAGE_MAP = new Map(LIFECYCLE_STAGES_CATALOG.map((s) => [s.id, s]));

export class LifecycleService {
  constructor(
    private readonly db: DatabaseSync,
    private readonly platform: PlatformService,
    private readonly storage: ArtifactStorage,
    private readonly sse: SseBus,
  ) {}

  private resolveVersion(projectKey: string, versionName?: string): {
    projectId: number;
    versionId: number;
    versionName: string;
    status: VersionStatus;
    gitBranch: string;
    releaseNotes: string;
  } {
    const project = this.platform.getProjectByKey(projectKey);
    let row: Row | undefined;
    if (versionName) {
      row = this.db
        .prepare('SELECT * FROM release_versions WHERE project_id = ? AND version_name = ?')
        .get(project.id, versionName) as Row | undefined;
    } else {
      row = this.db
        .prepare('SELECT * FROM release_versions WHERE project_id = ? ORDER BY created_at DESC LIMIT 1')
        .get(project.id) as Row | undefined;
    }
    if (!row) {
      throw Object.assign(
        new Error(`Release version not found for project "${projectKey}"`),
        { statusCode: 404 },
      );
    }
    return {
      projectId: project.id,
      versionId: Number(row.id),
      versionName: String(row.version_name),
      status: String(row.status) as VersionStatus,
      gitBranch: String(row.git_branch ?? 'main'),
      releaseNotes: String(row.release_notes ?? ''),
    };
  }

  private resolveFeatureId(projectId: number, featureKey?: string | null): number | null {
    if (!featureKey || !featureKey.trim()) return null;
    const row = this.db
      .prepare('SELECT id FROM features WHERE project_id = ? AND feature_key = ?')
      .get(projectId, featureKey.trim()) as Row | undefined;
    if (row) return Number(row.id);
    // Auto-create feature stub if AI references a new featureKey
    const ins = this.db
      .prepare(
        `INSERT INTO features (project_id, feature_key, name, description, sort_order)
         VALUES (?, ?, ?, '', 0)`,
      )
      .run(projectId, featureKey.trim(), featureKey.trim());
    return Number(ins.lastInsertRowid);
  }

  private ensureStagesInitialized(versionId: number, projectKey: string, versionName: string): void {
    const existing = this.db
      .prepare('SELECT stage_id FROM version_lifecycle_stages WHERE release_version_id = ?')
      .all(versionId) as Array<{ stage_id: string }>;
    if (existing.length >= LIFECYCLE_STAGES_CATALOG.length) return;

    const existingSet = new Set(existing.map((r) => String(r.stage_id)));
    const ts = nowIso();

    // Smart initial inference for pre-existing projects/versions
    const features = this.platform.listFeatures(projectKey);
    const cases = this.platform.listCases(projectKey, { versionName });
    const runs = this.platform.listRuns(projectKey, versionName);
    const versionRow = this.db
      .prepare('SELECT status, release_notes FROM release_versions WHERE id = ?')
      .get(versionId) as Row | undefined;
    const isReleased = String(versionRow?.status ?? '') === 'released';
    const releaseNotes = String(versionRow?.release_notes ?? '');

    for (const meta of LIFECYCLE_STAGES_CATALOG) {
      if (existingSet.has(meta.id)) continue;

      let initStatus: LifecycleStageStatus = 'not_started';
      let initSummary = '';
      const checklist: StageChecklistItem[] = meta.defaultChecklist.map((c) => ({
        id: c.id,
        label: c.label,
        done: false,
        required: c.required,
        note: '',
      }));

      if (meta.id === 'ideation') {
        if (releaseNotes) initSummary = releaseNotes;
        if (features.length > 0 || cases.length > 0) {
          initStatus = isReleased ? 'completed' : 'in_progress';
          if (features.length > 0 && checklist[1]) checklist[1].done = true;
          if (releaseNotes && checklist[0]) checklist[0].done = true;
        }
      } else if (meta.id === 'design') {
        if (isReleased) initStatus = 'completed';
      } else if (meta.id === 'planning') {
        if (isReleased) initStatus = 'completed';
      } else if (meta.id === 'coding') {
        if (isReleased) initStatus = 'completed';
        else if (runs.length > 0) initStatus = 'in_progress';
      } else if (meta.id === 'verification') {
        if (isReleased) {
          initStatus = 'completed';
          checklist.forEach((c) => {
            c.done = true;
          });
        } else if (cases.length > 0 || runs.length > 0) {
          initStatus = 'in_progress';
          if (cases.length > 0 && checklist[0]) checklist[0].done = true;
          if (runs.length > 0 && checklist[1]) checklist[1].done = true;
        }
      } else if (meta.id === 'release') {
        if (isReleased) {
          initStatus = 'completed';
          checklist.forEach((c) => {
            c.done = true;
          });
        }
      }

      this.db
        .prepare(
          `INSERT OR IGNORE INTO version_lifecycle_stages (
            release_version_id, stage_id, status, summary, doc_ref, checklist_json, updated_by, updated_at
          ) VALUES (?, ?, ?, ?, '', ?, 'system', ?)`,
        )
        .run(versionId, meta.id, initStatus, initSummary, JSON.stringify(checklist), ts);
    }
  }

  recordEvent(
    projectKey: string,
    input: CreateLifecycleEventInput,
  ): LifecycleEventDTO {
    const ver = this.resolveVersion(projectKey, input.versionName);
    const ts = nowIso();
    const ins = this.db
      .prepare(
        `INSERT INTO lifecycle_events (
          project_id, release_version_id, event_type, stage_id, actor, title, detail, meta_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        ver.projectId,
        ver.versionId,
        input.eventType ?? 'note',
        input.stageId ?? 'coding',
        input.actor ?? 'human',
        input.title,
        input.detail ?? '',
        JSON.stringify(input.meta ?? {}),
        ts,
      );
    this.sse.publish({ type: 'project:changed', projectKey, versionName: ver.versionName });
    return {
      id: Number(ins.lastInsertRowid),
      projectId: ver.projectId,
      releaseVersionId: ver.versionId,
      versionName: ver.versionName,
      eventType: (input.eventType ?? 'note') as LifecycleEventType,
      stageId: (input.stageId ?? 'coding') as LifecycleStageId,
      actor: input.actor ?? 'human',
      title: input.title,
      detail: input.detail ?? '',
      meta: input.meta ?? {},
      createdAt: ts,
    };
  }

  listEvents(projectKey: string, versionName?: string, limit = 30): LifecycleEventDTO[] {
    const ver = this.resolveVersion(projectKey, versionName);
    const rows = this.db
      .prepare(
        `SELECT * FROM lifecycle_events
         WHERE release_version_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT ?`,
      )
      .all(ver.versionId, limit) as Row[];
    return rows.map((r) => ({
      id: Number(r.id),
      projectId: Number(r.project_id),
      releaseVersionId: Number(r.release_version_id),
      versionName: ver.versionName,
      eventType: String(r.event_type) as LifecycleEventType,
      stageId: String(r.stage_id) as LifecycleStageId,
      actor: String(r.actor ?? 'human'),
      title: String(r.title),
      detail: String(r.detail ?? ''),
      meta: safeJsonParse<Record<string, unknown>>(r.meta_json, {}),
      createdAt: String(r.created_at),
    }));
  }

  updateStage(
    projectKey: string,
    stageId: LifecycleStageId,
    input: UpdateLifecycleStageInput,
  ): LifecycleStageStateDTO {
    const meta = STAGE_MAP.get(stageId);
    if (!meta) {
      throw Object.assign(new Error(`Unknown lifecycle stage: ${stageId}`), { statusCode: 400 });
    }
    const ver = this.resolveVersion(projectKey, input.versionName);
    this.ensureStagesInitialized(ver.versionId, projectKey, ver.versionName);

    const existing = this.db
      .prepare(
        'SELECT * FROM version_lifecycle_stages WHERE release_version_id = ? AND stage_id = ?',
      )
      .get(ver.versionId, stageId) as Row;

    const nextStatus = (input.status ?? String(existing.status)) as LifecycleStageStatus;
    const nextSummary = input.summary !== undefined ? input.summary : String(existing.summary ?? '');
    const nextDocRef = input.docRef !== undefined ? input.docRef : String(existing.doc_ref ?? '');
    const nextChecklist =
      input.checklist !== undefined
        ? input.checklist
        : safeJsonParse<StageChecklistItem[]>(existing.checklist_json, []);
    const updatedBy = input.updatedBy ?? 'human';
    const ts = nowIso();

    this.db
      .prepare(
        `UPDATE version_lifecycle_stages
         SET status = ?, summary = ?, doc_ref = ?, checklist_json = ?, updated_by = ?, updated_at = ?
         WHERE release_version_id = ? AND stage_id = ?`,
      )
      .run(
        nextStatus,
        nextSummary,
        nextDocRef,
        JSON.stringify(nextChecklist),
        updatedBy,
        ts,
        ver.versionId,
        stageId,
      );

    if (input.status && input.status !== String(existing.status)) {
      const labelMap: Record<LifecycleStageStatus, string> = {
        not_started: '重置为未开始',
        in_progress: '开始推进',
        waiting_human: '提交人类确认',
        completed: '标记已完成',
      };
      this.recordEvent(projectKey, {
        versionName: ver.versionName,
        eventType: 'stage_updated',
        stageId,
        actor: updatedBy,
        title: `阶段「${meta.shortTitle}」${labelMap[nextStatus]}`,
        detail: nextSummary ? nextSummary.slice(0, 140) : meta.goal,
      });
    } else {
      this.sse.publish({ type: 'project:changed', projectKey, versionName: ver.versionName });
    }

    const overview = this.getLifecycleOverview(projectKey, ver.versionName);
    return overview.stages.find((s) => s.id === stageId)!;
  }

  // ==================== DEV TASKS ====================

  listTasks(
    projectKey: string,
    filters: {
      versionName?: string;
      status?: string;
      featureKey?: string;
      stageId?: string;
      search?: string;
    } = {},
  ): DevTaskDTO[] {
    const ver = this.resolveVersion(projectKey, filters.versionName);
    const rows = this.db
      .prepare(
        `SELECT t.*, f.feature_key, f.name AS feature_name
         FROM dev_tasks t
         LEFT JOIN features f ON f.id = t.feature_id
         WHERE t.release_version_id = ?
         ORDER BY t.sort_order ASC,
                  CASE t.priority WHEN 'P0' THEN 0 WHEN 'P1' THEN 1 WHEN 'P2' THEN 2 ELSE 3 END ASC,
                  t.id ASC`,
      )
      .all(ver.versionId) as Row[];

    let items: DevTaskDTO[] = rows.map((r) => ({
      id: Number(r.id),
      projectId: Number(r.project_id),
      releaseVersionId: Number(r.release_version_id),
      versionName: ver.versionName,
      taskKey: String(r.task_key),
      featureId: r.feature_id == null ? null : Number(r.feature_id),
      featureKey: r.feature_key == null ? null : String(r.feature_key),
      featureName: r.feature_name == null ? null : String(r.feature_name),
      stageId: String(r.stage_id) as LifecycleStageId,
      title: String(r.title),
      description: String(r.description ?? ''),
      acceptanceCriteria: String(r.acceptance_criteria ?? ''),
      status: String(r.status) as TaskStatus,
      priority: String(r.priority) as Priority,
      ownerType: String(r.owner_type) as TaskOwnerType,
      ownerName: String(r.owner_name ?? ''),
      commitSha: String(r.commit_sha ?? ''),
      linkedFiles: safeJsonParse<string[]>(r.linked_files_json, []),
      blockerReason: String(r.blocker_reason ?? ''),
      sortOrder: Number(r.sort_order ?? 0),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));

    if (filters.status) items = items.filter((t) => t.status === filters.status);
    if (filters.featureKey) items = items.filter((t) => t.featureKey === filters.featureKey);
    if (filters.stageId) items = items.filter((t) => t.stageId === filters.stageId);
    if (filters.search) {
      const q = filters.search.toLowerCase();
      items = items.filter(
        (t) =>
          t.taskKey.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          (t.featureName ?? '').toLowerCase().includes(q),
      );
    }
    return items;
  }

  upsertTasks(
    projectKey: string,
    tasks: UpsertDevTaskInput[],
    versionName?: string,
    actor = 'ai-agent',
  ): { created: number; updated: number; items: DevTaskDTO[] } {
    const ver = this.resolveVersion(projectKey, versionName);
    this.ensureStagesInitialized(ver.versionId, projectKey, ver.versionName);
    const ts = nowIso();
    let created = 0;
    let updated = 0;

    this.db.exec('BEGIN');
    try {
      for (const item of tasks) {
        const featureId = this.resolveFeatureId(ver.projectId, item.featureKey);
        const existing = this.db
          .prepare('SELECT id FROM dev_tasks WHERE release_version_id = ? AND task_key = ?')
          .get(ver.versionId, item.taskKey) as Row | undefined;

        if (!existing) {
          this.db
            .prepare(
              `INSERT INTO dev_tasks (
                project_id, release_version_id, feature_id, task_key, stage_id, title,
                description, acceptance_criteria, status, priority, owner_type, owner_name,
                commit_sha, linked_files_json, blocker_reason, sort_order, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              ver.projectId,
              ver.versionId,
              featureId,
              item.taskKey,
              item.stageId ?? 'coding',
              item.title,
              item.description ?? '',
              item.acceptanceCriteria ?? '',
              item.status ?? 'todo',
              item.priority ?? 'P1',
              item.ownerType ?? 'ai',
              item.ownerName ?? 'coding-agent',
              item.commitSha ?? '',
              JSON.stringify(item.linkedFiles ?? []),
              item.blockerReason ?? '',
              item.sortOrder ?? 0,
              ts,
              ts,
            );
          created += 1;
        } else {
          this.db
            .prepare(
              `UPDATE dev_tasks
               SET feature_id = ?, stage_id = ?, title = ?, description = ?, acceptance_criteria = ?,
                   status = ?, priority = ?, owner_type = ?, owner_name = ?, commit_sha = ?,
                   linked_files_json = ?, blocker_reason = ?, sort_order = ?, updated_at = ?
               WHERE id = ?`,
            )
            .run(
              featureId,
              item.stageId ?? 'coding',
              item.title,
              item.description ?? '',
              item.acceptanceCriteria ?? '',
              item.status ?? 'todo',
              item.priority ?? 'P1',
              item.ownerType ?? 'ai',
              item.ownerName ?? 'coding-agent',
              item.commitSha ?? '',
              JSON.stringify(item.linkedFiles ?? []),
              item.blockerReason ?? '',
              item.sortOrder ?? 0,
              ts,
              Number(existing.id),
            );
          updated += 1;
        }
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    this.recordEvent(projectKey, {
      versionName: ver.versionName,
      eventType: 'task_created',
      stageId: 'planning',
      actor,
      title: `同步 ${tasks.length} 条开发任务（新增 ${created} / 更新 ${updated}）`,
      detail: tasks
        .slice(0, 3)
        .map((t) => `${t.taskKey} ${t.title}`)
        .join('；'),
    });

    return {
      created,
      updated,
      items: this.listTasks(projectKey, { versionName: ver.versionName }),
    };
  }

  updateTask(
    projectKey: string,
    taskKey: string,
    input: UpdateDevTaskInput,
    versionName?: string,
  ): DevTaskDTO {
    const ver = this.resolveVersion(projectKey, versionName);
    const existing = this.db
      .prepare('SELECT * FROM dev_tasks WHERE release_version_id = ? AND task_key = ?')
      .get(ver.versionId, taskKey) as Row | undefined;
    if (!existing) {
      throw Object.assign(new Error(`Task not found: ${taskKey}`), { statusCode: 404 });
    }

    const nextFeatureId =
      input.featureKey !== undefined
        ? this.resolveFeatureId(ver.projectId, input.featureKey)
        : existing.feature_id == null
          ? null
          : Number(existing.feature_id);
    const nextStatus = (input.status ?? String(existing.status)) as TaskStatus;
    const ts = nowIso();

    this.db
      .prepare(
        `UPDATE dev_tasks
         SET feature_id = ?, stage_id = ?, title = ?, description = ?, acceptance_criteria = ?,
             status = ?, priority = ?, owner_type = ?, owner_name = ?, commit_sha = ?,
             linked_files_json = ?, blocker_reason = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        nextFeatureId,
        input.stageId ?? String(existing.stage_id),
        input.title ?? String(existing.title),
        input.description ?? String(existing.description ?? ''),
        input.acceptanceCriteria ?? String(existing.acceptance_criteria ?? ''),
        nextStatus,
        input.priority ?? String(existing.priority),
        input.ownerType ?? String(existing.owner_type),
        input.ownerName ?? String(existing.owner_name ?? ''),
        input.commitSha ?? String(existing.commit_sha ?? ''),
        input.linkedFiles !== undefined
          ? JSON.stringify(input.linkedFiles)
          : String(existing.linked_files_json ?? '[]'),
        input.blockerReason ?? String(existing.blocker_reason ?? ''),
        ts,
        Number(existing.id),
      );

    if (input.status && input.status !== String(existing.status)) {
      const statusLabel: Record<TaskStatus, string> = {
        todo: '待办',
        in_progress: 'AI 开发中',
        in_review: '待人工验收',
        done: '已完成',
        blocked: '阻塞',
      };
      this.recordEvent(projectKey, {
        versionName: ver.versionName,
        eventType: 'task_updated',
        stageId: (input.stageId ?? String(existing.stage_id)) as LifecycleStageId,
        actor: input.actor ?? 'human',
        title: `任务 ${taskKey} 状态变更为「${statusLabel[nextStatus]}」`,
        detail: `${input.title ?? String(existing.title)}${input.commitSha ? ` (Commit ${input.commitSha})` : ''}`,
      });
    } else {
      this.sse.publish({ type: 'project:changed', projectKey, versionName: ver.versionName });
    }

    return this.listTasks(projectKey, { versionName: ver.versionName }).find(
      (t) => t.taskKey === taskKey,
    )!;
  }

  deleteTask(projectKey: string, taskKey: string, versionName?: string): void {
    const ver = this.resolveVersion(projectKey, versionName);
    this.db
      .prepare('DELETE FROM dev_tasks WHERE release_version_id = ? AND task_key = ?')
      .run(ver.versionId, taskKey);
    this.sse.publish({ type: 'project:changed', projectKey, versionName: ver.versionName });
  }

  // ==================== DECISIONS & HUMAN CHECKPOINTS ====================

  listDecisions(
    projectKey: string,
    filters: { versionName?: string; status?: string } = {},
  ): ProjectDecisionDTO[] {
    const ver = this.resolveVersion(projectKey, filters.versionName);
    const rows = this.db
      .prepare(
        `SELECT d.*, f.feature_key, f.name AS feature_name
         FROM project_decisions d
         LEFT JOIN features f ON f.id = d.feature_id
         WHERE d.release_version_id = ?
         ORDER BY CASE d.status WHEN 'pending' THEN 0 ELSE 1 END ASC, d.created_at DESC, d.id DESC`,
      )
      .all(ver.versionId) as Row[];

    let items: ProjectDecisionDTO[] = rows.map((r) => ({
      id: Number(r.id),
      projectId: Number(r.project_id),
      releaseVersionId: Number(r.release_version_id),
      versionName: ver.versionName,
      decisionKey: String(r.decision_key),
      stageId: String(r.stage_id) as LifecycleStageId,
      featureKey: r.feature_key == null ? null : String(r.feature_key),
      featureName: r.feature_name == null ? null : String(r.feature_name),
      category: String(r.category) as DecisionCategory,
      title: String(r.title),
      context: String(r.context ?? ''),
      options: safeJsonParse<string[]>(r.options_json, []),
      recommendation: String(r.recommendation ?? ''),
      status: String(r.status) as DecisionStatus,
      resolution: String(r.resolution ?? ''),
      createdBy: String(r.created_by ?? 'ai-agent'),
      decidedBy: String(r.decided_by ?? ''),
      createdAt: String(r.created_at),
      decidedAt: r.decided_at == null ? null : String(r.decided_at),
    }));

    if (filters.status) items = items.filter((d) => d.status === filters.status);
    return items;
  }

  createDecision(projectKey: string, input: CreateDecisionInput): ProjectDecisionDTO {
    const ver = this.resolveVersion(projectKey, input.versionName);
    const featureId = this.resolveFeatureId(ver.projectId, input.featureKey);
    const countRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM project_decisions WHERE release_version_id = ?')
      .get(ver.versionId) as Row;
    const nextIdx = Number(countRow.cnt ?? 0) + 1;
    const decisionKey =
      input.decisionKey?.trim().toUpperCase() || `DEC-${String(nextIdx).padStart(2, '0')}`;
    const ts = nowIso();

    this.db
      .prepare(
        `INSERT INTO project_decisions (
          project_id, release_version_id, feature_id, decision_key, stage_id, category,
          title, context, options_json, recommendation, status, resolution, created_by, decided_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', ?, '', ?)`,
      )
      .run(
        ver.projectId,
        ver.versionId,
        featureId,
        decisionKey,
        input.stageId ?? 'design',
        input.category ?? 'requirement',
        input.title,
        input.context ?? '',
        JSON.stringify(input.options ?? []),
        input.recommendation ?? '',
        input.createdBy ?? 'ai-agent',
        ts,
      );

    this.recordEvent(projectKey, {
      versionName: ver.versionName,
      eventType: 'decision_created',
      stageId: (input.stageId ?? 'design') as LifecycleStageId,
      actor: input.createdBy ?? 'ai-agent',
      title: `发起待拍板决策 ${decisionKey}：${input.title}`,
      detail: input.recommendation || (input.context ?? '').slice(0, 140),
    });

    return this.listDecisions(projectKey, { versionName: ver.versionName }).find(
      (d) => d.decisionKey === decisionKey,
    )!;
  }

  resolveDecision(
    projectKey: string,
    decisionKey: string,
    input: { status: DecisionStatus; resolution?: string; decidedBy?: string },
    versionName?: string,
  ): ProjectDecisionDTO {
    const ver = this.resolveVersion(projectKey, versionName);
    const existing = this.db
      .prepare(
        'SELECT * FROM project_decisions WHERE release_version_id = ? AND decision_key = ?',
      )
      .get(ver.versionId, decisionKey) as Row | undefined;
    if (!existing) {
      throw Object.assign(new Error(`Decision not found: ${decisionKey}`), { statusCode: 404 });
    }
    const ts = nowIso();
    const decidedBy = input.decidedBy ?? 'human';
    const resolution = input.resolution ?? '';

    this.db
      .prepare(
        `UPDATE project_decisions
         SET status = ?, resolution = ?, decided_by = ?, decided_at = ?
         WHERE id = ?`,
      )
      .run(input.status, resolution, decidedBy, ts, Number(existing.id));

    this.recordEvent(projectKey, {
      versionName: ver.versionName,
      eventType: 'decision_resolved',
      stageId: String(existing.stage_id) as LifecycleStageId,
      actor: decidedBy,
      title: `决策 ${decisionKey} 已${input.status === 'approved' ? '批准' : input.status === 'rejected' ? '驳回' : '更新'}`,
      detail: resolution || String(existing.title),
    });

    return this.listDecisions(projectKey, { versionName: ver.versionName }).find(
      (d) => d.decisionKey === decisionKey,
    )!;
  }

  // ==================== LIFECYCLE OVERVIEW & MODULE DELIVERY ====================

  getLifecycleOverview(projectKey: string, versionName?: string): LifecycleOverviewDTO {
    const project = this.platform.getProjectByKey(projectKey);
    const ver = this.resolveVersion(projectKey, versionName);
    this.ensureStagesInitialized(ver.versionId, projectKey, ver.versionName);

    const stageRows = this.db
      .prepare('SELECT * FROM version_lifecycle_stages WHERE release_version_id = ?')
      .all(ver.versionId) as Row[];
    const stageRowMap = new Map(stageRows.map((r) => [String(r.stage_id), r]));

    const features = this.platform.listFeatures(projectKey);
    const tasks = this.listTasks(projectKey, { versionName: ver.versionName });
    const decisions = this.listDecisions(projectKey, { versionName: ver.versionName });
    const cases = this.platform.listCases(projectKey, { versionName: ver.versionName });
    const coverage = this.platform.getMethodologyCoverage(projectKey, ver.versionName);
    const testStats = this.platform.getVersionEffectiveStats(ver.projectId, ver.versionId);
    const gate = this.platform.evaluateQualityGate(projectKey, ver.versionName);
    const clusters = this.platform.listFailureClusters(projectKey, ver.versionName);
    const recentEvents = this.listEvents(projectKey, ver.versionName, 20);

    const taskStats = {
      total: tasks.length,
      todo: tasks.filter((t) => t.status === 'todo').length,
      inProgress: tasks.filter((t) => t.status === 'in_progress').length,
      inReview: tasks.filter((t) => t.status === 'in_review').length,
      done: tasks.filter((t) => t.status === 'done').length,
      blocked: tasks.filter((t) => t.status === 'blocked').length,
      completionRate:
        tasks.length === 0 ? 0 : Math.round((tasks.filter((t) => t.status === 'done').length / tasks.length) * 100),
    };

    const pendingDecisions = decisions.filter((d) => d.status === 'pending');
    const decisionStats = {
      total: decisions.length,
      pending: pendingDecisions.length,
      approved: decisions.filter((d) => d.status === 'approved').length,
      rejected: decisions.filter((d) => d.status === 'rejected').length,
    };

    // Build live hint per stage so humans see real-time telemetry directly on the 6-stage pipeline
    const liveHints: Record<LifecycleStageId, string> = {
      ideation:
        features.length > 0
          ? `已定义 ${features.length} 个功能模块${ver.releaseNotes ? ' · 已填写版本说明' : ''}`
          : '尚未拆解功能模块，建议先定界需求',
      design:
        decisions.filter((d) => d.stageId === 'design').length > 0
          ? `已记录 ${decisions.filter((d) => d.stageId === 'design').length} 条架构/设计决策`
          : '可记录技术选型、数据模型与交互方案',
      planning:
        tasks.length > 0
          ? `已拆解 ${tasks.length} 条任务（P0 共 ${tasks.filter((t) => t.priority === 'P0').length} 条）`
          : '尚未拆解开发任务，可用场景提示词一键拆解',
      coding:
        tasks.length > 0
          ? `任务完成 ${taskStats.done}/${taskStats.total}（${taskStats.completionRate}%）${taskStats.blocked > 0 ? ` · ${taskStats.blocked} 条阻塞` : ''}`
          : '等待 AI 或开发者开始编码并上报进度',
      verification:
        testStats.plannedTotal > 0
          ? testStats.runCount > 0
            ? `已执行 ${testStats.runCount} 轮 · 通过率 ${testStats.overallPassRate}% · 门禁${gate.passed ? '通过' : '未通过'}`
            : `已入库 ${testStats.plannedTotal} 条用例，待首次执行上报`
          : '尚未生成测试用例，建议按方法论生成',
      release:
        ver.status === 'released'
          ? '本版本已正式发布'
          : gate.passed && pendingDecisions.length === 0
            ? '质量门禁已通过，具备人类验收发布条件'
            : '待完成前置验证与门禁核验后发布',
    };

    const stages: LifecycleStageStateDTO[] = LIFECYCLE_STAGES_CATALOG.map((meta) => {
      const row = stageRowMap.get(meta.id);
      const checklist = safeJsonParse<StageChecklistItem[]>(
        row?.checklist_json,
        meta.defaultChecklist.map((c) => ({ ...c, done: false, note: '' })),
      );
      const checklistDone = checklist.filter((c) => c.done).length;
      return {
        id: meta.id,
        order: meta.order,
        title: meta.title,
        shortTitle: meta.shortTitle,
        englishName: meta.englishName,
        goal: meta.goal,
        humanRole: meta.humanRole,
        aiRole: meta.aiRole,
        deliverables: meta.deliverables,
        recommendedPromptId: meta.recommendedPromptId,
        status: (row ? String(row.status) : 'not_started') as LifecycleStageStatus,
        summary: row ? String(row.summary ?? '') : '',
        docRef: row ? String(row.doc_ref ?? '') : '',
        checklist,
        checklistDone,
        checklistTotal: checklist.length,
        liveHint: liveHints[meta.id],
        updatedBy: row ? String(row.updated_by ?? 'system') : 'system',
        updatedAt: row ? String(row.updated_at ?? nowIso()) : nowIso(),
      };
    });

    // Determine active current stage
    const activeStage =
      stages.find((s) => s.status === 'waiting_human') ??
      stages.find((s) => s.status === 'in_progress') ??
      stages.find((s) => s.status === 'not_started') ??
      stages[stages.length - 1];

    // Overall weighted progress across 6 stages
    const stageScoreSum = stages.reduce((acc, s) => {
      if (s.status === 'completed') return acc + 100;
      if (s.status === 'waiting_human') return acc + 80;
      if (s.status === 'in_progress') {
        const chk = s.checklistTotal > 0 ? Math.round((s.checklistDone / s.checklistTotal) * 70) : 35;
        return acc + Math.max(25, chk);
      }
      return acc;
    }, 0);
    const overallProgress = Math.round(stageScoreSum / stages.length);

    // Unified Human Action Center
    const humanActionItems: HumanActionItemDTO[] = [];
    for (const dec of pendingDecisions.slice(0, 4)) {
      humanActionItems.push({
        id: `dec-${dec.decisionKey}`,
        kind: 'decision',
        severity: dec.category === 'conflict' || dec.category === 'risk' ? 'high' : 'medium',
        title: `待拍板决策 [${dec.decisionKey}]：${dec.title}`,
        detail: dec.recommendation ? `AI 建议：${dec.recommendation}` : dec.context.slice(0, 100),
        targetPath: '/tasks?tab=decisions',
        actionLabel: '去拍板',
        refKey: dec.decisionKey,
      });
    }
    for (const bt of tasks.filter((t) => t.status === 'blocked').slice(0, 3)) {
      humanActionItems.push({
        id: `blk-${bt.taskKey}`,
        kind: 'task_blocked',
        severity: 'high',
        title: `阻塞任务 [${bt.taskKey}]：${bt.title}`,
        detail: bt.blockerReason || '任务标记为阻塞，等待人类介入解除',
        targetPath: '/tasks',
        actionLabel: '查看阻塞',
        refKey: bt.taskKey,
      });
    }
    for (const rt of tasks.filter((t) => t.status === 'in_review').slice(0, 3)) {
      humanActionItems.push({
        id: `rev-${rt.taskKey}`,
        kind: 'task_review',
        severity: 'medium',
        title: `待验收任务 [${rt.taskKey}]：${rt.title}`,
        detail: rt.acceptanceCriteria || 'AI 已提交实现，等待人类确认完成',
        targetPath: '/tasks',
        actionLabel: '去验收',
        refKey: rt.taskKey,
      });
    }
    const untriagedClusters = clusters.filter((c) => c.triageStatus === 'untriaged');
    if (untriagedClusters.length > 0) {
      humanActionItems.push({
        id: 'triage-pending',
        kind: 'failure_triage',
        severity: 'high',
        title: `有 ${untriagedClusters.length} 个测试失败聚类待人工裁决`,
        detail: `示例报错：${untriagedClusters[0].sampleErrorMessage.slice(0, 90)}`,
        targetPath: '/triage',
        actionLabel: '去诊断裁决',
      });
    }
    const needsHumanCases = cases.filter((c) => c.reviewStatus === 'needs_human');
    if (needsHumanCases.length > 0) {
      humanActionItems.push({
        id: 'cases-review',
        kind: 'case_review',
        severity: 'medium',
        title: `有 ${needsHumanCases.length} 条高风险 / P0 测试用例待人工复核`,
        detail: '其余中低风险用例可由 AI 自动审校放行，只需确认关键断言。',
        targetPath: '/cases?view=all',
        actionLabel: '去复核用例',
      });
    }
    if (humanActionItems.length === 0 && gate.passed && ver.status !== 'released') {
      humanActionItems.push({
        id: 'ready-release',
        kind: 'release_ready',
        severity: 'info',
        title: `版本 ${ver.versionName} 各项门禁已就绪，可进入人类最终验收发布`,
        detail: '前往发布与验收中心查看一页式交付报告并确认发布。',
        targetPath: '/release',
        actionLabel: '去验收发布',
      });
    }

    // Per-module unified delivery summary (Tasks + Test Cases + Methodology Coverage)
    const covByFeat = new Map(coverage.features.map((f) => [f.featureKey, f]));
    const moduleDelivery: ModuleDeliverySummaryDTO[] = features.map((f) => {
      const fTasks = tasks.filter((t) => t.featureKey === f.featureKey);
      const fCases = cases.filter(
        (c) => c.featureKey === f.featureKey && c.scopeRole !== 'deprecated',
      );
      const tasksTotal = fTasks.length;
      const tasksDone = fTasks.filter((t) => t.status === 'done').length;
      const tasksInProgress = fTasks.filter(
        (t) => t.status === 'in_progress' || t.status === 'in_review',
      ).length;
      const tasksBlocked = fTasks.filter((t) => t.status === 'blocked').length;

      const casesTotal = fCases.length;
      const casesPassed = fCases.filter((c) => c.effectiveStatus === 'passed').length;
      const casesFailed = fCases.filter(
        (c) => c.effectiveStatus === 'failed' || c.effectiveStatus === 'blocked',
      ).length;
      const casesUntested = fCases.filter(
        (c) => !c.effectiveStatus || c.effectiveStatus === 'untested',
      ).length;
      const executed = casesPassed + casesFailed;
      const passRate = executed > 0 ? Math.round((casesPassed / executed) * 100) : null;
      const fCov = covByFeat.get(f.featureKey);

      let readiness: ModuleDeliverySummaryDTO['readiness'] = 'not_started';
      if (tasksBlocked > 0 || casesFailed > 0) {
        readiness = 'at_risk';
      } else if (
        (tasksTotal === 0 || tasksDone === tasksTotal) &&
        casesTotal > 0 &&
        casesPassed === casesTotal
      ) {
        readiness = 'ready';
      } else if (tasksTotal > 0 || casesTotal > 0) {
        readiness = 'in_progress';
      }

      return {
        featureKey: f.featureKey,
        featureName: f.name,
        description: f.description,
        tasksTotal,
        tasksDone,
        tasksInProgress,
        tasksBlocked,
        casesTotal,
        casesPassed,
        casesFailed,
        casesUntested,
        passRate,
        coverageRate: fCov?.coverageRate ?? 0,
        groundedRate: fCov?.groundedRate ?? 0,
        readiness,
      };
    });

    // Smart Next Best Action guidance
    const nextGuidance = this.computeNextGuidance({
      activeStage,
      tasks,
      testStats,
      gatePassed: gate.passed,
      pendingDecisionsCount: pendingDecisions.length,
      versionStatus: ver.status,
    });

    return {
      project,
      versionName: ver.versionName,
      versionStatus: ver.status,
      gitBranch: ver.gitBranch,
      releaseNotes: ver.releaseNotes,
      currentStageId: activeStage.id,
      overallProgress,
      stages,
      taskStats,
      decisionStats,
      testStats,
      gatePassed: gate.passed,
      pendingDecisions,
      humanActionItems,
      moduleDelivery,
      recentEvents,
      nextGuidance,
    };
  }

  private computeNextGuidance(params: {
    activeStage: LifecycleStageStateDTO;
    tasks: DevTaskDTO[];
    testStats: LifecycleOverviewDTO['testStats'];
    gatePassed: boolean;
    pendingDecisionsCount: number;
    versionStatus: VersionStatus;
  }): LifecycleOverviewDTO['nextGuidance'] {
    if (params.pendingDecisionsCount > 0) {
      return {
        stageId: params.activeStage.id,
        headline: `先拍板 ${params.pendingDecisionsCount} 项待确认决策，消除 AI 开发歧义`,
        detail: 'AI 已将需求或架构取舍整理为决策卡，人类拍板后 AI 即可按确定方向继续执行。',
        recommendedPromptId: params.activeStage.recommendedPromptId,
        primaryCtaLabel: '去拍板决策',
        primaryCtaPath: '/tasks?tab=decisions',
      };
    }
    if (params.activeStage.id === 'verification') {
      if (params.testStats.plannedTotal === 0) {
        return {
          stageId: 'verification',
          headline: '按测试方法论生成带需求锚点的测试用例并入库',
          detail: '复制「场景 1」提示词给 AI，先输出覆盖矩阵与歧义清单，再通过 CLI 入库。',
          recommendedPromptId: 'gen-cases',
          primaryCtaLabel: '去测试用例库',
          primaryCtaPath: '/cases',
        };
      }
      if (params.testStats.runCount === 0) {
        return {
          stageId: 'verification',
          headline: `已入库 ${params.testStats.plannedTotal} 条用例，运行自动化测试并上报首份证据`,
          detail: '复制「场景 3」提示词让 AI 跑完测试并执行 vibelens ingest，即可点亮质量大盘与截图证据链。',
          recommendedPromptId: 'report',
          primaryCtaLabel: '查看 AI 接入指引',
          primaryCtaPath: '/integrations',
        };
      }
      if (!params.gatePassed) {
        return {
          stageId: 'verification',
          headline: '存在失败或未过门禁项，启动 AI Fix Packet 自动修复闭环',
          detail: '前往「AI 诊断与修复」查看失败聚类与护栏，一键复制 Fix Packet 给 AI 修复并局部重跑。',
          recommendedPromptId: 'fix-loop',
          primaryCtaLabel: '去诊断修复',
          primaryCtaPath: '/triage',
        };
      }
    }
    if (params.activeStage.id === 'release' || (params.gatePassed && params.versionStatus !== 'released')) {
      return {
        stageId: 'release',
        headline: '审阅一页式版本交付验收报告，确认后正式发布',
        detail: '核对模块任务完成度、测试门禁与更新日志，点击正式发布或切出下一迭代版本。',
        recommendedPromptId: 'stage-release',
        primaryCtaLabel: '前往验收发布',
        primaryCtaPath: '/release',
      };
    }

    const ctaByStage: Record<LifecycleStageId, { label: string; path: string }> = {
      ideation: { label: '管理模块与需求', path: '/cases' },
      design: { label: '查看架构决策', path: '/tasks?tab=decisions' },
      planning: { label: '打开任务看板', path: '/tasks' },
      coding: { label: '跟踪编码任务', path: '/tasks' },
      verification: { label: '进入测试验证', path: '/quality' },
      release: { label: '进入发布验收', path: '/release' },
    };
    const cta = ctaByStage[params.activeStage.id];
    return {
      stageId: params.activeStage.id,
      headline: `当前处于「${params.activeStage.shortTitle}」阶段：${params.activeStage.title}`,
      detail: params.activeStage.goal,
      recommendedPromptId: params.activeStage.recommendedPromptId,
      primaryCtaLabel: cta.label,
      primaryCtaPath: cta.path,
    };
  }

  // ==================== HUMAN-READABLE RELEASE REPORT ====================

  getReleaseReport(projectKey: string, versionName?: string): ReleaseReportDTO {
    const overview = this.getLifecycleOverview(projectKey, versionName);
    const gate = this.platform.evaluateQualityGate(projectKey, overview.versionName);
    const allTasks = this.listTasks(projectKey, { versionName: overview.versionName });
    const allDecisions = this.listDecisions(projectKey, { versionName: overview.versionName });

    const completedTasks = allTasks.filter((t) => t.status === 'done');
    const resolvedDecisions = allDecisions.filter((d) => d.status !== 'pending');
    const stagesCompleted = overview.stages.filter((s) => s.status === 'completed').length;

    const blockers: string[] = [];
    if (overview.decisionStats.pending > 0) {
      blockers.push(`仍有 ${overview.decisionStats.pending} 项待人类拍板的决策未处理`);
    }
    if (overview.taskStats.blocked > 0) {
      blockers.push(`仍有 ${overview.taskStats.blocked} 条阻塞状态的开发任务`);
    }
    const openP0Tasks = allTasks.filter((t) => t.priority === 'P0' && t.status !== 'done');
    if (openP0Tasks.length > 0) {
      blockers.push(`仍有 ${openP0Tasks.length} 条 P0 核心任务未完成`);
    }
    if (!gate.passed) {
      const failedChecks = gate.checks.filter((c) => !c.passed).map((c) => c.name);
      blockers.push(`测试质量门禁未通过（${failedChecks.join('、')}）`);
    }

    const readyToRelease = blockers.length === 0;
    const generatedAt = nowIso();

    const mdLines: string[] = [];
    mdLines.push(`# ${overview.project.name} · ${overview.versionName} 交付验收报告`);
    mdLines.push('');
    mdLines.push(`- **生成时间**：${generatedAt}`);
    mdLines.push(`- **分支**：\`${overview.gitBranch}\` | **版本状态**：\`${overview.versionStatus}\``);
    mdLines.push(`- **发布就绪判定**：${readyToRelease ? '✅ 满足交付条件（Ready to Release）' : '⚠️ 存在阻塞项，需处理后再发布'}`);
    mdLines.push('');
    if (overview.releaseNotes) {
      mdLines.push('## 版本说明（Release Notes）');
      mdLines.push(overview.releaseNotes);
      mdLines.push('');
    }
    mdLines.push('## 一、全生命周期进度总览');
    for (const s of overview.stages) {
      const icon = s.status === 'completed' ? '✅' : s.status === 'in_progress' ? '🔄' : s.status === 'waiting_human' ? '⏳' : '⬜';
      mdLines.push(`- ${icon} **0${s.order} ${s.shortTitle}**（${s.checklistDone}/${s.checklistTotal}）— ${s.liveHint}`);
      if (s.summary) {
        mdLines.push(`  > ${s.summary.replace(/\n+/g, ' ')}`);
      }
    }
    mdLines.push('');
    mdLines.push('## 二、功能模块交付矩阵');
    mdLines.push('| 功能模块 | 开发任务 | 测试用例 | 通过率 | 方法论覆盖 | 需求锚定 | 状态 |');
    mdLines.push('| :--- | :---: | :---: | :---: | :---: | :---: | :---: |');
    for (const m of overview.moduleDelivery) {
      const statusTxt =
        m.readiness === 'ready'
          ? '✅ 就绪'
          : m.readiness === 'at_risk'
            ? '🔴 有风险'
            : m.readiness === 'in_progress'
              ? '🔵 推进中'
              : '⬜ 未开始';
      mdLines.push(
        `| ${m.featureName} (\`${m.featureKey}\`) | ${m.tasksDone}/${m.tasksTotal} | ${m.casesPassed}/${m.casesTotal} | ${m.passRate !== null ? `${m.passRate}%` : '—'} | ${m.coverageRate}% | ${m.groundedRate}% | ${statusTxt} |`,
      );
    }
    mdLines.push('');
    mdLines.push('## 三、测试质量门禁');
    for (const chk of gate.checks) {
      mdLines.push(`- ${chk.passed ? '✅' : '❌'} **${chk.name}**：实际 \`${chk.actual}\`（要求 ${chk.threshold}）`);
    }
    if (completedTasks.length > 0) {
      mdLines.push('');
      mdLines.push(`## 四、已完成开发任务（${completedTasks.length}/${allTasks.length}）`);
      for (const t of completedTasks) {
        mdLines.push(
          `- **[${t.taskKey}]** ${t.title}${t.featureName ? `（${t.featureName}）` : ''}${t.commitSha ? ` · \`${t.commitSha}\`` : ''}`,
        );
      }
    }
    if (resolvedDecisions.length > 0) {
      mdLines.push('');
      mdLines.push(`## 五、已拍板关键决策（${resolvedDecisions.length}）`);
      for (const d of resolvedDecisions) {
        mdLines.push(`- **[${d.decisionKey}] ${d.title}**（${d.status}）：${d.resolution || d.recommendation || '已确认'}`);
      }
    }
    if (blockers.length > 0) {
      mdLines.push('');
      mdLines.push('## 当前阻塞项');
      for (const b of blockers) {
        mdLines.push(`- ⚠️ ${b}`);
      }
    }

    return {
      generatedAt,
      project: overview.project,
      versionName: overview.versionName,
      versionStatus: overview.versionStatus,
      releaseNotes: overview.releaseNotes,
      readyToRelease,
      blockers,
      stagesCompleted,
      stagesTotal: overview.stages.length,
      taskStats: overview.taskStats,
      decisionStats: overview.decisionStats,
      gate,
      moduleDelivery: overview.moduleDelivery,
      resolvedDecisions,
      completedTasks,
      markdown: mdLines.join('\n'),
    };
  }

  // ==================== STEP EVIDENCES & RICH TASK / DECISION DETAIL ====================

  listStepEvidences(
    projectKey: string,
    entityType: StepEvidenceEntityType,
    entityKey: string,
    versionName?: string,
  ): LifecycleStepEvidenceDTO[] {
    const ver = this.resolveVersion(projectKey, versionName);
    const rows = this.db
      .prepare(
        `SELECT * FROM lifecycle_step_evidences
         WHERE release_version_id = ? AND entity_type = ? AND entity_key = ?
         ORDER BY step_index ASC, id ASC`,
      )
      .all(ver.versionId, entityType, entityKey) as Row[];

    return rows.map((r) => ({
      id: Number(r.id),
      projectId: Number(r.project_id),
      releaseVersionId: Number(r.release_version_id),
      versionName: ver.versionName,
      entityType: String(r.entity_type) as StepEvidenceEntityType,
      entityKey: String(r.entity_key),
      stepIndex: Number(r.step_index ?? 1),
      title: String(r.title),
      status: String(r.status) as StepEvidenceStatus,
      logText: String(r.log_text ?? ''),
      screenshotPath: String(r.screenshot_path ?? ''),
      screenshotUrl: String(r.screenshot_url ?? ''),
      mimeType: String(r.mime_type ?? 'image/png'),
      actor: String(r.actor ?? 'ai-agent'),
      createdAt: String(r.created_at),
    }));
  }

  addStepEvidence(
    projectKey: string,
    entityType: StepEvidenceEntityType,
    entityKey: string,
    input: CreateStepEvidenceInput,
  ): LifecycleStepEvidenceDTO {
    const ver = this.resolveVersion(projectKey, input.versionName);
    let stepIndex = input.stepIndex;
    if (!stepIndex) {
      const maxRow = this.db
        .prepare(
          `SELECT COALESCE(MAX(step_index), 0) AS max_idx
           FROM lifecycle_step_evidences
           WHERE release_version_id = ? AND entity_type = ? AND entity_key = ?`,
        )
        .get(ver.versionId, entityType, entityKey) as Row;
      stepIndex = Number(maxRow.max_idx ?? 0) + 1;
    }

    let screenshotPath = '';
    let screenshotUrl = '';
    if (input.screenshotBase64 && input.screenshotBase64.trim()) {
      const extFromMime = (() => {
        const m = (input.mimeType ?? 'image/png').toLowerCase();
        if (m === 'image/gif') return 'gif';
        if (m === 'image/jpeg' || m === 'image/jpg') return 'jpg';
        if (m === 'image/webp') return 'webp';
        if (m === 'image/svg+xml') return 'svg';
        if (m === 'video/webm') return 'webm';
        if (m === 'video/mp4') return 'mp4';
        return 'png';
      })();
      const saved = this.storage.saveScopedBase64({
        projectKey,
        scope: `${entityType}-${entityKey}`,
        fileName: input.fileName || `step-${stepIndex}.${extFromMime}`,
        contentBase64: input.screenshotBase64,
      });
      screenshotPath = saved.filePath;
      screenshotUrl = saved.url;
    }

    const ts = nowIso();
    const ins = this.db
      .prepare(
        `INSERT INTO lifecycle_step_evidences (
          project_id, release_version_id, entity_type, entity_key, step_index,
          title, status, log_text, screenshot_path, screenshot_url, mime_type, actor, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        ver.projectId,
        ver.versionId,
        entityType,
        entityKey,
        stepIndex,
        input.title,
        input.status ?? 'passed',
        input.logText ?? '',
        screenshotPath,
        screenshotUrl,
        input.mimeType ?? 'image/png',
        input.actor ?? 'ai-agent',
        ts,
      );

    this.sse.publish({ type: 'project:changed', projectKey, versionName: ver.versionName });
    return {
      id: Number(ins.lastInsertRowid),
      projectId: ver.projectId,
      releaseVersionId: ver.versionId,
      versionName: ver.versionName,
      entityType,
      entityKey,
      stepIndex,
      title: input.title,
      status: (input.status ?? 'passed') as StepEvidenceStatus,
      logText: input.logText ?? '',
      screenshotPath,
      screenshotUrl,
      mimeType: input.mimeType ?? 'image/png',
      actor: input.actor ?? 'ai-agent',
      createdAt: ts,
    };
  }

  deleteStepEvidence(evidenceId: number): void {
    const row = this.db
      .prepare('SELECT screenshot_path FROM lifecycle_step_evidences WHERE id = ?')
      .get(evidenceId) as Row | undefined;
    if (!row) {
      throw Object.assign(new Error(`Evidence not found: ${evidenceId}`), { statusCode: 404 });
    }
    this.db.prepare('DELETE FROM lifecycle_step_evidences WHERE id = ?').run(evidenceId);
    const filePath = String(row.screenshot_path ?? '');
    if (filePath) {
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch {
        // Ignore best-effort delete error
      }
    }
    this.sse.publish({ type: 'project:changed' });
  }

  private buildLinkedCasesEvidence(
    projectKey: string,
    versionId: number,
    versionName: string,
    featureKey?: string | null,
  ): LinkedCaseEvidenceDTO[] {
    const cases = this.platform.listCases(projectKey, {
      versionName,
      featureKey: featureKey || undefined,
    });
    if (cases.length === 0) return [];

    // Latest effective test_results row per case_id in this release_version
    const latestResultRows = this.db
      .prepare(
        `WITH ranked AS (
           SELECT tr.*, r.round_no,
                  ROW_NUMBER() OVER (PARTITION BY tr.case_id ORDER BY r.started_at DESC, tr.id DESC) AS rn
           FROM test_results tr
           JOIN test_runs r ON r.id = tr.run_id
           WHERE r.release_version_id = ?
         )
         SELECT * FROM ranked WHERE rn = 1`,
      )
      .all(versionId) as Row[];

    const resultByCaseId = new Map<number, Row>();
    const resultIds: number[] = [];
    for (const r of latestResultRows) {
      resultByCaseId.set(Number(r.case_id), r);
      resultIds.push(Number(r.id));
    }

    const artifactsByResultId = new Map<number, EvidenceArtifactDTO[]>();
    if (resultIds.length > 0) {
      const placeholders = resultIds.map(() => '?').join(',');
      const artRows = this.db
        .prepare(
          `SELECT * FROM evidence_artifacts WHERE result_id IN (${placeholders}) ORDER BY step_index ASC, id ASC`,
        )
        .all(...resultIds) as Row[];
      for (const a of artRows) {
        const rid = Number(a.result_id);
        const list = artifactsByResultId.get(rid) ?? [];
        list.push({
          id: Number(a.id),
          resultId: rid,
          kind: String(a.kind) as EvidenceArtifactDTO['kind'],
          label: String(a.label ?? ''),
          stepIndex: a.step_index == null ? null : Number(a.step_index),
          filePath: String(a.file_path ?? ''),
          url: String(a.url ?? ''),
          mimeType: String(a.mime_type ?? 'image/png'),
          sizeBytes: Number(a.size_bytes ?? 0),
          meta: safeJsonParse<Record<string, unknown>>(a.meta_json, {}),
        });
        artifactsByResultId.set(rid, list);
      }
    }

    return cases
      .filter((c) => c.scopeRole !== 'deprecated')
      .map((c) => {
        const res = resultByCaseId.get(c.id);
        const resId = res ? Number(res.id) : null;
        return {
          caseKey: c.caseKey,
          caseVersionNo: c.planCaseVersionNo ?? c.currentVersionNo,
          title: c.latestVersion.title,
          featureKey: c.featureKey,
          featureName: c.featureName,
          caseType: c.caseType,
          priority: c.priority,
          designMethod: c.designMethod,
          requirementRef: c.requirementRef,
          automationRef: c.automationRef,
          preconditions: c.latestVersion.preconditions,
          steps: c.latestVersion.steps,
          expectedResult: c.latestVersion.expectedResult,
          effectiveStatus: (res ? String(res.status) : 'untested') as ResultStatus | 'untested',
          durationMs: res ? Number(res.duration_ms ?? 0) : null,
          runId: res ? Number(res.run_id) : null,
          roundNo: res ? Number(res.round_no ?? 1) : null,
          resultId: resId,
          errorMessage: res ? String(res.error_message ?? '') : '',
          stackTrace: res ? String(res.stack_trace ?? '') : '',
          assertionDiff: res ? safeJsonParse<AssertionDiff | null>(res.assertion_diff_json, null) : null,
          consoleLogs: res ? safeJsonParse<ConsoleLogEntry[]>(res.console_logs_json, []) : [],
          networkErrors: res ? safeJsonParse<NetworkErrorEntry[]>(res.network_errors_json, []) : [],
          artifacts: resId ? (artifactsByResultId.get(resId) ?? []) : [],
        };
      });
  }

  getTaskDetail(projectKey: string, taskKey: string, versionName?: string): TaskDetailDTO {
    const ver = this.resolveVersion(projectKey, versionName);
    const task = this.listTasks(projectKey, { versionName: ver.versionName }).find(
      (t) => t.taskKey === taskKey,
    );
    if (!task) {
      throw Object.assign(new Error(`Task not found: ${taskKey}`), { statusCode: 404 });
    }
    const stepEvidences = this.listStepEvidences(projectKey, 'task', taskKey, ver.versionName);
    const allVersionCases = this.buildLinkedCasesEvidence(projectKey, ver.versionId, ver.versionName, null);
    const linkedCases = task.featureKey
      ? allVersionCases.filter((c) => c.featureKey === task.featureKey)
      : allVersionCases;
    const versionScreenshotCases = allVersionCases.filter((c) => c.artifacts.length > 0);
    return {
      task,
      stepEvidences,
      linkedCases,
      versionScreenshotCases,
    };
  }

  getDecisionDetail(
    projectKey: string,
    decisionKey: string,
    versionName?: string,
  ): DecisionDetailDTO {
    const ver = this.resolveVersion(projectKey, versionName);
    const decision = this.listDecisions(projectKey, { versionName: ver.versionName }).find(
      (d) => d.decisionKey === decisionKey,
    );
    if (!decision) {
      throw Object.assign(new Error(`Decision not found: ${decisionKey}`), { statusCode: 404 });
    }
    const stepEvidences = this.listStepEvidences(
      projectKey,
      'decision',
      decisionKey,
      ver.versionName,
    );
    const allVersionCases = this.buildLinkedCasesEvidence(projectKey, ver.versionId, ver.versionName, null);
    const linkedCases = decision.featureKey
      ? allVersionCases.filter((c) => c.featureKey === decision.featureKey)
      : allVersionCases;
    const versionScreenshotCases = allVersionCases.filter((c) => c.artifacts.length > 0);
    return {
      decision,
      stepEvidences,
      linkedCases,
      versionScreenshotCases,
    };
  }
}
