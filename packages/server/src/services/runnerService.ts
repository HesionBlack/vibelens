import fs from 'node:fs';
import path from 'node:path';
import { execSync, spawn, type ChildProcess } from 'node:child_process';
import type { DatabaseSync } from 'node:sqlite';
import {
  computeNextScheduleRunAt,
  type DetectedRunnerSuggestionDTO,
  type RunnerExecutionDTO,
  type RunnerExecutionStatus,
  type RunnerFramework,
  type RunType,
  type TestRunnerProfileDTO,
  type TriggerRunnerInput,
  type UpsertRunnerProfileInput,
} from '@vibelens/shared';
import type { PlatformService } from './platformService.js';
import type { LifecycleService } from './lifecycleService.js';
import type { SseBus } from '../events/sseBus.js';
import { AUTO_REPORT_CANDIDATES, parseReportFileServer } from './reportParser.js';

type Row = Record<string, unknown>;

const MAX_LOG_CHARS = 240_000;

function nowIso(): string {
  return new Date().toISOString();
}

function detectGitInDir(cwd: string): { branch: string; commit: string } {
  try {
    const branch = execSync('git rev-parse --abbrev-ref HEAD', {
      cwd,
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
    })
      .toString()
      .trim();
    const commit = execSync('git rev-parse --short HEAD', {
      cwd,
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
    })
      .toString()
      .trim();
    return { branch, commit };
  } catch {
    return { branch: '', commit: '' };
  }
}

function killProcessTree(child: ChildProcess): void {
  if (!child.pid) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    // Best-effort process cleanup
  }
}

export class RunnerService {
  private readonly runningProcesses = new Map<
    number,
    { child: ChildProcess; runnerId: number | null; canceled: boolean }
  >();
  private schedulerTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly db: DatabaseSync,
    private readonly platform: PlatformService,
    private readonly lifecycle: LifecycleService,
    private readonly sse: SseBus,
  ) {}

  // ==================== RUNNER PROFILES ====================

  listRunners(projectKey: string): TestRunnerProfileDTO[] {
    const project = this.platform.getProjectByKey(projectKey);
    const rows = this.db
      .prepare(
        `SELECT * FROM test_runner_profiles
         WHERE project_id = ?
         ORDER BY id ASC`,
      )
      .all(project.id) as Row[];
    return rows.map((r) => this.mapRunner(r));
  }

  upsertRunner(projectKey: string, input: UpsertRunnerProfileInput): TestRunnerProfileDTO {
    const project = this.platform.getProjectByKey(projectKey);
    const ts = nowIso();
    const scheduleSpec = (input.scheduleSpec ?? '').trim();
    const scheduleEnabled = Boolean(input.scheduleEnabled && scheduleSpec);
    const nextRunAt = scheduleEnabled ? computeNextScheduleRunAt(scheduleSpec) : null;

    const existing = this.db
      .prepare('SELECT id FROM test_runner_profiles WHERE project_id = ? AND runner_key = ?')
      .get(project.id, input.runnerKey) as Row | undefined;

    if (existing) {
      this.db
        .prepare(
          `UPDATE test_runner_profiles
           SET name = ?, command = ?, rerun_command = ?, cwd = ?, framework = ?,
               report_path = ?, default_env = ?, default_run_type = ?, timeout_sec = ?,
               schedule_enabled = ?, schedule_spec = ?, next_run_at = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          input.name,
          input.command,
          input.rerunCommand ?? '',
          input.cwd ?? '',
          input.framework ?? 'auto',
          input.reportPath ?? '',
          input.defaultEnv ?? 'local',
          input.defaultRunType ?? 'full',
          input.timeoutSec ?? 300,
          scheduleEnabled ? 1 : 0,
          scheduleSpec,
          nextRunAt,
          ts,
          Number(existing.id),
        );
    } else {
      this.db
        .prepare(
          `INSERT INTO test_runner_profiles (
            project_id, runner_key, name, command, rerun_command, cwd, framework,
            report_path, default_env, default_run_type, timeout_sec,
            schedule_enabled, schedule_spec, next_run_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          project.id,
          input.runnerKey,
          input.name,
          input.command,
          input.rerunCommand ?? '',
          input.cwd ?? '',
          input.framework ?? 'auto',
          input.reportPath ?? '',
          input.defaultEnv ?? 'local',
          input.defaultRunType ?? 'full',
          input.timeoutSec ?? 300,
          scheduleEnabled ? 1 : 0,
          scheduleSpec,
          nextRunAt,
          ts,
          ts,
        );
    }

    this.sse.publish({ type: 'runner:updated', projectKey });
    return this.listRunners(projectKey).find((r) => r.runnerKey === input.runnerKey)!;
  }

  deleteRunner(projectKey: string, runnerKey: string): void {
    const project = this.platform.getProjectByKey(projectKey);
    const info = this.db
      .prepare('DELETE FROM test_runner_profiles WHERE project_id = ? AND runner_key = ?')
      .run(project.id, runnerKey);
    if (Number(info.changes ?? 0) === 0) {
      throw Object.assign(new Error(`Runner not found: ${runnerKey}`), { statusCode: 404 });
    }
    this.sse.publish({ type: 'runner:updated', projectKey });
  }

  /**
   * Auto-inspect project.repoPath/package.json (and pytest/playwright configs) to suggest ready-to-run profiles.
   */
  detectProjectRunners(projectKey: string): {
    repoPath: string;
    exists: boolean;
    suggestions: DetectedRunnerSuggestionDTO[];
  } {
    const project = this.platform.getProjectByKey(projectKey);
    const repoPath = (project.repoPath || '').trim();
    if (!repoPath || !fs.existsSync(repoPath)) {
      return { repoPath, exists: false, suggestions: [] };
    }

    const suggestions: DetectedRunnerSuggestionDTO[] = [];
    const seenKeys = new Set<string>();

    // Collect candidate package roots: repo root + common monorepo subdirs (apps/*, frontend, web, backend, server)
    const candidateDirs: Array<{ abs: string; rel: string; suffix: string }> = [
      { abs: repoPath, rel: '', suffix: '' },
    ];
    for (const fixed of ['frontend', 'web', 'client', 'backend', 'server']) {
      const sub = path.join(repoPath, fixed);
      if (fs.existsSync(sub) && fs.statSync(sub).isDirectory()) {
        candidateDirs.push({ abs: sub, rel: fixed, suffix: `-${fixed}` });
      }
    }
    const appsDir = path.join(repoPath, 'apps');
    if (fs.existsSync(appsDir) && fs.statSync(appsDir).isDirectory()) {
      for (const entry of fs.readdirSync(appsDir)) {
        const sub = path.join(appsDir, entry);
        if (fs.existsSync(sub) && fs.statSync(sub).isDirectory()) {
          candidateDirs.push({ abs: sub, rel: `apps/${entry}`, suffix: `-${entry}` });
        }
      }
    }

    const pushUnique = (item: DetectedRunnerSuggestionDTO) => {
      if (seenKeys.has(item.runnerKey)) return;
      seenKeys.add(item.runnerKey);
      suggestions.push(item);
    };

    for (const dir of candidateDirs) {
      const pkgPath = path.join(dir.abs, 'package.json');
      if (fs.existsSync(pkgPath)) {
        try {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
            scripts?: Record<string, string>;
            devDependencies?: Record<string, string>;
            dependencies?: Record<string, string>;
          };
          const scripts = pkg.scripts ?? {};
          const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
          const usePnpm =
            fs.existsSync(path.join(dir.abs, 'pnpm-lock.yaml')) ||
            fs.existsSync(path.join(repoPath, 'pnpm-lock.yaml'));
          const pm = usePnpm ? 'pnpm' : 'npm run';
          const tag = dir.rel ? ` (${dir.rel})` : '';

          if (deps.vitest || scripts['test:unit'] || scripts.test?.includes('vitest')) {
            pushUnique({
              runnerKey: `vitest-unit${dir.suffix}`,
              name: `Vitest 单元测试${tag}`,
              command: 'npx vitest run --reporter=json --outputFile=vitest-report.json',
              rerunCommand:
                'npx vitest run {{files}} --reporter=json --outputFile=vitest-report.json',
              cwd: dir.rel,
              framework: 'vitest',
              reportPath: 'vitest-report.json',
              description: `在 ${dir.rel || '根目录'} 运行 Vitest 单元测试并自动输出 JSON 报告入库`,
            });
          }

          if (
            deps['@playwright/test'] ||
            deps.playwright ||
            scripts['test:e2e'] ||
            fs.existsSync(path.join(dir.abs, 'playwright.config.ts')) ||
            fs.existsSync(path.join(dir.abs, 'playwright.config.js'))
          ) {
            pushUnique({
              runnerKey: `playwright-e2e${dir.suffix}`,
              name: `Playwright E2E 回归${tag}`,
              command: 'npx playwright test --reporter=json > playwright-report.json',
              rerunCommand:
                'npx playwright test -g "{{titles}}" --reporter=json > playwright-report.json',
              cwd: dir.rel,
              framework: 'playwright',
              reportPath: 'playwright-report.json',
              description: `在 ${dir.rel || '根目录'} 运行 Playwright 浏览器 E2E 用例并自动采集截图/动图证据`,
            });
          }

          if (scripts.build) {
            pushUnique({
              runnerKey: `build-check${dir.suffix}`,
              name: `全量构建检查${tag}`,
              command: `${pm} build`,
              rerunCommand: '',
              cwd: dir.rel,
              framework: 'generic',
              reportPath: '',
              description: `在 ${dir.rel || '根目录'} 验证 TypeScript 类型检查与生产构建零报错`,
            });
          }
        } catch {
          // Ignore malformed package.json
        }
      }

      if (
        fs.existsSync(path.join(dir.abs, 'pytest.ini')) ||
        fs.existsSync(path.join(dir.abs, 'pyproject.toml'))
      ) {
        pushUnique({
          runnerKey: `pytest-suite${dir.suffix}`,
          name: `Pytest 测试套件${dir.rel ? ` (${dir.rel})` : ''}`,
          command: 'pytest --junitxml=junit.xml',
          rerunCommand: 'pytest -k "{{titles}}" --junitxml=junit.xml',
          cwd: dir.rel,
          framework: 'junit',
          reportPath: 'junit.xml',
          description: '运行 Pytest 并输出 JUnit XML 报告自动入库',
        });
      }
    }

    return { repoPath, exists: true, suggestions };
  }

  // ==================== EXECUTION ENGINE ====================

  listExecutions(projectKey: string, limit = 30): RunnerExecutionDTO[] {
    const project = this.platform.getProjectByKey(projectKey);
    const rows = this.db
      .prepare(
        `SELECT * FROM runner_executions
         WHERE project_id = ?
         ORDER BY started_at DESC, id DESC
         LIMIT ?`,
      )
      .all(project.id, Math.max(1, Math.min(200, limit))) as Row[];
    return rows.map((r) => this.mapExecution(r));
  }

  getExecution(executionId: number): RunnerExecutionDTO {
    const row = this.db
      .prepare('SELECT * FROM runner_executions WHERE id = ?')
      .get(executionId) as Row | undefined;
    if (!row) {
      throw Object.assign(new Error(`Runner execution not found: ${executionId}`), {
        statusCode: 404,
      });
    }
    return this.mapExecution(row);
  }

  cancelExecution(executionId: number): RunnerExecutionDTO {
    const active = this.runningProcesses.get(executionId);
    if (active) {
      active.canceled = true;
      killProcessTree(active.child);
    }
    const existing = this.getExecution(executionId);
    if (existing.status === 'running') {
      const finishedAt = nowIso();
      const durationMs = Math.max(
        0,
        new Date(finishedAt).getTime() - new Date(existing.startedAt).getTime(),
      );
      this.db
        .prepare(
          `UPDATE runner_executions
           SET status = 'canceled', finished_at = ?, duration_ms = ?, error_message = '已由用户手动终止'
           WHERE id = ?`,
        )
        .run(finishedAt, durationMs, executionId);
      const updated = this.getExecution(executionId);
      const proj = this.platform
        .listProjects()
        .find((p) => p.id === updated.projectId);
      this.sse.publish({
        type: 'runner:updated',
        projectKey: proj?.key,
        versionName: updated.versionName,
        payload: { executionId, status: 'canceled' },
      });
      return updated;
    }
    return existing;
  }

  triggerRunner(projectKey: string, input: TriggerRunnerInput): RunnerExecutionDTO {
    const project = this.platform.getProjectByKey(projectKey);
    const runner = input.runnerKey
      ? this.listRunners(projectKey).find((r) => r.runnerKey === input.runnerKey) ?? null
      : null;

    if (input.runnerKey && !runner) {
      throw Object.assign(new Error(`未找到本地执行器: ${input.runnerKey}`), { statusCode: 404 });
    }

    // Resolve target version (explicit -> newest active -> newest)
    const versions = this.platform.listVersions(projectKey, false);
    let targetVersion = input.versionName
      ? versions.find((v) => v.versionName === input.versionName)
      : undefined;
    if (!targetVersion && versions.length > 0) {
      targetVersion =
        [...versions].reverse().find((v) => v.status === 'testing' || v.status === 'planning') ??
        versions[versions.length - 1];
    }

    const envKey = (input.environment || runner?.defaultEnv || 'local').trim().toLowerCase();
    const envs = this.platform.listEnvironments(projectKey);
    const envProfile = envs.find((e) => e.envKey === envKey);

    const runType: RunType =
      input.runType ??
      (input.triggerSource === 'rerun_failed' ? 'partial' : runner?.defaultRunType ?? 'full');

    const rawBaseCmd =
      input.command ||
      (input.triggerSource === 'rerun_failed' && runner?.rerunCommand
        ? runner.rerunCommand
        : runner?.command) ||
      '';

    if (!rawBaseCmd.trim()) {
      throw Object.assign(new Error('请提供要执行的测试命令或选择已配置的本地执行器'), {
        statusCode: 400,
      });
    }

    const failedFiles = Array.from(new Set(input.failedFiles ?? [])).filter(Boolean);
    const failedTitles = Array.from(new Set(input.failedTitles ?? [])).filter(Boolean);
    const failedKeys = Array.from(new Set(input.failedCaseKeys ?? [])).filter(Boolean);
    const targetsStr = failedFiles.length > 0 ? failedFiles.join(' ') : failedKeys.join(' ');
    const titlesRegex = failedTitles
      .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|');

    const command = rawBaseCmd
      .replaceAll('{{targets}}', targetsStr)
      .replaceAll('{{files}}', failedFiles.join(' '))
      .replaceAll('{{titles}}', titlesRegex)
      .replaceAll('{{cases}}', failedKeys.join(','))
      .replaceAll('{{env}}', envKey)
      .replaceAll('{{baseUrl}}', envProfile?.baseUrl || '');

    const rawCwd = (input.cwd || runner?.cwd || project.repoPath || process.cwd()).trim();
    const cwd = path.isAbsolute(rawCwd)
      ? rawCwd
      : path.resolve(project.repoPath || process.cwd(), rawCwd);

    if (!fs.existsSync(cwd)) {
      throw Object.assign(new Error(`执行工作目录不存在: ${cwd}`), { statusCode: 400 });
    }

    const framework: RunnerFramework = input.framework ?? runner?.framework ?? 'auto';
    const reportPath = (input.reportPath ?? runner?.reportPath ?? '').trim();
    const timeoutSec = runner?.timeoutSec ?? 300;
    const startedAt = nowIso();
    const startMs = Date.now();

    const ins = this.db
      .prepare(
        `INSERT INTO runner_executions (
          project_id, release_version_id, version_name, runner_id, runner_key, runner_name,
          environment, run_type, trigger_source, command, cwd, status,
          log_text, error_message, started_at, duration_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'running', '', '', ?, 0)`,
      )
      .run(
        project.id,
        targetVersion?.id ?? null,
        targetVersion?.versionName ?? '',
        runner?.id ?? null,
        runner?.runnerKey ?? 'ad-hoc',
        runner?.name ?? '自定义命令执行',
        envKey,
        runType,
        input.triggerSource ?? 'ui',
        command,
        cwd,
        startedAt,
      );

    const executionId = Number(ins.lastInsertRowid);

    // Update runner last_triggered_at & next_run_at if scheduled
    if (runner) {
      const nextAt =
        runner.scheduleEnabled && runner.scheduleSpec
          ? computeNextScheduleRunAt(runner.scheduleSpec, new Date(startMs))
          : null;
      this.db
        .prepare(
          'UPDATE test_runner_profiles SET last_triggered_at = ?, next_run_at = ? WHERE id = ?',
        )
        .run(startedAt, nextAt, runner.id);
    }

    this.sse.publish({
      type: 'runner:updated',
      projectKey,
      versionName: targetVersion?.versionName,
      payload: { executionId, status: 'running', runnerKey: runner?.runnerKey ?? 'ad-hoc', envKey },
    });

    // Build injected environment variables
    const childEnv: NodeJS.ProcessEnv = {
      ...process.env,
      VIBELENS_PROJECT: projectKey,
      VIBELENS_VERSION: targetVersion?.versionName ?? '',
      VIBELENS_ENV: envKey,
      ...(envProfile?.baseUrl
        ? {
            VIBELENS_BASE_URL: envProfile.baseUrl,
            BASE_URL: process.env.BASE_URL || envProfile.baseUrl,
          }
        : {}),
      ...(envProfile?.envVars ?? {}),
    };

    const child = spawn(command, {
      cwd,
      shell: true,
      env: childEnv,
      windowsHide: true,
    });

    const procEntry = { child, runnerId: runner?.id ?? null, canceled: false };
    this.runningProcesses.set(executionId, procEntry);

    let logBuffer = `$ cd "${cwd}"\n$ [env=${envKey}${envProfile?.baseUrl ? ` BASE_URL=${envProfile.baseUrl}` : ''}] ${command}\n\n`;
    const appendLog = (chunk: string) => {
      if (!chunk) return;
      logBuffer += chunk;
      if (logBuffer.length > MAX_LOG_CHARS) {
        logBuffer = `... [早先日志已截断] ...\n${logBuffer.slice(-MAX_LOG_CHARS)}`;
      }
      this.sse.publish({
        type: 'runner:log',
        projectKey,
        versionName: targetVersion?.versionName,
        payload: { executionId, chunk },
      });
    };

    // Emit initial header line
    this.db
      .prepare('UPDATE runner_executions SET log_text = ? WHERE id = ?')
      .run(logBuffer, executionId);

    const flushTimer = setInterval(() => {
      try {
        this.db
          .prepare('UPDATE runner_executions SET log_text = ?, duration_ms = ? WHERE id = ?')
          .run(logBuffer, Date.now() - startMs, executionId);
      } catch {
        // DB may be closing in tests
      }
    }, 1500);
    flushTimer.unref?.();

    const timeoutTimer = setTimeout(() => {
      appendLog(`\n[VibeLens Runner] 超过最大超时时间 (${timeoutSec}s)，正在终止进程...\n`);
      killProcessTree(child);
    }, timeoutSec * 1000);
    timeoutTimer.unref?.();

    child.stdout?.on('data', (buf: Buffer) => appendLog(buf.toString('utf8')));
    child.stderr?.on('data', (buf: Buffer) => appendLog(buf.toString('utf8')));

    const finalize = (exitCode: number | null, spawnErr?: Error) => {
      clearInterval(flushTimer);
      clearTimeout(timeoutTimer);
      this.runningProcesses.delete(executionId);

      const finishedAt = nowIso();
      const durationMs = Math.max(0, Date.now() - startMs);
      let status: RunnerExecutionStatus = procEntry.canceled
        ? 'canceled'
        : spawnErr
          ? 'failed'
          : exitCode === 0
            ? 'completed'
            : 'failed';
      let errorMessage = spawnErr ? spawnErr.message : '';
      let ingestedRunId: number | null = null;
      let ingestedCount = 0;

      // Auto-parse & ingest report if available (even when exitCode != 0, because failed tests exit 1!)
      if (!procEntry.canceled && !spawnErr && targetVersion) {
        const candidatePaths: string[] = [];
        if (reportPath) {
          candidatePaths.push(path.isAbsolute(reportPath) ? reportPath : path.resolve(cwd, reportPath));
        } else {
          for (const rel of AUTO_REPORT_CANDIDATES) {
            candidatePaths.push(path.resolve(cwd, rel));
          }
        }

        let matchedReport: string | null = null;
        for (const p of candidatePaths) {
          if (fs.existsSync(p) && fs.statSync(p).isFile()) {
            const stat = fs.statSync(p);
            // If explicit reportPath is given, accept if modified around/after start (2s grace); if auto-discovered, require modified >= startMs - 2000
            if (stat.mtimeMs >= startMs - 2000) {
              matchedReport = p;
              break;
            }
          }
        }

        if (matchedReport) {
          try {
            const parsed = parseReportFileServer(matchedReport, framework);
            if (parsed.items.length > 0) {
              const git = detectGitInDir(cwd);
              const run = this.platform.ingestRun({
                projectKey,
                versionName: targetVersion.versionName,
                environment: envKey,
                runType,
                framework: parsed.framework,
                triggerSource: input.triggerSource ?? 'ui',
                gitBranch: git.branch || project.defaultBranch,
                gitCommit: git.commit,
                startedAt,
                finishedAt,
                results: parsed.items,
              });
              ingestedRunId = run.id;
              ingestedCount = parsed.items.length;
              appendLog(
                `\n[VibeLens Runner] ✓ 已自动解析报告 ${path.basename(matchedReport)}（${parsed.framework}）并入库 Round #${run.roundNo}（环境: ${envKey}，共 ${ingestedCount} 条用例，通过率 ${run.summary.passRate}%）。\n`,
              );
              try {
                this.lifecycle.recordEvent(projectKey, {
                  versionName: targetVersion.versionName,
                  eventType: 'run_ingested',
                  stageId: 'verification',
                  actor: input.triggerSource === 'schedule' ? 'scheduler' : 'local-runner',
                  title: `本地触发执行「${runner?.name ?? '自定义命令'}」(${envKey}) — Round #${run.roundNo}`,
                  detail: `共 ${run.summary.total} 条用例：通过 ${run.summary.passed} / 失败 ${run.summary.failed}，通过率 ${run.summary.passRate}%`,
                  meta: { runId: run.id, executionId, environment: envKey },
                });
              } catch {
                // Non-blocking
              }
            }
          } catch (parseErr) {
            appendLog(
              `\n[VibeLens Runner] ⚠ 报告解析跳过 (${path.basename(matchedReport)}): ${(parseErr as Error).message}\n`,
            );
          }
        } else if (reportPath) {
          appendLog(
            `\n[VibeLens Runner] 提示：未检测到新生成的报告文件 (${reportPath})，仅保留本次终端执行日志。\n`,
          );
        }
      }

      if (exitCode !== 0 && !errorMessage && !procEntry.canceled) {
        errorMessage = `命令退出码 ${exitCode ?? 'unknown'}`;
      }

      try {
        this.db
          .prepare(
            `UPDATE runner_executions
             SET status = ?, exit_code = ?, ingested_run_id = ?, ingested_count = ?,
                 log_text = ?, error_message = ?, finished_at = ?, duration_ms = ?
             WHERE id = ?`,
          )
          .run(
            status,
            exitCode,
            ingestedRunId,
            ingestedCount,
            logBuffer,
            errorMessage,
            finishedAt,
            durationMs,
            executionId,
          );
      } catch {
        // Ignore if DB already closed during shutdown
      }

      this.sse.publish({
        type: 'runner:updated',
        projectKey,
        versionName: targetVersion?.versionName,
        payload: {
          executionId,
          status,
          exitCode,
          ingestedRunId,
          ingestedCount,
          environment: envKey,
        },
      });
    };

    child.on('error', (err) => finalize(1, err));
    child.on('close', (code) => finalize(code));

    return this.getExecution(executionId);
  }

  // ==================== IN-PROCESS SCHEDULER ====================

  startScheduler(pollMs = 30_000): void {
    if (this.schedulerTimer) return;
    this.schedulerTimer = setInterval(() => {
      this.tickScheduler();
    }, pollMs);
    this.schedulerTimer.unref?.();
  }

  stopScheduler(): void {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    for (const [, proc] of this.runningProcesses) {
      killProcessTree(proc.child);
    }
    this.runningProcesses.clear();
  }

  tickScheduler(now: Date = new Date()): number {
    let triggered = 0;
    const dueRows = this.db
      .prepare(
        `SELECT trp.*, p.key AS project_key
         FROM test_runner_profiles trp
         JOIN projects p ON p.id = trp.project_id
         WHERE trp.schedule_enabled = 1
           AND trp.schedule_spec != ''
           AND trp.next_run_at IS NOT NULL
           AND trp.next_run_at <= ?`,
      )
      .all(now.toISOString()) as Row[];

    for (const r of dueRows) {
      const runnerId = Number(r.id);
      const isAlreadyRunning = Array.from(this.runningProcesses.values()).some(
        (p) => p.runnerId === runnerId,
      );
      if (isAlreadyRunning) continue;

      try {
        this.triggerRunner(String(r.project_key), {
          runnerKey: String(r.runner_key),
          environment: String(r.default_env || 'local'),
          runType: String(r.default_run_type || 'full') as RunType,
          triggerSource: 'schedule',
        });
        triggered += 1;
      } catch {
        // Advance next_run_at even on config error to prevent tight error loop
        const nextAt = computeNextScheduleRunAt(String(r.schedule_spec), now);
        this.db
          .prepare('UPDATE test_runner_profiles SET next_run_at = ? WHERE id = ?')
          .run(nextAt, runnerId);
      }
    }
    return triggered;
  }

  // ==================== MAPPERS ====================

  private mapRunner(r: Row): TestRunnerProfileDTO {
    return {
      id: Number(r.id),
      projectId: Number(r.project_id),
      runnerKey: String(r.runner_key),
      name: String(r.name),
      command: String(r.command),
      rerunCommand: String(r.rerun_command ?? ''),
      cwd: String(r.cwd ?? ''),
      framework: String(r.framework || 'auto') as RunnerFramework,
      reportPath: String(r.report_path ?? ''),
      defaultEnv: String(r.default_env || 'local'),
      defaultRunType: String(r.default_run_type || 'full') as RunType,
      timeoutSec: Number(r.timeout_sec ?? 300),
      scheduleEnabled: Boolean(r.schedule_enabled),
      scheduleSpec: String(r.schedule_spec ?? ''),
      lastTriggeredAt: r.last_triggered_at == null ? null : String(r.last_triggered_at),
      nextRunAt: r.next_run_at == null ? null : String(r.next_run_at),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  private mapExecution(r: Row): RunnerExecutionDTO {
    return {
      id: Number(r.id),
      projectId: Number(r.project_id),
      releaseVersionId: r.release_version_id == null ? null : Number(r.release_version_id),
      versionName: String(r.version_name ?? ''),
      runnerId: r.runner_id == null ? null : Number(r.runner_id),
      runnerKey: String(r.runner_key ?? ''),
      runnerName: String(r.runner_name ?? ''),
      environment: String(r.environment || 'local'),
      runType: String(r.run_type || 'full') as RunType,
      triggerSource: String(r.trigger_source || 'ui'),
      command: String(r.command ?? ''),
      cwd: String(r.cwd ?? ''),
      status: String(r.status || 'running') as RunnerExecutionStatus,
      exitCode: r.exit_code == null ? null : Number(r.exit_code),
      ingestedRunId: r.ingested_run_id == null ? null : Number(r.ingested_run_id),
      ingestedCount: Number(r.ingested_count ?? 0),
      logText: String(r.log_text ?? ''),
      errorMessage: String(r.error_message ?? ''),
      startedAt: String(r.started_at),
      finishedAt: r.finished_at == null ? null : String(r.finished_at),
      durationMs: Number(r.duration_ms ?? 0),
    };
  }
}
