import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { PNG } from 'pngjs';
import type * as GifencMod from 'gifenc';

const require = createRequire(import.meta.url);
const { GIFEncoder, quantize, applyPalette } = require('gifenc') as typeof GifencMod;

export interface GifBuildOptions {
  delayMs?: number;
  maxWidth?: number;
}

/**
 * Resolve comma-separated PNG file paths or a directory containing PNGs.
 */
export function resolveFramePaths(framesSpec: string): string[] {
  const tokens = framesSpec
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const files: string[] = [];
  for (const token of tokens) {
    const abs = path.resolve(token);
    if (!fs.existsSync(abs)) {
      throw new Error(`帧文件或目录不存在: ${abs}`);
    }
    const stat = fs.statSync(abs);
    if (stat.isDirectory()) {
      const children = fs
        .readdirSync(abs)
        .filter((name) => /\.png$/i.test(name))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      for (const child of children) {
        files.push(path.join(abs, child));
      }
    } else {
      files.push(abs);
    }
  }

  if (files.length === 0) {
    throw new Error('未找到可用于合成 GIF 的 PNG 帧文件');
  }
  return files;
}

function resizeAndLetterboxRgba(
  src: Uint8Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): Uint8Array {
  const dst = new Uint8Array(dstW * dstH * 4);
  // Fill dark slate background (#0f172a)
  for (let i = 0; i < dst.length; i += 4) {
    dst[i] = 15;
    dst[i + 1] = 23;
    dst[i + 2] = 42;
    dst[i + 3] = 255;
  }

  const scale = Math.min(dstW / srcW, dstH / srcH);
  const drawW = Math.max(1, Math.round(srcW * scale));
  const drawH = Math.max(1, Math.round(srcH * scale));
  const offsetX = Math.floor((dstW - drawW) / 2);
  const offsetY = Math.floor((dstH - drawH) / 2);

  for (let y = 0; y < drawH; y += 1) {
    const srcY = Math.min(srcH - 1, Math.floor((y / drawH) * srcH));
    for (let x = 0; x < drawW; x += 1) {
      const srcX = Math.min(srcW - 1, Math.floor((x / drawW) * srcW));
      const si = (srcY * srcW + srcX) * 4;
      const di = ((y + offsetY) * dstW + (x + offsetX)) * 4;
      dst[di] = src[si];
      dst[di + 1] = src[si + 1];
      dst[di + 2] = src[si + 2];
      dst[di + 3] = 255;
    }
  }
  return dst;
}

/**
 * Pure-JS PNG sequence -> looping GIF89a synthesizer (zero FFmpeg/native deps).
 */
export function encodePngFilesToGif(
  framePaths: string[],
  opts: GifBuildOptions = {},
): { buffer: Buffer; width: number; height: number; frameCount: number } {
  if (framePaths.length === 0) {
    throw new Error('至少需要 1 张 PNG 帧来合成 GIF');
  }
  const delayMs = Math.max(150, opts.delayMs ?? 1200);
  const maxWidth = Math.max(240, Math.min(1440, opts.maxWidth ?? 960));

  const decoded = framePaths.map((fp) => {
    const raw = fs.readFileSync(fp);
    return PNG.sync.read(raw);
  });

  // Use first frame's aspect ratio capped by maxWidth
  const first = decoded[0];
  const scale = first.width > maxWidth ? maxWidth / first.width : 1;
  const outW = Math.max(16, Math.round(first.width * scale));
  const outH = Math.max(16, Math.round(first.height * scale));

  const gif = GIFEncoder();
  for (let i = 0; i < decoded.length; i += 1) {
    const img = decoded[i];
    const rgba =
      img.width === outW && img.height === outH
        ? new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength)
        : resizeAndLetterboxRgba(
            new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength),
            img.width,
            img.height,
            outW,
            outH,
          );
    const palette = quantize(rgba, 256, { format: 'rgb565' });
    const indexed = applyPalette(rgba, palette, 'rgb565');
    gif.writeFrame(indexed, outW, outH, {
      palette,
      delay: delayMs,
      repeat: i === 0 ? 0 : undefined,
    });
  }
  gif.finish();
  return {
    buffer: Buffer.from(gif.bytes()),
    width: outW,
    height: outH,
    frameCount: decoded.length,
  };
}
