#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const cliEntry = path.join(repoRoot, 'packages', 'cli', 'dist', 'bin.js');

if (!fs.existsSync(cliEntry)) {
  console.error(`Error: 未找到已构建的 CLI 入口 ${cliEntry}，请先运行 pnpm build`);
  process.exit(1);
}

function resolveGlobalBinDir() {
  const candidates = [];
  if (process.env.VIBELENS_BIN_DIR) {
    candidates.push(process.env.VIBELENS_BIN_DIR);
  }
  try {
    const pnpmBin = execSync('pnpm bin -g', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString('utf-8')
      .trim();
    if (pnpmBin) candidates.push(pnpmBin);
  } catch {
    // ignore
  }
  try {
    const npmPrefix = execSync('npm prefix -g', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString('utf-8')
      .trim();
    if (npmPrefix) {
      candidates.push(process.platform === 'win32' ? npmPrefix : path.join(npmPrefix, 'bin'));
    }
  } catch {
    // ignore
  }
  if (process.platform !== 'win32') {
    candidates.push(path.join(os.homedir(), '.local', 'bin'));
  }

  for (const dir of candidates) {
    if (dir && fs.existsSync(dir)) return dir;
  }
  const fallback = candidates[0];
  if (!fallback) {
    throw new Error('无法自动定位全局 bin 目录，请通过环境变量 VIBELENS_BIN_DIR 指定。');
  }
  fs.mkdirSync(fallback, { recursive: true });
  return fallback;
}

const binDir = resolveGlobalBinDir();
const posixEntry = cliEntry.replace(/\\/g, '/');

// Clean up any legacy testlens shims in the same global bin dir
for (const legacy of ['testlens', 'testlens.cmd', 'testlens.ps1']) {
  const legacyPath = path.join(binDir, legacy);
  if (fs.existsSync(legacyPath)) {
    fs.rmSync(legacyPath, { force: true });
    console.log(`Removed legacy shim: ${legacyPath}`);
  }
}

if (process.platform === 'win32') {
  const cmdShim = `@ECHO off\r\nSETLOCAL\r\nnode "${cliEntry}" %*\r\n`;
  const ps1Shim = [
    '#!/usr/bin/env pwsh',
    '$ret = 0',
    'if ($MyInvocation.ExpectingInput) {',
    `  $input | & node "${cliEntry}" @args`,
    '} else {',
    `  & node "${cliEntry}" @args`,
    '}',
    '$ret = $LASTEXITCODE',
    'exit $ret',
    '',
  ].join('\n');
  const driveMatch = posixEntry.match(/^([A-Za-z]):\/(.*)$/);
  const wslEntry = driveMatch
    ? `/mnt/${driveMatch[1].toLowerCase()}/${driveMatch[2]}`
    : posixEntry;
  const shShim = [
    '#!/bin/sh',
    `ENTRY="${posixEntry}"`,
    'case "$(uname -s 2>/dev/null)" in',
    '  Linux*)',
    '    if grep -qi microsoft /proc/version 2>/dev/null; then',
    `      ENTRY="${wslEntry}"`,
    '    fi',
    '    ;;',
    'esac',
    'exec node "$ENTRY" "$@"',
    '',
  ].join('\n');

  const cmdPath = path.join(binDir, 'vibelens.cmd');
  const ps1Path = path.join(binDir, 'vibelens.ps1');
  const shPath = path.join(binDir, 'vibelens');

  fs.writeFileSync(cmdPath, cmdShim, 'utf-8');
  fs.writeFileSync(ps1Path, ps1Shim, 'utf-8');
  fs.writeFileSync(shPath, shShim, 'utf-8');

  console.log(`✓ 已全局注册 vibelens 命令 -> ${binDir}`);
  console.log(`  - ${cmdPath}`);
  console.log(`  - ${ps1Path}`);
  console.log(`  - ${shPath}`);
} else {
  fs.chmodSync(cliEntry, 0o755);
  const linkPath = path.join(binDir, 'vibelens');
  if (fs.existsSync(linkPath) || fs.lstatSync(linkPath, { throwIfNoEntry: false })) {
    fs.rmSync(linkPath, { force: true });
  }
  fs.symlinkSync(cliEntry, linkPath);
  console.log(`✓ 已全局注册 vibelens 命令 -> ${linkPath}`);
}
