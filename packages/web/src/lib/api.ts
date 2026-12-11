import type {
  AutoReviewPolicy,
  CaseTimelineEventDTO,
  CreateDecisionInput,
  CreateLifecycleEventInput,
  CreateProjectInput,
  CreateStepEvidenceInput,
  CreateVersionInput,
  DecisionDetailDTO,
  DetectedRunnerSuggestionDTO,
  DevTaskDTO,
  DiffEntryDTO,
  EnvironmentHealthDTO,
  FailureClusterDTO,
  FeatureDTO,
  FeatureVersionMatrixDTO,
  FixAttemptDTO,
  FixPacketDTO,
  LifecycleEventDTO,
  LifecycleOverviewDTO,
  LifecycleStageId,
  LifecycleStageStateDTO,
  LifecycleStepEvidenceDTO,
  MethodologyCoverageReportDTO,
  MethodologyPolicy,
  ProjectDecisionDTO,
  ProjectDTO,
  ProjectEnvironmentDTO,
  PrereleaseTag,
  QualityGateResultDTO,
  QualityGateRules,
  ReleaseReportDTO,
  ReleaseVersionDTO,
  ResolveDecisionInput,
  ReviewCaseInput,
  RunnerExecutionDTO,
  ScopeRole,
  SemverSuggestion,
  TaskDetailDTO,
  TestCaseDTO,
  TestCaseVersionDTO,
  TestResultDTO,
  TestRunDTO,
  TestRunnerProfileDTO,
  TriggerRunnerInput,
  TriageUpdateInput,
  UpdateDevTaskInput,
  UpdateLifecycleStageInput,
  UpdateVersionInput,
  UpsertDevTaskInput,
  UpsertEnvironmentInput,
  UpsertFeatureInput,
  UpsertRunnerProfileInput,
  UpsertTestCaseInput,
  VersionEffectiveStats,
  VersionHealthIssue,
  VersionStatus,
} from '@vibelens/shared';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(errBody.error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export interface HealthResponse {
  ok: boolean;
  service: string;
  version: string;
  dbPath: string;
  artifactsDir: string;
  projectCount: number;
  timestamp: string;
}

export interface DashboardResponse {
  empty?: boolean;
  project: ProjectDTO;
  versionName: string;
  environment?: string;
  versionStatus: VersionStatus;
  stats: VersionEffectiveStats;
  gate: QualityGateResultDTO;
  environmentHealth?: EnvironmentHealthDTO[];
  recentRuns: TestRunDTO[];
  trendRuns: Array<{
    runId: number;
    label: string;
    versionName: string;
    environment?: string;
    passRate: number;
    passed: number;
    failed: number;
    durationMs: number;
    startedAt: string;
  }>;
  failureCategories: Record<string, number>;
  topClusters: FailureClusterDTO[];
  fixAttemptCount: number;
}

export interface AgentIntegrationResponse {
  serverUrl: string;
  skillMarkdown: string;
  alwaysOnRulesMarkdown?: string;
  cursorRuleMdc: string;
  targets: Array<{
    id: 'claude' | 'cursor' | 'codex' | 'agents';
    label: string;
    relativePath: string;
    description: string;
  }>;
  methodologyPolicy?: MethodologyPolicy;
  prompts: Array<{
    id: string;
    stage?: string;
    title: string;
    badge: string;
    description: string;
    template: string;
    rendered: string;
  }>;
}

export const api = {
  getHealth: () => request<HealthResponse>('/api/v1/health'),
  seedDemo: (force = false) =>
    request<{ seeded: boolean; projectKey: string }>('/api/v1/seed-demo', {
      method: 'POST',
      body: JSON.stringify({ force }),
    }),

  listProjects: () => request<{ items: ProjectDTO[] }>('/api/v1/projects').then((r) => r.items),
  createProject: (input: CreateProjectInput) =>
    request<ProjectDTO>('/api/v1/projects', { method: 'POST', body: JSON.stringify(input) }),
  deleteProject: (projectKey: string) =>
    request<{ ok: boolean }>(`/api/v1/projects/${encodeURIComponent(projectKey)}`, {
      method: 'DELETE',
    }),

  listFeatures: (projectKey: string) =>
    request<{ items: FeatureDTO[] }>(`/api/v1/projects/${projectKey}/features`).then(
      (r) => r.items,
    ),
  upsertFeature: (projectKey: string, input: UpsertFeatureInput) =>
    request<FeatureDTO>(`/api/v1/projects/${projectKey}/features`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  listVersions: (projectKey: string) =>
    request<{ items: ReleaseVersionDTO[] }>(`/api/v1/projects/${projectKey}/versions`).then(
      (r) => r.items,
    ),
  getVersionNextSuggestions: (projectKey: string, from?: string, preTag?: PrereleaseTag) => {
    const sp = new URLSearchParams();
    if (from) sp.set('from', from);
    if (preTag) sp.set('preTag', preTag);
    return request<{
      baseVersion: string | null;
      phase: 'initial' | 'zero_major_dev' | 'stable_evolution';
      suggestions: SemverSuggestion[];
      healthIssues: VersionHealthIssue[];
    }>(`/api/v1/projects/${projectKey}/versions/next-suggestions?${sp.toString()}`);
  },
  createVersion: (projectKey: string, input: CreateVersionInput) =>
    request<ReleaseVersionDTO>(`/api/v1/projects/${projectKey}/versions`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateVersion: (projectKey: string, versionName: string, input: UpdateVersionInput) =>
    request<ReleaseVersionDTO>(
      `/api/v1/projects/${projectKey}/versions/${encodeURIComponent(versionName)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    ),
  updateVersionStatus: (
    projectKey: string,
    versionName: string,
    status: VersionStatus,
    releaseNotes?: string,
  ) =>
    request<ReleaseVersionDTO>(
      `/api/v1/projects/${projectKey}/versions/${encodeURIComponent(versionName)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status, ...(releaseNotes !== undefined ? { releaseNotes } : {}) }),
      },
    ),
  batchUpdateVersionStatus: (
    projectKey: string,
    versionNames: string[],
    status: VersionStatus,
  ) =>
    request<{ updated: number; versions: ReleaseVersionDTO[] }>(
      `/api/v1/projects/${projectKey}/versions/batch-status`,
      {
        method: 'POST',
        body: JSON.stringify({ versionNames, status }),
      },
    ),
  deleteVersion: (projectKey: string, versionName: string) =>
    request<{ ok: boolean; deletedVersionName: string }>(
      `/api/v1/projects/${projectKey}/versions/${encodeURIComponent(versionName)}`,
      { method: 'DELETE' },
    ),
  getVersionDiff: (projectKey: string, from: string, to: string) =>
    request<{
      fromVersion: string;
      toVersion: string;
      summary: { fixed: number; regression: number; stillFailing: number; added: number; removed: number };
      entries: DiffEntryDTO[];
    }>(
      `/api/v1/projects/${projectKey}/versions-diff?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ),

  listCases: (projectKey: string, params: Record<string, string | boolean | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '' && v !== false) sp.set(k, String(v));
    }
    return request<{ items: TestCaseDTO[] }>(
      `/api/v1/projects/${projectKey}/cases?${sp.toString()}`,
    ).then((r) => r.items);
  },
  getCaseDetail: (projectKey: string, caseKey: string) =>
    request<{
      testCase: TestCaseDTO;
      versions: TestCaseVersionDTO[];
      plans: Array<{ versionName: string; scopeRole: ScopeRole; caseVersionNo: number }>;
      timeline: CaseTimelineEventDTO[];
    }>(`/api/v1/projects/${projectKey}/cases/${encodeURIComponent(caseKey)}`),
  getCaseVersionDiff: (projectKey: string, caseKey: string, from: number, to: number) =>
    request<{
      caseKey: string;
      fromVersion: TestCaseVersionDTO;
      toVersion: TestCaseVersionDTO;
      fields: Array<{ field: string; label: string; before: string; after: string; changed: boolean }>;
    }>(`/api/v1/projects/${projectKey}/cases/${encodeURIComponent(caseKey)}/diff?from=${from}&to=${to}`),
  upsertCases: (projectKey: string, versionName: string | undefined, cases: UpsertTestCaseInput[]) =>
    request(`/api/v1/projects/${projectKey}/cases/upsert`, {
      method: 'POST',
      body: JSON.stringify({ versionName, cases }),
    }),
  markCaseStale: (projectKey: string, caseKey: string, isStale: boolean, reason = '') =>
    request<TestCaseDTO>(
      `/api/v1/projects/${projectKey}/cases/${encodeURIComponent(caseKey)}/stale`,
      { method: 'PATCH', body: JSON.stringify({ isStale, reason }) },
    ),
  updateCaseReview: (projectKey: string, caseKey: string, input: ReviewCaseInput) =>
    request<TestCaseDTO>(
      `/api/v1/projects/${projectKey}/cases/${encodeURIComponent(caseKey)}/review`,
      { method: 'PATCH', body: JSON.stringify(input) },
    ),
  autoReviewCases: (projectKey: string, versionName?: string, includeAlreadyReviewed = false) =>
    request<{
      evaluated: number;
      aiApproved: number;
      needsHuman: number;
      pending: number;
      skippedHumanApproved: number;
    }>(`/api/v1/projects/${projectKey}/cases/auto-review`, {
      method: 'POST',
      body: JSON.stringify({ versionName, includeAlreadyReviewed }),
    }),
  batchApproveAiReviewed: (projectKey: string, versionName?: string) =>
    request<{ approvedCount: number }>(`/api/v1/projects/${projectKey}/cases/batch-approve-ai`, {
      method: 'POST',
      body: JSON.stringify({ versionName }),
    }),
  getReviewPolicy: (projectKey: string) =>
    request<{ policy: AutoReviewPolicy }>(`/api/v1/projects/${projectKey}/review-policy`).then(
      (r) => r.policy,
    ),
  updateReviewPolicy: (projectKey: string, policy: AutoReviewPolicy) =>
    request<{ policy: AutoReviewPolicy }>(`/api/v1/projects/${projectKey}/review-policy`, {
      method: 'PUT',
      body: JSON.stringify(policy),
    }),
  getMethodologyPolicy: (projectKey: string) =>
    request<{ policy: MethodologyPolicy }>(
      `/api/v1/projects/${projectKey}/methodology-policy`,
    ).then((r) => r.policy),
  updateMethodologyPolicy: (projectKey: string, policy: MethodologyPolicy) =>
    request<{ policy: MethodologyPolicy }>(
      `/api/v1/projects/${projectKey}/methodology-policy`,
      {
        method: 'PUT',
        body: JSON.stringify(policy),
      },
    ),
  getMethodologyCoverage: (projectKey: string, versionName?: string) =>
    request<MethodologyCoverageReportDTO>(
      `/api/v1/projects/${projectKey}/methodology-coverage${versionName ? `?versionName=${encodeURIComponent(versionName)}` : ''}`,
    ),
  updatePlanScopeRole: (
    projectKey: string,
    versionName: string,
    caseKey: string,
    scopeRole: ScopeRole,
  ) =>
    request(
      `/api/v1/projects/${projectKey}/versions/${encodeURIComponent(versionName)}/plan/${encodeURIComponent(caseKey)}`,
      { method: 'PATCH', body: JSON.stringify({ scopeRole }) },
    ),

  listRuns: (projectKey: string, versionName?: string, environment?: string) => {
    const sp = new URLSearchParams();
    if (versionName) sp.set('versionName', versionName);
    if (environment && environment !== 'all') sp.set('environment', environment);
    const qs = sp.toString();
    return request<{ items: TestRunDTO[] }>(
      `/api/v1/projects/${projectKey}/runs${qs ? `?${qs}` : ''}`,
    ).then((r) => r.items);
  },
  getRunDetail: (runId: number) =>
    request<{ run: TestRunDTO; results: TestResultDTO[] }>(`/api/v1/runs/${runId}`),
  getRunDiff: (runA: number, runB: number) =>
    request<{
      runA: TestRunDTO;
      runB: TestRunDTO;
      summary: { fixed: number; regression: number; stillFailing: number; added: number; removed: number };
      entries: DiffEntryDTO[];
    }>(`/api/v1/runs-diff?runA=${runA}&runB=${runB}`),
  getResultDetail: (resultId: number) => request<TestResultDTO>(`/api/v1/results/${resultId}`),

  getDashboard: (projectKey: string, versionName?: string, environment?: string) => {
    const sp = new URLSearchParams();
    if (versionName) sp.set('versionName', versionName);
    if (environment && environment !== 'all') sp.set('environment', environment);
    const qs = sp.toString();
    return request<DashboardResponse>(
      `/api/v1/projects/${projectKey}/dashboard${qs ? `?${qs}` : ''}`,
    );
  },
  getMatrix: (projectKey: string, versions?: string[]) =>
    request<FeatureVersionMatrixDTO>(
      `/api/v1/projects/${projectKey}/matrix${versions && versions.length ? `?versions=${encodeURIComponent(versions.join(','))}` : ''}`,
    ),

  listFailureClusters: (projectKey: string, versionName: string, environment?: string) => {
    const sp = new URLSearchParams({ versionName });
    if (environment && environment !== 'all') sp.set('environment', environment);
    return request<{ items: FailureClusterDTO[] }>(
      `/api/v1/projects/${projectKey}/triage?${sp.toString()}`,
    ).then((r) => r.items);
  },
  updateResultTriage: (resultId: number, input: TriageUpdateInput & { cascadeSignature?: boolean }) =>
    request<TestResultDTO>(`/api/v1/results/${resultId}/triage`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  getFixPacket: (
    projectKey: string,
    versionName: string,
    opts?: { cluster?: string; caseKey?: string },
  ) => {
    const sp = new URLSearchParams({ versionName });
    if (opts?.cluster) sp.set('cluster', opts.cluster);
    if (opts?.caseKey) sp.set('caseKey', opts.caseKey);
    return request<FixPacketDTO>(`/api/v1/projects/${projectKey}/fix-packet?${sp.toString()}`);
  },
  listFixAttempts: (projectKey: string, versionName?: string) =>
    request<{ items: FixAttemptDTO[] }>(
      `/api/v1/projects/${projectKey}/fix-attempts${versionName ? `?versionName=${encodeURIComponent(versionName)}` : ''}`,
    ).then((r) => r.items),

  getQualityGateRules: (projectKey: string) =>
    request<{ rules: QualityGateRules }>(`/api/v1/projects/${projectKey}/gate`).then(
      (r) => r.rules,
    ),
  updateQualityGate: (projectKey: string, rules: QualityGateRules) =>
    request<{ rules: QualityGateRules }>(`/api/v1/projects/${projectKey}/gate`, {
      method: 'PUT',
      body: JSON.stringify(rules),
    }),

  getAgentIntegration: (params: {
    projectKey?: string;
    versionName?: string;
    baseVersion?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params.projectKey) sp.set('projectKey', params.projectKey);
    if (params.versionName) sp.set('versionName', params.versionName);
    if (params.baseVersion) sp.set('baseVersion', params.baseVersion);
    return request<AgentIntegrationResponse>(`/api/v1/agent-integration?${sp.toString()}`);
  },

  // ==================== VIBECODING LIFECYCLE, TASKS, DECISIONS & RELEASE ====================
  getLifecycleOverview: (projectKey: string, versionName?: string) =>
    request<LifecycleOverviewDTO>(
      `/api/v1/projects/${projectKey}/lifecycle${versionName ? `?versionName=${encodeURIComponent(versionName)}` : ''}`,
    ),
  updateLifecycleStage: (
    projectKey: string,
    stageId: LifecycleStageId,
    input: UpdateLifecycleStageInput,
  ) =>
    request<LifecycleStageStateDTO>(
      `/api/v1/projects/${projectKey}/lifecycle/stages/${encodeURIComponent(stageId)}`,
      { method: 'PATCH', body: JSON.stringify(input) },
    ),
  listTasks: (projectKey: string, params: Record<string, string | undefined> = {}) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) sp.set(k, v);
    }
    return request<{ items: DevTaskDTO[] }>(
      `/api/v1/projects/${projectKey}/tasks?${sp.toString()}`,
    ).then((r) => r.items);
  },
  upsertTasks: (projectKey: string, versionName: string | undefined, tasks: UpsertDevTaskInput[]) =>
    request<{ created: number; updated: number; items: DevTaskDTO[] }>(
      `/api/v1/projects/${projectKey}/tasks/upsert`,
      { method: 'POST', body: JSON.stringify({ versionName, tasks, actor: 'human' }) },
    ),
  updateTask: (
    projectKey: string,
    taskKey: string,
    input: UpdateDevTaskInput & { versionName?: string },
  ) =>
    request<DevTaskDTO>(
      `/api/v1/projects/${projectKey}/tasks/${encodeURIComponent(taskKey)}`,
      { method: 'PATCH', body: JSON.stringify(input) },
    ),
  deleteTask: (projectKey: string, taskKey: string, versionName?: string) =>
    request<{ ok: boolean }>(
      `/api/v1/projects/${projectKey}/tasks/${encodeURIComponent(taskKey)}${versionName ? `?versionName=${encodeURIComponent(versionName)}` : ''}`,
      { method: 'DELETE' },
    ),
  getTaskDetail: (projectKey: string, taskKey: string, versionName?: string) =>
    request<TaskDetailDTO>(
      `/api/v1/projects/${projectKey}/tasks/${encodeURIComponent(taskKey)}/detail${versionName ? `?versionName=${encodeURIComponent(versionName)}` : ''}`,
    ),
  addTaskEvidence: (
    projectKey: string,
    taskKey: string,
    input: CreateStepEvidenceInput,
  ) =>
    request<LifecycleStepEvidenceDTO>(
      `/api/v1/projects/${projectKey}/tasks/${encodeURIComponent(taskKey)}/evidences`,
      { method: 'POST', body: JSON.stringify(input) },
    ),
  listDecisions: (projectKey: string, params: { versionName?: string; status?: string } = {}) => {
    const sp = new URLSearchParams();
    if (params.versionName) sp.set('versionName', params.versionName);
    if (params.status) sp.set('status', params.status);
    return request<{ items: ProjectDecisionDTO[] }>(
      `/api/v1/projects/${projectKey}/decisions?${sp.toString()}`,
    ).then((r) => r.items);
  },
  createDecision: (projectKey: string, input: CreateDecisionInput) =>
    request<ProjectDecisionDTO>(`/api/v1/projects/${projectKey}/decisions`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getDecisionDetail: (projectKey: string, decisionKey: string, versionName?: string) =>
    request<DecisionDetailDTO>(
      `/api/v1/projects/${projectKey}/decisions/${encodeURIComponent(decisionKey)}/detail${versionName ? `?versionName=${encodeURIComponent(versionName)}` : ''}`,
    ),
  addDecisionEvidence: (
    projectKey: string,
    decisionKey: string,
    input: CreateStepEvidenceInput,
  ) =>
    request<LifecycleStepEvidenceDTO>(
      `/api/v1/projects/${projectKey}/decisions/${encodeURIComponent(decisionKey)}/evidences`,
      { method: 'POST', body: JSON.stringify(input) },
    ),
  deleteStepEvidence: (evidenceId: number) =>
    request<{ ok: boolean }>(`/api/v1/evidences/${evidenceId}`, { method: 'DELETE' }),
  resolveDecision: (
    projectKey: string,
    decisionKey: string,
    input: ResolveDecisionInput & { versionName?: string },
  ) =>
    request<ProjectDecisionDTO>(
      `/api/v1/projects/${projectKey}/decisions/${encodeURIComponent(decisionKey)}`,
      { method: 'PATCH', body: JSON.stringify(input) },
    ),
  createLifecycleEvent: (projectKey: string, input: CreateLifecycleEventInput) =>
    request<LifecycleEventDTO>(`/api/v1/projects/${projectKey}/events`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getReleaseReport: (projectKey: string, versionName?: string) =>
    request<ReleaseReportDTO>(
      `/api/v1/projects/${projectKey}/release-report${versionName ? `?versionName=${encodeURIComponent(versionName)}` : ''}`,
    ),

  // ==================== MULTI-ENVIRONMENT & LOCAL RUNNER / SCHEDULER ====================
  listEnvironments: (projectKey: string) =>
    request<{ items: ProjectEnvironmentDTO[] }>(
      `/api/v1/projects/${projectKey}/environments`,
    ).then((r) => r.items),
  upsertEnvironment: (projectKey: string, input: UpsertEnvironmentInput) =>
    request<ProjectEnvironmentDTO>(`/api/v1/projects/${projectKey}/environments`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  deleteEnvironment: (projectKey: string, envKey: string) =>
    request<{ ok: boolean }>(`/api/v1/projects/${projectKey}/environments/${encodeURIComponent(envKey)}`, {
      method: 'DELETE',
    }),
  getEnvironmentHealth: (projectKey: string, versionName?: string) =>
    request<{ items: EnvironmentHealthDTO[] }>(
      `/api/v1/projects/${projectKey}/environments/health${versionName ? `?versionName=${encodeURIComponent(versionName)}` : ''}`,
    ).then((r) => r.items),

  listRunners: (projectKey: string) =>
    request<{ items: TestRunnerProfileDTO[] }>(`/api/v1/projects/${projectKey}/runners`).then(
      (r) => r.items,
    ),
  detectRunners: (projectKey: string) =>
    request<{ repoPath: string; exists: boolean; suggestions: DetectedRunnerSuggestionDTO[] }>(
      `/api/v1/projects/${projectKey}/runners/detect`,
    ),
  upsertRunner: (projectKey: string, input: UpsertRunnerProfileInput) =>
    request<TestRunnerProfileDTO>(`/api/v1/projects/${projectKey}/runners`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  deleteRunner: (projectKey: string, runnerKey: string) =>
    request<{ ok: boolean }>(
      `/api/v1/projects/${projectKey}/runners/${encodeURIComponent(runnerKey)}`,
      { method: 'DELETE' },
    ),
  triggerRunner: (projectKey: string, input: TriggerRunnerInput) =>
    request<RunnerExecutionDTO>(`/api/v1/projects/${projectKey}/runners/trigger`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  listRunnerExecutions: (projectKey: string, limit = 30) =>
    request<{ items: RunnerExecutionDTO[] }>(
      `/api/v1/projects/${projectKey}/runner-executions?limit=${limit}`,
    ).then((r) => r.items),
  getRunnerExecution: (executionId: number) =>
    request<RunnerExecutionDTO>(`/api/v1/runner-executions/${executionId}`),
  cancelRunnerExecution: (executionId: number) =>
    request<RunnerExecutionDTO>(`/api/v1/runner-executions/${executionId}/cancel`, {
      method: 'POST',
    }),
};
