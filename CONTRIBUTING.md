# Contributing to VibeLens

Thank you for your interest in contributing to **VibeLens**! Whether you are fixing a bug, adding a new test framework adapter, improving visualizations, or refining Agent Skills, your contributions are warmly welcome.

## Prerequisites

- **Node.js** `>= 22.5` (Node 24+ recommended for built-in `node:sqlite`)
- **pnpm** `>= 10`

## Local Development Setup

```bash
git clone https://github.com/HesionBlack/vibelens.git
cd vibelens
pnpm install
pnpm dev
```

- Local Backend (Fastify + SQLite + SSE): `http://127.0.0.1:4310`
- Local Frontend (Vite + React 19 + shadcn/ui): `http://127.0.0.1:5175`

To load the sample multi-version demo project (`aurora-commerce`):

```bash
pnpm seed
```

## Monorepo Structure

| Package | Description |
| :--- | :--- |
| `packages/shared` | Shared Zod schemas, SemVer engine, error fingerprinting, static quality auditor, and Fix Packet renderer |
| `packages/server` | Local-first Fastify 5 server, SQLite (`node:sqlite`) storage, runner & scheduler engine, SSE event bus |
| `packages/web` | React 19 + TypeScript + Tailwind CSS v4 + shadcn/ui + Radix UI + ECharts + TanStack Table UI |
| `packages/cli` | `vibelens` CLI, multi-framework adapters (Playwright / Vitest / JUnit / Generic), GIF synthesizer, zero-prompt auto-sync |
| `packages/agent-skill` | Built-in `SKILL.md`, Always-On rules, and scenario prompts for Claude Code, Cursor, Codex, and Antigravity |

## Verification Before Opening a PR

Please make sure all builds, typechecks, and tests pass cleanly:

```bash
pnpm build
pnpm test
pnpm typecheck
```

## Commit Message Convention

We follow [Conventional Commits](https://www.conventionalcommits.org/):

- `feat: ...` — new feature
- `fix: ...` — bug fix
- `docs: ...` — documentation updates
- `refactor: ...` — code restructuring without behavior change
- `test: ...` — adding or updating tests
- `chore: ...` — build, CI, or tooling maintenance

## Reporting Bugs & Requesting Features

Please use the GitHub Issue templates so we can reproduce issues quickly or discuss architecture before implementation.
