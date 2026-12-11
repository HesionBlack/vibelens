import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Rocket,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { api } from '@/lib/api';
import { cn, copyText } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

export function ReleasePage() {
  const qc = useQueryClient();
  const { projectKey, versionName } = useWorkspace();

  const [notes, setNotes] = useState('');
  const [copiedMd, setCopiedMd] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const { data: report, isLoading } = useQuery({
    queryKey: ['release-report', projectKey, versionName],
    queryFn: () => api.getReleaseReport(projectKey, versionName || undefined),
    enabled: Boolean(projectKey && versionName),
  });

  useEffect(() => {
    if (report) {
      setNotes(report.releaseNotes || '');
    }
  }, [report?.versionName, report?.releaseNotes]);

  const releaseMutation = useMutation({
    mutationFn: (status: 'released' | 'testing') =>
      api.updateVersionStatus(projectKey, versionName, status, notes),
    onSuccess: (_, status) => {
      qc.invalidateQueries();
      setToast(status === 'released' ? `版本 ${versionName} 已正式验收发布！` : '版本说明已保存');
      setTimeout(() => setToast(null), 3500);
    },
  });

  const handleCopyMarkdown = async () => {
    if (!report) return;
    await copyText(report.markdown);
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 1800);
  };

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-muted-foreground">
        正在汇总人类可读版本交付验收报告...
      </div>
    );
  }

  if (!report) {
    return (
      <Card>
        <CardContent className="py-16 text-center text-xs text-muted-foreground">
          请先在顶部选择一个项目和迭代版本。
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5 max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight">发布与人类验收中心</h1>
            <Badge variant="info" className="font-mono">
              {report.versionName}
            </Badge>
            <Badge variant={report.versionStatus === 'released' ? 'passed' : 'outline'}>
              {report.versionStatus === 'released' ? '已正式发布' : '待验收发布'}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            一页看懂当前版本「做了什么、测得怎么样、有没有阻塞、能不能发」，支持一键导出面向团队/客户的交付验收报告。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {toast && (
            <Badge variant="passed" className="px-2.5 py-1 text-xs">
              <Check className="size-3.5" />
              {toast}
            </Badge>
          )}
          <Button size="sm" variant="outline" onClick={handleCopyMarkdown}>
            {copiedMd ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
            {copiedMd ? '已复制验收报告' : '复制 Markdown 验收报告'}
          </Button>
          {report.versionStatus !== 'released' && (
            <Button
              size="sm"
              onClick={() => releaseMutation.mutate('released')}
              disabled={releaseMutation.isPending}
            >
              <Rocket className="size-3.5" />
              确认验收并正式发布
            </Button>
          )}
        </div>
      </div>

      {/* Release Readiness Banner */}
      <div
        className={cn(
          'flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4',
          report.readyToRelease
            ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
            : 'border-amber-500/40 bg-amber-500/[0.06]',
        )}
      >
        <div className="flex items-start gap-3">
          {report.readyToRelease ? (
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
          )}
          <div className="space-y-1">
            <div className="text-sm font-semibold">
              {report.readyToRelease
                ? `版本 ${report.versionName} 已满足全部交付条件（Ready to Release）`
                : `版本 ${report.versionName} 仍有 ${report.blockers.length} 项发布前阻塞项`}
            </div>
            {report.blockers.length > 0 ? (
              <ul className="space-y-1 text-xs text-muted-foreground">
                {report.blockers.map((b, i) => (
                  <li key={i} className="flex items-center gap-1.5">
                    <AlertTriangle className="size-3.5 shrink-0 text-amber-500" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">
                所有核心任务已完成、无待拍板决策、测试质量门禁全部通过，可放心点击右上角正式发布。
              </p>
            )}
          </div>
        </div>
        {!report.readyToRelease && (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link to="/tasks">处理任务/决策</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link to="/quality">查看测试门禁</Link>
            </Button>
          </div>
        )}
      </div>

      {/* 4 Clear Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>生命周期阶段</CardDescription>
            <CardTitle className="text-2xl font-mono tabular-nums">
              {report.stagesCompleted}/{report.stagesTotal}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground">已完成阶段数</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>开发任务交付率</CardDescription>
            <CardTitle className="text-2xl font-mono tabular-nums">
              {report.taskStats.total > 0 ? `${report.taskStats.completionRate}%` : '—'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground">
            已完成 {report.taskStats.done}/{report.taskStats.total} 条任务
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>测试质量门禁</CardDescription>
            <CardTitle className="text-2xl font-mono tabular-nums">
              {report.gate.passed ? 'PASS' : 'BLOCK'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground">
            总通过率 {report.gate.metrics.overallPassRate}% · P0 {report.gate.metrics.p0PassRate}%
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1">
            <CardDescription>关键决策拍板</CardDescription>
            <CardTitle className="text-2xl font-mono tabular-nums">
              {report.decisionStats.pending === 0 ? '已清零' : `${report.decisionStats.pending} 待拍`}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground">
            已批准 {report.decisionStats.approved} 项决策
          </CardContent>
        </Card>
      </div>

      {/* Module Delivery Matrix */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>功能模块交付对照表</CardTitle>
          <CardDescription>
            逐模块核对任务完成情况、测试通过率与防幻觉需求锚定率
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                  <th className="px-4 py-2.5 text-left font-semibold">功能模块</th>
                  <th className="px-3 py-2.5 text-center font-semibold">开发任务</th>
                  <th className="px-3 py-2.5 text-center font-semibold">测试通过 / 总数</th>
                  <th className="px-3 py-2.5 text-center font-semibold">通过率</th>
                  <th className="px-3 py-2.5 text-center font-semibold">方法论覆盖</th>
                  <th className="px-3 py-2.5 text-center font-semibold">需求锚定</th>
                  <th className="px-3 py-2.5 text-center font-semibold">交付状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {report.moduleDelivery.map((m) => (
                  <tr key={m.featureKey} className="hover:bg-muted/30">
                    <td className="px-4 py-2.5">
                      <Link
                        to={`/cases?feature=${encodeURIComponent(m.featureKey)}`}
                        className="font-medium text-foreground hover:text-primary inline-flex items-center gap-1"
                      >
                        <span>{m.featureName}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          ({m.featureKey})
                        </span>
                        <ArrowRight className="size-3 opacity-60" />
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono tabular-nums">
                      {m.tasksDone}/{m.tasksTotal}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono tabular-nums">
                      {m.casesPassed}/{m.casesTotal}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono tabular-nums">
                      {m.passRate !== null ? `${m.passRate}%` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono tabular-nums">
                      {m.coverageRate}%
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono tabular-nums">
                      {m.groundedRate}%
                    </td>
                    <td className="px-3 py-2.5 text-center">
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Bottom 2-Column: Release Notes Editor + Auto-generated Markdown Walkthrough */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5">
              <FileText className="size-4 text-primary" />
              版本发布说明（Release Notes）
            </CardTitle>
            <CardDescription>面向团队或用户的人话更新摘要</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              rows={9}
              className="text-xs leading-relaxed"
              placeholder="简明列出本版本新增功能、关键修复与体验变化..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <div className="flex items-center justify-end gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  releaseMutation.mutate(
                    report.versionStatus === 'released' ? 'released' : 'testing',
                  )
                }
                disabled={releaseMutation.isPending}
              >
                保存说明
              </Button>
              {report.versionStatus !== 'released' && (
                <Button
                  size="sm"
                  onClick={() => releaseMutation.mutate('released')}
                  disabled={releaseMutation.isPending}
                >
                  <CheckCircle2 className="size-3.5" />
                  验收并发布 {report.versionName}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
            <div>
              <CardTitle>一页式交付验收报告预览（Markdown）</CardTitle>
              <CardDescription>自动聚合 6 阶段进度、模块矩阵、质量门禁与已拍板决策</CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={handleCopyMarkdown}>
              {copiedMd ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
              {copiedMd ? '已复制' : '复制全文'}
            </Button>
          </CardHeader>
          <CardContent>
            <pre className="max-h-72 overflow-auto rounded-lg border border-border bg-muted/40 p-3.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap">
              {report.markdown}
            </pre>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
