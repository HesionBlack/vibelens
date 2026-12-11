import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type * as echarts from 'echarts';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  GitCommitHorizontal,
  Globe2,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { api } from '@/lib/api';
import { cn, formatDateTime, formatDuration } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EChartBox } from '@/components/biz/EChartBox';
import { TriageBadge } from '@/components/biz/StatusBadge';
import { EnvBadge } from '@/components/biz/EnvBadge';

export function OverviewPage() {
  const { projectKey, versionName } = useWorkspace();
  const [envFilter, setEnvFilter] = useState<string>('all');

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard', projectKey, versionName, envFilter],
    queryFn: () => api.getDashboard(projectKey, versionName, envFilter),
    enabled: Boolean(projectKey && versionName),
  });

  const trendOption = useMemo<echarts.EChartsOption>(() => {
    const runs = data?.trendRuns ?? [];
    return {
      tooltip: { trigger: 'axis' },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      grid: { top: 36, left: 46, right: 46, bottom: 38 },
      xAxis: {
        type: 'category',
        data: runs.map((r) => r.label),
        axisLabel: { fontSize: 11 },
      },
      yAxis: [
        { type: 'value', name: '通过率%', min: 0, max: 100, axisLabel: { fontSize: 11 } },
        { type: 'value', name: '用例数', minInterval: 1, axisLabel: { fontSize: 11 } },
      ],
      series: [
        {
          name: '通过',
          type: 'bar',
          stack: 'total',
          yAxisIndex: 1,
          barMaxWidth: 26,
          itemStyle: { color: '#10b981', borderRadius: [0, 0, 0, 0] },
          data: runs.map((r) => r.passed),
        },
        {
          name: '失败',
          type: 'bar',
          stack: 'total',
          yAxisIndex: 1,
          barMaxWidth: 26,
          itemStyle: { color: '#f43f5e', borderRadius: [4, 4, 0, 0] },
          data: runs.map((r) => r.failed),
        },
        {
          name: '通过率%',
          type: 'line',
          yAxisIndex: 0,
          smooth: true,
          symbolSize: 7,
          lineStyle: { width: 2.5, color: '#3b82f6' },
          itemStyle: { color: '#3b82f6' },
          data: runs.map((r) => r.passRate),
        },
      ],
    };
  }, [data?.trendRuns]);

  const categoryOption = useMemo<echarts.EChartsOption>(() => {
    const cats = data?.failureCategories ?? {};
    const executed = data?.stats?.executedTotal ?? 0;
    const untested = data?.stats?.untested ?? 0;
    const items = [
      { name: '业务代码缺陷', value: cats.code_bug ?? 0, itemStyle: { color: '#f43f5e' } },
      { name: '用例过期/选择器变更', value: cats.outdated_case ?? 0, itemStyle: { color: '#8b5cf6' } },
      { name: '环境/网络波动', value: cats.flaky_env ?? 0, itemStyle: { color: '#f59e0b' } },
      { name: '未分类', value: cats.unknown ?? 0, itemStyle: { color: '#64748b' } },
    ].filter((i) => i.value > 0);

    const fallbackSlice =
      executed === 0
        ? [{ name: `待首次执行 (${untested} 条未测)`, value: Math.max(untested, 1), itemStyle: { color: '#94a3b8' } }]
        : [{ name: '当前无失败项', value: 1, itemStyle: { color: '#10b981' } }];

    return {
      tooltip: { trigger: 'item' },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      series: [
        {
          type: 'pie',
          radius: ['46%', '72%'],
          center: ['50%', '43%'],
          label: { show: false },
          data: items.length > 0 ? items : fallbackSlice,
        },
      ],
    };
  }, [data?.failureCategories, data?.stats?.executedTotal, data?.stats?.untested]);

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-muted-foreground">
        正在加载质量总览数据...
      </div>
    );
  }

  if (!projectKey || !versionName || !data || data.empty) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-xs text-muted-foreground">
          该项目暂无版本与测试数据，请先点击顶部「切出新版本」或通过 CLI 上报测试结果。
        </CardContent>
      </Card>
    );
  }

  const { stats, gate } = data;

  return (
    <div className="space-y-5">
      {/* Page Header & Quality Gate Banner */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight">质量总览大盘</h1>
            <Badge variant="outline" className="font-mono">
              {data.versionName}
            </Badge>
            <Badge variant={data.versionStatus === 'released' ? 'passed' : 'info'}>
              {data.versionStatus}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            基于该版本内各用例「最新有效执行结果（含 Partial Run 增量合并）」实时计算质量置信度。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to="/runs?tab=runners">
              <Play className="size-3.5" />
              触发本地测试
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link to="/matrix">查看多版本演进矩阵</Link>
          </Button>
          <Button size="sm" asChild>
            <Link to="/triage">
              <Bot className="size-3.5" />
              进入 AI 修复闭环
            </Link>
          </Button>
        </div>
      </div>

      {/* Multi-Environment Health Comparison Strip */}
      {data.environmentHealth && data.environmentHealth.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Globe2 className="size-3.5" />
              <span>多环境质量分布（点击卡片按环境筛选下方指标）</span>
            </div>
            {envFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setEnvFilter('all')}
                className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
              >
                重置为全部环境合并视图
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
            {data.environmentHealth.map((eh) => {
              const selected = envFilter === eh.envKey;
              return (
                <button
                  key={eh.envKey}
                  type="button"
                  onClick={() => setEnvFilter(selected ? 'all' : eh.envKey)}
                  className={cn(
                    'rounded-lg border p-3 text-left transition-all cursor-pointer',
                    selected
                      ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/30'
                      : 'border-border bg-card hover:border-primary/40',
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <EnvBadge envKey={eh.envKey} color={eh.color} />
                    <span
                      className={cn(
                        'font-mono text-sm font-bold tabular-nums',
                        eh.runCount === 0
                          ? 'text-muted-foreground'
                          : eh.failed > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400',
                      )}
                    >
                      {eh.runCount > 0 ? `${eh.passRate}%` : '--'}
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11px] font-medium truncate">{eh.label}</div>
                  <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] text-muted-foreground">
                    <span>
                      {eh.runCount > 0
                        ? `${eh.passed} 通过 / ${eh.failed} 失败`
                        : '尚未在此环境执行'}
                    </span>
                    <span>{eh.runCount} Run</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Release Quality Gate Banner */}
      <Card
        className={
          gate.passed
            ? 'border-emerald-500/30 bg-emerald-500/[0.04]'
            : 'border-rose-500/35 bg-rose-500/[0.04]'
        }
      >
        <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            {gate.passed ? (
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ShieldAlert className="mt-0.5 size-5 shrink-0 text-rose-600 dark:text-rose-400" />
            )}
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span>
                  发布质量门禁（{data.versionName}）：
                  {gate.passed ? '已通过，允许发布' : '存在阻断项，暂不建议发布'}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {gate.checks.map((chk) => (
                  <div
                    key={chk.name}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-[11px]"
                  >
                    {chk.passed ? (
                      <CheckCircle2 className="size-3.5 text-emerald-500" />
                    ) : (
                      <XCircle className="size-3.5 text-rose-500" />
                    )}
                    <span className="font-medium">{chk.name}:</span>
                    <span className="font-mono tabular-nums">{chk.actual}</span>
                    <span className="text-muted-foreground">({chk.threshold})</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <code className="shrink-0 rounded-md border border-border bg-card px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground">
            vibelens gate check --version {data.versionName}
          </code>
        </CardContent>
      </Card>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>最新有效通过率</CardDescription>
            <CardTitle
              className={`text-2xl font-bold tabular-nums ${
                stats.executedTotal === 0
                  ? 'text-muted-foreground'
                  : stats.overallPassRate >= 95
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {stats.executedTotal === 0 ? '待执行' : `${stats.overallPassRate}%`}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground tabular-nums">
            通过 {stats.passed} / 未测 {stats.untested} / 计划 {stats.plannedTotal}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription>P0 核心用例通过率</CardDescription>
            <CardTitle
              className={`text-2xl font-bold tabular-nums ${
                stats.p0PassRate === 100
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {stats.p0PassRate}%
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground tabular-nums">
            P0 通过 {stats.p0Passed} / 总计 {stats.p0Total}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription>当前未解决失败</CardDescription>
            <CardTitle
              className={`text-2xl font-bold tabular-nums ${
                stats.failed + stats.flaky > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-foreground'
              }`}
            >
              {stats.failed + stats.flaky}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground tabular-nums">
            失败 {stats.failed} · Flaky {stats.flaky} · 聚类 {data.topClusters.length} 组
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription>Stale 待复核用例</CardDescription>
            <CardTitle className="text-2xl font-bold tabular-nums text-violet-600 dark:text-violet-400">
              {stats.staleCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground">
            受版本代码迭代波及的存量用例
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription>执行轮次 / AI 修复记录</CardDescription>
            <CardTitle className="text-2xl font-bold tabular-nums">
              {stats.runCount} <span className="text-base font-normal text-muted-foreground">/</span>{' '}
              {data.fixAttemptCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground">
            本版本 Run 轮次与 AI 修复尝试数
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>跨版本与轮次通过率趋势</CardTitle>
            <CardDescription>追踪每个版本及内部修复循环（Round）的通过/失败走势</CardDescription>
          </CardHeader>
          <CardContent>
            <EChartBox option={trendOption} className="h-64 w-full" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>当前失败根因分类分布</CardTitle>
            <CardDescription>区分真实业务缺陷、用例过期与环境波动</CardDescription>
          </CardHeader>
          <CardContent>
            <EChartBox option={categoryOption} className="h-64 w-full" />
          </CardContent>
        </Card>
      </div>

      {/* Bottom Split: Active Failure Clusters + Recent Runs */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-1.5">
                <Sparkles className="size-4 text-rose-500" />
                待处理失败聚类（可直接生成 AI Fix Packet）
              </CardTitle>
              <CardDescription>相同报错指纹自动归组，避免满屏红字干扰判断</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/triage">
                全部诊断 <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {stats.executedTotal === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-muted/30 py-8 text-center text-xs text-muted-foreground">
                当前版本已规划 {stats.plannedTotal} 条用例，尚未上报测试执行结果（运行{' '}
                <code className="font-mono">vibelens ingest</code> 后自动分析）。
              </div>
            ) : data.topClusters.length === 0 ? (
              <div className="rounded-lg border border-dashed border-emerald-500/30 bg-emerald-500/5 py-8 text-center text-xs text-emerald-700 dark:text-emerald-400">
                当前版本无未解决失败聚类，表现优秀！
              </div>
            ) : (
              data.topClusters.map((c) => (
                <div
                  key={c.errorSignature}
                  className="rounded-lg border border-border p-3 transition-colors hover:bg-muted/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="failed">{c.affectedCount} 条用例受影响</Badge>
                      <TriageBadge status={c.triageStatus} />
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {c.errorSignature}
                      </span>
                    </div>
                    <Button variant="outline" size="sm" asChild>
                      <Link to={`/triage?cluster=${encodeURIComponent(c.errorSignature)}`}>
                        获取 Fix Packet
                      </Link>
                    </Button>
                  </div>
                  <p className="mt-1.5 line-clamp-2 font-mono text-xs text-foreground">
                    {c.sampleErrorMessage}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {c.affectedCases.map((ac) => (
                      <Badge key={ac.caseKey} variant="outline" className="font-mono text-[10px]">
                        {ac.caseKey} ({ac.priority})
                      </Badge>
                    ))}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>本版本最近执行记录</CardTitle>
              <CardDescription>支持全量回归（Full）与修复后局部重跑（Partial）</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/runs">
                执行中心 <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.recentRuns.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
                暂无执行记录，使用 <code className="font-mono">vibelens ingest</code> 上报首次执行。
              </div>
            ) : (
              data.recentRuns.map((run) => (
                <Link
                  key={run.id}
                  to={`/runs?runId=${run.id}`}
                  className="flex items-center justify-between rounded-lg border border-border p-3 transition-colors hover:bg-muted/40"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold">Round #{run.roundNo}</span>
                      <Badge variant={run.runType === 'partial' ? 'info' : 'outline'}>
                        {run.runType === 'partial' ? '局部重跑' : '全量执行'}
                      </Badge>
                      <Badge variant="muted">{run.framework}</Badge>
                      {run.gitCommit && (
                        <span className="inline-flex items-center gap-0.5 font-mono text-[11px] text-muted-foreground">
                          <GitCommitHorizontal className="size-3" />
                          {run.gitCommit.slice(0, 7)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-muted-foreground tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" />
                        {formatDateTime(run.startedAt)}
                      </span>
                      <span>耗时 {formatDuration(run.summary.durationMs)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 tabular-nums">
                    <Badge variant="passed">{run.summary.passed} 通过</Badge>
                    {run.summary.failed > 0 && (
                      <Badge variant="failed">
                        <AlertCircle className="size-3" />
                        {run.summary.failed} 失败
                      </Badge>
                    )}
                    <span className="w-11 text-right font-mono text-xs font-semibold">
                      {run.summary.passRate}%
                    </span>
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
