import fs from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import {
  analyzeMethodologyCoverage,
  analyzeVersionHealth,
  auditAndEvaluateCaseReview,
  AutoReviewPolicySchema,
  bumpSemver,
  classifyFailureCategory,
  compareSemver,
  computeErrorSignature,
  condenseStackTrace,
  DEFAULT_ENVIRONMENTS,
  diffCaseVersions,
  MethodologyPolicySchema,
  QualityGateRulesSchema,
  renderFixPacketMarkdown,
  suggestNextVersions,
  validateVersionCandidate,
  type AssertionDiff,
  type AutoReviewPolicy,
  type AutoReviewPolicyInput,
  type CaseTimelineEventDTO,
  type CaseType,
  type ConsoleLogEntry,
  type CreateProjectInput,
  type CreateVersionInput,
  type DesignMethod,
  type DiffEntryDTO,
  type EnvironmentColor,
  type EnvironmentHealthDTO,
  type EvidenceArtifactDTO,
  type FailureClusterDTO,
  type FeatureDTO,
  type FeatureVersionMatrixDTO,
  type FixAttemptDTO,
  type FixPacketDTO,
  type IngestRunInput,
  type MatrixCellDTO,
  type MethodologyCoverageReportDTO,
  type MethodologyPolicy,
  type MethodologyPolicyInput,
  type NetworkErrorEntry,
  type PrereleaseTag,
  type Priority,
  type ProjectDTO,
  type ProjectEnvironmentDTO,
  type QualityFlag,
  type QualityGateResultDTO,
  type QualityGateRules,
  type RecordFixAttemptInput,
  type ReleaseVersionDTO,
  type ResultStatus,
  type ReviewCaseInput,
  type ReviewStatus,
  type RunSummaryStats,
  type ScopeRole,
  type SemverSuggestion,
  type TestCaseDTO,
  type TestCaseVersionDTO,
  type TestResultDTO,
  type TestRunDTO,
  type TestStep,
  type TriageStatus,
  type TriageUpdateInput,
  type UpdateVersionInput,
  type UpsertEnvironmentInput,
  type UpsertFeatureInput,
  type UpsertTestCaseInput,
  type VersionEffectiveStats,
  type VersionHealthIssue,
  type VersionStatus,
} from '@vibelens/shared';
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

export class PlatformService {
  constructor(
    private readonly db: DatabaseSync,
    private readonly storage: ArtifactStorage,
    private readonly sse: SseBus,
  ) {}

  // ==================== PROJECTS ====================

  listProjects(): ProjectDTO[] {
    const rows = this.db
      .prepare('SELECT * FROM projects ORDER BY created_at DESC, id DESC')
      .all() as Row[];
    return rows.map(this.mapProject);
  }

  getProjectByKey(projectKey: string): ProjectDTO {
    const row = this.db
      .prepare('SELECT * FROM projects WHERE key = ?')
      .get(projectKey) as Row | undefined;
    if (!row) {
      throw Object.assign(new Error(`Project not found: ${projectKey}`), { statusCode: 404 });
    }
    return this.mapProject(row);
  }

  createProject(input: CreateProjectInput): ProjectDTO {
    const existing = this.db
      .prepare('SELECT * FROM projects WHERE key = ?')
      .get(input.key) as Row | undefined;
    if (existing) {
      this.db
        .prepare(
          'UPDATE projects SET name = ?, description = ?, repo_path = ?, default_branch = ? WHERE key = ?',
        )
        .run(
          input.name,
          input.description ?? '',
          input.repoPath ?? '',
          input.defaultBranch ?? 'main',
          input.key,
        );
      const updated = this.getProjectByKey(input.key);
      this.sse.publish({ type: 'project:changed', projectKey: updated.key });
      return updated;
    }

    const createdAt = nowIso();
    const res = this.db
      .prepare(
        `INSERT INTO projects (key, name, description, repo_path, default_branch, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.key,
        input.name,
        input.description ?? '',
        input.repoPath ?? '',
        input.defaultBranch ?? 'main',
        createdAt,
      );

    const projectId = Number(res.lastInsertRowid);
    const defaultRules = QualityGateRulesSchema.parse({});
    this.db
      .prepare('INSERT OR IGNORE INTO quality_gates (project_id, name, rules_json) VALUES (?, ?, ?)')
      .run(projectId, 'Default Release Gate', JSON.stringify(defaultRules));

    const defaultReviewPolicy = AutoReviewPolicySchema.parse({});
    this.db
      .prepare('INSERT OR IGNORE INTO review_policies (project_id, policy_json) VALUES (?, ?)')
      .run(projectId, JSON.stringify(defaultReviewPolicy));

    const project = this.getProjectByKey(input.key);
    this.sse.publish({ type: 'project:changed', projectKey: project.key });
    return project;
  }

  deleteProject(projectKey: string): void {
    const project = this.getProjectByKey(projectKey);
    const artifactRows = this.db
      .prepare(
        `SELECT ea.file_path
         FROM evidence_artifacts ea
         JOIN test_results tr ON tr.id = ea.result_id
         JOIN test_runs r ON r.id = tr.run_id
         WHERE r.project_id = ?`,
      )
      .all(project.id) as Array<{ file_path?: string }>;

    const stepShotRows = this.db
      .prepare(
        `SELECT screenshot_path AS file_path FROM lifecycle_step_evidences
         WHERE project_id = ? AND screenshot_path != ''`,
      )
      .all(project.id) as Array<{ file_path?: string }>;

    this.db.prepare('DELETE FROM projects WHERE id = ?').run(project.id);

    for (const row of [...artifactRows, ...stepShotRows]) {
      if (row.file_path) {
        try {
          if (fs.existsSync(row.file_path)) {
            fs.unlinkSync(row.file_path);
          }
        } catch {
          // Ignore best-effort file cleanup errors
        }
      }
    }
    this.sse.publish({ type: 'project:changed', projectKey });
  }

  // ==================== FEATURES ====================

  listFeatures(projectKey: string): FeatureDTO[] {
    const project = this.getProjectByKey(projectKey);
    const rows = this.db
      .prepare(
        `SELECT f.*, COUNT(tc.id) AS case_count
         FROM features f
         LEFT JOIN test_cases tc ON tc.feature_id = f.id
         WHERE f.project_id = ?
         GROUP BY f.id
         ORDER BY f.sort_order ASC, f.id ASC`,
      )
      .all(project.id) as Row[];

    return rows.map((r) => ({
      id: Number(r.id),
      projectId: Number(r.project_id),
      featureKey: String(r.feature_key),
      parentId: r.parent_id == null ? null : Number(r.parent_id),
      name: String(r.name),
      description: String(r.description ?? ''),
      sortOrder: Number(r.sort_order ?? 0),
      caseCount: Number(r.case_count ?? 0),
    }));
  }

  upsertFeature(projectKey: string, input: UpsertFeatureInput): FeatureDTO {
    const project = this.getProjectByKey(projectKey);
    let parentId: number | null = null;
    if (input.parentFeatureKey) {
      const parent = this.db
        .prepare('SELECT id FROM features WHERE project_id = ? AND feature_key = ?')
        .get(project.id, input.parentFeatureKey) as Row | undefined;
      if (parent) parentId = Number(parent.id);
    }

    const existing = this.db
      .prepare('SELECT id FROM features WHERE project_id = ? AND feature_key = ?')
      .get(project.id, input.featureKey) as Row | undefined;

    if (existing) {
      this.db
        .prepare(
          'UPDATE features SET name = ?, parent_id = ?, description = ?, sort_order = ? WHERE id = ?',
        )
        .run(
          input.name,
          parentId,
          input.description ?? '',
          input.sortOrder ?? 0,
          Number(existing.id),
        );
    } else {
      this.db
        .prepare(
          `INSERT INTO features (project_id, feature_key, parent_id, name, description, sort_order)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          project.id,
          input.featureKey,
          parentId,
          input.name,
          input.description ?? '',
          input.sortOrder ?? 0,
        );
    }

    const row = this.db
      .prepare('SELECT * FROM features WHERE project_id = ? AND feature_key = ?')
      .get(project.id, input.featureKey) as Row;
    return {
      id: Number(row.id),
      projectId: Number(row.project_id),
      featureKey: String(row.feature_key),
      parentId: row.parent_id == null ? null : Number(row.parent_id),
      name: String(row.name),
      description: String(row.description ?? ''),
      sortOrder: Number(row.sort_order ?? 0),
    };
  }

  private ensureFeature(projectId: number, featureKey: string, defaultName?: string): number {
    const found = this.db
      .prepare('SELECT id FROM features WHERE project_id = ? AND feature_key = ?')
      .get(projectId, featureKey) as Row | undefined;
    if (found) return Number(found.id);

    const res = this.db
      .prepare(
        `INSERT INTO features (project_id, feature_key, name, description, sort_order)
         VALUES (?, ?, ?, '', 99)`,
      )
      .run(projectId, featureKey, defaultName || featureKey);
    return Number(res.lastInsertRowid);
  }

  // ==================== RELEASE VERSIONS ====================

  listVersions(projectKey: string, includeStats = true): ReleaseVersionDTO[] {
    const project = this.getProjectByKey(projectKey);
    const rows = this.db
      .prepare(
        `SELECT rv.*, pv.version_name AS parent_version_name
         FROM release_versions rv
         LEFT JOIN release_versions pv ON pv.id = rv.parent_version_id
         WHERE rv.project_id = ?
         ORDER BY rv.created_at ASC, rv.id ASC`,
      )
      .all(project.id) as Row[];

    const items = rows.map((r) => {
      const id = Number(r.id);
      return {
        id,
        projectId: Number(r.project_id),
        versionName: String(r.version_name),
        parentVersionId: r.parent_version_id == null ? null : Number(r.parent_version_id),
        parentVersionName: r.parent_version_name == null ? null : String(r.parent_version_name),
        status: String(r.status) as VersionStatus,
        gitBranch: String(r.git_branch ?? 'main'),
        releaseNotes: String(r.release_notes ?? ''),
        createdAt: String(r.created_at),
        stats: includeStats ? this.getVersionEffectiveStats(project.id, id) : undefined,
      };
    });

    // Always sort by SemVer 2.0.0 ascending (oldest -> newest) so Matrix columns & lineage stay logical
    items.sort((a, b) => {
      const semverCmp = compareSemver(a.versionName, b.versionName);
      if (semverCmp !== 0) return semverCmp;
      const timeCmp = a.createdAt.localeCompare(b.createdAt);
      if (timeCmp !== 0) return timeCmp;
      return a.id - b.id;
    });

    return items;
  }

  getVersionNextSuggestions(
    projectKey: string,
    fromVersionName?: string | null,
    preTag: PrereleaseTag = 'rc',
  ): {
    baseVersion: string | null;
    phase: 'initial' | 'zero_major_dev' | 'stable_evolution';
    suggestions: SemverSuggestion[];
    healthIssues: VersionHealthIssue[];
  } {
    const versions = this.listVersions(projectKey, false);
    const names = versions.map((v) => v.versionName);
    const next = suggestNextVersions(names, fromVersionName, preTag);
    const healthIssues = analyzeVersionHealth(versions);
    return {
      ...next,
      healthIssues,
    };
  }

  getVersionByName(projectId: number, versionName: string): Row {
    const row = this.db
      .prepare('SELECT * FROM release_versions WHERE project_id = ? AND version_name = ?')
      .get(projectId, versionName) as Row | undefined;
    if (!row) {
      throw Object.assign(new Error(`Version not found: ${versionName}`), { statusCode: 404 });
    }
    return row;
  }

  createVersion(projectKey: string, input: CreateVersionInput): ReleaseVersionDTO {
    const project = this.getProjectByKey(projectKey);
    const allExisting = this.listVersions(projectKey, false);
    const existingNames = allExisting.map((v) => v.versionName);

    let resolvedVersionName = (input.versionName ?? '').trim();
    if (!resolvedVersionName && input.bumpType) {
      const preTag = (input.preTag ?? 'rc') as PrereleaseTag;
      const sug = suggestNextVersions(existingNames, input.parentVersionName, preTag);
      const matched = sug.suggestions.find((s) => s.bumpType === input.bumpType);
      resolvedVersionName =
        matched?.versionName ?? bumpSemver(sug.baseVersion, input.bumpType, preTag);
      const existingSet = new Set(existingNames);
      let guard = 0;
      while (existingSet.has(resolvedVersionName) && guard < 100) {
        resolvedVersionName = bumpSemver(
          resolvedVersionName,
          input.bumpType === 'graduate' ? 'patch' : input.bumpType,
          preTag,
        );
        guard += 1;
      }
    }

    if (!resolvedVersionName) {
      throw Object.assign(
        new Error('请提供版本号 versionName 或递增类型 bumpType (patch | minor | major | prerelease | graduate)'),
        { statusCode: 400 },
      );
    }

    const existing = this.db
      .prepare('SELECT id FROM release_versions WHERE project_id = ? AND version_name = ?')
      .get(project.id, resolvedVersionName) as Row | undefined;

    if (existing) {
      return this.listVersions(projectKey, true).find((v) => v.versionName === resolvedVersionName)!;
    }

    const validation = validateVersionCandidate({
      versionName: resolvedVersionName,
      parentVersionName: input.parentVersionName ?? null,
      existingVersionNames: existingNames,
      allowNonStrict: !input.strictSemver,
    });
    if (!validation.valid) {
      throw Object.assign(new Error(validation.error || '版本号不符合 SemVer 2.0.0 规范'), {
        statusCode: 400,
      });
    }
    if (input.strictSemver && validation.canonicalName) {
      resolvedVersionName = validation.canonicalName;
    }

    let parentId: number | null = null;
    if (input.parentVersionName) {
      const parent = this.db
        .prepare('SELECT id FROM release_versions WHERE project_id = ? AND version_name = ?')
        .get(project.id, input.parentVersionName) as Row | undefined;
      if (parent) parentId = Number(parent.id);
    }

    const createdAt = nowIso();
    const res = this.db
      .prepare(
        `INSERT INTO release_versions (project_id, version_name, parent_version_id, status, git_branch, release_notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        project.id,
        resolvedVersionName,
        parentId,
        input.status ?? 'testing',
        input.gitBranch ?? project.defaultBranch ?? 'main',
        input.releaseNotes ?? '',
        createdAt,
      );

    const newVersionId = Number(res.lastInsertRowid);

    // Optional parent lifecycle closure to prevent old versions piling up in 'testing'
    if (parentId !== null && input.previousVersionAction && input.previousVersionAction !== 'keep') {
      const targetParentStatus: VersionStatus =
        input.previousVersionAction === 'release' ? 'released' : 'archived';
      this.db
        .prepare(
          `UPDATE release_versions
           SET status = ?
           WHERE id = ? AND status IN ('planning', 'testing')`,
        )
        .run(targetParentStatus, parentId);
    }

    // Inherit baseline non-deprecated cases from parent version as 'regression'
    if (input.inheritScope !== false && parentId !== null) {
      const parentPlans = this.db
        .prepare(
          `SELECT case_id, case_version_id FROM version_case_plans
           WHERE release_version_id = ? AND scope_role != 'deprecated'`,
        )
        .all(parentId) as Row[];

      const insertPlan = this.db.prepare(
        `INSERT OR IGNORE INTO version_case_plans
         (release_version_id, case_id, case_version_id, scope_role, updated_at)
         VALUES (?, ?, ?, 'regression', ?)`,
      );
      for (const p of parentPlans) {
        insertPlan.run(newVersionId, Number(p.case_id), Number(p.case_version_id), createdAt);
      }
    }

    this.sse.publish({
      type: 'version:changed',
      projectKey,
      versionName: resolvedVersionName,
    });

    return this.listVersions(projectKey, true).find((v) => v.id === newVersionId)!;
  }

  updateVersion(
    projectKey: string,
    versionName: string,
    input: UpdateVersionInput,
  ): ReleaseVersionDTO {
    const project = this.getProjectByKey(projectKey);
    const version = this.getVersionByName(project.id, versionName);
    const versionId = Number(version.id);

    let finalVersionName = String(version.version_name);
    if (input.newVersionName && input.newVersionName.trim() !== finalVersionName) {
      const otherNames = this.listVersions(projectKey, false)
        .filter((v) => v.id !== versionId)
        .map((v) => v.versionName);
      const check = validateVersionCandidate({
        versionName: input.newVersionName,
        existingVersionNames: otherNames,
        allowNonStrict: input.strictSemver === false,
      });
      if (!check.valid) {
        throw Object.assign(new Error(check.error || '新版本号不合法'), { statusCode: 400 });
      }
      finalVersionName =
        input.strictSemver !== false && check.canonicalName
          ? check.canonicalName
          : input.newVersionName.trim();
    }

    const nextStatus = (input.status ?? String(version.status)) as VersionStatus;
    const nextNotes =
      input.releaseNotes !== undefined ? input.releaseNotes : String(version.release_notes ?? '');
    const nextBranch =
      input.gitBranch !== undefined ? input.gitBranch : String(version.git_branch ?? 'main');

    this.db
      .prepare(
        `UPDATE release_versions
         SET version_name = ?, status = ?, git_branch = ?, release_notes = ?
         WHERE id = ?`,
      )
      .run(finalVersionName, nextStatus, nextBranch, nextNotes, versionId);

    this.sse.publish({ type: 'version:changed', projectKey, versionName: finalVersionName });
    return this.listVersions(projectKey, true).find((v) => v.id === versionId)!;
  }

  updateVersionStatus(
    projectKey: string,
    versionName: string,
    status: VersionStatus,
    releaseNotes?: string,
  ): ReleaseVersionDTO {
    return this.updateVersion(projectKey, versionName, { status, releaseNotes });
  }

  batchUpdateVersionStatus(
    projectKey: string,
    versionNames: string[],
    status: VersionStatus,
  ): { updated: number; versions: ReleaseVersionDTO[] } {
    const project = this.getProjectByKey(projectKey);
    let updated = 0;
    const stmt = this.db.prepare(
      'UPDATE release_versions SET status = ? WHERE project_id = ? AND version_name = ?',
    );
    for (const vn of versionNames) {
      const info = stmt.run(status, project.id, vn);
      if (Number(info.changes ?? 0) > 0) updated += 1;
    }
    this.sse.publish({ type: 'version:changed', projectKey });
    return { updated, versions: this.listVersions(projectKey, true) };
  }

  deleteVersion(projectKey: string, versionName: string): void {
    const project = this.getProjectByKey(projectKey);
    const version = this.getVersionByName(project.id, versionName);
    const versionId = Number(version.id);

    const artifactRows = this.db
      .prepare(
        `SELECT ea.file_path
         FROM evidence_artifacts ea
         JOIN test_results tr ON tr.id = ea.result_id
         JOIN test_runs r ON r.id = tr.run_id
         WHERE r.release_version_id = ?`,
      )
      .all(versionId) as Array<{ file_path?: string }>;

    const stepShotRows = this.db
      .prepare(
        `SELECT screenshot_path AS file_path FROM lifecycle_step_evidences
         WHERE release_version_id = ? AND screenshot_path != ''`,
      )
      .all(versionId) as Array<{ file_path?: string }>;

    // Detach any child versions referencing this version as parent_version_id
    this.db
      .prepare('UPDATE release_versions SET parent_version_id = NULL WHERE parent_version_id = ?')
      .run(versionId);

    this.db.prepare('DELETE FROM release_versions WHERE id = ?').run(versionId);

    for (const row of [...artifactRows, ...stepShotRows]) {
      if (row.file_path) {
        try {
          if (fs.existsSync(row.file_path)) fs.unlinkSync(row.file_path);
        } catch {
          // Ignore best-effort cleanup errors
        }
      }
    }

    this.sse.publish({ type: 'version:changed', projectKey, versionName });
  }

  // ==================== TEST CASES & VERSION SNAPSHOTS ====================

  listCases(
    projectKey: string,
    filters: {
      versionName?: string;
      featureKey?: string;
      priority?: string;
      caseType?: string;
      designMethod?: string;
      scopeRole?: string;
      effectiveStatus?: string;
      reviewStatus?: string;
      staleOnly?: boolean;
      search?: string;
    } = {},
  ): TestCaseDTO[] {
    const project = this.getProjectByKey(projectKey);
    let versionId: number | null = null;
    if (filters.versionName) {
      const vRow = this.db
        .prepare('SELECT id FROM release_versions WHERE project_id = ? AND version_name = ?')
        .get(project.id, filters.versionName) as Row | undefined;
      if (vRow) versionId = Number(vRow.id);
    }

    const effectiveMap = new Map<
      number,
      { status: ResultStatus; durationMs: number; runId: number; resultId: number; environment: string }
    >();
    const artifactCountMap = new Map<number, number>();
    const planMap = new Map<number, { scopeRole: ScopeRole; planVersionNo: number }>();

    if (versionId !== null) {
      const planRows = this.db
        .prepare(
          `SELECT vcp.case_id, vcp.scope_role, tcv.version_no
           FROM version_case_plans vcp
           JOIN test_case_versions tcv ON tcv.id = vcp.case_version_id
           WHERE vcp.release_version_id = ?`,
        )
        .all(versionId) as Row[];
      for (const p of planRows) {
        planMap.set(Number(p.case_id), {
          scopeRole: String(p.scope_role) as ScopeRole,
          planVersionNo: Number(p.version_no),
        });
      }

      const effRows = this.getEffectiveResultsRows(versionId);
      const resultIds: number[] = [];
      for (const e of effRows) {
        const resultId = Number(e.id);
        resultIds.push(resultId);
        effectiveMap.set(Number(e.case_id), {
          status: String(e.status) as ResultStatus,
          durationMs: Number(e.duration_ms ?? 0),
          runId: Number(e.run_id),
          resultId,
          environment: String(e.environment ?? 'local'),
        });
      }

      if (resultIds.length > 0) {
        const placeholders = resultIds.map(() => '?').join(',');
        const cntRows = this.db
          .prepare(
            `SELECT result_id, COUNT(*) AS cnt
             FROM evidence_artifacts
             WHERE result_id IN (${placeholders})
             GROUP BY result_id`,
          )
          .all(...resultIds) as Row[];
        for (const cr of cntRows) {
          artifactCountMap.set(Number(cr.result_id), Number(cr.cnt ?? 0));
        }
      }
    }

    const rows = this.db
      .prepare(
        `SELECT tc.*, f.feature_key, f.name AS feature_name,
                tcv.id AS v_id, tcv.version_no AS v_no, tcv.title AS v_title,
                tcv.preconditions AS v_preconditions, tcv.steps_json AS v_steps_json,
                tcv.expected_result AS v_expected_result, tcv.tags_json AS v_tags_json,
                tcv.change_note AS v_change_note, tcv.created_by AS v_created_by,
                tcv.created_at AS v_created_at
         FROM test_cases tc
         JOIN features f ON f.id = tc.feature_id
         JOIN test_case_versions tcv
           ON tcv.case_id = tc.id AND tcv.version_no = tc.current_version_no
         WHERE tc.project_id = ?
         ORDER BY f.sort_order ASC, tc.case_key ASC`,
      )
      .all(project.id) as Row[];

    let cases: TestCaseDTO[] = rows.map((r) => {
      const caseId = Number(r.id);
      const plan = planMap.get(caseId);
      const eff = effectiveMap.get(caseId);
      return {
        id: caseId,
        projectId: Number(r.project_id),
        featureId: Number(r.feature_id),
        featureKey: String(r.feature_key),
        featureName: String(r.feature_name),
        caseKey: String(r.case_key),
        currentVersionNo: Number(r.current_version_no),
        caseType: String(r.case_type) as CaseType,
        priority: String(r.priority) as Priority,
        designMethod: (String(r.design_method || 'unspecified') as DesignMethod),
        requirementRef: String(r.requirement_ref ?? ''),
        automationRef: String(r.automation_ref ?? ''),
        source: String(r.source) as TestCaseDTO['source'],
        reviewStatus: String(r.review_status) as ReviewStatus,
        qualityScore: Number(r.quality_score ?? 100),
        qualityFlags: safeJsonParse<QualityFlag[]>(r.quality_flags_json, []),
        reviewedBy: String(r.reviewed_by ?? ''),
        reviewNote: String(r.review_note ?? ''),
        reviewedAt: r.reviewed_at == null ? null : String(r.reviewed_at),
        isStale: Boolean(r.is_stale),
        staleReason: String(r.stale_reason ?? ''),
        latestVersion: {
          id: Number(r.v_id),
          caseId,
          versionNo: Number(r.v_no),
          title: String(r.v_title),
          preconditions: String(r.v_preconditions ?? ''),
          steps: safeJsonParse<TestStep[]>(r.v_steps_json, []),
          expectedResult: String(r.v_expected_result ?? ''),
          tags: safeJsonParse<string[]>(r.v_tags_json, []),
          changeNote: String(r.v_change_note ?? ''),
          createdBy: String(r.v_created_by ?? ''),
          createdAt: String(r.v_created_at),
        },
        scopeRole: plan?.scopeRole,
        planCaseVersionNo: plan?.planVersionNo,
        effectiveStatus: versionId !== null ? eff?.status ?? 'untested' : undefined,
        lastDurationMs: eff?.durationMs ?? null,
        lastRunId: eff?.runId ?? null,
        lastResultId: eff?.resultId ?? null,
        lastEnvironment: eff?.environment ?? null,
        artifactCount: eff ? (artifactCountMap.get(eff.resultId) ?? 0) : 0,
      };
    });

    if (versionId !== null && filters.scopeRole) {
      cases = cases.filter((c) => c.scopeRole === filters.scopeRole);
    } else if (versionId !== null) {
      // Only return cases planned in this version when versionName is selected
      cases = cases.filter((c) => planMap.has(c.id));
    }

    if (filters.featureKey) {
      cases = cases.filter((c) => c.featureKey === filters.featureKey);
    }
    if (filters.priority) {
      cases = cases.filter((c) => c.priority === filters.priority);
    }
    if (filters.caseType) {
      cases = cases.filter((c) => c.caseType === filters.caseType);
    }
    if (filters.designMethod) {
      cases = cases.filter((c) => c.designMethod === filters.designMethod);
    }
    if (filters.effectiveStatus) {
      cases = cases.filter((c) => c.effectiveStatus === filters.effectiveStatus);
    }
    if (filters.reviewStatus) {
      cases = cases.filter((c) => c.reviewStatus === filters.reviewStatus);
    }
    if (filters.staleOnly) {
      cases = cases.filter((c) => c.isStale);
    }
    if (filters.search) {
      const q = filters.search.toLowerCase();
      cases = cases.filter(
        (c) =>
          c.caseKey.toLowerCase().includes(q) ||
          c.latestVersion.title.toLowerCase().includes(q) ||
          c.requirementRef.toLowerCase().includes(q) ||
          c.automationRef.toLowerCase().includes(q) ||
          c.featureName.toLowerCase().includes(q),
      );
    }
    return cases;
  }

  getCaseDetail(projectKey: string, caseKey: string): {
    testCase: TestCaseDTO;
    versions: TestCaseVersionDTO[];
    plans: Array<{ versionName: string; scopeRole: ScopeRole; caseVersionNo: number }>;
    timeline: CaseTimelineEventDTO[];
  } {
    const project = this.getProjectByKey(projectKey);
    const tcRow = this.db
      .prepare('SELECT id FROM test_cases WHERE project_id = ? AND case_key = ?')
      .get(project.id, caseKey) as Row | undefined;
    if (!tcRow) {
      throw Object.assign(new Error(`Test case not found: ${caseKey}`), { statusCode: 404 });
    }
    const caseId = Number(tcRow.id);
    const testCase = this.listCases(projectKey).find((c) => c.id === caseId)!;

    const versionRows = this.db
      .prepare('SELECT * FROM test_case_versions WHERE case_id = ? ORDER BY version_no DESC')
      .all(caseId) as Row[];
    const versions: TestCaseVersionDTO[] = versionRows.map(this.mapCaseVersion);

    const planRows = this.db
      .prepare(
        `SELECT rv.version_name, vcp.scope_role, tcv.version_no
         FROM version_case_plans vcp
         JOIN release_versions rv ON rv.id = vcp.release_version_id
         JOIN test_case_versions tcv ON tcv.id = vcp.case_version_id
         WHERE vcp.case_id = ?
         ORDER BY rv.created_at ASC`,
      )
      .all(caseId) as Row[];

    const plans = planRows.map((p) => ({
      versionName: String(p.version_name),
      scopeRole: String(p.scope_role) as ScopeRole,
      caseVersionNo: Number(p.version_no),
    }));

    const timeline = this.getCaseTimeline(projectKey, caseKey);
    return { testCase, versions, plans, timeline };
  }

  getCaseVersionDiff(
    projectKey: string,
    caseKey: string,
    fromVersionNo: number,
    toVersionNo: number,
  ) {
    const detail = this.getCaseDetail(projectKey, caseKey);
    const fromV = detail.versions.find((v) => v.versionNo === fromVersionNo);
    const toV = detail.versions.find((v) => v.versionNo === toVersionNo);
    if (!fromV || !toV) {
      throw Object.assign(new Error('Specified case snapshot version not found'), {
        statusCode: 404,
      });
    }
    return {
      caseKey,
      fromVersion: fromV,
      toVersion: toV,
      fields: diffCaseVersions(fromV, toV),
    };
  }

  upsertCases(
    projectKey: string,
    items: UpsertTestCaseInput[],
    defaultVersionName?: string,
  ): {
    created: number;
    versionUpgraded: number;
    unchanged: number;
    cases: Array<{
      caseKey: string;
      versionNo: number;
      action: 'created' | 'upgraded' | 'updated';
      reviewStatus: ReviewStatus;
      qualityScore: number;
    }>;
  } {
    const project = this.getProjectByKey(projectKey);
    const reviewPolicy = this.getReviewPolicy(projectKey);
    const methodologyPolicy = this.getMethodologyPolicy(projectKey);
    let created = 0;
    let versionUpgraded = 0;
    let unchanged = 0;
    const summary: Array<{
      caseKey: string;
      versionNo: number;
      action: 'created' | 'upgraded' | 'updated';
      reviewStatus: ReviewStatus;
      qualityScore: number;
    }> = [];

    this.db.exec('BEGIN');
    try {
      for (const item of items) {
        const ts = nowIso();
        const featureId = this.ensureFeature(project.id, item.featureKey);
        const existing = this.db
          .prepare('SELECT * FROM test_cases WHERE project_id = ? AND case_key = ?')
          .get(project.id, item.caseKey) as Row | undefined;

        let caseId: number;
        let activeCaseVersionId: number;
        let activeVersionNo: number;
        let action: 'created' | 'upgraded' | 'updated';
        let finalReviewStatus: ReviewStatus = item.reviewStatus ?? 'pending';
        let finalQualityScore = 100;

        const steps = item.steps ?? [];
        const stepsJson = JSON.stringify(steps);
        const tagsJson = JSON.stringify(item.tags ?? []);

        if (!existing) {
          const designMethod: DesignMethod = item.designMethod ?? 'unspecified';
          const requirementRef = item.requirementRef ?? '';
          const audit = auditAndEvaluateCaseReview({
            priority: item.priority ?? 'P1',
            caseType: item.caseType ?? 'e2e',
            designMethod,
            requireDesignMethodTag: methodologyPolicy.requireDesignMethodTag,
            requirementRef,
            requireRequirementRef: methodologyPolicy.requireRequirementRef,
            title: item.title,
            expectedResult: item.expectedResult ?? '',
            steps,
            automationRef: item.automationRef ?? '',
            policy: reviewPolicy,
          });
          finalQualityScore = audit.qualityScore;
          const explicitNonPending =
            item.reviewStatus && item.reviewStatus !== 'pending';
          finalReviewStatus = explicitNonPending
            ? item.reviewStatus!
            : audit.recommendedStatus;
          const reviewedBy = explicitNonPending
            ? item.createdBy || 'human'
            : reviewPolicy.enabled
              ? 'ai-rule-engine'
              : '';
          const reviewNote = explicitNonPending ? '' : audit.reviewNote;
          const reviewedAt = reviewedBy ? ts : null;

          const ins = this.db
            .prepare(
              `INSERT INTO test_cases (
                project_id, feature_id, case_key, current_version_no, case_type, priority,
                design_method, requirement_ref, automation_ref, source, review_status, quality_score, quality_flags_json,
                reviewed_by, review_note, reviewed_at, is_stale, stale_reason, created_at, updated_at
              ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '', ?, ?)`,
            )
            .run(
              project.id,
              featureId,
              item.caseKey,
              item.caseType ?? 'e2e',
              item.priority ?? 'P1',
              designMethod,
              requirementRef,
              item.automationRef ?? '',
              item.source ?? 'ai_generated',
              finalReviewStatus,
              audit.qualityScore,
              JSON.stringify(audit.qualityFlags),
              reviewedBy,
              reviewNote,
              reviewedAt,
              ts,
              ts,
            );
          caseId = Number(ins.lastInsertRowid);
          const vIns = this.db
            .prepare(
              `INSERT INTO test_case_versions (
                case_id, version_no, title, preconditions, steps_json, expected_result,
                tags_json, change_note, created_by, created_at
              ) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              caseId,
              item.title,
              item.preconditions ?? '',
              stepsJson,
              item.expectedResult ?? '',
              tagsJson,
              item.changeNote || 'Initial version',
              item.createdBy || 'ai-agent',
              ts,
            );
          activeCaseVersionId = Number(vIns.lastInsertRowid);
          activeVersionNo = 1;
          created += 1;
          action = 'created';
        } else {
          caseId = Number(existing.id);
          const latestV = this.db
            .prepare(
              'SELECT * FROM test_case_versions WHERE case_id = ? AND version_no = ?',
            )
            .get(caseId, Number(existing.current_version_no)) as Row;

          const contentChanged =
            String(latestV.title) !== item.title ||
            String(latestV.preconditions ?? '') !== (item.preconditions ?? '') ||
            String(latestV.steps_json ?? '[]') !== stepsJson ||
            String(latestV.expected_result ?? '') !== (item.expectedResult ?? '') ||
            String(latestV.tags_json ?? '[]') !== tagsJson;

          if (contentChanged) {
            const prevSteps = safeJsonParse<TestStep[]>(latestV.steps_json, []);
            const nextDesignMethod: DesignMethod =
              item.designMethod && item.designMethod !== 'unspecified'
                ? item.designMethod
                : (String(existing.design_method || 'unspecified') as DesignMethod);
            const nextRequirementRef =
              item.requirementRef !== undefined && item.requirementRef !== ''
                ? item.requirementRef
                : String(existing.requirement_ref ?? '');
            const audit = auditAndEvaluateCaseReview({
              priority: item.priority ?? (String(existing.priority) as Priority),
              caseType: item.caseType ?? (String(existing.case_type) as CaseType),
              designMethod: nextDesignMethod,
              requireDesignMethodTag: methodologyPolicy.requireDesignMethodTag,
              requirementRef: nextRequirementRef,
              requireRequirementRef: methodologyPolicy.requireRequirementRef,
              title: item.title,
              expectedResult: item.expectedResult ?? '',
              steps,
              automationRef: item.automationRef ?? String(existing.automation_ref ?? ''),
              previousVersion: {
                stepsCount: prevSteps.length,
                expectedResultLength: String(latestV.expected_result ?? '').length,
              },
              policy: reviewPolicy,
            });
            finalQualityScore = audit.qualityScore;
            const explicitNonPending =
              item.reviewStatus && item.reviewStatus !== 'pending';
            finalReviewStatus = explicitNonPending
              ? item.reviewStatus!
              : audit.recommendedStatus;
            const reviewedBy = explicitNonPending
              ? item.createdBy || 'human'
              : reviewPolicy.enabled
                ? 'ai-rule-engine'
                : '';
            const reviewNote = explicitNonPending ? '' : audit.reviewNote;
            const reviewedAt = reviewedBy ? ts : null;

            activeVersionNo = Number(existing.current_version_no) + 1;
            const vIns = this.db
              .prepare(
                `INSERT INTO test_case_versions (
                  case_id, version_no, title, preconditions, steps_json, expected_result,
                  tags_json, change_note, created_by, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .run(
                caseId,
                activeVersionNo,
                item.title,
                item.preconditions ?? '',
                stepsJson,
                item.expectedResult ?? '',
                tagsJson,
                item.changeNote || `Updated to v${activeVersionNo}`,
                item.createdBy || 'ai-agent',
                ts,
              );
            activeCaseVersionId = Number(vIns.lastInsertRowid);
            this.db
              .prepare(
                `UPDATE test_cases
                 SET feature_id = ?, current_version_no = ?, case_type = ?, priority = ?,
                     design_method = ?, requirement_ref = ?, automation_ref = ?, source = ?, review_status = ?, quality_score = ?,
                     quality_flags_json = ?, reviewed_by = ?, review_note = ?, reviewed_at = ?,
                     is_stale = 0, stale_reason = '', updated_at = ?
                 WHERE id = ?`,
              )
              .run(
                featureId,
                activeVersionNo,
                item.caseType ?? String(existing.case_type),
                item.priority ?? String(existing.priority),
                nextDesignMethod,
                nextRequirementRef,
                item.automationRef ?? String(existing.automation_ref ?? ''),
                item.source ?? String(existing.source),
                finalReviewStatus,
                audit.qualityScore,
                JSON.stringify(audit.qualityFlags),
                reviewedBy,
                reviewNote,
                reviewedAt,
                ts,
                caseId,
              );
            versionUpgraded += 1;
            action = 'upgraded';
          } else {
            activeVersionNo = Number(existing.current_version_no);
            activeCaseVersionId = Number(latestV.id);
            finalReviewStatus =
              item.reviewStatus ?? (String(existing.review_status) as ReviewStatus);
            finalQualityScore = Number(existing.quality_score ?? 100);
            const nextDesignMethod: DesignMethod =
              item.designMethod && item.designMethod !== 'unspecified'
                ? item.designMethod
                : (String(existing.design_method || 'unspecified') as DesignMethod);
            const nextRequirementRef =
              item.requirementRef !== undefined && item.requirementRef !== ''
                ? item.requirementRef
                : String(existing.requirement_ref ?? '');
            this.db
              .prepare(
                `UPDATE test_cases
                 SET feature_id = ?, case_type = ?, priority = ?, design_method = ?, requirement_ref = ?, automation_ref = ?,
                     review_status = ?, updated_at = ?
                 WHERE id = ?`,
              )
              .run(
                featureId,
                item.caseType ?? String(existing.case_type),
                item.priority ?? String(existing.priority),
                nextDesignMethod,
                nextRequirementRef,
                item.automationRef ?? String(existing.automation_ref ?? ''),
                finalReviewStatus,
                ts,
                caseId,
              );
            unchanged += 1;
            action = 'updated';
          }
        }

        const targetVersionName = item.versionName || defaultVersionName;
        if (targetVersionName) {
          let vRow = this.db
            .prepare('SELECT id FROM release_versions WHERE project_id = ? AND version_name = ?')
            .get(project.id, targetVersionName) as Row | undefined;
          if (!vRow) {
            const vIns = this.db
              .prepare(
                `INSERT INTO release_versions (project_id, version_name, status, git_branch, release_notes, created_at)
                 VALUES (?, ?, 'testing', ?, '', ?)`,
              )
              .run(project.id, targetVersionName, project.defaultBranch, ts);
            vRow = { id: Number(vIns.lastInsertRowid) };
          }
          const releaseVersionId = Number(vRow.id);
          const existingPlan = this.db
            .prepare(
              'SELECT id, scope_role FROM version_case_plans WHERE release_version_id = ? AND case_id = ?',
            )
            .get(releaseVersionId, caseId) as Row | undefined;

          const resolvedRole: ScopeRole =
            item.scopeRole ??
            (action === 'created'
              ? 'added'
              : action === 'upgraded'
                ? 'modified'
                : ((existingPlan?.scope_role as ScopeRole | undefined) ?? 'regression'));

          if (existingPlan) {
            this.db
              .prepare(
                `UPDATE version_case_plans
                 SET case_version_id = ?, scope_role = ?, updated_at = ?
                 WHERE id = ?`,
              )
              .run(activeCaseVersionId, resolvedRole, ts, Number(existingPlan.id));
          } else {
            this.db
              .prepare(
                `INSERT INTO version_case_plans (release_version_id, case_id, case_version_id, scope_role, updated_at)
                 VALUES (?, ?, ?, ?, ?)`,
              )
              .run(releaseVersionId, caseId, activeCaseVersionId, resolvedRole, ts);
          }
        }

        summary.push({
          caseKey: item.caseKey,
          versionNo: activeVersionNo,
          action,
          reviewStatus: finalReviewStatus,
          qualityScore: finalQualityScore,
        });
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    this.sse.publish({
      type: 'case:changed',
      projectKey,
      versionName: defaultVersionName,
      payload: { created, versionUpgraded, unchanged },
    });

    return { created, versionUpgraded, unchanged, cases: summary };
  }

  markCaseStale(projectKey: string, caseKey: string, isStale: boolean, reason = ''): TestCaseDTO {
    const project = this.getProjectByKey(projectKey);
    const tc = this.db
      .prepare('SELECT id FROM test_cases WHERE project_id = ? AND case_key = ?')
      .get(project.id, caseKey) as Row | undefined;
    if (!tc) {
      throw Object.assign(new Error(`Test case not found: ${caseKey}`), { statusCode: 404 });
    }
    this.db
      .prepare('UPDATE test_cases SET is_stale = ?, stale_reason = ?, updated_at = ? WHERE id = ?')
      .run(isStale ? 1 : 0, isStale ? reason : '', nowIso(), Number(tc.id));
    this.sse.publish({ type: 'case:changed', projectKey, payload: { caseKey, isStale } });
    return this.getCaseDetail(projectKey, caseKey).testCase;
  }

  updateCaseReview(
    projectKey: string,
    caseKey: string,
    input: ReviewCaseInput | ReviewStatus,
  ): TestCaseDTO {
    const project = this.getProjectByKey(projectKey);
    const tc = this.db
      .prepare('SELECT id, quality_score FROM test_cases WHERE project_id = ? AND case_key = ?')
      .get(project.id, caseKey) as Row | undefined;
    if (!tc) {
      throw Object.assign(new Error(`Test case not found: ${caseKey}`), { statusCode: 404 });
    }
    const normalized: ReviewCaseInput =
      typeof input === 'string'
        ? { reviewStatus: input, reviewedBy: 'human', reviewNote: '' }
        : input;
    const ts = nowIso();
    const score =
      normalized.qualityScore !== undefined
        ? normalized.qualityScore
        : Number(tc.quality_score ?? 100);

    this.db
      .prepare(
        `UPDATE test_cases
         SET review_status = ?, quality_score = ?, reviewed_by = ?, review_note = ?,
             reviewed_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        normalized.reviewStatus,
        score,
        normalized.reviewedBy || 'human',
        normalized.reviewNote || '',
        ts,
        ts,
        Number(tc.id),
      );
    this.sse.publish({
      type: 'case:changed',
      projectKey,
      payload: { caseKey, reviewStatus: normalized.reviewStatus },
    });
    return this.getCaseDetail(projectKey, caseKey).testCase;
  }

  getReviewPolicy(projectKey: string): AutoReviewPolicy {
    const project = this.getProjectByKey(projectKey);
    const row = this.db
      .prepare('SELECT policy_json FROM review_policies WHERE project_id = ?')
      .get(project.id) as Row | undefined;
    return AutoReviewPolicySchema.parse(safeJsonParse(row?.policy_json, {}));
  }

  updateReviewPolicy(projectKey: string, input: AutoReviewPolicyInput): AutoReviewPolicy {
    const project = this.getProjectByKey(projectKey);
    const parsed = AutoReviewPolicySchema.parse(input);
    this.db
      .prepare(
        `INSERT INTO review_policies (project_id, policy_json)
         VALUES (?, ?)
         ON CONFLICT(project_id) DO UPDATE SET policy_json = excluded.policy_json`,
      )
      .run(project.id, JSON.stringify(parsed));
    this.sse.publish({ type: 'project:changed', projectKey });
    return parsed;
  }

  getMethodologyPolicy(projectKey: string): MethodologyPolicy {
    const project = this.getProjectByKey(projectKey);
    const row = this.db
      .prepare('SELECT policy_json FROM methodology_policies WHERE project_id = ?')
      .get(project.id) as Row | undefined;
    return MethodologyPolicySchema.parse(safeJsonParse(row?.policy_json, {}));
  }

  updateMethodologyPolicy(
    projectKey: string,
    input: MethodologyPolicyInput,
  ): MethodologyPolicy {
    const project = this.getProjectByKey(projectKey);
    const parsed = MethodologyPolicySchema.parse(input);
    this.db
      .prepare(
        `INSERT INTO methodology_policies (project_id, policy_json)
         VALUES (?, ?)
         ON CONFLICT(project_id) DO UPDATE SET policy_json = excluded.policy_json`,
      )
      .run(project.id, JSON.stringify(parsed));
    this.sse.publish({ type: 'project:changed', projectKey });
    return parsed;
  }

  getMethodologyCoverage(
    projectKey: string,
    versionName?: string,
  ): MethodologyCoverageReportDTO {
    const policy = this.getMethodologyPolicy(projectKey);
    const cases = this.listCases(projectKey, { versionName });
    return analyzeMethodologyCoverage({
      projectKey,
      versionName: versionName ?? null,
      cases,
      policy,
    });
  }

  autoReviewCases(
    projectKey: string,
    opts: { versionName?: string; includeAlreadyReviewed?: boolean } = {},
  ): {
    evaluated: number;
    aiApproved: number;
    needsHuman: number;
    pending: number;
    skippedHumanApproved: number;
    items: Array<{ caseKey: string; reviewStatus: ReviewStatus; qualityScore: number; note: string }>;
  } {
    const policy = this.getReviewPolicy(projectKey);
    const methodologyPolicy = this.getMethodologyPolicy(projectKey);
    const cases = this.listCases(projectKey, { versionName: opts.versionName });
    const ts = nowIso();

    let evaluated = 0;
    let aiApproved = 0;
    let needsHuman = 0;
    let pending = 0;
    let skippedHumanApproved = 0;
    const items: Array<{
      caseKey: string;
      reviewStatus: ReviewStatus;
      qualityScore: number;
      note: string;
    }> = [];

    this.db.exec('BEGIN');
    try {
      for (const c of cases) {
        if (
          !opts.includeAlreadyReviewed &&
          (c.reviewStatus === 'approved' || c.reviewStatus === 'deprecated')
        ) {
          skippedHumanApproved += 1;
          continue;
        }

        const audit = auditAndEvaluateCaseReview({
          priority: c.priority,
          caseType: c.caseType,
          designMethod: c.designMethod,
          requireDesignMethodTag: methodologyPolicy.requireDesignMethodTag,
          requirementRef: c.requirementRef,
          requireRequirementRef: methodologyPolicy.requireRequirementRef,
          title: c.latestVersion.title,
          expectedResult: c.latestVersion.expectedResult,
          steps: c.latestVersion.steps,
          automationRef: c.automationRef,
          policy,
        });

        let finalStatus = audit.recommendedStatus;
        let finalNote = audit.reviewNote;
        if (
          policy.enabled &&
          policy.autoApproveUnchangedRegression &&
          c.scopeRole === 'regression' &&
          finalStatus === 'needs_human' &&
          !audit.qualityFlags.some((f) => f.severity === 'high') &&
          audit.qualityScore >= policy.minQualityScore
        ) {
          finalStatus = 'ai_approved';
          finalNote = `AI 自动放行（未变更的回归基线用例，质量分 ${audit.qualityScore}/100）`;
        }

        this.db
          .prepare(
            `UPDATE test_cases
             SET review_status = ?, quality_score = ?, quality_flags_json = ?,
                 reviewed_by = ?, review_note = ?, reviewed_at = ?, updated_at = ?
             WHERE id = ?`,
          )
          .run(
            finalStatus,
            audit.qualityScore,
            JSON.stringify(audit.qualityFlags),
            policy.enabled ? 'ai-rule-engine' : '',
            finalNote,
            ts,
            ts,
            c.id,
          );

        evaluated += 1;
        if (finalStatus === 'ai_approved') aiApproved += 1;
        else if (finalStatus === 'needs_human') needsHuman += 1;
        else pending += 1;

        items.push({
          caseKey: c.caseKey,
          reviewStatus: finalStatus,
          qualityScore: audit.qualityScore,
          note: finalNote,
        });
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    this.sse.publish({
      type: 'case:changed',
      projectKey,
      versionName: opts.versionName,
      payload: { evaluated, aiApproved, needsHuman },
    });

    return { evaluated, aiApproved, needsHuman, pending, skippedHumanApproved, items };
  }

  batchApproveAiReviewed(projectKey: string, versionName?: string): { approvedCount: number } {
    const cases = this.listCases(projectKey, {
      versionName,
      reviewStatus: 'ai_approved',
    });
    const ts = nowIso();
    this.db.exec('BEGIN');
    try {
      const stmt = this.db.prepare(
        `UPDATE test_cases
         SET review_status = 'approved', reviewed_by = 'human-batch',
             review_note = COALESCE(NULLIF(review_note, ''), '人工批量认可 AI 审核结果'),
             reviewed_at = ?, updated_at = ?
         WHERE id = ?`,
      );
      for (const c of cases) {
        stmt.run(ts, ts, c.id);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    this.sse.publish({ type: 'case:changed', projectKey, versionName });
    return { approvedCount: cases.length };
  }

  updatePlanScopeRole(
    projectKey: string,
    versionName: string,
    caseKey: string,
    scopeRole: ScopeRole,
  ): void {
    const project = this.getProjectByKey(projectKey);
    const version = this.getVersionByName(project.id, versionName);
    const tc = this.db
      .prepare('SELECT id, current_version_no FROM test_cases WHERE project_id = ? AND case_key = ?')
      .get(project.id, caseKey) as Row | undefined;
    if (!tc) {
      throw Object.assign(new Error(`Test case not found: ${caseKey}`), { statusCode: 404 });
    }
    const latestV = this.db
      .prepare('SELECT id FROM test_case_versions WHERE case_id = ? AND version_no = ?')
      .get(Number(tc.id), Number(tc.current_version_no)) as Row;

    const existing = this.db
      .prepare(
        'SELECT id FROM version_case_plans WHERE release_version_id = ? AND case_id = ?',
      )
      .get(Number(version.id), Number(tc.id)) as Row | undefined;

    if (existing) {
      this.db
        .prepare('UPDATE version_case_plans SET scope_role = ?, updated_at = ? WHERE id = ?')
        .run(scopeRole, nowIso(), Number(existing.id));
    } else {
      this.db
        .prepare(
          `INSERT INTO version_case_plans (release_version_id, case_id, case_version_id, scope_role, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(Number(version.id), Number(tc.id), Number(latestV.id), scopeRole, nowIso());
    }
    this.sse.publish({ type: 'case:changed', projectKey, versionName });
  }

  // ==================== MULTI-ENVIRONMENT MANAGEMENT ====================

  ensureDefaultEnvironments(projectId: number): void {
    const countRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM project_environments WHERE project_id = ?')
      .get(projectId) as Row;
    if (Number(countRow.cnt ?? 0) > 0) return;

    const ts = nowIso();
    const stmt = this.db.prepare(
      `INSERT OR IGNORE INTO project_environments (
        project_id, env_key, label, base_url, color, env_vars_json, description,
        is_default, sort_order, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, '{}', ?, ?, ?, ?, ?)`,
    );
    for (const def of DEFAULT_ENVIRONMENTS) {
      stmt.run(
        projectId,
        def.envKey,
        def.label,
        def.baseUrl,
        def.color,
        def.description,
        def.isDefault ? 1 : 0,
        def.sortOrder,
        ts,
        ts,
      );
    }
  }

  listEnvironments(projectKey: string): ProjectEnvironmentDTO[] {
    const project = this.getProjectByKey(projectKey);
    this.ensureDefaultEnvironments(project.id);
    const rows = this.db
      .prepare(
        `SELECT * FROM project_environments
         WHERE project_id = ?
         ORDER BY sort_order ASC, id ASC`,
      )
      .all(project.id) as Row[];

    return rows.map((r) => ({
      id: Number(r.id),
      projectId: Number(r.project_id),
      envKey: String(r.env_key),
      label: String(r.label),
      baseUrl: String(r.base_url ?? ''),
      color: String(r.color ?? 'sky') as EnvironmentColor,
      envVars: safeJsonParse<Record<string, string>>(r.env_vars_json, {}),
      description: String(r.description ?? ''),
      isDefault: Boolean(r.is_default),
      sortOrder: Number(r.sort_order ?? 10),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  upsertEnvironment(projectKey: string, input: UpsertEnvironmentInput): ProjectEnvironmentDTO {
    const project = this.getProjectByKey(projectKey);
    this.ensureDefaultEnvironments(project.id);
    const ts = nowIso();

    if (input.isDefault) {
      this.db
        .prepare('UPDATE project_environments SET is_default = 0 WHERE project_id = ?')
        .run(project.id);
    }

    const existing = this.db
      .prepare('SELECT id FROM project_environments WHERE project_id = ? AND env_key = ?')
      .get(project.id, input.envKey) as Row | undefined;

    if (existing) {
      this.db
        .prepare(
          `UPDATE project_environments
           SET label = ?, base_url = ?, color = ?, env_vars_json = ?, description = ?,
               is_default = ?, sort_order = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          input.label,
          input.baseUrl ?? '',
          input.color ?? 'sky',
          JSON.stringify(input.envVars ?? {}),
          input.description ?? '',
          input.isDefault ? 1 : 0,
          input.sortOrder ?? 10,
          ts,
          Number(existing.id),
        );
    } else {
      this.db
        .prepare(
          `INSERT INTO project_environments (
            project_id, env_key, label, base_url, color, env_vars_json, description,
            is_default, sort_order, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          project.id,
          input.envKey,
          input.label,
          input.baseUrl ?? '',
          input.color ?? 'sky',
          JSON.stringify(input.envVars ?? {}),
          input.description ?? '',
          input.isDefault ? 1 : 0,
          input.sortOrder ?? 10,
          ts,
          ts,
        );
    }

    this.sse.publish({ type: 'environment:changed', projectKey });
    return this.listEnvironments(projectKey).find((e) => e.envKey === input.envKey)!;
  }

  deleteEnvironment(projectKey: string, envKey: string): void {
    const project = this.getProjectByKey(projectKey);
    const row = this.db
      .prepare('SELECT id, is_default FROM project_environments WHERE project_id = ? AND env_key = ?')
      .get(project.id, envKey) as Row | undefined;
    if (!row) {
      throw Object.assign(new Error(`Environment not found: ${envKey}`), { statusCode: 404 });
    }
    if (envKey === 'local' || Boolean(row.is_default)) {
      throw Object.assign(new Error('不能删除默认环境（local），请先切换默认环境后再删除'), {
        statusCode: 400,
      });
    }
    this.db.prepare('DELETE FROM project_environments WHERE id = ?').run(Number(row.id));
    this.sse.publish({ type: 'environment:changed', projectKey });
  }

  getEnvironmentHealth(projectKey: string, versionName: string): EnvironmentHealthDTO[] {
    const envs = this.listEnvironments(projectKey);
    const allRuns = this.listRuns(projectKey, versionName);

    // Also surface any ad-hoc env key that has runs even if not registered yet
    const knownKeys = new Set(envs.map((e) => e.envKey));
    const extraEnvs: Array<{ envKey: string; label: string; color: EnvironmentColor; baseUrl: string }> = [];
    for (const run of allRuns) {
      if (!knownKeys.has(run.environment)) {
        knownKeys.add(run.environment);
        extraEnvs.push({
          envKey: run.environment,
          label: run.environment,
          color: 'violet',
          baseUrl: '',
        });
      }
    }

    const targets = [
      ...envs.map((e) => ({
        envKey: e.envKey,
        label: e.label,
        color: e.color,
        baseUrl: e.baseUrl,
      })),
      ...extraEnvs,
    ];

    const project = this.getProjectByKey(projectKey);
    const versionRow = this.getVersionByName(project.id, versionName);
    const versionId = Number(versionRow.id);

    return targets.map((env) => {
      const envRuns = allRuns.filter((r) => r.environment === env.envKey);
      const latest = envRuns[0] ?? null;
      if (envRuns.length === 0) {
        return {
          envKey: env.envKey,
          label: env.label,
          color: env.color,
          baseUrl: env.baseUrl,
          runCount: 0,
          latestRunId: null,
          latestRunAt: null,
          passRate: 0,
          passed: 0,
          failed: 0,
          flaky: 0,
          total: 0,
        };
      }
      const effRows = this.getEffectiveResultsRows(versionId, env.envKey);
      let passed = 0;
      let failed = 0;
      let flaky = 0;
      let skipped = 0;
      for (const r of effRows) {
        const st = String(r.status);
        if (st === 'passed') passed += 1;
        else if (st === 'failed' || st === 'blocked') failed += 1;
        else if (st === 'flaky') flaky += 1;
        else if (st === 'skipped') skipped += 1;
      }
      const denom = Math.max(effRows.length - skipped, 0);
      return {
        envKey: env.envKey,
        label: env.label,
        color: env.color,
        baseUrl: env.baseUrl,
        runCount: envRuns.length,
        latestRunId: latest?.id ?? null,
        latestRunAt: latest?.startedAt ?? null,
        passRate: denom > 0 ? Number(((passed / denom) * 100).toFixed(1)) : 0,
        passed,
        failed,
        flaky,
        total: effRows.length,
      };
    });
  }

  // ==================== TEST RUNS & INGESTION ====================

  ingestRun(input: IngestRunInput): TestRunDTO {
    const project = this.getProjectByKey(input.projectKey);
    const environment = (input.environment || 'local').trim().toLowerCase() || 'local';
    let versionRow = this.db
      .prepare('SELECT * FROM release_versions WHERE project_id = ? AND version_name = ?')
      .get(project.id, input.versionName) as Row | undefined;

    if (!versionRow) {
      this.createVersion(input.projectKey, {
        versionName: input.versionName,
        status: 'testing',
        gitBranch: input.gitBranch || project.defaultBranch,
        releaseNotes: '',
        inheritScope: false,
      });
      versionRow = this.getVersionByName(project.id, input.versionName);
    }

    const versionId = Number(versionRow.id);
    const maxRoundRow = this.db
      .prepare(
        'SELECT COALESCE(MAX(round_no), 0) AS max_round FROM test_runs WHERE release_version_id = ?',
      )
      .get(versionId) as Row;
    const roundNo = Number(maxRoundRow.max_round) + 1;

    const startedAt = input.startedAt || nowIso();
    const finishedAt = input.finishedAt || nowIso();

    let passed = 0;
    let failed = 0;
    let flaky = 0;
    let skipped = 0;
    let blocked = 0;
    let totalDuration = 0;

    let runId = 0;

    this.db.exec('BEGIN');
    try {
      const runIns = this.db
        .prepare(
          `INSERT INTO test_runs (
            project_id, release_version_id, environment, round_no, run_type, git_branch, git_commit,
            trigger_source, framework, status, summary_json, started_at, finished_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', '{}', ?, ?)`,
        )
        .run(
          project.id,
          versionId,
          environment,
          roundNo,
          input.runType ?? 'full',
          input.gitBranch || String(versionRow.git_branch || project.defaultBranch),
          input.gitCommit || '',
          input.triggerSource || 'cli',
          input.framework || 'generic',
          startedAt,
          finishedAt,
        );
      runId = Number(runIns.lastInsertRowid);

      const passedCaseIds: number[] = [];

      for (const item of input.results) {
        const { caseId, caseVersionId } = this.resolveOrCreateCaseForResult(
          project.id,
          versionId,
          item,
        );

        const status = item.status;
        if (status === 'passed') {
          passed += 1;
          passedCaseIds.push(caseId);
        } else if (status === 'failed') failed += 1;
        else if (status === 'flaky') flaky += 1;
        else if (status === 'skipped') skipped += 1;
        else if (status === 'blocked') blocked += 1;

        const dur = item.durationMs ?? 0;
        totalDuration += dur;

        const errorSig =
          status === 'failed' || status === 'flaky'
            ? computeErrorSignature(
                item.errorMessage || item.title,
                item.stackTrace || '',
                item.automationRef || item.title,
              )
            : '';

        // Preserve existing triage decision from previous failure of same case+signature in this version
        let triageStatus: TriageStatus = 'untriaged';
        let triageNote = '';
        if (errorSig) {
          const prevTriage = this.db
            .prepare(
              `SELECT tr.triage_status, tr.triage_note
               FROM test_results tr
               JOIN test_runs r ON r.id = tr.run_id
               WHERE r.release_version_id = ? AND tr.case_id = ? AND tr.error_signature = ?
                 AND tr.triage_status != 'untriaged'
               ORDER BY r.started_at DESC, tr.id DESC LIMIT 1`,
            )
            .get(versionId, caseId, errorSig) as Row | undefined;
          if (prevTriage) {
            triageStatus = String(prevTriage.triage_status) as TriageStatus;
            triageNote = String(prevTriage.triage_note ?? '');
          }
        }

        const resIns = this.db
          .prepare(
            `INSERT INTO test_results (
              run_id, case_id, case_version_id, external_id, status, duration_ms,
              error_signature, error_message, stack_trace, assertion_diff_json,
              console_logs_json, network_errors_json, triage_status, triage_note
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            runId,
            caseId,
            caseVersionId,
            item.automationRef || item.caseKey || '',
            status,
            dur,
            errorSig,
            item.errorMessage || '',
            item.stackTrace || '',
            item.assertionDiff ? JSON.stringify(item.assertionDiff) : null,
            JSON.stringify(item.consoleLogs ?? []),
            JSON.stringify(item.networkErrors ?? []),
            triageStatus,
            triageNote,
          );
        const resultId = Number(resIns.lastInsertRowid);

        for (const art of item.artifacts ?? []) {
          let filePath = '';
          let url = art.url || '';
          let sizeBytes = 0;

          if (art.contentBase64) {
            const saved = this.storage.saveBase64({
              projectKey: project.key,
              runId,
              fileName: art.fileName,
              contentBase64: art.contentBase64,
            });
            filePath = saved.filePath;
            url = saved.url;
            sizeBytes = saved.sizeBytes;
          } else {
            filePath = art.fileName;
          }

          this.db
            .prepare(
              `INSERT INTO evidence_artifacts (
                result_id, kind, label, step_index, file_path, url, mime_type, size_bytes, meta_json
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              resultId,
              art.kind,
              art.label || art.fileName,
              art.stepIndex ?? null,
              filePath,
              url,
              art.mimeType || 'image/png',
              sizeBytes,
              JSON.stringify(art.meta ?? {}),
            );
        }
      }

      // Auto-resolve pending fix attempts if those cases now passed
      for (const cid of passedCaseIds) {
        this.db
          .prepare(
            `UPDATE fix_attempts
             SET outcome = 'fixed', to_run_id = ?
             WHERE release_version_id = ? AND case_id = ? AND outcome = 'pending'`,
          )
          .run(runId, versionId, cid);
      }

      const total = input.results.length;
      const executed = total - skipped;
      const summary: RunSummaryStats = {
        total,
        passed,
        failed,
        flaky,
        skipped,
        blocked,
        passRate: executed > 0 ? Number(((passed / executed) * 100).toFixed(1)) : 0,
        durationMs: totalDuration,
      };

      this.db
        .prepare('UPDATE test_runs SET summary_json = ? WHERE id = ?')
        .run(JSON.stringify(summary), runId);

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const run = this.getRunById(runId);
    this.sse.publish({
      type: 'run:ingested',
      projectKey: project.key,
      versionName: input.versionName,
      payload: { runId, roundNo, summary: run.summary },
    });
    return run;
  }

  private resolveOrCreateCaseForResult(
    projectId: number,
    versionId: number,
    item: IngestRunInput['results'][number],
  ): { caseId: number; caseVersionId: number } {
    let tcRow: Row | undefined;

    // Tier 1: explicit caseKey
    if (item.caseKey) {
      tcRow = this.db
        .prepare('SELECT * FROM test_cases WHERE project_id = ? AND case_key = ?')
        .get(projectId, item.caseKey) as Row | undefined;
    }

    // Tier 2: exact automationRef
    if (!tcRow && item.automationRef) {
      tcRow = this.db
        .prepare('SELECT * FROM test_cases WHERE project_id = ? AND automation_ref = ?')
        .get(projectId, item.automationRef) as Row | undefined;
    }

    // Tier 3: [TC-xxxx] tag embedded in title
    if (!tcRow) {
      const match = item.title.match(/\[([A-Z]{2,8}-\d{1,6})\]/i);
      if (match) {
        tcRow = this.db
          .prepare('SELECT * FROM test_cases WHERE project_id = ? AND case_key = ?')
          .get(projectId, match[1].toUpperCase()) as Row | undefined;
      }
    }

    const ts = nowIso();

    // Tier 4: auto-create unlinked draft case so zero test results are ever lost
    if (!tcRow) {
      const featureKey = item.featureKey || 'FEAT-AUTO';
      const featureId = this.ensureFeature(
        projectId,
        featureKey,
        featureKey === 'FEAT-AUTO' ? '自动发现用例（待归类）' : featureKey,
      );
      const countRow = this.db
        .prepare('SELECT COUNT(*) AS cnt FROM test_cases WHERE project_id = ?')
        .get(projectId) as Row;
      const generatedKey =
        item.caseKey || `TC-AUTO-${String(Number(countRow.cnt) + 1).padStart(3, '0')}`;

      const ins = this.db
        .prepare(
          `INSERT INTO test_cases (
            project_id, feature_id, case_key, current_version_no, case_type, priority,
            automation_ref, source, review_status, is_stale, stale_reason, created_at, updated_at
          ) VALUES (?, ?, ?, 1, ?, ?, ?, 'ai_generated', 'pending', 0, '', ?, ?)`,
        )
        .run(
          projectId,
          featureId,
          generatedKey,
          item.caseType ?? 'e2e',
          item.priority ?? 'P1',
          item.automationRef ?? '',
          ts,
          ts,
        );
      const caseId = Number(ins.lastInsertRowid);
      const vIns = this.db
        .prepare(
          `INSERT INTO test_case_versions (
            case_id, version_no, title, preconditions, steps_json, expected_result,
            tags_json, change_note, created_by, created_at
          ) VALUES (?, 1, ?, '', '[]', '', '["auto-discovered"]', 'Auto-created from test run ingestion', 'cli-ingest', ?)`,
        )
        .run(caseId, item.title, ts);
      const caseVersionId = Number(vIns.lastInsertRowid);

      this.db
        .prepare(
          `INSERT OR IGNORE INTO version_case_plans (release_version_id, case_id, case_version_id, scope_role, updated_at)
           VALUES (?, ?, ?, 'added', ?)`,
        )
        .run(versionId, caseId, caseVersionId, ts);

      return { caseId, caseVersionId };
    }

    const caseId = Number(tcRow.id);
    const planRow = this.db
      .prepare(
        'SELECT case_version_id FROM version_case_plans WHERE release_version_id = ? AND case_id = ?',
      )
      .get(versionId, caseId) as Row | undefined;

    if (planRow) {
      return { caseId, caseVersionId: Number(planRow.case_version_id) };
    }

    const latestV = this.db
      .prepare('SELECT id FROM test_case_versions WHERE case_id = ? AND version_no = ?')
      .get(caseId, Number(tcRow.current_version_no)) as Row;
    const caseVersionId = Number(latestV.id);

    this.db
      .prepare(
        `INSERT OR IGNORE INTO version_case_plans (release_version_id, case_id, case_version_id, scope_role, updated_at)
         VALUES (?, ?, ?, 'regression', ?)`,
      )
      .run(versionId, caseId, caseVersionId, ts);

    return { caseId, caseVersionId };
  }

  listRuns(projectKey: string, versionName?: string, environment?: string): TestRunDTO[] {
    const project = this.getProjectByKey(projectKey);
    const conditions = ['r.project_id = ?'];
    const params: Array<string | number> = [project.id];
    if (versionName) {
      conditions.push('rv.version_name = ?');
      params.push(versionName);
    }
    if (environment && environment !== 'all') {
      conditions.push('r.environment = ?');
      params.push(environment);
    }
    const rows = this.db
      .prepare(
        `SELECT r.*, rv.version_name
         FROM test_runs r
         JOIN release_versions rv ON rv.id = r.release_version_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY r.started_at DESC, r.id DESC`,
      )
      .all(...params) as Row[];
    return rows.map(this.mapRun);
  }

  getRunById(runId: number): TestRunDTO {
    const row = this.db
      .prepare(
        `SELECT r.*, rv.version_name
         FROM test_runs r
         JOIN release_versions rv ON rv.id = r.release_version_id
         WHERE r.id = ?`,
      )
      .get(runId) as Row | undefined;
    if (!row) {
      throw Object.assign(new Error(`Run not found: ${runId}`), { statusCode: 404 });
    }
    return this.mapRun(row);
  }

  getRunDetail(runId: number): { run: TestRunDTO; results: TestResultDTO[] } {
    const run = this.getRunById(runId);
    const rows = this.db
      .prepare(
        `SELECT tr.*, tc.case_key, tc.priority, tc.case_type, tc.automation_ref,
                f.feature_key, f.name AS feature_name,
                tcv.version_no AS case_version_no, tcv.title AS case_title
         FROM test_results tr
         JOIN test_cases tc ON tc.id = tr.case_id
         JOIN features f ON f.id = tc.feature_id
         JOIN test_case_versions tcv ON tcv.id = tr.case_version_id
         WHERE tr.run_id = ?
         ORDER BY
           CASE tr.status WHEN 'failed' THEN 0 WHEN 'flaky' THEN 1 WHEN 'blocked' THEN 2 WHEN 'skipped' THEN 3 ELSE 4 END,
           tc.case_key ASC`,
      )
      .all(runId) as Row[];

    const resultIds = rows.map((r) => Number(r.id));
    const artifactsByResult = this.loadArtifactsByResultIds(resultIds);

    const results: TestResultDTO[] = rows.map((r) => {
      const id = Number(r.id);
      return this.mapResult(r, artifactsByResult.get(id) ?? []);
    });

    return { run, results };
  }

  getResultDetail(resultId: number): TestResultDTO {
    const row = this.db
      .prepare(
        `SELECT tr.*, tc.case_key, tc.priority, tc.case_type, tc.automation_ref,
                f.feature_key, f.name AS feature_name,
                tcv.version_no AS case_version_no, tcv.title AS case_title
         FROM test_results tr
         JOIN test_cases tc ON tc.id = tr.case_id
         JOIN features f ON f.id = tc.feature_id
         JOIN test_case_versions tcv ON tcv.id = tr.case_version_id
         WHERE tr.id = ?`,
      )
      .get(resultId) as Row | undefined;
    if (!row) {
      throw Object.assign(new Error(`Result not found: ${resultId}`), { statusCode: 404 });
    }
    const artifacts = this.loadArtifactsByResultIds([resultId]).get(resultId) ?? [];
    return this.mapResult(row, artifacts);
  }

  // ==================== RUN DIFF & VERSION DIFF ====================

  getRunDiff(runAId: number, runBId: number): {
    runA: TestRunDTO;
    runB: TestRunDTO;
    summary: { fixed: number; regression: number; stillFailing: number; added: number; removed: number };
    entries: DiffEntryDTO[];
  } {
    const detailA = this.getRunDetail(runAId);
    const detailB = this.getRunDetail(runBId);
    const mapA = new Map(detailA.results.map((r) => [r.caseKey, r]));
    const mapB = new Map(detailB.results.map((r) => [r.caseKey, r]));
    const keys = Array.from(new Set([...mapA.keys(), ...mapB.keys()])).sort();

    const entries: DiffEntryDTO[] = [];
    let fixed = 0;
    let regression = 0;
    let stillFailing = 0;
    let added = 0;
    let removed = 0;

    for (const key of keys) {
      const a = mapA.get(key);
      const b = mapB.get(key);
      const beforeStatus = a ? a.status : 'missing';
      const afterStatus = b ? b.status : 'missing';

      let changeType: DiffEntryDTO['changeType'] = 'still_passing';
      if (!a && b) {
        changeType = 'added';
        added += 1;
      } else if (a && !b) {
        changeType = 'removed';
        removed += 1;
      } else if (a && b) {
        if ((a.status === 'failed' || a.status === 'flaky') && b.status === 'passed') {
          changeType = 'fixed';
          fixed += 1;
        } else if (a.status === 'passed' && (b.status === 'failed' || b.status === 'flaky')) {
          changeType = 'regression';
          regression += 1;
        } else if (b.status === 'failed' || b.status === 'flaky') {
          changeType = 'still_failing';
          stillFailing += 1;
        } else if (a.status !== b.status) {
          changeType = 'changed';
        }
      }

      const ref = b || a!;
      entries.push({
        caseKey: key,
        title: ref.caseTitle,
        featureName: ref.featureName,
        priority: ref.priority,
        beforeStatus,
        afterStatus,
        beforeVersionNo: a?.caseVersionNo ?? null,
        afterVersionNo: b?.caseVersionNo ?? null,
        changeType,
        afterResultId: b?.id ?? null,
      });
    }

    return {
      runA: detailA.run,
      runB: detailB.run,
      summary: { fixed, regression, stillFailing, added, removed },
      entries,
    };
  }

  getVersionDiff(projectKey: string, fromVersionName: string, toVersionName: string): {
    fromVersion: string;
    toVersion: string;
    summary: { fixed: number; regression: number; stillFailing: number; added: number; removed: number };
    entries: DiffEntryDTO[];
  } {
    const project = this.getProjectByKey(projectKey);
    const vFrom = this.getVersionByName(project.id, fromVersionName);
    const vTo = this.getVersionByName(project.id, toVersionName);

    const casesFrom = new Map(
      this.listCases(projectKey, { versionName: fromVersionName }).map((c) => [c.caseKey, c]),
    );
    const casesTo = new Map(
      this.listCases(projectKey, { versionName: toVersionName }).map((c) => [c.caseKey, c]),
    );

    const effTo = new Map(
      this.getEffectiveResultsRows(Number(vTo.id)).map((r) => [Number(r.case_id), Number(r.id)]),
    );

    const keys = Array.from(new Set([...casesFrom.keys(), ...casesTo.keys()])).sort();
    const entries: DiffEntryDTO[] = [];
    let fixed = 0;
    let regression = 0;
    let stillFailing = 0;
    let added = 0;
    let removed = 0;

    for (const key of keys) {
      const a = casesFrom.get(key);
      const b = casesTo.get(key);
      const beforeStatus = !a || a.scopeRole === 'deprecated' ? 'missing' : (a.effectiveStatus ?? 'untested');
      const afterStatus = !b || b.scopeRole === 'deprecated' ? 'missing' : (b.effectiveStatus ?? 'untested');

      let changeType: DiffEntryDTO['changeType'] = 'still_passing';
      if (beforeStatus === 'missing' && afterStatus !== 'missing') {
        changeType = 'added';
        added += 1;
      } else if (beforeStatus !== 'missing' && afterStatus === 'missing') {
        changeType = 'removed';
        removed += 1;
      } else if ((beforeStatus === 'failed' || beforeStatus === 'flaky') && afterStatus === 'passed') {
        changeType = 'fixed';
        fixed += 1;
      } else if (beforeStatus === 'passed' && (afterStatus === 'failed' || afterStatus === 'flaky')) {
        changeType = 'regression';
        regression += 1;
      } else if (afterStatus === 'failed' || afterStatus === 'flaky') {
        changeType = 'still_failing';
        stillFailing += 1;
      } else if (beforeStatus !== afterStatus) {
        changeType = 'changed';
      }

      const ref = b || a!;
      entries.push({
        caseKey: key,
        title: ref.latestVersion.title,
        featureName: ref.featureName,
        priority: ref.priority,
        beforeStatus,
        afterStatus,
        beforeVersionNo: a?.planCaseVersionNo ?? null,
        afterVersionNo: b?.planCaseVersionNo ?? null,
        changeType,
        afterResultId: b ? effTo.get(b.id) ?? null : null,
      });
    }

    void vFrom;
    return {
      fromVersion: fromVersionName,
      toVersion: toVersionName,
      summary: { fixed, regression, stillFailing, added, removed },
      entries,
    };
  }

  // ==================== EFFECTIVE STATS, MATRIX, DASHBOARD & TIMELINE ====================

  private getEffectiveResultsRows(versionId: number, environment?: string): Row[] {
    const hasEnv = Boolean(environment && environment !== 'all');
    return this.db
      .prepare(
        `WITH ranked AS (
          SELECT
            tr.*,
            r.round_no,
            r.environment,
            r.started_at AS run_started_at,
            ROW_NUMBER() OVER (PARTITION BY tr.case_id ORDER BY r.started_at DESC, tr.id DESC) AS rn
          FROM test_results tr
          JOIN test_runs r ON r.id = tr.run_id
          WHERE r.release_version_id = ?${hasEnv ? ' AND r.environment = ?' : ''}
        )
        SELECT * FROM ranked WHERE rn = 1`,
      )
      .all(...(hasEnv ? [versionId, environment!] : [versionId])) as Row[];
  }

  getVersionEffectiveStats(
    projectId: number,
    versionId: number,
    environment?: string,
  ): VersionEffectiveStats {
    const planRows = this.db
      .prepare(
        `SELECT vcp.case_id, vcp.scope_role, tc.priority, tc.is_stale
         FROM version_case_plans vcp
         JOIN test_cases tc ON tc.id = vcp.case_id
         WHERE vcp.release_version_id = ?`,
      )
      .all(versionId) as Row[];

    const hasEnv = Boolean(environment && environment !== 'all');
    const effRows = this.getEffectiveResultsRows(versionId, environment);
    const effMap = new Map(effRows.map((r) => [Number(r.case_id), String(r.status) as ResultStatus]));

    let plannedTotal = 0;
    let deprecated = 0;
    let staleCount = 0;
    let passed = 0;
    let failed = 0;
    let flaky = 0;
    let skipped = 0;
    let blocked = 0;
    let untested = 0;
    let p0Total = 0;
    let p0Passed = 0;

    for (const p of planRows) {
      const role = String(p.scope_role);
      if (role === 'deprecated') {
        deprecated += 1;
        continue;
      }
      plannedTotal += 1;
      if (Boolean(p.is_stale)) staleCount += 1;
      const isP0 = String(p.priority) === 'P0';
      if (isP0) p0Total += 1;

      const st = effMap.get(Number(p.case_id));
      if (!st) {
        untested += 1;
      } else if (st === 'passed') {
        passed += 1;
        if (isP0) p0Passed += 1;
      } else if (st === 'failed') {
        failed += 1;
      } else if (st === 'flaky') {
        flaky += 1;
      } else if (st === 'skipped') {
        skipped += 1;
      } else if (st === 'blocked') {
        blocked += 1;
      }
    }

    const runCountRow = hasEnv
      ? (this.db
          .prepare(
            'SELECT COUNT(*) AS cnt FROM test_runs WHERE project_id = ? AND release_version_id = ? AND environment = ?',
          )
          .get(projectId, versionId, environment!) as Row)
      : (this.db
          .prepare(
            'SELECT COUNT(*) AS cnt FROM test_runs WHERE project_id = ? AND release_version_id = ?',
          )
          .get(projectId, versionId) as Row);

    const executedTotal = plannedTotal - untested;
    const denominator = Math.max(executedTotal - skipped, 0);

    return {
      plannedTotal,
      executedTotal,
      passed,
      failed,
      flaky,
      skipped,
      blocked,
      untested,
      deprecated,
      staleCount,
      p0Total,
      p0Passed,
      p0PassRate: p0Total > 0 ? Number(((p0Passed / p0Total) * 100).toFixed(1)) : 100,
      overallPassRate: denominator > 0 ? Number(((passed / denominator) * 100).toFixed(1)) : 0,
      runCount: Number(runCountRow.cnt ?? 0),
    };
  }

  getFeatureVersionMatrix(
    projectKey: string,
    versionNames?: string[],
  ): FeatureVersionMatrixDTO {
    const project = this.getProjectByKey(projectKey);
    let versions = this.listVersions(projectKey, false);
    if (versionNames && versionNames.length > 0) {
      const wanted = new Set(versionNames);
      versions = versions.filter((v) => wanted.has(v.versionName));
    }

    const allCases = this.db
      .prepare(
        `SELECT tc.id, tc.case_key, tc.priority, tc.case_type, tc.is_stale,
                f.feature_key, f.name AS feature_name, tcv.title
         FROM test_cases tc
         JOIN features f ON f.id = tc.feature_id
         JOIN test_case_versions tcv ON tcv.case_id = tc.id AND tcv.version_no = tc.current_version_no
         WHERE tc.project_id = ?
         ORDER BY f.sort_order ASC, tc.case_key ASC`,
      )
      .all(project.id) as Row[];

    // Preload plans and effective results per version
    const versionData = new Map<
      number,
      {
        plans: Map<number, { scopeRole: ScopeRole; caseVersionNo: number }>;
        effective: Map<
          number,
          { status: ResultStatus; runId: number; resultId: number; roundNo: number; durationMs: number }
        >;
      }
    >();

    for (const v of versions) {
      const planRows = this.db
        .prepare(
          `SELECT vcp.case_id, vcp.scope_role, tcv.version_no
           FROM version_case_plans vcp
           JOIN test_case_versions tcv ON tcv.id = vcp.case_version_id
           WHERE vcp.release_version_id = ?`,
        )
        .all(v.id) as Row[];
      const plans = new Map(
        planRows.map((p) => [
          Number(p.case_id),
          { scopeRole: String(p.scope_role) as ScopeRole, caseVersionNo: Number(p.version_no) },
        ]),
      );

      const effRows = this.getEffectiveResultsRows(v.id);
      const effective = new Map(
        effRows.map((e) => [
          Number(e.case_id),
          {
            status: String(e.status) as ResultStatus,
            runId: Number(e.run_id),
            resultId: Number(e.id),
            roundNo: Number(e.round_no),
            durationMs: Number(e.duration_ms ?? 0),
          },
        ]),
      );

      versionData.set(v.id, { plans, effective });
    }

    const rows = allCases.map((c) => {
      const caseId = Number(c.id);
      const cells: MatrixCellDTO[] = versions.map((v) => {
        const vd = versionData.get(v.id)!;
        const plan = vd.plans.get(caseId);
        const eff = vd.effective.get(caseId);
        if (!plan) {
          return {
            versionId: v.id,
            versionName: v.versionName,
            scopeRole: null,
            caseVersionNo: null,
            status: 'not_in_plan',
            runId: null,
            resultId: null,
            roundNo: null,
            durationMs: null,
          };
        }
        return {
          versionId: v.id,
          versionName: v.versionName,
          scopeRole: plan.scopeRole,
          caseVersionNo: plan.caseVersionNo,
          status: eff ? eff.status : 'untested',
          runId: eff?.runId ?? null,
          resultId: eff?.resultId ?? null,
          roundNo: eff?.roundNo ?? null,
          durationMs: eff?.durationMs ?? null,
        };
      });

      return {
        featureKey: String(c.feature_key),
        featureName: String(c.feature_name),
        caseId,
        caseKey: String(c.case_key),
        title: String(c.title),
        priority: String(c.priority) as Priority,
        caseType: String(c.case_type) as CaseType,
        isStale: Boolean(c.is_stale),
        cells,
      };
    });

    return {
      projectKey,
      versions: versions.map((v) => ({
        id: v.id,
        versionName: v.versionName,
        status: v.status,
      })),
      rows,
    };
  }

  getCaseTimeline(projectKey: string, caseKey: string): CaseTimelineEventDTO[] {
    const project = this.getProjectByKey(projectKey);
    const tc = this.db
      .prepare('SELECT id FROM test_cases WHERE project_id = ? AND case_key = ?')
      .get(project.id, caseKey) as Row | undefined;
    if (!tc) return [];
    const caseId = Number(tc.id);

    const events: CaseTimelineEventDTO[] = [];

    const versionSnapshots = this.db
      .prepare('SELECT * FROM test_case_versions WHERE case_id = ?')
      .all(caseId) as Row[];
    for (const v of versionSnapshots) {
      events.push({
        timestamp: String(v.created_at),
        kind: 'version_created',
        versionName: `Snapshot @v${Number(v.version_no)}`,
        caseVersionNo: Number(v.version_no),
        title: `用例快照升级至 @v${Number(v.version_no)}`,
        detail: String(v.change_note || v.title),
        meta: { createdBy: String(v.created_by) },
      });
    }

    const execRows = this.db
      .prepare(
        `SELECT tr.id AS result_id, tr.run_id, tr.status, tr.duration_ms, tr.error_message,
                r.round_no, r.started_at, r.git_commit, r.framework,
                rv.version_name, tcv.version_no AS case_version_no
         FROM test_results tr
         JOIN test_runs r ON r.id = tr.run_id
         JOIN release_versions rv ON rv.id = r.release_version_id
         JOIN test_case_versions tcv ON tcv.id = tr.case_version_id
         WHERE tr.case_id = ?`,
      )
      .all(caseId) as Row[];
    for (const e of execRows) {
      events.push({
        timestamp: String(e.started_at),
        kind: 'execution',
        versionName: String(e.version_name),
        caseVersionNo: Number(e.case_version_no),
        title: `${String(e.version_name)} Round #${Number(e.round_no)} 执行${String(e.status).toUpperCase()}`,
        detail: String(e.error_message || `${String(e.framework)} · ${Number(e.duration_ms)}ms`),
        status: String(e.status),
        meta: {
          runId: Number(e.run_id),
          resultId: Number(e.result_id),
          gitCommit: String(e.git_commit ?? ''),
        },
      });
    }

    const fixRows = this.db
      .prepare(
        `SELECT fa.*, rv.version_name
         FROM fix_attempts fa
         JOIN release_versions rv ON rv.id = fa.release_version_id
         WHERE fa.case_id = ?`,
      )
      .all(caseId) as Row[];
    for (const f of fixRows) {
      events.push({
        timestamp: String(f.created_at),
        kind: 'fix_attempt',
        versionName: String(f.version_name),
        title: `AI 修复记录 (${String(f.agent_name)})`,
        detail: String(f.summary),
        status: String(f.outcome),
        meta: { commitSha: String(f.commit_sha ?? '') },
      });
    }

    return events.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  }

  getDashboard(projectKey: string, versionName: string, environment?: string) {
    const project = this.getProjectByKey(projectKey);
    const versionRow = this.getVersionByName(project.id, versionName);
    const versionId = Number(versionRow.id);
    const envFilter = environment && environment !== 'all' ? environment : undefined;

    const stats = this.getVersionEffectiveStats(project.id, versionId, envFilter);
    const runs = this.listRuns(projectKey, versionName, envFilter);
    const allRuns = this.listRuns(projectKey, undefined, envFilter).slice(0, 12).reverse();
    const clusters = this.listFailureClusters(projectKey, versionName, envFilter);
    const gate = this.evaluateQualityGate(projectKey, versionName);
    const fixAttempts = this.listFixAttempts(projectKey, versionName);
    const environmentHealth = this.getEnvironmentHealth(projectKey, versionName);

    const categoryCounts: Record<string, number> = {
      code_bug: 0,
      outdated_case: 0,
      flaky_env: 0,
      unknown: 0,
    };
    for (const c of clusters) {
      categoryCounts[c.suspectedCategory] =
        (categoryCounts[c.suspectedCategory] ?? 0) + c.affectedCount;
    }

    return {
      project,
      versionName,
      environment: envFilter ?? 'all',
      versionStatus: String(versionRow.status) as VersionStatus,
      stats,
      gate,
      environmentHealth,
      recentRuns: runs.slice(0, 8),
      trendRuns: allRuns.map((r) => ({
        runId: r.id,
        label: `${r.versionName} #${r.roundNo}`,
        versionName: r.versionName,
        environment: r.environment,
        passRate: r.summary.passRate,
        passed: r.summary.passed,
        failed: r.summary.failed,
        durationMs: r.summary.durationMs,
        startedAt: r.startedAt,
      })),
      failureCategories: categoryCounts,
      topClusters: clusters.slice(0, 5),
      fixAttemptCount: fixAttempts.length,
    };
  }

  // ==================== AI TRIAGE, CLUSTERING & FIX PACKET ====================

  listFailureClusters(
    projectKey: string,
    versionName: string,
    environment?: string,
  ): FailureClusterDTO[] {
    const project = this.getProjectByKey(projectKey);
    const version = this.getVersionByName(project.id, versionName);
    const versionId = Number(version.id);
    const hasEnv = Boolean(environment && environment !== 'all');

    const effRows = this.db
      .prepare(
        `WITH ranked AS (
          SELECT
            tr.*,
            r.round_no,
            r.environment,
            r.started_at AS run_started_at,
            ROW_NUMBER() OVER (PARTITION BY tr.case_id ORDER BY r.started_at DESC, tr.id DESC) AS rn
          FROM test_results tr
          JOIN test_runs r ON r.id = tr.run_id
          WHERE r.release_version_id = ?${hasEnv ? ' AND r.environment = ?' : ''}
        )
        SELECT ranked.*, tc.case_key, tc.priority, tc.automation_ref,
               tcv.title, tcv.version_no AS case_version_no
        FROM ranked
        JOIN version_case_plans vcp ON vcp.release_version_id = ? AND vcp.case_id = ranked.case_id
        JOIN test_cases tc ON tc.id = ranked.case_id
        JOIN test_case_versions tcv ON tcv.id = ranked.case_version_id
        WHERE ranked.rn = 1
          AND vcp.scope_role != 'deprecated'
          AND ranked.status IN ('failed', 'flaky')
        ORDER BY ranked.run_started_at DESC`,
      )
      .all(...(hasEnv ? [versionId, environment!, versionId] : [versionId, versionId])) as Row[];

    const fixAttempts = this.listFixAttempts(projectKey, versionName);
    const clusterMap = new Map<string, FailureClusterDTO>();

    for (const r of effRows) {
      const sig = String(r.error_signature || 'err_unknown');
      const triageStatus = String(r.triage_status || 'untriaged') as TriageStatus;
      const triageNote = String(r.triage_note || '');
      const errorMessage = String(r.error_message || 'Test failed');

      if (!clusterMap.has(sig)) {
        const relatedAttempts = fixAttempts.filter(
          (fa) => fa.errorSignature === sig || fa.caseId === Number(r.case_id),
        );
        clusterMap.set(sig, {
          errorSignature: sig,
          sampleErrorMessage: errorMessage,
          suspectedCategory: classifyFailureCategory(errorMessage, triageStatus),
          affectedCount: 0,
          triageStatus,
          triageNote,
          affectedCases: [],
          fixAttempts: relatedAttempts,
        });
      }

      const cluster = clusterMap.get(sig)!;
      cluster.affectedCount += 1;
      if (cluster.triageStatus === 'untriaged' && triageStatus !== 'untriaged') {
        cluster.triageStatus = triageStatus;
        cluster.triageNote = triageNote;
        cluster.suspectedCategory = classifyFailureCategory(errorMessage, triageStatus);
      }

      cluster.affectedCases.push({
        resultId: Number(r.id),
        runId: Number(r.run_id),
        roundNo: Number(r.round_no),
        caseId: Number(r.case_id),
        caseKey: String(r.case_key),
        title: String(r.title),
        priority: String(r.priority) as Priority,
        automationRef: String(r.automation_ref ?? ''),
        caseVersionNo: Number(r.case_version_no),
        triageStatus,
      });
    }

    return Array.from(clusterMap.values()).sort((a, b) => b.affectedCount - a.affectedCount);
  }

  updateResultTriage(
    resultId: number,
    input: TriageUpdateInput,
    cascadeSignature = true,
  ): TestResultDTO {
    const row = this.db
      .prepare(
        `SELECT tr.id, tr.error_signature, r.release_version_id, p.key AS project_key, rv.version_name
         FROM test_results tr
         JOIN test_runs r ON r.id = tr.run_id
         JOIN projects p ON p.id = r.project_id
         JOIN release_versions rv ON rv.id = r.release_version_id
         WHERE tr.id = ?`,
      )
      .get(resultId) as Row | undefined;

    if (!row) {
      throw Object.assign(new Error(`Result not found: ${resultId}`), { statusCode: 404 });
    }

    this.db
      .prepare('UPDATE test_results SET triage_status = ?, triage_note = ? WHERE id = ?')
      .run(input.triageStatus, input.triageNote ?? '', resultId);

    if (cascadeSignature && row.error_signature) {
      this.db
        .prepare(
          `UPDATE test_results
           SET triage_status = ?, triage_note = ?
           WHERE error_signature = ?
             AND run_id IN (SELECT id FROM test_runs WHERE release_version_id = ?)`,
        )
        .run(
          input.triageStatus,
          input.triageNote ?? '',
          String(row.error_signature),
          Number(row.release_version_id),
        );
    }

    this.sse.publish({
      type: 'triage:updated',
      projectKey: String(row.project_key),
      versionName: String(row.version_name),
      payload: { resultId, triageStatus: input.triageStatus },
    });

    return this.getResultDetail(resultId);
  }

  generateFixPacket(
    projectKey: string,
    versionName: string,
    opts: { cluster?: string; caseKey?: string } = {},
  ): FixPacketDTO {
    const project = this.getProjectByKey(projectKey);
    const version = this.getVersionByName(project.id, versionName);
    const clusters = this.listFailureClusters(projectKey, versionName);

    let targetCluster: FailureClusterDTO | undefined;
    if (opts.cluster) {
      targetCluster = clusters.find((c) => c.errorSignature === opts.cluster);
    } else if (opts.caseKey) {
      targetCluster = clusters.find((c) =>
        c.affectedCases.some((ac) => ac.caseKey === opts.caseKey),
      );
    } else {
      targetCluster = clusters[0];
    }

    if (!targetCluster) {
      throw Object.assign(
        new Error(`No active failure found for ${projectKey}@${versionName}`),
        { statusCode: 404 },
      );
    }

    const filteredAffected = opts.caseKey
      ? targetCluster.affectedCases.filter((c) => c.caseKey === opts.caseKey)
      : targetCluster.affectedCases;

    const casesPayload: FixPacketDTO['cases'] = [];
    for (const item of filteredAffected) {
      const resDetail = this.getResultDetail(item.resultId);
      const caseVer = this.db
        .prepare('SELECT * FROM test_case_versions WHERE id = ?')
        .get(resDetail.caseVersionId) as Row;

      casesPayload.push({
        caseKey: resDetail.caseKey,
        title: resDetail.caseTitle,
        priority: resDetail.priority,
        caseType: resDetail.caseType,
        caseVersionNo: resDetail.caseVersionNo,
        automationRef: resDetail.automationRef,
        preconditions: String(caseVer?.preconditions ?? ''),
        steps: safeJsonParse<TestStep[]>(caseVer?.steps_json, []),
        expectedResult: String(caseVer?.expected_result ?? ''),
        errorMessage: resDetail.errorMessage,
        condensedStack: condenseStackTrace(resDetail.stackTrace),
        assertionDiff: resDetail.assertionDiff,
        consoleErrors: resDetail.consoleLogs.filter((l) => l.level === 'error' || l.level === 'warn'),
        networkErrors: resDetail.networkErrors,
        evidenceFiles: resDetail.artifacts.map((a) => ({
          kind: a.kind,
          label: a.label,
          localPath: a.filePath,
          url: a.url,
        })),
      });
    }

    const guardrailMap: Record<TriageStatus, string> = {
      confirmed_bug:
        '人工已确认为真实业务缺陷（confirmed_bug）。严禁弱化测试断言、Mock 核心逻辑或添加 .skip 绕过！必须修复业务代码根因后重跑验证。',
      outdated_case:
        '人工已判定为用例过期（outdated_case）。请核对最新需求后更新测试脚本，并通过 `vibelens case upsert` 升级用例快照版本（填写 changeNote）。',
      flaky_env:
        '人工判定为环境/时序波动（flaky_env）。请排查异步等待、竞态条件或测试数据隔离问题，避免使用固定 sleep。',
      waived: '人工已标记豁免（waived），除非明确要求，否则无需阻断发布。',
      untriaged:
        '默认视为真实缺陷处理。请先核查业务代码根因，严禁无故删改断言或跳过测试；若确属需求变更导致预期改变，须同步升级用例快照并说明原因。',
    };

    const sampleCaseKey = casesPayload[0]?.caseKey ?? 'TC-0001';
    const basePacket: Omit<FixPacketDTO, 'markdown'> = {
      generatedAt: nowIso(),
      projectKey,
      versionName,
      errorSignature: targetCluster.errorSignature,
      guardrailInstruction: guardrailMap[targetCluster.triageStatus],
      triageStatus: targetCluster.triageStatus,
      triageNote: targetCluster.triageNote,
      suspectedCategory: targetCluster.suspectedCategory,
      cases: casesPayload,
      previousFixAttempts: targetCluster.fixAttempts.map((a) => ({
        createdAt: a.createdAt,
        commitSha: a.commitSha,
        agentName: a.agentName,
        summary: a.summary,
        outcome: a.outcome,
      })),
      recommendedCliFlow: [
        `# 1. 修复代码后仅重跑受影响测试并局部上报`,
        `vibelens ingest --framework playwright --report ./playwright-report.json --version ${versionName} --partial --json`,
        `# 2. 记录本次修复轮次与 Commit`,
        `vibelens fix record --version ${versionName} --case ${sampleCaseKey} --cluster ${targetCluster.errorSignature} --commit $(git rev-parse --short HEAD) --summary "<填写修复摘要>" --json`,
        `# 3. 校验版本质量门禁`,
        `vibelens gate check --version ${versionName} --json`,
      ],
    };

    void version;
    return {
      ...basePacket,
      markdown: renderFixPacketMarkdown(basePacket),
    };
  }

  recordFixAttempt(projectKey: string, input: RecordFixAttemptInput): FixAttemptDTO {
    const project = this.getProjectByKey(projectKey);
    const version = this.getVersionByName(project.id, input.versionName);

    let caseId: number | null = null;
    if (input.caseKey) {
      const tc = this.db
        .prepare('SELECT id FROM test_cases WHERE project_id = ? AND case_key = ?')
        .get(project.id, input.caseKey) as Row | undefined;
      if (tc) caseId = Number(tc.id);
    }

    const createdAt = nowIso();
    const res = this.db
      .prepare(
        `INSERT INTO fix_attempts (
          project_id, release_version_id, case_id, error_signature, from_run_id, to_run_id,
          commit_sha, agent_name, summary, outcome, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        project.id,
        Number(version.id),
        caseId,
        input.errorSignature || '',
        input.fromRunId ?? null,
        input.toRunId ?? null,
        input.commitSha || '',
        input.agentName || 'local-ai-agent',
        input.summary,
        input.outcome || 'pending',
        createdAt,
      );

    const id = Number(res.lastInsertRowid);
    this.sse.publish({
      type: 'fix:recorded',
      projectKey,
      versionName: input.versionName,
      payload: { fixAttemptId: id, caseKey: input.caseKey },
    });

    return this.listFixAttempts(projectKey, input.versionName).find((f) => f.id === id)!;
  }

  listFixAttempts(projectKey: string, versionName?: string): FixAttemptDTO[] {
    const project = this.getProjectByKey(projectKey);
    const rows = versionName
      ? (this.db
          .prepare(
            `SELECT fa.*, rv.version_name, tc.case_key
             FROM fix_attempts fa
             JOIN release_versions rv ON rv.id = fa.release_version_id
             LEFT JOIN test_cases tc ON tc.id = fa.case_id
             WHERE fa.project_id = ? AND rv.version_name = ?
             ORDER BY fa.created_at DESC, fa.id DESC`,
          )
          .all(project.id, versionName) as Row[])
      : (this.db
          .prepare(
            `SELECT fa.*, rv.version_name, tc.case_key
             FROM fix_attempts fa
             JOIN release_versions rv ON rv.id = fa.release_version_id
             LEFT JOIN test_cases tc ON tc.id = fa.case_id
             WHERE fa.project_id = ?
             ORDER BY fa.created_at DESC, fa.id DESC`,
          )
          .all(project.id) as Row[]);

    return rows.map((r) => ({
      id: Number(r.id),
      projectId: Number(r.project_id),
      releaseVersionId: Number(r.release_version_id),
      versionName: String(r.version_name),
      caseId: r.case_id == null ? null : Number(r.case_id),
      caseKey: r.case_key == null ? null : String(r.case_key),
      errorSignature: String(r.error_signature ?? ''),
      fromRunId: r.from_run_id == null ? null : Number(r.from_run_id),
      toRunId: r.to_run_id == null ? null : Number(r.to_run_id),
      commitSha: String(r.commit_sha ?? ''),
      agentName: String(r.agent_name ?? ''),
      summary: String(r.summary),
      outcome: String(r.outcome) as FixAttemptDTO['outcome'],
      createdAt: String(r.created_at),
    }));
  }

  // ==================== QUALITY GATE ====================

  getQualityGate(projectKey: string): QualityGateRules {
    const project = this.getProjectByKey(projectKey);
    const row = this.db
      .prepare('SELECT rules_json FROM quality_gates WHERE project_id = ?')
      .get(project.id) as Row | undefined;
    return QualityGateRulesSchema.parse(safeJsonParse(row?.rules_json, {}));
  }

  updateQualityGate(projectKey: string, rules: QualityGateRules): QualityGateRules {
    const project = this.getProjectByKey(projectKey);
    const parsed = QualityGateRulesSchema.parse(rules);
    this.db
      .prepare(
        `INSERT INTO quality_gates (project_id, name, rules_json)
         VALUES (?, 'Default Release Gate', ?)
         ON CONFLICT(project_id) DO UPDATE SET rules_json = excluded.rules_json`,
      )
      .run(project.id, JSON.stringify(parsed));
    return parsed;
  }

  evaluateQualityGate(projectKey: string, versionName: string): QualityGateResultDTO {
    const project = this.getProjectByKey(projectKey);
    const versionRow = this.getVersionByName(project.id, versionName);
    const versionId = Number(versionRow.id);
    const rules = this.getQualityGate(projectKey);
    const stats = this.getVersionEffectiveStats(project.id, versionId);
    const clusters = this.listFailureClusters(projectKey, versionName);

    const untriagedFailures = clusters.reduce(
      (sum, c) =>
        sum +
        c.affectedCases.filter((ac) => ac.triageStatus !== 'waived').length,
      0,
    );

    let newRegressions = 0;
    if (versionRow.parent_version_id != null) {
      const parent = this.db
        .prepare('SELECT version_name FROM release_versions WHERE id = ?')
        .get(Number(versionRow.parent_version_id)) as Row | undefined;
      if (parent) {
        const diff = this.getVersionDiff(projectKey, String(parent.version_name), versionName);
        newRegressions = diff.summary.regression;
      }
    }

    const checks: QualityGateResultDTO['checks'] = [
      {
        name: 'P0 核心用例通过率',
        passed: stats.p0PassRate >= rules.p0MustPassRate,
        actual: `${stats.p0PassRate}% (${stats.p0Passed}/${stats.p0Total})`,
        threshold: `>= ${rules.p0MustPassRate}%`,
        detail: stats.p0PassRate >= rules.p0MustPassRate ? '满足 P0 发布标准' : '存在未通过的 P0 核心用例',
      },
      {
        name: '版本总体有效通过率',
        passed: stats.overallPassRate >= rules.minOverallPassRate,
        actual: `${stats.overallPassRate}%`,
        threshold: `>= ${rules.minOverallPassRate}%`,
        detail:
          stats.overallPassRate >= rules.minOverallPassRate
            ? '总体通过率达标'
            : `低于门槛 ${rules.minOverallPassRate}%`,
      },
      {
        name: '跨版本新增回归数',
        passed: newRegressions <= rules.maxNewRegressions,
        actual: `${newRegressions}`,
        threshold: `<= ${rules.maxNewRegressions}`,
        detail: newRegressions === 0 ? '无跨版本新增回归' : `相对父版本新增 ${newRegressions} 项回归`,
      },
      {
        name: '未豁免失败用例数',
        passed: untriagedFailures <= rules.maxUntriagedFailures,
        actual: `${untriagedFailures}`,
        threshold: `<= ${rules.maxUntriagedFailures}`,
        detail:
          untriagedFailures === 0
            ? '无待处理失败项'
            : `仍有 ${untriagedFailures} 条失败未修复或未豁免`,
      },
    ];

    if (rules.blockOnStaleCases) {
      checks.push({
        name: '待复核过期用例（Stale）',
        passed: stats.staleCount === 0,
        actual: `${stats.staleCount}`,
        threshold: '0',
        detail: stats.staleCount === 0 ? '无待复核用例' : `仍有 ${stats.staleCount} 条过期用例待确认`,
      });
    }

    return {
      passed: checks.every((c) => c.passed),
      versionName,
      rules,
      metrics: {
        p0PassRate: stats.p0PassRate,
        overallPassRate: stats.overallPassRate,
        newRegressions,
        untriagedFailures,
        staleCases: stats.staleCount,
      },
      checks,
    };
  }

  // ==================== MAPPERS ====================

  private loadArtifactsByResultIds(resultIds: number[]): Map<number, EvidenceArtifactDTO[]> {
    const map = new Map<number, EvidenceArtifactDTO[]>();
    if (resultIds.length === 0) return map;
    const placeholders = resultIds.map(() => '?').join(',');
    const rows = this.db
      .prepare(
        `SELECT * FROM evidence_artifacts WHERE result_id IN (${placeholders})
         ORDER BY COALESCE(step_index, 9999) ASC, id ASC`,
      )
      .all(...resultIds) as Row[];

    for (const r of rows) {
      const rid = Number(r.result_id);
      if (!map.has(rid)) map.set(rid, []);
      map.get(rid)!.push({
        id: Number(r.id),
        resultId: rid,
        kind: String(r.kind) as EvidenceArtifactDTO['kind'],
        label: String(r.label ?? ''),
        stepIndex: r.step_index == null ? null : Number(r.step_index),
        filePath: String(r.file_path ?? ''),
        url: String(r.url ?? ''),
        mimeType: String(r.mime_type ?? 'image/png'),
        sizeBytes: Number(r.size_bytes ?? 0),
        meta: safeJsonParse<Record<string, unknown>>(r.meta_json, {}),
      });
    }
    return map;
  }

  private mapProject(r: Row): ProjectDTO {
    return {
      id: Number(r.id),
      key: String(r.key),
      name: String(r.name),
      description: String(r.description ?? ''),
      repoPath: String(r.repo_path ?? ''),
      defaultBranch: String(r.default_branch ?? 'main'),
      createdAt: String(r.created_at),
    };
  }

  private mapCaseVersion(r: Row): TestCaseVersionDTO {
    return {
      id: Number(r.id),
      caseId: Number(r.case_id),
      versionNo: Number(r.version_no),
      title: String(r.title),
      preconditions: String(r.preconditions ?? ''),
      steps: safeJsonParse<TestStep[]>(r.steps_json, []),
      expectedResult: String(r.expected_result ?? ''),
      tags: safeJsonParse<string[]>(r.tags_json, []),
      changeNote: String(r.change_note ?? ''),
      createdBy: String(r.created_by ?? ''),
      createdAt: String(r.created_at),
    };
  }

  private mapRun(r: Row): TestRunDTO {
    const defaultSummary: RunSummaryStats = {
      total: 0,
      passed: 0,
      failed: 0,
      flaky: 0,
      skipped: 0,
      blocked: 0,
      passRate: 0,
      durationMs: 0,
    };
    return {
      id: Number(r.id),
      projectId: Number(r.project_id),
      releaseVersionId: Number(r.release_version_id),
      versionName: String(r.version_name),
      environment: String(r.environment || 'local'),
      roundNo: Number(r.round_no),
      runType: String(r.run_type) as TestRunDTO['runType'],
      gitBranch: String(r.git_branch ?? ''),
      gitCommit: String(r.git_commit ?? ''),
      triggerSource: String(r.trigger_source ?? 'cli'),
      framework: String(r.framework ?? 'generic'),
      status: String(r.status) as TestRunDTO['status'],
      summary: safeJsonParse<RunSummaryStats>(r.summary_json, defaultSummary),
      startedAt: String(r.started_at),
      finishedAt: r.finished_at == null ? null : String(r.finished_at),
    };
  }

  private mapResult(r: Row, artifacts: EvidenceArtifactDTO[]): TestResultDTO {
    return {
      id: Number(r.id),
      runId: Number(r.run_id),
      caseId: Number(r.case_id),
      caseKey: String(r.case_key),
      caseTitle: String(r.case_title),
      featureKey: String(r.feature_key),
      featureName: String(r.feature_name),
      priority: String(r.priority) as Priority,
      caseType: String(r.case_type) as CaseType,
      automationRef: String(r.automation_ref ?? ''),
      caseVersionId: Number(r.case_version_id),
      caseVersionNo: Number(r.case_version_no),
      status: String(r.status) as ResultStatus,
      durationMs: Number(r.duration_ms ?? 0),
      errorSignature: String(r.error_signature ?? ''),
      errorMessage: String(r.error_message ?? ''),
      stackTrace: String(r.stack_trace ?? ''),
      assertionDiff: safeJsonParse<AssertionDiff | null>(r.assertion_diff_json, null),
      consoleLogs: safeJsonParse<ConsoleLogEntry[]>(r.console_logs_json, []),
      networkErrors: safeJsonParse<NetworkErrorEntry[]>(r.network_errors_json, []),
      triageStatus: String(r.triage_status || 'untriaged') as TriageStatus,
      triageNote: String(r.triage_note ?? ''),
      artifacts,
    };
  }
}
