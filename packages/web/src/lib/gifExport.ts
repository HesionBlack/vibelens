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
