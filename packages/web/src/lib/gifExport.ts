import { GIFEncoder, applyPalette, quantize } from 'gifenc';

export type MediaKind = 'image' | 'gif' | 'video';

export interface GifSourceFrame {
  url: string;
  title: string;
  subtitle?: string;
}

export interface SynthesizedGifResult {
  blob: Blob;
  base64: string;
  width: number;
  height: number;
  frameCount: number;
  sizeBytes: number;
}

export function isVideoMedia(url?: string | null, mimeType?: string | null): boolean {
  const m = (mimeType || '').toLowerCase();
  if (m.startsWith('video/')) return true;
  if (!url) return false;
  return /\.(webm|mp4|mov|m4v)(\?.*)?$/i.test(url);
}

export function isGifMedia(url?: string | null, mimeType?: string | null): boolean {
  const m = (mimeType || '').toLowerCase();
  if (m === 'image/gif') return true;
  if (!url) return false;
  return /\.gif(\?.*)?$/i.test(url);
}

export function isImageMedia(url?: string | null, mimeType?: string | null): boolean {
  if (isVideoMedia(url, mimeType)) return false;
  const m = (mimeType || '').toLowerCase();
  if (m.startsWith('image/')) return true;
  if (!url) return false;
  return /\.(png|jpe?g|webp|svg|gif|bmp|avif)(\?.*)?$/i.test(url);
}

export function detectMediaKind(url?: string | null, mimeType?: string | null): MediaKind {
  if (isVideoMedia(url, mimeType)) return 'video';
  if (isGifMedia(url, mimeType)) return 'gif';
  return 'image';
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`无法加载图片：${url}`));
    img.src = url;
  });
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    let chunk = '';
    for (let j = 0; j < sub.length; j++) {
      chunk += String.fromCharCode(sub[j]);
    }
    binary += chunk;
  }
  return btoa(binary);
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 3 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

/**
 * Pure-browser animated GIF synthesizer powered by Canvas + gifenc (zero FFmpeg/WASM deps).
 * Automatically letterboxes mixed desktop/mobile aspect ratios on a clean dark-slate canvas
 * and stamps a compact bottom caption bar with step index & title.
 */
export async function buildGifFromShots(
  frames: GifSourceFrame[],
  opts?: {
    delayMs?: number;
    maxWidth?: number;
    maxFrames?: number;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<SynthesizedGifResult> {
  const delayMs = Math.max(200, Math.min(10000, opts?.delayMs ?? 1200));
  const maxWidth = Math.max(320, Math.min(1280, opts?.maxWidth ?? 860));
  const maxFrames = Math.max(1, Math.min(40, opts?.maxFrames ?? 24));

  const candidates = frames
    .filter((f) => Boolean(f.url) && !isVideoMedia(f.url))
    .slice(0, maxFrames);

  if (candidates.length === 0) {
    throw new Error('没有可用于合成 GIF 的静态截图帧');
  }

  const loaded: Array<{ img: HTMLImageElement; frame: GifSourceFrame }> = [];
  for (let i = 0; i < candidates.length; i++) {
    try {
      const img = await loadImage(candidates[i].url);
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        loaded.push({ img, frame: candidates[i] });
      }
    } catch {
      // Skip broken frame rather than aborting entire synthesis
    }
  }

  if (loaded.length === 0) {
    throw new Error('截图资源加载失败，无法合成 GIF');
  }

  // Use first frame's aspect ratio (clamped nicely to 16:9 / 4:3 range if first frame is tall mobile)
  const first = loaded[0].img;
  const rawW = first.naturalWidth;
  const rawH = first.naturalHeight;
  const hasLandscape = loaded.some((item) => item.img.naturalWidth >= item.img.naturalHeight);
  let targetW: number;
  let imageAreaH: number;

  if (hasLandscape && rawH > rawW) {
    // Mixed mobile + desktop screenshots: pick clean 16:10 stage so both desktop & mobile fit comfortably
    targetW = maxWidth;
    imageAreaH = Math.round(maxWidth * 0.62);
  } else {
    const scale = Math.min(1, maxWidth / rawW, Math.round(maxWidth * 0.72) / rawH);
    targetW = Math.max(320, Math.round(rawW * scale));
    imageAreaH = Math.max(200, Math.round(rawH * scale));
  }

  const captionH = 34;
  const totalH = imageAreaH + captionH;

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('浏览器 Canvas 上下文初始化失败');
  }

  const gif = GIFEncoder();

  for (let i = 0; i < loaded.length; i++) {
    const { img, frame } = loaded[i];

    // Dark slate background for clean letterboxing
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, targetW, totalH);

    // Fit image inside (targetW x imageAreaH) preserving aspect ratio
    const fitScale = Math.min(targetW / img.naturalWidth, imageAreaH / img.naturalHeight);
    const drawW = Math.round(img.naturalWidth * fitScale);
    const drawH = Math.round(img.naturalHeight * fitScale);
    const offsetX = Math.floor((targetW - drawW) / 2);
    const offsetY = Math.floor((imageAreaH - drawH) / 2);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

    // Bottom caption strip
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, imageAreaH, targetW, captionH);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, imageAreaH, targetW, 1);

    // Progress indicator pill on top of caption bar
    const progressW = Math.round(((i + 1) / loaded.length) * targetW);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, imageAreaH, progressW, 2);

    // Caption text
    ctx.font = '600 12px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.textBaseline = 'middle';
    const rightTag = 'VibeLens GIF';
    const rightTagW = ctx.measureText(rightTag).width + 24;
    const leftText = truncateText(
      ctx,
      `[${i + 1}/${loaded.length}] ${frame.title}`,
      Math.max(120, targetW - rightTagW - 16),
    );
    ctx.fillText(leftText, 12, imageAreaH + captionH / 2 + 1);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(rightTag, targetW - rightTagW + 12, imageAreaH + captionH / 2 + 1);

    const rgba = ctx.getImageData(0, 0, targetW, totalH).data;
    const palette = quantize(rgba, 256, { format: 'rgb565' });
    const index = applyPalette(rgba, palette, 'rgb565');

    gif.writeFrame(index, targetW, totalH, {
      palette,
      delay: delayMs,
      repeat: 0,
    });

    opts?.onProgress?.(i + 1, loaded.length);
    // Yield to browser UI thread so progress updates stay smooth
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  gif.finish();
  const bytes = gif.bytes();
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'image/gif',
  });
  const base64 = uint8ToBase64(bytes);

  return {
    blob,
    base64,
    width: targetW,
    height: totalH,
    frameCount: loaded.length,
    sizeBytes: bytes.byteLength,
  };
}

export interface ActionReplayGifInput {
  caseKey: string;
  title: string;
  status: string;
  durationLabel?: string;
  steps: Array<{ index: number; action: string; expected: string }>;
  expectedResult?: string;
  screenshotUrls: string[];
  delayMs?: number;
  onProgress?: (done: number, total: number) => void;
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  if (!text) return [];
  const chars = Array.from(text);
  const lines: string[] = [];
  let current = '';
  for (const ch of chars) {
    if (ch === '\n') {
      lines.push(current);
      current = '';
      if (lines.length >= maxLines) break;
      continue;
    }
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines) break;
    } else {
      current = next;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && chars.length > lines.join('').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = truncateText(ctx, `${last}…`, maxWidth);
  }
  return lines;
}

/**
 * Pure-browser Test Case Action Replay GIF synthesizer.
 * Works seamlessly across 3 scenarios:
 *  - Multi-screenshot cases: pairs each screenshot with its step action banner
 *  - Single-screenshot E2E cases: animates each step action over the real UI capture + final outcome frame
 *  - Pure Unit/API cases (0 screenshots): renders an animated step-by-step execution flow diagram
 */
export async function buildActionReplayGif(
  input: ActionReplayGifInput,
): Promise<SynthesizedGifResult> {
  const delayMs = Math.max(400, Math.min(6000, input.delayMs ?? 1500));
  const width = 820;
  const headerH = 44;
  const footerH = 112;
  const stageH = 364;
  const height = headerH + stageH + footerH;

  const loadedImages: HTMLImageElement[] = [];
  for (const url of input.screenshotUrls.filter((u) => Boolean(u) && !isVideoMedia(u)).slice(0, 16)) {
    try {
      const img = await loadImage(url);
      if (img.naturalWidth > 0 && img.naturalHeight > 0) loadedImages.push(img);
    } catch {
      // skip unreachable screenshot
    }
  }

  const steps =
    input.steps.length > 0
      ? input.steps
      : [
          {
            index: 1,
            action: `执行测试用例 ${input.caseKey}：${input.title}`,
            expected: input.expectedResult || '断言验证通过',
          },
        ];

  const totalActionFrames = Math.max(steps.length, loadedImages.length);
  const totalFrames = totalActionFrames + 1; // +1 summary outcome frame

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('浏览器 Canvas 初始化失败');

  const isPassed = input.status === 'passed';
  const isFailed = input.status === 'failed' || input.status === 'blocked';
  const statusColor = isPassed ? '#10b981' : isFailed ? '#f43f5e' : '#f59e0b';
  const statusLabel = isPassed
    ? `PASSED${input.durationLabel ? ` · ${input.durationLabel}` : ''}`
    : isFailed
      ? `FAILED${input.durationLabel ? ` · ${input.durationLabel}` : ''}`
      : input.status.toUpperCase();

  const gif = GIFEncoder();

  for (let i = 0; i < totalFrames; i += 1) {
    const isSummary = i === totalFrames - 1;
    const stepIdx = Math.min(i, steps.length - 1);
    const activeStep = steps[stepIdx];

    // Full background
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, width, height);

    // Header Bar
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, width, headerH);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, headerH - 1, width, 1);

    ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#38bdf8';
    ctx.textBaseline = 'middle';
    ctx.fillText(input.caseKey, 16, headerH / 2);
    const keyW = ctx.measureText(input.caseKey).width + 26;

    // Status pill on right
    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    const badgeW = ctx.measureText(statusLabel).width + 20;
    const badgeX = width - badgeW - 14;
    ctx.fillStyle = statusColor;
    ctx.beginPath();
    ctx.roundRect(badgeX, 11, badgeW, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(statusLabel, badgeX + 10, headerH / 2);

    // Case title
    ctx.font = '600 13px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.fillStyle = '#f8fafc';
    const titleStr = truncateText(ctx, input.title, Math.max(160, badgeX - keyW - 16));
    ctx.fillText(titleStr, keyW, headerH / 2);

    // Stage area
    const stageTop = headerH;
    if (loadedImages.length > 0) {
      const img = loadedImages[Math.min(i, loadedImages.length - 1)];
      const fitScale = Math.min((width - 24) / img.naturalWidth, (stageH - 18) / img.naturalHeight);
      // Subtle focus pulse across steps when reusing the same E2E screenshot
      const pulse = !isSummary && loadedImages.length === 1 ? 1 + (i % 2) * 0.015 : 1;
      const drawW = Math.round(img.naturalWidth * fitScale * pulse);
      const drawH = Math.round(img.naturalHeight * fitScale * pulse);
      const ox = Math.floor((width - drawW) / 2);
      const oy = stageTop + Math.floor((stageH - drawH) / 2);

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, stageTop, width, stageH);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, ox, oy, drawW, drawH);
      ctx.restore();

      // Floating top-left action badge
      const pillText = isSummary
        ? isPassed
          ? `✓ 测试执行完毕 · ${steps.length} 步全部通过`
          : `✗ 测试执行完毕 · 状态 ${input.status}`
        : `▶ 动作 ${stepIdx + 1} / ${steps.length}`;
      ctx.font = '700 12px ui-sans-serif, system-ui, sans-serif';
      const pw = ctx.measureText(pillText).width + 24;
      ctx.fillStyle = isSummary ? statusColor : 'rgba(2, 6, 23, 0.86)';
      ctx.beginPath();
      ctx.roundRect(14, stageTop + 12, pw, 26, 6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(pillText, 26, stageTop + 25);
    } else {
      // Visual animated step flow for Unit/API tests without UI screenshots
      const maxVisible = Math.min(steps.length, 4);
      const startIdx = Math.max(0, Math.min(stepIdx - 1, steps.length - maxVisible));
      const slice = steps.slice(startIdx, startIdx + maxVisible);
      const cardH = 74;
      const gap = 12;
      const totalStackH = slice.length * cardH + (slice.length - 1) * gap;
      let y = stageTop + Math.floor((stageH - totalStackH) / 2);

      for (const s of slice) {
        const sIndex = s.index - 1;
        const isDone = isSummary ? isPassed : sIndex < stepIdx;
        const isActive = !isSummary && sIndex === stepIdx;
        ctx.fillStyle = isActive ? '#0f1d35' : '#0f172a';
        ctx.strokeStyle = isActive ? '#38bdf8' : isDone ? '#10b981' : '#1e293b';
        ctx.lineWidth = isActive ? 2 : 1;
        ctx.beginPath();
        ctx.roundRect(36, y, width - 72, cardH, 10);
        ctx.fill();
        ctx.stroke();

        // Step circle
        ctx.fillStyle = isActive ? '#38bdf8' : isDone ? '#10b981' : '#334155';
        ctx.beginPath();
        ctx.arc(64, y + cardH / 2, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 12px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(isDone ? '✓' : String(s.index), 64, y + cardH / 2 + 1);
        ctx.textAlign = 'left';

        ctx.font = '600 13px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = isActive ? '#ffffff' : '#e2e8f0';
        ctx.fillText(truncateText(ctx, s.action, width - 140), 92, y + 25);

        ctx.font = '500 11px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = isDone || isActive ? '#34d399' : '#94a3b8';
        ctx.fillText(
          truncateText(ctx, `预期验证：${s.expected || '断言通过'}`, width - 140),
          92,
          y + 50,
        );

        y += cardH + gap;
      }
    }

    // Bottom Action Caption Panel
    const footTop = headerH + stageH;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, footTop, width, footerH);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, footTop, width, 1);

    // Animated progress bar
    const progW = Math.round(((i + 1) / totalFrames) * width);
    ctx.fillStyle = isSummary ? statusColor : '#38bdf8';
    ctx.fillRect(0, footTop, progW, 3);

    if (isSummary) {
      ctx.font = '700 15px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = statusColor;
      ctx.fillText(
        isPassed
          ? `✓ 测试通过 · 共执行 ${steps.length} 个动作步骤`
          : `✗ 测试结果：${input.status.toUpperCase()}`,
        18,
        footTop + 34,
      );
      ctx.font = '500 12px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = '#cbd5e1';
      const expLines = wrapLines(
        ctx,
        `最终验收预期：${input.expectedResult || steps[steps.length - 1]?.expected || '所有断言通过'}`,
        width - 36,
        2,
      );
      expLines.forEach((line, idx) => {
        ctx.fillText(line, 18, footTop + 62 + idx * 19);
      });
    } else {
      ctx.font = '700 13px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = '#f8fafc';
      const actLines = wrapLines(
        ctx,
        `▶ 执行动作 [${activeStep.index}/${steps.length}]：${activeStep.action}`,
        width - 36,
        2,
      );
      actLines.forEach((line, idx) => {
        ctx.fillText(line, 18, footTop + 26 + idx * 19);
      });

      ctx.font = '500 12px ui-sans-serif, system-ui, sans-serif';
      ctx.fillStyle = '#34d399';
      const expText = truncateText(
        ctx,
        `✓ 预期验证：${activeStep.expected || input.expectedResult || '符合预期'}`,
        width - 36,
      );
      ctx.fillText(expText, 18, footTop + 78);
    }

    ctx.font = '500 10px ui-monospace, monospace';
    ctx.fillStyle = '#64748b';
    ctx.fillText(`VibeLens Action Replay GIF · Frame ${i + 1}/${totalFrames}`, 18, footTop + 99);

    const rgba = ctx.getImageData(0, 0, width, height).data;
    const palette = quantize(rgba, 256, { format: 'rgb565' });
    const index = applyPalette(rgba, palette, 'rgb565');

    gif.writeFrame(index, width, height, {
      palette,
      delay: isSummary ? Math.round(delayMs * 1.4) : delayMs,
      repeat: 0,
    });

    input.onProgress?.(i + 1, totalFrames);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }

  gif.finish();
  const bytes = gif.bytes();
  const blob = new Blob(
    [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
    { type: 'image/gif' },
  );
  return {
    blob,
    base64: uint8ToBase64(bytes),
    width,
    height,
    frameCount: totalFrames,
    sizeBytes: bytes.byteLength,
  };
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
