# Changelog

All notable changes to **VibeLens** are documented in this file.

## [v1.0.0] - 2026-12-11

First public open-source release of **VibeLens** — the local-first VibeCoding full-lifecycle tracking & AI testing visualization platform.

### Highlights

- **6-Stage VibeCoding Lifecycle Command Center**: Visual pipeline (`01 Spec → 02 Design → 03 Plan → 04 Vibe Coding → 05 Verify → 06 Release`), Human Action Center for pending decisions & blockers, 5-lane Task Kanban, Project Storyline, and one-click Release Acceptance Markdown export.
- **Interactive 4-Level Project Status Mind Map**: Switch seamlessly between Panorama, Modules, Versions, and 4-level `Domain → Feature → Case` hierarchy with live execution status and inline step/GIF action replay.
- **Multi-Version SemVer 2.0.0 Engine**: Three-layer decoupled model (stable `Feature/Case Key`, immutable `@v1 → @v2` snapshots with Diff, version scope roles `Added / Modified / Regression / Deprecated`), SemVer bump wizard, Feature × Version Evolution Matrix, Version/Run Diff, and SQL window-function Latest Effective Result aggregation for Partial Runs.
- **ISTQB Methodology Coverage & Risk-Tiered AI Auto-Review**: 9 built-in test design methodologies, requirement anchor enforcement (`requirementRef`), configurable Auto-Review Policy (`Balanced / Turbo / Strict`), and deterministic static "Test Theater" detection.
- **Rich Visual Evidence & Pure-JS GIF Replay**: Native support for Playwright JSON (auto-uploading screenshots/videos), Vitest/Jest JSON, Pytest JUnit XML, and Generic JSON; includes pure-JS multi-frame GIF synthesis (CLI + browser), Assertion Diff, and Console/Network error capture.
- **AI Failure Triage & Fix Packet Closed Loop**: Deterministic error-signature clustering, Human Triage guardrails (preventing coding agents from weakening assertions on confirmed bugs), token-efficient JSON/Markdown Fix Packets, and Fix Loop Timeline tracking.
- **Multi-Environment Management, Built-in Test Runners & Scheduled Regressions**: Configure `local / dev / staging / prod` environments, auto-detect project test runners, trigger live runs or failed-only reruns directly from the UI, and schedule recurring regression checks.
- **Zero-Prompt Auto-Sync & Global CLI (`vibelens`)**: One-command `pnpm cli:install` and `vibelens auto enable` installs Always-On rules, Cursor `.mdc`, Git hooks, Claude Code hooks, and `SKILL.md` for Claude Code, Cursor, Codex CLI, and Antigravity.
- **100% Local-First, Zero External Dependencies**: Powered by Node.js 24 built-in `node:sqlite` (WAL mode), single-port Fastify hosting (`http://127.0.0.1:4310`), and real-time SSE updates — zero Docker, zero external DB, zero mandatory LLM API keys.
