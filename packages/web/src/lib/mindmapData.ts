import type {
  DevTaskDTO,
  FeatureDTO,
  LifecycleOverviewDTO,
  LifecycleStageStatus,
  ModuleDeliverySummaryDTO,
  ProjectDecisionDTO,
  ProjectDTO,
  ReleaseVersionDTO,
  TaskStatus,
  TestCaseDTO,
  VersionStatus,
} from '@vibelens/shared';
import type { DashboardResponse } from '@/lib/api';
import { formatDuration } from '@/lib/utils';
import type { MindMapStatusTone, MindMapTreeNode } from './mindmapLayout';

export type MindMapPerspective = 'panorama' | 'modules' | 'versions';

export interface MindMapDataInput {
  project?: ProjectDTO;
  versionName: string;
  versions: ReleaseVersionDTO[];
  features?: FeatureDTO[];
  overview?: LifecycleOverviewDTO;
  dashboard?: DashboardResponse;
  tasks: DevTaskDTO[];
  decisions: ProjectDecisionDTO[];
  cases: TestCaseDTO[];
}

const STAGE_STATUS_META: Record<LifecycleStageStatus, { label: string; tone: MindMapStatusTone }> = {
  completed: { label: '已完成', tone: 'success' },
  in_progress: { label: '进行中', tone: 'progress' },
  waiting_human: { label: '待确认', tone: 'warning' },
  not_started: { label: '未开始', tone: 'neutral' },
};

const TASK_STATUS_META: Record<TaskStatus, { label: string; tone: MindMapStatusTone }> = {
  done: { label: '已完成', tone: 'success' },
  in_progress: { label: '开发中', tone: 'progress' },
  in_review: { label: '待确认', tone: 'warning' },
  blocked: { label: '阻塞中', tone: 'danger' },
  todo: { label: '待开始', tone: 'neutral' },
};

const MODULE_READINESS_META: Record<
  ModuleDeliverySummaryDTO['readiness'],
  { label: string; tone: MindMapStatusTone }
> = {
  ready: { label: '已就绪', tone: 'success' },
  in_progress: { label: '推进中', tone: 'progress' },
  at_risk: { label: '有风险', tone: 'danger' },
  not_started: { label: '未开始', tone: 'neutral' },
};

const VERSION_STATUS_LABEL: Record<VersionStatus, { label: string; tone: MindMapStatusTone }> = {
  planning: { label: '规划中', tone: 'neutral' },
  testing: { label: '迭代中', tone: 'progress' },
  released: { label: '已发布', tone: 'success' },
  archived: { label: '已归档', tone: 'neutral' },
};

function caseStatusTone(status?: TestCaseDTO['effectiveStatus']): {
  label: string;
  tone: MindMapStatusTone;
  isRisk: boolean;
} {
  switch (status) {
    case 'passed':
      return { label: '通过', tone: 'success', isRisk: false };
    case 'failed':
      return { label: '失败', tone: 'danger', isRisk: true };
    case 'blocked':
      return { label: '阻塞', tone: 'danger', isRisk: true };
    case 'flaky':
      return { label: '波动', tone: 'warning', isRisk: true };
    case 'skipped':
      return { label: '跳过', tone: 'warning', isRisk: false };
    default:
      return { label: '未测', tone: 'neutral', isRisk: false };
  }
}

function buildCaseNode(tc: TestCaseDTO, prefix: string): MindMapTreeNode {
  const st = caseStatusTone(tc.effectiveStatus);
  const stepCount = tc.latestVersion.steps?.length ?? 0;
  const artCount = tc.artifactCount ?? 0;
  const subParts = [tc.caseKey, tc.priority, tc.caseType.toUpperCase()];
  if (tc.lastDurationMs != null && tc.effectiveStatus && tc.effectiveStatus !== 'untested') {
    subParts.push(formatDuration(tc.lastDurationMs));
  }
  if (stepCount > 0) {
    subParts.push(`${stepCount} 步动作`);
  }
  return {
    id: `${prefix}:case:${tc.caseKey}`,
    kind: 'case',
    title: tc.latestVersion.title,
    subtitle: subParts.join(' · '),
    tone: st.tone,
    countBadge: st.label,
    meta: {
      code: tc.caseKey,
      badgeText: `${tc.priority} ${st.label}`,
      description: tc.latestVersion.expectedResult || tc.requirementRef || '暂无预期结果说明',
      isRisk: st.isRisk || tc.isStale || tc.reviewStatus === 'needs_human',
      caseKey: tc.caseKey,
      lastResultId: tc.lastResultId ?? null,
      artifactCount: artCount,
      hasVisualEvidence: artCount > 0,
      fields: [
        { label: '所属功能', value: `${tc.featureName} (${tc.featureKey})` },
        { label: '测试情况', value: st.label },
        ...(tc.lastDurationMs != null
          ? [{ label: '最近耗时', value: formatDuration(tc.lastDurationMs) }]
          : []),
        ...(tc.lastEnvironment ? [{ label: '执行环境', value: tc.lastEnvironment }] : []),
        { label: '优先级 / 类型', value: `${tc.priority} · ${tc.caseType.toUpperCase()}` },
        { label: '动作步骤 / 画面', value: `${stepCount} 步 · ${artCount} 份画面` },
        ...(tc.requirementRef ? [{ label: '需求锚点', value: tc.requirementRef }] : []),
        ...(tc.automationRef ? [{ label: '自动化脚本', value: tc.automationRef }] : []),
      ],
      targetPath: `/cases?feature=${encodeURIComponent(tc.featureKey)}`,
      targetLabel: '前往测试用例库查看',
    },
  };
}

function buildTaskNode(task: DevTaskDTO, prefix: string): MindMapTreeNode {
  const meta = TASK_STATUS_META[task.status];
  return {
    id: `${prefix}:task:${task.taskKey}`,
    kind: 'task',
    title: task.title,
    subtitle: `${task.taskKey} · ${task.priority}${task.featureName ? ` · ${task.featureName}` : ''}`,
    tone: meta.tone,
    countBadge: meta.label,
    meta: {
      code: task.taskKey,
      badgeText: `${task.priority} ${meta.label}`,
      description:
        task.blockerReason
          ? `阻塞原因：${task.blockerReason}`
          : task.acceptanceCriteria || task.description || '暂无详细描述',
      isRisk: task.status === 'blocked' || task.status === 'in_review',
      fields: [
        { label: '任务状态', value: meta.label },
        { label: '优先级', value: task.priority },
        { label: '负责方式', value: `${task.ownerType.toUpperCase()} (${task.ownerName})` },
        { label: '所属阶段', value: task.stageId },
        ...(task.featureName ? [{ label: '所属模块', value: `${task.featureName} (${task.featureKey})` }] : []),
        ...(task.commitSha ? [{ label: '关联提交', value: task.commitSha.slice(0, 10) }] : []),
      ],
      targetPath: '/tasks',
      targetLabel: '前往任务看板查看步骤截图',
    },
  };
}

interface DomainBucket {
  domainKey: string;
  domainName: string;
  description: string;
  order: number;
  modules: ModuleDeliverySummaryDTO[];
}

const DOMAIN_RULES: Array<{
  key: string;
  name: string;
  desc: string;
  order: number;
  matchKey: (m: ModuleDeliverySummaryDTO) => boolean;
  matchKeyword: (m: ModuleDeliverySummaryDTO) => boolean;
}> = [
  {
    key: 'ai-creation-compliance',
    name: 'AI 创作与合规体系',
    desc: 'AI 员工内容生成、作品库版本追溯、两层合规检测与发布留痕 Hash 链',
    order: 1,
    matchKey: (m) => /^F0[356]-/i.test(m.featureKey),
    matchKeyword: (m) =>
      /(AI\s*员工|创作|合规|作品库|留痕|agent|compliance|works|prompt)/i.test(
        `${m.featureKey} ${m.featureName}`,
      ),
  },
  {
    key: 'account-team',
    name: '账号与团队协同',
    desc: '登录鉴权、冷启动画像、个人资料与消息、团队邀请成员及权限设置',
    order: 2,
    matchKey: (m) => /^F0[12]-/i.test(m.featureKey),
    matchKeyword: (m) =>
      /(账号|登录|认证|成员|邀请|个人资料|消息中心|auth|user|rbac|profile)/i.test(
        `${m.featureKey} ${m.featureName}`,
      ),
  },
  {
    key: 'credits-commerce',
    name: '积分与商业化交易',
    desc: '积分批次冻结/结算账本、会员定价套餐、支付回调幂等与电子开票',
    order: 3,
    matchKey: (m) => /^F0[78]-/i.test(m.featureKey),
    matchKeyword: (m) =>
      /(积分|会员|定价|支付|订单|开票|交易|商城|checkout|pricing|payment|billing|credit|order)/i.test(
        `${m.featureKey} ${m.featureName}`,
      ),
  },
  {
    key: 'materials-growth',
    name: '素材经营与客户增长',
    desc: '今日素材画像改写、团队素材下发撤回、客户档案跟进、我的思维与团队数据看板',
    order: 4,
    matchKey: (m) => /^(F09|F10|F11|F12|F14|F15)-/i.test(m.featureKey),
    matchKeyword: (m) =>
      /(素材|客户|数据看板|思维|跟进|增长|crm|material|customer|dashboard|mind)/i.test(
        `${m.featureKey} ${m.featureName}`,
      ),
  },
  {
    key: 'admin-backoffice',
    name: '运营后台管理',
    desc: '独立运营门户、应用配置灰度回滚、违禁词库回归门禁、用户/订单运营与只读审计',
    order: 5,
    matchKey: (m) => /^F13-/i.test(m.featureKey),
    matchKeyword: (m) =>
      /(运营|后台|排期|词库|申诉|成本看板|审计|admin|ops|backoffice)/i.test(
        `${m.featureKey} ${m.featureName}`,
      ),
  },
  {
    key: 'observability-infra',
    name: '可观测性与基础设施',
    desc: '结构化脱敏日志、运行埋点、错误兜底与系统可观测调试能力',
    order: 6,
    matchKey: (m) => /^F16-/i.test(m.featureKey),
    matchKeyword: (m) =>
      /(日志|可观测|监控|基础|observability|log|monitor|infra)/i.test(
        `${m.featureKey} ${m.featureName}`,
      ),
  },
  {
    key: 'auto-discovered',
    name: '待归类 / 自动发现',
    desc: '自动化测试上报时自动发现、待人工归类到业务模块的草案用例',
    order: 99,
    matchKey: (m) => /^FEAT-AUTO$/i.test(m.featureKey),
    matchKeyword: (m) => /自动发现/.test(m.featureName),
  },
];

// Keyword fallback checks admin/backoffice & auto-discovered before generic domain terms
const KEYWORD_FALLBACK_ORDER = [
  'auto-discovered',
  'admin-backoffice',
  'materials-growth',
  'ai-creation-compliance',
  'credits-commerce',
  'account-team',
  'observability-infra',
];

function groupModulesIntoDomains(
  modules: ModuleDeliverySummaryDTO[],
  features: FeatureDTO[] = [],
): DomainBucket[] {
  if (modules.length === 0) return [];

  // Priority 1: Explicit parentId hierarchy configured on features
  const featureById = new Map(features.map((f) => [f.id, f]));
  const featureByKey = new Map(features.map((f) => [f.featureKey, f]));
  const hasExplicitHierarchy = features.some((f) => f.parentId !== null && featureById.has(f.parentId));

  if (hasExplicitHierarchy) {
    const map = new Map<string, DomainBucket>();
    for (const m of modules) {
      const f = featureByKey.get(m.featureKey);
      const parent = f?.parentId ? featureById.get(f.parentId) : null;
      const key = parent ? parent.featureKey : 'core-modules';
      const name = parent ? parent.name : '核心业务大模块';
      const desc = parent ? parent.description : '顶层核心功能模块汇总';
      const order = parent ? parent.sortOrder : 50;
      const bucket = map.get(key) ?? {
        domainKey: key,
        domainName: name,
        description: desc,
        order,
        modules: [],
      };
      bucket.modules.push(m);
      map.set(key, bucket);
    }
    return Array.from(map.values()).sort((a, b) => a.order - b.order);
  }

  // Priority 2: Smart domain grouping (Pass 1: explicit feature key -> Pass 2: prioritized keyword fallback)
  const bucketMap = new Map<string, DomainBucket>();
  const unmatched: ModuleDeliverySummaryDTO[] = [];
  const rulesByKey = new Map(DOMAIN_RULES.map((r) => [r.key, r]));
  const keywordRules = KEYWORD_FALLBACK_ORDER.map((k) => rulesByKey.get(k)).filter(
    (r): r is (typeof DOMAIN_RULES)[number] => Boolean(r),
  );

  for (const m of modules) {
    const matched =
      DOMAIN_RULES.find((r) => r.matchKey(m)) ?? keywordRules.find((r) => r.matchKeyword(m));
    if (matched) {
      const bucket = bucketMap.get(matched.key) ?? {
        domainKey: matched.key,
        domainName: matched.name,
        description: matched.desc,
        order: matched.order,
        modules: [],
      };
      bucket.modules.push(m);
      bucketMap.set(matched.key, bucket);
    } else {
      unmatched.push(m);
    }
  }

  if (unmatched.length > 0) {
    // Group unmatched modules sharing a common key prefix (e.g. "API-*") when >= 2
    const prefixCounts = new Map<string, ModuleDeliverySummaryDTO[]>();
    for (const m of unmatched) {
      const prefix = m.featureKey.split(/[-_]/)[0] || 'CORE';
      const arr = prefixCounts.get(prefix) ?? [];
      arr.push(m);
      prefixCounts.set(prefix, arr);
    }
    const leftovers: ModuleDeliverySummaryDTO[] = [];
    for (const [prefix, list] of prefixCounts.entries()) {
      if (list.length >= 2) {
        bucketMap.set(`prefix-${prefix}`, {
          domainKey: `prefix-${prefix}`,
          domainName: `${prefix} 功能域`,
          description: `按模块前缀 ${prefix} 自动聚合的 ${list.length} 项下属功能`,
          order: 40,
          modules: list,
        });
      } else {
        leftovers.push(...list);
      }
    }
    if (leftovers.length > 0) {
      bucketMap.set('core-other', {
        domainKey: 'core-other',
        domainName: '其他核心功能',
        description: '项目其他独立功能模块',
        order: 60,
        modules: leftovers,
      });
    }
  }

  return Array.from(bucketMap.values()).sort((a, b) => a.order - b.order);
}

/**
 * Build a Sub-Feature node whose direct children are its Test Cases (with live execution status).
 */
function buildFeatureWithCasesNode(
  mod: ModuleDeliverySummaryDTO,
  moduleTasks: DevTaskDTO[],
  moduleCases: TestCaseDTO[],
  prefix: string,
  defaultCollapsed = true,
): MindMapTreeNode {
  const readiness = MODULE_READINESS_META[mod.readiness];

  // Order cases: failed/blocked -> flaky/untested -> passed
  const failedCases = moduleCases.filter(
    (c) => c.effectiveStatus === 'failed' || c.effectiveStatus === 'blocked',
  );
  const attentionCases = moduleCases.filter(
    (c) => c.effectiveStatus === 'flaky' || !c.effectiveStatus || c.effectiveStatus === 'untested',
  );
  const passedCases = moduleCases.filter(
    (c) => c.effectiveStatus === 'passed' || c.effectiveStatus === 'skipped',
  );
  const sortedCases = [...failedCases, ...attentionCases, ...passedCases];

  const visualCaseCount = moduleCases.filter((c) => (c.artifactCount ?? 0) > 0).length;

  const caseNodes: MindMapTreeNode[] =
    sortedCases.length > 0
      ? sortedCases.map((c) => buildCaseNode(c, `${prefix}:feat:${mod.featureKey}`))
      : [
          {
            id: `${prefix}:feat:${mod.featureKey}:empty`,
            kind: 'info',
            title: '暂无测试用例',
            subtitle: '可通过 CLI 或用例库补充本功能用例',
            tone: 'neutral',
            meta: {
              targetPath: `/cases?feature=${encodeURIComponent(mod.featureKey)}`,
              targetLabel: '前往补充用例',
            },
          },
        ];

  const tone: MindMapStatusTone =
    mod.casesFailed > 0 || mod.tasksBlocked > 0
      ? 'danger'
      : mod.casesUntested > 0 && mod.casesTotal > 0
        ? 'warning'
        : mod.casesTotal > 0 && mod.casesPassed === mod.casesTotal
          ? 'success'
          : readiness.tone;

  const statusBadge =
    mod.casesTotal === 0
      ? '待建用例'
      : mod.casesFailed > 0
        ? `${mod.casesFailed} 失败`
        : mod.casesUntested > 0
          ? `${mod.casesPassed}/${mod.casesTotal} 通过`
          : `${mod.casesPassed}/${mod.casesTotal} 全通`;

  const subParts = [mod.featureKey];
  if (mod.casesTotal > 0) {
    subParts.push(`${mod.casesTotal} 用例`);
    if (mod.passRate !== null) subParts.push(`通过率 ${mod.passRate}%`);
  }
  if (visualCaseCount > 0) {
    subParts.push(`${visualCaseCount} 条含动作画面`);
  }

  return {
    id: `${prefix}:mod:${mod.featureKey}`,
    kind: 'module',
    title: mod.featureName,
    subtitle: subParts.join(' · '),
    tone,
    countBadge: statusBadge,
    meta: {
      code: mod.featureKey,
      badgeText: statusBadge,
      progress:
        mod.passRate !== null
          ? mod.passRate
          : mod.tasksTotal > 0
            ? Math.round((mod.tasksDone / mod.tasksTotal) * 100)
            : undefined,
      description: mod.description || '下属功能节点，展开即可逐条查看该功能的测试用例与执行情况。',
      isRisk: mod.readiness === 'at_risk' || mod.casesFailed > 0 || mod.tasksBlocked > 0,
      defaultCollapsed: failedCases.length > 0 ? false : defaultCollapsed,
      hasVisualEvidence: visualCaseCount > 0,
      fields: [
        { label: '功能标识', value: mod.featureKey },
        { label: '测试情况', value: `${mod.casesPassed} 通过 / ${mod.casesFailed} 失败 / ${mod.casesUntested} 未测` },
        { label: '用例通过率', value: mod.passRate !== null ? `${mod.passRate}%` : '未执行' },
        { label: '含画面动作', value: `${visualCaseCount} / ${moduleCases.length} 条用例` },
        ...(moduleTasks.length > 0
          ? [{ label: '关联开发任务', value: `${mod.tasksDone}/${mod.tasksTotal} 已完成` }]
          : []),
        { label: '方法论覆盖 / 锚定', value: `${mod.coverageRate}% / ${mod.groundedRate}%` },
      ],
      targetPath: `/cases?feature=${encodeURIComponent(mod.featureKey)}`,
      targetLabel: '前往用例库查看本功能',
    },
    children: caseNodes,
  };
}

/**
 * Build a Major Module (Domain) node containing Sub-Features -> Test Cases.
 */
function buildDomainNode(
  bucket: DomainBucket,
  tasksByFeature: Map<string, DevTaskDTO[]>,
  casesByFeature: Map<string, TestCaseDTO[]>,
  prefix: string,
  opts: {
    defaultCollapsed?: boolean;
    collapseSubFeatures?: boolean;
    expandFirstVisualFeature?: boolean;
    preferredSide?: 'left' | 'right';
  } = {},
): MindMapTreeNode {
  const totalCases = bucket.modules.reduce((s, m) => s + m.casesTotal, 0);
  const passedCases = bucket.modules.reduce((s, m) => s + m.casesPassed, 0);
  const failedCases = bucket.modules.reduce((s, m) => s + m.casesFailed, 0);
  const untestedCases = bucket.modules.reduce((s, m) => s + m.casesUntested, 0);
  const executed = totalCases - untestedCases;
  const passRate = executed > 0 ? Math.round((passedCases / executed) * 100) : null;

  let visualCases = 0;
  for (const m of bucket.modules) {
    for (const c of casesByFeature.get(m.featureKey) ?? []) {
      if ((c.artifactCount ?? 0) > 0) visualCases += 1;
    }
  }

  const tone: MindMapStatusTone =
    failedCases > 0
      ? 'danger'
      : untestedCases > 0 && passedCases === 0
        ? 'neutral'
        : untestedCases > 0
          ? 'warning'
          : totalCases > 0 && passedCases === totalCases
            ? 'success'
            : 'progress';

  const countBadge =
    failedCases > 0
      ? `${failedCases} 失败`
      : passRate !== null
        ? `${passRate}%`
        : `${bucket.modules.length} 功能`;

  const firstVisualIdx = opts.expandFirstVisualFeature
    ? bucket.modules.findIndex((m) =>
        (casesByFeature.get(m.featureKey) ?? []).some((c) => (c.artifactCount ?? 0) > 0),
      )
    : -1;
  const fallbackExpandIdx =
    opts.expandFirstVisualFeature && firstVisualIdx === -1
      ? bucket.modules.findIndex((m) => (casesByFeature.get(m.featureKey) ?? []).length > 0)
      : firstVisualIdx;

  const subChildren = bucket.modules.map((m, idx) =>
    buildFeatureWithCasesNode(
      m,
      tasksByFeature.get(m.featureKey) ?? [],
      casesByFeature.get(m.featureKey) ?? [],
      `${prefix}:dom:${bucket.domainKey}`,
      idx === fallbackExpandIdx ? false : (opts.collapseSubFeatures ?? true),
    ),
  );

  return {
    id: `${prefix}:dom:${bucket.domainKey}`,
    kind: 'domain',
    title: bucket.domainName,
    subtitle:
      failedCases > 0
        ? `${bucket.modules.length} 个下属功能 · ${failedCases} 失败 · ${passedCases}/${totalCases} 通过`
        : `${bucket.modules.length} 个下属功能 · ${passedCases}/${totalCases} 用例通过${visualCases > 0 ? ` · ${visualCases} 含画面` : ''}`,
    tone,
    countBadge,
    meta: {
      code: `${bucket.modules.length} 功能`,
      badgeText: failedCases > 0 ? `有失败 (${failedCases})` : passRate !== null ? `通过率 ${passRate}%` : '待测试',
      progress: passRate ?? undefined,
      description: bucket.description,
      isRisk: failedCases > 0,
      defaultCollapsed: failedCases > 0 ? false : (opts.defaultCollapsed ?? false),
      preferredSide: opts.preferredSide,
      hasVisualEvidence: visualCases > 0,
      fields: [
        { label: '大模块名称', value: bucket.domainName },
        { label: '下属功能数', value: `${bucket.modules.length} 个` },
        { label: '测试用例总数', value: `${totalCases} 条` },
        { label: '测试情况汇总', value: `${passedCases} 通过 / ${failedCases} 失败 / ${untestedCases} 未测` },
        { label: '含实测动作画面', value: `${visualCases} 条用例` },
      ],
      targetPath: '/cases',
      targetLabel: '前往测试用例库',
    },
    children: subChildren,
  };
}

export function buildPanoramaMindMap(input: MindMapDataInput): MindMapTreeNode {
  const { project, versionName, overview, dashboard, tasks, decisions, cases } = input;
  const projectName = overview?.project.name || project?.name || '当前项目';
  const currentStage = overview?.stages.find((s) => s.id === overview.currentStageId);
  const overallProgress = overview?.overallProgress ?? 0;

  // 1. Left branch: 生命周期 6 阶段
  const stages = overview?.stages ?? [];
  const completedStages = stages.filter((s) => s.status === 'completed').length;
  const waitingStages = stages.filter((s) => s.status === 'waiting_human').length;
  const stagesTone: MindMapStatusTone =
    waitingStages > 0
      ? 'warning'
      : completedStages === stages.length && stages.length > 0
        ? 'success'
        : 'progress';

  const stagesBranch: MindMapTreeNode = {
    id: 'branch:stages',
    kind: 'group',
    title: '生命周期阶段',
    subtitle: `当前：${currentStage?.shortTitle ?? '初始化'} · ${completedStages}/${stages.length} 已完成`,
    tone: stagesTone,
    countBadge: `${overallProgress}%`,
    meta: {
      preferredSide: 'left',
      progress: overallProgress,
      description: 'VibeCoding 六阶段研发演进与检查项完成进度。',
      isRisk: waitingStages > 0,
      fields: [
        { label: '当前阶段', value: currentStage ? `${currentStage.order}. ${currentStage.shortTitle}` : '-' },
        { label: '已完成阶段', value: `${completedStages} / ${stages.length}` },
        { label: '总体进度', value: `${overallProgress}%` },
      ],
      targetPath: '/',
      targetLabel: '进入项目指挥台',
    },
    children: stages.map((st) => {
      const stMeta = STAGE_STATUS_META[st.status];
      const isCurrent = st.id === overview?.currentStageId;
      return {
        id: `stage:${st.id}`,
        kind: 'stage',
        title: `0${st.order} ${st.shortTitle}`,
        subtitle:
          st.checklistTotal > 0
            ? `检查项 ${st.checklistDone}/${st.checklistTotal}${isCurrent ? ' · 当前阶段' : ''}`
            : st.liveHint || stMeta.label,
        tone: stMeta.tone,
        countBadge: stMeta.label,
        meta: {
          code: `0${st.order}`,
          badgeText: isCurrent ? `${stMeta.label} · 当前` : stMeta.label,
          isCurrent,
          isRisk: st.status === 'waiting_human',
          progress:
            st.checklistTotal > 0 ? Math.round((st.checklistDone / st.checklistTotal) * 100) : undefined,
          description: st.summary || st.goal,
          fields: [
            { label: '阶段状态', value: stMeta.label },
            { label: '检查清单', value: `${st.checklistDone} / ${st.checklistTotal}` },
            { label: '实时提示', value: st.liveHint || '无' },
            { label: '人类职责', value: st.humanRole },
            { label: 'AI 职责', value: st.aiRole },
            ...(st.docRef ? [{ label: '关联文档', value: st.docRef }] : []),
          ],
          targetPath: '/',
          targetLabel: '在指挥台管理本阶段',
        },
      };
    }),
  };

  // 2. Left branch: 待办与决策拍板
  const actionItems = overview?.humanActionItems ?? [];
  const pendingDecisions = decisions.filter((d) => d.status === 'pending');
  const resolvedDecisions = decisions.filter((d) => d.status !== 'pending');
  const attentionChildren: MindMapTreeNode[] = [];

  for (const dec of pendingDecisions) {
    attentionChildren.push({
      id: `decision:${dec.decisionKey}`,
      kind: 'decision',
      title: dec.title,
      subtitle: `${dec.decisionKey} · 待人类拍板`,
      tone: 'warning',
      countBadge: '待拍板',
      meta: {
        code: dec.decisionKey,
        badgeText: '待拍板',
        isRisk: true,
        description: dec.context || dec.recommendation || '等待人类确认决策方案。',
        fields: [
          { label: '决策类别', value: dec.category },
          { label: '所属阶段', value: dec.stageId },
          { label: 'AI 建议', value: dec.recommendation || '无' },
          { label: '提出者', value: dec.createdBy },
        ],
        targetPath: '/tasks',
        targetLabel: '前往决策拍板区处理',
      },
    });
  }

  for (const act of actionItems.filter((a) => a.kind !== 'decision').slice(0, 6)) {
    attentionChildren.push({
      id: `action:${act.id}`,
      kind: 'action',
      title: act.title,
      subtitle: act.detail,
      tone: act.severity === 'high' ? 'danger' : act.severity === 'medium' ? 'warning' : 'progress',
      countBadge: act.actionLabel,
      meta: {
        badgeText: act.severity === 'high' ? '高优关注' : act.severity === 'medium' ? '待处理' : '提示',
        isRisk: act.severity === 'high' || act.severity === 'medium',
        description: act.detail,
        fields: [
          { label: '待办类型', value: act.kind },
          { label: '建议动作', value: act.actionLabel },
        ],
        targetPath: act.targetPath,
        targetLabel: act.actionLabel,
      },
    });
  }

  if (resolvedDecisions.length > 0) {
    attentionChildren.push({
      id: 'group:resolved-decisions',
      kind: 'group',
      title: '已拍板历史决策',
      subtitle: `共 ${resolvedDecisions.length} 项架构/需求 ADR`,
      tone: 'success',
      countBadge: `${resolvedDecisions.length}`,
      meta: {
        defaultCollapsed: true,
        targetPath: '/tasks',
        targetLabel: '查看全部决策记录',
      },
      children: resolvedDecisions.map((d) => ({
        id: `decision:${d.decisionKey}`,
        kind: 'decision',
        title: d.title,
        subtitle: `${d.decisionKey} · ${d.status === 'approved' ? '已批准' : d.status}`,
        tone: d.status === 'approved' ? 'success' : 'neutral',
        countBadge: d.status === 'approved' ? '已批准' : d.status,
        meta: {
          code: d.decisionKey,
          description: d.resolution || d.context || '已确认决策。',
          fields: [
            { label: '最终结论', value: d.resolution || '-' },
            { label: '决策人', value: d.decidedBy || '-' },
          ],
          targetPath: '/tasks',
          targetLabel: '查看决策详情',
        },
      })),
    });
  }

  if (attentionChildren.length === 0) {
    attentionChildren.push({
      id: 'attention:clear',
      kind: 'info',
      title: '无待拍板与阻塞项',
      subtitle: '当前无需人工介入处理',
      tone: 'success',
      countBadge: '健康',
      meta: {
        description: '所有决策、阻塞任务与失败分诊均已清零。',
        targetPath: '/tasks',
        targetLabel: '前往任务与决策中心',
      },
    });
  }

  const highActions = actionItems.filter((a) => a.severity === 'high').length;
  const attentionBranch: MindMapTreeNode = {
    id: 'branch:attention',
    kind: 'group',
    title: '人类待办与决策',
    subtitle:
      pendingDecisions.length + actionItems.length > 0
        ? `${pendingDecisions.length} 待拍板 · ${actionItems.length} 待办提醒`
        : '当前全部清零，节奏健康',
    tone: highActions > 0 ? 'danger' : pendingDecisions.length > 0 || actionItems.length > 0 ? 'warning' : 'success',
    countBadge: `${pendingDecisions.length + actionItems.length}`,
    meta: {
      preferredSide: 'left',
      isRisk: highActions > 0 || pendingDecisions.length > 0,
      description: '需要人类拍板的关键 ADR 决策、阻塞任务及待审用例汇总。',
      targetPath: '/tasks',
      targetLabel: '前往需求与任务看板',
    },
    children: attentionChildren,
  };

  // 3. Left branch: 质量门禁与发布就绪
  const gate = dashboard?.gate;
  const gateChecks = gate?.checks ?? [];
  const gatePassed = gate ? gate.passed : overview?.gatePassed ?? false;
  const stats = dashboard?.stats ?? overview?.testStats;

  const gateBranch: MindMapTreeNode = {
    id: 'branch:gate',
    kind: 'group',
    title: '质量门禁与发布',
    subtitle:
      stats && stats.runCount === 0
        ? `待首次测试执行（${stats.plannedTotal} 用例）`
        : gatePassed
          ? `门禁通过 · 总通过率 ${stats?.overallPassRate ?? 0}%`
          : `门禁未通过 · 需修复阻塞项`,
    tone:
      stats && stats.runCount === 0
        ? 'warning'
        : gatePassed
          ? 'success'
          : 'danger',
    countBadge: gatePassed ? 'PASS' : stats && stats.runCount === 0 ? '待执行' : 'BLOCK',
    meta: {
      preferredSide: 'left',
      defaultCollapsed: gatePassed && gateChecks.length > 0,
      isRisk: !gatePassed,
      progress: stats?.overallPassRate,
      description: '发布前自动评估的 5 项质量门禁指标与测试执行统计。',
      fields: stats
        ? [
            { label: '计划用例', value: `${stats.plannedTotal} 条` },
            { label: '已通过 / 失败', value: `${stats.passed} 通过 / ${stats.failed} 失败` },
            { label: 'P0 通过率', value: `${stats.p0PassRate}% (${stats.p0Passed}/${stats.p0Total})` },
            { label: '执行轮次', value: `${stats.runCount} 轮` },
          ]
        : [],
      targetPath: '/release',
      targetLabel: '前往发布与验收中心',
    },
    children:
      gateChecks.length > 0
        ? gateChecks.map((ck, idx) => ({
            id: `gate:check:${idx}`,
            kind: 'gate_check' as const,
            title: ck.name,
            subtitle: `实际 ${ck.actual} · 阈值 ${ck.threshold}`,
            tone: ck.passed ? ('success' as const) : ('danger' as const),
            countBadge: ck.passed ? '通过' : '未达标',
            meta: {
              isRisk: !ck.passed,
              description: ck.detail,
              fields: [
                { label: '实际值', value: ck.actual },
                { label: '门禁要求', value: ck.threshold },
              ],
              targetPath: ck.passed ? '/quality' : '/triage',
              targetLabel: ck.passed ? '查看测试质量大盘' : '前往 AI 诊断与修复',
            },
          }))
        : [
            {
              id: 'gate:summary',
              kind: 'info',
              title: gatePassed ? '质量门禁已通过' : '等待测试执行验证',
              subtitle: `执行轮次 ${stats?.runCount ?? 0} · 用例 ${stats?.plannedTotal ?? 0}`,
              tone: gatePassed ? 'success' : 'warning',
              meta: {
                targetPath: '/quality',
                targetLabel: '前往测试质量大盘',
              },
            },
          ],
  };

  // 4. Right branch: 开发任务状态
  const taskStats = overview?.taskStats ?? {
    total: tasks.length,
    todo: tasks.filter((t) => t.status === 'todo').length,
    inProgress: tasks.filter((t) => t.status === 'in_progress').length,
    inReview: tasks.filter((t) => t.status === 'in_review').length,
    done: tasks.filter((t) => t.status === 'done').length,
    blocked: tasks.filter((t) => t.status === 'blocked').length,
    completionRate:
      tasks.length > 0
        ? Math.round((tasks.filter((t) => t.status === 'done').length / tasks.length) * 100)
        : 0,
  };

  let taskChildren: MindMapTreeNode[] = [];
  if (tasks.length === 0) {
    taskChildren = [
      {
        id: 'tasks:empty',
        kind: 'info',
        title: '暂无拆解任务',
        subtitle: '可在任务看板或 CLI 添加本版开发任务',
        tone: 'neutral',
        meta: {
          targetPath: '/tasks',
          targetLabel: '前往创建开发任务',
        },
      },
    ];
  } else if (tasks.length <= 8) {
    // Show tasks directly, prioritized by blocked -> in_review -> in_progress -> todo -> done
    const order: Record<TaskStatus, number> = {
      blocked: 0,
      in_review: 1,
      in_progress: 2,
      todo: 3,
      done: 4,
    };
    const sorted = [...tasks].sort((a, b) => order[a.status] - order[b.status]);
    taskChildren = sorted.map((t) => buildTaskNode(t, 'panorama'));
  } else {
    // Group by status when many tasks
    const statusGroups: TaskStatus[] = ['blocked', 'in_review', 'in_progress', 'todo', 'done'];
    taskChildren = statusGroups
      .map((st) => {
        const list = tasks.filter((t) => t.status === st);
        if (list.length === 0) return null;
        const meta = TASK_STATUS_META[st];
        return {
          id: `tasks:group:${st}`,
          kind: 'group' as const,
          title: `${meta.label}任务`,
          subtitle: `共 ${list.length} 项`,
          tone: meta.tone,
          countBadge: `${list.length}`,
          meta: {
            defaultCollapsed: st === 'done' || st === 'todo',
            isRisk: st === 'blocked' || st === 'in_review',
            targetPath: '/tasks',
            targetLabel: '前往任务看板',
          },
          children: list.map((t) => buildTaskNode(t, 'panorama')),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }

  const tasksTone: MindMapStatusTone =
    taskStats.blocked > 0
      ? 'danger'
      : taskStats.inReview > 0
        ? 'warning'
        : taskStats.total > 0 && taskStats.done === taskStats.total
          ? 'success'
          : taskStats.total > 0
            ? 'progress'
            : 'neutral';

  const tasksBranch: MindMapTreeNode = {
    id: 'branch:tasks',
    kind: 'group',
    title: '开发任务进度',
    subtitle: `已完成 ${taskStats.done}/${taskStats.total}${taskStats.blocked > 0 ? ` · ${taskStats.blocked} 阻塞` : ''}`,
    tone: tasksTone,
    countBadge: `${taskStats.completionRate}%`,
    meta: {
      preferredSide: 'right',
      progress: taskStats.completionRate,
      isRisk: taskStats.blocked > 0 || taskStats.inReview > 0,
      description: '当前迭代版本的拆解任务、执行状态与代码提交进度。',
      fields: [
        { label: '任务总数', value: `${taskStats.total} 项` },
        { label: '已完成', value: `${taskStats.done} 项` },
        { label: '进行中 / 待确认', value: `${taskStats.inProgress} / ${taskStats.inReview}` },
        { label: '阻塞中', value: `${taskStats.blocked} 项` },
      ],
      targetPath: '/tasks',
      targetLabel: '打开需求与任务看板',
    },
    children: taskChildren,
  };

  // 5. Right branch: 大模块 → 下属功能 → 测试用例及测试情况
  const modules = overview?.moduleDelivery ?? [];
  const domains = groupModulesIntoDomains(modules, input.features ?? []);
  const tasksByFeature = new Map<string, DevTaskDTO[]>();
  for (const t of tasks) {
    if (!t.featureKey) continue;
    const arr = tasksByFeature.get(t.featureKey) ?? [];
    arr.push(t);
    tasksByFeature.set(t.featureKey, arr);
  }
  const casesByFeature = new Map<string, TestCaseDTO[]>();
  for (const c of cases) {
    const arr = casesByFeature.get(c.featureKey) ?? [];
    arr.push(c);
    casesByFeature.set(c.featureKey, arr);
  }

  const atRiskModules = modules.filter(
    (m) => m.readiness === 'at_risk' || m.casesFailed > 0 || m.tasksBlocked > 0,
  );

  const moduleChildren: MindMapTreeNode[] =
    domains.length === 0
      ? [
          {
            id: 'modules:empty',
            kind: 'info',
            title: '暂无功能模块',
            subtitle: '同步用例或需求模块后自动呈现大模块与下属功能',
            tone: 'neutral',
            meta: {
              targetPath: '/cases',
              targetLabel: '前往测试用例库',
            },
          },
        ]
      : domains.map((dom) =>
          buildDomainNode(dom, tasksByFeature, casesByFeature, 'panorama', {
            defaultCollapsed: dom.domainKey === 'auto-discovered',
            collapseSubFeatures: true,
          }),
        );

  const modulesTone: MindMapStatusTone =
    atRiskModules.length > 0
      ? 'danger'
      : modules.every((m) => m.readiness === 'ready') && modules.length > 0
        ? 'success'
        : 'progress';

  const modulesBranch: MindMapTreeNode = {
    id: 'branch:modules',
    kind: 'group',
    title: '功能模块与测试',
    subtitle: `${domains.length} 大模块 · ${modules.length} 功能 · ${stats?.plannedTotal ?? cases.length} 用例 (${stats?.overallPassRate ?? 0}%)`,
    tone: modulesTone,
    countBadge: `${domains.length} 大模块`,
    meta: {
      preferredSide: 'right',
      progress: stats?.overallPassRate,
      isRisk: atRiskModules.length > 0,
      description: '按「大模块 → 下属功能 → 测试用例及测试情况」逐层展开，点击任意用例可查看 GIF 执行动作回放。',
      fields: [
        { label: '大模块数', value: `${domains.length} 个` },
        { label: '下属功能数', value: `${modules.length} 个` },
        { label: '风险功能', value: `${atRiskModules.length} 个` },
        { label: '计划用例数', value: `${stats?.plannedTotal ?? cases.length} 条` },
      ],
      targetPath: '/cases',
      targetLabel: '打开测试用例库',
    },
    children: moduleChildren,
  };

  const versionMeta = overview ? VERSION_STATUS_LABEL[overview.versionStatus] : undefined;

  return {
    id: `root:${project?.key || 'project'}:${versionName}`,
    kind: 'root',
    title: projectName,
    subtitle: `${versionName || '未选版本'} · ${versionMeta?.label ?? '状态总览'} · 进度 ${overallProgress}%`,
    tone: 'brand',
    countBadge: versionName || 'VibeLens',
    meta: {
      code: project?.key,
      badgeText: `${versionName} · ${versionMeta?.label ?? ''}`,
      progress: overallProgress,
      description:
        overview?.releaseNotes ||
        project?.description ||
        `当前处于「${currentStage?.shortTitle ?? '-'}」阶段，全生命周期进度 ${overallProgress}%。`,
      fields: [
        { label: '项目标识', value: project?.key || '-' },
        { label: '当前版本', value: `${versionName} (${versionMeta?.label ?? '-'})` },
        { label: 'Git 分支', value: overview?.gitBranch || project?.defaultBranch || 'main' },
        { label: '当前阶段', value: currentStage ? `0${currentStage.order} ${currentStage.shortTitle}` : '-' },
        { label: '任务完成', value: `${taskStats.done}/${taskStats.total} (${taskStats.completionRate}%)` },
        {
          label: '测试通过率',
          value: stats ? `${stats.overallPassRate}% (${stats.passed}/${stats.plannedTotal})` : '-',
        },
        { label: '质量门禁', value: gatePassed ? '已通过' : '待达标' },
      ],
      targetPath: '/',
      targetLabel: '返回项目指挥台',
    },
    children: [stagesBranch, attentionBranch, gateBranch, tasksBranch, modulesBranch],
  };
}

export function buildModulesMindMap(input: MindMapDataInput): MindMapTreeNode {
  const { project, versionName, overview, tasks, cases, features } = input;
  const projectName = overview?.project.name || project?.name || '当前项目';
  const modules = overview?.moduleDelivery ?? [];
  const domains = groupModulesIntoDomains(modules, features ?? []);

  const tasksByFeature = new Map<string, DevTaskDTO[]>();
  for (const t of tasks) {
    if (!t.featureKey) continue;
    const arr = tasksByFeature.get(t.featureKey) ?? [];
    arr.push(t);
    tasksByFeature.set(t.featureKey, arr);
  }
  const casesByFeature = new Map<string, TestCaseDTO[]>();
  for (const c of cases) {
    const arr = casesByFeature.get(c.featureKey) ?? [];
    arr.push(c);
    casesByFeature.set(c.featureKey, arr);
  }

  const children: MindMapTreeNode[] =
    domains.length > 0
      ? domains.map((dom, idx) =>
          buildDomainNode(dom, tasksByFeature, casesByFeature, 'modules-view', {
            defaultCollapsed: dom.domainKey === 'auto-discovered',
            collapseSubFeatures: true,
            expandFirstVisualFeature: idx === 0,
            preferredSide: idx % 2 === 0 ? 'right' : 'left',
          }),
        )
      : [
          {
            id: 'modules-view:empty',
            kind: 'info',
            title: '当前版本尚无功能模块',
            subtitle: '同步需求与用例后自动按大模块 → 下属功能 → 用例展开',
            tone: 'neutral',
          },
        ];

  const visualCasesTotal = cases.filter((c) => (c.artifactCount ?? 0) > 0).length;
  const passedTotal = cases.filter((c) => c.effectiveStatus === 'passed').length;
  const failedTotal = cases.filter(
    (c) => c.effectiveStatus === 'failed' || c.effectiveStatus === 'blocked',
  ).length;

  return {
    id: `root:modules:${project?.key || 'project'}:${versionName}`,
    kind: 'root',
    title: `${projectName} · 功能与用例树`,
    subtitle: `${versionName} · ${domains.length} 大模块 · ${modules.length} 功能 · ${passedTotal}/${cases.length} 通过`,
    tone: 'brand',
    countBadge: `${domains.length} 大模块`,
    meta: {
      code: project?.key,
      badgeText: `${domains.length} 大模块 · ${modules.length} 功能`,
      progress: cases.length > 0 ? Math.round((passedTotal / cases.length) * 100) : 0,
      description:
        '按「大模块 → 下属功能 → 测试用例与测试情况」四层展开，点击任意测试用例可在右侧直接以 GIF 动图回放测试执行动作。',
      fields: [
        { label: '大模块数', value: `${domains.length} 个` },
        { label: '下属功能数', value: `${modules.length} 个` },
        { label: '测试用例情况', value: `${passedTotal} 通过 / ${failedTotal} 失败 / 共 ${cases.length} 条` },
        { label: '含动作画面用例', value: `${visualCasesTotal} 条` },
      ],
      targetPath: '/cases',
      targetLabel: '前往测试用例库',
    },
    children,
  };
}

export function buildVersionsMindMap(input: MindMapDataInput): MindMapTreeNode {
  const { project, versionName, versions } = input;
  const projectName = project?.name || '当前项目';
  const desc = [...versions].reverse();

  const buildVersionNode = (v: ReleaseVersionDTO, side: 'left' | 'right'): MindMapTreeNode => {
    const st = VERSION_STATUS_LABEL[v.status];
    const stats = v.stats;
    const isCurrent = v.versionName === versionName;
    const children: MindMapTreeNode[] = [];

    if (stats) {
      children.push({
        id: `ver:${v.versionName}:cases`,
        kind: 'info',
        title: `测试通过率 ${stats.overallPassRate}%`,
        subtitle: `${stats.passed} 通过 · ${stats.failed} 失败 · ${stats.untested} 未测（共 ${stats.plannedTotal}）`,
        tone:
          stats.failed > 0
            ? 'danger'
            : stats.runCount === 0
              ? 'warning'
              : stats.overallPassRate >= 95
                ? 'success'
                : 'progress',
        countBadge: `P0 ${stats.p0PassRate}%`,
        meta: {
          isRisk: stats.failed > 0,
          switchVersionName: v.versionName,
          targetPath: '/quality',
          targetLabel: `切换到 ${v.versionName} 查看大盘`,
        },
      });
      children.push({
        id: `ver:${v.versionName}:runs`,
        kind: 'info',
        title: `执行 ${stats.runCount} 轮次`,
        subtitle: `分支 ${v.gitBranch || 'main'}${v.parentVersionName ? ` · 继承自 ${v.parentVersionName}` : ''}`,
        tone: stats.runCount > 0 ? 'progress' : 'neutral',
        countBadge: v.gitBranch || 'main',
        meta: {
          switchVersionName: v.versionName,
          targetPath: '/runs',
          targetLabel: `切换到 ${v.versionName} 查看执行记录`,
        },
      });
    }

    return {
      id: `ver:${v.versionName}`,
      kind: 'version',
      title: `${v.versionName}${isCurrent ? ' (当前)' : ''}`,
      subtitle: stats
        ? `${st.label} · ${stats.plannedTotal} 用例 · 通过率 ${stats.overallPassRate}%`
        : `${st.label} · 分支 ${v.gitBranch || 'main'}`,
      tone: st.tone,
      countBadge: st.label,
      meta: {
        code: v.versionName,
        badgeText: isCurrent ? `${st.label} · 当前查看` : st.label,
        isCurrent,
        progress: stats?.overallPassRate,
        preferredSide: side,
        defaultCollapsed: !isCurrent && desc.length > 4,
        isRisk: Boolean(stats && stats.failed > 0),
        switchVersionName: v.versionName,
        description: v.releaseNotes || '暂无版本发布说明。',
        fields: [
          { label: '版本号', value: v.versionName },
          { label: '版本状态', value: st.label },
          { label: 'Git 分支', value: v.gitBranch || 'main' },
          ...(v.parentVersionName ? [{ label: '父基线版本', value: v.parentVersionName }] : []),
          ...(stats
            ? [
                { label: '计划用例', value: `${stats.plannedTotal} 条` },
                { label: '总通过率 / P0', value: `${stats.overallPassRate}% / ${stats.p0PassRate}%` },
                { label: '执行轮次', value: `${stats.runCount} 轮` },
              ]
            : []),
        ],
        targetPath: '/',
        targetLabel: `切换到 ${v.versionName} 指挥台`,
      },
      children,
    };
  };

  const activeVers = desc.filter((v) => v.status === 'testing' || v.status === 'planning');
  const releasedVers = desc.filter((v) => v.status === 'released');
  const archivedVers = desc.filter((v) => v.status === 'archived');

  const rootChildren: MindMapTreeNode[] = [];
  if (desc.length <= 6) {
    desc.forEach((v, idx) => {
      rootChildren.push(buildVersionNode(v, idx % 2 === 0 ? 'right' : 'left'));
    });
  } else {
    if (activeVers.length > 0) {
      rootChildren.push({
        id: 'ver-group:active',
        kind: 'group',
        title: '活跃迭代版本',
        subtitle: `${activeVers.length} 个进行中/规划中版本`,
        tone: 'progress',
        countBadge: `${activeVers.length}`,
        meta: { preferredSide: 'right', defaultCollapsed: false },
        children: activeVers.map((v) => buildVersionNode(v, 'right')),
      });
    }
    if (releasedVers.length > 0) {
      rootChildren.push({
        id: 'ver-group:released',
        kind: 'group',
        title: '已发布基线版本',
        subtitle: `${releasedVers.length} 个正式发布版本`,
        tone: 'success',
        countBadge: `${releasedVers.length}`,
        meta: { preferredSide: 'left', defaultCollapsed: false },
        children: releasedVers.map((v) => buildVersionNode(v, 'left')),
      });
    }
    if (archivedVers.length > 0) {
      rootChildren.push({
        id: 'ver-group:archived',
        kind: 'group',
        title: '已归档历史版本',
        subtitle: `${archivedVers.length} 个历史版本`,
        tone: 'neutral',
        countBadge: `${archivedVers.length}`,
        meta: { preferredSide: 'left', defaultCollapsed: true },
        children: archivedVers.map((v) => buildVersionNode(v, 'left')),
      });
    }
  }

  return {
    id: `root:versions:${project?.key || 'project'}`,
    kind: 'root',
    title: `${projectName} · 版本脉络`,
    subtitle: `共 ${versions.length} 个 SemVer 版本（${releasedVers.length} 已发布 · ${activeVers.length} 活跃）`,
    tone: 'brand',
    countBadge: `${versions.length} 版本`,
    meta: {
      code: project?.key,
      description: '跨版本纵览项目迭代状态与质量基线，点击任意版本节点可快速切换全局上下文。',
      fields: [
        { label: '项目标识', value: project?.key || '-' },
        { label: '版本总数', value: `${versions.length}` },
        { label: '活跃版本', value: `${activeVers.length}` },
        { label: '已发布版本', value: `${releasedVers.length}` },
      ],
      targetPath: '/matrix',
      targetLabel: '打开多版本演进矩阵',
    },
    children: rootChildren,
  };
}

export function buildMindMapTree(
  perspective: MindMapPerspective,
  input: MindMapDataInput,
): MindMapTreeNode {
  if (perspective === 'modules') return buildModulesMindMap(input);
  if (perspective === 'versions') return buildVersionsMindMap(input);
  return buildPanoramaMindMap(input);
}
