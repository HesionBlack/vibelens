import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import {
  ALWAYS_ON_BLOCK_END,
  ALWAYS_ON_BLOCK_START,
  SKILL_TARGETS,
  VIBELENS_SKILL_MD,
  renderAlwaysOnAgentRules,
  renderCursorRuleMdc,
} from '@vibelens/agent-skill';
import type { LifecycleStageId } from '@vibelens/shared';
import type { LocalReportPathConfig } from './config.js';
import type { VibelensClient } from './client.js';
import { parseReportFile, type SupportedFramework } from './adapters/index.js';

const GIT_HOOK_START = '# >>> VIBELENS AUTO-SYNC START >>>';
const GIT_HOOK_END = '# <<< VIBELENS AUTO-SYNC END <<<';
const LEGACY_GIT_HOOK_START = '# >>> TESTLENS AUTO-SYNC START >>>';
const LEGACY_GIT_HOOK_END = '# <<< TESTLENS AUTO-SYNC END <<<';
const LEGACY_ALWAYS_ON_START = '<!-- TESTLENS:AUTO-SYNC:START -->';
const LEGACY_ALWAYS_ON_END = '<!-- TESTLENS:AUTO-SYNC:END -->';

const LEGACY_SKILL_PATHS: Record<string, string> = {
  agents: '.agents/skills/testlens',
  claude: '.claude/skills/testlens',
  codex: '.codex/skills/testlens',
  cursor: '.cursor/rules/testlens.mdc',
};

export function cleanupLegacySkillArtifacts(targetDir: string, targetIds?: string[]): string[] {
  const dir = path.resolve(targetDir);
  const ids = targetIds ?? Object.keys(LEGACY_SKILL_PATHS);
  const removed: string[] = [];
  for (const id of ids) {
    const rel = LEGACY_SKILL_PATHS[id];
    if (!rel) continue;
    const fullPath = path.join(dir, rel);
    if (fs.existsSync(fullPath)) {
      fs.rmSync(fullPath, { recursive: true, force: true });
      removed.push(fullPath);
    }
  }
  return removed;
}

const DEFAULT_REPORT_CANDIDATES: Array<{ framework: SupportedFramework; relativePath: string }> = [
  { framework: 'playwright', relativePath: 'playwright-report.json' },
  { framework: 'playwright', relativePath: 'playwright-report/results.json' },
  { framework: 'playwright', relativePath: 'test-results/playwright-report.json' },
  { framework: 'playwright', relativePath: 'test-results/results.json' },
  { framework: 'vitest', relativePath: 'vitest-report.json' },
  { framework: 'vitest', relativePath: 'test-results/vitest-report.json' },
  { framework: 'vitest', relativePath: 'coverage/vitest-report.json' },
  { framework: 'junit', relativePath: 'junit.xml' },
  { framework: 'junit', relativePath: 'test-results/junit.xml' },
  { framework: 'junit', relativePath: 'pytest-junit.xml' },
  { framework: 'junit', relativePath: 'reports/junit.xml' },
  { framework: 'generic', relativePath: 'vibelens-results.json' },
  { framework: 'generic', relativePath: '.vibelens-results.json' },
  { framework: 'generic', relativePath: 'test-results/vibelens-results.json' },
];

export interface SyncState {
  lastSyncedCommitSha?: string;
  lastSyncedReports: Record<string, number>;
}

function getSyncStatePath(projectKey: string): string {
  const dir = path.join(os.homedir(), '.vibelens');
  fs.mkdirSync(dir, { recursive: true });
  const safeKey = projectKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(dir, `sync-state-${safeKey}.json`);
}

export function loadSyncState(projectKey: string): SyncState {
  const filePath = getSyncStatePath(projectKey);
  if (!fs.existsSync(filePath)) {
    return { lastSyncedReports: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Partial<SyncState>;
    return {
      lastSyncedCommitSha: parsed.lastSyncedCommitSha,
      lastSyncedReports: parsed.lastSyncedReports ?? {},
    };
  } catch {
    return { lastSyncedReports: {} };
  }
}

export function saveSyncState(projectKey: string, state: SyncState): void {
  const filePath = getSyncStatePath(projectKey);
  fs.writeFileSync(filePath, `${JSON.stringify(state, null, 2)}\n`, 'utf-8');
}

/**
 * Safely insert or update a delimited managed block inside a text/markdown file,
 * preserving all surrounding user content.
 */
export function upsertManagedBlock(
  existingContent: string,
  startMarker: string,
  endMarker: string,
  blockWithMarkers: string,
): string {
  const startIdx = existingContent.indexOf(startMarker);
  const endIdx = existingContent.indexOf(endMarker);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = existingContent.slice(0, startIdx).trimEnd();
    const after = existingContent.slice(endIdx + endMarker.length).trimStart();
    const parts = [before, blockWithMarkers.trim(), after].filter((p) => p.length > 0);
    return `${parts.join('\n\n')}\n`;
  }
  const trimmed = existingContent.trimEnd();
  if (!trimmed) {
    return `${blockWithMarkers.trim()}\n`;
  }
  return `${trimmed}\n\n${blockWithMarkers.trim()}\n`;
}

export function removeManagedBlock(
  existingContent: string,
  startMarker: string,
  endMarker: string,
): { content: string; removed: boolean } {
  const startIdx = existingContent.indexOf(startMarker);
  const endIdx = existingContent.indexOf(endMarker);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return { content: existingContent, removed: false };
  }
  const before = existingContent.slice(0, startIdx).trimEnd();
  const after = existingContent.slice(endIdx + endMarker.length).trimStart();
  const parts = [before, after].filter((p) => p.length > 0);
  return {
    content: parts.length > 0 ? `${parts.join('\n\n')}\n` : '',
    removed: true,
  };
}

function toPosixPath(p: string): string {
  return p.replace(/\\/g, '/');
}

function isManagedClaudeHookCommand(cmd: unknown): boolean {
  if (typeof cmd !== 'string') return false;
  return (
    /(vibelens|testlens)/i.test(cmd) &&
    (cmd.includes(' sync') || cmd.includes('bin.js" sync') || cmd.includes('bin.js sync'))
  );
}

function isGlobalVibelensOnPath(): boolean {
  try {
    const checker = process.platform === 'win32' ? 'where vibelens' : 'command -v vibelens';
    execSync(checker, { stdio: ['ignore', 'ignore', 'ignore'] });
    return true;
  } catch {
    return false;
  }
}

interface ClaudeHookEntry {
  matcher?: string;
  hooks?: Array<{ type?: string; command?: string; timeout?: number }>;
}

interface ClaudeSettingsFile {
  hooks?: Record<string, ClaudeHookEntry[]>;
  [key: string]: unknown;
}

export function installClaudeHooks(targetDir: string, cliBinPath: string): string {
  const settingsPath = path.join(targetDir, '.claude', 'settings.json');
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  let settings: ClaudeSettingsFile = {};
  if (fs.existsSync(settingsPath)) {
    try {
      settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8')) as ClaudeSettingsFile;
    } catch {
      settings = {};
    }
  }
  const posixBin = toPosixPath(cliBinPath);
  const useGlobalBin = isGlobalVibelensOnPath();
  const stopCmd = useGlobalBin ? 'vibelens sync --quiet' : `node "${posixBin}" sync --quiet`;
  const bashCmd = useGlobalBin
    ? 'vibelens sync --reports --quiet'
    : `node "${posixBin}" sync --reports --quiet`;

  settings.hooks = settings.hooks ?? {};

  const stripManaged = (entries: ClaudeHookEntry[] = []) =>
    entries.filter(
      (entry) => !(entry.hooks ?? []).some((h) => isManagedClaudeHookCommand(h.command)),
    );

  settings.hooks.Stop = [
    ...stripManaged(settings.hooks.Stop),
    {
      hooks: [{ type: 'command', command: stopCmd, timeout: 15 }],
    },
  ];
  settings.hooks.PostToolUse = [
    ...stripManaged(settings.hooks.PostToolUse),
    {
      matcher: 'Bash',
      hooks: [{ type: 'command', command: bashCmd, timeout: 15 }],
    },
  ];

  fs.writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf-8');
  return settingsPath;
}

export function removeClaudeHooks(targetDir: string): boolean {
  const settingsPath = path.join(targetDir, '.claude', 'settings.json');
  if (!fs.existsSync(settingsPath)) return false;
  try {
    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8')) as ClaudeSettingsFile;
    if (!settings.hooks) return false;
    let changed = false;
    for (const eventName of ['Stop', 'PostToolUse']) {
      const list = settings.hooks[eventName];
      if (!Array.isArray(list)) continue;
      const filtered = list.filter(
        (entry) => !(entry.hooks ?? []).some((h) => isManagedClaudeHookCommand(h.command)),
      );
      if (filtered.length !== list.length) {
        changed = true;
        if (filtered.length === 0) {
          delete settings.hooks[eventName];
        } else {
          settings.hooks[eventName] = filtered;
        }
      }
    }
    if (changed) {
      if (Object.keys(settings.hooks).length === 0) {
        delete settings.hooks;
      }
      fs.writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf-8');
    }
    return changed;
  } catch {
    return false;
  }
}

export function installGitPostCommitHook(targetDir: string, cliBinPath: string): string | null {
  const gitDir = path.join(targetDir, '.git');
  if (!fs.existsSync(gitDir)) return null;

  // Handle git worktrees where .git is a file pointing to gitdir
  let hooksDir = path.join(gitDir, 'hooks');
  if (fs.statSync(gitDir).isFile()) {
    const content = fs.readFileSync(gitDir, 'utf-8');
    const match = content.match(/gitdir:\s*(.+)/i);
    if (match) {
      hooksDir = path.resolve(targetDir, match[1].trim(), 'hooks');
    }
  }
  fs.mkdirSync(hooksDir, { recursive: true });

  const hookPath = path.join(hooksDir, 'post-commit');
  const posixBin = toPosixPath(cliBinPath);
  const block = `${GIT_HOOK_START}
if command -v vibelens >/dev/null 2>&1; then
  vibelens sync --commit --quiet >/dev/null 2>&1 || true
elif [ -f "${posixBin}" ]; then
  node "${posixBin}" sync --commit --quiet >/dev/null 2>&1 || true
fi
${GIT_HOOK_END}`;

  const existingRaw = fs.existsSync(hookPath) ? fs.readFileSync(hookPath, 'utf-8') : '#!/bin/sh\n';
  const cleaned = removeManagedBlock(
    existingRaw,
    LEGACY_GIT_HOOK_START,
    LEGACY_GIT_HOOK_END,
  ).content;
  const baseContent = cleaned.trim() ? cleaned : '#!/bin/sh\n';
  const next = upsertManagedBlock(baseContent, GIT_HOOK_START, GIT_HOOK_END, block);
  fs.writeFileSync(hookPath, next, 'utf-8');
  try {
    fs.chmodSync(hookPath, 0o755);
  } catch {
    // chmod may be a no-op on Windows
  }
  return hookPath;
}

export function removeGitPostCommitHook(targetDir: string): boolean {
  const gitDir = path.join(targetDir, '.git');
  if (!fs.existsSync(gitDir)) return false;
  let hooksDir = path.join(gitDir, 'hooks');
  if (fs.statSync(gitDir).isFile()) {
    const content = fs.readFileSync(gitDir, 'utf-8');
    const match = content.match(/gitdir:\s*(.+)/i);
    if (match) hooksDir = path.resolve(targetDir, match[1].trim(), 'hooks');
  }
  const hookPath = path.join(hooksDir, 'post-commit');
  if (!fs.existsSync(hookPath)) return false;

  const existing = fs.readFileSync(hookPath, 'utf-8');
  const firstPass = removeManagedBlock(existing, GIT_HOOK_START, GIT_HOOK_END);
  const secondPass = removeManagedBlock(
    firstPass.content,
    LEGACY_GIT_HOOK_START,
    LEGACY_GIT_HOOK_END,
  );
  const content = secondPass.content;
  const removed = firstPass.removed || secondPass.removed;
  if (!removed) return false;
  if (!content.trim() || content.trim() === '#!/bin/sh') {
    fs.unlinkSync(hookPath);
  } else {
    fs.writeFileSync(hookPath, content, 'utf-8');
  }
  return true;
}

export interface AutoEnableResult {
  targetDir: string;
  installedSkills: Array<{ target: string; path: string }>;
  alwaysOnFiles: string[];
  gitHookPath: string | null;
  claudeHookPath: string | null;
}

export function enableAutoSync(opts: {
  targetDir: string;
  cliBinPath: string;
  skipGitHook?: boolean;
  skipClaudeHook?: boolean;
}): AutoEnableResult {
  const targetDir = path.resolve(opts.targetDir);

  // 1. Install all 4 Skill targets (including Cursor with alwaysApply: true) & remove legacy testlens skills
  cleanupLegacySkillArtifacts(targetDir);
  const installedSkills: Array<{ target: string; path: string }> = [];
  for (const t of SKILL_TARGETS) {
    const dest = path.join(targetDir, t.relativePath);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const content = t.id === 'cursor' ? renderCursorRuleMdc() : VIBELENS_SKILL_MD;
    fs.writeFileSync(dest, content, 'utf-8');
    installedSkills.push({ target: t.id, path: dest });
  }

  // 2. Inject Always-On rules into AGENTS.md and CLAUDE.md (replacing any legacy TESTLENS block)
  const rulesBlock = renderAlwaysOnAgentRules();
  const alwaysOnFiles: string[] = [];
  for (const filename of ['AGENTS.md', 'CLAUDE.md']) {
    const filePath = path.join(targetDir, filename);
    const existingRaw = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : '';
    const existing = removeManagedBlock(
      existingRaw,
      LEGACY_ALWAYS_ON_START,
      LEGACY_ALWAYS_ON_END,
    ).content;
    const updated = upsertManagedBlock(
      existing,
      ALWAYS_ON_BLOCK_START,
      ALWAYS_ON_BLOCK_END,
      rulesBlock,
    );
    fs.writeFileSync(filePath, updated, 'utf-8');
    alwaysOnFiles.push(filePath);
  }

  // 3. Git post-commit hook
  const gitHookPath = opts.skipGitHook
    ? null
    : installGitPostCommitHook(targetDir, opts.cliBinPath);

  // 4. Claude Code native Hooks
  const claudeHookPath = opts.skipClaudeHook
    ? null
    : installClaudeHooks(targetDir, opts.cliBinPath);

  return {
    targetDir,
    installedSkills,
    alwaysOnFiles,
    gitHookPath,
    claudeHookPath,
  };
}

export function disableAutoSync(targetDir: string): {
  targetDir: string;
  removedFromAlwaysOn: string[];
  removedGitHook: boolean;
  removedClaudeHook: boolean;
} {
  const dir = path.resolve(targetDir);
  const removedFromAlwaysOn: string[] = [];
  for (const filename of ['AGENTS.md', 'CLAUDE.md']) {
    const filePath = path.join(dir, filename);
    if (!fs.existsSync(filePath)) continue;
    const existing = fs.readFileSync(filePath, 'utf-8');
    const first = removeManagedBlock(existing, ALWAYS_ON_BLOCK_START, ALWAYS_ON_BLOCK_END);
    const second = removeManagedBlock(first.content, LEGACY_ALWAYS_ON_START, LEGACY_ALWAYS_ON_END);
    const content = second.content;
    const removed = first.removed || second.removed;
    if (removed) {
      removedFromAlwaysOn.push(filePath);
      if (!content.trim()) {
        fs.unlinkSync(filePath);
      } else {
        fs.writeFileSync(filePath, content, 'utf-8');
      }
    }
  }
  const removedGitHook = removeGitPostCommitHook(dir);
  const removedClaudeHook = removeClaudeHooks(dir);
  return {
    targetDir: dir,
    removedFromAlwaysOn,
    removedGitHook,
    removedClaudeHook,
  };
}

export interface DiscoveredReport {
  framework: SupportedFramework;
  filePath: string;
  relativePath: string;
  mtimeMs: number;
}

export function discoverTestReports(
  targetDir: string,
  customReportPaths: LocalReportPathConfig[] = [],
): DiscoveredReport[] {
  const dir = path.resolve(targetDir);
  const seen = new Set<string>();
  const found: DiscoveredReport[] = [];

  const candidates: Array<{ framework: SupportedFramework; relativePath: string }> = [
    ...customReportPaths.map((c) => ({ framework: c.framework, relativePath: c.path })),
    ...DEFAULT_REPORT_CANDIDATES,
  ];

  for (const c of candidates) {
    const abs = path.resolve(dir, c.relativePath);
    if (seen.has(abs)) continue;
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      seen.add(abs);
      const stat = fs.statSync(abs);
      if (stat.size > 0) {
        found.push({
          framework: c.framework,
          filePath: abs,
          relativePath: path.relative(dir, abs),
          mtimeMs: stat.mtimeMs,
        });
      }
    }
  }
  return found;
}

export function getAutoSyncStatus(
  targetDir: string,
  customReportPaths: LocalReportPathConfig[] = [],
) {
  const dir = path.resolve(targetDir);
  const hasBlock = (filename: string) => {
    const p = path.join(dir, filename);
    if (!fs.existsSync(p)) return false;
    return fs.readFileSync(p, 'utf-8').includes(ALWAYS_ON_BLOCK_START);
  };

  const cursorPath = path.join(dir, '.cursor/rules/vibelens.mdc');
  const cursorAlwaysApply =
    fs.existsSync(cursorPath) && fs.readFileSync(cursorPath, 'utf-8').includes('alwaysApply: true');

  const gitHookPath = path.join(dir, '.git/hooks/post-commit');
  const gitPostCommitHook =
    fs.existsSync(gitHookPath) && fs.readFileSync(gitHookPath, 'utf-8').includes(GIT_HOOK_START);

  const claudeSettingsPath = path.join(dir, '.claude/settings.json');
  let claudeSettingsHook = false;
  if (fs.existsSync(claudeSettingsPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(claudeSettingsPath, 'utf-8')) as ClaudeSettingsFile;
      claudeSettingsHook = Object.values(parsed.hooks ?? {}).some((entries) =>
        entries.some((e) => (e.hooks ?? []).some((h) => isManagedClaudeHookCommand(h.command))),
      );
    } catch {
      claudeSettingsHook = false;
    }
  }

  return {
    targetDir: dir,
    agentsMd: hasBlock('AGENTS.md'),
    claudeMd: hasBlock('CLAUDE.md'),
    cursorAlwaysApply,
    gitPostCommitHook,
    claudeSettingsHook,
    discoveredReports: discoverTestReports(dir, customReportPaths),
  };
}

export function extractTaskKeysFromMessage(message: string): string[] {
  const matches = message.match(/\bTASK-\d+\b/gi) ?? [];
  return Array.from(new Set(matches.map((m) => m.toUpperCase())));
}

export function inferStageFromCommitMessage(subject: string): LifecycleStageId {
  const lower = subject.toLowerCase();
  if (/^docs(\(|:)/.test(lower) || /prd|spec|架构|设计/.test(lower)) return 'design';
  if (/^test(\(|:)/.test(lower) || /测试|playwright|vitest|e2e/.test(lower)) return 'verification';
  if (/release|发布|changelog/.test(lower)) return 'release';
  return 'coding';
}

export function inferTaskStatusFromCommit(message: string): 'done' | 'in_review' {
  const lower = message.toLowerCase();
  if (/\b(closes?|fixes?|resolves?|done|complete[ds]?)\b|完成|修复|验收通过/.test(lower)) {
    return 'done';
  }
  return 'in_review';
}

function readLatestGitCommit(cwd: string): {
  sha: string;
  shortSha: string;
  branch: string;
  subject: string;
  body: string;
  author: string;
  changedFiles: string[];
} | null {
  try {
    const raw = execSync('git log -1 --format=%H%x1f%h%x1f%an%x1f%s%x1f%b', {
      cwd,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString('utf-8')
      .trim();
    if (!raw) return null;
    const [sha, shortSha, author, subject, body = ''] = raw.split('\x1f');
    const branch = execSync('git rev-parse --abbrev-ref HEAD', {
      cwd,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString('utf-8')
      .trim();
    const filesRaw = execSync('git diff-tree --no-commit-id --name-only -r HEAD', {
      cwd,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString('utf-8')
      .trim();
    const changedFiles = filesRaw ? filesRaw.split(/\r?\n/).filter(Boolean).slice(0, 20) : [];
    return { sha, shortSha, branch, subject, body, author, changedFiles };
  } catch {
    return null;
  }
}

export interface SyncOnceResult {
  ok: boolean;
  offline?: boolean;
  projectKey: string;
  versionName: string;
  syncedCommit: {
    sha: string;
    subject: string;
    updatedTasks: string[];
  } | null;
  ingestedReports: Array<{
    framework: SupportedFramework;
    relativePath: string;
    runId: number;
    passRate: number;
    total: number;
  }>;
  skippedReason?: string;
}

export async function runAutoSyncOnce(opts: {
  client: VibelensClient;
  projectKey: string;
  versionName?: string;
  cwd: string;
  reportPaths?: LocalReportPathConfig[];
  syncCommit: boolean;
  syncReports: boolean;
  force?: boolean;
}): Promise<SyncOnceResult> {
  // 1. Check server health first (fail-soft if offline)
  try {
    await opts.client.get('/api/v1/health');
  } catch {
    return {
      ok: false,
      offline: true,
      projectKey: opts.projectKey,
      versionName: opts.versionName || '',
      syncedCommit: null,
      ingestedReports: [],
      skippedReason: 'Local VibeLens server offline',
    };
  }

  // Resolve target version (explicit -> config -> latest server version)
  let versionName = opts.versionName || '';
  if (!versionName) {
    try {
      const vers = await opts.client.get<{ items: Array<{ versionName: string; status: string }> }>(
        `/api/v1/projects/${opts.projectKey}/versions`,
      );
      const active =
        [...vers.items].reverse().find((v) => v.status === 'testing') ??
        vers.items[vers.items.length - 1];
      versionName = active?.versionName || 'v1.0.0';
    } catch {
      versionName = 'v1.0.0';
    }
  }

  const state = loadSyncState(opts.projectKey);
  let stateChanged = false;
  let syncedCommit: SyncOnceResult['syncedCommit'] = null;
  const ingestedReports: SyncOnceResult['ingestedReports'] = [];

  // 2. Sync latest Git Commit -> Storyline + auto-update mentioned TASK-XX cards
  if (opts.syncCommit) {
    const commit = readLatestGitCommit(opts.cwd);
    if (commit && (opts.force || commit.sha !== state.lastSyncedCommitSha)) {
      const fullMsg = `${commit.subject}\n${commit.body}`.trim();
      const stageId = inferStageFromCommitMessage(commit.subject);
      const taskKeys = extractTaskKeysFromMessage(fullMsg);
      const updatedTasks: string[] = [];

      const fileSummary =
        commit.changedFiles.length > 0
          ? `涉及 ${commit.changedFiles.length} 个文件：${commit.changedFiles.slice(0, 4).join(', ')}${commit.changedFiles.length > 4 ? ' ...' : ''}`
          : '';

      try {
        await opts.client.post(`/api/v1/projects/${opts.projectKey}/events`, {
          versionName,
          eventType: 'note',
          stageId,
          actor: commit.author || 'git-hook',
          title: `Git 提交 [${commit.shortSha}]：${commit.subject}`,
          detail: fileSummary,
          meta: { commitSha: commit.sha, branch: commit.branch, taskKeys },
        });
      } catch {
        // Non-blocking if project/version not initialized yet
      }

      if (taskKeys.length > 0) {
        const nextStatus = inferTaskStatusFromCommit(fullMsg);
        for (const taskKey of taskKeys) {
          try {
            await opts.client.patch(
              `/api/v1/projects/${opts.projectKey}/tasks/${encodeURIComponent(taskKey)}`,
              {
                versionName,
                status: nextStatus,
                commitSha: commit.shortSha,
                actor: 'git-hook',
              },
            );
            updatedTasks.push(taskKey);
          } catch {
            // Task key may not exist in current version; ignore silently
          }
        }
      }

      state.lastSyncedCommitSha = commit.sha;
      stateChanged = true;
      syncedCommit = {
        sha: commit.shortSha,
        subject: commit.subject,
        updatedTasks,
      };
    }
  }

  // 3. Discover and auto-ingest fresh test reports
  if (opts.syncReports) {
    const reports = discoverTestReports(opts.cwd, opts.reportPaths);
    const commit = readLatestGitCommit(opts.cwd);
    for (const r of reports) {
      const prevMtime = state.lastSyncedReports[r.filePath] ?? 0;
      if (!opts.force && r.mtimeMs <= prevMtime) continue;

      try {
        const results = parseReportFile(r.framework, r.filePath);
        if (results.length === 0) continue;
        const run = await opts.client.post<{
          id: number;
          summary: { passRate: number; total: number };
        }>('/api/v1/runs/ingest', {
          projectKey: opts.projectKey,
          versionName,
          runType: 'full',
          framework: r.framework,
          triggerSource: 'auto-sync',
          gitBranch: commit?.branch ?? '',
          gitCommit: commit?.shortSha ?? '',
          results,
        });
        state.lastSyncedReports[r.filePath] = r.mtimeMs;
        stateChanged = true;
        ingestedReports.push({
          framework: r.framework,
          relativePath: r.relativePath,
          runId: run.id,
          passRate: run.summary.passRate,
          total: run.summary.total,
        });
      } catch {
        // Skip malformed or partially-written report files until next sync
      }
    }
  }

  if (stateChanged) {
    saveSyncState(opts.projectKey, state);
  }

  return {
    ok: true,
    projectKey: opts.projectKey,
    versionName,
    syncedCommit,
    ingestedReports,
  };
}
