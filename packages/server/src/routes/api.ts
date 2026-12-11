import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  AutoReviewPolicySchema,
  CreateDecisionInputSchema,
  CreateLifecycleEventInputSchema,
  CreateProjectInputSchema,
  CreateStepEvidenceInputSchema,
  CreateVersionInputSchema,
  formatMethodologyPromptSection,
  IngestRunInputSchema,
  LifecycleStageIdSchema,
  MethodologyPolicySchema,
  QualityGateRulesSchema,
  RecordFixAttemptInputSchema,
  ResolveDecisionInputSchema,
  ReviewCaseInputSchema,
  ScopeRoleSchema,
  TriggerRunnerInputSchema,
  TriageUpdateInputSchema,
  UpdateDevTaskInputSchema,
  UpdateLifecycleStageInputSchema,
  UpdateVersionInputSchema,
  UpsertDevTaskInputSchema,
  UpsertEnvironmentInputSchema,
  UpsertFeatureInputSchema,
  UpsertRunnerProfileInputSchema,
  UpsertTestCaseInputSchema,
  VersionStatusSchema,
} from '@vibelens/shared';
import {
  INTEGRATION_PROMPTS,
  SKILL_TARGETS,
  VIBELENS_SKILL_MD,
  renderAlwaysOnAgentRules,
  renderCursorRuleMdc,
  renderPromptTemplate,
} from '@vibelens/agent-skill';
import type { PlatformService } from '../services/platformService.js';
import type { LifecycleService } from '../services/lifecycleService.js';
import type { RunnerService } from '../services/runnerService.js';
import type { SseBus } from '../events/sseBus.js';
import type { ServerConfig } from '../config.js';
import { seedDemoProject } from '../seed/seedDemo.js';

export function registerApiRoutes(
  app: FastifyInstance,
  service: PlatformService,
  lifecycle: LifecycleService,
  runner: RunnerService,
  sse: SseBus,
  config: ServerConfig,
): void {
  // Health & Local Server Info
  app.get('/api/v1/health', async () => {
    const projects = service.listProjects();
    return {
      ok: true,
      service: 'vibelens-local-server',
      version: '1.0.0',
      dbPath: config.dbPath,
      artifactsDir: config.artifactsDir,
      projectCount: projects.length,
      timestamp: new Date().toISOString(),
    };
  });

  // SSE Realtime Event Stream
  app.get('/api/v1/events', (req, reply) => {
    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    const unsubscribe = sse.subscribe(reply.raw);
    req.raw.on('close', () => {
      unsubscribe();
    });
  });

  // Seed Demo Data endpoint
  app.post('/api/v1/seed-demo', async (req) => {
    const body = (req.body ?? {}) as { force?: boolean };
    return seedDemoProject(service, Boolean(body.force));
  });

  // ==================== PROJECTS ====================
  app.get('/api/v1/projects', async () => {
    return { items: service.listProjects() };
  });

  app.post('/api/v1/projects', async (req, reply) => {
    const input = CreateProjectInputSchema.parse(req.body);
    const project = service.createProject(input);
    return reply.code(201).send(project);
  });

  app.get('/api/v1/projects/:projectKey', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    return service.getProjectByKey(projectKey);
  });

  app.delete('/api/v1/projects/:projectKey', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    service.deleteProject(projectKey);
    return { ok: true };
  });

  // ==================== FEATURES ====================
  app.get('/api/v1/projects/:projectKey/features', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    return { items: service.listFeatures(projectKey) };
  });

  app.post('/api/v1/projects/:projectKey/features', async (req, reply) => {
    const { projectKey } = req.params as { projectKey: string };
    const input = UpsertFeatureInputSchema.parse(req.body);
    return reply.code(201).send(service.upsertFeature(projectKey, input));
  });

  // ==================== VERSIONS ====================
  app.get('/api/v1/projects/:projectKey/versions', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    return { items: service.listVersions(projectKey, true) };
  });

  app.get('/api/v1/projects/:projectKey/versions/next-suggestions', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const { from, preTag } = req.query as { from?: string; preTag?: 'alpha' | 'beta' | 'rc' };
    return service.getVersionNextSuggestions(
      projectKey,
      from || undefined,
      preTag === 'alpha' || preTag === 'beta' || preTag === 'rc' ? preTag : 'rc',
    );
  });

  app.post('/api/v1/projects/:projectKey/versions/batch-status', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const body = z
      .object({
        versionNames: z.array(z.string().min(1)).min(1),
        status: VersionStatusSchema,
      })
      .parse(req.body);
    return service.batchUpdateVersionStatus(projectKey, body.versionNames, body.status);
  });

  app.post('/api/v1/projects/:projectKey/versions', async (req, reply) => {
    const { projectKey } = req.params as { projectKey: string };
    const input = CreateVersionInputSchema.parse(req.body);
    return reply.code(201).send(service.createVersion(projectKey, input));
  });

  app.patch('/api/v1/projects/:projectKey/versions/:versionName', async (req) => {
    const { projectKey, versionName } = req.params as {
      projectKey: string;
      versionName: string;
    };
    const body = UpdateVersionInputSchema.parse(req.body);
    const updated = service.updateVersion(projectKey, versionName, body);
    if (body.status === 'released') {
      try {
        lifecycle.updateStage(projectKey, 'release', {
          versionName: updated.versionName,
          status: 'completed',
          updatedBy: 'human',
        });
        lifecycle.recordEvent(projectKey, {
          versionName: updated.versionName,
          eventType: 'version_released',
          stageId: 'release',
          actor: 'human',
          title: `版本 ${updated.versionName} 正式验收发布`,
          detail: body.releaseNotes || '人类已完成交付检查并标记为 Released',
        });
      } catch {
        // non-blocking
      }
    }
    return updated;
  });

  app.delete('/api/v1/projects/:projectKey/versions/:versionName', async (req) => {
    const { projectKey, versionName } = req.params as {
      projectKey: string;
      versionName: string;
    };
    service.deleteVersion(projectKey, versionName);
    return { ok: true, deletedVersionName: versionName };
  });

  app.get('/api/v1/projects/:projectKey/versions-diff', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const { from, to } = req.query as { from: string; to: string };
    if (!from || !to) {
      throw Object.assign(new Error('Query params "from" and "to" are required'), {
        statusCode: 400,
      });
    }
    return service.getVersionDiff(projectKey, from, to);
  });

  // ==================== TEST CASES ====================
  app.get('/api/v1/projects/:projectKey/cases', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as Record<string, string | undefined>;
    return {
      items: service.listCases(projectKey, {
        versionName: q.versionName,
        featureKey: q.featureKey,
        priority: q.priority,
        caseType: q.caseType,
        designMethod: q.designMethod,
        scopeRole: q.scopeRole,
        effectiveStatus: q.effectiveStatus,
        reviewStatus: q.reviewStatus,
        staleOnly: q.staleOnly === 'true' || q.staleOnly === '1',
        search: q.search,
      }),
    };
  });

  app.post('/api/v1/projects/:projectKey/cases/upsert', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const body = z
      .object({
        versionName: z.string().optional(),
        cases: z.array(UpsertTestCaseInputSchema).min(1),
      })
      .parse(req.body);
    const result = service.upsertCases(projectKey, body.cases, body.versionName);
    if (body.versionName) {
      try {
        lifecycle.recordEvent(projectKey, {
          versionName: body.versionName,
          eventType: 'cases_synced',
          stageId: 'verification',
          actor: body.cases[0]?.createdBy || 'ai-agent',
          title: `同步 ${body.cases.length} 条测试用例（新增 ${result.created} / 快照升级 ${result.versionUpgraded}）`,
          detail: body.cases
            .slice(0, 3)
            .map((c) => `${c.caseKey} ${c.title}`)
            .join('；'),
        });
      } catch {
        // non-blocking
      }
    }
    return result;
  });

  app.get('/api/v1/projects/:projectKey/cases/:caseKey', async (req) => {
    const { projectKey, caseKey } = req.params as { projectKey: string; caseKey: string };
    return service.getCaseDetail(projectKey, caseKey);
  });

  app.get('/api/v1/projects/:projectKey/cases/:caseKey/diff', async (req) => {
    const { projectKey, caseKey } = req.params as { projectKey: string; caseKey: string };
    const q = req.query as { from?: string; to?: string };
    const fromNo = Number(q.from);
    const toNo = Number(q.to);
    if (!fromNo || !toNo) {
      throw Object.assign(new Error('Query params "from" and "to" version numbers are required'), {
        statusCode: 400,
      });
    }
    return service.getCaseVersionDiff(projectKey, caseKey, fromNo, toNo);
  });

  app.patch('/api/v1/projects/:projectKey/cases/:caseKey/stale', async (req) => {
    const { projectKey, caseKey } = req.params as { projectKey: string; caseKey: string };
    const body = z
      .object({ isStale: z.boolean(), reason: z.string().optional().default('') })
      .parse(req.body);
    return service.markCaseStale(projectKey, caseKey, body.isStale, body.reason);
  });

  app.patch('/api/v1/projects/:projectKey/cases/:caseKey/review', async (req) => {
    const { projectKey, caseKey } = req.params as { projectKey: string; caseKey: string };
    const body = ReviewCaseInputSchema.parse(req.body);
    return service.updateCaseReview(projectKey, caseKey, body);
  });

  app.post('/api/v1/projects/:projectKey/cases/auto-review', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const body = z
      .object({
        versionName: z.string().optional(),
        includeAlreadyReviewed: z.boolean().optional().default(false),
      })
      .parse(req.body ?? {});
    return service.autoReviewCases(projectKey, body);
  });

  app.post('/api/v1/projects/:projectKey/cases/batch-approve-ai', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const body = z
      .object({ versionName: z.string().optional() })
      .parse(req.body ?? {});
    return service.batchApproveAiReviewed(projectKey, body.versionName);
  });

  app.get('/api/v1/projects/:projectKey/review-policy', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    return { policy: service.getReviewPolicy(projectKey) };
  });

  app.put('/api/v1/projects/:projectKey/review-policy', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const policy = AutoReviewPolicySchema.parse(req.body);
    return { policy: service.updateReviewPolicy(projectKey, policy) };
  });

  app.get('/api/v1/projects/:projectKey/methodology-policy', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    return { policy: service.getMethodologyPolicy(projectKey) };
  });

  app.put('/api/v1/projects/:projectKey/methodology-policy', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const policy = MethodologyPolicySchema.parse(req.body);
    return { policy: service.updateMethodologyPolicy(projectKey, policy) };
  });

  app.get('/api/v1/projects/:projectKey/methodology-coverage', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as { versionName?: string };
    return service.getMethodologyCoverage(projectKey, q.versionName);
  });

  app.patch('/api/v1/projects/:projectKey/versions/:versionName/plan/:caseKey', async (req) => {
    const { projectKey, versionName, caseKey } = req.params as {
      projectKey: string;
      versionName: string;
      caseKey: string;
    };
    const body = z.object({ scopeRole: ScopeRoleSchema }).parse(req.body);
    service.updatePlanScopeRole(projectKey, versionName, caseKey, body.scopeRole);
    return { ok: true };
  });

  // ==================== RUNS, INGESTION & DIFF ====================
  app.post('/api/v1/runs/ingest', async (req, reply) => {
    const input = IngestRunInputSchema.parse(req.body);
    const run = service.ingestRun(input);
    try {
      lifecycle.recordEvent(input.projectKey, {
        versionName: input.versionName,
        eventType: 'run_ingested',
        stageId: 'verification',
        actor: input.triggerSource || 'cli',
        title: `上报第 #${run.roundNo} 轮测试执行（${run.framework} · 通过率 ${run.summary.passRate}%）`,
        detail: `通过 ${run.summary.passed} / 失败 ${run.summary.failed} / 共 ${run.summary.total} 条`,
      });
    } catch {
      // non-blocking
    }
    return reply.code(201).send(run);
  });

  app.get('/api/v1/projects/:projectKey/runs', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as { versionName?: string; environment?: string };
    return { items: service.listRuns(projectKey, q.versionName, q.environment) };
  });

  app.get('/api/v1/runs/:runId', async (req) => {
    const { runId } = req.params as { runId: string };
    return service.getRunDetail(Number(runId));
  });

  app.get('/api/v1/runs-diff', async (req) => {
    const q = req.query as { runA?: string; runB?: string };
    const a = Number(q.runA);
    const b = Number(q.runB);
    if (!a || !b) {
      throw Object.assign(new Error('Query params "runA" and "runB" are required'), {
        statusCode: 400,
      });
    }
    return service.getRunDiff(a, b);
  });

  app.get('/api/v1/results/:resultId', async (req) => {
    const { resultId } = req.params as { resultId: string };
    return service.getResultDetail(Number(resultId));
  });

  // ==================== DASHBOARD & MATRIX ====================
  app.get('/api/v1/projects/:projectKey/dashboard', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as { versionName?: string; environment?: string };
    let versionName = q.versionName;
    if (!versionName) {
      const versions = service.listVersions(projectKey, false);
      if (versions.length === 0) {
        return { empty: true, project: service.getProjectByKey(projectKey) };
      }
      versionName = versions[versions.length - 1].versionName;
    }
    return service.getDashboard(projectKey, versionName, q.environment);
  });

  app.get('/api/v1/projects/:projectKey/matrix', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as { versions?: string };
    const versionNames = q.versions
      ? q.versions
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    return service.getFeatureVersionMatrix(projectKey, versionNames);
  });

  // ==================== AI TRIAGE, FIX PACKET & FIX LOOP ====================
  app.get('/api/v1/projects/:projectKey/triage', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as { versionName: string; environment?: string };
    if (!q.versionName) {
      throw Object.assign(new Error('versionName is required'), { statusCode: 400 });
    }
    return { items: service.listFailureClusters(projectKey, q.versionName, q.environment) };
  });

  app.patch('/api/v1/results/:resultId/triage', async (req) => {
    const { resultId } = req.params as { resultId: string };
    const body = TriageUpdateInputSchema.extend({
      cascadeSignature: z.boolean().optional().default(true),
    }).parse(req.body);
    return service.updateResultTriage(
      Number(resultId),
      { triageStatus: body.triageStatus, triageNote: body.triageNote },
      body.cascadeSignature,
    );
  });

  app.get('/api/v1/projects/:projectKey/fix-packet', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as { versionName: string; cluster?: string; caseKey?: string };
    if (!q.versionName) {
      throw Object.assign(new Error('versionName is required'), { statusCode: 400 });
    }
    return service.generateFixPacket(projectKey, q.versionName, {
      cluster: q.cluster,
      caseKey: q.caseKey,
    });
  });

  app.post('/api/v1/projects/:projectKey/fix-attempts', async (req, reply) => {
    const { projectKey } = req.params as { projectKey: string };
    const input = RecordFixAttemptInputSchema.parse(req.body);
    const created = service.recordFixAttempt(projectKey, input);
    try {
      lifecycle.recordEvent(projectKey, {
        versionName: input.versionName,
        eventType: 'fix_recorded',
        stageId: 'verification',
        actor: input.agentName || 'ai-agent',
        title: `记录 AI 修复轮次${input.caseKey ? ` (${input.caseKey})` : ''}`,
        detail: `${input.summary}${input.commitSha ? ` · Commit ${input.commitSha}` : ''}`,
      });
    } catch {
      // non-blocking
    }
    return reply.code(201).send(created);
  });

  app.get('/api/v1/projects/:projectKey/fix-attempts', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as { versionName?: string };
    return { items: service.listFixAttempts(projectKey, q.versionName) };
  });

  // ==================== QUALITY GATE ====================
  app.get('/api/v1/projects/:projectKey/gate', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as { versionName?: string };
    if (q.versionName) {
      return service.evaluateQualityGate(projectKey, q.versionName);
    }
    return { rules: service.getQualityGate(projectKey) };
  });

  app.put('/api/v1/projects/:projectKey/gate', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const rules = QualityGateRulesSchema.parse(req.body);
    return { rules: service.updateQualityGate(projectKey, rules) };
  });

  // ==================== VIBECODING LIFECYCLE, TASKS & DECISIONS ====================
  app.get('/api/v1/projects/:projectKey/lifecycle', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as { versionName?: string };
    return lifecycle.getLifecycleOverview(projectKey, q.versionName);
  });

  app.patch('/api/v1/projects/:projectKey/lifecycle/stages/:stageId', async (req) => {
    const { projectKey, stageId } = req.params as { projectKey: string; stageId: string };
    const parsedStageId = LifecycleStageIdSchema.parse(stageId);
    const body = UpdateLifecycleStageInputSchema.parse(req.body ?? {});
    return lifecycle.updateStage(projectKey, parsedStageId, body);
  });

  app.get('/api/v1/projects/:projectKey/tasks', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as Record<string, string | undefined>;
    return {
      items: lifecycle.listTasks(projectKey, {
        versionName: q.versionName,
        status: q.status,
        featureKey: q.featureKey,
        stageId: q.stageId,
        search: q.search,
      }),
    };
  });

  app.post('/api/v1/projects/:projectKey/tasks/upsert', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const body = z
      .object({
        versionName: z.string().optional(),
        actor: z.string().optional().default('ai-agent'),
        tasks: z.array(UpsertDevTaskInputSchema).min(1),
      })
      .parse(req.body);
    return lifecycle.upsertTasks(projectKey, body.tasks, body.versionName, body.actor);
  });

  app.patch('/api/v1/projects/:projectKey/tasks/:taskKey', async (req) => {
    const { projectKey, taskKey } = req.params as { projectKey: string; taskKey: string };
    const q = req.query as { versionName?: string };
    const body = UpdateDevTaskInputSchema.extend({ versionName: z.string().optional() }).parse(
      req.body ?? {},
    );
    return lifecycle.updateTask(projectKey, taskKey, body, body.versionName || q.versionName);
  });

  app.delete('/api/v1/projects/:projectKey/tasks/:taskKey', async (req) => {
    const { projectKey, taskKey } = req.params as { projectKey: string; taskKey: string };
    const q = req.query as { versionName?: string };
    lifecycle.deleteTask(projectKey, taskKey, q.versionName);
    return { ok: true };
  });

  app.get('/api/v1/projects/:projectKey/tasks/:taskKey/detail', async (req) => {
    const { projectKey, taskKey } = req.params as { projectKey: string; taskKey: string };
    const q = req.query as { versionName?: string };
    return lifecycle.getTaskDetail(projectKey, taskKey, q.versionName);
  });

  app.post('/api/v1/projects/:projectKey/tasks/:taskKey/evidences', async (req, reply) => {
    const { projectKey, taskKey } = req.params as { projectKey: string; taskKey: string };
    const input = CreateStepEvidenceInputSchema.parse(req.body);
    return reply.code(201).send(lifecycle.addStepEvidence(projectKey, 'task', taskKey, input));
  });

  app.get('/api/v1/projects/:projectKey/decisions', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as { versionName?: string; status?: string };
    return { items: lifecycle.listDecisions(projectKey, q) };
  });

  app.post('/api/v1/projects/:projectKey/decisions', async (req, reply) => {
    const { projectKey } = req.params as { projectKey: string };
    const input = CreateDecisionInputSchema.parse(req.body);
    return reply.code(201).send(lifecycle.createDecision(projectKey, input));
  });

  app.get('/api/v1/projects/:projectKey/decisions/:decisionKey/detail', async (req) => {
    const { projectKey, decisionKey } = req.params as {
      projectKey: string;
      decisionKey: string;
    };
    const q = req.query as { versionName?: string };
    return lifecycle.getDecisionDetail(projectKey, decisionKey, q.versionName);
  });

  app.post('/api/v1/projects/:projectKey/decisions/:decisionKey/evidences', async (req, reply) => {
    const { projectKey, decisionKey } = req.params as {
      projectKey: string;
      decisionKey: string;
    };
    const input = CreateStepEvidenceInputSchema.parse(req.body);
    return reply
      .code(201)
      .send(lifecycle.addStepEvidence(projectKey, 'decision', decisionKey, input));
  });

  app.delete('/api/v1/evidences/:evidenceId', async (req) => {
    const { evidenceId } = req.params as { evidenceId: string };
    lifecycle.deleteStepEvidence(Number(evidenceId));
    return { ok: true };
  });

  app.patch('/api/v1/projects/:projectKey/decisions/:decisionKey', async (req) => {
    const { projectKey, decisionKey } = req.params as {
      projectKey: string;
      decisionKey: string;
    };
    const q = req.query as { versionName?: string };
    const body = ResolveDecisionInputSchema.extend({ versionName: z.string().optional() }).parse(
      req.body,
    );
    return lifecycle.resolveDecision(
      projectKey,
      decisionKey,
      body,
      body.versionName || q.versionName,
    );
  });

  app.post('/api/v1/projects/:projectKey/events', async (req, reply) => {
    const { projectKey } = req.params as { projectKey: string };
    const input = CreateLifecycleEventInputSchema.parse(req.body);
    return reply.code(201).send(lifecycle.recordEvent(projectKey, input));
  });

  app.get('/api/v1/projects/:projectKey/release-report', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as { versionName?: string };
    return lifecycle.getReleaseReport(projectKey, q.versionName);
  });

  // ==================== AGENT SKILL & PROMPTS ====================
  app.get('/api/v1/agent-integration', async (req) => {
    const q = req.query as {
      projectKey?: string;
      versionName?: string;
      baseVersion?: string;
    };
    const serverUrl = `http://${config.host}:${config.port}`;
    let methodologySection: string | undefined;
    let methodologyPolicy = MethodologyPolicySchema.parse({});
    if (q.projectKey) {
      try {
        methodologyPolicy = service.getMethodologyPolicy(q.projectKey);
        methodologySection = formatMethodologyPromptSection(methodologyPolicy);
      } catch {
        // Project may not exist yet; fall back to default methodology section
      }
    }
    const prompts = INTEGRATION_PROMPTS.map((item) => ({
      ...item,
      rendered: renderPromptTemplate(item.id, {
        projectKey: q.projectKey,
        versionName: q.versionName,
        baseVersion: q.baseVersion,
        serverUrl,
        methodologySection,
      }),
    }));
    return {
      serverUrl,
      skillMarkdown: VIBELENS_SKILL_MD,
      alwaysOnRulesMarkdown: renderAlwaysOnAgentRules(),
      cursorRuleMdc: renderCursorRuleMdc(),
      targets: SKILL_TARGETS,
      methodologyPolicy,
      prompts,
    };
  });

  // ==================== MULTI-ENVIRONMENT & LOCAL RUNNER / SCHEDULER ====================
  app.get('/api/v1/projects/:projectKey/environments', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    return { items: service.listEnvironments(projectKey) };
  });

  app.post('/api/v1/projects/:projectKey/environments', async (req, reply) => {
    const { projectKey } = req.params as { projectKey: string };
    const input = UpsertEnvironmentInputSchema.parse(req.body);
    return reply.code(201).send(service.upsertEnvironment(projectKey, input));
  });

  app.delete('/api/v1/projects/:projectKey/environments/:envKey', async (req) => {
    const { projectKey, envKey } = req.params as { projectKey: string; envKey: string };
    service.deleteEnvironment(projectKey, envKey);
    return { ok: true, deletedEnvKey: envKey };
  });

  app.get('/api/v1/projects/:projectKey/environments/health', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as { versionName?: string };
    let versionName = q.versionName;
    if (!versionName) {
      const versions = service.listVersions(projectKey, false);
      if (versions.length === 0) return { items: [] };
      versionName = versions[versions.length - 1].versionName;
    }
    return { items: service.getEnvironmentHealth(projectKey, versionName) };
  });

  app.get('/api/v1/projects/:projectKey/runners', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    return { items: runner.listRunners(projectKey) };
  });

  app.get('/api/v1/projects/:projectKey/runners/detect', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    return runner.detectProjectRunners(projectKey);
  });

  app.post('/api/v1/projects/:projectKey/runners', async (req, reply) => {
    const { projectKey } = req.params as { projectKey: string };
    const input = UpsertRunnerProfileInputSchema.parse(req.body);
    return reply.code(201).send(runner.upsertRunner(projectKey, input));
  });

  app.delete('/api/v1/projects/:projectKey/runners/:runnerKey', async (req) => {
    const { projectKey, runnerKey } = req.params as { projectKey: string; runnerKey: string };
    runner.deleteRunner(projectKey, runnerKey);
    return { ok: true, deletedRunnerKey: runnerKey };
  });

  app.post('/api/v1/projects/:projectKey/runners/trigger', async (req, reply) => {
    const { projectKey } = req.params as { projectKey: string };
    const input = TriggerRunnerInputSchema.parse(req.body);
    return reply.code(202).send(runner.triggerRunner(projectKey, input));
  });

  app.get('/api/v1/projects/:projectKey/runner-executions', async (req) => {
    const { projectKey } = req.params as { projectKey: string };
    const q = req.query as { limit?: string };
    return { items: runner.listExecutions(projectKey, Number(q.limit || 30)) };
  });

  app.get('/api/v1/runner-executions/:executionId', async (req) => {
    const { executionId } = req.params as { executionId: string };
    return runner.getExecution(Number(executionId));
  });

  app.post('/api/v1/runner-executions/:executionId/cancel', async (req) => {
    const { executionId } = req.params as { executionId: string };
    return runner.cancelExecution(Number(executionId));
  });
}
