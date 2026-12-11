import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export class ArtifactStorage {
  constructor(private readonly baseDir: string) {
    fs.mkdirSync(baseDir, { recursive: true });
  }

  saveBuffer(params: {
    projectKey: string;
    runId: number;
    fileName: string;
    buffer: Buffer;
  }): { filePath: string; url: string; sizeBytes: number } {
    const safeProject = params.projectKey.replace(/[^a-zA-Z0-9-_]/g, '_');
    const safeName = path
      .basename(params.fileName)
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    const uniqueName = `${crypto.randomBytes(4).toString('hex')}-${safeName}`;
    const relDir = path.join(safeProject, `run-${params.runId}`);
    const absDir = path.join(this.baseDir, relDir);
    fs.mkdirSync(absDir, { recursive: true });

    const filePath = path.join(absDir, uniqueName);
    fs.writeFileSync(filePath, params.buffer);

    const url = `/artifacts/${safeProject}/run-${params.runId}/${encodeURIComponent(uniqueName)}`;
    return {
      filePath,
      url,
      sizeBytes: params.buffer.length,
    };
  }

  saveBase64(params: {
    projectKey: string;
    runId: number;
    fileName: string;
    contentBase64: string;
  }): { filePath: string; url: string; sizeBytes: number } {
    const clean = params.contentBase64.includes(',')
      ? params.contentBase64.split(',').pop() || ''
      : params.contentBase64;
    const buffer = Buffer.from(clean, 'base64');
    return this.saveBuffer({
      projectKey: params.projectKey,
      runId: params.runId,
      fileName: params.fileName,
      buffer,
    });
  }

  saveScopedBase64(params: {
    projectKey: string;
    scope: string;
    fileName: string;
    contentBase64: string;
  }): { filePath: string; url: string; sizeBytes: number } {
    const safeProject = params.projectKey.replace(/[^a-zA-Z0-9-_]/g, '_');
    const safeScope = params.scope.replace(/[^a-zA-Z0-9-_]/g, '_');
    const safeName = path
      .basename(params.fileName || 'screenshot.png')
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    const uniqueName = `${crypto.randomBytes(4).toString('hex')}-${safeName}`;
    const relDir = path.join(safeProject, safeScope);
    const absDir = path.join(this.baseDir, relDir);
    fs.mkdirSync(absDir, { recursive: true });

    const clean = params.contentBase64.includes(',')
      ? params.contentBase64.split(',').pop() || ''
      : params.contentBase64;
    const buffer = Buffer.from(clean, 'base64');
    const filePath = path.join(absDir, uniqueName);
    fs.writeFileSync(filePath, buffer);

    const url = `/artifacts/${safeProject}/${safeScope}/${encodeURIComponent(uniqueName)}`;
    return {
      filePath,
      url,
      sizeBytes: buffer.length,
    };
  }
}
