import fs from 'node:fs';
import path from 'node:path';

export interface LocalReportPathConfig {
  framework: 'playwright' | 'vitest' | 'junit' | 'generic';
  path: string;
}

export interface LocalTestlensConfig {
  serverUrl: string;
  projectKey: string;
  projectName?: string;
  defaultVersion?: string;
  reportPaths?: LocalReportPathConfig[];
}

const CONFIG_FILENAME = '.testlens.json';

export function findLocalConfig(startDir = process.cwd()): {
  path: string;
  config: LocalTestlensConfig;
} | null {
  let dir = path.resolve(startDir);
  while (true) {
    const candidate = path.join(dir, CONFIG_FILENAME);
    if (fs.existsSync(candidate)) {
      const raw = fs.readFileSync(candidate, 'utf-8');
      return { path: candidate, config: JSON.parse(raw) as LocalTestlensConfig };
    }
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export function writeLocalConfig(
  targetDir: string,
  config: LocalTestlensConfig,
): string {
  const filePath = path.join(path.resolve(targetDir), CONFIG_FILENAME);
  fs.writeFileSync(filePath, `${JSON.stringify(config, null, 2)}\n`, 'utf-8');
  return filePath;
}

export function resolveConnection(opts: { url?: string; project?: string }) {
  const found = findLocalConfig();
  const serverUrl = (
    opts.url ||
    process.env.TESTLENS_URL ||
    found?.config.serverUrl ||
    'http://127.0.0.1:4310'
  ).replace(/\/$/, '');

  const projectKey =
    opts.project || process.env.TESTLENS_PROJECT || found?.config.projectKey || '';

  return {
    serverUrl,
    projectKey,
    defaultVersion: found?.config.defaultVersion,
    reportPaths: found?.config.reportPaths ?? [],
    configPath: found?.path ?? null,
    configDir: found ? path.dirname(found.path) : process.cwd(),
  };
}
