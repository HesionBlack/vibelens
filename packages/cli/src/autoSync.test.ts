import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  disableAutoSync,
  enableAutoSync,
  extractTaskKeysFromMessage,
  getAutoSyncStatus,
  inferStageFromCommitMessage,
  inferTaskStatusFromCommit,
  removeManagedBlock,
  upsertManagedBlock,
} from './autoSync.js';

describe('@vibelens/cli autoSync', () => {
  it('upserts and removes managed blocks while preserving existing user content', () => {
    const original = '# My Project Rules\n\nKeep code clean.\n';
    const block = '<!-- S -->\nManaged line\n<!-- E -->';

    const injected = upsertManagedBlock(original, '<!-- S -->', '<!-- E -->', block);
    expect(injected).toContain('# My Project Rules');
    expect(injected).toContain('Managed line');

    // Idempotent update
    const updated = upsertManagedBlock(
      injected,
      '<!-- S -->',
      '<!-- E -->',
      '<!-- S -->\nManaged line v2\n<!-- E -->',
    );
    expect(updated).toContain('Managed line v2');
    expect(updated).not.toContain('Managed line\n');
    expect(updated).toContain('Keep code clean.');

    // Clean removal
    const { content, removed } = removeManagedBlock(updated, '<!-- S -->', '<!-- E -->');
    expect(removed).toBe(true);
    expect(content.trim()).toBe('# My Project Rules\n\nKeep code clean.');
  });

  it('enables, inspects, and cleanly disables auto-sync across rules, Git hooks, and Claude hooks', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibelens-auto-'));
    try {
      // Simulate existing repo with .git, custom AGENTS.md, custom .claude/settings.json
      fs.mkdirSync(path.join(tmpDir, '.git', 'hooks'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, 'AGENTS.md'), '# Existing User Agents Rule\n', 'utf-8');
      fs.mkdirSync(path.join(tmpDir, '.claude'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, '.claude', 'settings.json'),
        JSON.stringify({ permissions: { allow: ['Bash(pnpm test)'] } }, null, 2),
        'utf-8',
      );

      const enabled = enableAutoSync({
        targetDir: tmpDir,
        cliBinPath: 'E:\\AiPrj\\aiworkspace\\vibelens\\packages\\cli\\dist\\bin.js',
      });
      expect(enabled.installedSkills).toHaveLength(4);
      expect(enabled.gitHookPath).toBeTruthy();
      expect(enabled.claudeHookPath).toBeTruthy();

      const status = getAutoSyncStatus(tmpDir);
      expect(status.agentsMd).toBe(true);
      expect(status.claudeMd).toBe(true);
      expect(status.cursorAlwaysApply).toBe(true);
      expect(status.gitPostCommitHook).toBe(true);
      expect(status.claudeSettingsHook).toBe(true);

      // Existing user settings & markdown preserved
      expect(fs.readFileSync(path.join(tmpDir, 'AGENTS.md'), 'utf-8')).toContain(
        '# Existing User Agents Rule',
      );
      const claudeCfg = JSON.parse(
        fs.readFileSync(path.join(tmpDir, '.claude', 'settings.json'), 'utf-8'),
      ) as { permissions?: { allow?: string[] } };
      expect(claudeCfg.permissions?.allow).toEqual(['Bash(pnpm test)']);

      // Disable cleanly
      const disabled = disableAutoSync(tmpDir);
      expect(disabled.removedGitHook).toBe(true);
      expect(disabled.removedClaudeHook).toBe(true);
      expect(disabled.removedFromAlwaysOn).toHaveLength(2);

      const after = getAutoSyncStatus(tmpDir);
      expect(after.agentsMd).toBe(false);
      expect(after.claudeMd).toBe(false);
      expect(after.gitPostCommitHook).toBe(false);
      expect(after.claudeSettingsHook).toBe(false);
      expect(fs.readFileSync(path.join(tmpDir, 'AGENTS.md'), 'utf-8').trim()).toBe(
        '# Existing User Agents Rule',
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('migrates legacy testlens rules, hooks, and skill artifacts cleanly to vibelens', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibelens-migrate-'));
    try {
      fs.mkdirSync(path.join(tmpDir, '.git', 'hooks'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, '.agents', 'skills', 'testlens'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, '.cursor', 'rules'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, '.claude'), { recursive: true });

      fs.writeFileSync(
        path.join(tmpDir, 'AGENTS.md'),
        '<!-- TESTLENS:AUTO-SYNC:START -->\nold testlens rule\n<!-- TESTLENS:AUTO-SYNC:END -->\n',
        'utf-8',
      );
      fs.writeFileSync(
        path.join(tmpDir, '.git', 'hooks', 'post-commit'),
        '#!/bin/sh\n# >>> TESTLENS AUTO-SYNC START >>>\ntestlens sync --commit\n# <<< TESTLENS AUTO-SYNC END <<<\n',
        'utf-8',
      );
      fs.writeFileSync(
        path.join(tmpDir, '.claude', 'settings.json'),
        JSON.stringify({
          hooks: {
            Stop: [{ hooks: [{ type: 'command', command: 'node "E:/testlens/bin.js" sync --quiet' }] }],
          },
        }),
        'utf-8',
      );
      fs.writeFileSync(path.join(tmpDir, '.agents', 'skills', 'testlens', 'SKILL.md'), 'old', 'utf-8');
      fs.writeFileSync(path.join(tmpDir, '.cursor', 'rules', 'testlens.mdc'), 'old', 'utf-8');

      enableAutoSync({
        targetDir: tmpDir,
        cliBinPath: 'E:\\AiPrj\\aiworkspace\\vibelens\\packages\\cli\\dist\\bin.js',
      });

      const agentsMd = fs.readFileSync(path.join(tmpDir, 'AGENTS.md'), 'utf-8');
      expect(agentsMd).not.toContain('TESTLENS:AUTO-SYNC');
      expect(agentsMd).toContain('VIBELENS:AUTO-SYNC:START');

      const hook = fs.readFileSync(path.join(tmpDir, '.git', 'hooks', 'post-commit'), 'utf-8');
      expect(hook).not.toContain('TESTLENS AUTO-SYNC');
      expect(hook).toContain('vibelens sync --commit --quiet');

      const claudeCfg = JSON.parse(
        fs.readFileSync(path.join(tmpDir, '.claude', 'settings.json'), 'utf-8'),
      ) as { hooks?: { Stop?: unknown[] } };
      expect(claudeCfg.hooks?.Stop).toHaveLength(1);

      expect(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'testlens'))).toBe(false);
      expect(fs.existsSync(path.join(tmpDir, '.cursor', 'rules', 'testlens.mdc'))).toBe(false);
      expect(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'vibelens', 'SKILL.md'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, '.cursor', 'rules', 'vibelens.mdc'))).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('extracts task keys and infers stage and status from commit messages', () => {
    expect(extractTaskKeysFromMessage('feat(TASK-03): 完成合规检测，closes task-04')).toEqual([
      'TASK-03',
      'TASK-04',
    ]);
    expect(inferStageFromCommitMessage('docs: 更新架构方案')).toBe('design');
    expect(inferStageFromCommitMessage('test: 补充 playwright 用例')).toBe('verification');
    expect(inferStageFromCommitMessage('feat(TASK-01): 登录接口')).toBe('coding');
    expect(inferTaskStatusFromCommit('feat(TASK-03): 完成合规接口')).toBe('done');
    expect(inferTaskStatusFromCommit('feat(TASK-03): 初步实现草稿')).toBe('in_review');
  });
});
