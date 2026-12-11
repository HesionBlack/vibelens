import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../db/database.js';
import { ArtifactStorage } from '../storage/artifacts.js';
import { SseBus } from '../events/sseBus.js';
import { PlatformService } from './platformService.js';
import { LifecycleService } from './lifecycleService.js';
import { RunnerService } from './runnerService.js';

describe('RunnerService & Multi-Environment Execution', () => {
  let tmpDir: string;
  let repoDir: string;
  let service: PlatformService;
  let runner: RunnerService;
  let sse: SseBus;
  let closeDb: () => void;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibelens-runner-test-'));
    repoDir = path.join(tmpDir, 'repo');
    fs.mkdirSync(repoDir, { recursive: true });
    const db = openDatabase(path.join(tmpDir, 'test.db'));
    closeDb = () => db.close();
    const storage = new ArtifactStorage(path.join(tmpDir, 'artifacts'));
    sse = new SseBus();
    service = new PlatformService(db, storage, sse);
    const lifecycle = new LifecycleService(db, service, storage, sse);
    runner = new RunnerService(db, service, lifecycle, sse);
  });

  afterEach(() => {
    runner.stopScheduler();
    sse.close();
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('seeds default environments, injects env vars, runs local command, and auto-ingests report into target environment', async () => {
    service.createProject({
      key: 'shop',
      name: 'Shop App',
      description: '',
      repoPath: repoDir,
      defaultBranch: 'main',
    });
    service.createVersion('shop', {
      versionName: 'v1.0.0',
      status: 'testing',
      inheritScope: false,
    });

    // Default environments auto-seeded
    const envs = service.listEnvironments('shop');
    expect(envs.map((e) => e.envKey)).toEqual(['local', 'dev', 'staging', 'prod']);

    // Configure staging environment with custom Base URL + env var
    service.upsertEnvironment('shop', {
      envKey: 'staging',
      label: '预发 Staging',
      baseUrl: 'https://staging.example.com',
      color: 'amber',
      envVars: { CUSTOM_FLAG: 'enabled-42' },
    });

    // Write a tiny node test script that verifies injected env vars & writes a generic report
    const scriptPath = path.join(repoDir, 'run-check.mjs');
    fs.writeFileSync(
      scriptPath,
      `
import fs from 'node:fs';
console.log('ENV_CHECK=' + process.env.VIBELENS_ENV + ':' + process.env.VIBELENS_BASE_URL + ':' + process.env.CUSTOM_FLAG);
fs.writeFileSync('generic-report.json', JSON.stringify([
  { caseKey: 'TC-SMOKE-1', title: 'Staging smoke ok', status: 'passed', durationMs: 85, caseType: 'api', priority: 'P0' },
  { caseKey: 'TC-SMOKE-2', title: 'Staging health ok', status: 'passed', durationMs: 42, caseType: 'api', priority: 'P1' }
]));
`,
    );

    runner.upsertRunner('shop', {
      runnerKey: 'smoke',
      name: 'API Smoke Check',
      command: 'node run-check.mjs',
      framework: 'generic',
      reportPath: 'generic-report.json',
      defaultEnv: 'staging',
      scheduleEnabled: true,
      scheduleSpec: 'every:30m',
    });

    const exec = runner.triggerRunner('shop', {
      runnerKey: 'smoke',
      versionName: 'v1.0.0',
      environment: 'staging',
      triggerSource: 'ui',
    });
    expect(exec.status).toBe('running');

    // Wait until process finishes (max 5s)
    let finished = exec;
    for (let i = 0; i < 50; i += 1) {
      await new Promise((r) => setTimeout(r, 100));
      finished = runner.getExecution(exec.id);
      if (finished.status !== 'running') break;
    }

    expect(finished.status).toBe('completed');
    expect(finished.exitCode).toBe(0);
    expect(finished.ingestedCount).toBe(2);
    expect(finished.ingestedRunId).toBeGreaterThan(0);
    expect(finished.logText).toContain('ENV_CHECK=staging:https://staging.example.com:enabled-42');

    // Verify environment-scoped runs & health
    const stagingRuns = service.listRuns('shop', 'v1.0.0', 'staging');
    expect(stagingRuns).toHaveLength(1);
    expect(stagingRuns[0].environment).toBe('staging');
    expect(service.listRuns('shop', 'v1.0.0', 'local')).toHaveLength(0);

    const health = service.getEnvironmentHealth('shop', 'v1.0.0');
    const stHealth = health.find((h) => h.envKey === 'staging')!;
    expect(stHealth.runCount).toBe(1);
    expect(stHealth.passRate).toBe(100);
    expect(stHealth.passed).toBe(2);
  });
});
