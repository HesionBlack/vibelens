#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import pc from 'picocolors';
import {
  SKILL_TARGETS,
  VIBELENS_SKILL_MD,
  renderCursorRuleMdc,
  renderPromptTemplate,
  type PromptTemplateItem,
} from '@vibelens/agent-skill';
import {
  formatMethodologyPromptSection,
  type DevTaskDTO,
  type FixPacketDTO,
  type LifecycleOverviewDTO,
  type MethodologyCoverageReportDTO,
  type MethodologyPolicy,
  type ProjectDecisionDTO,
  type QualityGateResultDTO,
  type TestRunDTO,
  type UpsertDevTaskInput,
  type UpsertTestCaseInput,
} from '@vibelens/shared';
import { resolveConnection, writeLocalConfig } from './config.js';
import { VibelensClient } from './client.js';
import { parseReportFile, type SupportedFramework } from './adapters/index.js';
import {
  cleanupLegacySkillArtifacts,
  disableAutoSync,
  enableAutoSync,
  getAutoSyncStatus,
  runAutoSyncOnce,
} from './autoSync.js';
import { encodePngFilesToGif, resolveFramePaths } from './gifBuilder.js';

function detectMediaMime(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.gif') return 'image/gif';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mp4') return 'video/mp4';
  return 'image/png';
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function detectGitInfo(): { branch: string; commit: string } {
  try {
    const branch = execSync('git rev-parse --abbrev-ref HEAD', {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    const commit = execSync('git rev-parse --short HEAD', {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    return { branch, commit };
  } catch {
    return { branch: '', commit: '' };
  }
}

function outputData(data: unknown, asJson: boolean, humanPrinter?: () => void) {
  if (asJson) {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
  } else if (humanPrinter) {
    humanPrinter();
  } else {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
  }
}

function requireProjectKey(projectKey: string): string {
  if (!projectKey) {
    throw new Error(
      '未指定项目 Key。请传入 --project <key> 或先在项目根目录运行 "vibelens init --project <key> --name <name>"。',
    );
  }
  return projectKey;
}

const program = new Command();
program
  .name('vibelens')
  .description('VibeLens — 本地 AI 驱动测试可视化平台 CLI（供本地 AI 编程工具调用）')
  .version('1.0.0', '--cli-version', '显示 VibeLens CLI 版本')
  .option('-u, --url <url>', '本地 VibeLens 服务地址 (默认 http://127.0.0.1:4310)')
  .option('-p, --project <key>', '目标项目 Key (默认读取 .vibelens.json)');

function getCtx() {
  const opts = program.opts<{ url?: string; project?: string }>();
  const conn = resolveConnection(opts);
  return {
    ...conn,
    client: new VibelensClient(conn.serverUrl),
  };
}

// ==================== server ====================
const serverCmd = program.command('server').description('管理本地 VibeLens 服务');
serverCmd
  .command('start')
  .description('启动本地单进程 VibeLens 服务（API + SSE + Web UI）')
  .option('--port <port>', '监听端口', '4310')
  .option('--host <host>', '监听地址', '127.0.0.1')
  .option('--no-seed', '空数据库时不自动导入 Demo 数据')
  .action((opts: { port: string; host: string; seed: boolean }) => {
    const serverEntry = path.resolve(__dirname, '../../server/dist/index.js');
    if (!fs.existsSync(serverEntry)) {
      console.error(pc.red(`未找到已构建的服务端入口: ${serverEntry}，请先在仓库根目录运行 pnpm build`));
      process.exit(1);
    }
    const child = spawn(process.execPath, [serverEntry], {
      stdio: 'inherit',
      env: {
        ...process.env,
        VIBELENS_PORT: opts.port,
        VIBELENS_HOST: opts.host,
        VIBELENS_AUTO_SEED: opts.seed ? 'true' : 'false',
      },
    });
    child.on('exit', (code) => process.exit(code ?? 0));
  });

// ==================== init ====================
program
  .command('init')
  .description('在当前代码仓库生成 .vibelens.json 并在本地服务注册项目')
  .requiredOption('--project <key>', '项目唯一 Key')
  .requiredOption('--name <name>', '项目名称')
  .option('--version-name <ver>', '默认活跃版本', 'v1.0.0')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { project: string; name: string; versionName: string; json: boolean }) => {
    const ctx = getCtx();
    const git = detectGitInfo();
    const configPath = writeLocalConfig(process.cwd(), {
      serverUrl: ctx.serverUrl,
      projectKey: opts.project,
      projectName: opts.name,
      defaultVersion: opts.versionName,
    });

    let serverSynced = false;
    try {
      await ctx.client.post('/api/v1/projects', {
        key: opts.project,
        name: opts.name,
        repoPath: process.cwd(),
        defaultBranch: git.branch || 'main',
      });
      await ctx.client.post(`/api/v1/projects/${opts.project}/versions`, {
        versionName: opts.versionName,
        status: 'testing',
        gitBranch: git.branch || 'main',
        inheritScope: false,
      });
      serverSynced = true;
    } catch {
      serverSynced = false;
    }

    outputData(
      { ok: true, configPath, projectKey: opts.project, serverUrl: ctx.serverUrl, serverSynced },
      opts.json,
      () => {
        console.log(pc.green(`✓ 已初始化 ${configPath}`));
        console.log(`  项目: ${opts.project} (${opts.name})`);
        console.log(`  服务同步: ${serverSynced ? pc.green('已同步') : pc.yellow('服务未启动，已仅写入本地配置')}`);
      },
    );
  });

// ==================== status ====================
program
  .command('status')
  .description('检查本地 VibeLens 服务状态、当前绑定项目及活跃版本')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { json: boolean }) => {
    const ctx = getCtx();
    const health = await ctx.client.get<Record<string, unknown>>('/api/v1/health');
    let versions: unknown[] = [];
    if (ctx.projectKey) {
      try {
        const res = await ctx.client.get<{ items: unknown[] }>(
          `/api/v1/projects/${ctx.projectKey}/versions`,
        );
        versions = res.items;
      } catch {
        versions = [];
      }
    }
    const payload = {
      ok: true,
      serverUrl: ctx.serverUrl,
      configPath: ctx.configPath,
      projectKey: ctx.projectKey || null,
      defaultVersion: ctx.defaultVersion || null,
      health,
      versions,
    };
    outputData(payload, opts.json, () => {
      console.log(pc.green('✓ VibeLens 本地服务在线:'), ctx.serverUrl);
      console.log('  当前项目:', ctx.projectKey || '(未绑定，可运行 vibelens init)');
      console.log('  版本数量:', versions.length);
    });
  });

// ==================== project ====================
const projectCmd = program.command('project').description('项目管理（查看列表、删除项目）');

projectCmd
  .command('list')
  .description('查看本地 VibeLens 已注册的全部项目')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { json: boolean }) => {
    const ctx = getCtx();
    const data = await ctx.client.get<{
      items: Array<{ key: string; name: string; repoPath: string; defaultBranch: string }>;
    }>('/api/v1/projects');
    outputData(data, opts.json, () => {
      if (data.items.length === 0) {
        console.log(pc.dim('当前尚无项目。'));
        return;
      }
      for (const p of data.items) {
        console.log(`${pc.cyan(p.key)} — ${pc.bold(p.name)} (${p.defaultBranch})`);
      }
    });
  });

projectCmd
  .command('delete <projectKey>')
  .description('永久删除指定项目及其全部版本、任务、决策、用例与测试记录')
  .option('--yes', '跳过二次确认直接删除', false)
  .option('--json', 'JSON 输出', false)
  .action(async (projectKey: string, opts: { yes: boolean; json: boolean }) => {
    const ctx = getCtx();
    if (!opts.yes) {
      throw new Error(
        `删除项目 "${projectKey}" 不可恢复，请显式传入 --yes 确认（例如：vibelens project delete ${projectKey} --yes）`,
      );
    }
    const res = await ctx.client.delete<{ ok: boolean }>(
      `/api/v1/projects/${encodeURIComponent(projectKey)}`,
    );
    outputData({ ...res, deletedProjectKey: projectKey }, opts.json, () => {
      console.log(pc.green(`✓ 已永久删除项目 ${projectKey}`));
    });
  });

// ==================== version ====================
const versionCmd = program
  .command('version')
  .description('多版本迭代管理（SemVer 2.0.0 语义切版、状态治理、重命名与跨版本对比）');

versionCmd
  .command('list')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const data = await ctx.client.get<{
      items: Array<{
        versionName: string;
        parentVersionName: string | null;
        status: string;
        stats?: { overallPassRate: number; plannedTotal: number };
      }>;
    }>(`/api/v1/projects/${key}/versions`);
    outputData(data, opts.json, () => {
      for (const v of [...data.items].reverse()) {
        const parentStr = v.parentVersionName ? ` ← ${v.parentVersionName}` : '';
        console.log(
          `${pc.bold(v.versionName)}${pc.dim(parentStr)} [${v.status}] — 通过率 ${v.stats?.overallPassRate ?? 0}% (${v.stats?.plannedTotal ?? 0} 条计划用例)`,
        );
      }
    });
  });

versionCmd
  .command('next')
  .description('按 SemVer 2.0.0 规范推荐下一个合法版本号（patch/minor/major/rc）并体检现有版本')
  .option('--from <parentVersion>', '指定基线父版本（默认取最新 SemVer 版本）')
  .option('--pre-tag <tag>', '预发布标签: rc | beta | alpha', 'rc')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { from?: string; preTag: string; json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const sp = new URLSearchParams();
    if (opts.from) sp.set('from', opts.from);
    if (opts.preTag) sp.set('preTag', opts.preTag);
    const data = await ctx.client.get<{
      baseVersion: string | null;
      phase: string;
      suggestions: Array<{
        bumpType: string;
        versionName: string;
        label: string;
        recommendedBranch: string;
        recommended: boolean;
      }>;
      healthIssues: Array<{ severity: string; message: string }>;
    }>(`/api/v1/projects/${key}/versions/next-suggestions?${sp.toString()}`);
    outputData(data, opts.json, () => {
      console.log(
        pc.bold(`SemVer 2.0.0 下一版本建议 (基线: ${data.baseVersion ?? '首个版本'})`),
      );
      for (const s of data.suggestions) {
        const mark = s.recommended ? pc.green('★') : ' ';
        console.log(
          ` ${mark} ${pc.cyan(s.versionName.padEnd(14))} ${s.label}  (${pc.dim(s.recommendedBranch)})`,
        );
      }
      if (data.healthIssues.length > 0) {
        console.log(pc.yellow('\n版本健康治理建议:'));
        for (const h of data.healthIssues) {
          console.log(`  - ${h.message}`);
        }
      }
    });
  });

versionCmd
  .command('create [versionName]')
  .description('按 SemVer 2.0.0 创建新迭代版本（支持 --bump 自动推算与 --release-parent 自动收口父版本）')
  .option('--bump <type>', '按变更语义自动推算版本号: patch | minor | major | prerelease | graduate')
  .option('--pre-tag <tag>', '预发布标签: rc | beta | alpha', 'rc')
  .option('--from <parentVersion>', '父版本名称（继承其非废弃用例为 Regression 基线）')
  .option('--release-parent', '切出新版本时同步将父版本标记为 released（推荐）', false)
  .option('--archive-parent', '切出新版本时同步将父版本标记为 archived', false)
  .option('--allow-non-semver', '允许非标准三段 SemVer 版本号（不推荐）', false)
  .option('--branch <gitBranch>', '关联 Git 分支')
  .option('--notes <releaseNotes>', '版本说明', '')
  .option('--json', 'JSON 输出', false)
  .action(
    async (
      versionName: string | undefined,
      opts: {
        bump?: string;
        preTag: string;
        from?: string;
        releaseParent: boolean;
        archiveParent: boolean;
        allowNonSemver: boolean;
        branch?: string;
        notes: string;
        json: boolean;
      },
    ) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      const git = detectGitInfo();
      const previousVersionAction = opts.releaseParent
        ? 'release'
        : opts.archiveParent
          ? 'archive'
          : 'keep';
      const created = await ctx.client.post<{ versionName: string; parentVersionName?: string | null }>(
        `/api/v1/projects/${key}/versions`,
        {
          versionName: versionName || undefined,
          bumpType: opts.bump || undefined,
          preTag: opts.preTag || 'rc',
          parentVersionName: opts.from ?? null,
          gitBranch: opts.branch || git.branch || 'main',
          releaseNotes: opts.notes,
          inheritScope: Boolean(opts.from),
          previousVersionAction,
          strictSemver: !opts.allowNonSemver,
        },
      );
      outputData(created, opts.json, () => {
        console.log(
          pc.green(`✓ 已创建版本 ${created.versionName}`),
          opts.from ? `(继承自 ${opts.from} 基线)` : '',
          previousVersionAction === 'release' && opts.from
            ? pc.dim(`，已将 ${opts.from} 标为 released`)
            : '',
        );
      });
    },
  );

versionCmd
  .command('update <versionName>')
  .description('更新版本生命周期状态、重命名规范化版本号或修改说明')
  .option('--status <status>', '版本状态: planning | testing | released | archived')
  .option('--rename <newVersionName>', '重命名/规范化版本号（遵循 SemVer 2.0.0，例如 v0.1 -> v0.1.0）')
  .option('--notes <releaseNotes>', '更新版本说明')
  .option('--branch <gitBranch>', '更新关联 Git 分支')
  .option('--json', 'JSON 输出', false)
  .action(
    async (
      versionName: string,
      opts: { status?: string; rename?: string; notes?: string; branch?: string; json: boolean },
    ) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      const updated = await ctx.client.patch<{ versionName: string; status: string }>(
        `/api/v1/projects/${key}/versions/${encodeURIComponent(versionName)}`,
        {
          ...(opts.status ? { status: opts.status } : {}),
          ...(opts.rename ? { newVersionName: opts.rename } : {}),
          ...(opts.notes !== undefined ? { releaseNotes: opts.notes } : {}),
          ...(opts.branch !== undefined ? { gitBranch: opts.branch } : {}),
          strictSemver: true,
        },
      );
      outputData(updated, opts.json, () => {
        console.log(pc.green(`✓ 已更新版本 ${updated.versionName} [${updated.status}]`));
      });
    },
  );

versionCmd
  .command('delete <versionName>')
  .description('删除误建或废弃的迭代版本')
  .option('--yes', '确认永久删除', false)
  .option('--json', 'JSON 输出', false)
  .action(async (versionName: string, opts: { yes: boolean; json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    if (!opts.yes) {
      throw new Error(
        `删除版本 "${versionName}" 将移除该版本的任务、计划与执行记录，请显式传入 --yes 确认`,
      );
    }
    const res = await ctx.client.delete<{ ok: boolean; deletedVersionName: string }>(
      `/api/v1/projects/${key}/versions/${encodeURIComponent(versionName)}`,
    );
    outputData(res, opts.json, () => {
      console.log(pc.green(`✓ 已删除版本 ${versionName}`));
    });
  });

versionCmd
  .command('diff <fromVersion> <toVersion>')
  .description('跨版本回归与用例演进对比')
  .option('--json', 'JSON 输出', false)
  .action(async (fromVersion: string, toVersion: string, opts: { json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const diff = await ctx.client.get<{
      summary: Record<string, number>;
      entries: unknown[];
    }>(
      `/api/v1/projects/${key}/versions-diff?from=${encodeURIComponent(fromVersion)}&to=${encodeURIComponent(toVersion)}`,
    );
    outputData(diff, opts.json, () => {
      console.log(pc.bold(`Version Diff: ${fromVersion} -> ${toVersion}`));
      console.log(diff.summary);
    });
  });

// ==================== case ====================
const caseCmd = program.command('case').description('多版本测试用例管理与快照升级');

caseCmd
  .command('list')
  .option('--version <versionName>', '筛选指定版本计划内用例')
  .option('--review <status>', '按审核状态筛选: pending | ai_approved | needs_human | approved | rejected')
  .option('--method <designMethod>', '按测试方法论筛选: scenario | equivalence_partition | boundary_value | decision_table | state_transition | pairwise | error_guessing | security_auth | regression | unspecified')
  .option('--stale', '仅看过期（Stale）用例', false)
  .option('--json', 'JSON 输出', false)
  .action(
    async (opts: {
      version?: string;
      review?: string;
      method?: string;
      stale: boolean;
      json: boolean;
    }) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      const sp = new URLSearchParams();
      if (opts.version) sp.set('versionName', opts.version);
      if (opts.review) sp.set('reviewStatus', opts.review);
      if (opts.method) sp.set('designMethod', opts.method);
      if (opts.stale) sp.set('staleOnly', 'true');
      const data = await ctx.client.get<{
        items: Array<{
          caseKey: string;
          currentVersionNo: number;
          priority: string;
          designMethod: string;
          reviewStatus: string;
          qualityScore: number;
          latestVersion: { title: string };
          effectiveStatus?: string;
        }>;
      }>(`/api/v1/projects/${key}/cases?${sp.toString()}`);
      outputData(data, opts.json, () => {
        for (const c of data.items) {
          console.log(
            `${pc.cyan(c.caseKey)}@v${c.currentVersionNo} [${c.priority}] [${c.designMethod}] [${c.reviewStatus} ${c.qualityScore}分] (${c.effectiveStatus ?? '-'}) ${c.latestVersion.title}`,
          );
        }
      });
    },
  );

caseCmd
  .command('coverage')
  .description('检查各功能模块的测试设计方法论覆盖率与测试金字塔分布')
  .option('--version <versionName>', '目标版本名称')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { version?: string; json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const sp = new URLSearchParams();
    const ver = opts.version || ctx.defaultVersion;
    if (ver) {
      sp.set('versionName', ver);
    }
    const report = await ctx.client.get<MethodologyCoverageReportDTO>(
      `/api/v1/projects/${key}/methodology-coverage${sp.toString() ? `?${sp.toString()}` : ''}`,
    );
    outputData(report, opts.json, () => {
      console.log(
        pc.bold(
          `测试设计方法论覆盖率 (${report.projectKey}${report.versionName ? `@${report.versionName}` : ''}): ${report.overallCoverageRate}%`,
        ),
      );
      console.log(
        `  用例总数: ${report.totalCases} | 已标注方法论: ${report.taggedCases} (${report.taggedRate}%) | 需求锚定: ${report.groundedCases} (${report.groundedRate}%) | 模板: ${report.policy.templateId}`,
      );
      console.log(
        `  测试分层: Unit=${report.pyramidCounts.unit} API=${report.pyramidCounts.api} E2E=${report.pyramidCounts.e2e} Visual=${report.pyramidCounts.visual} AI_Eval=${report.pyramidCounts.ai_eval}`,
      );
      if (report.missingRequired.length > 0) {
        console.log(pc.yellow(`  缺失必选方法论: ${report.missingRequired.join(', ')}`));
      }
      for (const f of report.features) {
        const miss = f.missingRequired.length > 0 ? pc.yellow(` 缺: ${f.missingRequired.join(',')}`) : pc.green(' 全覆盖');
        console.log(`  - ${f.featureKey} (${f.featureName}): ${f.totalCases} 条, 覆盖 ${f.coverageRate}%${miss}`);
      }
    });
  });

caseCmd
  .command('review [caseKey]')
  .description('AI 自动初审（--auto）或写入单条用例的独立评审结论')
  .option('--auto', '按系统设置中的自动审核策略批量审核用例', false)
  .option('--version <versionName>', '目标版本名称（配合 --auto 使用）')
  .option('--status <status>', '审核结论: ai_approved | approved | needs_human | rejected | deprecated')
  .option('--score <number>', '质量评分 (0-100)')
  .option('--by <reviewer>', '审核人/AI 角色标识', 'ai-reviewer')
  .option('--note <text>', '审核评语/改进建议', '')
  .option('--json', 'JSON 输出', false)
  .action(
    async (
      caseKey: string | undefined,
      opts: {
        auto: boolean;
        version?: string;
        status?: string;
        score?: string;
        by: string;
        note: string;
        json: boolean;
      },
    ) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);

      if (opts.auto) {
        const res = await ctx.client.post<{
          evaluated: number;
          aiApproved: number;
          needsHuman: number;
          pending: number;
          skippedHumanApproved: number;
        }>(`/api/v1/projects/${key}/cases/auto-review`, {
          versionName: opts.version || ctx.defaultVersion,
        });
        outputData(res, opts.json, () => {
          console.log(
            pc.green(
              `✓ AI 自动初审完成：共评估 ${res.evaluated} 条 → AI 放行 ${res.aiApproved} 条，转人工复核 ${res.needsHuman} 条（跳过已人工确认 ${res.skippedHumanApproved} 条）`,
            ),
          );
        });
        return;
      }

      if (!caseKey || !opts.status) {
        throw new Error('请使用 --auto 批量初审，或指定 <caseKey> 与 --status <状态>');
      }
      const res = await ctx.client.patch(
        `/api/v1/projects/${key}/cases/${encodeURIComponent(caseKey)}/review`,
        {
          reviewStatus: opts.status,
          reviewedBy: opts.by,
          reviewNote: opts.note,
          ...(opts.score !== undefined ? { qualityScore: Number(opts.score) } : {}),
        },
      );
      outputData(res, opts.json, () => {
        console.log(pc.green(`✓ 已写入 ${caseKey} 审核结论 -> ${opts.status} (${opts.by})`));
      });
    },
  );

caseCmd
  .command('upsert')
  .description('从 JSON 文件批量创建或自动升级用例不可变快照版本')
  .requiredOption('--file <jsonFile>', '用例 JSON 文件路径（数组或 { cases: [...] }）')
  .option('--version <versionName>', '归属版本名称')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { file: string; version?: string; json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const raw = JSON.parse(fs.readFileSync(path.resolve(opts.file), 'utf-8')) as
      | UpsertTestCaseInput[]
      | { cases: UpsertTestCaseInput[] };
    const cases = Array.isArray(raw) ? raw : raw.cases;
    const res = await ctx.client.post(`/api/v1/projects/${key}/cases/upsert`, {
      versionName: opts.version || ctx.defaultVersion,
      cases,
    });
    outputData(res, opts.json, () => {
      console.log(pc.green('✓ 用例同步完成:'), res);
    });
  });

caseCmd
  .command('mark-stale <caseKey>')
  .description('标记受迭代波及的存量用例为 Stale（待复核）')
  .option('--reason <reason>', '过期原因说明', '代码迭代导致需复核')
  .option('--clear', '清除 Stale 标记', false)
  .option('--json', 'JSON 输出', false)
  .action(async (caseKey: string, opts: { reason: string; clear: boolean; json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const res = await ctx.client.patch(
      `/api/v1/projects/${key}/cases/${encodeURIComponent(caseKey)}/stale`,
      { isStale: !opts.clear, reason: opts.reason },
    );
    outputData(res, opts.json, () => {
      console.log(pc.green(`✓ 已${opts.clear ? '清除' : '标记'} ${caseKey} Stale 状态`));
    });
  });

// ==================== ingest & run ====================
program
  .command('ingest')
  .description('解析 Playwright / Vitest / JUnit / Generic 报告并上报执行结果与截图证据')
  .requiredOption('--framework <name>', '报告类型: playwright | vitest | junit | generic')
  .requiredOption('--report <file>', '测试报告文件路径')
  .option('--version <versionName>', '目标迭代版本号')
  .option('--partial', '标记为修复后的局部重跑（Partial Run）', false)
  .option('--env <environment>', '目标测试环境标识（local | dev | staging | prod）', 'local')
  .option('--branch <gitBranch>', 'Git 分支')
  .option('--commit <gitCommit>', 'Git Commit SHA')
  .option('--trigger <source>', '触发来源', 'cli')
  .option('--json', 'JSON 输出', false)
  .action(
    async (opts: {
      framework: SupportedFramework;
      report: string;
      version?: string;
      env: string;
      partial: boolean;
      branch?: string;
      commit?: string;
      trigger: string;
      json: boolean;
    }) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      const versionName = opts.version || ctx.defaultVersion;
      if (!versionName) {
        throw new Error('请通过 --version <versionName> 指定目标版本号');
      }
      const results = parseReportFile(opts.framework, opts.report);
      if (results.length === 0) {
        throw new Error(`未在报告中解析到任何测试用例结果: ${opts.report}`);
      }
      const git = detectGitInfo();
      const run = await ctx.client.post<TestRunDTO>('/api/v1/runs/ingest', {
        projectKey: key,
        versionName,
        environment: opts.env || 'local',
        runType: opts.partial ? 'partial' : 'full',
        framework: opts.framework,
        triggerSource: opts.trigger,
        gitBranch: opts.branch || git.branch,
        gitCommit: opts.commit || git.commit,
        results,
      });

      outputData(run, opts.json, () => {
        console.log(
          pc.green(
            `✓ 上报成功: ${key}@${versionName} [${run.environment}] Round #${run.roundNo} (${run.runType})`,
          ),
        );
        console.log(
          `  通过 ${run.summary.passed} | 失败 ${run.summary.failed} | 通过率 ${run.summary.passRate}%`,
        );
        console.log(`  看板地址: ${ctx.serverUrl}/runs?runId=${run.id}`);
      });
    },
  );

const runCmd = program.command('run').description('查询执行批次与对比 Run Diff');
runCmd
  .command('diff <runA> <runB>')
  .option('--json', 'JSON 输出', false)
  .action(async (runA: string, runB: string, opts: { json: boolean }) => {
    const ctx = getCtx();
    const diff = await ctx.client.get(`/api/v1/runs-diff?runA=${runA}&runB=${runB}`);
    outputData(diff, opts.json);
  });

// ==================== triage, fix-packet & fix ====================
const triageCmd = program.command('triage').description('查看失败指纹聚类');
triageCmd
  .command('list')
  .requiredOption('--version <versionName>', '目标版本号')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { version: string; json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const data = await ctx.client.get<{ items: Array<{ errorSignature: string; affectedCount: number; triageStatus: string; sampleErrorMessage: string }> }>(
      `/api/v1/projects/${key}/triage?versionName=${encodeURIComponent(opts.version)}`,
    );
    outputData(data, opts.json, () => {
      if (data.items.length === 0) {
        console.log(pc.green(`✓ 版本 ${opts.version} 当前无未解决失败聚类`));
        return;
      }
      for (const c of data.items) {
        console.log(
          `${pc.red(c.errorSignature)} (${c.affectedCount} 条, ${c.triageStatus}): ${c.sampleErrorMessage}`,
        );
      }
    });
  });

program
  .command('fix-packet')
  .description('拉取高信噪比 AI Fix Packet（含护栏、堆栈、断言 Diff、截图路径与历史尝试）')
  .requiredOption('--version <versionName>', '目标版本号')
  .option('--cluster <errorSignature>', '指定错误指纹聚类')
  .option('--case <caseKey>', '指定单个失败用例 Key')
  .option('--format <fmt>', '输出格式: json | md', 'md')
  .action(
    async (opts: {
      version: string;
      cluster?: string;
      case?: string;
      format: 'json' | 'md';
    }) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      const sp = new URLSearchParams({ versionName: opts.version });
      if (opts.cluster) sp.set('cluster', opts.cluster);
      if (opts.case) sp.set('caseKey', opts.case);
      const packet = await ctx.client.get<FixPacketDTO>(
        `/api/v1/projects/${key}/fix-packet?${sp.toString()}`,
      );
      if (opts.format === 'json') {
        process.stdout.write(`${JSON.stringify(packet, null, 2)}\n`);
      } else {
        process.stdout.write(`${packet.markdown}\n`);
      }
    },
  );

const fixCmd = program.command('fix').description('记录 AI 修复轮次与提交');
fixCmd
  .command('record')
  .requiredOption('--version <versionName>', '目标版本号')
  .requiredOption('--summary <text>', '修复摘要说明')
  .option('--case <caseKey>', '关联用例 Key')
  .option('--cluster <sig>', '关联错误指纹')
  .option('--commit <sha>', '修复 Commit SHA')
  .option('--agent <name>', 'AI 工具名称', 'local-ai-agent')
  .option('--outcome <outcome>', '状态: pending | fixed | still_failing', 'pending')
  .option('--json', 'JSON 输出', false)
  .action(
    async (opts: {
      version: string;
      summary: string;
      case?: string;
      cluster?: string;
      commit?: string;
      agent: string;
      outcome: string;
      json: boolean;
    }) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      const git = detectGitInfo();
      const res = await ctx.client.post(`/api/v1/projects/${key}/fix-attempts`, {
        versionName: opts.version,
        caseKey: opts.case,
        errorSignature: opts.cluster || '',
        commitSha: opts.commit || git.commit,
        agentName: opts.agent,
        summary: opts.summary,
        outcome: opts.outcome,
      });
      outputData(res, opts.json, () => {
        console.log(pc.green('✓ 已记录 AI 修复轮次'));
      });
    },
  );

// ==================== lifecycle, task, decision, note ====================
const lifecycleCmd = program
  .command('lifecycle')
  .description('VibeCoding 全生命周期 6 阶段进度追踪与引导');

lifecycleCmd
  .command('status')
  .description('查看当前版本 6 阶段进度、待拍板事项与模块交付总览')
  .option('--version <versionName>', '目标版本号')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { version?: string; json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const ver = opts.version || ctx.defaultVersion;
    const sp = new URLSearchParams();
    if (ver) sp.set('versionName', ver);
    const data = await ctx.client.get<LifecycleOverviewDTO>(
      `/api/v1/projects/${key}/lifecycle${sp.toString() ? `?${sp.toString()}` : ''}`,
    );
    outputData(data, opts.json, () => {
      console.log(
        pc.bold(
          `VibeCoding 全生命周期状态 (${data.project.name} @ ${data.versionName}) — 总进度 ${data.overallProgress}%`,
        ),
      );
      for (const s of data.stages) {
        const tag =
          s.status === 'completed'
            ? pc.green('[完成]')
            : s.status === 'waiting_human'
              ? pc.yellow('[待人类确认]')
              : s.status === 'in_progress'
                ? pc.cyan('[进行中]')
                : pc.dim('[未开始]');
        console.log(`  0${s.order} ${s.shortTitle} ${tag} (${s.checklistDone}/${s.checklistTotal}) — ${s.liveHint}`);
      }
      console.log(`  下一步引导: ${pc.bold(data.nextGuidance.headline)}`);
    });
  });

lifecycleCmd
  .command('stage <stageId>')
  .description('更新阶段状态与产出摘要: ideation | design | planning | coding | verification | release')
  .option('--version <versionName>', '目标版本号')
  .option('--status <status>', 'not_started | in_progress | waiting_human | completed')
  .option('--summary <text>', '阶段产出摘要（人类可读）')
  .option('--doc <path>', '关联文档路径（如 docs/PRD.md）')
  .option('--by <actor>', '操作方', 'ai-agent')
  .option('--json', 'JSON 输出', false)
  .action(
    async (
      stageId: string,
      opts: {
        version?: string;
        status?: string;
        summary?: string;
        doc?: string;
        by: string;
        json: boolean;
      },
    ) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      const res = await ctx.client.patch(
        `/api/v1/projects/${key}/lifecycle/stages/${encodeURIComponent(stageId)}`,
        {
          versionName: opts.version || ctx.defaultVersion,
          ...(opts.status ? { status: opts.status } : {}),
          ...(opts.summary !== undefined ? { summary: opts.summary } : {}),
          ...(opts.doc !== undefined ? { docRef: opts.doc } : {}),
          updatedBy: opts.by,
        },
      );
      outputData(res, opts.json, () => {
        console.log(pc.green(`✓ 已更新阶段 ${stageId}`), opts.status ? `-> ${opts.status}` : '');
      });
    },
  );

const taskCmd = program.command('task').description('VibeCoding 开发任务看板与进度同步');

taskCmd
  .command('list')
  .option('--version <versionName>', '目标版本号')
  .option('--status <status>', 'todo | in_progress | in_review | done | blocked')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { version?: string; status?: string; json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const sp = new URLSearchParams();
    const ver = opts.version || ctx.defaultVersion;
    if (ver) sp.set('versionName', ver);
    if (opts.status) sp.set('status', opts.status);
    const res = await ctx.client.get<{ items: DevTaskDTO[] }>(
      `/api/v1/projects/${key}/tasks?${sp.toString()}`,
    );
    outputData(res, opts.json, () => {
      for (const t of res.items) {
        console.log(
          `${pc.cyan(t.taskKey)} [${t.priority}] [${t.status}]${t.featureKey ? ` (${t.featureKey})` : ''} ${t.title}`,
        );
      }
    });
  });

taskCmd
  .command('upsert')
  .description('从 JSON 文件批量同步开发任务卡片')
  .requiredOption('--file <jsonFile>', '任务 JSON 文件路径（数组或 { tasks: [...] }）')
  .option('--version <versionName>', '目标版本号')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { file: string; version?: string; json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const raw = JSON.parse(fs.readFileSync(path.resolve(opts.file), 'utf-8')) as
      | UpsertDevTaskInput[]
      | { tasks: UpsertDevTaskInput[] };
    const tasks = Array.isArray(raw) ? raw : raw.tasks;
    const res = await ctx.client.post<{ created: number; updated: number }>(
      `/api/v1/projects/${key}/tasks/upsert`,
      { versionName: opts.version || ctx.defaultVersion, tasks },
    );
    outputData(res, opts.json, () => {
      console.log(pc.green(`✓ 已同步任务：新增 ${res.created} / 更新 ${res.updated}`));
    });
  });

taskCmd
  .command('update <taskKey>')
  .description('更新单条任务状态、Commit 或阻塞原因')
  .option('--version <versionName>', '目标版本号')
  .option('--status <status>', 'todo | in_progress | in_review | done | blocked')
  .option('--commit <sha>', '关联 Git Commit')
  .option('--blocker <reason>', '阻塞说明')
  .option('--json', 'JSON 输出', false)
  .action(
    async (
      taskKey: string,
      opts: { version?: string; status?: string; commit?: string; blocker?: string; json: boolean },
    ) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      const res = await ctx.client.patch(
        `/api/v1/projects/${key}/tasks/${encodeURIComponent(taskKey)}`,
        {
          versionName: opts.version || ctx.defaultVersion,
          ...(opts.status ? { status: opts.status } : {}),
          ...(opts.commit !== undefined ? { commitSha: opts.commit } : {}),
          ...(opts.blocker !== undefined ? { blockerReason: opts.blocker } : {}),
          actor: 'ai-agent',
        },
      );
      outputData(res, opts.json, () => {
        console.log(pc.green(`✓ 已更新任务 ${taskKey}`), opts.status ? `-> ${opts.status}` : '');
      });
    },
  );

taskCmd
  .command('evidence <taskKey>')
  .description('为任务追加验证步骤日志、界面截图、GIF 动图（或用 --frames 自动将多张 PNG 合成 GIF）')
  .requiredOption('--title <title>', '步骤标题（例如：1440px 桌面端全流程动图走查）')
  .option('--version <versionName>', '目标版本号')
  .option('--step <number>', '步骤序号（留空自动递增）')
  .option('--status <status>', 'passed | failed | info | warning', 'passed')
  .option('--log <text>', '步骤验证日志/断言输出', '')
  .option('--screenshot <filePath>', '本地截图 / GIF / 录屏文件路径（PNG/JPG/WebP/GIF/WebM/MP4）')
  .option('--frames <paths>', '多张 PNG 路径（逗号分隔）或 PNG 目录，自动合成为循环播放的 GIF 动图上传')
  .option('--delay <ms>', '使用 --frames 合成 GIF 时每帧停留毫秒数', '1200')
  .option('--max-width <px>', '使用 --frames 合成 GIF 时的最大宽度像素', '960')
  .option('--by <actor>', '记录人/AI', 'ai-agent')
  .option('--json', 'JSON 输出', false)
  .action(
    async (
      taskKey: string,
      opts: {
        title: string;
        version?: string;
        step?: string;
        status: string;
        log: string;
        screenshot?: string;
        frames?: string;
        delay: string;
        maxWidth: string;
        by: string;
        json: boolean;
      },
    ) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      let screenshotBase64: string | undefined;
      let fileName: string | undefined;
      let mimeType = 'image/png';
      let extraInfo = '';
      if (opts.frames) {
        const frameFiles = resolveFramePaths(opts.frames);
        const built = encodePngFilesToGif(frameFiles, {
          delayMs: Number(opts.delay) || 1200,
          maxWidth: Number(opts.maxWidth) || 960,
        });
        screenshotBase64 = built.buffer.toString('base64');
        fileName = `${taskKey.toLowerCase()}-walkthrough.gif`;
        mimeType = 'image/gif';
        extraInfo = `(自动合成 ${built.frameCount} 帧 GIF: ${built.width}x${built.height})`;
      } else if (opts.screenshot) {
        const abs = path.resolve(opts.screenshot);
        if (!fs.existsSync(abs)) {
          throw new Error(`截图/动图文件不存在: ${abs}`);
        }
        screenshotBase64 = fs.readFileSync(abs).toString('base64');
        fileName = path.basename(abs);
        mimeType = detectMediaMime(abs);
        extraInfo = `(含附件 ${fileName})`;
      }
      const res = await ctx.client.post(
        `/api/v1/projects/${key}/tasks/${encodeURIComponent(taskKey)}/evidences`,
        {
          versionName: opts.version || ctx.defaultVersion,
          ...(opts.step ? { stepIndex: Number(opts.step) } : {}),
          title: opts.title,
          status: opts.status,
          logText: opts.log,
          fileName,
          mimeType,
          screenshotBase64,
          actor: opts.by,
        },
      );
      outputData(res, opts.json, () => {
        console.log(pc.green(`✓ 已为 ${taskKey} 追加步骤证据：${opts.title}`), extraInfo);
      });
    },
  );

const decisionCmd = program.command('decision').description('需求歧义、架构取舍与人类拍板队列');

decisionCmd
  .command('list')
  .option('--version <versionName>', '目标版本号')
  .option('--status <status>', 'pending | approved | rejected | superseded')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { version?: string; status?: string; json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const sp = new URLSearchParams();
    const ver = opts.version || ctx.defaultVersion;
    if (ver) sp.set('versionName', ver);
    if (opts.status) sp.set('status', opts.status);
    const res = await ctx.client.get<{ items: ProjectDecisionDTO[] }>(
      `/api/v1/projects/${key}/decisions?${sp.toString()}`,
    );
    outputData(res, opts.json, () => {
      for (const d of res.items) {
        console.log(`${pc.yellow(d.decisionKey)} [${d.status}] [${d.category}] ${d.title}`);
      }
    });
  });

decisionCmd
  .command('create')
  .requiredOption('--title <title>', '决策标题')
  .option('--version <versionName>', '目标版本号')
  .option('--stage <stageId>', '所属阶段', 'design')
  .option('--category <cat>', 'requirement | architecture | ux | risk | conflict', 'requirement')
  .option('--feature <featureKey>', '关联功能模块')
  .option('--context <text>', '背景与方案对比', '')
  .option('--recommend <text>', 'AI 推荐方案', '')
  .option('--json', 'JSON 输出', false)
  .action(
    async (opts: {
      title: string;
      version?: string;
      stage: string;
      category: string;
      feature?: string;
      context: string;
      recommend: string;
      json: boolean;
    }) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      const res = await ctx.client.post<ProjectDecisionDTO>(
        `/api/v1/projects/${key}/decisions`,
        {
          versionName: opts.version || ctx.defaultVersion,
          stageId: opts.stage,
          category: opts.category,
          featureKey: opts.feature || null,
          title: opts.title,
          context: opts.context,
          recommendation: opts.recommend,
          createdBy: 'ai-agent',
        },
      );
      outputData(res, opts.json, () => {
        console.log(pc.green(`✓ 已发起待拍板决策 ${res.decisionKey}: ${res.title}`));
      });
    },
  );

decisionCmd
  .command('resolve <decisionKey>')
  .requiredOption('--status <status>', 'approved | rejected | superseded')
  .option('--resolution <text>', '拍板结论', '')
  .option('--version <versionName>', '目标版本号')
  .option('--json', 'JSON 输出', false)
  .action(
    async (
      decisionKey: string,
      opts: { status: string; resolution: string; version?: string; json: boolean },
    ) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      const res = await ctx.client.patch(
        `/api/v1/projects/${key}/decisions/${encodeURIComponent(decisionKey)}`,
        {
          versionName: opts.version || ctx.defaultVersion,
          status: opts.status,
          resolution: opts.resolution,
          decidedBy: 'human',
        },
      );
      outputData(res, opts.json, () => {
        console.log(pc.green(`✓ 决策 ${decisionKey} 已更新为 ${opts.status}`));
      });
    },
  );

decisionCmd
  .command('evidence <decisionKey>')
  .description('为决策卡追加步骤验证日志、原型对比截图或 GIF 动图（支持 --frames 多帧合成 GIF）')
  .requiredOption('--title <title>', '证据标题（例如：方案 A 与方案 B 交互对比动图）')
  .option('--version <versionName>', '目标版本号')
  .option('--step <number>', '序号（留空自动递增）')
  .option('--status <status>', 'passed | failed | info | warning', 'info')
  .option('--log <text>', '详细说明/对比日志', '')
  .option('--screenshot <filePath>', '本地截图 / GIF / 录屏文件路径（PNG/JPG/WebP/GIF/WebM/MP4）')
  .option('--frames <paths>', '多张 PNG 路径（逗号分隔）或目录，自动合成为 GIF 动图')
  .option('--delay <ms>', '合成 GIF 时每帧停留毫秒数', '1200')
  .option('--max-width <px>', '合成 GIF 最大宽度像素', '960')
  .option('--by <actor>', '记录人/AI', 'ai-agent')
  .option('--json', 'JSON 输出', false)
  .action(
    async (
      decisionKey: string,
      opts: {
        title: string;
        version?: string;
        step?: string;
        status: string;
        log: string;
        screenshot?: string;
        frames?: string;
        delay: string;
        maxWidth: string;
        by: string;
        json: boolean;
      },
    ) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      let screenshotBase64: string | undefined;
      let fileName: string | undefined;
      let mimeType = 'image/png';
      let extraInfo = '';
      if (opts.frames) {
        const frameFiles = resolveFramePaths(opts.frames);
        const built = encodePngFilesToGif(frameFiles, {
          delayMs: Number(opts.delay) || 1200,
          maxWidth: Number(opts.maxWidth) || 960,
        });
        screenshotBase64 = built.buffer.toString('base64');
        fileName = `${decisionKey.toLowerCase()}-compare.gif`;
        mimeType = 'image/gif';
        extraInfo = `(自动合成 ${built.frameCount} 帧 GIF)`;
      } else if (opts.screenshot) {
        const abs = path.resolve(opts.screenshot);
        if (!fs.existsSync(abs)) {
          throw new Error(`截图/动图文件不存在: ${abs}`);
        }
        screenshotBase64 = fs.readFileSync(abs).toString('base64');
        fileName = path.basename(abs);
        mimeType = detectMediaMime(abs);
        extraInfo = `(含附件 ${fileName})`;
      }
      const res = await ctx.client.post(
        `/api/v1/projects/${key}/decisions/${encodeURIComponent(decisionKey)}/evidences`,
        {
          versionName: opts.version || ctx.defaultVersion,
          ...(opts.step ? { stepIndex: Number(opts.step) } : {}),
          title: opts.title,
          status: opts.status,
          logText: opts.log,
          fileName,
          mimeType,
          screenshotBase64,
          actor: opts.by,
        },
      );
      outputData(res, opts.json, () => {
        console.log(pc.green(`✓ 已为决策 ${decisionKey} 追加证据：${opts.title}`), extraInfo);
      });
    },
  );

const gifCmd = program.command('gif').description('将多张 PNG 步骤截图快速合成为循环播放的 GIF 动图');
gifCmd
  .command('create')
  .requiredOption('--frames <paths>', '多张 PNG 路径（逗号分隔）或包含 PNG 的目录')
  .requiredOption('--out <file>', '输出 GIF 文件路径（如 ./demo.gif）')
  .option('--delay <ms>', '每帧停留毫秒数', '1200')
  .option('--max-width <px>', '输出最大宽度像素', '960')
  .option('--json', 'JSON 输出', false)
  .action(
    (opts: { frames: string; out: string; delay: string; maxWidth: string; json: boolean }) => {
      const frameFiles = resolveFramePaths(opts.frames);
      const built = encodePngFilesToGif(frameFiles, {
        delayMs: Number(opts.delay) || 1200,
        maxWidth: Number(opts.maxWidth) || 960,
      });
      const outPath = path.resolve(opts.out);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, built.buffer);
      outputData(
        {
          ok: true,
          outPath,
          frameCount: built.frameCount,
          width: built.width,
          height: built.height,
          sizeBytes: built.buffer.length,
        },
        opts.json,
        () => {
          console.log(
            pc.green(
              `✓ 已合成 ${built.frameCount} 帧 GIF (${built.width}x${built.height}, ${Math.round(built.buffer.length / 1024)} KB) -> ${outPath}`,
            ),
          );
        },
      );
    },
  );

const noteCmd = program.command('note').description('向项目全生命周期故事线记录人话里程碑');
noteCmd
  .command('add')
  .requiredOption('--title <title>', '里程碑标题')
  .option('--detail <text>', '详细说明', '')
  .option('--stage <stageId>', '所属阶段', 'coding')
  .option('--version <versionName>', '目标版本号')
  .option('--by <actor>', '记录人', 'ai-agent')
  .option('--json', 'JSON 输出', false)
  .action(
    async (opts: {
      title: string;
      detail: string;
      stage: string;
      version?: string;
      by: string;
      json: boolean;
    }) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      const res = await ctx.client.post(`/api/v1/projects/${key}/events`, {
        versionName: opts.version || ctx.defaultVersion,
        eventType: 'note',
        stageId: opts.stage,
        actor: opts.by,
        title: opts.title,
        detail: opts.detail,
      });
      outputData(res, opts.json, () => {
        console.log(pc.green(`✓ 已记录里程碑：${opts.title}`));
      });
    },
  );

// ==================== gate ====================
const gateCmd = program.command('gate').description('质量发布门禁检查');
gateCmd
  .command('check')
  .requiredOption('--version <versionName>', '目标版本号')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { version: string; json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const gate = await ctx.client.get<QualityGateResultDTO>(
      `/api/v1/projects/${key}/gate?versionName=${encodeURIComponent(opts.version)}`,
    );
    outputData(gate, opts.json, () => {
      console.log(
        gate.passed
          ? pc.green(`✓ 质量门禁通过 (${opts.version})`)
          : pc.red(`✗ 质量门禁未通过 (${opts.version})`),
      );
      for (const c of gate.checks) {
        console.log(
          `  ${c.passed ? pc.green('PASS') : pc.red('FAIL')} ${c.name}: ${c.actual} (${c.threshold})`,
        );
      }
    });
    if (!gate.passed) {
      process.exitCode = 2;
    }
  });

// ==================== auto, sync, watch (Zero-Prompt Auto-Sync) ====================
const autoCmd = program
  .command('auto')
  .description('一键开启/关闭免提示词全自动同步（Always-On 规则 + Git Hook + Claude Hook）');

autoCmd
  .command('enable')
  .description('一键配置 Always-On 常驻规则、Git post-commit 钩子与 Claude Code 原生 Hooks')
  .option('--dir <directory>', '目标项目目录', process.cwd())
  .option('--skip-git-hook', '跳过安装 Git post-commit 钩子', false)
  .option('--skip-claude-hook', '跳过安装 Claude Code .claude/settings.json Hooks', false)
  .option('--json', 'JSON 输出', false)
  .action(
    (opts: { dir: string; skipGitHook: boolean; skipClaudeHook: boolean; json: boolean }) => {
      const res = enableAutoSync({
        targetDir: opts.dir,
        cliBinPath: __filename,
        skipGitHook: opts.skipGitHook,
        skipClaudeHook: opts.skipClaudeHook,
      });
      outputData({ ok: true, ...res }, opts.json, () => {
        console.log(pc.green('✓ 已开启 VibeLens 全自动同步（无需每次手动复制提示词）：'));
        console.log(`  1. Skill 全部安装完成（含 Cursor alwaysApply: true）: ${res.installedSkills.length} 个目标`);
        console.log(`  2. Always-On 常驻协议已注入: ${res.alwaysOnFiles.map((p) => path.basename(p)).join(', ')}`);
        console.log(
          `  3. Git post-commit 钩子: ${res.gitHookPath ? pc.green(res.gitHookPath) : pc.yellow('跳过（未检测到 .git 或已禁用）')}`,
        );
        console.log(
          `  4. Claude Code 原生 Hooks: ${res.claudeHookPath ? pc.green(res.claudeHookPath) : pc.yellow('已跳过')}`,
        );
        console.log(
          pc.dim('\n  提示：可选在终端运行 `vibelens watch` 实时监听测试报告变更并秒级上报看板。'),
        );
      });
    },
  );

autoCmd
  .command('disable')
  .description('安全移除由 vibelens 注入的自动同步块与钩子（保留你原有的规则与脚本）')
  .option('--dir <directory>', '目标项目目录', process.cwd())
  .option('--json', 'JSON 输出', false)
  .action((opts: { dir: string; json: boolean }) => {
    const res = disableAutoSync(opts.dir);
    outputData({ ok: true, ...res }, opts.json, () => {
      console.log(pc.green('✓ 已关闭 VibeLens 自动同步：'));
      console.log(`  已移除常驻块: ${res.removedFromAlwaysOn.length} 个文件`);
      console.log(`  Git post-commit 钩子移除: ${res.removedGitHook ? '是' : '无需移除'}`);
      console.log(`  Claude Code Hooks 移除: ${res.removedClaudeHook ? '是' : '无需移除'}`);
    });
  });

autoCmd
  .command('status')
  .description('检查当前项目的自动同步配置状态与可发现的测试报告')
  .option('--dir <directory>', '目标项目目录', process.cwd())
  .option('--json', 'JSON 输出', false)
  .action((opts: { dir: string; json: boolean }) => {
    const ctx = getCtx();
    const status = getAutoSyncStatus(opts.dir, ctx.reportPaths);
    outputData(status, opts.json, () => {
      const mark = (ok: boolean) => (ok ? pc.green('已启用') : pc.yellow('未启用'));
      console.log(pc.bold(`VibeLens 自动同步状态 (${status.targetDir})`));
      console.log(`  AGENTS.md Always-On 协议:  ${mark(status.agentsMd)}`);
      console.log(`  CLAUDE.md Always-On 协议:  ${mark(status.claudeMd)}`);
      console.log(`  Cursor Rule alwaysApply:   ${mark(status.cursorAlwaysApply)}`);
      console.log(`  Git post-commit 钩子:      ${mark(status.gitPostCommitHook)}`);
      console.log(`  Claude Code 原生 Hooks:    ${mark(status.claudeSettingsHook)}`);
      console.log(`  当前发现测试报告文件:      ${status.discoveredReports.length} 个`);
      for (const r of status.discoveredReports) {
        console.log(`    - [${r.framework}] ${r.relativePath}`);
      }
    });
  });

program
  .command('sync')
  .description('增量同步最新 Git 提交（故事线 + TASK-XX 自动流转）及最新测试报告')
  .option('--version <versionName>', '目标版本号')
  .option('--commit', '仅同步最新 Git 提交', false)
  .option('--reports', '仅同步最新测试报告', false)
  .option('--force', '忽略去重缓存强制重新同步', false)
  .option('--quiet', '静默容错模式（服务离线时退出码仍为 0，适合 Hook 调用）', false)
  .option('--json', 'JSON 输出', false)
  .action(
    async (opts: {
      version?: string;
      commit: boolean;
      reports: boolean;
      force: boolean;
      quiet: boolean;
      json: boolean;
    }) => {
      const ctx = getCtx();
      if (!ctx.projectKey) {
        if (opts.quiet) return;
        requireProjectKey(ctx.projectKey);
      }
      const both = !opts.commit && !opts.reports;
      const res = await runAutoSyncOnce({
        client: ctx.client,
        projectKey: ctx.projectKey,
        versionName: opts.version || ctx.defaultVersion,
        cwd: ctx.configDir,
        reportPaths: ctx.reportPaths,
        syncCommit: both || opts.commit,
        syncReports: both || opts.reports,
        force: opts.force,
      });

      if (opts.quiet) return;

      outputData(res, opts.json, () => {
        if (res.offline) {
          console.log(pc.yellow('! 本地 VibeLens 服务未启动，本次同步已跳过'));
          return;
        }
        if (res.syncedCommit) {
          console.log(
            pc.green(`✓ 已同步 Git 提交 [${res.syncedCommit.sha}] ${res.syncedCommit.subject}`),
          );
          if (res.syncedCommit.updatedTasks.length > 0) {
            console.log(`  自动更新关联任务: ${res.syncedCommit.updatedTasks.join(', ')}`);
          }
        }
        for (const r of res.ingestedReports) {
          console.log(
            pc.green(
              `✓ 已自动上报 [${r.framework}] ${r.relativePath} -> Run #${r.runId} (通过率 ${r.passRate}%, 共 ${r.total} 条)`,
            ),
          );
        }
        if (!res.syncedCommit && res.ingestedReports.length === 0) {
          console.log(pc.dim('无新增提交或测试报告变更，看板已是最新。'));
        }
      });
    },
  );

program
  .command('watch')
  .description('后台监听 Git 提交与测试报告文件变化，秒级自动同步到可视化看板')
  .option('--version <versionName>', '目标版本号')
  .option('--interval <ms>', '轮询间隔毫秒数', '2000')
  .action(async (opts: { version?: string; interval: string }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const intervalMs = Math.max(800, Number(opts.interval) || 2000);
    console.log(
      pc.cyan(
        `◉ VibeLens Auto-Watch 已启动 (${key}@${opts.version || ctx.defaultVersion || 'auto'}) — 每 ${intervalMs}ms 监听 Git 提交与测试报告...`,
      ),
    );
    console.log(pc.dim(`  工作目录: ${ctx.configDir} | 服务端: ${ctx.serverUrl}`));
    console.log(pc.dim('  按 Ctrl+C 停止监听\n'));

    let running = false;
    const tick = async () => {
      if (running) return;
      running = true;
      try {
        const res = await runAutoSyncOnce({
          client: ctx.client,
          projectKey: key,
          versionName: opts.version || ctx.defaultVersion,
          cwd: ctx.configDir,
          reportPaths: ctx.reportPaths,
          syncCommit: true,
          syncReports: true,
        });
        const ts = new Date().toLocaleTimeString();
        if (res.syncedCommit) {
          console.log(
            pc.green(
              `[${ts}] 同步 Git [${res.syncedCommit.sha}] ${res.syncedCommit.subject}${res.syncedCommit.updatedTasks.length ? ` (自动更新 ${res.syncedCommit.updatedTasks.join(', ')})` : ''}`,
            ),
          );
        }
        for (const r of res.ingestedReports) {
          console.log(
            pc.green(
              `[${ts}] 自动上报 [${r.framework}] ${r.relativePath} -> Run #${r.runId} (通过率 ${r.passRate}%)`,
            ),
          );
        }
      } finally {
        running = false;
      }
    };

    await tick();
    const timer = setInterval(tick, intervalMs);
    process.on('SIGINT', () => {
      clearInterval(timer);
      console.log(pc.dim('\n已停止 VibeLens Auto-Watch。'));
      process.exit(0);
    });
  });

// ==================== env & runner ====================
const envCmd = program
  .command('env')
  .description('多环境管理（Local / Dev / Staging / Prod 与多环境健康查询）');

envCmd
  .command('list')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const data = await ctx.client.get<{
      items: Array<{ envKey: string; label: string; baseUrl: string; isDefault: boolean }>;
    }>(`/api/v1/projects/${key}/environments`);
    outputData(data, opts.json, () => {
      for (const e of data.items) {
        console.log(
          `${pc.cyan(e.envKey.padEnd(10))} ${pc.bold(e.label)}${e.isDefault ? pc.green(' [默认]') : ''} — ${pc.dim(e.baseUrl || '未配 Base URL')}`,
        );
      }
    });
  });

envCmd
  .command('upsert <envKey>')
  .requiredOption('--label <label>', '展示名称')
  .option('--url <baseUrl>', '环境 Base URL', '')
  .option('--color <color>', 'emerald | sky | amber | rose | violet', 'sky')
  .option('--desc <description>', '环境说明', '')
  .option('--default', '设为默认环境', false)
  .option('--json', 'JSON 输出', false)
  .action(
    async (
      envKey: string,
      opts: { label: string; url: string; color: string; desc: string; default: boolean; json: boolean },
    ) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      const res = await ctx.client.post(`/api/v1/projects/${key}/environments`, {
        envKey,
        label: opts.label,
        baseUrl: opts.url,
        color: opts.color,
        description: opts.desc,
        isDefault: opts.default,
      });
      outputData(res, opts.json, () => {
        console.log(pc.green(`✓ 已保存环境 ${envKey} (${opts.label})`));
      });
    },
  );

const runnerCmd = program
  .command('runner')
  .description('本地测试执行器与定时回归管理');

runnerCmd
  .command('list')
  .option('--json', 'JSON 输出', false)
  .action(async (opts: { json: boolean }) => {
    const ctx = getCtx();
    const key = requireProjectKey(ctx.projectKey);
    const data = await ctx.client.get<{
      items: Array<{
        runnerKey: string;
        name: string;
        command: string;
        defaultEnv: string;
        scheduleEnabled: boolean;
        scheduleSpec: string;
      }>;
    }>(`/api/v1/projects/${key}/runners`);
    outputData(data, opts.json, () => {
      if (data.items.length === 0) {
        console.log(pc.dim('当前项目尚未配置本地执行器。'));
        return;
      }
      for (const r of data.items) {
        const sched = r.scheduleEnabled ? pc.green(`[定时 ${r.scheduleSpec}]`) : pc.dim('[手动]');
        console.log(
          `${pc.cyan(r.runnerKey.padEnd(16))} ${pc.bold(r.name)} (${r.defaultEnv}) ${sched}\n  $ ${r.command}`,
        );
      }
    });
  });

runnerCmd
  .command('run <runnerKey>')
  .description('立即在本地服务端触发指定执行器并自动采集报告入库')
  .option('--version <versionName>', '目标版本号')
  .option('--env <envKey>', '目标执行环境（默认使用执行器默认环境）')
  .option('--partial', '以 Partial Run 局部增量模式上报', false)
  .option('--json', 'JSON 输出', false)
  .action(
    async (
      runnerKey: string,
      opts: { version?: string; env?: string; partial: boolean; json: boolean },
    ) => {
      const ctx = getCtx();
      const key = requireProjectKey(ctx.projectKey);
      const res = await ctx.client.post<{
        id: number;
        runnerName: string;
        environment: string;
        versionName: string;
        status: string;
      }>(`/api/v1/projects/${key}/runners/trigger`, {
        runnerKey,
        versionName: opts.version || ctx.defaultVersion,
        environment: opts.env,
        runType: opts.partial ? 'partial' : undefined,
        triggerSource: 'cli',
      });
      outputData(res, opts.json, () => {
        console.log(
          pc.green(
            `✓ 已触发本地执行器 ${res.runnerName} [${res.environment}] -> Execution #${res.id}`,
          ),
        );
        console.log(`  实时日志终端: ${ctx.serverUrl}/runs?execId=${res.id}`);
      });
    },
  );

// ==================== skill & prompt ====================
const skillCmd = program.command('skill').description('安装面向本地 AI 编程工具的 VibeLens Skill');
skillCmd
  .command('install')
  .option('--target <target>', '目标工具: agents | claude | codex | cursor | all', 'agents')
  .option('--dir <directory>', '目标项目目录', process.cwd())
  .option('--json', 'JSON 输出', false)
  .action((opts: { target: string; dir: string; json: boolean }) => {
    const targets =
      opts.target === 'all'
        ? SKILL_TARGETS
        : SKILL_TARGETS.filter((t) => t.id === opts.target);

    if (targets.length === 0) {
      throw new Error(`不支持的 target: ${opts.target}，可选: agents, claude, codex, cursor, all`);
    }

    const removedLegacy = cleanupLegacySkillArtifacts(
      path.resolve(opts.dir),
      targets.map((t) => t.id),
    );
    const installed: Array<{ target: string; path: string }> = [];
    for (const t of targets) {
      const dest = path.resolve(opts.dir, t.relativePath);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const content = t.id === 'cursor' ? renderCursorRuleMdc() : VIBELENS_SKILL_MD;
      fs.writeFileSync(dest, content, 'utf-8');
      installed.push({ target: t.id, path: dest });
    }

    outputData({ ok: true, installed, removedLegacy }, opts.json, () => {
      for (const item of installed) {
        console.log(pc.green(`✓ 已安装 [${item.target}] Skill ->`), item.path);
      }
      if (removedLegacy.length > 0) {
        console.log(pc.dim(`  已自动清理 ${removedLegacy.length} 处旧版 testlens Skill 文件`));
      }
    });
  });

const promptCmd = program.command('prompt').description('输出面向本地 AI 编程工具的对接提示词');
promptCmd
  .command('show <scenario>')
  .description('场景: stage-ideation | stage-design | stage-plan | stage-build | gen-cases | iterate | report | fix-loop | ai-review | stage-release')
  .option('--version <ver>', '目标版本号')
  .option('--base <baseVer>', '基线版本号', 'v1.0.0')
  .action(async (scenario: PromptTemplateItem['id'], opts: { version?: string; base: string }) => {
    const ctx = getCtx();
    let methodologySection: string | undefined;
    if (ctx.projectKey) {
      try {
        const res = await ctx.client.get<{ policy: MethodologyPolicy }>(
          `/api/v1/projects/${ctx.projectKey}/methodology-policy`,
        );
        methodologySection = formatMethodologyPromptSection(res.policy);
      } catch {
        // Offline or unregistered project; use built-in default methodology section
      }
    }
    const rendered = renderPromptTemplate(scenario, {
      projectKey: ctx.projectKey || 'my-app',
      versionName: opts.version || ctx.defaultVersion || 'v1.1.0',
      baseVersion: opts.base,
      serverUrl: ctx.serverUrl,
      methodologySection,
    });
    process.stdout.write(`${rendered}\n`);
  });

program.parseAsync(process.argv).catch((err: Error) => {
  console.error(pc.red(`Error: ${err.message}`));
  process.exit(1);
});
