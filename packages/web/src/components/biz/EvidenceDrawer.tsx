import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Copy, ExternalLink, Image as ImageIcon, Terminal } from 'lucide-react';
import type { TriageStatus } from '@testlens/shared';
import { api } from '@/lib/api';
import { copyText, formatDuration } from '@/lib/utils';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PriorityBadge, ResultStatusBadge, TriageBadge } from './StatusBadge';

export function EvidenceDrawer({
  resultId,
  onClose,
}: {
  resultId: number | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [triageStatus, setTriageStatus] = useState<TriageStatus>('confirmed_bug');
  const [triageNote, setTriageNote] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const { data: result, isLoading } = useQuery({
    queryKey: ['result-detail', resultId],
    queryFn: async () => {
      const res = await api.getResultDetail(resultId!);
      setTriageStatus(res.triageStatus);
      setTriageNote(res.triageNote || '');
      return res;
    },
    enabled: resultId !== null,
  });

  const triageMutation = useMutation({
    mutationFn: () =>
      api.updateResultTriage(resultId!, {
        triageStatus,
        triageNote,
        cascadeSignature: true,
      }),
    onSuccess: () => {
      qc.invalidateQueries();
    },
  });

  return (
    <Sheet open={resultId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="max-w-3xl overflow-hidden">
        {isLoading || !result ? (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
            正在加载执行证据链...
          </div>
        ) : (
          <>
            <SheetHeader>
              <div className="flex flex-wrap items-center gap-2">
                <ResultStatusBadge status={result.status} />
                <Badge variant="outline" className="font-mono">
                  {result.caseKey}@v{result.caseVersionNo}
                </Badge>
                <PriorityBadge priority={result.priority} />
                <Badge variant="muted">{result.caseType.toUpperCase()}</Badge>
                <span className="text-xs text-muted-foreground tabular-nums">
                  耗时 {formatDuration(result.durationMs)}
                </span>
              </div>
              <SheetTitle className="mt-1">{result.caseTitle}</SheetTitle>
              <SheetDescription className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                <span>{result.featureName}</span>
                {result.automationRef && (
                  <>
                    <span>·</span>
                    <span>{result.automationRef}</span>
                  </>
                )}
              </SheetDescription>
            </SheetHeader>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              <Tabs defaultValue="evidence">
                <TabsList>
                  <TabsTrigger value="evidence">错误与断言 Diff</TabsTrigger>
                  <TabsTrigger value="media">
                    视觉截图 ({result.artifacts.length})
                  </TabsTrigger>
                  <TabsTrigger value="logs">
                    Console / Network ({result.consoleLogs.length + result.networkErrors.length})
                  </TabsTrigger>
                  {(result.status === 'failed' || result.status === 'flaky') && (
                    <TabsTrigger value="triage">人工裁决</TabsTrigger>
                  )}
                </TabsList>

                <TabsContent value="evidence" className="space-y-4">
                  {result.errorMessage ? (
                    <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                          <AlertTriangle className="size-3.5" />
                          <span>错误信息</span>
                          {result.errorSignature && (
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {result.errorSignature}
                            </Badge>
                          )}
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            await copyText(`${result.errorMessage}\n\n${result.stackTrace}`);
                            setCopied(true);
                            setTimeout(() => setCopied(false), 1500);
                          }}
                        >
                          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                          {copied ? '已复制' : '复制堆栈'}
                        </Button>
                      </div>
                      <p className="mt-1.5 font-mono text-xs text-foreground break-all">
                        {result.errorMessage}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-4 text-xs text-emerald-700 dark:text-emerald-400">
                      本次执行通过，无断言或运行时错误。
                    </div>
                  )}

                  {result.assertionDiff && (
                    <div className="rounded-lg border border-border overflow-hidden">
                      <div className="border-b border-border bg-muted/50 px-3 py-1.5 text-xs font-medium">
                        Assertion Diff ({result.assertionDiff.operator || 'expect'})
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border font-mono text-xs">
                        <div className="p-3 bg-emerald-500/5">
                          <div className="mb-1 text-[11px] font-sans font-semibold text-emerald-700 dark:text-emerald-400">
                            Expected（预期值）
                          </div>
                          <pre className="whitespace-pre-wrap break-all">
                            {result.assertionDiff.expected}
                          </pre>
                        </div>
                        <div className="p-3 bg-rose-500/5">
                          <div className="mb-1 text-[11px] font-sans font-semibold text-rose-700 dark:text-rose-400">
                            Actual（实际值）
                          </div>
                          <pre className="whitespace-pre-wrap break-all">
                            {result.assertionDiff.actual}
                          </pre>
                        </div>
                      </div>
                    </div>
                  )}

                  {result.stackTrace && (
                    <div className="rounded-lg border border-border overflow-hidden">
                      <div className="flex items-center gap-1.5 border-b border-border bg-muted/50 px-3 py-1.5 text-xs font-medium">
                        <Terminal className="size-3.5" />
                        <span>错误堆栈</span>
                      </div>
                      <pre className="max-h-72 overflow-auto bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-zinc-200">
                        {result.stackTrace}
                      </pre>
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="media" className="space-y-3">
                  {result.artifacts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-12 text-xs text-muted-foreground">
                      <ImageIcon className="mb-2 size-6 opacity-50" />
                      本次执行未附带截图或视觉证据文件
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4">
                      {result.artifacts.map((art) => (
                        <div key={art.id} className="rounded-lg border border-border overflow-hidden">
                          <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3 py-2 text-xs">
                            <div className="flex items-center gap-2">
                              <Badge variant="outline">{art.kind}</Badge>
                              <span className="font-medium">{art.label || art.filePath}</span>
                              {art.stepIndex != null && (
                                <Badge variant="muted">Step #{art.stepIndex}</Badge>
                              )}
                            </div>
                            {art.url && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setLightboxUrl(art.url)}
                              >
                                <ExternalLink className="size-3.5" />
                                放大预览
                              </Button>
                            )}
                          </div>
                          {art.url && art.mimeType.startsWith('image/') ? (
                            <div className="bg-zinc-950/90 p-2">
                              <img
                                src={art.url}
                                alt={art.label}
                                className="max-h-80 w-full cursor-zoom-in rounded object-contain"
                                onClick={() => setLightboxUrl(art.url)}
                              />
                            </div>
                          ) : (
                            <div className="p-3 font-mono text-xs text-muted-foreground break-all">
                              本地路径：{art.filePath}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="logs" className="space-y-4">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold">Network 异常请求 ({result.networkErrors.length})</div>
                    {result.networkErrors.length === 0 ? (
                      <div className="rounded border border-dashed border-border p-3 text-xs text-muted-foreground">
                        无失败网络请求记录
                      </div>
                    ) : (
                      result.networkErrors.map((net, idx) => (
                        <div key={idx} className="rounded-lg border border-border p-3 text-xs space-y-1">
                          <div className="flex items-center gap-2 font-mono">
                            <Badge variant="failed">{net.status ?? 'ERR'}</Badge>
                            <span className="font-semibold">{net.method}</span>
                            <span className="break-all">{net.url}</span>
                          </div>
                          {net.responsePreview && (
                            <pre className="mt-1.5 overflow-x-auto rounded bg-muted p-2 font-mono text-[11px]">
                              {net.responsePreview}
                            </pre>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold">Console 输出 ({result.consoleLogs.length})</div>
                    {result.consoleLogs.length === 0 ? (
                      <div className="rounded border border-dashed border-border p-3 text-xs text-muted-foreground">
                        无控制台报错输出
                      </div>
                    ) : (
                      result.consoleLogs.map((log, idx) => (
                        <div key={idx} className="rounded border border-border p-2.5 font-mono text-[11px]">
                          <Badge
                            variant={log.level === 'error' ? 'failed' : 'flaky'}
                            className="mr-2"
                          >
                            {log.level}
                          </Badge>
                          <span>{log.message}</span>
                        </div>
                      ))
                    )}
                  </div>
                </TabsContent>

                {(result.status === 'failed' || result.status === 'flaky') && (
                  <TabsContent value="triage" className="space-y-4">
                    <div className="rounded-lg border border-border p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">当前人工裁决状态</span>
                        <TriageBadge status={result.triageStatus} />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        裁决结果将自动写入该聚类的 <strong>AI Fix Packet</strong>，用于约束本地 AI 编程工具的修复行为（如标记为“确认 Bug”将强制禁止 AI 弱化断言）。
                      </p>
                      <div className="space-y-2">
                        <label className="text-xs font-medium">裁决分类</label>
                        <Select
                          value={triageStatus}
                          onValueChange={(v) => setTriageStatus(v as TriageStatus)}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="confirmed_bug">确认真实 Bug（严禁改断言）</SelectItem>
                            <SelectItem value="outdated_case">用例过期（需更新用例快照）</SelectItem>
                            <SelectItem value="flaky_env">环境/时序波动（Flaky）</SelectItem>
                            <SelectItem value="waived">已知问题豁免（不阻断门禁）</SelectItem>
                            <SelectItem value="untriaged">重置为待裁决</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <label className="text-xs font-medium">人工批注（直接注入给 AI 的修复指令）</label>
                        <Textarea
                          value={triageNote}
                          onChange={(e) => setTriageNote(e.target.value)}
                          placeholder="例：确认是 PricingEngine 未判空导致的真实 500，严禁修改测试预期..."
                        />
                      </div>
                      <Button
                        onClick={() => triageMutation.mutate()}
                        disabled={triageMutation.isPending}
                      >
                        {triageMutation.isPending ? '保存中...' : '保存裁决并同步至同指纹聚类'}
                      </Button>
                    </div>
                  </TabsContent>
                )}
              </Tabs>
            </div>
          </>
        )}
      </SheetContent>

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-6"
          onClick={() => setLightboxUrl(null)}
        >
          <img
            src={lightboxUrl}
            alt="Full screenshot preview"
            className="max-h-[90vh] max-w-[92vw] rounded-lg border border-white/15 shadow-2xl"
          />
        </div>
      )}
    </Sheet>
  );
}
