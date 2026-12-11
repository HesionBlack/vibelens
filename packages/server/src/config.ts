import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

export interface ServerConfig {
  homeDir: string;
  dbPath: string;
  artifactsDir: string;
  host: string;
  port: number;
}

export function loadServerConfig(overrides?: Partial<ServerConfig>): ServerConfig {
  const homeDir =
    overrides?.homeDir ??
    process.env.TESTLENS_HOME ??
    path.join(os.homedir(), '.testlens');

  const dbPath =
    overrides?.dbPath ??
    process.env.TESTLENS_DB_PATH ??
    path.join(homeDir, 'testlens.db');

  const artifactsDir =
    overrides?.artifactsDir ??
    process.env.TESTLENS_ARTIFACTS_DIR ??
    path.join(homeDir, 'artifacts');

  const host = overrides?.host ?? process.env.TESTLENS_HOST ?? '127.0.0.1';
  const port = overrides?.port ?? Number(process.env.TESTLENS_PORT ?? 4310);

  fs.mkdirSync(homeDir, { recursive: true });
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.mkdirSync(artifactsDir, { recursive: true });

  return { homeDir, dbPath, artifactsDir, host, port };
}
