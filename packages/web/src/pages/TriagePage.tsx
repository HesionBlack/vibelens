import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  Check,
  Copy,
  GitCommitHorizontal,
  Play,
  ShieldAlert,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { TriageStatus } from '@vibelens/shared';
import { useWorkspace } from '@/context/WorkspaceContext';
import { api } from '@/lib/api';
import { cn, copyText, formatDateTime } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PriorityBadge, TriageBadge } from '@/components/biz/StatusBadge';
import { EvidenceDrawer } from '@/components/biz/EvidenceDrawer';

const CATEGORY_LABEL: Record<string, string> = {
  code_bug: '疑似业务代码缺陷',
  outdated_case: '疑似用例/定位器过期',
  flaky_env: '疑似环境/时序波动',
  unknown: '待进一步分析',
};

export function TriagePage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { projectKey, versionName } = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();

  const [selectedCluster, setSelectedCluster] = useState<string>(
    () => searchParams.get('cluster') || '',
  );
  const [selectedResultId, setSelectedResultId] = useState<number | null>(null);
  const [triageStatus, setTriageStatus] = useState<TriageStatus>('confirmed_bug');
  const [triageNote, setTriageNote] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const { data: clusters = [], isLoading } = useQuery({
    queryKey: ['triage', projectKey, versionName],
    queryFn: () => api.listFailureClusters(projectKey, versionName),
    enabled: Boolean(projectKey && versionName),
  });

  const { data: fixAttempts = [] } = useQuery({
    queryKey: ['fix-attempts', projectKey, versionName],
    queryFn: () => api.listFixAttempts(projectKey, versionName),
    enabled: Boolean(projectKey && versionName),
  });

  const { data: runners = [] } = useQuery({
    queryKey: ['runners', projectKey],
    queryFn: () => api.listRunners(projectKey),
    enabled: Boolean(projectKey),
  });

  const rerunMutation = useMutation({
    mutationFn: () => {
      const targetRunner = runners[0];
      const cases = activeCluster?.affectedCases ?? [];
      const files = cases
        .map((c) => c.automationRef.split('::')[0])
        .filter((f) => Boolean(f) && /\.[a-z]+$/i.test(f));
      return api.triggerRunner(projectKey, {
        runnerKey: targetRunner.runnerKey,
        versionName,
        environment: targetRunner.defaultEnv || 'local',
        runType: 'partial',
        triggerSource: 'rerun_failed',
        failedCaseKeys: cases.map((c) => c.caseKey),
        failedTitles: cases.map((c) => c.title),
        failedFiles: files,
      });
    },
    onSuccess: (exec) => {
      navigate(`/runs?execId=${exec.id}`);
    },
  });

  useEffect(() => {
    if (clusters.length > 0 && (!selectedCluster || !clusters.some((c) => c.errorSignature === selectedCluster))) {
      setSelectedCluster(clusters[0].errorSignature);
    }
  }, [clusters, selectedCluster]);

  const activeCluster = clusters.find((c) => c.errorSignature === selectedCluster);

  useEffect(() => {
    if (activeCluster) {
      setTriageStatus(activeCluster.triageStatus);
      setTriageNote(activeCluster.triageNote || '');
    }
  }, [activeCluster?.errorSignature, activeCluster?.triageStatus, activeCluster?.triageNote]);

  const { data: fixPacket } = useQuery({
    queryKey: ['fix-packet', projectKey, versionName, selectedCluster],
    queryFn: () => api.getFixPacket(projectKey, versionName, { cluster: selectedCluster }),
    enabled: Boolean(projectKey && versionName && selectedCluster && activeCluster),
  });

  const triageMutation = useMutation({
    mutationFn: () => {
      const firstResultId = activeCluster!.affectedCases[0].resultId;
      return api.updateResultTriage(firstResultId, {
        triageStatus,
        triageNote,
        cascadeSignature: true,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries();
    },
  });

  const handleCopy = async (key: string, text: string) => {
    await copyText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">AI 失败诊断与修复闭环中心</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            按报错指纹聚合未解决失败，结合人工裁决与反“测试剧场”护栏，生成高信噪比 <strong>AI Fix Packet</strong> 供本地 AI 编程工具通过 CLI 消费。
          </p>
        </div>
        {versionName && (
          <code className="rounded-md border border-border bg-card px-3 py-1.5 font-mono text-[11px] text-muted-foreground">
            vibelens fix-packet --version {versionName} --format json
          </code>
        )}
      </div>

      {isLoading ? (
        <div className="py-12 text-center text-xs text-muted-foreground">正在聚类分析当前版本失败用例...</div>
      ) : clusters.length === 0 ? (
        <Card className="border-emerald-500/30 bg-emerald-500/[0.04]">
          <CardContent className="py-12 text-center">
            <Sparkles className="mx-auto mb-2 size-6 text-emerald-500" />
            <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              当前版本 {versionName} 所有失败项已清空！
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              可在终端运行 <code className="font-mono">vibelens gate check --version {versionName}</code> 确认发布门禁。
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Cluster Queue */}
          <div className="space-y-2.5 lg:col-span-4">
            <div className="text-xs font-semibold text-muted-foreground px-1">
              未解决失败聚类 ({clusters.length} 组)
            </div>
            {clusters.map((c) => (
              <button
                key={c.errorSignature}
                type="button"
                onClick={() => {
                  setSelectedCluster(c.errorSignature);
                  setSearchParams({ cluster: c.errorSignature });
                }}
                className={cn(
                  'w-full rounded-lg border p-3.5 text-left transition-colors cursor-pointer',
                  selectedCluster === c.errorSignature
                    ? 'border-primary bg-primary/[0.06]'
                    : 'border-border bg-card hover:bg-muted/40',
                )}
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="failed">{c.affectedCount} 用例</Badge>
                  <TriageBadge status={c.triageStatus} />
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {c.errorSignature}
                  </Badge>
                </div>
                <p className="mt-2 line-clamp-2 font-mono text-xs text-foreground">
                  {c.sampleErrorMessage}
                </p>
                <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>{CATEGORY_LABEL[c.suspectedCategory] || c.suspectedCategory}</span>
                  <span>已尝试修复 {c.fixAttempts.length} 次</span>
                </div>
              </button>
            ))}
          </div>

          {/* Right Fix Packet & Triage Workbench */}
          <div className="space-y-4 lg:col-span-8">
            {activeCluster && fixPacket && (
              <>
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Bot className="size-4 text-primary" />
                        <CardTitle>AI Fix Packet ({activeCluster.errorSignature})</CardTitle>
                        <TriageBadge status={activeCluster.triageStatus} />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {runners.length > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={rerunMutation.isPending}
                            onClick={() => rerunMutation.mutate()}
                          >
                            <Play className="size-3.5" />
                            {rerunMutation.isPending ? '触发中...' : '一键重跑失败用例'}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            handleCopy(
                              'cli',
                              `vibelens fix-packet --version ${versionName} --cluster ${activeCluster.errorSignature} --format json`,
                            )
                          }
                        >
                          {copiedKey === 'cli' ? <Check className="size-3.5" /> : <Terminal className="size-3.5" />}
                          {copiedKey === 'cli' ? '已复制 CLI' : '复制 CLI 命令'}
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => handleCopy('md', fixPacket.markdown)}
                        >
                          {copiedKey === 'md' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                          {copiedKey === 'md' ? '已复制修复 Prompt' : '一键复制 AI 修复包'}
                        </Button>
                      </div>
                    </div>
                    <CardDescription>
                      包含受影响用例目标、精简堆栈、断言 Diff、本地截图路径与历史失败尝试，可直接喂给本地 AI 编程工具。
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {/* Guardrail Alert */}
                    <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs">
                      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <div>
                        <div className="font-semibold text-amber-800 dark:text-amber-300">
                          反“测试剧场”护栏指令（将自动注入 Fix Packet）
                        </div>
                        <p className="mt-0.5 text-foreground">{fixPacket.guardrailInstruction}</p>
                      </div>
                    </div>

                    {/* Affected Cases Strip */}
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold">
                        受影响用例 ({activeCluster.affectedCases.length}) — 点击查看完整证据
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {activeCluster.affectedCases.map((ac) => (
                          <button
                            key={ac.resultId}
                            type="button"
                            onClick={() => setSelectedResultId(ac.resultId)}
                            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-xs hover:bg-accent cursor-pointer"
                          >
                            <span className="font-mono font-semibold">{ac.caseKey}@v{ac.caseVersionNo}</span>
                            <PriorityBadge priority={ac.priority} />
                            <span className="max-w-[220px] truncate text-muted-foreground">{ac.title}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Human Triage Inline Box */}
                    <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold">人工裁决与指令注入</div>
                        <div className="flex items-center gap-2">
                          <Select
                            value={triageStatus}
                            onValueChange={(v) => setTriageStatus(v as TriageStatus)}
                          >
                            <SelectTrigger className="w-48">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="confirmed_bug">确认真实 Bug（禁改断言）</SelectItem>
                              <SelectItem value="outdated_case">用例过期（可升级快照）</SelectItem>
                              <SelectItem value="flaky_env">环境/时序波动</SelectItem>
                              <SelectItem value="waived">已知问题豁免</SelectItem>
                              <SelectItem value="untriaged">待裁决</SelectItem>
                            </SelectContent>
                          </Select>
                          <Button
                            size="sm"
                            onClick={() => triageMutation.mutate()}
                            disabled={triageMutation.isPending}
                          >
                            更新裁决
                          </Button>
                        </div>
                      </div>
                      <Textarea
                        className="min-h-[58px]"
                        placeholder="给 AI 补充根因线索或修复约束..."
                        value={triageNote}
                        onChange={(e) => setTriageNote(e.target.value)}
                      />
                    </div>

                    {/* Packet Preview Tabs */}
                    <Tabs defaultValue="markdown">
                      <TabsList>
                        <TabsTrigger value="markdown">Markdown Prompt 预览</TabsTrigger>
                        <TabsTrigger value="json">CLI 机器可读 JSON</TabsTrigger>
                      </TabsList>
                      <TabsContent value="markdown">
                        <pre className="max-h-96 overflow-auto rounded-lg border border-border bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200 whitespace-pre-wrap">
                          {fixPacket.markdown}
                        </pre>
                      </TabsContent>
                      <TabsContent value="json">
                        <pre className="max-h-96 overflow-auto rounded-lg border border-border bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200">
                          {JSON.stringify({ ...fixPacket, markdown: undefined }, null, 2)}
                        </pre>
                      </TabsContent>
                    </Tabs>
                  </CardContent>
                </Card>
              </>
            )}

            {/* Fix Loop Timeline */}
            <Card>
              <CardHeader>
                <CardTitle>AI 修复迭代时间线（Fix Loop Tracker）</CardTitle>
                <CardDescription>追踪本版本中 AI 编程工具提交的每一次修复尝试与复测结果</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {fixAttempts.length === 0 ? (
                  <div className="py-6 text-center text-xs text-muted-foreground">
                    暂无 AI 修复记录，AI 完成修复后通过 <code className="font-mono">vibelens fix record</code> 自动上报。
                  </div>
                ) : (
                  fixAttempts.map((fa) => (
                    <div
                      key={fa.id}
                      className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border p-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={
                              fa.outcome === 'fixed'
                                ? 'passed'
                                : fa.outcome === 'still_failing'
                                  ? 'failed'
                                  : 'info'
                            }
                          >
                            {fa.outcome}
                          </Badge>
                          {fa.caseKey && (
                            <Badge variant="outline" className="font-mono">
                              {fa.caseKey}
                            </Badge>
                          )}
                          <Badge variant="muted">{fa.agentName}</Badge>
                          {fa.commitSha && (
                            <span className="inline-flex items-center gap-0.5 font-mono text-[11px] text-muted-foreground">
                              <GitCommitHorizontal className="size-3" />
                              {fa.commitSha}
                            </span>
                          )}
                        </div>
                        <p className="text-foreground">{fa.summary}</p>
                      </div>
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {formatDateTime(fa.createdAt)}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      <EvidenceDrawer resultId={selectedResultId} onClose={() => setSelectedResultId(null)} />
    </div>
  );
}
