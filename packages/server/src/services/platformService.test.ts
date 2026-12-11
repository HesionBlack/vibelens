import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { openDatabase } from '../db/database.js';
import { ArtifactStorage } from '../storage/artifacts.js';
import { SseBus } from '../events/sseBus.js';
import { PlatformService } from './platformService.js';

describe('PlatformService multi-version & AI fix loop', () => {
  let tmpDir: string;
  let service: PlatformService;
  let sse: SseBus;
  let closeDb: () => void;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibelens-test-'));
    const db = openDatabase(path.join(tmpDir, 'test.db'));
    closeDb = () => db.close();
    const storage = new ArtifactStorage(path.join(tmpDir, 'artifacts'));
    sse = new SseBus();
    service = new PlatformService(db, storage, sse);
  });

  afterEach(() => {
    sse.close();
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('tracks multi-version snapshots, inherits regression baseline, and computes partial run effective stats', () => {
    service.createProject({ key: 'demo', name: 'Demo', description: '', repoPath: '', defaultBranch: 'main' });
    service.createVersion('demo', { versionName: 'v1.0', status: 'released', gitBranch: 'main', releaseNotes: '', inheritScope: false });

    service.upsertCases(
      'demo',
      [
        {
          caseKey: 'TC-1',
          featureKey: 'FEAT-A',
          title: 'Login v1',
          caseType: 'e2e',
          priority: 'P0',
          automationRef: 'tests/login.spec.ts::ok',
          source: 'ai_generated',
          reviewStatus: 'approved',
          preconditions: '',
          steps: [{ index: 1, action: 'Submit form', expected: '200 OK' }],
          expectedResult: 'Logged in',
          tags: ['auth'],
          changeNote: 'v1',
          createdBy: 'ai',
        },
        {
          caseKey: 'TC-2',
          featureKey: 'FEAT-A',
          title: 'Logout v1',
          caseType: 'api',
          priority: 'P1',
          automationRef: 'tests/logout.spec.ts::ok',
          source: 'ai_generated',
          reviewStatus: 'approved',
          preconditions: '',
          steps: [],
          expectedResult: 'Logged out',
          tags: [],
          changeNote: 'v1',
          createdBy: 'ai',
        },
      ],
      'v1.0',
    );

    service.ingestRun({
      projectKey: 'demo',
      versionName: 'v1.0',
      runType: 'full',
      framework: 'vitest',
      triggerSource: 'cli',
      gitBranch: 'main',
      gitCommit: 'aaa111',
      results: [
        { caseKey: 'TC-1', title: 'Login v1', status: 'passed', durationMs: 100, caseType: 'e2e', priority: 'P0', errorMessage: '', stackTrace: '', consoleLogs: [], networkErrors: [], artifacts: [] },
        { caseKey: 'TC-2', title: 'Logout v1', status: 'passed', durationMs: 50, caseType: 'api', priority: 'P1', errorMessage: '', stackTrace: '', consoleLogs: [], networkErrors: [], artifacts: [] },
      ],
    });

    // Cut v1.1 inheriting v1.0
    service.createVersion('demo', {
      versionName: 'v1.1',
      parentVersionName: 'v1.0',
      status: 'testing',
      gitBranch: 'feat/1.1',
      releaseNotes: 'Upgrade login',
      inheritScope: true,
    });

    // Upgrade TC-1 to @v2
    const up = service.upsertCases(
      'demo',
      [
        {
          caseKey: 'TC-1',
          featureKey: 'FEAT-A',
          title: 'Login v2 with MFA',
          caseType: 'e2e',
          priority: 'P0',
          automationRef: 'tests/login.spec.ts::ok',
          source: 'ai_calibrated',
          reviewStatus: 'approved',
          preconditions: 'MFA enabled',
          steps: [{ index: 1, action: 'Submit form + OTP', expected: '200 OK' }],
          expectedResult: 'Logged in with MFA',
          tags: ['auth', 'mfa'],
          changeNote: 'Added MFA',
          createdBy: 'ai',
        },
      ],
      'v1.1',
    );
    expect(up.versionUpgraded).toBe(1);

    // Diff @v1 vs @v2
    const caseDiff = service.getCaseVersionDiff('demo', 'TC-1', 1, 2);
    expect(caseDiff.fields.find((f) => f.field === 'title')?.changed).toBe(true);

    // v1.1 Round 1 (TC-1 fails, TC-2 passes)
    const run1 = service.ingestRun({
      projectKey: 'demo',
      versionName: 'v1.1',
      runType: 'full',
      framework: 'vitest',
      triggerSource: 'cli',
      gitBranch: 'feat/1.1',
      gitCommit: 'bbb222',
      results: [
        { caseKey: 'TC-1', title: 'Login v2', status: 'failed', durationMs: 120, caseType: 'e2e', priority: 'P0', errorMessage: 'Expected 200 got 500', stackTrace: 'Error\n at src/auth.ts:10:2', consoleLogs: [], networkErrors: [], artifacts: [] },
        { caseKey: 'TC-2', title: 'Logout v1', status: 'passed', durationMs: 45, caseType: 'api', priority: 'P1', errorMessage: '', stackTrace: '', consoleLogs: [], networkErrors: [], artifacts: [] },
      ],
    });

    // Gate must fail
    const gateBefore = service.evaluateQualityGate('demo', 'v1.1');
    expect(gateBefore.passed).toBe(false);
    expect(gateBefore.metrics.newRegressions).toBe(1);

    // Triage as confirmed_bug & generate Fix Packet
    const run1Detail = service.getRunDetail(run1.id);
    const failedRes = run1Detail.results.find((r) => r.caseKey === 'TC-1')!;
    service.updateResultTriage(failedRes.id, { triageStatus: 'confirmed_bug', triageNote: 'Do not touch assertion' });

    const packet = service.generateFixPacket('demo', 'v1.1', { caseKey: 'TC-1' });
    expect(packet.triageStatus).toBe('confirmed_bug');
    expect(packet.markdown).toContain('严禁弱化测试断言');

    // Record fix attempt & run partial rerun only for TC-1
    service.recordFixAttempt('demo', {
      versionName: 'v1.1',
      caseKey: 'TC-1',
      errorSignature: failedRes.errorSignature,
      fromRunId: run1.id,
      commitSha: 'ccc333',
      agentName: 'claude-code',
      summary: 'Fixed auth null guard',
      outcome: 'pending',
    });

    service.ingestRun({
      projectKey: 'demo',
      versionName: 'v1.1',
      runType: 'partial',
      framework: 'vitest',
      triggerSource: 'ai-agent',
      gitBranch: 'feat/1.1',
      gitCommit: 'ccc333',
      results: [
        { caseKey: 'TC-1', title: 'Login v2', status: 'passed', durationMs: 90, caseType: 'e2e', priority: 'P0', errorMessage: '', stackTrace: '', consoleLogs: [], networkErrors: [], artifacts: [] },
      ],
    });

    // Partial run preserves TC-2 passed + updates TC-1 to passed => 100% pass rate!
    const gateAfter = service.evaluateQualityGate('demo', 'v1.1');
    expect(gateAfter.passed).toBe(true);
    expect(gateAfter.metrics.overallPassRate).toBe(100);
    expect(gateAfter.metrics.p0PassRate).toBe(100);

    // Fix attempt auto-resolved to fixed
    const attempts = service.listFixAttempts('demo', 'v1.1');
    expect(attempts[0].outcome).toBe('fixed');

    // Feature x Version Matrix has both versions and locked snapshots (@v1 in v1.0, @v2 in v1.1)
    const matrix = service.getFeatureVersionMatrix('demo');
    expect(matrix.versions.map((v) => v.versionName)).toEqual(['v1.0', 'v1.1']);
    const tc1Row = matrix.rows.find((r) => r.caseKey === 'TC-1')!;
    expect(tc1Row.cells[0].caseVersionNo).toBe(1);
    expect(tc1Row.cells[1].caseVersionNo).toBe(2);
    expect(tc1Row.cells[1].status).toBe('passed');
  });

  it('sorts versions by SemVer 2.0.0, bumps semantically, releases parent, renames and deletes cleanly', () => {
    service.createProject({ key: 'sv', name: 'SemVer App', description: '', repoPath: '', defaultBranch: 'main' });
    service.createVersion('sv', { versionName: 'v1.0.0', status: 'testing', inheritScope: false });
    // Even if an older version is inserted later, SemVer sort puts v0.1 before v1.0.0
    service.createVersion('sv', { versionName: 'v0.1', status: 'testing', inheritScope: false });

    expect(service.listVersions('sv', false).map((v) => v.versionName)).toEqual(['v0.1', 'v1.0.0']);

    // Downgrade relative to parent must be rejected
    expect(() =>
      service.createVersion('sv', {
        versionName: 'v0.9.0',
        parentVersionName: 'v1.0.0',
        strictSemver: true,
      }),
    ).toThrow(/必须高于/);

    // Semantic bump minor with automatic parent closure -> v1.1.0 & v1.0.0 becomes released
    const v11 = service.createVersion('sv', {
      bumpType: 'minor',
      parentVersionName: 'v1.0.0',
      previousVersionAction: 'release',
      strictSemver: true,
    });
    expect(v11.versionName).toBe('v1.1.0');
    const v10After = service.listVersions('sv', false).find((v) => v.versionName === 'v1.0.0');
    expect(v10After?.status).toBe('released');

    // Rename non-strict v0.1 -> v0.1.0
    const renamed = service.updateVersion('sv', 'v0.1', { newVersionName: 'v0.1.0' });
    expect(renamed.versionName).toBe('v0.1.0');

    // Delete v0.1.0 cleanly
    service.deleteVersion('sv', 'v0.1.0');
    expect(service.listVersions('sv', false).map((v) => v.versionName)).toEqual(['v1.0.0', 'v1.1.0']);
  });
});
