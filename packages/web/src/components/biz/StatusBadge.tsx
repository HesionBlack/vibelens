import { Badge } from '@/components/ui/badge';
import {
  DESIGN_METHOD_CATALOG,
  type DecisionCategory,
  type DecisionStatus,
  type DesignMethod,
  type LifecycleStageStatus,
  type Priority,
  type ResultStatus,
  type ReviewStatus,
  type ScopeRole,
  type TaskStatus,
  type TriageStatus,
} from '@testlens/shared';

export function ResultStatusBadge({
  status,
}: {
  status?: ResultStatus | 'untested' | 'not_in_plan' | 'missing';
}) {
  switch (status) {
    case 'passed':
      return <Badge variant="passed">通过</Badge>;
    case 'failed':
      return <Badge variant="failed">失败</Badge>;
    case 'flaky':
      return <Badge variant="flaky">Flaky</Badge>;
    case 'skipped':
      return <Badge variant="muted">跳过</Badge>;
    case 'blocked':
      return <Badge variant="failed">阻塞</Badge>;
    case 'untested':
      return <Badge variant="muted">未测</Badge>;
    case 'not_in_plan':
    case 'missing':
      return <Badge variant="muted">—</Badge>;
    default:
      return <Badge variant="muted">未知</Badge>;
  }
}

export function ScopeRoleBadge({ role }: { role?: ScopeRole | null }) {
  if (!role) return null;
  const map: Record<ScopeRole, { label: string; variant: 'info' | 'stale' | 'muted' | 'outline' }> = {
    added: { label: '新增', variant: 'info' },
    modified: { label: '变更', variant: 'stale' },
    regression: { label: '回归', variant: 'outline' },
    deprecated: { label: '废弃', variant: 'muted' },
  };
  const cfg = map[role];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const variant =
    priority === 'P0'
      ? 'failed'
      : priority === 'P1'
        ? 'flaky'
        : priority === 'P2'
          ? 'info'
          : 'muted';
  return <Badge variant={variant}>{priority}</Badge>;
}

export function TriageBadge({ status }: { status: TriageStatus }) {
  const map: Record<TriageStatus, { label: string; variant: 'failed' | 'stale' | 'flaky' | 'muted' | 'outline' }> = {
    untriaged: { label: '待裁决', variant: 'outline' },
    confirmed_bug: { label: '确认 Bug', variant: 'failed' },
    outdated_case: { label: '用例过期', variant: 'stale' },
    flaky_env: { label: '环境波动', variant: 'flaky' },
    waived: { label: '已豁免', variant: 'muted' },
  };
  const cfg = map[status] ?? map.untriaged;
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function ReviewStatusBadge({ status }: { status: ReviewStatus }) {
  const map: Record<
    ReviewStatus,
    { label: string; variant: 'passed' | 'info' | 'flaky' | 'failed' | 'stale' | 'muted' }
  > = {
    approved: { label: '人工已审', variant: 'passed' },
    ai_approved: { label: 'AI 已审', variant: 'info' },
    needs_human: { label: '需人工复核', variant: 'stale' },
    pending: { label: '待审核', variant: 'flaky' },
    rejected: { label: '已打回', variant: 'failed' },
    deprecated: { label: '已废弃', variant: 'muted' },
  };
  const cfg = map[status] ?? map.pending;
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

const DESIGN_METHOD_MAP = new Map(DESIGN_METHOD_CATALOG.map((m) => [m.id, m]));

export function DesignMethodBadge({ method }: { method?: DesignMethod }) {
  if (!method || method === 'unspecified') {
    return (
      <Badge variant="muted" title="尚未标注测试设计方法论">
        未标注
      </Badge>
    );
  }
  const meta = DESIGN_METHOD_MAP.get(method);
  if (!meta) {
    return <Badge variant="outline">{method}</Badge>;
  }
  const variant: 'info' | 'stale' | 'flaky' | 'outline' =
    meta.category === 'risk_experience'
      ? 'flaky'
      : meta.category === 'evolution'
        ? 'outline'
        : 'info';
  return (
    <Badge variant={variant} title={`${meta.label} (${meta.englishName}) — ${meta.whenToUse}`}>
      {meta.shortCode} · {meta.label}
    </Badge>
  );
}

export function StageStatusBadge({ status }: { status: LifecycleStageStatus }) {
  const map: Record<
    LifecycleStageStatus,
    { label: string; variant: 'passed' | 'info' | 'flaky' | 'muted' }
  > = {
    completed: { label: '已完成', variant: 'passed' },
    in_progress: { label: '推进中', variant: 'info' },
    waiting_human: { label: '待人类确认', variant: 'flaky' },
    not_started: { label: '未开始', variant: 'muted' },
  };
  const cfg = map[status] ?? map.not_started;
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const map: Record<
    TaskStatus,
    { label: string; variant: 'muted' | 'info' | 'flaky' | 'passed' | 'failed' }
  > = {
    todo: { label: '待办', variant: 'muted' },
    in_progress: { label: 'AI 开发中', variant: 'info' },
    in_review: { label: '待人工验收', variant: 'flaky' },
    done: { label: '已完成', variant: 'passed' },
    blocked: { label: '已阻塞', variant: 'failed' },
  };
  const cfg = map[status] ?? map.todo;
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function DecisionStatusBadge({ status }: { status: DecisionStatus }) {
  const map: Record<
    DecisionStatus,
    { label: string; variant: 'flaky' | 'passed' | 'failed' | 'muted' }
  > = {
    pending: { label: '待人类拍板', variant: 'flaky' },
    approved: { label: '已批准', variant: 'passed' },
    rejected: { label: '已驳回', variant: 'failed' },
    superseded: { label: '已替代', variant: 'muted' },
  };
  const cfg = map[status] ?? map.pending;
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function DecisionCategoryBadge({ category }: { category: DecisionCategory }) {
  const map: Record<
    DecisionCategory,
    { label: string; variant: 'info' | 'stale' | 'flaky' | 'failed' | 'outline' }
  > = {
    requirement: { label: '需求边界', variant: 'info' },
    architecture: { label: '架构技术', variant: 'stale' },
    ux: { label: '交互体验', variant: 'outline' },
    risk: { label: '风险取舍', variant: 'flaky' },
    conflict: { label: 'PRD-代码冲突', variant: 'failed' },
  };
  const cfg = map[category] ?? map.requirement;
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}
