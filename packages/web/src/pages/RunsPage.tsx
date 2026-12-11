import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowLeftRight,
  Clock,
  Eye,
  GitCommitHorizontal,
  Globe2,
  Image as ImageIcon,
  Play,
  Terminal,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { api } from '@/lib/api';
import { cn, formatDateTime, formatDuration } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PriorityBadge, ResultStatusBadge, TriageBadge } from '@/components/biz/StatusBadge';
import { EvidenceDrawer } from '@/components/biz/EvidenceDrawer';
import { EnvBadge } from '@/components/biz/EnvBadge';
import {
  LiveExecutionTerminal,
  RunnerProfilesManager,
} from '@/components/biz/RunnerControlPanel';

export function RunsPage() {
  const qc = useQueryClient();
  const { projectKey, versionName } = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState<'runs' | 'runners' | 'diff'>(() => {
    const t = searchParams.get('tab');
    return t === 'runners' || t === 'diff' ? t : 'runs';
  });
  const [envFilter, setEnvFilter] = useState<string>(() => searchParams.get('env') || 'all');
  const [selectedRunId, setSelectedRunId] = useState<number | null>(() => {
    const p = Number(searchParams.get('runId'));
    return p || null;
  });
  const [selectedResultId, setSelectedResultId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [diffRunA, setDiffRunA] = useState<string>('');
  const [diffRunB, setDiffRunB] = useState<string>('');

  // Quick trigger state
  const [quickRunnerKey, setQuickRunnerKey] = useState<string>('');
  const [quickEnvKey, setQuickEnvKey] = useState<string>('local');
  const [activeExecutionId, setActiveExecutionId] = useState<number | null>(() => {
    const ex = Number(searchParams.get('execId'));
    return ex || null;
  });

  const { data: environments = [] } = useQuery({
    queryKey: ['environments', projectKey],
    queryFn: () => api.listEnvironments(projectKey),
    enabled: Boolean(projectKey),
  });

  const { data: envHealth = [] } = useQuery({
    queryKey: ['env-health', projectKey, versionName],
    queryFn: () => api.getEnvironmentHealth(projectKey, versionName || undefined),
    enabled: Boolean(projectKey && versionName),
  });

  const { data: runners = [] } = useQuery({
    queryKey: ['runners', projectKey],
    queryFn: () => api.listRunners(projectKey),
    enabled: Boolean(projectKey),
  });

  const { data: executions = [] } = useQuery({
    queryKey: ['runner-executions', projectKey],
    queryFn: () => api.listRunnerExecutions(projectKey, 25),
    enabled: Boolean(projectKey),
  });

  const { data: runs = [], isLoading } = useQuery({
    queryKey: ['runs', projectKey, versionName, envFilter],
    queryFn: () => api.listRuns(projectKey, versionName || undefined, envFilter),
    enabled: Boolean(projectKey),
  });

  useEffect(() => {
    if (runners.length > 0 && (!quickRunnerKey || !runners.some((r) => r.runnerKey === quickRunnerKey))) {
      setQuickRunnerKey(runners[0].runnerKey);
      setQuickEnvKey(runners[0].defaultEnv || 'local');
    }
  }, [runners, quickRunnerKey]);

  useEffect(() => {
    if (runs.length > 0 && (!selectedRunId || !runs.some((r) => r.id === selectedRunId))) {
      setSelectedRunId(runs[0].id);
    }
    if (runs.length === 0) {
      setSelectedRunId(null);
    }
    if (runs.length >= 2 && (!diffRunA || !diffRunB)) {
      setDiffRunA(String(runs[1].id));
      setDiffRunB(String(runs[0].id));
    }
  }, [runs, selectedRunId, diffRunA, diffRunB]);

  const { data: runDetail } = useQuery({
    queryKey: ['run-detail', selectedRunId],
    queryFn: () => api.getRunDetail(selectedRunId!),
    enabled: selectedRunId !== null,
  });

  const { data: runDiff } = useQuery({
    queryKey: ['run-diff', diffRunA, diffRunB],
    queryFn: () => api.getRunDiff(Number(diffRunA), Number(diffRunB)),
    enabled: Boolean(diffRunA && diffRunB && diffRunA !== diffRunB),
  });

  const quickTriggerMutation = useMutation({
    mutationFn: () =>
      api.triggerRunner(projectKey, {
        runnerKey: quickRunnerKey,
        versionName: versionName || undefined,
        environment: quickEnvKey,
        triggerSource: 'ui',
      }),
    onSuccess: (exec) => {
      setActiveExecutionId(exec.id);
      qc.invalidateQueries({ queryKey: ['runner-executions', projectKey] });
    },
  });

  const filteredResults = (runDetail?.results ?? []).filter((r) =>
    statusFilter === 'all' ? true : r.status === statusFilter,
  );

  const scheduledCount = runners.filter((r) => r.scheduleEnabled).length;

  return (
    <div className="space-y-4">
      {/* Header + Quick Local Trigger Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">测试执行调度、多环境与证据链</h1>
          <p className="text-xs text-muted-foreground">
            在页面一键触发本地测试或定时回归，按多环境追踪版本{' '}
            <span className="font-mono font-semibold">{versionName}</span> 的每一轮执行结果与富媒体证据。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5">
          {runners.length > 0 ? (
            <>
              <Select
                value={quickRunnerKey}
                onValueChange={(k) => {
                  setQuickRunnerKey(k);
                  const found = runners.find((r) => r.runnerKey === k);
                  if (found) setQuickEnvKey(found.defaultEnv || 'local');
                }}
              >
                <SelectTrigger className="h-7 w-44 text-xs">
                  <SelectValue placeholder="选择本地执行器" />
                </SelectTrigger>
                <SelectContent>
                  {runners.map((r) => (
                    <SelectItem key={r.runnerKey} value={r.runnerKey}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={quickEnvKey} onValueChange={setQuickEnvKey}>
                <SelectTrigger className="h-7 w-32 text-xs font-mono">
                  <SelectValue placeholder="环境" />
                </SelectTrigger>
                <SelectContent>
                  {environments.map((env) => (
                    <SelectItem key={env.envKey} value={env.envKey}>
                      {env.envKey}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                className="h-7 text-xs"
                disabled={!quickRunnerKey || quickTriggerMutation.isPending}
                onClick={() => quickTriggerMutation.mutate()}
              >
                <Play className="size-3" />
                一键触发执行
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => setActiveTab('runners')}
            >
              <Terminal className="size-3.5" />
              配置本地执行器（开启一键触发）
            </Button>
          )}
        </div>
      </div>

      {/* Multi-Environment Filter & Health Strip */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground mr-1">
          <Globe2 className="size-3.5" />
          执行环境：
        </span>
        <button
          type="button"
          onClick={() => setEnvFilter('all')}
          className={cn(
            'rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer',
            envFilter === 'all'
              ? 'border-primary bg-primary text-primary-foreground font-medium'
              : 'border-border bg-card text-muted-foreground hover:text-foreground',
          )}
        >
          全部环境
        </button>
        {envHealth.map((eh) => {
          const active = envFilter === eh.envKey;
          return (
            <button
              key={eh.envKey}
              type="button"
              onClick={() => setEnvFilter(eh.envKey)}
              className={cn(
                'inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs transition-colors cursor-pointer',
                active
                  ? 'border-primary bg-primary/[0.08] text-foreground ring-1 ring-primary/30'
                  : 'border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground',
              )}
            >
              <EnvBadge envKey={eh.envKey} color={eh.color} />
              <span className="font-mono text-[11px] tabular-nums">
                {eh.runCount > 0 ? `${eh.passRate}% (${eh.runCount} Run)` : '未执行'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Live Execution Terminal when active */}
      {activeExecutionId !== null && (
        <LiveExecutionTerminal
          executionId={activeExecutionId}
          environments={environments}
          onClose={() => setActiveExecutionId(null)}
          onOpenRun={(runId) => {
            setEnvFilter('all');
            setSelectedRunId(runId);
            setActiveTab('runs');
            setSearchParams({ runId: String(runId) });
          }}
        />
      )}

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'runs' | 'runners' | 'diff')}
      >
        <TabsList>
          <TabsTrigger value="runs">
            <Activity className="size-3.5" />
            单次执行与证据链 ({runs.length})
          </TabsTrigger>
          <TabsTrigger value="runners">
            <Terminal className="size-3.5" />
            本地执行器与定时回归 ({runners.length}
            {scheduledCount > 0 ? ` · ${scheduledCount} 定时` : ''})
          </TabsTrigger>
          <TabsTrigger value="diff">
            <ArrowLeftRight className="size-3.5" />
            两次执行 Diff 对比
          </TabsTrigger>
        </TabsList>

        <TabsContent value="runs">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Runs List */}
            <Card className="lg:col-span-4">
              <CardHeader>
                <CardTitle>执行轮次（Rounds）</CardTitle>
                <CardDescription>
                  {envFilter === 'all'
                    ? '最新执行排在最前，实时监听 SSE 上报'
                    : `当前仅展示环境 ${envFilter} 下的执行记录`}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {isLoading ? (
                  <div className="py-8 text-center text-xs text-muted-foreground">加载中...</div>
                ) : runs.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border py-8 text-center space-y-2 text-xs text-muted-foreground">
                    <div>
                      {envFilter === 'all'
                        ? '该版本暂无执行记录'
                        : `环境「${envFilter}」下暂无执行记录`}
                    </div>
                    {runners.length > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => {
                          setQuickEnvKey(envFilter === 'all' ? 'local' : envFilter);
                          quickTriggerMutation.mutate();
                        }}
                      >
                        <Play className="size-3" />
                        立即在 {envFilter === 'all' ? quickEnvKey : envFilter} 执行一次
                      </Button>
                    )}
                  </div>
                ) : (
                  runs.map((run) => (
                    <button
                      key={run.id}
                      type="button"
                      onClick={() => {
                        setSelectedRunId(run.id);
                        setSearchParams({ runId: String(run.id) });
                      }}
                      className={cn(
                        'w-full rounded-lg border p-3 text-left transition-colors cursor-pointer',
                        selectedRunId === run.id
                          ? 'border-primary bg-primary/[0.06]'
                          : 'border-border hover:bg-muted/40',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold">Round #{run.roundNo}</span>
                          <EnvBadge envKey={run.environment} environments={environments} />
                          <Badge variant={run.runType === 'partial' ? 'info' : 'outline'}>
                            {run.runType === 'partial' ? 'Partial' : 'Full'}
                          </Badge>
                          <Badge variant="muted">{run.framework}</Badge>
                        </div>
                        <span className="font-mono text-xs font-semibold tabular-nums">
                          {run.summary.passRate}%
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3" />
                          {formatDateTime(run.startedAt)}
                        </span>
                        {run.gitCommit && (
                          <span className="inline-flex items-center gap-0.5 font-mono">
                            <GitCommitHorizontal className="size-3" />
                            {run.gitCommit.slice(0, 7)}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-center gap-1.5">
                        <Badge variant="passed">{run.summary.passed} 通过</Badge>
                        {run.summary.failed > 0 && (
                          <Badge variant="failed">{run.summary.failed} 失败</Badge>
                        )}
                        {run.summary.flaky > 0 && (
                          <Badge variant="flaky">{run.summary.flaky} Flaky</Badge>
                        )}
                        <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                          {formatDuration(run.summary.durationMs)}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </CardContent>
            </Card>

            {/* Selected Run Results */}
            <Card className="lg:col-span-8">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    <span>
                      {runDetail
                        ? `${runDetail.run.versionName} · Round #${runDetail.run.roundNo} 结果明细`
                        : '请选择左侧执行批次'}
                    </span>
                    {runDetail && (
                      <EnvBadge
                        envKey={runDetail.run.environment}
                        environments={environments}
                      />
                    )}
                  </CardTitle>
                  {runDetail && (
                    <CardDescription className="font-mono text-[11px]">
                      分支 {runDetail.run.gitBranch} · Commit {runDetail.run.gitCommit || 'N/A'} ·
                      触发源 {runDetail.run.triggerSource}
                    </CardDescription>
                  )}
                </div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="w-28">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">全部状态</SelectItem>
                    <SelectItem value="failed">仅失败</SelectItem>
                    <SelectItem value="passed">仅通过</SelectItem>
                    <SelectItem value="flaky">Flaky</SelectItem>
                  </SelectContent>
                </Select>
              </CardHeader>
              <CardContent className="space-y-2">
                {filteredResults.map((res) => (
                  <div
                    key={res.id}
                    onClick={() => setSelectedResultId(res.id)}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 transition-colors hover:bg-muted/40 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ResultStatusBadge status={res.status} />
                        <span className="font-mono text-xs font-semibold">
                          {res.caseKey}@v{res.caseVersionNo}
                        </span>
                        <PriorityBadge priority={res.priority} />
                        <span className="truncate text-xs font-medium">{res.caseTitle}</span>
                      </div>
                      {res.errorMessage && (
                        <p className="line-clamp-1 font-mono text-[11px] text-rose-600 dark:text-rose-400">
                          {res.errorMessage}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {res.artifacts.length > 0 && (
                        <Badge variant="info" className="gap-1">
                          <ImageIcon className="size-3" />
                          {res.artifacts.length} 证据
                        </Badge>
                      )}
                      {(res.status === 'failed' || res.status === 'flaky') && (
                        <TriageBadge status={res.triageStatus} />
                      )}
                      <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                        {formatDuration(res.durationMs)}
                      </span>
                      <Button variant="ghost" size="sm">
                        <Eye className="size-3.5" />
                        详情
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="runners">
          <RunnerProfilesManager
            projectKey={projectKey}
            versionName={versionName}
            environments={environments}
            runners={runners}
            executions={executions}
            onTriggered={(exec) => setActiveExecutionId(exec.id)}
            onSelectExecution={(id) => setActiveExecutionId(id)}
            onOpenRun={(runId) => {
              setEnvFilter('all');
              setSelectedRunId(runId);
              setActiveTab('runs');
              setSearchParams({ runId: String(runId) });
            }}
          />
        </TabsContent>

        <TabsContent value="diff">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Run Diff 增量对比</CardTitle>
                <CardDescription>
                  支持对比同一版本内任意两次执行（包括跨环境对比，例如 Local vs Staging）
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Select value={diffRunA} onValueChange={setDiffRunA}>
                  <SelectTrigger className="w-52 font-mono">
                    <SelectValue placeholder="基线 Run A" />
                  </SelectTrigger>
                  <SelectContent>
                    {runs.map((r) => (
                      <SelectItem key={r.id} value={String(r.id)}>
                        Round #{r.roundNo} [{r.environment}] ({r.runType})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="text-xs text-muted-foreground">→</span>
                <Select value={diffRunB} onValueChange={setDiffRunB}>
                  <SelectTrigger className="w-52 font-mono">
                    <SelectValue placeholder="目标 Run B" />
                  </SelectTrigger>
                  <SelectContent>
                    {runs.map((r) => (
                      <SelectItem key={r.id} value={String(r.id)}>
                        Round #{r.roundNo} [{r.environment}] ({r.runType})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {!runDiff ? (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  请选择两次不同的执行批次进行对比（至少需要 2 次 Run）。
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="passed">已修复 (Fixed): {runDiff.summary.fixed}</Badge>
                    <Badge variant="failed">新回归 (Regression): {runDiff.summary.regression}</Badge>
                    <Badge variant="flaky">持续失败: {runDiff.summary.stillFailing}</Badge>
                    <Badge variant="info">新增: {runDiff.summary.added}</Badge>
                    <Badge variant="muted">未执行/移除: {runDiff.summary.removed}</Badge>
                  </div>
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {runDiff.entries.map((e) => (
                      <div
                        key={e.caseKey}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold">{e.caseKey}</span>
                          <PriorityBadge priority={e.priority} />
                          <span>{e.title}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <ResultStatusBadge status={e.beforeStatus} />
                          <span className="text-muted-foreground">→</span>
                          <ResultStatusBadge status={e.afterStatus} />
                          {e.changeType === 'fixed' && <Badge variant="passed">新修复</Badge>}
                          {e.changeType === 'regression' && <Badge variant="failed">新回归</Badge>}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <EvidenceDrawer resultId={selectedResultId} onClose={() => setSelectedResultId(null)} />
    </div>
  );
}
