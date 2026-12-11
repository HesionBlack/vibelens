import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  FileText,
  History,
  MessageSquarePlus,
  Rocket,
  Save,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  LIFECYCLE_STAGES_CATALOG,
  type LifecycleStageId,
  type LifecycleStageStatus,
  type StageChecklistItem,
} from '@testlens/shared';
import { useWorkspace } from '@/context/WorkspaceContext';
import { api } from '@/lib/api';
import { cn, copyText, formatDateTime } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { StageStatusBadge } from '@/components/biz/StatusBadge';

export function LifecyclePage() {
  const qc = useQueryClient();
  const { projectKey, versionName, activeVersion } = useWorkspace();

  const [selectedStageId, setSelectedStageId] = useState<LifecycleStageId>('ideation');
  const [hasManuallySelectedStage, setHasManuallySelectedStage] = useState(false);
  const [stageSummary, setStageSummary] = useState('');
  const [stageDocRef, setStageDocRef] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteDetail, setNoteDetail] = useState('');

  const { data: overview, isLoading } = useQuery({
    queryKey: ['lifecycle', projectKey, versionName],
    queryFn: () => api.getLifecycleOverview(projectKey, versionName || undefined),
    enabled: Boolean(projectKey && versionName),
  });

  const { data: integration } = useQuery({
    queryKey: ['agent-integration', projectKey, versionName, activeVersion?.parentVersionName],
    queryFn: () =>
      api.getAgentIntegration({
        projectKey,
        versionName,
        baseVersion: activeVersion?.parentVersionName || 'v1.0.0',
      }),
    enabled: Boolean(projectKey && versionName),
  });

  // Reset manual selection when switching project or version
  useEffect(() => {
    setHasManuallySelectedStage(false);
  }, [projectKey, versionName]);

  useEffect(() => {
    if (overview && !hasManuallySelectedStage) {
      setSelectedStageId(overview.currentStageId);
    }
  }, [overview, hasManuallySelectedStage]);

  const activeStage =
    overview?.stages.find((s) => s.id === selectedStageId) ?? overview?.stages[0];

  useEffect(() => {
    if (activeStage) {
      setStageSummary(activeStage.summary);
      setStageDocRef(activeStage.docRef);
    }
  }, [activeStage?.id, activeStage?.updatedAt]);

  const updateStageMutation = useMutation({
    mutationFn: (payload: {
      stageId: LifecycleStageId;
      status?: LifecycleStageStatus;
      summary?: string;
      docRef?: string;
      checklist?: StageChecklistItem[];
    }) =>
      api.updateLifecycleStage(projectKey, payload.stageId, {
        versionName: overview?.versionName || versionName,
        status: payload.status,
        summary: payload.summary,
        docRef: payload.docRef,
        checklist: payload.checklist,
        updatedBy: 'human',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lifecycle', projectKey] });
    },
  });

  const quickApproveDecisionMutation = useMutation({
    mutationFn: (decisionKey: string) =>
      api.resolveDecision(projectKey, decisionKey, {
        versionName: overview?.versionName || versionName,
        status: 'approved',
        resolution: '已在指挥台快速确认批准',
        decidedBy: 'human',
      }),
    onSuccess: () => {
      qc.invalidateQueries();
    },
  });

  const addNoteMutation = useMutation({
    mutationFn: () =>
      api.createLifecycleEvent(projectKey, {
        versionName: overview?.versionName || versionName,
        eventType: 'note',
        stageId: selectedStageId,
        actor: 'human',
        title: noteTitle.trim(),
        detail: noteDetail.trim(),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lifecycle', projectKey] });
      setNoteTitle('');
      setNoteDetail('');
    },
  });

  const handleToggleChecklist = (itemId: string) => {
    if (!activeStage) return;
    const nextChecklist = activeStage.checklist.map((item) =>
      item.id === itemId ? { ...item, done: !item.done } : item,
    );
    const allRequiredDone = nextChecklist
      .filter((i) => i.required !== false)
      .every((i) => i.done);
    const nextStatus: LifecycleStageStatus =
      activeStage.status === 'not_started'
        ? 'in_progress'
        : allRequiredDone && activeStage.status === 'in_progress'
          ? 'waiting_human'
          : activeStage.status;
    updateStageMutation.mutate({
      stageId: activeStage.id,
      status: nextStatus,
      checklist: nextChecklist,
    });
  };

  const handleCompleteAndAdvance = () => {
    if (!activeStage || !overview) return;
    const allChecked = activeStage.checklist.map((i) => ({ ...i, done: true }));
    updateStageMutation.mutate(
      {
        stageId: activeStage.id,
        status: 'completed',
        summary: stageSummary,
        docRef: stageDocRef,
        checklist: allChecked,
      },
      {
        onSuccess: () => {
          const nextIdx = LIFECYCLE_STAGES_CATALOG.findIndex((s) => s.id === activeStage.id) + 1;
          if (nextIdx < LIFECYCLE_STAGES_CATALOG.length) {
            const nextStage = LIFECYCLE_STAGES_CATALOG[nextIdx];
            setSelectedStageId(nextStage.id);
            setHasManuallySelectedStage(true);
            const target = overview.stages.find((s) => s.id === nextStage.id);
            if (target && target.status === 'not_started') {
              updateStageMutation.mutate({
                stageId: nextStage.id,
                status: 'in_progress',
              });
            }
          }
        },
      },
    );
  };

  const handleCopyStagePrompt = async (promptId: string) => {
    const found = integration?.prompts.find((p) => p.id === promptId);
    if (!found) return;
    await copyText(found.rendered);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 1800);
  };

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-muted-foreground">
        正在加载 VibeCoding 全生命周期指挥台...
      </div>
    );
  }

  if (!overview || !activeStage) {
    return (
      <Card>
        <CardContent className="py-16 text-center space-y-2">
          <div className="text-sm font-medium">当前项目尚未创建迭代版本</div>
          <p className="text-xs text-muted-foreground">
            请先在顶部栏点击「切出新版本」或通过 CLI 运行 <code className="font-mono">testlens init</code>。
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Overall Progress */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight">
              {overview.project.name} · 全生命周期指挥台
            </h1>
            <Badge variant="info" className="font-mono">
              {overview.versionName}
            </Badge>
            <Badge
              variant={overview.versionStatus === 'released' ? 'passed' : 'outline'}
              className="text-[11px]"
            >
              {overview.versionStatus === 'released' ? '已发布' : '研发迭代中'}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            用人话看清 VibeCoding 项目的每一步：从需求定界、架构设计、任务拆解、AI 编码到测试验证与验收发布。
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="w-44 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">版本总进度</span>
              <span className="font-mono font-semibold tabular-nums">
                {overview.overallProgress}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${overview.overallProgress}%` }}
              />
            </div>
          </div>
          <Button size="sm" asChild>
            <Link to="/release">
              <Rocket className="size-3.5" />
              验收与发布
            </Link>
          </Button>
        </div>
      </div>

      {/* Next Best Action Guidance Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/30 bg-sky-500/[0.06] px-4 py-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-400">
            <Sparkles className="size-4" />
          </div>
          <div>
            <div className="text-xs font-semibold text-foreground">
              建议下一步：{overview.nextGuidance.headline}
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {overview.nextGuidance.detail}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleCopyStagePrompt(overview.nextGuidance.recommendedPromptId)}
          >
            {copiedPrompt ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
            {copiedPrompt ? '已复制引导提示词' : '复制本步 AI 提示词'}
          </Button>
          <Button size="sm" asChild>
            <Link to={overview.nextGuidance.primaryCtaPath}>
              {overview.nextGuidance.primaryCtaLabel}
              <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </div>
      </div>

      {/* 6-Stage Visual Lifecycle Pipeline */}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-6">
        {overview.stages.map((stage) => {
          const isSelected = stage.id === activeStage.id;
          const isCurrent = stage.id === overview.currentStageId;
          return (
            <button
              key={stage.id}
              type="button"
              onClick={() => {
                setSelectedStageId(stage.id);
                setHasManuallySelectedStage(true);
              }}
              className={cn(
                'group flex flex-col justify-between rounded-xl border p-3 text-left transition-all cursor-pointer',
                isSelected
                  ? 'border-primary bg-primary/[0.05] shadow-sm ring-1 ring-primary/20'
                  : 'border-border bg-card hover:border-primary/50 hover:bg-accent/30',
              )}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] font-semibold text-muted-foreground">
                    0{stage.order}
                  </span>
                  {stage.status === 'completed' ? (
                    <CheckCircle2 className="size-4 text-emerald-500" />
                  ) : stage.status === 'waiting_human' ? (
                    <Clock className="size-4 text-amber-500" />
                  ) : stage.status === 'in_progress' ? (
                    <span className="relative flex size-2.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-75" />
                      <span className="relative inline-flex size-2.5 rounded-full bg-sky-500" />
                    </span>
                  ) : (
                    <Circle className="size-3.5 text-muted-foreground/40" />
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-foreground">{stage.shortTitle}</span>
                  {isCurrent && stage.status !== 'completed' && (
                    <span className="rounded bg-primary/15 px-1 py-0.2 text-[9px] font-medium text-primary">
                      当前
                    </span>
                  )}
                </div>
                <p className="text-[10px] leading-snug text-muted-foreground line-clamp-2 min-h-[1.75rem]">
                  {stage.liveHint}
                </p>
              </div>

              <div className="mt-2.5 flex items-center justify-between border-t border-border/60 pt-1.5 text-[10px] text-muted-foreground font-mono">
                <span>
                  清单 {stage.checklistDone}/{stage.checklistTotal}
                </span>
                <span>
                  {stage.status === 'completed'
                    ? '已完成'
                    : stage.status === 'waiting_human'
                      ? '待确认'
                      : stage.status === 'in_progress'
                        ? '推进中'
                        : '未开始'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Stage Guided Workbench */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="font-mono">
                  阶段 0{activeStage.order} / 06
                </Badge>
                <CardTitle>{activeStage.title}</CardTitle>
                <StageStatusBadge status={activeStage.status} />
              </div>
              <CardDescription className="mt-1">{activeStage.goal}</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleCopyStagePrompt(activeStage.recommendedPromptId)}
              >
                <Copy className="size-3.5" />
                复制本阶段 AI 提示词
              </Button>
              {activeStage.status !== 'in_progress' && activeStage.status !== 'completed' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateStageMutation.mutate({
                      stageId: activeStage.id,
                      status: 'in_progress',
                    })
                  }
                >
                  开始本阶段
                </Button>
              )}
              {activeStage.status !== 'completed' ? (
                <Button
                  size="sm"
                  onClick={handleCompleteAndAdvance}
                  disabled={updateStageMutation.isPending}
                >
                  <CheckCircle2 className="size-3.5" />
                  确认完成并进入下一步
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateStageMutation.mutate({
                      stageId: activeStage.id,
                      status: 'in_progress',
                    })
                  }
                >
                  重新打开本阶段
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Human vs AI Guidance + Deliverables Summary */}
          <div className="space-y-4 lg:col-span-7">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-muted/25 p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <UserCheck className="size-3.5 text-emerald-500" />
                  人类这一步重点看什么
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  {activeStage.humanRole}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/25 p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Bot className="size-3.5 text-sky-500" />
                  AI 编程工具这一步做什么
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  {activeStage.aiRole}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 rounded-lg border border-border p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">本阶段人类可读产出摘要（Spec / 结论沉淀）</span>
                <span className="text-[10px] text-muted-foreground">
                  最近更新：{activeStage.updatedBy} · {formatDateTime(activeStage.updatedAt)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                <Input
                  className="h-8 font-mono text-xs"
                  placeholder="关联文档路径（可选，如 docs/PRD.md 或 docs/ARCHITECTURE.md）"
                  value={stageDocRef}
                  onChange={(e) => setStageDocRef(e.target.value)}
                />
              </div>
              <Textarea
                rows={3}
                className="text-xs"
                placeholder="用几句话记录本阶段的核心结论，或让 AI 通过 testlens lifecycle stage 命令自动同步写入..."
                value={stageSummary}
                onChange={(e) => setStageSummary(e.target.value)}
              />
              <div className="flex items-center justify-between">
                <div className="flex flex-wrap items-center gap-1">
                  {activeStage.deliverables.map((d) => (
                    <Badge key={d} variant="muted" className="text-[10px]">
                      产出：{d}
                    </Badge>
                  ))}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    updateStageMutation.mutate({
                      stageId: activeStage.id,
                      summary: stageSummary,
                      docRef: stageDocRef,
                    })
                  }
                  disabled={updateStageMutation.isPending}
                >
                  <Save className="size-3.5" />
                  保存摘要
                </Button>
              </div>
            </div>
          </div>

          {/* Right: Interactive Stage Checklist */}
          <div className="space-y-2.5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                阶段检查清单（{activeStage.checklistDone}/{activeStage.checklistTotal}）
              </span>
              <span className="text-[11px] text-muted-foreground">点击勾选实时保存</span>
            </div>
            <div className="space-y-2">
              {activeStage.checklist.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleToggleChecklist(item.id)}
                  className={cn(
                    'flex w-full items-start gap-2.5 rounded-lg border p-2.5 text-left text-xs transition-colors cursor-pointer',
                    item.done
                      ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
                      : 'border-border bg-card hover:bg-accent/40',
                  )}
                >
                  <span
                    className={cn(
                      'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border',
                      item.done
                        ? 'border-emerald-500 bg-emerald-500 text-white'
                        : 'border-muted-foreground/40 bg-background',
                    )}
                  >
                    {item.done && <Check className="size-3" />}
                  </span>
                  <div className="flex-1">
                    <span className={cn(item.done && 'line-through text-muted-foreground')}>
                      {item.label}
                    </span>
                    {item.required === false && (
                      <span className="ml-1.5 text-[10px] text-muted-foreground">（可选）</span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Middle 2-Column Human Focus: Action Center + Feature Delivery Radar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Human Action Center */}
        <Card className="lg:col-span-5">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-1.5">
                  <AlertCircle className="size-4 text-amber-500" />
                  需要我关注与拍板（{overview.humanActionItems.length}）
                </CardTitle>
                <CardDescription>
                  聚合待拍板决策、阻塞/待验收任务、高风险用例与失败聚类
                </CardDescription>
              </div>
              <Button size="sm" variant="ghost" asChild>
                <Link to="/tasks?tab=decisions">全部决策</Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {overview.humanActionItems.length === 0 ? (
              <div className="rounded-lg border border-dashed border-emerald-500/30 bg-emerald-500/[0.04] p-6 text-center space-y-1">
                <CheckCircle2 className="mx-auto size-6 text-emerald-500" />
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  当前无阻塞或待拍板事项
                </div>
                <p className="text-[11px] text-muted-foreground">
                  项目推进顺畅，可按上方 6 阶段引导继续迭代。
                </p>
              </div>
            ) : (
              overview.humanActionItems.map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    'rounded-lg border p-3 space-y-2',
                    item.severity === 'high'
                      ? 'border-rose-500/30 bg-rose-500/[0.04]'
                      : item.severity === 'medium'
                        ? 'border-amber-500/30 bg-amber-500/[0.04]'
                        : 'border-emerald-500/30 bg-emerald-500/[0.04]',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold leading-snug">{item.title}</div>
                    <Badge
                      variant={
                        item.severity === 'high'
                          ? 'failed'
                          : item.severity === 'medium'
                            ? 'flaky'
                            : 'passed'
                      }
                      className="shrink-0 text-[10px]"
                    >
                      {item.severity === 'high' ? '需优先处理' : item.severity === 'medium' ? '待确认' : '就绪'}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground line-clamp-2">{item.detail}</p>
                  <div className="flex items-center justify-end gap-1.5">
                    {item.kind === 'decision' && item.refKey && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => quickApproveDecisionMutation.mutate(item.refKey!)}
                        disabled={quickApproveDecisionMutation.isPending}
                      >
                        <Check className="size-3" />
                        一键批准
                      </Button>
                    )}
                    <Button size="sm" variant="outline" className="h-7 text-[11px]" asChild>
                      <Link to={item.targetPath}>
                        {item.actionLabel}
                        <ArrowRight className="size-3" />
                      </Link>
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Right: Feature Delivery Radar */}
        <Card className="lg:col-span-7">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>功能模块交付进度一览（{overview.moduleDelivery.length}）</CardTitle>
                <CardDescription>
                  打通「开发任务 × 测试用例 × 通过率」，点击任意模块直达其测试用例详情
                </CardDescription>
              </div>
              <div className="flex items-center gap-1.5">
                <Button size="sm" variant="ghost" asChild>
                  <Link to="/tasks">任务看板</Link>
                </Button>
                <Button size="sm" variant="ghost" asChild>
                  <Link to="/cases">模块用例</Link>
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {overview.moduleDelivery.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                暂无功能模块，请在「阶段 1：需求定界」拆解模块或在测试用例库新建模块。
              </div>
            ) : (
              overview.moduleDelivery.map((m) => (
                <Link
                  key={m.featureKey}
                  to={`/cases?feature=${encodeURIComponent(m.featureKey)}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3 transition-colors hover:border-primary/50 hover:bg-muted/30"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-xs font-semibold text-foreground">
                        {m.featureName}
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {m.featureKey}
                      </span>
                    </div>
                    {m.description && (
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {m.description}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                    <span className="rounded bg-muted px-2 py-0.5 text-muted-foreground">
                      任务 {m.tasksDone}/{m.tasksTotal}
                    </span>
                    <span className="rounded bg-muted px-2 py-0.5 text-muted-foreground">
                      测试 {m.casesPassed}/{m.casesTotal}
                    </span>
                    <Badge
                      variant={
                        m.readiness === 'ready'
                          ? 'passed'
                          : m.readiness === 'at_risk'
                            ? 'failed'
                            : m.readiness === 'in_progress'
                              ? 'info'
                              : 'muted'
                      }
                    >
                      {m.readiness === 'ready'
                        ? '已就绪'
                        : m.readiness === 'at_risk'
                          ? '有风险'
                          : m.readiness === 'in_progress'
                            ? '推进中'
                            : '未开始'}
                    </Badge>
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom: Human-Readable Development Storyline */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-1.5">
                <History className="size-4 text-primary" />
                项目演进故事线（Storyline）
              </CardTitle>
              <CardDescription>
                自动串联阶段流转、任务完成、人类拍板、测试上报与 AI 修复，一眼回看项目怎么走到现在
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Quick Milestone / Note Composer */}
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/20 p-2.5">
            <MessageSquarePlus className="size-4 shrink-0 text-muted-foreground ml-1" />
            <Input
              className="flex-1 min-w-[200px] h-8 text-xs bg-background"
              placeholder="记录一条项目里程碑或开发备忘（例如：已确认登录采用手机号验证码方案）..."
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
            />
            <Input
              className="w-full sm:w-64 h-8 text-xs bg-background"
              placeholder="补充说明（可选）"
              value={noteDetail}
              onChange={(e) => setNoteDetail(e.target.value)}
            />
            <Button
              size="sm"
              onClick={() => addNoteMutation.mutate()}
              disabled={!noteTitle.trim() || addNoteMutation.isPending}
            >
              记录动态
            </Button>
          </div>

          {overview.recentEvents.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              暂无动态记录。更新阶段状态、推进任务或让 AI 通过 CLI 上报进度后，这里会自动形成清晰的时间线。
            </div>
          ) : (
            <div className="space-y-2">
              {overview.recentEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-border/70 px-3 py-2 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Badge variant="outline" className="mt-0.5 shrink-0 font-mono text-[10px]">
                      {LIFECYCLE_STAGES_CATALOG.find((s) => s.id === ev.stageId)?.shortTitle ?? ev.stageId}
                    </Badge>
                    <div className="min-w-0">
                      <div className="font-medium text-foreground">{ev.title}</div>
                      {ev.detail && (
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{ev.detail}</p>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-[10px] text-muted-foreground tabular-nums">
                    <div>{ev.actor}</div>
                    <div>{formatDateTime(ev.createdAt)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
