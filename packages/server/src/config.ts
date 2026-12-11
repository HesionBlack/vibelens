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

function migrateLegacyDataIfNeeded(homeDir: string, dbPath: string, artifactsDir: string): void {
  if (fs.existsSync(dbPath)) return;
  const legacyHome = path.join(os.homedir(), '.testlens');
  const legacyDb = path.join(legacyHome, 'testlens.db');
  if (!fs.existsSync(legacyDb)) return;

  try {
    fs.mkdirSync(homeDir, { recursive: true });
    fs.copyFileSync(legacyDb, dbPath);
    for (const suffix of ['-wal', '-shm']) {
      if (fs.existsSync(`${legacyDb}${suffix}`)) {
        fs.copyFileSync(`${legacyDb}${suffix}`, `${dbPath}${suffix}`);
      }
    }
    const legacyArtifacts = path.join(legacyHome, 'artifacts');
    if (fs.existsSync(legacyArtifacts)) {
      fs.cpSync(legacyArtifacts, artifactsDir, { recursive: true, force: false });
    }
  } catch {
    // Non-blocking best-effort migration
  }
}

export function loadServerConfig(overrides?: Partial<ServerConfig>): ServerConfig {
  const isCustomLocation = Boolean(
    overrides?.homeDir ||
      overrides?.dbPath ||
      process.env.VIBELENS_HOME ||
      process.env.VIBELENS_DB_PATH,
  );

  const homeDir =
    overrides?.homeDir ??
    process.env.VIBELENS_HOME ??
    path.join(os.homedir(), '.vibelens');

  const dbPath =
    overrides?.dbPath ??
    process.env.VIBELENS_DB_PATH ??
    path.join(homeDir, 'vibelens.db');

  const artifactsDir =
    overrides?.artifactsDir ??
    process.env.VIBELENS_ARTIFACTS_DIR ??
    path.join(homeDir, 'artifacts');

  const host = overrides?.host ?? process.env.VIBELENS_HOST ?? '127.0.0.1';
  const port = overrides?.port ?? Number(process.env.VIBELENS_PORT ?? 4310);

  fs.mkdirSync(homeDir, { recursive: true });
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.mkdirSync(artifactsDir, { recursive: true });

  if (!isCustomLocation) {
    migrateLegacyDataIfNeeded(homeDir, dbPath, artifactsDir);
  }

  return { homeDir, dbPath, artifactsDir, host, port };
}
