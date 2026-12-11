import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Pencil,
  Play,
  Plus,
  SearchCode,
  Square,
  Terminal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  SCHEDULE_PRESETS,
  type DetectedRunnerSuggestionDTO,
  type ProjectEnvironmentDTO,
  type RunnerExecutionDTO,
  type RunnerFramework,
  type RunType,
  type TestRunnerProfileDTO,
} from '@vibelens/shared';
import { api } from '@/lib/api';
import { cn, formatDateTime, formatDuration } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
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
import { EnvBadge } from '@/components/biz/EnvBadge';

export function LiveExecutionTerminal({
  executionId,
  environments,
  onClose,
  onOpenRun,
}: {
  executionId: number;
  environments: ProjectEnvironmentDTO[];
  onClose: () => void;
  onOpenRun?: (runId: number) => void;
}) {
  const qc = useQueryClient();
  const preRef = useRef<HTMLPreElement | null>(null);

  const { data: exec } = useQuery({
    queryKey: ['runner-execution', executionId],
    queryFn: () => api.getRunnerExecution(executionId),
    refetchInterval: (query) => (query.state.data?.status === 'running' ? 900 : false),
  });

  const cancelMutation = useMutation({
    mutationFn: () => api.cancelRunnerExecution(executionId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['runner-execution', executionId] });
      qc.invalidateQueries({ queryKey: ['runner-executions'] });
    },
  });

  useEffect(() => {
    if (preRef.current) {
      preRef.current.scrollTop = preRef.current.scrollHeight;
    }
  }, [exec?.logText]);

  useEffect(() => {
    if (exec && exec.status !== 'running' && exec.ingestedRunId) {
      qc.invalidateQueries({ queryKey: ['runs'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['env-health'] });
    }
  }, [exec?.status, exec?.ingestedRunId, qc]);

  if (!exec) return null;

  const isRunning = exec.status === 'running';

  return (
    <Card className="border-primary/40 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {isRunning ? (
            <Loader2 className="size-4 animate-spin text-sky-500 shrink-0" />
          ) : exec.status === 'completed' ? (
            <CheckCircle2 className="size-4 text-emerald-500 shrink-0" />
          ) : (
            <XCircle className="size-4 text-rose-500 shrink-0" />
          )}
          <span className="text-xs font-semibold truncate">{exec.runnerName}</span>
          <EnvBadge envKey={exec.environment} environments={environments} />
          <Badge variant="outline" className="font-mono text-[10px]">
            {exec.versionName || '未绑定版本'} · {exec.runType}
          </Badge>
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
            {isRunning ? '执行中...' : `耗时 ${formatDuration(exec.durationMs)}`}
            {exec.exitCode != null ? ` · Exit ${exec.exitCode}` : ''}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {exec.ingestedRunId && onOpenRun && (
            <Button
              size="sm"
              variant="default"
              className="h-7 text-[11px]"
              onClick={() => onOpenRun(exec.ingestedRunId!)}
            >
              <ExternalLink className="size-3" />
              查看已入库证据 ({exec.ingestedCount} 条)
            </Button>
          )}
          {isRunning && (
            <Button
              size="sm"
              variant="destructive"
              className="h-7 text-[11px]"
              disabled={cancelMutation.isPending}
              onClick={() => cancelMutation.mutate()}
            >
              <Square className="size-3" />
              停止执行
            </Button>
          )}
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onClose}>
            <X className="size-3.5" />
          </Button>
        </div>
      </div>

      <pre
        ref={preRef}
        className="max-h-72 overflow-auto bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200 whitespace-pre-wrap"
      >
        {exec.logText || '等待本地测试输出...'}
      </pre>
    </Card>
  );
}

export function RunnerProfilesManager({
  projectKey,
  versionName,
  environments,
  runners,
  executions,
  onTriggered,
  onSelectExecution,
  onOpenRun,
}: {
  projectKey: string;
  versionName: string;
  environments: ProjectEnvironmentDTO[];
  runners: TestRunnerProfileDTO[];
  executions: RunnerExecutionDTO[];
  onTriggered: (exec: RunnerExecutionDTO) => void;
  onSelectExecution: (execId: number) => void;
  onOpenRun: (runId: number) => void;
}) {
  const qc = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [detected, setDetected] = useState<{
    repoPath: string;
    exists: boolean;
    suggestions: DetectedRunnerSuggestionDTO[];
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Form state
  const [runnerKey, setRunnerKey] = useState('');
  const [name, setName] = useState('');
  const [command, setCommand] = useState('');
  const [rerunCommand, setRerunCommand] = useState('');
  const [cwd, setCwd] = useState('');
  const [framework, setFramework] = useState<RunnerFramework>('auto');
  const [reportPath, setReportPath] = useState('');
  const [defaultEnv, setDefaultEnv] = useState('local');
  const [defaultRunType, setDefaultRunType] = useState<RunType>('full');
  const [timeoutSec, setTimeoutSec] = useState(300);
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduleSpec, setScheduleSpec] = useState('');

  const openCreate = () => {
    setRunnerKey('');
    setName('');
    setCommand('');
    setRerunCommand('');
    setCwd('');
    setFramework('auto');
    setReportPath('');
    setDefaultEnv(environments.find((e) => e.isDefault)?.envKey ?? 'local');
    setDefaultRunType('full');
    setTimeoutSec(300);
    setScheduleEnabled(false);
    setScheduleSpec('');
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (r: TestRunnerProfileDTO) => {
    setRunnerKey(r.runnerKey);
    setName(r.name);
    setCommand(r.command);
    setRerunCommand(r.rerunCommand);
    setCwd(r.cwd);
    setFramework(r.framework);
    setReportPath(r.reportPath);
    setDefaultEnv(r.defaultEnv);
    setDefaultRunType(r.defaultRunType);
    setTimeoutSec(r.timeoutSec);
    setScheduleEnabled(r.scheduleEnabled);
    setScheduleSpec(r.scheduleSpec);
    setFormError(null);
    setDialogOpen(true);
  };

  const detectMutation = useMutation({
    mutationFn: () => api.detectRunners(projectKey),
    onSuccess: (res) => setDetected(res),
  });

  const upsertMutation = useMutation({
    mutationFn: (payload?: {
      runnerKey: string;
      name: string;
      command: string;
      rerunCommand?: string;
      cwd?: string;
      framework?: RunnerFramework;
      reportPath?: string;
      defaultEnv?: string;
      defaultRunType?: RunType;
      timeoutSec?: number;
      scheduleEnabled?: boolean;
      scheduleSpec?: string;
    }) =>
      api.upsertRunner(
        projectKey,
        payload ?? {
          runnerKey: runnerKey.trim().toLowerCase(),
          name: name.trim(),
          command: command.trim(),
          rerunCommand: rerunCommand.trim(),
          cwd: cwd.trim(),
          framework,
          reportPath: reportPath.trim(),
          defaultEnv,
          defaultRunType,
          timeoutSec,
          scheduleEnabled: Boolean(scheduleEnabled && scheduleSpec),
          scheduleSpec,
        },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['runners', projectKey] });
      setDialogOpen(false);
      setFormError(null);
    },
    onError: (err) => setFormError((err as Error).message || '保存执行器失败'),
  });

  const deleteMutation = useMutation({
    mutationFn: (key: string) => api.deleteRunner(projectKey, key),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['runners', projectKey] }),
  });

  const triggerMutation = useMutation({
    mutationFn: (r: TestRunnerProfileDTO) =>
      api.triggerRunner(projectKey, {
        runnerKey: r.runnerKey,
        versionName: versionName || undefined,
        environment: r.defaultEnv,
        runType: r.defaultRunType,
        triggerSource: 'ui',
      }),
    onSuccess: (exec) => {
      qc.invalidateQueries({ queryKey: ['runner-executions', projectKey] });
      onTriggered(exec);
    },
  });

  return (
    <div className="space-y-4">
      {/* Toolbar & Auto-Detect */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-1.5">
              <Terminal className="size-4 text-primary" />
              本地测试执行器与定时回归计划
            </CardTitle>
            <CardDescription>
              登记项目本地测试命令后，即可在页面一键触发执行或开启进程内定时自动回归，并自动注入目标环境的{' '}
              <code className="font-mono">VIBELENS_ENV / BASE_URL</code> 与自定义变量。
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={detectMutation.isPending}
              onClick={() => detectMutation.mutate()}
            >
              {detectMutation.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <SearchCode className="size-3.5" />
              )}
              自动探测项目脚本
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus className="size-3.5" />
              新增执行器
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Auto-detected recommendations */}
          {detected && (
            <div className="rounded-lg border border-sky-500/35 bg-sky-500/[0.05] p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sky-800 dark:text-sky-300">
                  {detected.exists
                    ? `已扫描仓库 ${detected.repoPath}（发现 ${detected.suggestions.length} 个推荐执行器）`
                    : `未找到项目仓库路径（${detected.repoPath || '未配置 repoPath'}），请手动新增执行器`}
                </span>
                <button
                  type="button"
                  onClick={() => setDetected(null)}
                  className="text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              {detected.suggestions.length > 0 && (
                <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                  {detected.suggestions.map((sug) => {
                    const alreadyAdded = runners.some((r) => r.runnerKey === sug.runnerKey);
                    return (
                      <div
                        key={sug.runnerKey}
                        className="rounded-md border border-border bg-background p-2.5 flex flex-col justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold">{sug.name}</span>
                            <Badge variant="muted" className="text-[10px]">
                              {sug.framework}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {sug.description}
                          </p>
                          <code className="mt-1 block truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                            {sug.command}
                          </code>
                        </div>
                        <Button
                          size="sm"
                          variant={alreadyAdded ? 'outline' : 'default'}
                          className="h-7 text-[11px]"
                          disabled={alreadyAdded || upsertMutation.isPending}
                          onClick={() =>
                            upsertMutation.mutate({
                              runnerKey: sug.runnerKey,
                              name: sug.name,
                              command: sug.command,
                              rerunCommand: sug.rerunCommand,
                              cwd: sug.cwd || '',
                              framework: sug.framework,
                              reportPath: sug.reportPath,
                              defaultEnv: 'local',
                              defaultRunType: 'full',
                            })
                          }
                        >
                          {alreadyAdded ? '已导入' : '一键导入执行器'}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Runner Cards */}
          {runners.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border py-10 text-center space-y-2 text-xs text-muted-foreground">
              <Terminal className="mx-auto size-6 opacity-40" />
              <div>当前项目尚未配置本地测试执行器</div>
              <p className="text-[11px]">
                点击右上角「自动探测项目脚本」快速导入 Vitest / Playwright，或点击「新增执行器」自定义任意测试命令。
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {runners.map((r) => {
                const schedLabel =
                  SCHEDULE_PRESETS.find((p) => p.spec === r.scheduleSpec)?.label ||
                  r.scheduleSpec;
                return (
                  <div
                    key={r.id}
                    className="rounded-lg border border-border bg-card p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold">{r.name}</span>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            {r.runnerKey}
                          </Badge>
                          <Badge variant="muted" className="text-[10px]">
                            {r.framework}
                          </Badge>
                          <EnvBadge envKey={r.defaultEnv} environments={environments} />
                        </div>
                        <code className="mt-1.5 block truncate rounded bg-muted/70 px-2 py-1 font-mono text-[11px] text-foreground">
                          {r.command}
                        </code>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/70 text-[11px]">
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Switch
                          checked={r.scheduleEnabled}
                          onCheckedChange={(checked) =>
                            upsertMutation.mutate({
                              runnerKey: r.runnerKey,
                              name: r.name,
                              command: r.command,
                              rerunCommand: r.rerunCommand,
                              cwd: r.cwd,
                              framework: r.framework,
                              reportPath: r.reportPath,
                              defaultEnv: r.defaultEnv,
                              defaultRunType: r.defaultRunType,
                              timeoutSec: r.timeoutSec,
                              scheduleEnabled: checked,
                              scheduleSpec: r.scheduleSpec || 'every:1h',
                            })
                          }
                        />
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3" />
                          {r.scheduleEnabled
                            ? `${schedLabel}${r.nextRunAt ? ` · 下次 ${formatDateTime(r.nextRunAt)}` : ''}`
                            : '定时回归已关闭'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          className="h-7 text-[11px]"
                          disabled={triggerMutation.isPending}
                          onClick={() => triggerMutation.mutate(r)}
                        >
                          <Play className="size-3" />
                          立即执行
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7"
                          title="编辑执行器与定时策略"
                          onClick={() => openEdit(r)}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-rose-600"
                          title="删除执行器"
                          onClick={() => deleteMutation.mutate(r.runnerKey)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent Local Execution History */}
      <Card>
        <CardHeader>
          <CardTitle>近期本地触发与定时回归记录 ({executions.length})</CardTitle>
          <CardDescription>点击任意记录可在上方实时终端回看完整控制台输出与关联测试 Run</CardDescription>
        </CardHeader>
        <CardContent>
          {executions.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
              暂无平台内本地触发的执行记录
            </div>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border overflow-hidden">
              {executions.map((ex) => (
                <div
                  key={ex.id}
                  onClick={() => onSelectExecution(ex.id)}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-muted/35 cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {ex.status === 'running' ? (
                      <Loader2 className="size-3.5 animate-spin text-sky-500 shrink-0" />
                    ) : ex.status === 'completed' ? (
                      <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0" />
                    ) : (
                      <XCircle className="size-3.5 text-rose-500 shrink-0" />
                    )}
                    <span className="font-semibold">{ex.runnerName}</span>
                    <EnvBadge envKey={ex.environment} environments={environments} />
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {ex.versionName || '-'}
                    </Badge>
                    <Badge variant="muted" className="text-[10px]">
                      {ex.triggerSource === 'schedule'
                        ? '定时触发'
                        : ex.triggerSource === 'rerun_failed'
                          ? '失败重跑'
                          : '手动触发'}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2.5 text-[11px] text-muted-foreground font-mono">
                    {ex.ingestedRunId && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenRun(ex.ingestedRunId!);
                        }}
                        className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20 cursor-pointer"
                      >
                        已入库 {ex.ingestedCount} 条 →
                      </button>
                    )}
                    <span>{formatDuration(ex.durationMs)}</span>
                    <span>{formatDateTime(ex.startedAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create/Edit Runner Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{runnerKey ? '编辑本地测试执行器' : '新增本地测试执行器'}</DialogTitle>
            <DialogDescription>
              支持任意本地测试命令（Vitest / Playwright / Pytest / 自定义脚本），执行完成后自动解析报告入库。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="font-medium">执行器标识 (runnerKey)</label>
                <Input
                  className="font-mono"
                  placeholder="例如: vitest-unit / playwright-e2e"
                  value={runnerKey}
                  onChange={(e) => setRunnerKey(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">显示名称</label>
                <Input
                  placeholder="例如: Vitest 单元测试"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-medium">执行命令</label>
              <Input
                className="font-mono"
                placeholder="例如: npx vitest run --reporter=json --outputFile=vitest-report.json"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <label className="font-medium">
                失败用例局部重跑命令模板（可选，支持 <code className="font-mono">{'{{files}}'}</code> /{' '}
                <code className="font-mono">{'{{titles}}'}</code>）
              </label>
              <Input
                className="font-mono"
                placeholder='例如: npx playwright test -g "{{titles}}" --reporter=json > playwright-report.json'
                value={rerunCommand}
                onChange={(e) => setRerunCommand(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="font-medium">报告解析格式</label>
                <Select value={framework} onValueChange={(v) => setFramework(v as RunnerFramework)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">自动识别 (Auto)</SelectItem>
                    <SelectItem value="vitest">Vitest / Jest JSON</SelectItem>
                    <SelectItem value="playwright">Playwright JSON (含截图/动图)</SelectItem>
                    <SelectItem value="junit">JUnit XML (Pytest / Maven)</SelectItem>
                    <SelectItem value="generic">Generic JSON</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="font-medium">报告文件路径（留空则自动探测）</label>
                <Input
                  className="font-mono"
                  placeholder="例如: vitest-report.json"
                  value={reportPath}
                  onChange={(e) => setReportPath(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="font-medium">默认目标环境</label>
                <Select value={defaultEnv} onValueChange={setDefaultEnv}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {environments.map((env) => (
                      <SelectItem key={env.envKey} value={env.envKey}>
                        {env.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="font-medium">执行模式</label>
                <Select value={defaultRunType} onValueChange={(v) => setDefaultRunType(v as RunType)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="full">全量回归 (Full)</SelectItem>
                    <SelectItem value="partial">局部增量 (Partial)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="font-medium">超时时间（秒）</label>
                <Input
                  type="number"
                  min={10}
                  max={3600}
                  value={timeoutSec}
                  onChange={(e) => setTimeoutSec(Number(e.target.value) || 300)}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-medium">工作目录（留空则使用项目仓库路径）</label>
              <Input
                className="font-mono"
                placeholder="默认自动读取项目 repoPath"
                value={cwd}
                onChange={(e) => setCwd(e.target.value)}
              />
            </div>

            <div className="rounded-lg border border-border bg-muted/25 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold">开启定时自动回归计划</div>
                  <p className="text-[11px] text-muted-foreground">
                    VibeLens 本地服务在后台按周期自动触发本执行器并入库结果
                  </p>
                </div>
                <Switch
                  checked={scheduleEnabled}
                  onCheckedChange={(checked) => {
                    setScheduleEnabled(checked);
                    if (checked && !scheduleSpec) setScheduleSpec('every:1h');
                  }}
                />
              </div>
              {scheduleEnabled && (
                <Select value={scheduleSpec || 'every:1h'} onValueChange={setScheduleSpec}>
                  <SelectTrigger className="w-full bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SCHEDULE_PRESETS.filter((p) => p.spec).map((p) => (
                      <SelectItem key={p.spec} value={p.spec}>
                        {p.label} ({p.spec})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {formError && (
              <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-700 dark:text-rose-300">
                {formError}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              取消
            </Button>
            <Button
              disabled={!runnerKey.trim() || !name.trim() || !command.trim() || upsertMutation.isPending}
              onClick={() => upsertMutation.mutate(undefined)}
            >
              {upsertMutation.isPending ? '保存中...' : '保存执行器'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
