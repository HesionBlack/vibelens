import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeftRight, CheckCircle2, Clock, Minus, XCircle } from 'lucide-react';
import type { MatrixCellDTO } from '@testlens/shared';
import { useWorkspace } from '@/context/WorkspaceContext';
import { api } from '@/lib/api';
import { cn, formatDuration } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PriorityBadge, ResultStatusBadge, ScopeRoleBadge } from '@/components/biz/StatusBadge';
import { EvidenceDrawer } from '@/components/biz/EvidenceDrawer';

export function MatrixPage() {
  const { projectKey, versions } = useWorkspace();
  const [selectedResultId, setSelectedResultId] = useState<number | null>(null);
  const [compareFrom, setCompareFrom] = useState<string>('');
  const [compareTo, setCompareTo] = useState<string>('');

  const { data: matrix, isLoading } = useQuery({
    queryKey: ['matrix', projectKey],
    queryFn: () => api.getMatrix(projectKey),
    enabled: Boolean(projectKey),
  });

  const resolvedFrom = compareFrom || (versions.length >= 2 ? versions[versions.length - 2].versionName : '');
  const resolvedTo = compareTo || (versions.length >= 1 ? versions[versions.length - 1].versionName : '');

  const { data: versionDiff } = useQuery({
    queryKey: ['version-diff', projectKey, resolvedFrom, resolvedTo],
    queryFn: () => api.getVersionDiff(projectKey, resolvedFrom, resolvedTo),
    enabled: Boolean(projectKey && resolvedFrom && resolvedTo && resolvedFrom !== resolvedTo),
  });

  const groupedRows = useMemo(() => {
    if (!matrix) return [];
    const map = new Map<string, { featureKey: string; featureName: string; rows: typeof matrix.rows }>();
    for (const r of matrix.rows) {
      if (!map.has(r.featureKey)) {
        map.set(r.featureKey, { featureKey: r.featureKey, featureName: r.featureName, rows: [] });
      }
      map.get(r.featureKey)!.rows.push(r);
    }
    return Array.from(map.values());
  }, [matrix]);

  const renderCell = (cell: MatrixCellDTO) => {
    if (cell.status === 'not_in_plan') {
      return (
        <div className="flex h-12 items-center justify-center rounded-md bg-muted/30 text-muted-foreground/50">
          <Minus className="size-3.5" />
        </div>
      );
    }
    if (cell.scopeRole === 'deprecated') {
      return (
        <div className="flex h-12 flex-col items-center justify-center rounded-md border border-dashed border-border bg-muted/40 text-[10px] text-muted-foreground">
          <span>已废弃</span>
          {cell.caseVersionNo && <span className="font-mono">@v{cell.caseVersionNo}</span>}
        </div>
      );
    }

    const styles: Record<string, string> = {
      passed:
        'border-emerald-500/35 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20',
      failed:
        'border-rose-500/45 bg-rose-500/15 text-rose-800 dark:text-rose-300 hover:bg-rose-500/25',
      flaky:
        'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300 hover:bg-amber-500/25',
      skipped: 'border-border bg-muted/60 text-muted-foreground',
      blocked: 'border-rose-500/35 bg-rose-500/10 text-rose-700',
      untested: 'border-dashed border-border bg-background text-muted-foreground',
    };

    const roleTag: Record<string, string> = {
      added: '新',
      modified: '改',
      regression: '回',
    };

    return (
      <button
        type="button"
        disabled={!cell.resultId}
        onClick={() => cell.resultId && setSelectedResultId(cell.resultId)}
        className={cn(
          'flex h-12 w-full flex-col items-center justify-center rounded-md border px-1.5 text-[11px] transition-colors',
          styles[cell.status] || styles.untested,
          cell.resultId ? 'cursor-pointer' : 'cursor-default',
        )}
        title={
          cell.resultId
            ? `${cell.versionName} Round #${cell.roundNo} · 快照 @v${cell.caseVersionNo} · 耗时 ${formatDuration(cell.durationMs)}（点击查看证据）`
            : `${cell.versionName} 未执行`
        }
      >
        <div className="flex items-center gap-1 font-medium">
          {cell.status === 'passed' && <CheckCircle2 className="size-3.5" />}
          {cell.status === 'failed' && <XCircle className="size-3.5" />}
          {cell.status === 'flaky' && <AlertTriangle className="size-3.5" />}
          {cell.status === 'untested' && <Clock className="size-3.5 opacity-60" />}
          <span className="font-mono text-[11px]">@v{cell.caseVersionNo ?? 1}</span>
          {cell.scopeRole && roleTag[cell.scopeRole] && (
            <span className="rounded bg-black/10 px-1 text-[9px] dark:bg-white/15">
              {roleTag[cell.scopeRole]}
            </span>
          )}
        </div>
        <div className="mt-0.5 text-[10px] opacity-80 tabular-nums">
          {cell.roundNo ? `R#${cell.roundNo} · ${formatDuration(cell.durationMs)}` : '待执行'}
        </div>
      </button>
    );
  };

  if (isLoading || !matrix) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-muted-foreground">
        正在构建多版本功能演进矩阵...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">多版本功能演进矩阵（Feature × Version）</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            横向追踪同一功能在所有迭代版本中的用例快照演进（@v1→@v2）、角色变化（新/改/回/废弃）与回归状态。点击任意已执行格子可下钻查看当时证据链。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <Badge variant="passed">绿 = 通过</Badge>
          <Badge variant="failed">红 = 失败/回归</Badge>
          <Badge variant="stale">改 = 快照升级</Badge>
          <Badge variant="info">新 = 版本新增</Badge>
          <Badge variant="outline">回 = 回归基线</Badge>
        </div>
      </div>

      {/* Matrix Table Card */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="sticky left-0 z-10 min-w-[340px] bg-muted/95 px-4 py-3 text-left font-semibold backdrop-blur-xs">
                    功能模块 / 用例标识
                  </th>
                  {matrix.versions.map((v) => (
                    <th key={v.id} className="min-w-[132px] px-2 py-3 text-center font-semibold">
                      <div className="flex flex-col items-center gap-1">
                        <span className="font-mono text-xs">{v.versionName}</span>
                        <Badge variant={v.status === 'released' ? 'passed' : 'info'} className="text-[10px]">
                          {v.status}
                        </Badge>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groupedRows.map((group) => (
                  <>
                    <tr key={`grp-${group.featureKey}`} className="border-b border-border bg-muted/30">
                      <td
                        colSpan={matrix.versions.length + 1}
                        className="px-4 py-2 text-xs font-semibold text-foreground"
                      >
                        <span className="font-mono text-muted-foreground mr-2">{group.featureKey}</span>
                        {group.featureName}
                        <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                          ({group.rows.length} 条用例)
                        </span>
                      </td>
                    </tr>
                    {group.rows.map((row) => (
                      <tr
                        key={row.caseId}
                        className="border-b border-border/70 transition-colors hover:bg-muted/20"
                      >
                        <td className="sticky left-0 z-10 bg-card px-4 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold text-foreground">
                              {row.caseKey}
                            </span>
                            <PriorityBadge priority={row.priority} />
                            <Badge variant="muted" className="text-[10px]">
                              {row.caseType}
                            </Badge>
                            {row.isStale && <Badge variant="stale">Stale 待复核</Badge>}
                          </div>
                          <div className="mt-1 line-clamp-1 text-xs text-muted-foreground" title={row.title}>
                            {row.title}
                          </div>
                        </td>
                        {row.cells.map((cell) => (
                          <td key={`${row.caseId}-${cell.versionId}`} className="p-1.5">
                            {renderCell(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Cross-Version Diff Comparator */}
      {versions.length >= 2 && (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ArrowLeftRight className="size-4" />
                跨版本回归对比（Version Diff）
              </CardTitle>
              <CardDescription>
                自动识别相对上一版本的「新增回归（原通过现失败）」「已修复」「新增用例」与「下线废弃」
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Select value={resolvedFrom} onValueChange={setCompareFrom}>
                <SelectTrigger className="w-32 font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {versions.map((v) => (
                    <SelectItem key={v.versionName} value={v.versionName}>
                      {v.versionName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-xs text-muted-foreground">→</span>
              <Select value={resolvedTo} onValueChange={setCompareTo}>
                <SelectTrigger className="w-32 font-mono">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {versions.map((v) => (
                    <SelectItem key={v.versionName} value={v.versionName}>
                      {v.versionName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>

          {versionDiff && (
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Badge variant="failed">新增回归: {versionDiff.summary.regression}</Badge>
                <Badge variant="passed">已修复: {versionDiff.summary.fixed}</Badge>
                <Badge variant="info">新增用例: {versionDiff.summary.added}</Badge>
                <Badge variant="muted">下线/废弃: {versionDiff.summary.removed}</Badge>
                <Badge variant="flaky">持续失败: {versionDiff.summary.stillFailing}</Badge>
              </div>
              <div className="divide-y divide-border rounded-lg border border-border">
                {versionDiff.entries
                  .filter((e) => e.changeType !== 'still_passing')
                  .map((entry) => (
                    <div
                      key={entry.caseKey}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold">{entry.caseKey}</span>
                        <PriorityBadge priority={entry.priority} />
                        <span>{entry.title}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <ResultStatusBadge status={entry.beforeStatus} />
                        {entry.beforeVersionNo && (
                          <span className="font-mono text-[10px] text-muted-foreground">
                            @v{entry.beforeVersionNo}
                          </span>
                        )}
                        <span className="text-muted-foreground">→</span>
                        <ResultStatusBadge status={entry.afterStatus} />
                        {entry.afterVersionNo && (
                          <span className="font-mono text-[10px] text-muted-foreground">
                            @v{entry.afterVersionNo}
                          </span>
                        )}
                        <ScopeRoleBadge
                          role={
                            entry.changeType === 'added'
                              ? 'added'
                              : entry.changeType === 'removed'
                                ? 'deprecated'
                                : undefined
                          }
                        />
                        {entry.afterResultId && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedResultId(entry.afterResultId!)}
                          >
                            证据
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </CardContent>
          )}
        </Card>
      )}

      <EvidenceDrawer
        resultId={selectedResultId}
        onClose={() => setSelectedResultId(null)}
      />
    </div>
  );
}
