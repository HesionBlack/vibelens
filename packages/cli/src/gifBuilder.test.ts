import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import { describe, it, expect } from 'vitest';
import { encodePngFilesToGif, resolveFramePaths } from './gifBuilder.js';

function writeSolidPng(filePath: string, width: number, height: number, r: number, g: number, b: number) {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = r;
    png.data[i + 1] = g;
    png.data[i + 2] = b;
    png.data[i + 3] = 255;
  }
  fs.writeFileSync(filePath, PNG.sync.write(png));
}

describe('@vibelens/cli gifBuilder', () => {
  it('encodes multiple PNG frames of mixed sizes into a valid GIF89a animation', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibelens-gif-'));
    try {
      const f1 = path.join(tmpDir, 'step-1.png');
      const f2 = path.join(tmpDir, 'step-2.png');
      writeSolidPng(f1, 64, 48, 16, 185, 129);
      writeSolidPng(f2, 32, 48, 59, 130, 246);

      const resolved = resolveFramePaths(tmpDir);
      expect(resolved).toHaveLength(2);

      const out = encodePngFilesToGif(resolved, { delayMs: 800, maxWidth: 320 });
      expect(out.frameCount).toBe(2);
      expect(out.width).toBe(64);
      expect(out.height).toBe(48);
      expect(out.buffer.subarray(0, 6).toString('ascii')).toBe('GIF89a');
      expect(out.buffer.length).toBeGreaterThan(100);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
