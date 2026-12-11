# AGENTS.md — VibeLens / TestLens AI 仓库协作规范

本仓库对应 GitHub 私有仓库：`https://github.com/HesionBlack/vibelens`（默认分支 `main`）。

## 关键节点及时提交规范（Git Checkpoint）

为防止 VibeCoding 大步迭代导致变更失控或难以回滚，**每完成一个关键节点必须及时提交并推送 Git**：

1. **必须提交的关键节点**：
   - 完成需求/架构文档修订（PRD / 设计方案定稿）
   - 完成一个独立功能模块或页面交付
   - 完成重要 Bug 修复并通过验证
   - 完成测试通过 / 阶段性验收 / 发布前准备
2. **提交前必做检查**：
   - 运行 `pnpm build` 与 `pnpm test` 确认全量构建与测试通过
   - 检查 `git status`，严禁提交 `.db`、`dist/`、`node_modules/`、本地截图或敏感配置
3. **提交信息格式**：采用 Conventional Commits（如 `feat: ...`、`fix: ...`、`docs: ...`、`chore: ...`），提交后及时 `git push origin main` 触发 GitHub Actions CI。
