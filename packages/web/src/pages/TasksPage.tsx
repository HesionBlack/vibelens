import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bot,
  Camera,
  Check,
  GitCommitHorizontal,
  KanbanSquare,
  List,
  Plus,
  Scale,
  Search,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  LIFECYCLE_STAGES_CATALOG,
  type DecisionCategory,
  type DevTaskDTO,
  type LifecycleStageId,
  type Priority,
  type ProjectDecisionDTO,
  type TaskOwnerType,
  type TaskStatus,
} from '@vibelens/shared';
import { useWorkspace } from '@/context/WorkspaceContext';
import { api } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DecisionCategoryBadge,
  DecisionStatusBadge,
  PriorityBadge,
  TaskStatusBadge,
} from '@/components/biz/StatusBadge';
import { StepEvidencePanel } from '@/components/biz/StepEvidencePanel';

const KANBAN_COLUMNS: Array<{ status: TaskStatus; title: string; dotClass: string }> = [
  { status: 'todo', title: '待办 Todo', dotClass: 'bg-slate-400' },
  { status: 'in_progress', title: 'AI 开发中', dotClass: 'bg-sky-500' },
  { status: 'in_review', title: '待人工验收', dotClass: 'bg-amber-500' },
  { status: 'done', title: '已完成 Done', dotClass: 'bg-emerald-500' },
  { status: 'blocked', title: '已阻塞 Blocked', dotClass: 'bg-rose-500' },
];

export function TasksPage() {
  const qc = useQueryClient();
  const { projectKey, versionName } = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = searchParams.get('tab') || 'kanban';
  const [search, setSearch] = useState('');
  const [featureFilter, setFeatureFilter] = useState<string>('all');

  const [selectedTask, setSelectedTask] = useState<DevTaskDTO | null>(null);
  const [selectedDecision, setSelectedDecision] = useState<ProjectDecisionDTO | null>(null);
  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [createDecisionOpen, setCreateDecisionOpen] = useState(false);

  // Create Task Form
  const [tKey, setTKey] = useState('');
  const [tTitle, setTTitle] = useState('');
  const [tFeature, setTFeature] = useState('__none__');
  const [tPriority, setTPriority] = useState<Priority>('P1');
  const [tOwner, setTOwner] = useState<TaskOwnerType>('ai');
  const [tDesc, setTDesc] = useState('');
  const [tAC, setTAC] = useState('');

  // Create Decision Form
  const [dTitle, setDTitle] = useState('');
  const [dCategory, setDCategory] = useState<DecisionCategory>('requirement');
  const [dStage, setDStage] = useState<LifecycleStageId>('design');
  const [dFeature, setDFeature] = useState('__none__');
  const [dContext, setDContext] = useState('');
  const [dRecommend, setDRecommend] = useState('');

  // Inline decision resolution inputs
  const [resolutions, setResolutions] = useState<Record<string, string>>({});

  const { data: features = [] } = useQuery({
    queryKey: ['features', projectKey],
    queryFn: () => api.listFeatures(projectKey),
    enabled: Boolean(projectKey),
  });

  const { data: tasks = [], isLoading: loadingTasks } = useQuery({
    queryKey: ['tasks', projectKey, versionName, featureFilter, search],
    queryFn: () =>
      api.listTasks(projectKey, {
        versionName: versionName || undefined,
        featureKey: featureFilter !== 'all' ? featureFilter : undefined,
        search: search || undefined,
      }),
    enabled: Boolean(projectKey && versionName),
  });

  const { data: decisions = [] } = useQuery({
    queryKey: ['decisions', projectKey, versionName],
    queryFn: () => api.listDecisions(projectKey, { versionName: versionName || undefined }),
    enabled: Boolean(projectKey && versionName),
  });

  const { data: taskDetail, isLoading: loadingTaskDetail } = useQuery({
    queryKey: ['task-detail', projectKey, selectedTask?.taskKey, versionName],
    queryFn: () =>
      api.getTaskDetail(projectKey, selectedTask!.taskKey, versionName || undefined),
    enabled: Boolean(projectKey && versionName && selectedTask?.taskKey),
  });

  const { data: decisionDetail, isLoading: loadingDecisionDetail } = useQuery({
    queryKey: ['decision-detail', projectKey, selectedDecision?.decisionKey, versionName],
    queryFn: () =>
      api.getDecisionDetail(
        projectKey,
        selectedDecision!.decisionKey,
        versionName || undefined,
      ),
    enabled: Boolean(projectKey && versionName && selectedDecision?.decisionKey),
  });

  const createTaskMutation = useMutation({
    mutationFn: () => {
      const autoKey = tKey.trim().toUpperCase() || `TASK-${String(tasks.length + 1).padStart(2, '0')}`;
      return api.upsertTasks(projectKey, versionName || undefined, [
        {
          taskKey: autoKey,
          featureKey: tFeature === '__none__' ? null : tFeature,
          stageId: 'coding',
          title: tTitle.trim(),
          description: tDesc.trim(),
          acceptanceCriteria: tAC.trim(),
          priority: tPriority,
          ownerType: tOwner,
          ownerName: tOwner === 'human' ? 'human' : 'coding-agent',
          status: 'todo',
        },
      ]);
    },
    onSuccess: () => {
      qc.invalidateQueries();
      setCreateTaskOpen(false);
      setTKey('');
      setTTitle('');
      setTDesc('');
      setTAC('');
    },
  });

  const updateTaskMutation = useMutation({
    mutationFn: (payload: {
      taskKey: string;
      status?: TaskStatus;
      commitSha?: string;
      blockerReason?: string;
      acceptanceCriteria?: string;
      title?: string;
      description?: string;
    }) =>
      api.updateTask(projectKey, payload.taskKey, {
        versionName: versionName || undefined,
        status: payload.status,
        commitSha: payload.commitSha,
        blockerReason: payload.blockerReason,
        acceptanceCriteria: payload.acceptanceCriteria,
        title: payload.title,
        description: payload.description,
        actor: 'human',
      }),
    onSuccess: (updated) => {
      qc.invalidateQueries();
      if (selectedTask && selectedTask.taskKey === updated.taskKey) {
        setSelectedTask(updated);
      }
    },
  });

  const deleteTaskMutation = useMutation({
    mutationFn: (taskKey: string) => api.deleteTask(projectKey, taskKey, versionName || undefined),
    onSuccess: () => {
      qc.invalidateQueries();
      setSelectedTask(null);
    },
  });

  const createDecisionMutation = useMutation({
    mutationFn: () =>
      api.createDecision(projectKey, {
        versionName: versionName || undefined,
        stageId: dStage,
        featureKey: dFeature === '__none__' ? null : dFeature,
        category: dCategory,
        title: dTitle.trim(),
        context: dContext.trim(),
        recommendation: dRecommend.trim(),
        createdBy: 'human',
      }),
    onSuccess: () => {
      qc.invalidateQueries();
      setCreateDecisionOpen(false);
      setDTitle('');
      setDContext('');
      setDRecommend('');
    },
  });

  const resolveDecisionMutation = useMutation({
    mutationFn: (payload: { decisionKey: string; status: 'approved' | 'rejected'; resolution: string }) =>
      api.resolveDecision(projectKey, payload.decisionKey, {
        versionName: versionName || undefined,
        status: payload.status,
        resolution: payload.resolution,
        decidedBy: 'human',
      }),
    onSuccess: (updated) => {
      qc.invalidateQueries();
      if (selectedDecision && selectedDecision.decisionKey === updated.decisionKey) {
        setSelectedDecision(updated);
      }
    },
  });

  const pendingDecisionsCount = decisions.filter((d) => d.status === 'pending').length;

  const tasksByStatus = useMemo(() => {
    const map: Record<TaskStatus, DevTaskDTO[]> = {
      todo: [],
      in_progress: [],
      in_review: [],
      done: [],
      blocked: [],
    };
    for (const t of tasks) {
      map[t.status].push(t);
    }
    return map;
  }, [tasks]);

  const setTab = (tab: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">需求任务看板与决策拍板</h1>
          <p className="text-xs text-muted-foreground">
            跟踪版本 <span className="font-mono font-semibold">{versionName}</span> 的小步开发任务，并集中拍板 AI 上抛的需求歧义与架构决策（ADR）。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setCreateDecisionOpen(true)}>
            <Scale className="size-3.5" />
            发起决策 / ADR
          </Button>
          <Button size="sm" onClick={() => setCreateTaskOpen(true)}>
            <Plus className="size-3.5" />
            新建开发任务
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setTab}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="kanban">
              <KanbanSquare className="size-3.5" />
              任务看板 ({tasks.length})
            </TabsTrigger>
            <TabsTrigger value="list">
              <List className="size-3.5" />
              清单视图
            </TabsTrigger>
            <TabsTrigger value="decisions">
              <Scale className="size-3.5" />
              决策与歧义拍板 ({decisions.length})
              {pendingDecisionsCount > 0 && (
                <Badge variant="flaky" className="ml-1 px-1.5 py-0 text-[10px]">
                  {pendingDecisionsCount} 待拍板
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          {activeTab !== 'decisions' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-56">
                <Search className="absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
                <Input
                  className="pl-8 h-8 text-xs"
                  placeholder="搜索任务编号 / 标题..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Select value={featureFilter} onValueChange={setFeatureFilter}>
                <SelectTrigger className="w-40 h-8 text-xs">
                  <SelectValue placeholder="按模块筛选" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部功能模块</SelectItem>
                  {features.map((f) => (
                    <SelectItem key={f.featureKey} value={f.featureKey}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {/* KANBAN VIEW */}
        <TabsContent value="kanban" className="mt-4">
          {loadingTasks ? (
            <div className="py-16 text-center text-xs text-muted-foreground">正在加载任务看板...</div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
              {KANBAN_COLUMNS.map((col) => {
                const colTasks = tasksByStatus[col.status];
                return (
                  <div
                    key={col.status}
                    className="flex flex-col rounded-xl border border-border bg-muted/25 p-2.5 space-y-2.5 min-h-[360px]"
                  >
                    <div className="flex items-center justify-between px-1">
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <span className={cn('size-2 rounded-full', col.dotClass)} />
                        <span>{col.title}</span>
                      </div>
                      <Badge variant="muted" className="font-mono text-[10px]">
                        {colTasks.length}
                      </Badge>
                    </div>

                    <div className="flex-1 space-y-2">
                      {colTasks.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-border/70 p-4 text-center text-[11px] text-muted-foreground">
                          暂无任务
                        </div>
                      ) : (
                        colTasks.map((t) => (
                          <div
                            key={t.taskKey}
                            onClick={() => setSelectedTask(t)}
                            className="rounded-lg border border-border bg-card p-3 space-y-2 shadow-2xs transition-all hover:border-primary/50 cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-mono text-[11px] font-semibold text-muted-foreground">
                                {t.taskKey}
                              </span>
                              <PriorityBadge priority={t.priority} />
                            </div>
                            <div className="text-xs font-semibold leading-snug text-foreground line-clamp-2">
                              {t.title}
                            </div>
                            {t.blockerReason && t.status === 'blocked' && (
                              <div className="flex items-start gap-1 rounded bg-rose-500/10 px-2 py-1 text-[10px] text-rose-700 dark:text-rose-300">
                                <AlertTriangle className="size-3 shrink-0 mt-0.5" />
                                <span className="line-clamp-2">{t.blockerReason}</span>
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-1 text-[10px]">
                              {t.featureName && (
                                <Badge variant="outline" className="text-[10px] max-w-[140px] truncate">
                                  {t.featureName}
                                </Badge>
                              )}
                              <Badge variant="muted" className="text-[10px] gap-0.5">
                                {t.ownerType === 'ai' ? (
                                  <Bot className="size-2.5" />
                                ) : t.ownerType === 'human' ? (
                                  <User className="size-2.5" />
                                ) : (
                                  <Users className="size-2.5" />
                                )}
                                {t.ownerType === 'ai' ? 'AI' : t.ownerType === 'human' ? '人工' : '人机协同'}
                              </Badge>
                              {t.commitSha && (
                                <span className="inline-flex items-center gap-0.5 font-mono text-muted-foreground">
                                  <GitCommitHorizontal className="size-3" />
                                  {t.commitSha.slice(0, 7)}
                                </span>
                              )}
                            </div>

                            {/* Quick Status Switcher */}
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="pt-1 border-t border-border/60"
                            >
                              <Select
                                value={t.status}
                                onValueChange={(v) =>
                                  updateTaskMutation.mutate({
                                    taskKey: t.taskKey,
                                    status: v as TaskStatus,
                                  })
                                }
                              >
                                <SelectTrigger className="h-7 w-full text-[11px]">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="todo">待办 Todo</SelectItem>
                                  <SelectItem value="in_progress">AI 开发中</SelectItem>
                                  <SelectItem value="in_review">待人工验收</SelectItem>
                                  <SelectItem value="done">已完成 Done</SelectItem>
                                  <SelectItem value="blocked">已阻塞 Blocked</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* LIST VIEW */}
        <TabsContent value="list" className="mt-4">
          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                      <th className="px-3 py-2.5 text-left font-semibold">任务编号</th>
                      <th className="px-3 py-2.5 text-left font-semibold">任务标题与验收要点</th>
                      <th className="px-3 py-2.5 text-left font-semibold">所属模块</th>
                      <th className="px-3 py-2.5 text-left font-semibold">级别</th>
                      <th className="px-3 py-2.5 text-left font-semibold">执行方</th>
                      <th className="px-3 py-2.5 text-left font-semibold">状态</th>
                      <th className="px-3 py-2.5 text-left font-semibold">Commit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {tasks.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-muted-foreground">
                          暂无开发任务，可点击右上角「新建开发任务」，或复制「阶段 3」提示词让 AI 自动拆解入库。
                        </td>
                      </tr>
                    ) : (
                      tasks.map((t) => (
                        <tr
                          key={t.taskKey}
                          onClick={() => setSelectedTask(t)}
                          className="cursor-pointer transition-colors hover:bg-muted/40"
                        >
                          <td className="px-3 py-2.5 font-mono font-semibold whitespace-nowrap">
                            {t.taskKey}
                          </td>
                          <td className="px-3 py-2.5 max-w-md">
                            <div className="font-medium text-foreground">{t.title}</div>
                            {t.acceptanceCriteria && (
                              <div className="mt-0.5 text-[11px] text-muted-foreground line-clamp-1">
                                验收：{t.acceptanceCriteria}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                            {t.featureName || '通用'}
                          </td>
                          <td className="px-3 py-2.5">
                            <PriorityBadge priority={t.priority} />
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <Badge variant="muted">
                              {t.ownerType === 'ai' ? 'AI' : t.ownerType === 'human' ? '人工' : '人机协同'}
                            </Badge>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <TaskStatusBadge status={t.status} />
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
                            {t.commitSha ? t.commitSha.slice(0, 7) : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* DECISIONS & CHECKPOINTS VIEW */}
        <TabsContent value="decisions" className="mt-4 space-y-3">
          {decisions.length === 0 ? (
            <Card>
              <CardContent className="py-14 text-center space-y-2">
                <Scale className="mx-auto size-8 text-muted-foreground/50" />
                <div className="text-sm font-medium">当前版本暂无决策或歧义记录</div>
                <p className="text-xs text-muted-foreground">
                  当 AI 在需求定界或架构设计阶段遇到边界歧义、技术选型或 PRD-代码冲突时，会通过 CLI 自动在此生成待拍板卡片。
                </p>
                <Button size="sm" variant="outline" onClick={() => setCreateDecisionOpen(true)}>
                  <Plus className="size-3.5" />
                  手动记录一条架构 / 需求决策
                </Button>
              </CardContent>
            </Card>
          ) : (
            decisions.map((dec: ProjectDecisionDTO) => (
              <Card
                key={dec.decisionKey}
                className={cn(dec.status === 'pending' && 'border-amber-500/40')}
              >
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="font-mono font-semibold">
                          {dec.decisionKey}
                        </Badge>
                        <DecisionCategoryBadge category={dec.category} />
                        <DecisionStatusBadge status={dec.status} />
                        {dec.featureName && <Badge variant="muted">{dec.featureName}</Badge>}
                      </div>
                      <CardTitle className="text-sm">{dec.title}</CardTitle>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        发起方：{dec.createdBy} · {formatDateTime(dec.createdAt)}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => setSelectedDecision(dec)}
                      >
                        <Camera className="size-3.5" />
                        详情与步骤截图
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  {dec.context && (
                    <div className="rounded-lg bg-muted/40 p-3 leading-relaxed whitespace-pre-wrap text-foreground/90">
                      {dec.context}
                    </div>
                  )}
                  {dec.recommendation && (
                    <div className="rounded-lg border border-sky-500/30 bg-sky-500/[0.06] px-3 py-2 text-[11px]">
                      <span className="font-semibold text-sky-700 dark:text-sky-300">AI 推荐方案：</span>
                      {dec.recommendation}
                    </div>
                  )}

                  {dec.status === 'pending' ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Input
                        className="flex-1 min-w-[220px] h-8 text-xs"
                        placeholder="输入你的拍板结论或补充要求（留空则采用 AI 推荐方案）..."
                        value={resolutions[dec.decisionKey] ?? ''}
                        onChange={(e) =>
                          setResolutions((prev) => ({ ...prev, [dec.decisionKey]: e.target.value }))
                        }
                      />
                      <Button
                        size="sm"
                        onClick={() =>
                          resolveDecisionMutation.mutate({
                            decisionKey: dec.decisionKey,
                            status: 'approved',
                            resolution:
                              (resolutions[dec.decisionKey] ?? '').trim() ||
                              dec.recommendation ||
                              '批准该方案',
                          })
                        }
                        disabled={resolveDecisionMutation.isPending}
                      >
                        <Check className="size-3.5" />
                        批准拍板
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          resolveDecisionMutation.mutate({
                            decisionKey: dec.decisionKey,
                            status: 'rejected',
                            resolution:
                              (resolutions[dec.decisionKey] ?? '').trim() || '驳回该方案，请另给备选',
                          })
                        }
                        disabled={resolveDecisionMutation.isPending}
                      >
                        <X className="size-3.5" />
                        驳回
                      </Button>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.05] px-3 py-2 text-[11px]">
                      <span className="font-semibold">最终拍板结论（{dec.decidedBy}）：</span>
                      {dec.resolution || '已确认'}
                      {dec.decidedAt && (
                        <span className="ml-2 text-muted-foreground">
                          · {formatDateTime(dec.decidedAt)}
                        </span>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>
      </Tabs>

      {/* Create Task Dialog */}
      <Dialog open={createTaskOpen} onOpenChange={setCreateTaskOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>新建开发任务（版本 {versionName}）</DialogTitle>
            <DialogDescription>拆解为小步可验收的任务卡片，AI 可通过 CLI 拉取并推进状态。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-medium">任务编号（留空自动生成）</label>
                <Input placeholder="TASK-01" value={tKey} onChange={(e) => setTKey(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">所属功能模块</label>
                <Select value={tFeature} onValueChange={setTFeature}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">通用 / 跨模块</SelectItem>
                    {features.map((f) => (
                      <SelectItem key={f.featureKey} value={f.featureKey}>
                        {f.name} ({f.featureKey})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">任务标题</label>
              <Input
                placeholder="例如：实现违规词二层改写接口与前端高亮展示"
                value={tTitle}
                onChange={(e) => setTTitle(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-medium">优先级</label>
                <Select value={tPriority} onValueChange={(v) => setTPriority(v as Priority)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="P0">P0 核心阻断</SelectItem>
                    <SelectItem value="P1">P1 重要功能</SelectItem>
                    <SelectItem value="P2">P2 一般任务</SelectItem>
                    <SelectItem value="P3">P3 优化项</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">执行方式</label>
                <Select value={tOwner} onValueChange={(v) => setTOwner(v as TaskOwnerType)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ai">AI 编码工具</SelectItem>
                    <SelectItem value="pair">人机协同</SelectItem>
                    <SelectItem value="human">人工处理</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">验收要点（人类怎么看算做好）</label>
              <Textarea
                rows={2}
                placeholder="用人话写出完成标准，例如：输入敏感词时展示红色高亮并支持一键改写替换"
                value={tAC}
                onChange={(e) => setTAC(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">背景说明（可选）</label>
              <Textarea rows={2} value={tDesc} onChange={(e) => setTDesc(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateTaskOpen(false)}>取消</Button>
            <Button
              onClick={() => createTaskMutation.mutate()}
              disabled={!tTitle.trim() || createTaskMutation.isPending}
            >
              创建任务
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Decision Dialog */}
      <Dialog open={createDecisionOpen} onOpenChange={setCreateDecisionOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>发起决策 / 记录架构与需求拍板（ADR）</DialogTitle>
            <DialogDescription>将关键方案取舍或需求歧义沉淀在版本档案中，随时可追溯。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">决策标题</label>
              <Input
                placeholder="例如：合规检测超时后是否允许降级放行？"
                value={dTitle}
                onChange={(e) => setDTitle(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-medium">类别</label>
                <Select value={dCategory} onValueChange={(v) => setDCategory(v as DecisionCategory)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="requirement">需求边界</SelectItem>
                    <SelectItem value="architecture">架构技术</SelectItem>
                    <SelectItem value="ux">交互体验</SelectItem>
                    <SelectItem value="risk">风险取舍</SelectItem>
                    <SelectItem value="conflict">PRD-代码冲突</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">所属阶段</label>
                <Select value={dStage} onValueChange={(v) => setDStage(v as LifecycleStageId)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LIFECYCLE_STAGES_CATALOG.map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.shortTitle}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">关联模块</label>
                <Select value={dFeature} onValueChange={setDFeature}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">全局</SelectItem>
                    {features.map((f) => (
                      <SelectItem key={f.featureKey} value={f.featureKey}>{f.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">背景与备选方案</label>
              <Textarea
                rows={3}
                placeholder="方案 A：...；方案 B：..."
                value={dContext}
                onChange={(e) => setDContext(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">推荐方案（可选）</label>
              <Input
                placeholder="推荐采用方案 A，原因..."
                value={dRecommend}
                onChange={(e) => setDRecommend(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateDecisionOpen(false)}>取消</Button>
            <Button
              onClick={() => createDecisionMutation.mutate()}
              disabled={!dTitle.trim() || createDecisionMutation.isPending}
            >
              提交决策卡
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Task Detail Sheet with Step Logs & UI Screenshots */}
      <Sheet open={selectedTask !== null} onOpenChange={(o) => !o && setSelectedTask(null)}>
        <SheetContent className="max-w-3xl overflow-y-auto">
          {selectedTask && (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono font-semibold">
                    {selectedTask.taskKey}
                  </Badge>
                  <PriorityBadge priority={selectedTask.priority} />
                  <TaskStatusBadge status={selectedTask.status} />
                  {selectedTask.commitSha && (
                    <Badge variant="muted" className="font-mono text-[10px] gap-1">
                      <GitCommitHorizontal className="size-3" />
                      {selectedTask.commitSha.slice(0, 7)}
                    </Badge>
                  )}
                </div>
                <SheetTitle className="mt-1">{selectedTask.title}</SheetTitle>
                <SheetDescription>
                  {selectedTask.featureName || '跨模块通用任务'} · 更新于 {formatDateTime(selectedTask.updatedAt)}
                </SheetDescription>
              </SheetHeader>
              <div className="px-5 py-4 space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label className="font-semibold">任务状态流转</label>
                  <div className="flex flex-wrap gap-1.5">
                    {KANBAN_COLUMNS.map((c) => (
                      <Button
                        key={c.status}
                        size="sm"
                        variant={selectedTask.status === c.status ? 'default' : 'outline'}
                        onClick={() =>
                          updateTaskMutation.mutate({
                            taskKey: selectedTask.taskKey,
                            status: c.status,
                          })
                        }
                      >
                        {c.title}
                      </Button>
                    ))}
                  </div>
                </div>

                {selectedTask.acceptanceCriteria && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.05] p-3 space-y-1">
                    <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                      人类验收标准（Acceptance Criteria）
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed">{selectedTask.acceptanceCriteria}</p>
                  </div>
                )}

                {selectedTask.description && (
                  <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1">
                    <div className="font-semibold">任务详情</div>
                    <p className="whitespace-pre-wrap text-muted-foreground leading-relaxed">
                      {selectedTask.description}
                    </p>
                  </div>
                )}

                {selectedTask.blockerReason && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/[0.06] p-3 text-rose-700 dark:text-rose-300">
                    <div className="font-semibold">阻塞说明</div>
                    <p className="mt-1">{selectedTask.blockerReason}</p>
                  </div>
                )}

                {loadingTaskDetail ? (
                  <div className="py-6 text-center text-muted-foreground">
                    正在加载测试步骤日志与界面截图...
                  </div>
                ) : taskDetail ? (
                  <StepEvidencePanel
                    key={`task-${selectedTask.taskKey}`}
                    projectKey={projectKey}
                    versionName={versionName}
                    entityType="task"
                    entityKey={selectedTask.taskKey}
                    preferAllVersionShots={selectedTask.stageId === 'verification'}
                    stepEvidences={taskDetail.stepEvidences}
                    linkedCases={taskDetail.linkedCases}
                    versionScreenshotCases={taskDetail.versionScreenshotCases}
                  />
                ) : null}

                <div className="pt-3 border-t border-border flex justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-rose-600 hover:text-rose-700"
                    onClick={() => deleteTaskMutation.mutate(selectedTask.taskKey)}
                  >
                    <Trash2 className="size-3.5" />
                    删除此任务
                  </Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Decision Detail Sheet with Step Logs & UI Screenshots */}
      <Sheet
        open={selectedDecision !== null}
        onOpenChange={(o) => !o && setSelectedDecision(null)}
      >
        <SheetContent className="max-w-3xl overflow-y-auto">
          {selectedDecision && (
            <>
              <SheetHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono font-semibold">
                    {selectedDecision.decisionKey}
                  </Badge>
                  <DecisionCategoryBadge category={selectedDecision.category} />
                  <DecisionStatusBadge status={selectedDecision.status} />
                  {selectedDecision.featureName && (
                    <Badge variant="muted">{selectedDecision.featureName}</Badge>
                  )}
                </div>
                <SheetTitle className="mt-1">{selectedDecision.title}</SheetTitle>
                <SheetDescription>
                  发起方：{selectedDecision.createdBy} · {formatDateTime(selectedDecision.createdAt)}
                </SheetDescription>
              </SheetHeader>
              <div className="px-5 py-4 space-y-4 text-xs">
                {selectedDecision.context && (
                  <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1">
                    <div className="font-semibold">背景与备选方案</div>
                    <p className="whitespace-pre-wrap leading-relaxed text-foreground/90">
                      {selectedDecision.context}
                    </p>
                  </div>
                )}

                {selectedDecision.recommendation && (
                  <div className="rounded-lg border border-sky-500/30 bg-sky-500/[0.06] p-3">
                    <span className="font-semibold text-sky-700 dark:text-sky-300">
                      AI 推荐方案：
                    </span>
                    {selectedDecision.recommendation}
                  </div>
                )}

                {selectedDecision.status === 'pending' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      className="flex-1 min-w-[200px] h-8 text-xs"
                      placeholder="输入拍板结论或补充要求（留空则采用 AI 推荐方案）..."
                      value={resolutions[selectedDecision.decisionKey] ?? ''}
                      onChange={(e) =>
                        setResolutions((prev) => ({
                          ...prev,
                          [selectedDecision.decisionKey]: e.target.value,
                        }))
                      }
                    />
                    <Button
                      size="sm"
                      onClick={() =>
                        resolveDecisionMutation.mutate({
                          decisionKey: selectedDecision.decisionKey,
                          status: 'approved',
                          resolution:
                            (resolutions[selectedDecision.decisionKey] ?? '').trim() ||
                            selectedDecision.recommendation ||
                            '批准该方案',
                        })
                      }
                      disabled={resolveDecisionMutation.isPending}
                    >
                      <Check className="size-3.5" />
                      批准拍板
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        resolveDecisionMutation.mutate({
                          decisionKey: selectedDecision.decisionKey,
                          status: 'rejected',
                          resolution:
                            (resolutions[selectedDecision.decisionKey] ?? '').trim() ||
                            '驳回该方案，请另给备选',
                        })
                      }
                      disabled={resolveDecisionMutation.isPending}
                    >
                      <X className="size-3.5" />
                      驳回
                    </Button>
                  </div>
                ) : (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/[0.05] p-3">
                    <span className="font-semibold">
                      最终拍板结论（{selectedDecision.decidedBy}）：
                    </span>
                    {selectedDecision.resolution || '已确认'}
                  </div>
                )}

                {loadingDecisionDetail ? (
                  <div className="py-6 text-center text-muted-foreground">
                    正在加载决策验证步骤与界面截图...
                  </div>
                ) : decisionDetail ? (
                  <StepEvidencePanel
                    key={`decision-${selectedDecision.decisionKey}`}
                    projectKey={projectKey}
                    versionName={versionName}
                    entityType="decision"
                    entityKey={selectedDecision.decisionKey}
                    stepEvidences={decisionDetail.stepEvidences}
                    linkedCases={decisionDetail.linkedCases}
                    versionScreenshotCases={decisionDetail.versionScreenshotCases}
                  />
                ) : null}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
