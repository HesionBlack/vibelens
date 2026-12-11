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
  Folders,
  History,
  KanbanSquare,
  ListChecks,
  MessageSquarePlus,
  Network,
  Rocket,
  Save,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  LIFECYCLE_STAGES_CATALOG,
  type LifecycleStageId,
  type LifecycleStageStatus,
  type StageChecklistItem,
  type TaskStatus,
} from '@vibelens/shared';
import { useWorkspace } from '@/context/WorkspaceContext';
import { api } from '@/lib/api';
import { cn, copyText, formatDateTime } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DecisionCategoryBadge,
  DecisionStatusBadge,
  PriorityBadge,
  StageStatusBadge,
  TaskStatusBadge,
} from '@/components/biz/StatusBadge';

export function LifecyclePage() {
  const qc = useQueryClient();
  const { projectKey, versionName, activeVersion } = useWorkspace();

  const [selectedStageId, setSelectedStageId] = useState<LifecycleStageId>('ideation');
  const [hasManuallySelectedStage, setHasManuallySelectedStage] = useState(false);
  const [stageInnerTab, setStageInnerTab] = useState<'focus' | 'notes'>('focus');
  const [contextTab, setContextTab] = useState<'actions' | 'modules' | 'storyline'>('actions');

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

  // Lazily load tasks only when viewing planning or coding stage
  const { data: stageTasks = [] } = useQuery({
    queryKey: ['tasks', projectKey, versionName],
    queryFn: () => api.listTasks(projectKey, { versionName: versionName || undefined }),
    enabled: Boolean(
      projectKey &&
        versionName &&
        (selectedStageId === 'planning' || selectedStageId === 'coding'),
    ),
  });

  // Lazily load decisions only when viewing ideation or design stage
  const { data: stageDecisions = [] } = useQuery({
    queryKey: ['decisions', projectKey, versionName],
    queryFn: () => api.listDecisions(projectKey, { versionName: versionName || undefined }),
    enabled: Boolean(
      projectKey &&
        versionName &&
        (selectedStageId === 'ideation' || selectedStageId === 'design'),
    ),
  });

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

  const quickTaskStatusMutation = useMutation({
    mutationFn: (payload: { taskKey: string; status: TaskStatus }) =>
      api.updateTask(projectKey, payload.taskKey, {
        versionName: overview?.versionName || versionName,
        status: payload.status,
        actor: 'human',
      }),
    onSuccess: () => {
      qc.invalidateQueries();
    },
  });

  const quickApproveDecisionMutation = useMutation({
    mutationFn: (decisionKey: string) =>
      api.resolveDecision(projectKey, decisionKey, {
        versionName: overview?.versionName || versionName,
        status: 'approved',
        resolution: '已在指挥台确认批准',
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
            setHasManuallySelectedStage(false);
            setStageInnerTab('focus');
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
        正在加载项目指挥台...
      </div>
    );
  }

  if (!overview || !activeStage) {
    return (
      <Card>
        <CardContent className="py-16 text-center space-y-2">
          <div className="text-sm font-medium">当前项目尚未创建迭代版本</div>
          <p className="text-xs text-muted-foreground">
            请先在顶部栏点击「切出新版本」或通过 CLI 运行 <code className="font-mono">vibelens init</code>。
          </p>
        </CardContent>
      </Card>
    );
  }

  const isViewingCurrentStage = activeStage.id === overview.currentStageId;
  const currentStageObj = overview.stages.find((s) => s.id === overview.currentStageId);

  return (
    <div className="space-y-4 max-w-6xl">
      {/* 1. Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-lg font-semibold tracking-tight">{overview.project.name}</h1>
          <Badge variant="info" className="font-mono">
            {overview.versionName}
          </Badge>
          <span className="text-xs text-muted-foreground">
            当前处于{' '}
            <strong className="text-foreground">
              0{currentStageObj?.order} {currentStageObj?.shortTitle}
            </strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span>总进度</span>
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${overview.overallProgress}%` }}
              />
            </div>
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {overview.overallProgress}%
            </span>
          </div>
          <Button size="sm" variant="outline" asChild>
            <Link to="/mindmap">
              <Network className="size-3.5" />
              状态脑图
            </Link>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleCopyStagePrompt(activeStage.recommendedPromptId)}
          >
            {copiedPrompt ? (
              <Check className="size-3.5 text-emerald-500" />
            ) : (
              <Copy className="size-3.5" />
            )}
            {copiedPrompt ? '已复制提示词' : '复制本阶段 AI 提示词'}
          </Button>
        </div>
      </div>

      {/* 2. Single-Row Compact 6-Stage Switcher Bar */}
      <div className="rounded-xl border border-border bg-card p-1.5">
        <div className="grid grid-cols-3 gap-1 md:grid-cols-6">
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
                  setStageInnerTab('focus');
                }}
                className={cn(
                  'flex items-center justify-between gap-1.5 rounded-lg px-2.5 py-2 text-left text-xs transition-all cursor-pointer',
                  isSelected
                    ? 'bg-primary text-primary-foreground shadow-xs font-semibold'
                    : isCurrent
                      ? 'bg-primary/10 text-foreground hover:bg-primary/15 font-medium'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {stage.status === 'completed' ? (
                    <CheckCircle2
                      className={cn(
                        'size-3.5 shrink-0',
                        isSelected ? 'text-primary-foreground' : 'text-emerald-500',
                      )}
                    />
                  ) : stage.status === 'waiting_human' ? (
                    <Clock
                      className={cn(
                        'size-3.5 shrink-0',
                        isSelected ? 'text-primary-foreground' : 'text-amber-500',
                      )}
                    />
                  ) : stage.status === 'in_progress' ? (
                    <span
                      className={cn(
                        'size-2 shrink-0 rounded-full',
                        isSelected ? 'bg-primary-foreground' : 'bg-sky-500',
                      )}
                    />
                  ) : (
                    <Circle className="size-3 shrink-0 opacity-45" />
                  )}
                  <span className="truncate">
                    <span className="font-mono text-[10px] opacity-75 mr-1">0{stage.order}</span>
                    {stage.shortTitle}
                  </span>
                </div>
                {isCurrent && !isSelected && (
                  <span className="shrink-0 rounded bg-primary/20 px-1 py-0.2 text-[9px] text-primary">
                    当前
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Focused Active Stage Card (ONLY displays the selected stage) */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="font-mono">
                  阶段 0{activeStage.order} / 06
                </Badge>
                <CardTitle>{activeStage.title}</CardTitle>
                <StageStatusBadge status={activeStage.status} />
                {!isViewingCurrentStage && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[11px] text-primary"
                    onClick={() => {
                      setSelectedStageId(overview.currentStageId);
                      setHasManuallySelectedStage(false);
                    }}
                  >
                    回到当前阶段（{currentStageObj?.shortTitle}）
                  </Button>
                )}
              </div>
              <CardDescription>{activeStage.goal}</CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeStage.status !== 'completed' ? (
                <Button
                  size="sm"
                  onClick={handleCompleteAndAdvance}
                  disabled={updateStageMutation.isPending}
                >
                  <CheckCircle2 className="size-3.5" />
                  完成本阶段并进入下一步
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

        <CardContent className="space-y-4">
          <Tabs
            value={stageInnerTab}
            onValueChange={(v) => setStageInnerTab(v as 'focus' | 'notes')}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TabsList>
                <TabsTrigger value="focus">
                  <Sparkles className="size-3.5" />
                  本阶段核心进展与清单 ({activeStage.checklistDone}/{activeStage.checklistTotal})
                </TabsTrigger>
                <TabsTrigger value="notes">
                  <FileText className="size-3.5" />
                  产出摘要与人机分工
                </TabsTrigger>
              </TabsList>
              <span className="text-[11px] text-muted-foreground">{activeStage.liveHint}</span>
            </div>

            {/* INNER TAB 1: Stage-Specific Live Content + Checklist */}
            <TabsContent value="focus" className="mt-4">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Left 7 cols: Stage-specific live summary (tailored to WHICH stage is active!) */}
                <div className="lg:col-span-7 space-y-3">
                  {activeStage.id === 'ideation' && (
                    <div className="space-y-3">
                      <div className="rounded-lg border border-border bg-muted/25 p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>本版本需求范围摘要</span>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {activeStage.docRef || '未绑定 PRD 路径'}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap">
                          {activeStage.summary ||
                            overview.releaseNotes ||
                            '暂未填写本版本需求范围摘要，可点击「产出摘要与人机分工」编辑，或复制提示词让 AI 梳理写入。'}
                        </p>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">
                          已拆解功能模块（{overview.moduleDelivery.length}）
                        </span>
                        <Button size="sm" variant="ghost" className="h-7 text-xs" asChild>
                          <Link to="/cases">
                            管理全部模块
                            <ArrowRight className="size-3" />
                          </Link>
                        </Button>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {overview.moduleDelivery.slice(0, 4).map((m) => (
                          <Link
                            key={m.featureKey}
                            to={`/cases?feature=${encodeURIComponent(m.featureKey)}`}
                            className="rounded-lg border border-border p-2.5 transition-colors hover:border-primary/50 hover:bg-muted/30"
                          >
                            <div className="flex items-center justify-between gap-1 text-xs font-medium">
                              <span className="truncate">{m.featureName}</span>
                              <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                                {m.casesTotal} 用例
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-muted-foreground line-clamp-1">
                              {m.description || m.featureKey}
                            </p>
                          </Link>
                        ))}
                      </div>
                      {overview.moduleDelivery.length > 4 && (
                        <div className="text-[11px] text-muted-foreground">
                          还有 {overview.moduleDelivery.length - 4} 个模块，可在下方「模块交付」或「测试用例库」查看。
                        </div>
                      )}
                    </div>
                  )}

                  {activeStage.id === 'design' && (
                    <div className="space-y-3">
                      <div className="rounded-lg border border-border bg-muted/25 p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>架构与交互设计摘要</span>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {activeStage.docRef || '未绑定设计文档'}
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap">
                          {activeStage.summary ||
                            '尚未沉淀本版本架构/数据结构方案，建议先用本阶段 AI 提示词输出轻量设计并拍板关键取舍。'}
                        </p>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">
                          关键决策与 ADR（{stageDecisions.length}）
                        </span>
                        <Button size="sm" variant="ghost" className="h-7 text-xs" asChild>
                          <Link to="/tasks?tab=decisions">
                            管理与发起决策
                            <ArrowRight className="size-3" />
                          </Link>
                        </Button>
                      </div>
                      {stageDecisions.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-border p-5 text-center text-xs text-muted-foreground">
                          当前暂无架构或需求决策记录。
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {stageDecisions.slice(0, 3).map((d) => (
                            <div
                              key={d.decisionKey}
                              className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono text-[11px] text-muted-foreground">
                                    {d.decisionKey}
                                  </span>
                                  <DecisionCategoryBadge category={d.category} />
                                  <DecisionStatusBadge status={d.status} />
                                </div>
                                <div className="mt-1 font-medium truncate">{d.title}</div>
                              </div>
                              {d.status === 'pending' && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-[11px] shrink-0"
                                  onClick={() => quickApproveDecisionMutation.mutate(d.decisionKey)}
                                >
                                  <Check className="size-3" />
                                  批准
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {(activeStage.id === 'planning' || activeStage.id === 'coding') && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-4 gap-2">
                        <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-center">
                          <div className="font-mono text-lg font-bold tabular-nums">
                            {overview.taskStats.total}
                          </div>
                          <div className="text-[11px] text-muted-foreground">总任务</div>
                        </div>
                        <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-center">
                          <div className="font-mono text-lg font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                            {overview.taskStats.inProgress}
                          </div>
                          <div className="text-[11px] text-muted-foreground">AI 开发中</div>
                        </div>
                        <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-center">
                          <div className="font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {overview.taskStats.done}
                          </div>
                          <div className="text-[11px] text-muted-foreground">已完成</div>
                        </div>
                        <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-center">
                          <div className="font-mono text-lg font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                            {overview.taskStats.blocked}
                          </div>
                          <div className="text-[11px] text-muted-foreground">阻塞</div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">
                          {activeStage.id === 'planning' ? '优先任务清单' : '当前推进 / 阻塞任务'}
                        </span>
                        <Button size="sm" variant="ghost" className="h-7 text-xs" asChild>
                          <Link to="/tasks">
                            打开完整任务看板
                            <ArrowRight className="size-3" />
                          </Link>
                        </Button>
                      </div>

                      {stageTasks.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-border p-5 text-center space-y-2 text-xs text-muted-foreground">
                          <div>当前版本尚未拆解开发任务</div>
                          <Button size="sm" variant="outline" asChild>
                            <Link to="/tasks">
                              <KanbanSquare className="size-3.5" />
                              去任务看板新建或让 AI 拆解
                            </Link>
                          </Button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {stageTasks
                            .filter((t) =>
                              activeStage.id === 'coding' ? t.status !== 'done' : true,
                            )
                            .slice(0, 4)
                            .map((t) => (
                              <div
                                key={t.taskKey}
                                className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono text-[11px] text-muted-foreground">
                                      {t.taskKey}
                                    </span>
                                    <PriorityBadge priority={t.priority} />
                                    <TaskStatusBadge status={t.status} />
                                  </div>
                                  <div className="mt-1 font-medium truncate">{t.title}</div>
                                </div>
                                {t.status !== 'done' && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 text-[11px] shrink-0"
                                    onClick={() =>
                                      quickTaskStatusMutation.mutate({
                                        taskKey: t.taskKey,
                                        status: 'done',
                                      })
                                    }
                                  >
                                    <Check className="size-3" />
                                    标为完成
                                  </Button>
                                )}
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  )}

                  {activeStage.id === 'verification' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-4 gap-2">
                        <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-center">
                          <div className="font-mono text-lg font-bold tabular-nums">
                            {overview.testStats.plannedTotal}
                          </div>
                          <div className="text-[11px] text-muted-foreground">计划用例</div>
                        </div>
                        <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-center">
                          <div className="font-mono text-lg font-bold tabular-nums">
                            {overview.testStats.runCount}
                          </div>
                          <div className="text-[11px] text-muted-foreground">执行轮次</div>
                        </div>
                        <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-center">
                          <div className="font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {overview.testStats.runCount > 0
                              ? `${overview.testStats.overallPassRate}%`
                              : '—'}
                          </div>
                          <div className="text-[11px] text-muted-foreground">有效通过率</div>
                        </div>
                        <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-center">
                          <div
                            className={cn(
                              'font-mono text-lg font-bold',
                              overview.gatePassed
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400',
                            )}
                          >
                            {overview.gatePassed ? 'PASS' : 'BLOCK'}
                          </div>
                          <div className="text-[11px] text-muted-foreground">质量门禁</div>
                        </div>
                      </div>

                      <div className="rounded-lg border border-border bg-muted/20 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-semibold">
                            {overview.testStats.runCount === 0
                              ? `已入库 ${overview.testStats.plannedTotal} 条用例，等待首次自动化执行上报`
                              : overview.gatePassed
                                ? '所有质量门禁已通过，可以进入阶段 06 人类验收发布'
                                : `仍有 ${overview.testStats.failed} 条失败用例，建议前往 AI 诊断中心修复闭环`}
                          </div>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            通过 <code className="font-mono">vibelens sync</code> 或{' '}
                            <code className="font-mono">vibelens watch</code> 自动上报测试报告与截图。
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button size="sm" variant="outline" asChild>
                            <Link to="/cases">
                              <ListChecks className="size-3.5" />
                              模块用例库
                            </Link>
                          </Button>
                          <Button size="sm" variant="outline" asChild>
                            <Link to="/quality">测试质量大盘</Link>
                          </Button>
                          {overview.testStats.failed > 0 && (
                            <Button size="sm" asChild>
                              <Link to="/triage">去修复闭环</Link>
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {activeStage.id === 'release' && (
                    <div className="space-y-3">
                      <div
                        className={cn(
                          'flex items-start gap-3 rounded-lg border p-3.5',
                          overview.gatePassed && overview.decisionStats.pending === 0
                            ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
                            : 'border-amber-500/40 bg-amber-500/[0.06]',
                        )}
                      >
                        {overview.gatePassed && overview.decisionStats.pending === 0 ? (
                          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
                        )}
                        <div className="space-y-1 text-xs">
                          <div className="font-semibold">
                            {overview.versionStatus === 'released'
                              ? `版本 ${overview.versionName} 已正式发布`
                              : overview.gatePassed && overview.decisionStats.pending === 0
                                ? `版本 ${overview.versionName} 已具备人类验收发布条件`
                                : '尚有前置门禁或待拍板事项未清零，请先核对后再发布'}
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            任务完成 {overview.taskStats.done}/{overview.taskStats.total} · 待拍板决策{' '}
                            {overview.decisionStats.pending} · 质量门禁{' '}
                            {overview.gatePassed ? '通过' : '未通过'}
                          </p>
                        </div>
                      </div>
                      <Button size="sm" asChild>
                        <Link to="/release">
                          <Rocket className="size-3.5" />
                          进入发布与人类验收中心（导出交付报告）
                          <ArrowRight className="size-3.5" />
                        </Link>
                      </Button>
                    </div>
                  )}
                </div>

                {/* Right 5 cols: Focused Stage Checklist */}
                <div className="lg:col-span-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">本阶段检查清单</span>
                    <span className="text-[11px] text-muted-foreground">点击勾选实时保存</span>
                  </div>
                  <div className="space-y-1.5">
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
                        <span className={cn('flex-1', item.done && 'line-through text-muted-foreground')}>
                          {item.label}
                          {item.required === false && (
                            <span className="ml-1 text-[10px] text-muted-foreground">（可选）</span>
                          )}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* INNER TAB 2: Editable Stage Summary + Human/AI Roles (Shown on demand) */}
            <TabsContent value="notes" className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-border bg-muted/25 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <UserCheck className="size-3.5 text-emerald-500" />
                    人类这一步重点看什么
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {activeStage.humanRole}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-muted/25 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <Bot className="size-3.5 text-sky-500" />
                    AI 编程工具这一步做什么
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {activeStage.aiRole}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 rounded-lg border border-border p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold">本阶段人类可读产出摘要</span>
                  <span className="text-[10px] text-muted-foreground">
                    最近更新：{activeStage.updatedBy} · {formatDateTime(activeStage.updatedAt)}
                  </span>
                </div>
                <Input
                  className="h-8 font-mono text-xs"
                  placeholder="关联文档路径（如 docs/PRD.md）"
                  value={stageDocRef}
                  onChange={(e) => setStageDocRef(e.target.value)}
                />
                <Textarea
                  rows={3}
                  className="text-xs"
                  placeholder="用几句话记录本阶段结论，或让 AI 通过 vibelens lifecycle stage 自动同步..."
                  value={stageSummary}
                  onChange={(e) => setStageSummary(e.target.value)}
                />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {activeStage.deliverables.map((d) => (
                      <Badge key={d} variant="muted" className="text-[10px]">
                        {d}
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
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {/* 4. Secondary Context Panel — Single Switchable Tabbed Container (No Vertical Dump!) */}
      <Card>
        <CardContent className="p-4">
          <Tabs
            value={contextTab}
            onValueChange={(v) => {
              setContextTab(v as 'actions' | 'modules' | 'storyline');
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border">
              <TabsList>
                <TabsTrigger value="actions">
                  <AlertCircle className="size-3.5" />
                  待我关注与拍板 ({overview.humanActionItems.length})
                </TabsTrigger>
                <TabsTrigger value="modules">
                  <Folders className="size-3.5" />
                  功能模块交付 ({overview.moduleDelivery.length})
                </TabsTrigger>
                <TabsTrigger value="storyline">
                  <History className="size-3.5" />
                  项目故事线 ({overview.recentEvents.length})
                </TabsTrigger>
              </TabsList>

              <div className="flex items-center gap-1.5">
                {contextTab === 'actions' && (
                  <Button size="sm" variant="ghost" className="h-7 text-xs" asChild>
                    <Link to="/tasks?tab=decisions">
                      <Scale className="size-3.5" />
                      决策中心
                    </Link>
                  </Button>
                )}
                {contextTab === 'modules' && (
                  <Button size="sm" variant="ghost" className="h-7 text-xs" asChild>
                    <Link to="/cases">
                      模块用例库
                      <ArrowRight className="size-3" />
                    </Link>
                  </Button>
                )}
              </div>
            </div>

            {/* Tab A: Human Actions */}
            <TabsContent value="actions" className="mt-3 space-y-2">
              {overview.humanActionItems.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                  <CheckCircle2 className="size-4 text-emerald-500" />
                  <span>当前无待拍板或阻塞事项，可专注推进当前阶段。</span>
                </div>
              ) : (
                overview.humanActionItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            item.severity === 'high'
                              ? 'failed'
                              : item.severity === 'medium'
                                ? 'flaky'
                                : 'passed'
                          }
                          className="text-[10px]"
                        >
                          {item.severity === 'high' ? '优先' : item.severity === 'medium' ? '待确认' : '就绪'}
                        </Badge>
                        <span className="font-medium truncate">{item.title}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground truncate">{item.detail}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.kind === 'decision' && item.refKey && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => quickApproveDecisionMutation.mutate(item.refKey!)}
                        >
                          <Check className="size-3" />
                          批准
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
            </TabsContent>

            {/* Tab B: Module Delivery */}
            <TabsContent value="modules" className="mt-3">
              {overview.moduleDelivery.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  暂无功能模块。
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {overview.moduleDelivery.map((m) => (
                    <Link
                      key={m.featureKey}
                      to={`/cases?feature=${encodeURIComponent(m.featureKey)}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 transition-colors hover:border-primary/50 hover:bg-muted/30"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{m.featureName}</div>
                        <div className="font-mono text-[10px] text-muted-foreground">{m.featureKey}</div>
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-mono shrink-0">
                        <span className="text-muted-foreground">
                          任务 {m.tasksDone}/{m.tasksTotal}
                        </span>
                        <span className="text-muted-foreground">·</span>
                        <span className="text-muted-foreground">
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
                          className="text-[10px]"
                        >
                          {m.readiness === 'ready'
                            ? '就绪'
                            : m.readiness === 'at_risk'
                              ? '有风险'
                              : m.readiness === 'in_progress'
                                ? '推进中'
                                : '未开始'}
                        </Badge>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </TabsContent>

            {/* Tab C: Storyline */}
            <TabsContent value="storyline" className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <MessageSquarePlus className="size-4 shrink-0 text-muted-foreground" />
                <Input
                  className="flex-1 min-w-[200px] h-8 text-xs"
                  placeholder="快速记录一条里程碑动态..."
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                />
                <Input
                  className="w-full sm:w-56 h-8 text-xs"
                  placeholder="补充说明（可选）"
                  value={noteDetail}
                  onChange={(e) => setNoteDetail(e.target.value)}
                />
                <Button
                  size="sm"
                  onClick={() => addNoteMutation.mutate()}
                  disabled={!noteTitle.trim() || addNoteMutation.isPending}
                >
                  记录
                </Button>
              </div>
              {overview.recentEvents.length === 0 ? (
                <div className="py-4 text-center text-xs text-muted-foreground">
                  暂无动态记录；提交 Git 或推进阶段后将自动沉淀在这里。
                </div>
              ) : (
                <div className="space-y-1.5">
                  {overview.recentEvents.slice(0, 8).map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border/70 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                          {LIFECYCLE_STAGES_CATALOG.find((s) => s.id === ev.stageId)?.shortTitle ?? ev.stageId}
                        </Badge>
                        <span className="font-medium truncate">{ev.title}</span>
                      </div>
                      <span className="shrink-0 text-[10px] text-muted-foreground tabular-nums">
                        {ev.actor} · {formatDateTime(ev.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
