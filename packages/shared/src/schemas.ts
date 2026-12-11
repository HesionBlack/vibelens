import { z } from 'zod';

export const CaseTypeSchema = z.enum(['unit', 'api', 'e2e', 'visual', 'ai_eval']);
export type CaseType = z.infer<typeof CaseTypeSchema>;

export const PrioritySchema = z.enum(['P0', 'P1', 'P2', 'P3']);
export type Priority = z.infer<typeof PrioritySchema>;

export const CaseSourceSchema = z.enum(['ai_generated', 'manual', 'ai_calibrated']);
export type CaseSource = z.infer<typeof CaseSourceSchema>;

export const DesignMethodSchema = z.enum([
  'scenario',
  'equivalence_partition',
  'boundary_value',
  'decision_table',
  'state_transition',
  'pairwise',
  'error_guessing',
  'security_auth',
  'regression',
  'unspecified',
]);
export type DesignMethod = z.infer<typeof DesignMethodSchema>;

export interface DesignMethodMeta {
  id: DesignMethod;
  shortCode: string;
  label: string;
  englishName: string;
  category: 'black_box' | 'risk_experience' | 'evolution';
  whenToUse: string;
  example: string;
}

export const DESIGN_METHOD_CATALOG: DesignMethodMeta[] = [
  {
    id: 'scenario',
    shortCode: 'SC',
    label: '场景法',
    englishName: 'Scenario / Use Case',
    category: 'black_box',
    whenToUse: '端到端业务流（主流程 Happy Path、备选流、断网/超时异常流）',
    example: '用户登录 → 创建作品 → 合规检测 → 确认发布完整旅程',
  },
  {
    id: 'equivalence_partition',
    shortCode: 'EP',
    label: '等价类划分',
    englishName: 'Equivalence Partitioning',
    category: 'black_box',
    whenToUse: '表单/参数输入域划分为有效等价类与无效等价类，消除重复用例',
    example: '手机号合法格式 vs 非数字/缺位/空字符串等无效等价类',
  },
  {
    id: 'boundary_value',
    shortCode: 'BVA',
    label: '边界值分析',
    englishName: 'Boundary Value Analysis',
    category: 'black_box',
    whenToUse: '字数限制、数值区间、分页、文件大小、配额上限（min-1/min/max/max+1）',
    example: '文案上限 500 字时分别验证 0、1、500、501 字边界行为',
  },
  {
    id: 'decision_table',
    shortCode: 'DT',
    label: '判定表',
    englishName: 'Decision Table',
    category: 'black_box',
    whenToUse: '多条件规则组合（角色权限 × 业务开关 × 合规规则 × 优惠叠加）',
    example: '管理员/普通成员 × 团队配额充足/耗尽 × 是否含违规词的组合结果',
  },
  {
    id: 'state_transition',
    shortCode: 'ST',
    label: '状态转换',
    englishName: 'State Transition',
    category: 'black_box',
    whenToUse: '有生命周期状态机的实体，覆盖合法跳转与非法跃迁拦截',
    example: '草稿 → 待审 → 已发布 → 已归档，拦截已归档再次发布或重复提交',
  },
  {
    id: 'pairwise',
    shortCode: 'PW',
    label: '正交/成对组合',
    englishName: 'Pairwise Combinatorial',
    category: 'black_box',
    whenToUse: '多筛选条件、多渠道/多平台模板组合降维，避免组合爆炸',
    example: '平台(朋友圈/小红书) × 风格(专业/亲和) × 客群(年轻/家庭) 两两覆盖',
  },
  {
    id: 'error_guessing',
    shortCode: 'EG',
    label: '错误推测',
    englishName: 'Error Guessing',
    category: 'risk_experience',
    whenToUse: 'AI 编码高频盲区：并发竞态、幂等重复提交、空态冷启动、上游失败回滚',
    example: '连续双击提交按钮不产生重复记录；空数据冷启动页无白屏报错',
  },
  {
    id: 'security_auth',
    shortCode: 'SEC',
    label: '权限与安全',
    englishName: 'Security & Authorization',
    category: 'risk_experience',
    whenToUse: '未登录拦截、越权访问(IDOR/跨团队隔离)、敏感数据脱敏、XSS/注入防护',
    example: '普通成员无法访问团队管理接口，无法读取其他团队作品 ID',
  },
  {
    id: 'regression',
    shortCode: 'REG',
    label: '回归与变更影响',
    englishName: 'Regression / Change Impact',
    category: 'evolution',
    whenToUse: '跨版本迭代防回归基线用例，或针对历史真实缺陷沉淀的防复发用例',
    example: '修复 v1.1 支付精度 Bug 后沉淀的长期回归守护用例',
  },
];

export const MethodologyTemplateIdSchema = z.enum([
  'general_saas',
  'compliance_form',
  'api_service',
  'ai_app',
  'custom',
]);
export type MethodologyTemplateId = z.infer<typeof MethodologyTemplateIdSchema>;

export const MethodologyPolicySchema = z.object({
  templateId: MethodologyTemplateIdSchema.default('general_saas'),
  requiredMethods: z
    .array(DesignMethodSchema)
    .default(['scenario', 'equivalence_partition', 'boundary_value', 'error_guessing', 'security_auth']),
  recommendedMethods: z
    .array(DesignMethodSchema)
    .default(['decision_table', 'state_transition', 'pairwise']),
  requireDesignMethodTag: z.boolean().default(true),
  requireRequirementRef: z.boolean().default(true),
  enforceTestPyramidGuidance: z.boolean().default(true),
  customRules: z.string().max(2000).default(''),
});
export type MethodologyPolicy = z.infer<typeof MethodologyPolicySchema>;
export type MethodologyPolicyInput = z.input<typeof MethodologyPolicySchema>;

export interface MethodologyTemplatePreset {
  id: Exclude<MethodologyTemplateId, 'custom'>;
  title: string;
  desc: string;
  policy: MethodologyPolicy;
}

export const METHODOLOGY_TEMPLATES: MethodologyTemplatePreset[] = [
  {
    id: 'general_saas',
    title: '通用 SaaS / Web 应用',
    desc: '均衡覆盖主流程、输入校验、边界值、权限安全与高频错误推测',
    policy: {
      templateId: 'general_saas',
      requiredMethods: ['scenario', 'equivalence_partition', 'boundary_value', 'error_guessing', 'security_auth'],
      recommendedMethods: ['decision_table', 'state_transition', 'pairwise'],
      requireDesignMethodTag: true,
      requireRequirementRef: true,
      enforceTestPyramidGuidance: true,
      customRules: '',
    },
  },
  {
    id: 'compliance_form',
    title: '合规审核 / 强规则表单',
    desc: '强化判定表多条件组合、状态流转拦截与权限隔离（适合保险/金融/政务工作台）',
    policy: {
      templateId: 'compliance_form',
      requiredMethods: [
        'scenario',
        'equivalence_partition',
        'boundary_value',
        'decision_table',
        'state_transition',
        'security_auth',
      ],
      recommendedMethods: ['error_guessing', 'pairwise'],
      requireDesignMethodTag: true,
      requireRequirementRef: true,
      enforceTestPyramidGuidance: true,
      customRules:
        '涉及合规/审核规则的功能，必须覆盖「通过 / 告警提示 / 强拦截」三类分支以及操作留痕验证。',
    },
  },
  {
    id: 'api_service',
    title: 'API / 后端微服务',
    desc: '侧重等价类/边界参数校验、判定表规则、幂等并发与越权鉴权，优先 Unit/API 分层',
    policy: {
      templateId: 'api_service',
      requiredMethods: ['equivalence_partition', 'boundary_value', 'decision_table', 'error_guessing', 'security_auth'],
      recommendedMethods: ['state_transition', 'scenario'],
      requireDesignMethodTag: true,
      requireRequirementRef: true,
      enforceTestPyramidGuidance: true,
      customRules: '所有写接口需验证参数非法返回 400、未鉴权返回 401/403、重复请求幂等性。',
    },
  },
  {
    id: 'ai_app',
    title: 'AI Agent / 大模型应用',
    desc: '覆盖核心用户旅程、多参数成对组合、异常回退降级与安全防越权/防注入',
    policy: {
      templateId: 'ai_app',
      requiredMethods: ['scenario', 'boundary_value', 'pairwise', 'error_guessing', 'security_auth'],
      recommendedMethods: ['equivalence_partition', 'state_transition'],
      requireDesignMethodTag: true,
      requireRequirementRef: true,
      enforceTestPyramidGuidance: true,
      customRules: '需覆盖模型超时/限流降级、流式中断恢复、Prompt 注入/敏感词拦截与输出结构化校验。',
    },
  },
];

export const ReviewStatusSchema = z.enum([
  'pending',
  'ai_approved',
  'approved',
  'needs_human',
  'rejected',
  'deprecated',
]);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const QualityFlagSchema = z.object({
  code: z.string(),
  severity: z.enum(['warning', 'high']),
  message: z.string(),
});
export type QualityFlag = z.infer<typeof QualityFlagSchema>;

export const AutoReviewPolicySchema = z.object({
  enabled: z.boolean().default(true),
  autoApprovePriorities: z.array(PrioritySchema).default(['P1', 'P2', 'P3']),
  minQualityScore: z.number().int().min(0).max(100).default(80),
  requireHumanOnP0: z.boolean().default(true),
  requireHumanOnDowngrade: z.boolean().default(true),
  requireHumanOnQualityWarning: z.boolean().default(true),
  autoApproveUnchangedRegression: z.boolean().default(true),
});
export type AutoReviewPolicy = z.infer<typeof AutoReviewPolicySchema>;
export type AutoReviewPolicyInput = z.input<typeof AutoReviewPolicySchema>;

export const ReviewCaseInputSchema = z.object({
  reviewStatus: ReviewStatusSchema,
  reviewedBy: z.string().max(100).optional().default('human'),
  reviewNote: z.string().max(1000).optional().default(''),
  qualityScore: z.number().int().min(0).max(100).optional(),
});
export type ReviewCaseInput = z.input<typeof ReviewCaseInputSchema>;

export const VersionStatusSchema = z.enum(['planning', 'testing', 'released', 'archived']);
export type VersionStatus = z.infer<typeof VersionStatusSchema>;

export const ScopeRoleSchema = z.enum(['added', 'modified', 'regression', 'deprecated']);
export type ScopeRole = z.infer<typeof ScopeRoleSchema>;

export const RunTypeSchema = z.enum(['full', 'partial']);
export type RunType = z.infer<typeof RunTypeSchema>;

export const RunStatusSchema = z.enum(['running', 'completed', 'failed', 'aborted']);
export type RunStatus = z.infer<typeof RunStatusSchema>;

export const ResultStatusSchema = z.enum(['passed', 'failed', 'flaky', 'skipped', 'blocked']);
export type ResultStatus = z.infer<typeof ResultStatusSchema>;

export const TriageStatusSchema = z.enum([
  'untriaged',
  'confirmed_bug',
  'outdated_case',
  'flaky_env',
  'waived',
]);
export type TriageStatus = z.infer<typeof TriageStatusSchema>;

export const ArtifactKindSchema = z.enum([
  'screenshot',
  'step_screenshot',
  'gif',
  'video',
  'visual_diff',
  'network_log',
  'console_log',
  'trace',
  'raw_log',
]);
export type ArtifactKind = z.infer<typeof ArtifactKindSchema>;

export const FixOutcomeSchema = z.enum(['pending', 'fixed', 'still_failing', 'regressed']);
export type FixOutcome = z.infer<typeof FixOutcomeSchema>;

export const TestStepSchema = z.object({
  index: z.number().int().min(1),
  action: z.string().min(1),
  expected: z.string().default(''),
});
export type TestStep = z.infer<typeof TestStepSchema>;

export const AssertionDiffSchema = z.object({
  operator: z.string().optional(),
  expected: z.string(),
  actual: z.string(),
  message: z.string().optional(),
});
export type AssertionDiff = z.infer<typeof AssertionDiffSchema>;

export const ConsoleLogEntrySchema = z.object({
  level: z.enum(['log', 'info', 'warn', 'error']).default('error'),
  message: z.string(),
  timestamp: z.string().optional(),
});
export type ConsoleLogEntry = z.infer<typeof ConsoleLogEntrySchema>;

export const NetworkErrorEntrySchema = z.object({
  method: z.string().default('GET'),
  url: z.string(),
  status: z.number().int().optional(),
  statusText: z.string().optional(),
  responsePreview: z.string().optional(),
});
export type NetworkErrorEntry = z.infer<typeof NetworkErrorEntrySchema>;

// --- Create / Upsert Inputs ---

export const CreateProjectInputSchema = z.object({
  key: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-_]*$/i, 'Project key must be alphanumeric with - or _'),
  name: z.string().min(1).max(120),
  description: z.string().max(1000).optional().default(''),
  repoPath: z.string().max(500).optional().default(''),
  defaultBranch: z.string().max(120).optional().default('main'),
});
export type CreateProjectInput = z.input<typeof CreateProjectInputSchema>;

export const UpsertFeatureInputSchema = z.object({
  featureKey: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  parentFeatureKey: z.string().nullable().optional(),
  description: z.string().max(1000).optional().default(''),
  sortOrder: z.number().int().optional().default(0),
});
export type UpsertFeatureInput = z.input<typeof UpsertFeatureInputSchema>;

export const SemverBumpTypeSchema = z.enum([
  'patch',
  'minor',
  'major',
  'prerelease',
  'graduate',
]);
export const PrereleaseTagSchema = z.enum(['alpha', 'beta', 'rc']);
export const PreviousVersionActionSchema = z.enum(['keep', 'release', 'archive']);
export type PreviousVersionAction = z.infer<typeof PreviousVersionActionSchema>;

export const CreateVersionInputSchema = z.object({
  versionName: z.string().max(64).optional(),
  bumpType: SemverBumpTypeSchema.optional(),
  preTag: PrereleaseTagSchema.optional().default('rc'),
  parentVersionName: z.string().nullable().optional(),
  status: VersionStatusSchema.optional().default('testing'),
  previousVersionAction: PreviousVersionActionSchema.optional().default('keep'),
  strictSemver: z.boolean().optional().default(false),
  gitBranch: z.string().max(120).optional().default('main'),
  releaseNotes: z.string().max(4000).optional().default(''),
  inheritScope: z.boolean().optional().default(true),
});
export type CreateVersionInput = z.input<typeof CreateVersionInputSchema>;

export const UpdateVersionInputSchema = z.object({
  status: VersionStatusSchema.optional(),
  newVersionName: z.string().min(1).max(64).optional(),
  gitBranch: z.string().max(120).optional(),
  releaseNotes: z.string().max(4000).optional(),
  strictSemver: z.boolean().optional().default(true),
});
export type UpdateVersionInput = z.input<typeof UpdateVersionInputSchema>;

export const UpsertTestCaseInputSchema = z.object({
  caseKey: z.string().min(1).max(64),
  featureKey: z.string().min(1).max(64),
  title: z.string().min(1).max(240),
  caseType: CaseTypeSchema.optional().default('e2e'),
  priority: PrioritySchema.optional().default('P1'),
  designMethod: DesignMethodSchema.optional().default('unspecified'),
  requirementRef: z.string().max(300).optional().default(''),
  automationRef: z.string().max(300).optional().default(''),
  source: CaseSourceSchema.optional().default('ai_generated'),
  reviewStatus: ReviewStatusSchema.optional().default('pending'),
  preconditions: z.string().max(2000).optional().default(''),
  steps: z.array(TestStepSchema).optional().default([]),
  expectedResult: z.string().max(2000).optional().default(''),
  tags: z.array(z.string()).optional().default([]),
  changeNote: z.string().max(500).optional().default('Initial version'),
  createdBy: z.string().max(100).optional().default('ai-agent'),
  versionName: z.string().optional(),
  scopeRole: ScopeRoleSchema.optional(),
});
export type UpsertTestCaseInput = z.input<typeof UpsertTestCaseInputSchema>;

export const IngestResultItemSchema = z.object({
  caseKey: z.string().optional(),
  automationRef: z.string().optional(),
  title: z.string().min(1),
  featureKey: z.string().optional(),
  caseType: CaseTypeSchema.optional().default('e2e'),
  priority: PrioritySchema.optional().default('P1'),
  status: ResultStatusSchema,
  durationMs: z.number().int().min(0).optional().default(0),
  errorMessage: z.string().optional().default(''),
  stackTrace: z.string().optional().default(''),
  assertionDiff: AssertionDiffSchema.nullable().optional(),
  consoleLogs: z.array(ConsoleLogEntrySchema).optional().default([]),
  networkErrors: z.array(NetworkErrorEntrySchema).optional().default([]),
  artifacts: z
    .array(
      z.object({
        kind: ArtifactKindSchema,
        label: z.string().default(''),
        stepIndex: z.number().int().nullable().optional(),
        fileName: z.string(),
        mimeType: z.string().default('image/png'),
        contentBase64: z.string().optional(),
        url: z.string().optional(),
        meta: z.record(z.unknown()).optional().default({}),
      }),
    )
    .optional()
    .default([]),
});
export type IngestResultItem = z.input<typeof IngestResultItemSchema>;

export const IngestRunInputSchema = z.object({
  projectKey: z.string().min(1),
  versionName: z.string().min(1),
  environment: z.string().min(1).max(64).optional().default('local'),
  runType: RunTypeSchema.optional().default('full'),
  framework: z.string().optional().default('generic'),
  triggerSource: z.string().optional().default('cli'),
  gitBranch: z.string().optional().default(''),
  gitCommit: z.string().optional().default(''),
  startedAt: z.string().optional(),
  finishedAt: z.string().optional(),
  results: z.array(IngestResultItemSchema).min(1),
});
export type IngestRunInput = z.input<typeof IngestRunInputSchema>;

export const TriageUpdateInputSchema = z.object({
  triageStatus: TriageStatusSchema,
  triageNote: z.string().max(2000).optional().default(''),
});
export type TriageUpdateInput = z.input<typeof TriageUpdateInputSchema>;

export const RecordFixAttemptInputSchema = z.object({
  versionName: z.string().min(1),
  caseKey: z.string().optional(),
  errorSignature: z.string().optional(),
  fromRunId: z.number().int().nullable().optional(),
  toRunId: z.number().int().nullable().optional(),
  commitSha: z.string().max(64).optional().default(''),
  agentName: z.string().max(100).optional().default('local-ai-agent'),
  summary: z.string().min(1).max(2000),
  outcome: FixOutcomeSchema.optional().default('pending'),
});
export type RecordFixAttemptInput = z.input<typeof RecordFixAttemptInputSchema>;

export const QualityGateRulesSchema = z.object({
  p0MustPassRate: z.number().min(0).max(100).default(100),
  minOverallPassRate: z.number().min(0).max(100).default(95),
  maxNewRegressions: z.number().int().min(0).default(0),
  maxUntriagedFailures: z.number().int().min(0).default(0),
  blockOnStaleCases: z.boolean().default(false),
});
export type QualityGateRules = z.infer<typeof QualityGateRulesSchema>;

// --- Read Models ---

export interface ProjectDTO {
  id: number;
  key: string;
  name: string;
  description: string;
  repoPath: string;
  defaultBranch: string;
  createdAt: string;
}

export interface FeatureDTO {
  id: number;
  projectId: number;
  featureKey: string;
  parentId: number | null;
  name: string;
  description: string;
  sortOrder: number;
  caseCount?: number;
}

export interface ReleaseVersionDTO {
  id: number;
  projectId: number;
  versionName: string;
  parentVersionId: number | null;
  parentVersionName: string | null;
  status: VersionStatus;
  gitBranch: string;
  releaseNotes: string;
  createdAt: string;
  stats?: VersionEffectiveStats;
}

export interface TestCaseVersionDTO {
  id: number;
  caseId: number;
  versionNo: number;
  title: string;
  preconditions: string;
  steps: TestStep[];
  expectedResult: string;
  tags: string[];
  changeNote: string;
  createdBy: string;
  createdAt: string;
}

export interface TestCaseDTO {
  id: number;
  projectId: number;
  featureId: number;
  featureKey: string;
  featureName: string;
  caseKey: string;
  currentVersionNo: number;
  caseType: CaseType;
  priority: Priority;
  designMethod: DesignMethod;
  requirementRef: string;
  automationRef: string;
  source: CaseSource;
  reviewStatus: ReviewStatus;
  qualityScore: number;
  qualityFlags: QualityFlag[];
  reviewedBy: string;
  reviewNote: string;
  reviewedAt: string | null;
  isStale: boolean;
  staleReason: string;
  latestVersion: TestCaseVersionDTO;
  scopeRole?: ScopeRole;
  planCaseVersionNo?: number;
  effectiveStatus?: ResultStatus | 'untested';
  lastDurationMs?: number | null;
  lastRunId?: number | null;
  lastResultId?: number | null;
  lastEnvironment?: string | null;
  artifactCount?: number;
}

export interface RunSummaryStats {
  total: number;
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
  blocked: number;
  passRate: number;
  durationMs: number;
}

export interface VersionEffectiveStats {
  plannedTotal: number;
  executedTotal: number;
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
  blocked: number;
  untested: number;
  deprecated: number;
  staleCount: number;
  p0Total: number;
  p0Passed: number;
  p0PassRate: number;
  overallPassRate: number;
  runCount: number;
}

export interface TestRunDTO {
  id: number;
  projectId: number;
  releaseVersionId: number;
  versionName: string;
  environment: string;
  roundNo: number;
  runType: RunType;
  gitBranch: string;
  gitCommit: string;
  triggerSource: string;
  framework: string;
  status: RunStatus;
  summary: RunSummaryStats;
  startedAt: string;
  finishedAt: string | null;
}

export interface EvidenceArtifactDTO {
  id: number;
  resultId: number;
  kind: ArtifactKind;
  label: string;
  stepIndex: number | null;
  filePath: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  meta: Record<string, unknown>;
}

export interface TestResultDTO {
  id: number;
  runId: number;
  caseId: number;
  caseKey: string;
  caseTitle: string;
  featureKey: string;
  featureName: string;
  priority: Priority;
  caseType: CaseType;
  automationRef: string;
  caseVersionId: number;
  caseVersionNo: number;
  status: ResultStatus;
  durationMs: number;
  errorSignature: string;
  errorMessage: string;
  stackTrace: string;
  assertionDiff: AssertionDiff | null;
  consoleLogs: ConsoleLogEntry[];
  networkErrors: NetworkErrorEntry[];
  triageStatus: TriageStatus;
  triageNote: string;
  artifacts: EvidenceArtifactDTO[];
}

export interface FailureClusterDTO {
  errorSignature: string;
  sampleErrorMessage: string;
  suspectedCategory: 'code_bug' | 'outdated_case' | 'flaky_env' | 'unknown';
  affectedCount: number;
  triageStatus: TriageStatus;
  triageNote: string;
  affectedCases: Array<{
    resultId: number;
    runId: number;
    roundNo: number;
    caseId: number;
    caseKey: string;
    title: string;
    priority: Priority;
    automationRef: string;
    caseVersionNo: number;
    triageStatus: TriageStatus;
  }>;
  fixAttempts: FixAttemptDTO[];
}

export interface FixAttemptDTO {
  id: number;
  projectId: number;
  releaseVersionId: number;
  versionName: string;
  caseId: number | null;
  caseKey: string | null;
  errorSignature: string;
  fromRunId: number | null;
  toRunId: number | null;
  commitSha: string;
  agentName: string;
  summary: string;
  outcome: FixOutcome;
  createdAt: string;
}

export interface FixPacketDTO {
  generatedAt: string;
  projectKey: string;
  versionName: string;
  errorSignature: string;
  guardrailInstruction: string;
  triageStatus: TriageStatus;
  triageNote: string;
  suspectedCategory: string;
  cases: Array<{
    caseKey: string;
    title: string;
    priority: Priority;
    caseType: CaseType;
    caseVersionNo: number;
    automationRef: string;
    preconditions: string;
    steps: TestStep[];
    expectedResult: string;
    errorMessage: string;
    condensedStack: string;
    assertionDiff: AssertionDiff | null;
    consoleErrors: ConsoleLogEntry[];
    networkErrors: NetworkErrorEntry[];
    evidenceFiles: Array<{ kind: ArtifactKind; label: string; localPath: string; url: string }>;
  }>;
  previousFixAttempts: Array<{
    createdAt: string;
    commitSha: string;
    agentName: string;
    summary: string;
    outcome: FixOutcome;
  }>;
  recommendedCliFlow: string[];
  markdown: string;
}

export interface QualityGateResultDTO {
  passed: boolean;
  versionName: string;
  rules: QualityGateRules;
  metrics: {
    p0PassRate: number;
    overallPassRate: number;
    newRegressions: number;
    untriagedFailures: number;
    staleCases: number;
  };
  checks: Array<{
    name: string;
    passed: boolean;
    actual: string;
    threshold: string;
    detail: string;
  }>;
}

export interface MatrixCellDTO {
  versionId: number;
  versionName: string;
  scopeRole: ScopeRole | null;
  caseVersionNo: number | null;
  status: ResultStatus | 'untested' | 'not_in_plan';
  runId: number | null;
  resultId: number | null;
  roundNo: number | null;
  durationMs: number | null;
}

export interface FeatureVersionMatrixDTO {
  projectKey: string;
  versions: Array<{ id: number; versionName: string; status: VersionStatus }>;
  rows: Array<{
    featureKey: string;
    featureName: string;
    caseId: number;
    caseKey: string;
    title: string;
    priority: Priority;
    caseType: CaseType;
    isStale: boolean;
    cells: MatrixCellDTO[];
  }>;
}

export interface CaseTimelineEventDTO {
  timestamp: string;
  kind: 'version_created' | 'execution' | 'fix_attempt';
  versionName: string;
  caseVersionNo?: number;
  title: string;
  detail: string;
  status?: string;
  meta?: Record<string, unknown>;
}

export interface DiffEntryDTO {
  caseKey: string;
  title: string;
  featureName: string;
  priority: Priority;
  beforeStatus: ResultStatus | 'untested' | 'missing';
  afterStatus: ResultStatus | 'untested' | 'missing';
  beforeVersionNo?: number | null;
  afterVersionNo?: number | null;
  changeType: 'fixed' | 'regression' | 'still_failing' | 'still_passing' | 'added' | 'removed' | 'changed';
  afterResultId?: number | null;
}

export interface FeatureMethodologyCoverageDTO {
  featureKey: string;
  featureName: string;
  totalCases: number;
  taggedCases: number;
  groundedCases: number;
  groundedRate: number;
  methodCounts: Record<DesignMethod, number>;
  coveredRequired: DesignMethod[];
  missingRequired: DesignMethod[];
  coverageRate: number;
  pyramidCounts: Record<CaseType, number>;
  suggestions: string[];
}

export interface MethodologyCoverageReportDTO {
  projectKey: string;
  versionName: string | null;
  policy: MethodologyPolicy;
  totalCases: number;
  taggedCases: number;
  taggedRate: number;
  groundedCases: number;
  groundedRate: number;
  overallMethodCounts: Record<DesignMethod, number>;
  coveredRequired: DesignMethod[];
  missingRequired: DesignMethod[];
  overallCoverageRate: number;
  pyramidCounts: Record<CaseType, number>;
  features: FeatureMethodologyCoverageDTO[];
  suggestions: string[];
}

// ============================================================================
// VibeCoding Full-Lifecycle Tracking & Guidance Models
// ============================================================================

export const LifecycleStageIdSchema = z.enum([
  'ideation',
  'design',
  'planning',
  'coding',
  'verification',
  'release',
]);
export type LifecycleStageId = z.infer<typeof LifecycleStageIdSchema>;

export const LifecycleStageStatusSchema = z.enum([
  'not_started',
  'in_progress',
  'waiting_human',
  'completed',
]);
export type LifecycleStageStatus = z.infer<typeof LifecycleStageStatusSchema>;

export const StageChecklistItemSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  done: z.boolean().default(false),
  required: z.boolean().optional().default(true),
  note: z.string().optional().default(''),
});
export type StageChecklistItem = z.infer<typeof StageChecklistItemSchema>;

export interface LifecycleStageCatalogItem {
  id: LifecycleStageId;
  order: number;
  title: string;
  shortTitle: string;
  englishName: string;
  goal: string;
  humanRole: string;
  aiRole: string;
  deliverables: string[];
  recommendedPromptId: string;
  defaultChecklist: Array<{ id: string; label: string; required: boolean }>;
}

export const LIFECYCLE_STAGES_CATALOG: LifecycleStageCatalogItem[] = [
  {
    id: 'ideation',
    order: 1,
    title: '需求定界与规格（PRD / Spec）',
    shortTitle: '需求定界',
    englishName: 'Discovery & Spec',
    goal: '用人话讲清本版本「做什么、不做什么」、核心用户场景、功能模块与可验证的验收标准，防止 AI 一上来就跑偏。',
    humanRole: '明确业务目标与边界、确认功能模块清单、拍板需求歧义项',
    aiRole: '梳理结构化 PRD / Spec、拆解功能模块（Feature）并主动列出待澄清歧义',
    deliverables: ['版本 PRD / Spec 摘要', '功能模块清单（Features）', '已澄清的需求边界'],
    recommendedPromptId: 'stage-ideation',
    defaultChecklist: [
      { id: 'ideation-1', label: '明确本版本核心目标与非目标（Out of Scope）', required: true },
      { id: 'ideation-2', label: '拆解功能模块（Feature）并写入平台', required: true },
      { id: 'ideation-3', label: '梳理关键业务规则与验收标准（AC）', required: true },
      { id: 'ideation-4', label: '高风险需求歧义已提交人类确认', required: false },
    ],
  },
  {
    id: 'design',
    order: 2,
    title: '架构与交互方案（Design & ADR）',
    shortTitle: '架构设计',
    englishName: 'Architecture & UX',
    goal: '先定数据模型、接口契约、页面信息架构与关键技术选型，用 ADR 留存“为什么这么做”，大幅减少 VibeCoding 返工。',
    humanRole: '审阅方案与交互流程、拍板技术选型和风险折中决策（ADR）',
    aiRole: '给出轻量架构/数据结构/界面方案，将重大取舍提交为待拍板决策卡',
    deliverables: ['架构与数据模型摘要', '接口与页面流程说明', '关键技术/UX 决策记录'],
    recommendedPromptId: 'stage-design',
    defaultChecklist: [
      { id: 'design-1', label: '确认技术栈、核心数据模型与存储结构', required: true },
      { id: 'design-2', label: '明确核心页面交互流程与关键接口契约', required: true },
      { id: 'design-3', label: '关键架构/安全/性能取舍已记录决策（Decision）并获批', required: false },
    ],
  },
  {
    id: 'planning',
    order: 3,
    title: '任务拆解与迭代计划（Plan）',
    shortTitle: '任务拆解',
    englishName: 'Task Breakdown',
    goal: '把大需求拆解为小步、独立可验收的开发任务（Tasks），按模块与优先级排定顺序，做到每一步都能被看见、被验证。',
    humanRole: '核对任务粒度、调整 P0/P1 优先级与验收要点',
    aiRole: '按功能模块拆解开发任务并批量同步至任务看板，规划配套测试策略',
    deliverables: ['可验收任务清单（Kanban）', '模块与优先级排期', '版本基线继承与范围'],
    recommendedPromptId: 'stage-plan',
    defaultChecklist: [
      { id: 'plan-1', label: '按功能模块拆解出小步可验证的开发任务', required: true },
      { id: 'plan-2', label: '每条核心任务具备清晰的验收标准（Acceptance Criteria）', required: true },
      { id: 'plan-3', label: '确认 P0 优先实现顺序与跨版本回归范围', required: true },
    ],
  },
  {
    id: 'coding',
    order: 4,
    title: 'AI 编码实现与进度同步（Vibe Coding）',
    shortTitle: 'AI 编码',
    englishName: 'Vibe Coding & Build',
    goal: 'AI 按任务小步迭代编码，持续同步任务状态、关联 Commit 与里程碑动态；遇阻或需求冲突立即上抛决策，不闷头乱改。',
    humanRole: '跟踪任务看板进展、快速拍板阻塞决策、对关键交互做阶段性试玩确认',
    aiRole: '按任务逐个编码实现、更新任务状态/Commit、遇歧义发起决策卡而非盲猜',
    deliverables: ['全部核心任务实现与 Commit 记录', '阻塞/歧义已解决', '本地构建与自检通过'],
    recommendedPromptId: 'stage-build',
    defaultChecklist: [
      { id: 'code-1', label: '所有 P0 核心开发任务已完成并关联代码变更', required: true },
      { id: 'code-2', label: '所有阻塞项（Blocked）与待拍板决策已清零', required: true },
      { id: 'code-3', label: '项目构建与类型检查通过，可进入系统验证', required: true },
    ],
  },
  {
    id: 'verification',
    order: 5,
    title: '自动化验证与 AI 修复闭环（Verify）',
    shortTitle: '测试验证',
    englishName: 'Verify & Fix Loop',
    goal: '按测试设计方法论与防幻觉需求锚点生成用例、运行真实自动化测试采集截图/报文证据、通过 AI Fix Packet 闭环修复缺陷。',
    humanRole: '抽审高风险 P0 用例与截图证据、对失败聚类做裁决（真实 Bug vs 用例过期）',
    aiRole: '按方法论生成带需求锚点用例、上报执行证据、严守反测试剧场铁律修复代码',
    deliverables: ['方法论覆盖与需求锚定用例库', '真实执行报告与富媒体证据', '失败归零与质量门禁通过'],
    recommendedPromptId: 'gen-cases',
    defaultChecklist: [
      { id: 'verify-1', label: '按项目方法论基线完成测试用例入库与需求锚定', required: true },
      { id: 'verify-2', label: '完成真实自动化测试执行并上报结果与截图证据', required: true },
      { id: 'verify-3', label: 'P0 核心用例全部通过，未解决失败聚类归零', required: true },
      { id: 'verify-4', label: '发布质量门禁（Quality Gate）检查通过', required: true },
    ],
  },
  {
    id: 'release',
    order: 6,
    title: '人类验收与版本发布（Release）',
    shortTitle: '验收发布',
    englishName: 'Accept & Release',
    goal: '汇总本版本交付清单、模块质量矩阵与人类可读的更新日志（Changelog），完成最终人类验收并正式发布，平滑切入下一版本。',
    humanRole: '审阅一页式交付验收报告、确认发布说明并点击正式发布',
    aiRole: '整理面向人类的更新日志与交付摘要、核验门禁并准备下一迭代基线',
    deliverables: ['人类可读版本验收报告', '版本发布说明（Changelog）', '正式发布状态与下版基线'],
    recommendedPromptId: 'stage-release',
    defaultChecklist: [
      { id: 'rel-1', label: '核对所有功能模块任务与测试通过率均达交付标准', required: true },
      { id: 'rel-2', label: '补充面向团队/用户的清晰版本更新说明（Release Notes）', required: true },
      { id: 'rel-3', label: '确认验收并将版本状态标记为已发布（Released）', required: true },
    ],
  },
];

export const TaskStatusSchema = z.enum(['todo', 'in_progress', 'in_review', 'done', 'blocked']);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TaskOwnerTypeSchema = z.enum(['ai', 'human', 'pair']);
export type TaskOwnerType = z.infer<typeof TaskOwnerTypeSchema>;

export const DecisionCategorySchema = z.enum([
  'requirement',
  'architecture',
  'ux',
  'risk',
  'conflict',
]);
export type DecisionCategory = z.infer<typeof DecisionCategorySchema>;

export const DecisionStatusSchema = z.enum(['pending', 'approved', 'rejected', 'superseded']);
export type DecisionStatus = z.infer<typeof DecisionStatusSchema>;

export const LifecycleEventTypeSchema = z.enum([
  'stage_updated',
  'task_created',
  'task_updated',
  'decision_created',
  'decision_resolved',
  'cases_synced',
  'run_ingested',
  'fix_recorded',
  'version_released',
  'note',
]);
export type LifecycleEventType = z.infer<typeof LifecycleEventTypeSchema>;

// --- Lifecycle Inputs ---

export const UpdateLifecycleStageInputSchema = z.object({
  versionName: z.string().min(1).optional(),
  status: LifecycleStageStatusSchema.optional(),
  summary: z.string().max(8000).optional(),
  docRef: z.string().max(500).optional(),
  checklist: z.array(StageChecklistItemSchema).optional(),
  updatedBy: z.string().max(100).optional().default('human'),
});
export type UpdateLifecycleStageInput = z.input<typeof UpdateLifecycleStageInputSchema>;

export const UpsertDevTaskInputSchema = z.object({
  taskKey: z.string().min(1).max(64),
  featureKey: z.string().max(64).nullable().optional(),
  stageId: LifecycleStageIdSchema.optional().default('coding'),
  title: z.string().min(1).max(240),
  description: z.string().max(4000).optional().default(''),
  acceptanceCriteria: z.string().max(2000).optional().default(''),
  status: TaskStatusSchema.optional().default('todo'),
  priority: PrioritySchema.optional().default('P1'),
  ownerType: TaskOwnerTypeSchema.optional().default('ai'),
  ownerName: z.string().max(100).optional().default('coding-agent'),
  commitSha: z.string().max(64).optional().default(''),
  linkedFiles: z.array(z.string()).optional().default([]),
  blockerReason: z.string().max(1000).optional().default(''),
  sortOrder: z.number().int().optional().default(0),
});
export type UpsertDevTaskInput = z.input<typeof UpsertDevTaskInputSchema>;

export const UpdateDevTaskInputSchema = z.object({
  featureKey: z.string().max(64).nullable().optional(),
  stageId: LifecycleStageIdSchema.optional(),
  title: z.string().min(1).max(240).optional(),
  description: z.string().max(4000).optional(),
  acceptanceCriteria: z.string().max(2000).optional(),
  status: TaskStatusSchema.optional(),
  priority: PrioritySchema.optional(),
  ownerType: TaskOwnerTypeSchema.optional(),
  ownerName: z.string().max(100).optional(),
  commitSha: z.string().max(64).optional(),
  linkedFiles: z.array(z.string()).optional(),
  blockerReason: z.string().max(1000).optional(),
  actor: z.string().max(100).optional().default('human'),
});
export type UpdateDevTaskInput = z.input<typeof UpdateDevTaskInputSchema>;

export const CreateDecisionInputSchema = z.object({
  decisionKey: z.string().min(1).max(64).optional(),
  versionName: z.string().min(1).optional(),
  stageId: LifecycleStageIdSchema.optional().default('design'),
  featureKey: z.string().max(64).nullable().optional(),
  category: DecisionCategorySchema.optional().default('requirement'),
  title: z.string().min(1).max(240),
  context: z.string().max(4000).optional().default(''),
  options: z.array(z.string()).optional().default([]),
  recommendation: z.string().max(2000).optional().default(''),
  createdBy: z.string().max(100).optional().default('ai-agent'),
});
export type CreateDecisionInput = z.input<typeof CreateDecisionInputSchema>;

export const ResolveDecisionInputSchema = z.object({
  status: DecisionStatusSchema,
  resolution: z.string().max(2000).optional().default(''),
  decidedBy: z.string().max(100).optional().default('human'),
});
export type ResolveDecisionInput = z.input<typeof ResolveDecisionInputSchema>;

export const CreateLifecycleEventInputSchema = z.object({
  versionName: z.string().min(1).optional(),
  eventType: LifecycleEventTypeSchema.optional().default('note'),
  stageId: LifecycleStageIdSchema.optional().default('coding'),
  actor: z.string().max(100).optional().default('human'),
  title: z.string().min(1).max(240),
  detail: z.string().max(4000).optional().default(''),
  meta: z.record(z.unknown()).optional().default({}),
});
export type CreateLifecycleEventInput = z.input<typeof CreateLifecycleEventInputSchema>;

// --- Lifecycle Read Models ---

export interface LifecycleStageStateDTO {
  id: LifecycleStageId;
  order: number;
  title: string;
  shortTitle: string;
  englishName: string;
  goal: string;
  humanRole: string;
  aiRole: string;
  deliverables: string[];
  recommendedPromptId: string;
  status: LifecycleStageStatus;
  summary: string;
  docRef: string;
  checklist: StageChecklistItem[];
  checklistDone: number;
  checklistTotal: number;
  liveHint: string;
  updatedBy: string;
  updatedAt: string;
}

export interface DevTaskDTO {
  id: number;
  projectId: number;
  releaseVersionId: number;
  versionName: string;
  taskKey: string;
  featureId: number | null;
  featureKey: string | null;
  featureName: string | null;
  stageId: LifecycleStageId;
  title: string;
  description: string;
  acceptanceCriteria: string;
  status: TaskStatus;
  priority: Priority;
  ownerType: TaskOwnerType;
  ownerName: string;
  commitSha: string;
  linkedFiles: string[];
  blockerReason: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDecisionDTO {
  id: number;
  projectId: number;
  releaseVersionId: number;
  versionName: string;
  decisionKey: string;
  stageId: LifecycleStageId;
  featureKey: string | null;
  featureName: string | null;
  category: DecisionCategory;
  title: string;
  context: string;
  options: string[];
  recommendation: string;
  status: DecisionStatus;
  resolution: string;
  createdBy: string;
  decidedBy: string;
  createdAt: string;
  decidedAt: string | null;
}

export interface LifecycleEventDTO {
  id: number;
  projectId: number;
  releaseVersionId: number;
  versionName: string;
  eventType: LifecycleEventType;
  stageId: LifecycleStageId;
  actor: string;
  title: string;
  detail: string;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface HumanActionItemDTO {
  id: string;
  kind: 'decision' | 'task_review' | 'task_blocked' | 'case_review' | 'failure_triage' | 'release_ready';
  severity: 'high' | 'medium' | 'info';
  title: string;
  detail: string;
  targetPath: string;
  actionLabel: string;
  refKey?: string;
}

export interface ModuleDeliverySummaryDTO {
  featureKey: string;
  featureName: string;
  description: string;
  tasksTotal: number;
  tasksDone: number;
  tasksInProgress: number;
  tasksBlocked: number;
  casesTotal: number;
  casesPassed: number;
  casesFailed: number;
  casesUntested: number;
  passRate: number | null;
  coverageRate: number;
  groundedRate: number;
  readiness: 'ready' | 'in_progress' | 'at_risk' | 'not_started';
}

export interface LifecycleOverviewDTO {
  project: ProjectDTO;
  versionName: string;
  versionStatus: VersionStatus;
  gitBranch: string;
  releaseNotes: string;
  currentStageId: LifecycleStageId;
  overallProgress: number;
  stages: LifecycleStageStateDTO[];
  taskStats: {
    total: number;
    todo: number;
    inProgress: number;
    inReview: number;
    done: number;
    blocked: number;
    completionRate: number;
  };
  decisionStats: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
  };
  testStats: VersionEffectiveStats;
  gatePassed: boolean;
  pendingDecisions: ProjectDecisionDTO[];
  humanActionItems: HumanActionItemDTO[];
  moduleDelivery: ModuleDeliverySummaryDTO[];
  recentEvents: LifecycleEventDTO[];
  nextGuidance: {
    stageId: LifecycleStageId;
    headline: string;
    detail: string;
    recommendedPromptId: string;
    primaryCtaLabel: string;
    primaryCtaPath: string;
  };
}

export interface ReleaseReportDTO {
  generatedAt: string;
  project: ProjectDTO;
  versionName: string;
  versionStatus: VersionStatus;
  releaseNotes: string;
  readyToRelease: boolean;
  blockers: string[];
  stagesCompleted: number;
  stagesTotal: number;
  taskStats: LifecycleOverviewDTO['taskStats'];
  decisionStats: LifecycleOverviewDTO['decisionStats'];
  gate: QualityGateResultDTO;
  moduleDelivery: ModuleDeliverySummaryDTO[];
  resolvedDecisions: ProjectDecisionDTO[];
  completedTasks: DevTaskDTO[];
  markdown: string;
}

// ============================================================================
// Task & Decision Step Evidence (Step Logs + UI Screenshots)
// ============================================================================

export const StepEvidenceEntityTypeSchema = z.enum(['task', 'decision']);
export type StepEvidenceEntityType = z.infer<typeof StepEvidenceEntityTypeSchema>;

export const StepEvidenceStatusSchema = z.enum(['passed', 'failed', 'info', 'warning']);
export type StepEvidenceStatus = z.infer<typeof StepEvidenceStatusSchema>;

export const CreateStepEvidenceInputSchema = z.object({
  versionName: z.string().min(1).optional(),
  stepIndex: z.number().int().min(1).optional(),
  title: z.string().min(1).max(240),
  status: StepEvidenceStatusSchema.optional().default('passed'),
  logText: z.string().max(12000).optional().default(''),
  fileName: z.string().max(240).optional(),
  mimeType: z.string().max(120).optional().default('image/png'),
  screenshotBase64: z.string().optional(),
  actor: z.string().max(100).optional().default('ai-agent'),
});
export type CreateStepEvidenceInput = z.input<typeof CreateStepEvidenceInputSchema>;

export interface LifecycleStepEvidenceDTO {
  id: number;
  projectId: number;
  releaseVersionId: number;
  versionName: string;
  entityType: StepEvidenceEntityType;
  entityKey: string;
  stepIndex: number;
  title: string;
  status: StepEvidenceStatus;
  logText: string;
  screenshotUrl: string;
  screenshotPath: string;
  mimeType: string;
  actor: string;
  createdAt: string;
}

export interface LinkedCaseEvidenceDTO {
  caseKey: string;
  caseVersionNo: number;
  title: string;
  featureKey: string;
  featureName: string;
  caseType: CaseType;
  priority: Priority;
  designMethod: DesignMethod;
  requirementRef: string;
  automationRef: string;
  preconditions: string;
  steps: TestStep[];
  expectedResult: string;
  effectiveStatus: ResultStatus | 'untested';
  durationMs: number | null;
  runId: number | null;
  roundNo: number | null;
  resultId: number | null;
  errorMessage: string;
  stackTrace: string;
  assertionDiff: AssertionDiff | null;
  consoleLogs: ConsoleLogEntry[];
  networkErrors: NetworkErrorEntry[];
  artifacts: EvidenceArtifactDTO[];
}

export interface TaskDetailDTO {
  task: DevTaskDTO;
  stepEvidences: LifecycleStepEvidenceDTO[];
  linkedCases: LinkedCaseEvidenceDTO[];
  versionScreenshotCases: LinkedCaseEvidenceDTO[];
}

export interface DecisionDetailDTO {
  decision: ProjectDecisionDTO;
  stepEvidences: LifecycleStepEvidenceDTO[];
  linkedCases: LinkedCaseEvidenceDTO[];
  versionScreenshotCases: LinkedCaseEvidenceDTO[];
}

// ==================== MULTI-ENVIRONMENT & LOCAL RUNNER / SCHEDULER ====================

export const EnvironmentColorSchema = z.enum(['emerald', 'sky', 'amber', 'rose', 'violet']);
export type EnvironmentColor = z.infer<typeof EnvironmentColorSchema>;

export const UpsertEnvironmentInputSchema = z.object({
  envKey: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9][a-z0-9-_]*$/, '环境标识仅支持小写字母、数字、连字符和下划线'),
  label: z.string().min(1).max(60),
  baseUrl: z.string().max(300).optional().default(''),
  color: EnvironmentColorSchema.optional().default('sky'),
  envVars: z.record(z.string()).optional().default({}),
  description: z.string().max(500).optional().default(''),
  isDefault: z.boolean().optional().default(false),
  sortOrder: z.number().int().optional().default(10),
});
export type UpsertEnvironmentInput = z.input<typeof UpsertEnvironmentInputSchema>;

export interface ProjectEnvironmentDTO {
  id: number;
  projectId: number;
  envKey: string;
  label: string;
  baseUrl: string;
  color: EnvironmentColor;
  envVars: Record<string, string>;
  description: string;
  isDefault: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface EnvironmentHealthDTO {
  envKey: string;
  label: string;
  color: EnvironmentColor;
  baseUrl: string;
  runCount: number;
  latestRunId: number | null;
  latestRunAt: string | null;
  passRate: number;
  passed: number;
  failed: number;
  flaky: number;
  total: number;
}

export const DEFAULT_ENVIRONMENTS: Array<
  Pick<
    ProjectEnvironmentDTO,
    'envKey' | 'label' | 'baseUrl' | 'color' | 'description' | 'isDefault' | 'sortOrder'
  >
> = [
  {
    envKey: 'local',
    label: '本地开发 (Local)',
    baseUrl: 'http://127.0.0.1:5173',
    color: 'emerald',
    description: '开发者本机启动与单测/E2E 即时验证环境',
    isDefault: true,
    sortOrder: 0,
  },
  {
    envKey: 'dev',
    label: '联调环境 (Dev)',
    baseUrl: '',
    color: 'sky',
    description: '团队共享联调与特性分支集成环境',
    isDefault: false,
    sortOrder: 1,
  },
  {
    envKey: 'staging',
    label: '预发环境 (Staging)',
    baseUrl: '',
    color: 'amber',
    description: '仿真上线前的准生产验收与回归环境',
    isDefault: false,
    sortOrder: 2,
  },
  {
    envKey: 'prod',
    label: '生产巡检 (Prod)',
    baseUrl: '',
    color: 'rose',
    description: '线上只读冒烟与核心链路巡检环境',
    isDefault: false,
    sortOrder: 3,
  },
];

export const RunnerFrameworkSchema = z.enum(['auto', 'playwright', 'vitest', 'junit', 'generic']);
export type RunnerFramework = z.infer<typeof RunnerFrameworkSchema>;

export const RunnerExecutionStatusSchema = z.enum(['running', 'completed', 'failed', 'canceled']);
export type RunnerExecutionStatus = z.infer<typeof RunnerExecutionStatusSchema>;

export const SCHEDULE_PRESETS = [
  { spec: '', label: '仅手动触发（关闭定时）' },
  { spec: 'every:15m', label: '每 15 分钟自动回归' },
  { spec: 'every:30m', label: '每 30 分钟自动回归' },
  { spec: 'every:1h', label: '每 1 小时自动回归' },
  { spec: 'every:6h', label: '每 6 小时自动回归' },
  { spec: 'every:12h', label: '每 12 小时自动回归' },
  { spec: 'daily:02:00', label: '每天凌晨 02:00 定时回归' },
  { spec: 'daily:09:00', label: '每天上午 09:00 定时回归' },
  { spec: 'daily:22:00', label: '每天晚间 22:00 定时回归' },
] as const;

export function computeNextScheduleRunAt(
  spec: string,
  from: Date = new Date(),
): string | null {
  const trimmed = spec.trim();
  if (!trimmed) return null;

  const everyMatch = /^every:(\d+)(m|h)$/i.exec(trimmed);
  if (everyMatch) {
    const val = Math.max(1, Number(everyMatch[1]));
    const unit = everyMatch[2].toLowerCase();
    const deltaMs = unit === 'h' ? val * 3600_000 : val * 60_000;
    return new Date(from.getTime() + deltaMs).toISOString();
  }

  const dailyMatch = /^daily:(\d{1,2}):(\d{2})$/i.exec(trimmed);
  if (dailyMatch) {
    const hh = Math.min(23, Math.max(0, Number(dailyMatch[1])));
    const mm = Math.min(59, Math.max(0, Number(dailyMatch[2])));
    const next = new Date(from.getTime());
    next.setHours(hh, mm, 0, 0);
    if (next.getTime() <= from.getTime()) {
      next.setDate(next.getDate() + 1);
    }
    return next.toISOString();
  }

  return null;
}

export const UpsertRunnerProfileInputSchema = z.object({
  runnerKey: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-_]*$/, '执行器标识仅支持小写字母、数字、连字符和下划线'),
  name: z.string().min(1).max(120),
  command: z.string().min(1).max(1000),
  rerunCommand: z.string().max(1000).optional().default(''),
  cwd: z.string().max(400).optional().default(''),
  framework: RunnerFrameworkSchema.optional().default('auto'),
  reportPath: z.string().max(400).optional().default(''),
  defaultEnv: z.string().min(1).max(40).optional().default('local'),
  defaultRunType: RunTypeSchema.optional().default('full'),
  timeoutSec: z.number().int().min(10).max(3600).optional().default(300),
  scheduleEnabled: z.boolean().optional().default(false),
  scheduleSpec: z.string().max(64).optional().default(''),
});
export type UpsertRunnerProfileInput = z.input<typeof UpsertRunnerProfileInputSchema>;

export interface TestRunnerProfileDTO {
  id: number;
  projectId: number;
  runnerKey: string;
  name: string;
  command: string;
  rerunCommand: string;
  cwd: string;
  framework: RunnerFramework;
  reportPath: string;
  defaultEnv: string;
  defaultRunType: RunType;
  timeoutSec: number;
  scheduleEnabled: boolean;
  scheduleSpec: string;
  lastTriggeredAt: string | null;
  nextRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const TriggerRunnerInputSchema = z.object({
  runnerKey: z.string().min(1).max(64).optional(),
  command: z.string().min(1).max(1000).optional(),
  cwd: z.string().max(400).optional(),
  framework: RunnerFrameworkSchema.optional(),
  reportPath: z.string().max(400).optional(),
  versionName: z.string().max(64).optional(),
  environment: z.string().min(1).max(40).optional(),
  runType: RunTypeSchema.optional(),
  triggerSource: z.enum(['ui', 'schedule', 'cli', 'rerun_failed']).optional().default('ui'),
  failedCaseKeys: z.array(z.string()).optional().default([]),
  failedTitles: z.array(z.string()).optional().default([]),
  failedFiles: z.array(z.string()).optional().default([]),
});
export type TriggerRunnerInput = z.input<typeof TriggerRunnerInputSchema>;

export interface RunnerExecutionDTO {
  id: number;
  projectId: number;
  releaseVersionId: number | null;
  versionName: string;
  runnerId: number | null;
  runnerKey: string;
  runnerName: string;
  environment: string;
  runType: RunType;
  triggerSource: string;
  command: string;
  cwd: string;
  status: RunnerExecutionStatus;
  exitCode: number | null;
  ingestedRunId: number | null;
  ingestedCount: number;
  logText: string;
  errorMessage: string;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number;
}

export interface DetectedRunnerSuggestionDTO {
  runnerKey: string;
  name: string;
  command: string;
  rerunCommand: string;
  cwd?: string;
  framework: RunnerFramework;
  reportPath: string;
  description: string;
}
