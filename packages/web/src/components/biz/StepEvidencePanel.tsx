import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileCode2,
  Image as ImageIcon,
  Info,
  ListOrdered,
  Plus,
  Terminal,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CreateStepEvidenceInput,
  LifecycleStepEvidenceDTO,
  LinkedCaseEvidenceDTO,
  StepEvidenceStatus,
} from '@vibelens/shared';
import { api } from '@/lib/api';
import { cn, formatDateTime, formatDuration } from '@/lib/utils';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DesignMethodBadge,
  PriorityBadge,
  ResultStatusBadge,
} from '@/components/biz/StatusBadge';

interface GalleryShot {
  id: string;
  url: string;
  title: string;
  subtitle: string;
  badge?: string;
}

export function StepEvidencePanel({
  projectKey,
  versionName,
  entityType,
  entityKey,
  preferAllVersionShots = false,
  stepEvidences,
  linkedCases,
  versionScreenshotCases,
}: {
  projectKey: string;
  versionName: string;
  entityType: 'task' | 'decision';
  entityKey: string;
  preferAllVersionShots?: boolean;
  stepEvidences: LifecycleStepEvidenceDTO[];
  linkedCases: LinkedCaseEvidenceDTO[];
  versionScreenshotCases: LinkedCaseEvidenceDTO[];
}) {
  const qc = useQueryClient();
  const [innerTab, setInnerTab] = useState<'steps' | 'gallery'>('steps');
  const [caseScope, setCaseScope] = useState<'module' | 'all_shots'>(
    preferAllVersionShots && versionScreenshotCases.length > linkedCases.filter((c) => c.artifacts.length > 0).length
      ? 'all_shots'
      : 'module',
  );
  const [expandedCases, setExpandedCases] = useState<Record<string, boolean>>({});
  const [lightbox, setLightbox] = useState<GalleryShot | null>(null);

  // Add step evidence composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [stepTitle, setStepTitle] = useState('');
  const [stepStatus, setStepStatus] = useState<StepEvidenceStatus>('passed');
  const [stepLog, setStepLog] = useState('');
  const [fileName, setFileName] = useState('');
  const [mimeType, setMimeType] = useState('image/png');
  const [screenshotBase64, setScreenshotBase64] = useState('');

  const addMutation = useMutation({
    mutationFn: (payload: CreateStepEvidenceInput) =>
      entityType === 'task'
        ? api.addTaskEvidence(projectKey, entityKey, payload)
        : api.addDecisionEvidence(projectKey, entityKey, payload),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: [`${entityType}-detail`, projectKey, entityKey, versionName],
      });
      setComposerOpen(false);
      setStepTitle('');
      setStepLog('');
      setFileName('');
      setScreenshotBase64('');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteStepEvidence(id),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: [`${entityType}-detail`, projectKey, entityKey, versionName],
      });
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setMimeType(file.type || 'image/png');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setScreenshotBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const displayedCases = caseScope === 'all_shots' ? versionScreenshotCases : linkedCases;

  const allScreenshots = useMemo<GalleryShot[]>(() => {
    const shots: GalleryShot[] = [];
    for (const ev of stepEvidences) {
      if (ev.screenshotUrl) {
        shots.push({
          id: `step-${ev.id}`,
          url: ev.screenshotUrl,
          title: `Step ${ev.stepIndex} · ${ev.title}`,
          subtitle: `${ev.actor} · ${formatDateTime(ev.createdAt)}`,
          badge: ev.status,
        });
      }
    }
    const seenUrls = new Set<string>(shots.map((s) => s.url));
    const sourceCases = caseScope === 'all_shots' ? versionScreenshotCases : linkedCases;
    for (const c of sourceCases) {
      for (const a of c.artifacts) {
        if (!a.url || seenUrls.has(a.url)) continue;
        if (a.mimeType.startsWith('image/') || /\.(png|jpe?g|webp|svg|gif)$/i.test(a.url)) {
          seenUrls.add(a.url);
          shots.push({
            id: `art-${a.id}`,
            url: a.url,
            title: `${c.caseKey} · ${a.label || c.title}`,
            subtitle: `${c.featureName} · ${c.caseType.toUpperCase()}`,
            badge: c.effectiveStatus,
          });
        }
      }
    }
    return shots;
  }, [stepEvidences, linkedCases, versionScreenshotCases, caseScope]);

  const moduleShotCount = useMemo(
    () => linkedCases.reduce((sum, c) => sum + c.artifacts.length, 0),
    [linkedCases],
  );
  const totalVersionShotCount = useMemo(
    () => versionScreenshotCases.reduce((sum, c) => sum + c.artifacts.length, 0),
    [versionScreenshotCases],
  );

  const toggleCaseExpand = (caseKey: string, defaultOpen: boolean) => {
    setExpandedCases((prev) => ({
      ...prev,
      [caseKey]: !(prev[caseKey] ?? defaultOpen),
    }));
  };

  return (
    <div className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <ListOrdered className="size-4 text-primary" />
          <span>测试步骤日志与界面截图证据</span>
          <Badge variant="outline" className="font-mono text-[10px]">
            {stepEvidences.length} 条记录 · {displayedCases.length} 条用例 · {allScreenshots.length} 张截图
          </Badge>
        </div>
        <Button
          size="sm"
          variant={composerOpen ? 'secondary' : 'outline'}
          className="h-7 text-[11px]"
          onClick={() => setComposerOpen((o) => !o)}
        >
          <Plus className="size-3.5" />
          添加步骤日志 / 截图
        </Button>
      </div>

      {/* Inline Add Step Evidence Composer */}
      {composerOpen && (
        <div className="rounded-lg border border-primary/40 bg-primary/[0.03] p-3 space-y-2.5 text-xs">
          <div className="font-semibold">追加验证步骤日志或上传界面截图</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Input
              className="sm:col-span-2 h-8 text-xs bg-background"
              placeholder="步骤标题（例如：1440px 桌面端 /team/dashboard 走查通过）"
              value={stepTitle}
              onChange={(e) => setStepTitle(e.target.value)}
            />
            <Select
              value={stepStatus}
              onValueChange={(v) => setStepStatus(v as StepEvidenceStatus)}
            >
              <SelectTrigger className="h-8 text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="passed">通过 (Passed)</SelectItem>
                <SelectItem value="failed">失败 (Failed)</SelectItem>
                <SelectItem value="warning">警告 (Warning)</SelectItem>
                <SelectItem value="info">记录 (Info)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Textarea
            rows={3}
            className="text-xs font-mono bg-background"
            placeholder="步骤执行日志、断言结果、Console 输出或走查结论..."
            value={stepLog}
            onChange={(e) => setStepLog(e.target.value)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-border bg-background px-2.5 py-1.5 text-[11px] cursor-pointer hover:border-primary/60">
              <Upload className="size-3.5 text-muted-foreground" />
              <span>{fileName || '选择本地界面截图 (PNG/JPG/WebP)'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileChange}
              />
            </label>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => setComposerOpen(false)}>
                取消
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  addMutation.mutate({
                    versionName,
                    title: stepTitle.trim(),
                    status: stepStatus,
                    logText: stepLog.trim(),
                    fileName: fileName || undefined,
                    mimeType,
                    screenshotBase64: screenshotBase64 || undefined,
                    actor: 'human',
                  })
                }
                disabled={!stepTitle.trim() || addMutation.isPending}
              >
                {addMutation.isPending ? '保存中...' : '保存步骤证据'}
              </Button>
            </div>
          </div>
          {screenshotBase64 && (
            <div className="flex items-center gap-2 pt-1">
              <img
                src={screenshotBase64}
                alt="预览"
                className="h-16 w-28 rounded border border-border object-cover"
              />
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-[11px] text-rose-600"
                onClick={() => {
                  setScreenshotBase64('');
                  setFileName('');
                }}
              >
                移除图片
              </Button>
            </div>
          )}
        </div>
      )}

      <Tabs value={innerTab} onValueChange={(v) => setInnerTab(v as 'steps' | 'gallery')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="steps">
              <Terminal className="size-3.5" />
              逐步日志与关联用例
            </TabsTrigger>
            <TabsTrigger value="gallery">
              <Camera className="size-3.5" />
              界面截图墙 ({allScreenshots.length})
            </TabsTrigger>
          </TabsList>

          {totalVersionShotCount > moduleShotCount && (
            <div className="inline-flex items-center rounded-md border border-border bg-muted/40 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setCaseScope('module')}
                className={cn(
                  'rounded px-2 py-0.5 transition-colors cursor-pointer',
                  caseScope === 'module'
                    ? 'bg-background text-foreground font-medium shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                本模块用例 ({linkedCases.length})
              </button>
              <button
                type="button"
                onClick={() => setCaseScope('all_shots')}
                className={cn(
                  'rounded px-2 py-0.5 transition-colors cursor-pointer',
                  caseScope === 'all_shots'
                    ? 'bg-background text-foreground font-medium shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                本版本全部带图走查 ({versionScreenshotCases.length})
              </button>
            </div>
          )}
        </div>

        {/* TAB 1: Direct Step Evidences + Auto-Linked Test Case Steps & Logs */}
        <TabsContent value="steps" className="mt-3 space-y-4">
          {/* 1A. Direct Step Evidences attached to this Task/Decision */}
          {stepEvidences.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-muted-foreground">
                专属验证步骤与走查记录（{stepEvidences.length}）
              </div>
              <div className="space-y-2">
                {stepEvidences.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-border bg-card p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Badge variant="outline" className="font-mono text-[10px] shrink-0">
                          Step {ev.stepIndex}
                        </Badge>
                        {ev.status === 'passed' ? (
                          <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" />
                        ) : ev.status === 'failed' ? (
                          <XCircle className="size-3.5 shrink-0 text-rose-500" />
                        ) : ev.status === 'warning' ? (
                          <AlertTriangle className="size-3.5 shrink-0 text-amber-500" />
                        ) : (
                          <Info className="size-3.5 shrink-0 text-sky-500" />
                        )}
                        <span className="font-semibold text-xs truncate">{ev.title}</span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 text-[10px] text-muted-foreground">
                        <span>
                          {ev.actor} · {formatDateTime(ev.createdAt)}
                        </span>
                        <button
                          type="button"
                          title="删除此条记录"
                          onClick={() => deleteMutation.mutate(ev.id)}
                          className="rounded p-0.5 hover:bg-rose-500/10 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    </div>

                    {ev.logText && (
                      <pre className="max-h-44 overflow-auto rounded-md bg-zinc-950 p-2.5 font-mono text-[11px] leading-relaxed text-zinc-200 whitespace-pre-wrap">
                        {ev.logText}
                      </pre>
                    )}

                    {ev.screenshotUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            id: `step-${ev.id}`,
                            url: ev.screenshotUrl,
                            title: `Step ${ev.stepIndex} · ${ev.title}`,
                            subtitle: `${ev.actor} · ${formatDateTime(ev.createdAt)}`,
                            badge: ev.status,
                          })
                        }
                        className="group relative block overflow-hidden rounded-lg border border-border cursor-pointer"
                      >
                        <img
                          src={ev.screenshotUrl}
                          alt={ev.title}
                          className="max-h-60 w-full object-cover object-top transition-transform group-hover:scale-[1.01]"
                        />
                        <span className="absolute bottom-2 right-2 rounded bg-black/70 px-2 py-0.5 text-[10px] text-white">
                          点击查看大图
                        </span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 1B. Auto-Linked Module Test Cases with Step-by-Step Timeline + Logs + Screenshots */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
              <span>
                {caseScope === 'all_shots'
                  ? `版本 ${versionName} 全部带界面截图的 E2E 验证用例（${displayedCases.length}）`
                  : `自动关联测试步骤与执行证据（${displayedCases.length}）`}
              </span>
            </div>

            {displayedCases.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-6 text-center space-y-1.5 text-xs text-muted-foreground">
                <ImageIcon className="mx-auto size-6 opacity-40" />
                <div>当前尚无关联测试用例或截图证据</div>
                <p className="text-[11px]">
                  可点击右上角「添加步骤日志 / 截图」手动上传，或让 AI 执行{' '}
                  <code className="font-mono">vibelens task evidence {entityKey}</code> /{' '}
                  <code className="font-mono">vibelens sync</code> 自动上报。
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {displayedCases.map((c, idx) => {
                  const defaultOpen = idx < 2 || c.artifacts.length > 0 || c.effectiveStatus === 'failed';
                  const isOpen = expandedCases[c.caseKey] ?? defaultOpen;

                  return (
                    <div
                      key={c.caseKey}
                      className="rounded-lg border border-border bg-card overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => toggleCaseExpand(c.caseKey, defaultOpen)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors hover:bg-muted/40 cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isOpen ? (
                            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                          )}
                          <span className="font-mono font-semibold text-xs shrink-0">
                            {c.caseKey}
                          </span>
                          <ResultStatusBadge status={c.effectiveStatus} />
                          <Badge variant="muted" className="text-[10px] shrink-0">
                            {c.caseType.toUpperCase()}
                          </Badge>
                          <span className="text-xs font-medium truncate">{c.title}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono text-muted-foreground">
                          {c.steps.length > 0 && <span>{c.steps.length} 步</span>}
                          {c.artifacts.length > 0 && (
                            <Badge variant="info" className="text-[10px] gap-0.5">
                              <Camera className="size-2.5" />
                              {c.artifacts.length}
                            </Badge>
                          )}
                          {c.durationMs != null && <span>{formatDuration(c.durationMs)}</span>}
                        </div>
                      </button>

                      {isOpen && (
                        <div className="border-t border-border bg-muted/15 px-3.5 py-3 space-y-3 text-xs">
                          {/* Metadata Strip */}
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <PriorityBadge priority={c.priority} />
                            <DesignMethodBadge method={c.designMethod} />
                            {c.requirementRef && (
                              <span className="rounded bg-sky-500/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-700 dark:text-sky-300">
                                需求锚点：{c.requirementRef}
                              </span>
                            )}
                            {c.automationRef && (
                              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground">
                                <FileCode2 className="size-3" />
                                {c.automationRef}
                              </span>
                            )}
                          </div>

                          {/* Step-by-Step Execution Steps */}
                          {c.steps.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-semibold text-muted-foreground">
                                测试执行步骤（{c.steps.length} 步）
                              </div>
                              <div className="space-y-1">
                                {c.steps.map((s) => (
                                  <div
                                    key={s.index}
                                    className="flex items-start gap-2 rounded-md border border-border/80 bg-background px-2.5 py-2"
                                  >
                                    <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-primary/10 font-mono text-[10px] font-semibold text-primary">
                                      {s.index}
                                    </span>
                                    <div className="min-w-0 flex-1 space-y-0.5">
                                      <div className="font-medium text-foreground">{s.action}</div>
                                      {s.expected && (
                                        <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                                          预期验证：{s.expected}
                                        </div>
                                      )}
                                    </div>
                                    {c.effectiveStatus === 'passed' && (
                                      <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500 mt-0.5" />
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Error / Assertion Diff */}
                          {(c.errorMessage || c.assertionDiff) && (
                            <div className="rounded-md border border-rose-500/30 bg-rose-500/[0.05] p-2.5 space-y-1.5">
                              <div className="font-semibold text-rose-600 dark:text-rose-400">
                                失败报错与断言差异
                              </div>
                              {c.errorMessage && (
                                <pre className="overflow-auto font-mono text-[11px] whitespace-pre-wrap text-rose-700 dark:text-rose-300">
                                  {c.errorMessage}
                                </pre>
                              )}
                              {c.assertionDiff && (
                                <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                                  <div className="rounded bg-emerald-500/10 p-1.5">
                                    Expected: {c.assertionDiff.expected}
                                  </div>
                                  <div className="rounded bg-rose-500/10 p-1.5">
                                    Actual: {c.assertionDiff.actual}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Console & Network Logs */}
                          {(c.consoleLogs.length > 0 || c.networkErrors.length > 0) && (
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-semibold text-muted-foreground">
                                运行时控制台 / 网络日志
                              </div>
                              <pre className="max-h-36 overflow-auto rounded-md bg-zinc-950 p-2.5 font-mono text-[10px] leading-relaxed text-zinc-200 whitespace-pre-wrap">
                                {[
                                  ...c.consoleLogs.map(
                                    (l) => `[console.${l.level}] ${l.message}`,
                                  ),
                                  ...c.networkErrors.map(
                                    (n) =>
                                      `[HTTP ${n.status ?? 'ERR'}] ${n.method} ${n.url} ${n.responsePreview ?? ''}`,
                                  ),
                                ].join('\n')}
                              </pre>
                            </div>
                          )}

                          {/* UI Screenshots for this Case */}
                          {c.artifacts.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-semibold text-muted-foreground">
                                界面实测截图（{c.artifacts.length}）
                              </div>
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {c.artifacts.map((art) => (
                                  <button
                                    key={art.id}
                                    type="button"
                                    onClick={() =>
                                      setLightbox({
                                        id: `art-${art.id}`,
                                        url: art.url,
                                        title: `${c.caseKey} · ${art.label || c.title}`,
                                        subtitle: `${c.featureName} · ${art.kind}`,
                                        badge: c.effectiveStatus,
                                      })
                                    }
                                    className="group overflow-hidden rounded-lg border border-border bg-background text-left cursor-pointer hover:border-primary/60"
                                  >
                                    <div className="relative aspect-video overflow-hidden bg-muted">
                                      <img
                                        src={art.url}
                                        alt={art.label || c.caseKey}
                                        loading="lazy"
                                        className="h-full w-full object-cover object-top transition-transform group-hover:scale-[1.02]"
                                      />
                                      <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
                                        放大查看
                                      </span>
                                    </div>
                                    <div className="px-2.5 py-1.5 text-[11px] font-medium truncate">
                                      {art.label || `${c.caseKey} 界面截图`}
                                    </div>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </TabsContent>

        {/* TAB 2: Visual Screenshot Gallery Wall */}
        <TabsContent value="gallery" className="mt-3">
          {allScreenshots.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
              暂无界面截图，点击「添加步骤日志 / 截图」上传或运行带截图的 E2E 测试。
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {allScreenshots.map((shot) => (
                <button
                  key={shot.id}
                  type="button"
                  onClick={() => setLightbox(shot)}
                  className="group overflow-hidden rounded-lg border border-border bg-card text-left transition-all hover:border-primary/60 hover:shadow-sm cursor-pointer"
                >
                  <div className="relative aspect-video overflow-hidden bg-muted">
                    <img
                      src={shot.url}
                      alt={shot.title}
                      loading="lazy"
                      className="h-full w-full object-cover object-top transition-transform group-hover:scale-[1.02]"
                    />
                  </div>
                  <div className="p-2.5 space-y-0.5">
                    <div className="text-xs font-semibold truncate">{shot.title}</div>
                    <div className="text-[10px] text-muted-foreground truncate">{shot.subtitle}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Full-Screen Screenshot Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative flex max-h-[92vh] max-w-5xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{lightbox.title}</div>
                <div className="text-[10px] text-muted-foreground truncate">{lightbox.subtitle}</div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button size="sm" variant="outline" className="h-7 text-[11px]" asChild>
                  <a href={lightbox.url} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-3" />
                    新窗口原图
                  </a>
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  onClick={() => setLightbox(null)}
                >
                  <X className="size-4" />
                </Button>
              </div>
            </div>
            <div className="overflow-auto bg-zinc-950 p-3">
              <img
                src={lightbox.url}
                alt={lightbox.title}
                className="mx-auto max-h-[78vh] w-auto rounded object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
