import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileCode2,
  Film,
  Image as ImageIcon,
  Info,
  ListOrdered,
  Loader2,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Video,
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
import {
  buildGifFromShots,
  detectMediaKind,
  downloadBlob,
  isGifMedia,
  isImageMedia,
  isVideoMedia,
  type MediaKind,
} from '@/lib/gifExport';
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
  mediaKind: MediaKind;
  mimeType?: string;
}

const SPEED_OPTIONS = [
  { label: '快 (0.8s)', ms: 800 },
  { label: '标准 (1.5s)', ms: 1500 },
  { label: '慢 (2.5s)', ms: 2500 },
];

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
    preferAllVersionShots &&
      versionScreenshotCases.length > linkedCases.filter((c) => c.artifacts.length > 0).length
      ? 'all_shots'
      : 'module',
  );
  const [expandedCases, setExpandedCases] = useState<Record<string, boolean>>({});
  const [lightbox, setLightbox] = useState<GalleryShot | null>(null);

  // Filmstrip GIF player & real .gif synthesis state
  const [playerIndex, setPlayerIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [frameDelayMs, setFrameDelayMs] = useState<number>(1500);
  const [gifBusy, setGifBusy] = useState<'save' | 'download' | null>(null);
  const [gifNotice, setGifNotice] = useState<string | null>(null);
  const [gifError, setGifError] = useState<string | null>(null);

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
    const inferredMime =
      file.type ||
      (/\.gif$/i.test(file.name)
        ? 'image/gif'
        : /\.webm$/i.test(file.name)
          ? 'video/webm'
          : /\.mp4$/i.test(file.name)
            ? 'video/mp4'
            : 'image/png');
    setMimeType(inferredMime);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setScreenshotBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const displayedCases = caseScope === 'all_shots' ? versionScreenshotCases : linkedCases;

  const allMedia = useMemo<GalleryShot[]>(() => {
    const shots: GalleryShot[] = [];
    for (const ev of stepEvidences) {
      if (ev.screenshotUrl) {
        shots.push({
          id: `step-${ev.id}`,
          url: ev.screenshotUrl,
          title: `Step ${ev.stepIndex} · ${ev.title}`,
          subtitle: `${ev.actor} · ${formatDateTime(ev.createdAt)}`,
          badge: ev.status,
          mediaKind: detectMediaKind(ev.screenshotUrl, ev.mimeType),
          mimeType: ev.mimeType,
        });
      }
    }
    const seenUrls = new Set<string>(shots.map((s) => s.url));
    const sourceCases = caseScope === 'all_shots' ? versionScreenshotCases : linkedCases;
    for (const c of sourceCases) {
      for (const a of c.artifacts) {
        if (!a.url || seenUrls.has(a.url)) continue;
        if (isImageMedia(a.url, a.mimeType) || isVideoMedia(a.url, a.mimeType)) {
          seenUrls.add(a.url);
          shots.push({
            id: `art-${a.id}`,
            url: a.url,
            title: `${c.caseKey} · ${a.label || c.title}`,
            subtitle: `${c.featureName} · ${c.caseType.toUpperCase()}`,
            badge: c.effectiveStatus,
            mediaKind: detectMediaKind(a.url, a.mimeType),
            mimeType: a.mimeType,
          });
        }
      }
    }
    return shots;
  }, [stepEvidences, linkedCases, versionScreenshotCases, caseScope]);

  // Static frames suitable for animated filmstrip & real GIF synthesis (exclude already-uploaded videos and synthesized GIFs when building a new GIF)
  const playableFrames = useMemo(
    () => allMedia.filter((m) => m.mediaKind !== 'video'),
    [allMedia],
  );
  const synthesisFrames = useMemo(() => {
    const nonGif = playableFrames.filter((m) => m.mediaKind !== 'gif');
    return nonGif.length >= 2 ? nonGif : playableFrames;
  }, [playableFrames]);
  const nativeGifCount = useMemo(
    () => allMedia.filter((m) => m.mediaKind === 'gif').length,
    [allMedia],
  );

  useEffect(() => {
    if (playerIndex >= playableFrames.length) {
      setPlayerIndex(0);
    }
  }, [playableFrames.length, playerIndex]);

  useEffect(() => {
    if (innerTab !== 'gallery' || !isPlaying || playableFrames.length <= 1) return;
    const timer = window.setInterval(() => {
      setPlayerIndex((prev) => (prev + 1) % playableFrames.length);
    }, frameDelayMs);
    return () => window.clearInterval(timer);
  }, [innerTab, isPlaying, playableFrames.length, frameDelayMs]);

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

  const handleSynthesizeGif = async (mode: 'save' | 'download') => {
    if (synthesisFrames.length === 0 || gifBusy) return;
    setGifBusy(mode);
    setGifError(null);
    setGifNotice(`准备合成 ${Math.min(synthesisFrames.length, 24)} 帧动态 GIF...`);
    try {
      const result = await buildGifFromShots(
        synthesisFrames.map((f) => ({
          url: f.url,
          title: f.title,
          subtitle: f.subtitle,
        })),
        {
          delayMs: frameDelayMs,
          maxWidth: 860,
          maxFrames: 24,
          onProgress: (done, total) => {
            setGifNotice(`正在编码 GIF 帧 ${done} / ${total}...`);
          },
        },
      );
      const sizeKb = Math.max(1, Math.round(result.sizeBytes / 1024));
      if (mode === 'download') {
        downloadBlob(result.blob, `${entityKey.toLowerCase()}-${versionName}-walkthrough.gif`);
        setGifNotice(
          `已导出真实动图 GIF（${result.frameCount} 帧 · ${result.width}×${result.height} · ${sizeKb} KB）`,
        );
      } else {
        setGifNotice('正在保存合成的 GIF 到本条任务证据...');
        await addMutation.mutateAsync({
          versionName,
          title: `${entityKey} 全流程界面走查动图 (${result.frameCount} 帧 GIF)`,
          status: 'passed',
          logText: `由 ${result.frameCount} 张界面实测截图自动合成的真实循环 GIF 动图（分辨率 ${result.width}×${result.height}，帧间隔 ${frameDelayMs}ms，文件大小 ${sizeKb} KB）。`,
          fileName: `${entityKey.toLowerCase()}-walkthrough.gif`,
          mimeType: 'image/gif',
          screenshotBase64: result.base64,
          actor: 'human',
        });
        setPlayerIndex(0);
        setGifNotice(
          `已合成并保存真实 GIF（${result.frameCount} 帧 · ${sizeKb} KB），已置顶到专属步骤与动图墙！`,
        );
      }
    } catch (err) {
      setGifError((err as Error).message || 'GIF 合成失败');
      setGifNotice(null);
    } finally {
      setGifBusy(null);
    }
  };

  const currentFrame = playableFrames[playerIndex] ?? null;

  return (
    <div className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <ListOrdered className="size-4 text-primary" />
          <span>测试步骤日志与界面动图 / 截图证据</span>
          <Badge variant="outline" className="font-mono text-[10px]">
            {stepEvidences.length} 条记录 · {displayedCases.length} 条用例 · {allMedia.length} 份画面
            {nativeGifCount > 0 ? ` (${nativeGifCount} GIF)` : ''}
          </Badge>
        </div>
        <div className="flex items-center gap-1.5">
          {playableFrames.length >= 2 && innerTab !== 'gallery' && (
            <Button
              size="sm"
              variant="secondary"
              className="h-7 text-[11px]"
              onClick={() => {
                setInnerTab('gallery');
                setIsPlaying(true);
              }}
            >
              <Film className="size-3.5 text-violet-500" />
              动图连播 ({playableFrames.length} 帧)
            </Button>
          )}
          <Button
            size="sm"
            variant={composerOpen ? 'secondary' : 'outline'}
            className="h-7 text-[11px]"
            onClick={() => setComposerOpen((o) => !o)}
          >
            <Plus className="size-3.5" />
            添加步骤日志 / GIF
          </Button>
        </div>
      </div>

      {/* Inline Add Step Evidence Composer */}
      {composerOpen && (
        <div className="rounded-lg border border-primary/40 bg-primary/[0.03] p-3 space-y-2.5 text-xs">
          <div className="font-semibold">追加验证步骤日志或上传 GIF 动图 / 界面截图 / 录屏</div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Input
              className="sm:col-span-2 h-8 text-xs bg-background"
              placeholder="步骤标题（例如：1440px 桌面端全流程交互走查 GIF）"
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
              <span>{fileName || '选择 GIF 动图 / 截图 / 录屏 (GIF/PNG/WebM/MP4)'}</span>
              <input
                type="file"
                accept="image/*,video/webm,video/mp4"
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
              {isVideoMedia(fileName, mimeType) ? (
                <video
                  src={screenshotBase64}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="h-16 w-28 rounded border border-border object-cover bg-zinc-950"
                />
              ) : (
                <div className="relative">
                  <img
                    src={screenshotBase64}
                    alt="预览"
                    className="h-16 w-28 rounded border border-border object-cover"
                  />
                  {isGifMedia(fileName, mimeType) && (
                    <span className="absolute left-1 top-1 rounded bg-violet-600/90 px-1 py-0.2 text-[9px] font-bold text-white">
                      GIF
                    </span>
                  )}
                </div>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-[11px] text-rose-600"
                onClick={() => {
                  setScreenshotBase64('');
                  setFileName('');
                }}
              >
                移除媒体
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
              <Film className="size-3.5" />
              动图演示 / 截图墙 ({allMedia.length})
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
                {stepEvidences.map((ev) => {
                  const evKind = detectMediaKind(ev.screenshotUrl, ev.mimeType);
                  return (
                    <div
                      key={ev.id}
                      className="rounded-lg border border-border bg-card p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Badge variant="outline" className="font-mono text-[10px] shrink-0">
                            Step {ev.stepIndex}
                          </Badge>
                          {evKind === 'gif' && (
                            <Badge className="bg-violet-600 text-white hover:bg-violet-600 text-[10px] shrink-0">
                              GIF 动图
                            </Badge>
                          )}
                          {evKind === 'video' && (
                            <Badge variant="info" className="text-[10px] shrink-0 gap-0.5">
                              <Video className="size-2.5" />
                              录屏
                            </Badge>
                          )}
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

                      {ev.screenshotUrl &&
                        (evKind === 'video' ? (
                          <div className="overflow-hidden rounded-lg border border-border bg-zinc-950">
                            <video
                              src={ev.screenshotUrl}
                              autoPlay
                              loop
                              muted
                              playsInline
                              controls
                              className="max-h-72 w-full object-contain"
                            />
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setLightbox({
                                id: `step-${ev.id}`,
                                url: ev.screenshotUrl,
                                title: `Step ${ev.stepIndex} · ${ev.title}`,
                                subtitle: `${ev.actor} · ${formatDateTime(ev.createdAt)}`,
                                badge: ev.status,
                                mediaKind: evKind,
                                mimeType: ev.mimeType,
                              })
                            }
                            className="group relative block w-full overflow-hidden rounded-lg border border-border bg-zinc-950/90 cursor-pointer"
                          >
                            <img
                              src={ev.screenshotUrl}
                              alt={ev.title}
                              className={cn(
                                'w-full transition-transform group-hover:scale-[1.01]',
                                evKind === 'gif'
                                  ? 'max-h-80 object-contain'
                                  : 'max-h-60 object-cover object-top',
                              )}
                            />
                            {evKind === 'gif' && (
                              <span className="absolute left-2 top-2 rounded bg-violet-600/95 px-2 py-0.5 text-[10px] font-bold text-white shadow-xs">
                                GIF 循环播放中
                              </span>
                            )}
                            <span className="absolute bottom-2 right-2 rounded bg-black/70 px-2 py-0.5 text-[10px] text-white">
                              点击放大查看
                            </span>
                          </button>
                        ))}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 1B. Auto-Linked Module Test Cases with Step-by-Step Timeline + Logs + Screenshots */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
              <span>
                {caseScope === 'all_shots'
                  ? `版本 ${versionName} 全部带画面证据的 E2E 验证用例（${displayedCases.length}）`
                  : `自动关联测试步骤与执行证据（${displayedCases.length}）`}
              </span>
            </div>

            {displayedCases.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-6 text-center space-y-1.5 text-xs text-muted-foreground">
                <ImageIcon className="mx-auto size-6 opacity-40" />
                <div>当前尚无关联测试用例或画面证据</div>
                <p className="text-[11px]">
                  可点击右上角「添加步骤日志 / GIF」上传，或让 AI 执行{' '}
                  <code className="font-mono">
                    vibelens task evidence {entityKey} --frames a.png,b.png
                  </code>{' '}
                  自动合成循环 GIF 上报。
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {displayedCases.map((c, idx) => {
                  const defaultOpen =
                    idx < 2 || c.artifacts.length > 0 || c.effectiveStatus === 'failed';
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

                          {/* UI Screenshots / GIFs / Videos for this Case */}
                          {c.artifacts.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-semibold text-muted-foreground">
                                界面实测画面（{c.artifacts.length}）
                              </div>
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {c.artifacts.map((art) => {
                                  const kind = detectMediaKind(art.url, art.mimeType);
                                  return kind === 'video' ? (
                                    <div
                                      key={art.id}
                                      className="overflow-hidden rounded-lg border border-border bg-background"
                                    >
                                      <div className="relative aspect-video bg-zinc-950">
                                        <video
                                          src={art.url}
                                          autoPlay
                                          loop
                                          muted
                                          playsInline
                                          controls
                                          className="h-full w-full object-contain"
                                        />
                                        <span className="absolute left-1.5 top-1.5 rounded bg-sky-600/90 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                          VIDEO
                                        </span>
                                      </div>
                                      <div className="px-2.5 py-1.5 text-[11px] font-medium truncate">
                                        {art.label || `${c.caseKey} 录屏`}
                                      </div>
                                    </div>
                                  ) : (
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
                                          mediaKind: kind,
                                          mimeType: art.mimeType,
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
                                        {kind === 'gif' && (
                                          <span className="absolute left-1.5 top-1.5 rounded bg-violet-600/95 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                            GIF
                                          </span>
                                        )}
                                        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
                                          放大查看
                                        </span>
                                      </div>
                                      <div className="px-2.5 py-1.5 text-[11px] font-medium truncate">
                                        {art.label || `${c.caseKey} 界面截图`}
                                      </div>
                                    </button>
                                  );
                                })}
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

        {/* TAB 2: Animated GIF Filmstrip Player + Real GIF Synthesis + Visual Gallery Wall */}
        <TabsContent value="gallery" className="mt-3 space-y-4">
          {allMedia.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
              暂无界面动图或截图，点击「添加步骤日志 / GIF」上传或运行带截图/录屏的 E2E 测试。
            </div>
          ) : (
            <>
              {/* Animated GIF-Style Filmstrip Player & One-Click Real GIF Exporter */}
              {currentFrame && (
                <div className="rounded-xl border border-violet-500/30 bg-card overflow-hidden shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-violet-500/[0.04] px-3.5 py-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <Film className="size-4 text-violet-600 dark:text-violet-400 shrink-0" />
                      <span className="text-xs font-semibold">全流程动图播放器</span>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        第 {playerIndex + 1} / {playableFrames.length} 帧
                      </Badge>
                      {currentFrame.mediaKind === 'gif' && (
                        <Badge className="bg-violet-600 text-white hover:bg-violet-600 text-[10px]">
                          原生 GIF
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {synthesisFrames.length >= 2 && (
                        <>
                          <Button
                            size="sm"
                            variant="default"
                            className="h-7 text-[11px] bg-violet-600 hover:bg-violet-700 text-white"
                            disabled={gifBusy !== null}
                            onClick={() => handleSynthesizeGif('save')}
                          >
                            {gifBusy === 'save' ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <Sparkles className="size-3" />
                            )}
                            合成并保存为真实 GIF
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[11px]"
                            disabled={gifBusy !== null}
                            onClick={() => handleSynthesizeGif('download')}
                          >
                            {gifBusy === 'download' ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <Download className="size-3" />
                            )}
                            下载 .gif
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Synthesis Progress / Result Banner */}
                  {(gifNotice || gifError) && (
                    <div
                      className={cn(
                        'px-3.5 py-2 text-[11px] flex items-center justify-between gap-2 border-b border-border',
                        gifError
                          ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                      )}
                    >
                      <span>{gifError || gifNotice}</span>
                      {!gifBusy && (
                        <button
                          type="button"
                          onClick={() => {
                            setGifNotice(null);
                            setGifError(null);
                          }}
                          className="opacity-70 hover:opacity-100 cursor-pointer"
                        >
                          <X className="size-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Stage Viewport */}
                  <div
                    className="relative flex aspect-video w-full items-center justify-center bg-zinc-950 overflow-hidden cursor-pointer"
                    onClick={() => setLightbox(currentFrame)}
                  >
                    <img
                      key={currentFrame.id}
                      src={currentFrame.url}
                      alt={currentFrame.title}
                      className="max-h-full max-w-full object-contain"
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-3.5 pb-2.5 pt-8">
                      <div className="flex items-end justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">
                            {currentFrame.title}
                          </div>
                          <div className="text-[10px] text-zinc-300 truncate">
                            {currentFrame.subtitle}
                          </div>
                        </div>
                        <span className="shrink-0 rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] text-white backdrop-blur-xs">
                          点击放大
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Playback Controls & Speed Switcher */}
                  {playableFrames.length > 1 && (
                    <div className="space-y-2 border-t border-border bg-muted/20 px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px]"
                            onClick={() => {
                              setIsPlaying(false);
                              setPlayerIndex(
                                (prev) =>
                                  (prev - 1 + playableFrames.length) % playableFrames.length,
                              );
                            }}
                            title="上一帧"
                          >
                            <SkipBack className="size-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant={isPlaying ? 'secondary' : 'default'}
                            className="h-7 px-2.5 text-[11px]"
                            onClick={() => setIsPlaying((p) => !p)}
                          >
                            {isPlaying ? (
                              <>
                                <Pause className="size-3.5" />
                                暂停
                              </>
                            ) : (
                              <>
                                <Play className="size-3.5" />
                                自动连播
                              </>
                            )}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px]"
                            onClick={() => {
                              setIsPlaying(false);
                              setPlayerIndex((prev) => (prev + 1) % playableFrames.length);
                            }}
                            title="下一帧"
                          >
                            <SkipForward className="size-3.5" />
                          </Button>
                        </div>

                        <div className="inline-flex items-center rounded-md border border-border bg-background p-0.5 text-[10px]">
                          {SPEED_OPTIONS.map((opt) => (
                            <button
                              key={opt.ms}
                              type="button"
                              onClick={() => setFrameDelayMs(opt.ms)}
                              className={cn(
                                'rounded px-2 py-0.5 transition-colors cursor-pointer',
                                frameDelayMs === opt.ms
                                  ? 'bg-primary text-primary-foreground font-medium'
                                  : 'text-muted-foreground hover:text-foreground',
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Clickable Filmstrip Thumbnail Rail */}
                      <div className="flex gap-1.5 overflow-x-auto pb-1">
                        {playableFrames.map((frame, i) => (
                          <button
                            key={frame.id}
                            type="button"
                            onClick={() => {
                              setPlayerIndex(i);
                              setIsPlaying(false);
                            }}
                            title={frame.title}
                            className={cn(
                              'relative h-11 w-16 shrink-0 overflow-hidden rounded border transition-all cursor-pointer bg-zinc-950',
                              i === playerIndex
                                ? 'border-violet-500 ring-2 ring-violet-500/40'
                                : 'border-border opacity-70 hover:opacity-100',
                            )}
                          >
                            <img
                              src={frame.url}
                              alt={frame.title}
                              loading="lazy"
                              className="h-full w-full object-cover object-top"
                            />
                            <span className="absolute bottom-0 right-0 rounded-tl bg-black/75 px-1 font-mono text-[9px] text-white">
                              {i + 1}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Full Grid of Individual Shots / GIFs / Videos */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-muted-foreground">
                  全部单帧画面与动图清单（{allMedia.length}）
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {allMedia.map((shot) =>
                    shot.mediaKind === 'video' ? (
                      <div
                        key={shot.id}
                        className="overflow-hidden rounded-lg border border-border bg-card"
                      >
                        <div className="relative aspect-video bg-zinc-950">
                          <video
                            src={shot.url}
                            autoPlay
                            loop
                            muted
                            playsInline
                            controls
                            className="h-full w-full object-contain"
                          />
                          <span className="absolute left-2 top-2 rounded bg-sky-600/90 px-1.5 py-0.5 text-[9px] font-bold text-white">
                            VIDEO
                          </span>
                        </div>
                        <div className="p-2.5 space-y-0.5">
                          <div className="text-xs font-semibold truncate">{shot.title}</div>
                          <div className="text-[10px] text-muted-foreground truncate">
                            {shot.subtitle}
                          </div>
                        </div>
                      </div>
                    ) : (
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
                            className={cn(
                              'h-full w-full transition-transform group-hover:scale-[1.02]',
                              shot.mediaKind === 'gif'
                                ? 'object-contain bg-zinc-950'
                                : 'object-cover object-top',
                            )}
                          />
                          {shot.mediaKind === 'gif' && (
                            <span className="absolute left-2 top-2 rounded bg-violet-600/95 px-1.5 py-0.5 text-[9px] font-bold text-white">
                              GIF 动图
                            </span>
                          )}
                        </div>
                        <div className="p-2.5 space-y-0.5">
                          <div className="text-xs font-semibold truncate">{shot.title}</div>
                          <div className="text-[10px] text-muted-foreground truncate">
                            {shot.subtitle}
                          </div>
                        </div>
                      </button>
                    ),
                  )}
                </div>
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>

      {/* Full-Screen Media Lightbox */}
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
              <div className="flex items-center gap-2 min-w-0">
                {lightbox.mediaKind === 'gif' && (
                  <Badge className="bg-violet-600 text-white hover:bg-violet-600 text-[10px] shrink-0">
                    GIF
                  </Badge>
                )}
                {lightbox.mediaKind === 'video' && (
                  <Badge variant="info" className="text-[10px] shrink-0">
                    VIDEO
                  </Badge>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{lightbox.title}</div>
                  <div className="text-[10px] text-muted-foreground truncate">
                    {lightbox.subtitle}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button size="sm" variant="outline" className="h-7 text-[11px]" asChild>
                  <a href={lightbox.url} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-3" />
                    新窗口原文件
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
              {lightbox.mediaKind === 'video' ? (
                <video
                  src={lightbox.url}
                  autoPlay
                  loop
                  muted
                  playsInline
                  controls
                  className="mx-auto max-h-[78vh] w-auto rounded"
                />
              ) : (
                <img
                  src={lightbox.url}
                  alt={lightbox.title}
                  className="mx-auto max-h-[78vh] w-auto rounded object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
