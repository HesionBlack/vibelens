<div align="center">

# 🔍 VibeLens

### Local-First VibeCoding Lifecycle & AI Testing Visualization Platform

**Stop blindly trusting "all tests pass" from AI coding agents.**  
Visualize your entire AI development lifecycle, interactive 4-level project mind map, multi-version SemVer test matrix, GIF execution replays, and closed-loop AI Fix Packets — **100% locally with zero external database or mandatory LLM API keys**.

<p>
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
</p>

<p>
  <a href="https://github.com/HesionBlack/vibelens/actions/workflows/ci.yml"><img src="https://github.com/HesionBlack/vibelens/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-emerald.svg" alt="MIT License" /></a>
  <a href="https://github.com/HesionBlack/vibelens/releases"><img src="https://img.shields.io/badge/Release-v1.0.0-blue.svg" alt="Release v1.0.0" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22.5%20(Node%2024%2B)-339933.svg" alt="Node.js 24+" />
  <img src="https://img.shields.io/badge/Local--First-SQLite%20%2B%20Zero%20Cloud-111827.svg" alt="Local-First" />
  <img src="https://img.shields.io/badge/Agents-Claude%20Code%20%7C%20Cursor%20%7C%20Codex%20%7C%20Antigravity-7c3aed.svg" alt="Supported AI Agents" />
</p>

</div>

---

## ✨ Screenshots

<table>
  <tr>
    <td width="50%">
      <strong>6-Stage VibeCoding Lifecycle & Human Action Center</strong><br/>
      <img src="./docs/assets/screenshots/01-lifecycle.png" alt="VibeLens Lifecycle Command Center" />
    </td>
    <td width="50%">
      <strong>Interactive 4-Level Project Status Mind Map</strong><br/>
      <img src="./docs/assets/screenshots/02-mindmap.png" alt="VibeLens Project Status Mind Map" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>Multi-Version SemVer Evolution Matrix (Feature × Version)</strong><br/>
      <img src="./docs/assets/screenshots/03-matrix.png" alt="VibeLens Multi-Version Matrix" />
    </td>
    <td width="50%">
      <strong>AI Failure Triage, Anti-Test-Theater Guardrails & Fix Packet</strong><br/>
      <img src="./docs/assets/screenshots/04-triage.png" alt="VibeLens AI Failure Triage and Fix Packet" />
    </td>
  </tr>
</table>

---

## 🤔 Why VibeLens?

When **Claude Code, Cursor, Codex, or Antigravity** rewrites dozens of files in minutes, traditional QA tools (TestRail, Jira Xray, static Allure HTML reports) break down:

| Pain Point in AI-Driven Development | Traditional QA Tools | **VibeLens** |
| :--- | :--- | :--- |
| **"Test Theater" & fake green runs** | Only shows pass/fail counts; hides weakened assertions or `.skip` | **Static quality auditor + Human Triage guardrails** inject hard rules into Fix Packets forbidding agents from weakening assertions on confirmed bugs |
| **Rapid multi-version feature drift** | Flat test case tables overwrite old expectations, breaking historical reports | **3-layer SemVer 2.0.0 model**: immutable case snapshots (`@v1 → @v2` Diff), version roles (`Added / Modified / Regression / Deprecated`), and `Feature × Version` heatmap |
| **Disconnected AI fix loops** | Humans manually copy stack traces, screenshots, and logs back into chat | **CLI-first `vibelens fix-packet --format json`** delivers condensed stacks, assertion diffs, local screenshot paths, and prior failed attempts directly to coding agents |
| **Manual status reporting overhead** | Requires humans to click buttons and update Jira/TestRail tickets | **Zero-Prompt Auto-Sync (`vibelens auto enable`)**: Always-On rules, Cursor `.mdc`, Git hooks, Claude Code hooks, and background `vibelens watch` |
| **Heavy SaaS / DB deployment** | Needs PostgreSQL, Redis, MinIO, Docker, and cloud accounts | **100% Local-First**: single-port Node.js server (`:4310`) + built-in `node:sqlite` (WAL mode) + local artifact folder (`~/.vibelens/`) |

---

## 🚀 Key Features

### 1. VibeCoding 6-Stage Full-Lifecycle Command Center
- **Visual 6-Stage Pipeline**: `01 Spec (PRD) → 02 Design (ADR) → 03 Plan (Tasks) → 04 Vibe Coding → 05 Verify (Test & Fix) → 06 Release (Acceptance)`.
- **Human Action Center**: Aggregates only what needs human judgment — pending architectural/PRD decisions, blocked tasks, high-risk test case reviews, and untriaged failure clusters.
- **Task Kanban & Project Storyline**: 5-lane Kanban board linking features, acceptance criteria, step-by-step test logs, screenshots, and Git commits.
- **Release Acceptance Center**: One-page release readiness checklist, module delivery matrix, release notes, and one-click Markdown acceptance report export.

### 2. Interactive 4-Level Project Status Mind Map & GIF Action Replay
- Switch between **Panorama**, **Modules**, **Versions**, and **4-Level `Domain → Feature → Case`** mind map hierarchy.
- Click any test case node to inspect live execution status, step-by-step screenshots, or **animated GIF execution replays** (powered by VibeLens's pure-JS multi-frame GIF synthesizer in both CLI and browser).

### 3. Multi-Version SemVer 2.0.0 Tracking & Evolution Matrix
- **Three-Layer Decoupled Model**: Stable `Feature / Case Key` + immutable case version snapshots (`@v1 → @v2` field-level Diff) + per-version scope plans (`Added / Modified / Regression / Deprecated`).
- **Partial Run Latest-Effective Aggregation**: Re-run only failed tests (`--partial`) without losing overall version pass-rate accuracy (computed via SQLite window functions).
- **Version & Run Diff**: Instantly spot new regressions, newly fixed cases, and stale cases affected by code changes.

### 4. ISTQB Methodology Coverage & Configurable AI Auto-Review
- Built-in **9 ISTQB test design methodologies** (Scenario, Equivalence Partitioning, Boundary Value, Decision Table, State Transition, Pairwise, Error Guessing, Security/Auth, Regression) with mandatory `requirementRef` anchors to stop AI from hallucinating orphan tests.
- **Risk-Tiered AI Auto-Review Policy** (configurable in Settings: *Balanced / Turbo / Strict*): Auto-approve well-structured `P1–P3` or unchanged regression cases while routing `P0` or "Test Theater" warnings to human review.

### 5. Multi-Environment Runner, Live Rerun & Scheduled Regressions
- Configure `local / dev / staging / prod` environments with base URLs and env vars.
- Auto-detect project test runners (`Playwright / Vitest / Pytest`), trigger full runs or **failed-only reruns** directly from the UI with live streaming logs, and configure recurring regression schedules (`every:1h`, `daily:02:00`, etc.).

### 6. Native CLI & Zero-Prompt Integration for Local AI Coding Tools
- Works out of the box with **Claude Code**, **Cursor**, **OpenAI Codex CLI**, **Antigravity**, and **Windsurf**.
- Every CLI command supports clean machine-readable `--json` stdout and deterministic exit codes (`0` = pass, `2` = quality gate blocked).

---

## 🏗️ Local-First Architecture

```mermaid
flowchart TB
    subgraph AI["Local AI Coding Tools (Claude Code / Cursor / Codex / Antigravity)"]
        SKILL["Always-On Rules / SKILL.md / Hooks"]
        AGENT["Coding Agent Terminal"]
        SKILL --> AGENT
    end

    subgraph REPO["Your Local Project"]
        CFG[".vibelens.json"]
        TESTS["Playwright / Vitest / Jest / Pytest"]
        REPORTS["Reports + Screenshots / GIFs / Videos"]
        TESTS --> REPORTS
    end

    subgraph CLI["vibelens CLI"]
        CMD["lifecycle / version / case / ingest / triage / fix-packet / gate / watch"]
        ADAPTER["Adapters (Playwright · Vitest · JUnit · Generic) + Pure-JS GIF Builder"]
        CMD --> ADAPTER
    end

    subgraph SERVER["Single-Port Local Server (http://127.0.0.1:4310)"]
        API["Fastify 5 REST API + SSE Realtime Stream"]
        ENGINE["SemVer Matrix · Error Clustering · Runner & Scheduler · Quality Gate"]
        SQLITE[("Node 24 Built-in SQLite (WAL)<br/>~/.vibelens/vibelens.db")]
        FS[("Local Evidence Store<br/>~/.vibelens/artifacts/")]
        API --> ENGINE --> SQLITE
        API --> FS
    end

    subgraph WEB["Web Visualization Hub (React 19 + shadcn/ui + ECharts)"]
        UI["Lifecycle · Mind Map · Matrix · Cases · Runs · Triage · Release"]
    end

    AGENT -->|"CLI (--json)"| CMD
    REPORTS --> ADAPTER
    CFG -.-> CMD
    CMD -->|"HTTP JSON"| API
    WEB <-->|"REST + Live SSE"| SERVER
```

---

## ⚡ 30-Second Quick Start

### Prerequisites
- **Node.js** `>= 22.5` (**Node 24+ recommended** — uses native `node:sqlite`, zero C++ native compilation!)
- **pnpm** `>= 10`

### 1. Clone, Build & Launch

```bash
git clone https://github.com/HesionBlack/vibelens.git
cd vibelens
pnpm install
pnpm build
pnpm start
```

Open **`http://127.0.0.1:4310`** in your browser!

> 💡 **Want to explore with realistic data immediately?**  
> Click **"Load Demo Data"** on the empty workspace screen, or run `pnpm seed` to load the sample multi-version project (`aurora-commerce` across `v1.0.0 → v1.1.0 → v1.2.0` with screenshots, failure clusters, and AI fix history).

### 2. Connect Your Local AI Coding Tool (Zero-Prompt Auto-Sync)

```bash
# Install global `vibelens` CLI (Windows / macOS / Linux)
pnpm cli:install

# Inside your target project directory:
cd /path/to/your-project
vibelens init --project my-app --name "My AI App"

# Enable Zero-Prompt Auto-Sync (installs SKILL.md, Cursor .mdc, Git hooks & Claude Code hooks)
vibelens auto enable
```

---

## 🧰 CLI Cheat Sheet (Built for AI Agents)

```bash
# Check local server health, active project & versions
vibelens status --json

# Semantic version management (inherits regression baseline automatically)
vibelens version create v1.1.0 --from v1.0.0 --branch feat/v1.1 --json
vibelens version diff v1.0.0 v1.1.0 --json

# Sync test cases (auto-upgrades immutable @v1 -> @v2 snapshots + quality audit)
vibelens case upsert --file .vibelens-cases.json --version v1.1.0 --json
vibelens case coverage --version v1.1.0 --json
vibelens case review --auto --version v1.1.0 --json

# Ingest test reports & auto-upload screenshots/GIFs
vibelens ingest --framework playwright --report ./playwright-report.json --version v1.1.0 --json
vibelens ingest --framework vitest --report ./vitest-report.json --version v1.1.0 --partial --json
vibelens ingest --framework junit --report ./pytest-junit.xml --version v1.1.0 --json

# Watch report directory & auto-ingest whenever tests finish
vibelens watch --version v1.1.0

# AI Failure Triage & Fix Packet closed loop
vibelens triage list --version v1.1.0 --json
vibelens fix-packet --version v1.1.0 --format json
vibelens fix record --version v1.1.0 --case TC-001 --commit $(git rev-parse --short HEAD) --summary "Fixed null guard" --json

# Quality Gate check (exit code 0 = pass, 2 = blocked)
vibelens gate check --version v1.1.0 --json
```

---

## 🔌 Supported Test Frameworks & AI Tools

| Category | Supported Out of the Box |
| :--- | :--- |
| **Test Frameworks** | Playwright JSON (auto-uploads screenshots, GIFs, videos), Vitest JSON, Jest JSON, Pytest / JUnit XML, Generic JSON Schema |
| **AI Coding Tools** | Claude Code (`.claude/skills` + Hooks), Cursor (`.cursor/rules/vibelens.mdc`), OpenAI Codex CLI (`.codex/skills`), Antigravity / Orca (`.agents/skills`), Windsurf, any terminal-capable agent |
| **Tech Stack** | React 19, TypeScript 5, Vite 6, Tailwind CSS v4, shadcn/ui, Radix UI, TanStack Table & Query, Apache ECharts, Fastify 5, Node 24 `node:sqlite` (WAL), Server-Sent Events |

---

## 🛠️ Development Mode

```bash
pnpm dev
# Backend API + SSE: http://127.0.0.1:4310
# Frontend Vite HMR: http://127.0.0.1:5175

# Run all unit & integration tests
pnpm test
```

---

## 📚 Documentation

- **中文完整文档**：[README.zh-CN.md](./README.zh-CN.md)
- **Product Requirements Document (PRD)**：[docs/PRD.md](./docs/PRD.md)
- **Full-Stack Architecture & Plan**：[docs/DEVELOPMENT_PLAN.md](./docs/DEVELOPMENT_PLAN.md)
- **Built-in Agent Skill**：[.agents/skills/vibelens/SKILL.md](./.agents/skills/vibelens/SKILL.md)
- **Changelog**：[CHANGELOG.md](./CHANGELOG.md)
- **Contributing Guide**：[CONTRIBUTING.md](./CONTRIBUTING.md)

---

## 🤝 Contributing & License

Contributions, issues, new framework adapters, and feature requests are welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) to get started.

Licensed under the [MIT License](./LICENSE).

<div align="center">
  <br/>
  <strong>If VibeLens makes your AI-driven development more transparent and reliable, please consider giving it a ⭐ on GitHub!</strong>
</div>
