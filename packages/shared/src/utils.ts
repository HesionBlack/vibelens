import type {
  AutoReviewPolicy,
  CaseType,
  DesignMethod,
  FeatureMethodologyCoverageDTO,
  FixPacketDTO,
  MethodologyCoverageReportDTO,
  MethodologyPolicy,
  Priority,
  QualityFlag,
  ReviewStatus,
  TestCaseDTO,
  TestCaseVersionDTO,
  TestStep,
} from './schemas.js';
import { DESIGN_METHOD_CATALOG } from './schemas.js';

/**
 * Deterministic lightweight hash for grouping identical failure root causes.
 */
export function computeErrorSignature(
  errorMessage: string,
  stackTrace = '',
  fallbackRef = '',
): string {
  const normalizedMsg = (errorMessage || '')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<UUID>')
    .replace(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?Z?/g, '<TIMESTAMP>')
    .replace(/:\d+:\d+/g, ':<LINE>:<COL>')
    .replace(/\b\d+ms\b/g, '<MS>')
    .replace(/localhost:\d+|127\.0\.0\.1:\d+/g, '<LOCALHOST>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);

  const firstAppFrame =
    stackTrace
      .split('\n')
      .map((line) => line.trim())
      .find(
        (line) =>
          line.startsWith('at ') &&
          !line.includes('node_modules') &&
          !line.includes('node:internal'),
      )
      ?.replace(/:\d+:\d+/g, '')
      .slice(0, 120) ?? '';

  const seed = `${normalizedMsg}|${firstAppFrame || fallbackRef}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `err_${hex}`;
}

export function condenseStackTrace(stackTrace: string, maxLines = 12): string {
  if (!stackTrace) return '';
  const lines = stackTrace.split('\n');
  const important: string[] = [];
  let hiddenCount = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    const isNoise =
      trimmed.startsWith('at ') &&
      (trimmed.includes('node_modules') || trimmed.includes('node:internal'));

    if (isNoise) {
      hiddenCount += 1;
      continue;
    }

    if (hiddenCount > 0) {
      important.push(`    ... (${hiddenCount} internal/node_modules frames collapsed)`);
      hiddenCount = 0;
    }
    important.push(line);
    if (important.length >= maxLines) break;
  }

  if (hiddenCount > 0 && important.length < maxLines) {
    important.push(`    ... (${hiddenCount} internal/node_modules frames collapsed)`);
  }
  return important.join('\n');
}

export function classifyFailureCategory(
  errorMessage: string,
  triageStatus?: string,
): 'code_bug' | 'outdated_case' | 'flaky_env' | 'unknown' {
  if (triageStatus === 'confirmed_bug') return 'code_bug';
  if (triageStatus === 'outdated_case') return 'outdated_case';
  if (triageStatus === 'flaky_env') return 'flaky_env';

  const msg = errorMessage.toLowerCase();
  if (
    msg.includes('econnrefused') ||
    msg.includes('etimedout') ||
    msg.includes('timeout') ||
    msg.includes('network') ||
    msg.includes('socket hang up')
  ) {
    return 'flaky_env';
  }
  if (
    msg.includes('locator') ||
    msg.includes('strict mode violation') ||
    msg.includes('waiting for selector') ||
    msg.includes('element(s) not found')
  ) {
    return 'outdated_case';
  }
  if (
    msg.includes('expect(') ||
    msg.includes('assertionerror') ||
    msg.includes('500') ||
    msg.includes('typeerror') ||
    msg.includes('referenceerror')
  ) {
    return 'code_bug';
  }
  return 'unknown';
}

export interface CaseVersionDiffField {
  field: string;
  label: string;
  before: string;
  after: string;
  changed: boolean;
}

export function diffCaseVersions(
  before: TestCaseVersionDTO,
  after: TestCaseVersionDTO,
): CaseVersionDiffField[] {
  const formatSteps = (v: TestCaseVersionDTO) =>
    v.steps.map((s) => `${s.index}. ${s.action}${s.expected ? ` => ${s.expected}` : ''}`).join('\n');

  const pairs: Array<{ field: string; label: string; before: string; after: string }> = [
    { field: 'title', label: '用例标题', before: before.title, after: after.title },
    { field: 'preconditions', label: '前置条件', before: before.preconditions, after: after.preconditions },
    { field: 'steps', label: '测试步骤', before: formatSteps(before), after: formatSteps(after) },
    { field: 'expectedResult', label: '预期结果', before: before.expectedResult, after: after.expectedResult },
    { field: 'tags', label: '标签', before: before.tags.join(', '), after: after.tags.join(', ') },
  ];

  return pairs.map((item) => ({
    ...item,
    changed: item.before !== item.after,
  }));
}

export function renderFixPacketMarkdown(packet: Omit<FixPacketDTO, 'markdown'>): string {
  const lines: string[] = [];
  lines.push(`# TestLens AI Fix Packet (${packet.errorSignature})`);
  lines.push('');
  lines.push(`- **项目**: \`${packet.projectKey}\` | **版本**: \`${packet.versionName}\``);
  lines.push(`- **人工裁决状态**: \`${packet.triageStatus}\` | **疑似类别**: \`${packet.suspectedCategory}\``);
  if (packet.triageNote) {
    lines.push(`- **人工批注**: ${packet.triageNote}`);
  }
  lines.push('');
  lines.push(`> **护栏约束**: ${packet.guardrailInstruction}`);
  lines.push('');

  lines.push(`## 受影响失败用例 (${packet.cases.length})`);
  for (const c of packet.cases) {
    lines.push('');
    lines.push(`### [${c.caseKey}@v${c.caseVersionNo}] ${c.title} (${c.priority} / ${c.caseType})`);
    if (c.automationRef) lines.push(`- **自动化定位**: \`${c.automationRef}\``);
    if (c.preconditions) lines.push(`- **前置条件**: ${c.preconditions}`);
    if (c.expectedResult) lines.push(`- **验收预期**: ${c.expectedResult}`);
    if (c.steps.length > 0) {
      lines.push('- **测试步骤**:');
      for (const s of c.steps) {
        lines.push(`  ${s.index}. ${s.action}${s.expected ? ` → 预期：${s.expected}` : ''}`);
      }
    }
    lines.push(`- **错误信息**: \`${c.errorMessage || 'N/A'}\``);
    if (c.assertionDiff) {
      lines.push('- **断言对比**:');
      lines.push(`  - Expected: \`${c.assertionDiff.expected}\``);
      lines.push(`  - Actual: \`${c.assertionDiff.actual}\``);
    }
    if (c.condensedStack) {
      lines.push('- **精简堆栈**:');
      lines.push('```text');
      lines.push(c.condensedStack);
      lines.push('```');
    }
    if (c.networkErrors.length > 0) {
      lines.push('- **接口异常**:');
      for (const net of c.networkErrors.slice(0, 5)) {
        lines.push(`  - \`${net.method} ${net.url}\` → HTTP ${net.status ?? 'ERR'} ${net.responsePreview ? `(${net.responsePreview.slice(0, 120)})` : ''}`);
      }
    }
    if (c.consoleErrors.length > 0) {
      lines.push('- **控制台错误**:');
      for (const log of c.consoleErrors.slice(0, 5)) {
        lines.push(`  - [${log.level}] ${log.message}`);
      }
    }
    if (c.evidenceFiles.length > 0) {
      lines.push('- **本地证据文件**:');
      for (const f of c.evidenceFiles) {
        lines.push(`  - [${f.kind}] ${f.label || f.localPath} → \`${f.localPath}\``);
      }
    }
  }

  if (packet.previousFixAttempts.length > 0) {
    lines.push('');
    lines.push('## 历史修复尝试（请避免重复无效方案）');
    for (const attempt of packet.previousFixAttempts) {
      lines.push(
        `- [${attempt.outcome}] (${attempt.createdAt}) \`${attempt.commitSha || 'no-commit'}\` by ${attempt.agentName}: ${attempt.summary}`,
      );
    }
  }

  lines.push('');
  lines.push('## 建议执行的 CLI 验证闭环');
  lines.push('```bash');
  for (const cmd of packet.recommendedCliFlow) {
    lines.push(cmd);
  }
  lines.push('```');

  return lines.join('\n');
}

const VAGUE_EXPECTED_PATTERNS = [
  /^正常(显示|工作|运行|跳转)?[。.]?$/,
  /^成功[。.]?$/,
  /^无异常[。.]?$/,
  /^ok$/i,
  /^works?$/i,
  /^pass(ed)?$/i,
];

export interface CaseQualityAuditResult {
  qualityScore: number;
  qualityFlags: QualityFlag[];
  recommendedStatus: ReviewStatus;
  reviewNote: string;
}

/**
 * Deterministic static quality auditor + risk-tiered auto-review evaluator.
 * Detects "test theater" patterns (vague assertions, empty steps, version downgrade)
 * and routes cases to `ai_approved` vs `needs_human` according to project AutoReviewPolicy.
 */
export function auditAndEvaluateCaseReview(params: {
  priority: Priority;
  caseType: CaseType;
  designMethod?: DesignMethod;
  requireDesignMethodTag?: boolean;
  requirementRef?: string;
  requireRequirementRef?: boolean;
  title: string;
  expectedResult: string;
  steps: Array<{ index: number; action: string; expected?: string }>;
  automationRef: string;
  previousVersion?: {
    stepsCount: number;
    expectedResultLength: number;
  };
  policy: AutoReviewPolicy;
}): CaseQualityAuditResult {
  let score = 100;
  const flags: QualityFlag[] = [];

  const title = (params.title || '').trim();
  const expected = (params.expectedResult || '').trim();
  const steps = params.steps ?? [];

  if (title.length < 6) {
    score -= 12;
    flags.push({
      code: 'SHORT_TITLE',
      severity: 'warning',
      message: '用例标题过短，缺乏明确业务行为描述',
    });
  }

  if (!expected) {
    score -= 25;
    flags.push({
      code: 'MISSING_EXPECTED',
      severity: 'high',
      message: '缺少明确的可断言预期结果',
    });
  } else if (
    expected.length < 6 ||
    VAGUE_EXPECTED_PATTERNS.some((re) => re.test(expected))
  ) {
    score -= 22;
    flags.push({
      code: 'VAGUE_EXPECTED',
      severity: 'high',
      message: `预期结果过于空泛（"${expected}"），疑似弱断言/测试剧场风险`,
    });
  }

  if ((params.caseType === 'e2e' || params.caseType === 'api') && steps.length === 0) {
    score -= 18;
    flags.push({
      code: 'MISSING_STEPS',
      severity: 'warning',
      message: `${params.caseType.toUpperCase()} 用例缺少结构化测试步骤`,
    });
  }

  if (steps.some((s) => !s.action.trim())) {
    score -= 10;
    flags.push({
      code: 'EMPTY_STEP_ACTION',
      severity: 'warning',
      message: '存在空的测试步骤操作',
    });
  }

  if (!params.automationRef.trim()) {
    score -= 8;
    flags.push({
      code: 'MISSING_AUTOMATION_REF',
      severity: 'warning',
      message: '尚未关联自动化脚本路径（automationRef）',
    });
  }

  if (
    params.requireDesignMethodTag &&
    (!params.designMethod || params.designMethod === 'unspecified')
  ) {
    score -= 6;
    flags.push({
      code: 'MISSING_DESIGN_METHOD',
      severity: 'warning',
      message: '尚未标注测试设计方法论（designMethod），建议明确如 EP/BVA/场景法/判定表等',
    });
  }

  const hasReqRef = Boolean((params.requirementRef || '').trim());
  const hasAutoRef = Boolean(params.automationRef.trim());
  if (params.requireRequirementRef && !hasReqRef) {
    if (!hasAutoRef) {
      score -= 12;
      flags.push({
        code: 'ORPHAN_UNGROUNDED_CASE',
        severity: 'high',
        message:
          '既无需求/规则锚点（requirementRef）又无自动化定位（automationRef），存在 AI 脑补/孤立用例幻觉风险',
      });
    } else {
      score -= 6;
      flags.push({
        code: 'MISSING_REQUIREMENT_REF',
        severity: 'warning',
        message: '缺少需求/规则锚点（requirementRef），难以核验预期来自 PRD 而非照代码反推',
      });
    }
  }

  // Detect downgrade during version snapshot upgrade
  let hasDowngrade = false;
  if (params.previousVersion) {
    if (
      params.previousVersion.stepsCount >= 2 &&
      steps.length < params.previousVersion.stepsCount
    ) {
      hasDowngrade = true;
      score -= 20;
      flags.push({
        code: 'STEPS_REDUCED',
        severity: 'high',
        message: `跨版本升级时步骤数量减少（${params.previousVersion.stepsCount} → ${steps.length}），疑似弱化测试覆盖`,
      });
    }
    if (
      params.previousVersion.expectedResultLength >= 20 &&
      expected.length < params.previousVersion.expectedResultLength * 0.5
    ) {
      hasDowngrade = true;
      score -= 18;
      flags.push({
        code: 'EXPECTED_SHRUNK',
        severity: 'high',
        message: '跨版本升级时预期结果大幅缩水，请确认是否降低了验收标准',
      });
    }
  }

  score = Math.max(0, Math.min(100, score));
  const hasHighRisk = flags.some((f) => f.severity === 'high');

  const { policy } = params;
  if (!policy.enabled) {
    return {
      qualityScore: score,
      qualityFlags: flags,
      recommendedStatus: 'pending',
      reviewNote: '项目已关闭自动审核策略，等待人工审核',
    };
  }

  const reasons: string[] = [];
  if (params.priority === 'P0' && policy.requireHumanOnP0) {
    reasons.push('P0 核心用例需人工把关');
  }
  if (!policy.autoApprovePriorities.includes(params.priority)) {
    reasons.push(`优先级 ${params.priority} 未开启自动放行`);
  }
  if (score < policy.minQualityScore) {
    reasons.push(`质量体检分 ${score} 低于自动放行阈值 ${policy.minQualityScore}`);
  }
  if (policy.requireHumanOnQualityWarning && hasHighRisk) {
    reasons.push('触发高风险“测试剧场”规则告警');
  }
  if (policy.requireHumanOnDowngrade && hasDowngrade) {
    reasons.push('跨版本升级疑似弱化验收标准');
  }

  if (reasons.length > 0) {
    return {
      qualityScore: score,
      qualityFlags: flags,
      recommendedStatus: 'needs_human',
      reviewNote: `AI 初审转人工复核：${reasons.join('；')}`,
    };
  }

  return {
    qualityScore: score,
    qualityFlags: flags,
    recommendedStatus: 'ai_approved',
    reviewNote: `AI 自动审核通过（质量分 ${score}/100，符合分级放行策略）`,
  };
}

const ALL_DESIGN_METHODS: DesignMethod[] = [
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
];

const METHOD_LABEL_MAP = new Map<DesignMethod, string>(
  DESIGN_METHOD_CATALOG.map((m) => [m.id, `${m.label}(${m.shortCode})`]),
);

function emptyMethodCounts(): Record<DesignMethod, number> {
  const counts = {} as Record<DesignMethod, number>;
  for (const m of ALL_DESIGN_METHODS) counts[m] = 0;
  return counts;
}

function emptyPyramidCounts(): Record<CaseType, number> {
  return { unit: 0, api: 0, e2e: 0, visual: 0, ai_eval: 0 };
}

/**
 * Analyze testing methodology coverage across a project/version and per feature module.
 */
export function analyzeMethodologyCoverage(params: {
  projectKey: string;
  versionName?: string | null;
  cases: Array<
    Pick<
      TestCaseDTO,
      'featureKey' | 'featureName' | 'designMethod' | 'requirementRef' | 'caseType' | 'scopeRole'
    >
  >;
  policy: MethodologyPolicy;
}): MethodologyCoverageReportDTO {
  const activeCases = params.cases.filter((c) => c.scopeRole !== 'deprecated');
  const required = params.policy.requiredMethods.filter((m) => m !== 'unspecified');

  const overallMethodCounts = emptyMethodCounts();
  const pyramidCounts = emptyPyramidCounts();
  let taggedCases = 0;
  let groundedCases = 0;

  const byFeature = new Map<
    string,
    {
      featureKey: string;
      featureName: string;
      totalCases: number;
      taggedCases: number;
      groundedCases: number;
      methodCounts: Record<DesignMethod, number>;
      pyramidCounts: Record<CaseType, number>;
    }
  >();

  for (const c of activeCases) {
    const method: DesignMethod = c.designMethod || 'unspecified';
    const isGrounded = Boolean((c.requirementRef || '').trim());
    overallMethodCounts[method] = (overallMethodCounts[method] ?? 0) + 1;
    pyramidCounts[c.caseType] = (pyramidCounts[c.caseType] ?? 0) + 1;
    if (method !== 'unspecified') taggedCases += 1;
    if (isGrounded) groundedCases += 1;

    let fg = byFeature.get(c.featureKey);
    if (!fg) {
      fg = {
        featureKey: c.featureKey,
        featureName: c.featureName,
        totalCases: 0,
        taggedCases: 0,
        groundedCases: 0,
        methodCounts: emptyMethodCounts(),
        pyramidCounts: emptyPyramidCounts(),
      };
      byFeature.set(c.featureKey, fg);
    }
    fg.totalCases += 1;
    fg.methodCounts[method] = (fg.methodCounts[method] ?? 0) + 1;
    fg.pyramidCounts[c.caseType] = (fg.pyramidCounts[c.caseType] ?? 0) + 1;
    if (method !== 'unspecified') fg.taggedCases += 1;
    if (isGrounded) fg.groundedCases += 1;
  }

  const coveredRequired = required.filter((m) => overallMethodCounts[m] > 0);
  const missingRequired = required.filter((m) => overallMethodCounts[m] === 0);
  const overallCoverageRate =
    required.length === 0 ? 100 : Math.round((coveredRequired.length / required.length) * 100);
  const taggedRate =
    activeCases.length === 0 ? 100 : Math.round((taggedCases / activeCases.length) * 100);
  const groundedRate =
    activeCases.length === 0 ? 100 : Math.round((groundedCases / activeCases.length) * 100);

  const features: FeatureMethodologyCoverageDTO[] = Array.from(byFeature.values()).map((fg) => {
    const fCovered = required.filter((m) => fg.methodCounts[m] > 0);
    const fMissing = required.filter((m) => fg.methodCounts[m] === 0);
    const fRate = required.length === 0 ? 100 : Math.round((fCovered.length / required.length) * 100);
    const fGroundedRate =
      fg.totalCases === 0 ? 100 : Math.round((fg.groundedCases / fg.totalCases) * 100);
    const fSuggestions: string[] = [];
    if (fMissing.length > 0 && fg.totalCases > 0) {
      fSuggestions.push(
        `缺少必选方法论：${fMissing.map((m) => METHOD_LABEL_MAP.get(m) ?? m).join('、')}`,
      );
    }
    if (fg.taggedCases < fg.totalCases) {
      fSuggestions.push(`有 ${fg.totalCases - fg.taggedCases} 条用例尚未标注 designMethod`);
    }
    if (params.policy.requireRequirementRef && fg.groundedCases < fg.totalCases) {
      fSuggestions.push(
        `有 ${fg.totalCases - fg.groundedCases} 条用例缺少需求锚点（requirementRef），存在脱离 PRD 的幻觉风险`,
      );
    }
    if (fg.totalCases >= 4 && fg.pyramidCounts.e2e / fg.totalCases >= 0.85) {
      fSuggestions.push('E2E 占比偏高，建议将纯校验/规则类用例下沉至 Unit 或 API 层');
    }
    return {
      featureKey: fg.featureKey,
      featureName: fg.featureName,
      totalCases: fg.totalCases,
      taggedCases: fg.taggedCases,
      groundedCases: fg.groundedCases,
      groundedRate: fGroundedRate,
      methodCounts: fg.methodCounts,
      coveredRequired: fCovered,
      missingRequired: fMissing,
      coverageRate: fRate,
      pyramidCounts: fg.pyramidCounts,
      suggestions: fSuggestions,
    };
  });

  const suggestions: string[] = [];
  if (activeCases.length === 0) {
    suggestions.push('当前尚无计划用例，可使用「场景 1」提示词按测试设计方法论生成首批结构化用例。');
  } else {
    if (missingRequired.length > 0) {
      suggestions.push(
        `项目整体缺少必选方法论：${missingRequired.map((m) => METHOD_LABEL_MAP.get(m) ?? m).join('、')}`,
      );
    }
    if (taggedRate < 80) {
      suggestions.push(
        `当前仅 ${taggedRate}% 用例标注了设计方法论（designMethod），建议在下次 upsert 时补全标注。`,
      );
    }
    if (params.policy.requireRequirementRef && groundedRate < 80) {
      suggestions.push(
        `当前仅 ${groundedRate}% 用例关联了需求/规则锚点（requirementRef），建议为每条用例补齐 PRD 章节或规则依据以防 AI 幻觉。`,
      );
    }
    if (
      params.policy.enforceTestPyramidGuidance &&
      activeCases.length >= 6 &&
      pyramidCounts.e2e / activeCases.length >= 0.85
    ) {
      suggestions.push(
        `测试分层失衡：E2E 用例占比 ${Math.round((pyramidCounts.e2e / activeCases.length) * 100)}%，建议按 Testing Trophy 原则将边界/等价类/判定表逻辑下沉至 Unit/API 层。`,
      );
    }
  }

  return {
    projectKey: params.projectKey,
    versionName: params.versionName ?? null,
    policy: params.policy,
    totalCases: activeCases.length,
    taggedCases,
    taggedRate,
    groundedCases,
    groundedRate,
    overallMethodCounts,
    coveredRequired,
    missingRequired,
    overallCoverageRate,
    pyramidCounts,
    features,
    suggestions,
  };
}

export function formatMethodologyPromptSection(policy: MethodologyPolicy): string {
  const byId = new Map(DESIGN_METHOD_CATALOG.map((m) => [m.id, m]));
  const reqLines = policy.requiredMethods
    .filter((m) => m !== 'unspecified')
    .map((id) => {
      const meta = byId.get(id);
      return meta
        ? `   - \`${meta.id}\`（${meta.label} / ${meta.englishName}）：${meta.whenToUse}`
        : `   - \`${id}\``;
    });
  const recLines = policy.recommendedMethods
    .filter((m) => m !== 'unspecified')
    .map((id) => {
      const meta = byId.get(id);
      return meta ? `\`${meta.id}\`(${meta.label})` : `\`${id}\``;
    });

  const lines: string[] = [];
  lines.push('   **必选测试设计方法论（每项适用模块必须覆盖，并在 JSON 中标注 `designMethod`）**：');
  if (reqLines.length > 0) {
    lines.push(...reqLines);
  } else {
    lines.push('   - 根据需求特征自由选择合适方法论并标注 `designMethod`');
  }
  if (recLines.length > 0) {
    lines.push(`   **按需推荐方法论**：${recLines.join('、')}`);
  }
  if (policy.enforceTestPyramidGuidance) {
    lines.push(
      '   **测试金字塔分层原则（Testing Trophy）**：纯输入校验/算法规则（EP/BVA/判定表）优先下沉到 `unit` 或 `api`，跨页面核心用户旅程使用 `e2e`，避免全部堆砌脆弱的 E2E。',
    );
  }
  lines.push(
    '   **反用例幻觉护栏（No Source, No Case）**：① **PRD/需求文档定预期（Expected），真实代码定入口/路由/字段/选择器**，严禁仅靠业务代码反推预期把代码 Bug 固化进测试；② 每条用例必须填写 `requirementRef`（指向具体 PRD 章节、需求 ID 或业务规则文件）；③ 对 PRD 未写清的边界或字段限制，**禁止脑补臆测**，必须单独列出「待确认需求歧义清单」；④ 若发现代码实现与 PRD 冲突，严禁迁就代码，必须显式标红「PRD 与代码冲突项」。',
  );
  if (policy.customRules.trim()) {
    lines.push(`   **本项目专属测试规范**：${policy.customRules.trim()}`);
  }
  return lines.join('\n');
}
