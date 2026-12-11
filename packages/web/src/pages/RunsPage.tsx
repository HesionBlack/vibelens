import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowLeftRight,
  Clock,
  Eye,
  GitCommitHorizontal,
  Image as ImageIcon,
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

export function RunsPage() {
  const { projectKey, versionName } = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();

  const [selectedRunId, setSelectedRunId] = useState<number | null>(() => {
    const p = Number(searchParams.get('runId'));
    return p || null;
  });
  const [selectedResultId, setSelectedResultId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [diffRunA, setDiffRunA] = useState<string>('');
  const [diffRunB, setDiffRunB] = useState<string>('');

  const { data: runs = [], isLoading } = useQuery({
    queryKey: ['runs', projectKey, versionName],
    queryFn: () => api.listRuns(projectKey, versionName || undefined),
    enabled: Boolean(projectKey),
  });

  useEffect(() => {
    if (runs.length > 0 && (!selectedRunId || !runs.some((r) => r.id === selectedRunId))) {
      setSelectedRunId(runs[0].id);
    }
    if (runs.length >= 2 && !diffRunA && !diffRunB) {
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

  const filteredResults = (runDetail?.results ?? []).filter((r) =>
    statusFilter === 'all' ? true : r.status === statusFilter,
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">测试执行记录与证据链</h1>
        <p className="text-xs text-muted-foreground">
          查看版本 <span className="font-mono font-semibold">{versionName}</span> 下的每一轮测试执行、截图/日志证据与两次 Run 增量 Diff。
        </p>
      </div>

      <Tabs defaultValue="runs">
        <TabsList>
          <TabsTrigger value="runs">
            <Activity className="size-3.5" />
            单次执行与证据链 ({runs.length})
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
                <CardDescription>最新执行排在最前，实时监听 SSE 上报</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {isLoading ? (
                  <div className="py-8 text-center text-xs text-muted-foreground">加载中...</div>
                ) : runs.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                    该版本暂无执行记录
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
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold">Round #{run.roundNo}</span>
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
                  <CardTitle>
                    {runDetail
                      ? `${runDetail.run.versionName} · Round #${runDetail.run.roundNo} 结果明细`
                      : '请选择左侧执行批次'}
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

        <TabsContent value="diff">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle>Run Diff 增量对比</CardTitle>
                <CardDescription>对比任意两次执行（例如修复前 Round #1 vs 修复后 Round #2）</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Select value={diffRunA} onValueChange={setDiffRunA}>
                  <SelectTrigger className="w-44 font-mono">
                    <SelectValue placeholder="基线 Run A" />
                  </SelectTrigger>
                  <SelectContent>
                    {runs.map((r) => (
                      <SelectItem key={r.id} value={String(r.id)}>
                        Round #{r.roundNo} ({r.runType})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="text-xs text-muted-foreground">→</span>
                <Select value={diffRunB} onValueChange={setDiffRunB}>
                  <SelectTrigger className="w-44 font-mono">
                    <SelectValue placeholder="目标 Run B" />
                  </SelectTrigger>
                  <SelectContent>
                    {runs.map((r) => (
                      <SelectItem key={r.id} value={String(r.id)}>
                        Round #{r.roundNo} ({r.runType})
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
