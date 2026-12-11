import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { TestCaseDTO, TestStep } from '@vibelens/shared';
import { api } from '@/lib/api';
import {
  buildActionReplayGif,
  detectMediaKind,
  downloadBlob,
  isImageMedia,
} from '@/lib/gifExport';
import { cn, formatDuration } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const SPEED_OPTIONS = [
  { ms: 900, label: '0.9s' },
  { ms: 1500, label: '1.5s' },
  { ms: 2400, label: '2.4s' },
] as const;

interface MindMapCaseReplayPanelProps {
  testCase: TestCaseDTO;
  onOpenEvidenceDrawer: (resultId: number) => void;
}

export function MindMapCaseReplayPanel({
  testCase,
  onOpenEvidenceDrawer,
}: MindMapCaseReplayPanelProps) {
  const resultId = testCase.lastResultId ?? null;

  const { data: result, isLoading: loadingResult } = useQuery({
    queryKey: ['result-detail', resultId],
    queryFn: () => api.getResultDetail(resultId!),
    enabled: resultId !== null,
  });

  const artifacts = result?.artifacts ?? [];

  const nativeGifs = useMemo(
    () => artifacts.filter((a) => Boolean(a.url) && detectMediaKind(a.url, a.mimeType) === 'gif'),
    [artifacts],
  );
  const videos = useMemo(
    () => artifacts.filter((a) => Boolean(a.url) && detectMediaKind(a.url, a.mimeType) === 'video'),
    [artifacts],
  );
  const screenshots = useMemo(
    () =>
      artifacts.filter(
        (a) =>
          Boolean(a.url) &&
          detectMediaKind(a.url, a.mimeType) !== 'gif' &&
          isImageMedia(a.url, a.mimeType),
      ),
    [artifacts],
  );

  const steps: TestStep[] = useMemo(() => {
    const raw = testCase.latestVersion.steps ?? [];
    if (raw.length > 0) return raw;
    return [
      {
        index: 1,
        action: `执行用例 ${testCase.caseKey}：${testCase.latestVersion.title}`,
        expected: testCase.latestVersion.expectedResult || '断言验证通过',
      },
    ];
  }, [testCase]);

  const effectiveStatus = result?.status ?? testCase.effectiveStatus ?? 'untested';
  const durationMs = result?.durationMs ?? testCase.lastDurationMs ?? null;
  const isPassed = effectiveStatus === 'passed';
  const isFailed = effectiveStatus === 'failed' || effectiveStatus === 'blocked';
  const isUntested = effectiveStatus === 'untested';

  // Playback state for interactive GIF action replay
  const totalActionFrames = Math.max(steps.length, screenshots.length, 1);
  const totalFrames = totalActionFrames + 1; // final frame = outcome summary

  const [isPlaying, setIsPlaying] = useState(true);
  const [frameIdx, setFrameIdx] = useState(0);
  const [speedMs, setSpeedMs] = useState<number>(1500);
  const [activeNativeIdx, setActiveNativeIdx] = useState(0);
  const [lightboxMedia, setLightboxMedia] = useState<{
    url: string;
    isVideo: boolean;
    label: string;
  } | null>(null);

  // Real browser GIF export state
  const [exportingGif, setExportingGif] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // Reset cleanly whenever user clicks a different test case node
  useEffect(() => {
    setFrameIdx(0);
    setIsPlaying(true);
    setActiveNativeIdx(0);
    setExportSuccess(null);
    setExportError(null);
    setExportProgress(null);
  }, [testCase.caseKey, resultId]);

  const hasNativeGif = nativeGifs.length > 0;
  const hasNativeVideo = !hasNativeGif && videos.length > 0;
  const useInteractiveReplay = !hasNativeGif && !hasNativeVideo;

  useEffect(() => {
    if (!useInteractiveReplay || !isPlaying || totalFrames <= 1) return;
    const isSummaryNow = frameIdx === totalFrames - 1;
    const delay = isSummaryNow ? Math.round(speedMs * 1.35) : speedMs;
    const timer = window.setTimeout(() => {
      setFrameIdx((prev) => (prev + 1) % totalFrames);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [useInteractiveReplay, isPlaying, frameIdx, totalFrames, speedMs]);

  const isSummaryFrame = frameIdx >= totalActionFrames;
  const activeStepIdx = Math.min(frameIdx, steps.length - 1);
  const activeStep = steps[activeStepIdx];
  const activeShot =
    screenshots.length > 0 ? screenshots[Math.min(frameIdx, screenshots.length - 1)] : null;

  const modeBadge = hasNativeGif
    ? { label: '原生 GIF 动图', className: 'bg-violet-600 text-white border-transparent' }
    : hasNativeVideo
      ? { label: '录屏动图', className: 'bg-sky-600 text-white border-transparent' }
      : screenshots.length > 1
        ? { label: `实测多帧动图 (${screenshots.length})`, className: 'bg-violet-600 text-white border-transparent' }
        : screenshots.length === 1
          ? { label: '实测界面 · 动作回放', className: 'bg-violet-500/15 text-violet-700 border-violet-500/30 dark:text-violet-300' }
          : { label: '动作步骤流动画', className: 'bg-indigo-500/15 text-indigo-700 border-indigo-500/30 dark:text-indigo-300' };

  const handleExportActionGif = async () => {
    if (exportingGif) return;
    setExportingGif(true);
    setExportError(null);
    setExportSuccess(null);
    setExportProgress({ done: 0, total: totalFrames });
    try {
      const res = await buildActionReplayGif({
        caseKey: testCase.caseKey,
        title: testCase.latestVersion.title,
        status: effectiveStatus,
        durationLabel: durationMs != null ? formatDuration(durationMs) : undefined,
        steps: steps.map((s, idx) => ({
          index: s.index ?? idx + 1,
          action: s.action,
          expected: s.expected || '',
        })),
        expectedResult: testCase.latestVersion.expectedResult,
        screenshotUrls: screenshots.map((s) => s.url),
        delayMs: speedMs,
        onProgress: (done, total) => setExportProgress({ done, total }),
      });
      const fileName = `${testCase.caseKey.toLowerCase()}-action-replay.gif`;
      downloadBlob(res.blob, fileName);
      const kb = Math.max(1, Math.round(res.sizeBytes / 1024));
      setExportSuccess(`已导出 ${fileName}（${res.frameCount} 帧 · ${kb} KB）`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'GIF 合成失败');
    } finally {
      setExportingGif(false);
      setExportProgress(null);
    }
  };

  const handleStepClick = (idx: number) => {
    setFrameIdx(idx);
    setIsPlaying(false);
  };

  // Visible window of steps inside the 0-screenshot dark stage
  const stageStepWindow = useMemo(() => {
    const maxVisible = Math.min(steps.length, 4);
    const startIdx = Math.max(0, Math.min(activeStepIdx - 1, steps.length - maxVisible));
    return steps.slice(startIdx, startIdx + maxVisible).map((s, offset) => ({
      step: s,
      globalIdx: startIdx + offset,
    }));
  }, [steps, activeStepIdx]);

  return (
    <div className="space-y-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
          <Film className="size-3.5 text-violet-500" />
          <span>测试执行动作 · GIF 回放</span>
        </div>
        <Badge variant="outline" className={cn('text-[10px] font-medium', modeBadge.className)}>
          {modeBadge.label}
        </Badge>
      </div>

      {/* Main GIF / Action Replay Stage */}
      <div className="overflow-hidden rounded-xl border border-border bg-[#090d16] text-slate-100 shadow-xs">
        {loadingResult && resultId !== null ? (
          <div className="flex h-48 items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="size-4 animate-spin text-sky-400" />
            <span>正在加载执行画面与动作证据...</span>
          </div>
        ) : hasNativeGif ? (
          /* Mode 1: Native animated .gif artifact */
          <div>
            <div className="relative flex min-h-44 items-center justify-center bg-black p-2">
              <img
                src={nativeGifs[Math.min(activeNativeIdx, nativeGifs.length - 1)].url}
                alt={nativeGifs[Math.min(activeNativeIdx, nativeGifs.length - 1)].label}
                className="max-h-60 w-full cursor-zoom-in rounded object-contain"
                onClick={() => {
                  const g = nativeGifs[Math.min(activeNativeIdx, nativeGifs.length - 1)];
                  setLightboxMedia({ url: g.url, isVideo: false, label: g.label });
                }}
              />
              <button
                type="button"
                title="全屏放大查看 GIF"
                onClick={() => {
                  const g = nativeGifs[Math.min(activeNativeIdx, nativeGifs.length - 1)];
                  setLightboxMedia({ url: g.url, isVideo: false, label: g.label });
                }}
                className="absolute right-2.5 top-2.5 flex size-7 items-center justify-center rounded-md bg-black/70 text-slate-200 hover:bg-black/90 cursor-pointer"
              >
                <Maximize2 className="size-3.5" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/90 px-3 py-2 text-[11px]">
              <span className="truncate text-slate-300">
                {nativeGifs[Math.min(activeNativeIdx, nativeGifs.length - 1)].label || '执行过程 GIF 动图'}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {nativeGifs.length > 1 &&
                  nativeGifs.map((g, i) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setActiveNativeIdx(i)}
                      className={cn(
                        'rounded px-1.5 py-0.5 font-mono text-[10px] cursor-pointer',
                        i === activeNativeIdx
                          ? 'bg-violet-600 text-white'
                          : 'bg-slate-800 text-slate-400 hover:text-white',
                      )}
                    >
                      #{i + 1}
                    </button>
                  ))}
                <a
                  href={nativeGifs[Math.min(activeNativeIdx, nativeGifs.length - 1)].url}
                  download={`${testCase.caseKey.toLowerCase()}.gif`}
                  className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-slate-700"
                >
                  <Download className="size-3" />
                  下载 GIF
                </a>
              </div>
            </div>
          </div>
        ) : hasNativeVideo ? (
          /* Mode 2: Native looping video artifact */
          <div>
            <div className="relative bg-black p-2">
              <video
                src={videos[0].url}
                autoPlay
                loop
                muted
                playsInline
                controls
                className="max-h-60 w-full rounded object-contain"
              />
              <button
                type="button"
                title="全屏放大查看录屏"
                onClick={() =>
                  setLightboxMedia({
                    url: videos[0].url,
                    isVideo: true,
                    label: videos[0].label || '测试执行录屏',
                  })
                }
                className="absolute right-2.5 top-2.5 flex size-7 items-center justify-center rounded-md bg-black/70 text-slate-200 hover:bg-black/90 cursor-pointer"
              >
                <Maximize2 className="size-3.5" />
              </button>
            </div>
          </div>
        ) : (
          /* Mode 3: Interactive Auto-Playing Action Replay (screenshots + steps OR step flow animation) */
          <div>
            {activeShot ? (
              <div className="relative overflow-hidden bg-slate-950">
                <div className="flex h-52 items-center justify-center overflow-hidden p-2">
                  <img
                    src={activeShot.url}
                    alt={activeShot.label || testCase.latestVersion.title}
                    onClick={() =>
                      setLightboxMedia({
                        url: activeShot.url,
                        isVideo: false,
                        label: activeShot.label || `${testCase.caseKey} 执行画面`,
                      })
                    }
                    className={cn(
                      'max-h-full w-full cursor-zoom-in rounded object-contain transition-transform duration-700 ease-out',
                      !isSummaryFrame && screenshots.length === 1 && frameIdx % 2 === 1
                        ? 'scale-[1.025]'
                        : 'scale-100',
                    )}
                  />
                </div>

                {/* Floating Action Step Pill */}
                <div
                  className={cn(
                    'absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold shadow-sm backdrop-blur-xs',
                    isSummaryFrame
                      ? isPassed
                        ? 'bg-emerald-600/95 text-white'
                        : isFailed
                          ? 'bg-rose-600/95 text-white'
                          : 'bg-amber-600/95 text-white'
                      : 'bg-slate-950/85 text-sky-300 border border-sky-500/30',
                  )}
                >
                  {isSummaryFrame ? (
                    isPassed ? (
                      <>
                        <CheckCircle2 className="size-3" />
                        <span>执行完成 · 通过</span>
                      </>
                    ) : isFailed ? (
                      <>
                        <XCircle className="size-3" />
                        <span>执行完成 · 失败</span>
                      </>
                    ) : (
                      <span>当前状态：{effectiveStatus}</span>
                    )
                  ) : (
                    <>
                      <span className="size-1.5 rounded-full bg-sky-400 animate-pulse" />
                      <span>
                        ▶ 动作 {activeStepIdx + 1} / {steps.length}
                      </span>
                    </>
                  )}
                </div>

                {/* Zoom Trigger */}
                <button
                  type="button"
                  title="放大查看测试界面"
                  onClick={() =>
                    setLightboxMedia({
                      url: activeShot.url,
                      isVideo: false,
                      label: activeShot.label || `${testCase.caseKey} 执行画面`,
                    })
                  }
                  className="absolute right-2.5 top-2.5 flex size-7 items-center justify-center rounded-md bg-slate-950/75 text-slate-200 hover:bg-slate-900 cursor-pointer"
                >
                  <Maximize2 className="size-3.5" />
                </button>
              </div>
            ) : (
              /* Animated Step-by-Step Execution Flow Stage for Unit/API cases without screenshots */
              <div className="bg-gradient-to-b from-slate-950 via-[#0b1220] to-slate-950 p-3">
                <div className="mb-2 flex items-center justify-between text-[10px] text-slate-400">
                  <span className="inline-flex items-center gap-1 font-mono text-sky-400">
                    <Sparkles className="size-3" />
                    {testCase.caseType.toUpperCase()} 动作流回放
                  </span>
                  <span className="font-mono">
                    {isSummaryFrame
                      ? isPassed
                        ? 'PASSED'
                        : isFailed
                          ? 'FAILED'
                          : effectiveStatus.toUpperCase()
                      : `STEP ${activeStepIdx + 1}/${steps.length}`}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {stageStepWindow.map(({ step, globalIdx }) => {
                    const done = isSummaryFrame ? isPassed : globalIdx < activeStepIdx;
                    const active = !isSummaryFrame && globalIdx === activeStepIdx;
                    return (
                      <button
                        key={`${step.index}-${globalIdx}`}
                        type="button"
                        onClick={() => handleStepClick(globalIdx)}
                        className={cn(
                          'flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left cursor-pointer',
                          active
                            ? 'border-sky-400/80 bg-sky-500/15 shadow-[0_0_12px_rgba(56,189,248,0.16)]'
                            : done
                              ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
                              : 'border-slate-800 bg-slate-900/60 opacity-75 hover:opacity-100',
                        )}
                      >
                        <span
                          className={cn(
                            'mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold',
                            active
                              ? 'bg-sky-400 text-slate-950'
                              : done
                                ? 'bg-emerald-500 text-white'
                                : 'bg-slate-700 text-slate-300',
                          )}
                        >
                          {done ? '✓' : step.index ?? globalIdx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div
                            className={cn(
                              'text-[11px] font-medium leading-snug line-clamp-2',
                              active ? 'text-white' : 'text-slate-200',
                            )}
                          >
                            {step.action}
                          </div>
                          {step.expected && (
                            <div className="mt-0.5 text-[10px] text-emerald-400/90 truncate">
                              预期：{step.expected}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Animated Progress Strip */}
            <div className="h-1 w-full bg-slate-800">
              <div
                className={cn(
                  'h-full transition-all duration-300',
                  isSummaryFrame
                    ? isPassed
                      ? 'bg-emerald-500'
                      : isFailed
                        ? 'bg-rose-500'
                        : 'bg-amber-400'
                    : 'bg-sky-400',
                )}
                style={{ width: `${Math.round(((frameIdx + 1) / totalFrames) * 100)}%` }}
              />
            </div>

            {/* Active Action Caption Overlay */}
            <div className="border-t border-slate-800/80 bg-slate-950 px-3 py-2.5 space-y-1">
              {isSummaryFrame ? (
                <>
                  <div
                    className={cn(
                      'text-xs font-semibold flex items-center gap-1.5',
                      isPassed
                        ? 'text-emerald-400'
                        : isFailed
                          ? 'text-rose-400'
                          : 'text-amber-300',
                    )}
                  >
                    {isPassed ? (
                      <CheckCircle2 className="size-3.5 shrink-0" />
                    ) : isFailed ? (
                      <XCircle className="size-3.5 shrink-0" />
                    ) : (
                      <Circle className="size-3.5 shrink-0" />
                    )}
                    <span>
                      {isPassed
                        ? `测试通过 · 共 ${steps.length} 个执行动作${durationMs != null ? ` (${formatDuration(durationMs)})` : ''}`
                        : isFailed
                          ? `测试失败 · 请查看下方报错或完整证据链`
                          : isUntested
                            ? `尚未执行 · 已编排 ${steps.length} 个测试动作`
                            : `测试状态：${effectiveStatus}`}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-300 line-clamp-2">
                    验收标准：{testCase.latestVersion.expectedResult || activeStep?.expected || '所有断言验证通过'}
                  </p>
                </>
              ) : (
                <>
                  <div className="text-[11px] font-semibold leading-snug text-white">
                    <span className="mr-1 font-mono text-sky-400">
                      [{activeStep.index ?? activeStepIdx + 1}/{steps.length}]
                    </span>
                    {activeStep.action}
                  </div>
                  <div className="text-[11px] leading-snug text-emerald-400/95">
                    ✓ 预期验证：{activeStep.expected || testCase.latestVersion.expectedResult || '符合预期'}
                  </div>
                </>
              )}
            </div>

            {/* Playback & Real GIF Export Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-800 bg-slate-900/95 px-2.5 py-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title={isPlaying ? '暂停动图回放' : '播放动图回放'}
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex h-6 items-center gap-1 rounded bg-sky-500/20 px-2 text-[11px] font-medium text-sky-300 hover:bg-sky-500/30 cursor-pointer"
                >
                  {isPlaying ? <Pause className="size-3" /> : <Play className="size-3" />}
                  <span>{isPlaying ? '暂停' : '播放'}</span>
                </button>
                <button
                  type="button"
                  title="上一帧"
                  onClick={() => {
                    setIsPlaying(false);
                    setFrameIdx((prev) => (prev - 1 + totalFrames) % totalFrames);
                  }}
                  className="flex size-6 items-center justify-center rounded bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
                >
                  <SkipBack className="size-3" />
                </button>
                <button
                  type="button"
                  title="下一帧"
                  onClick={() => {
                    setIsPlaying(false);
                    setFrameIdx((prev) => (prev + 1) % totalFrames);
                  }}
                  className="flex size-6 items-center justify-center rounded bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
                >
                  <SkipForward className="size-3" />
                </button>
                <span className="ml-1 font-mono text-[10px] text-slate-400 tabular-nums">
                  {frameIdx + 1}/{totalFrames}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="inline-flex rounded bg-slate-800 p-0.5">
                  {SPEED_OPTIONS.map((opt) => (
                    <button
                      key={opt.ms}
                      type="button"
                      onClick={() => setSpeedMs(opt.ms)}
                      className={cn(
                        'rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors cursor-pointer',
                        speedMs === opt.ms
                          ? 'bg-slate-600 text-white'
                          : 'text-slate-400 hover:text-slate-200',
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={exportingGif}
                  onClick={handleExportActionGif}
                  title="在浏览器实时合成为真实可循环播放的 GIF89a 动图并下载"
                  className="inline-flex h-6 items-center gap-1 rounded bg-violet-600 px-2 text-[11px] font-medium text-white hover:bg-violet-500 disabled:opacity-60 cursor-pointer"
                >
                  {exportingGif ? (
                    <>
                      <Loader2 className="size-3 animate-spin" />
                      <span>
                        {exportProgress
                          ? `${exportProgress.done}/${exportProgress.total}`
                          : '合成中'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Download className="size-3" />
                      <span>导出 .gif</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Export Result Banner */}
      {exportSuccess && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-700 dark:text-emerald-300">
          ✓ {exportSuccess}
        </div>
      )}
      {exportError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-700 dark:text-rose-300">
          {exportError}
        </div>
      )}

      {/* Failure Error Preview */}
      {result?.errorMessage && (
        <div className="rounded-lg border border-rose-500/35 bg-rose-500/8 p-2.5 text-[11px]">
          <div className="flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400">
            <AlertTriangle className="size-3.5 shrink-0" />
            <span>最近一次失败原因</span>
          </div>
          <p className="mt-1 font-mono text-[10.5px] leading-relaxed text-foreground/90 break-all line-clamp-4">
            {result.errorMessage}
          </p>
        </div>
      )}

      {/* Interactive Step-by-Step Action List */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-muted-foreground">
            执行动作清单 ({steps.length} 步)
          </span>
          {useInteractiveReplay && (
            <span className="text-[10px] text-muted-foreground">点击任意步骤定位画面</span>
          )}
        </div>
        <div className="space-y-1">
          {steps.map((step, idx) => {
            const isActive = useInteractiveReplay && !isSummaryFrame && activeStepIdx === idx;
            const isCompleted =
              useInteractiveReplay && (isSummaryFrame ? isPassed : idx < activeStepIdx);
            return (
              <button
                key={`${step.index}-${idx}`}
                type="button"
                onClick={() => useInteractiveReplay && handleStepClick(idx)}
                className={cn(
                  'flex w-full items-start gap-2 rounded-lg border px-2.5 py-1.5 text-left',
                  useInteractiveReplay && 'cursor-pointer',
                  isActive
                    ? 'border-sky-500/60 bg-sky-500/10'
                    : 'border-border/70 bg-muted/20 hover:bg-muted/50',
                )}
              >
                <span
                  className={cn(
                    'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold',
                    isActive
                      ? 'bg-sky-500 text-white'
                      : isCompleted
                        ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                        : 'bg-muted text-muted-foreground',
                  )}
                >
                  {isCompleted ? '✓' : step.index ?? idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-medium leading-snug text-foreground">
                    {step.action}
                  </div>
                  {step.expected && (
                    <div className="mt-0.5 text-[10px] leading-snug text-muted-foreground">
                      预期：{step.expected}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Full Evidence Drawer Trigger */}
      {resultId !== null && (
        <Button
          size="sm"
          variant="outline"
          className="w-full justify-center text-xs"
          onClick={() => onOpenEvidenceDrawer(resultId)}
        >
          <ExternalLink className="size-3.5" />
          查看完整证据链（断言 Diff / 日志 / 人工裁决）
        </Button>
      )}

      {/* Fullscreen Lightbox */}
      {lightboxMedia && (
        <div
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-black/88 p-6"
          onClick={() => setLightboxMedia(null)}
        >
          <div className="text-xs font-medium text-slate-200">{lightboxMedia.label}</div>
          {lightboxMedia.isVideo ? (
            <video
              src={lightboxMedia.url}
              autoPlay
              loop
              muted
              playsInline
              controls
              onClick={(e) => e.stopPropagation()}
              className="max-h-[85vh] max-w-[92vw] rounded-lg border border-white/15 shadow-2xl"
            />
          ) : (
            <img
              src={lightboxMedia.url}
              alt={lightboxMedia.label}
              className="max-h-[85vh] max-w-[92vw] rounded-lg border border-white/15 shadow-2xl"
            />
          )}
          <div className="text-[11px] text-slate-400">点击任意空白处关闭预览</div>
        </div>
      )}
    </div>
  );
}
