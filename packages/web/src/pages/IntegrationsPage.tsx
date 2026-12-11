import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Check,
  Compass,
  Copy,
  Database,
  GitCommitHorizontal,
  HardDrive,
  Radio,
  Server,
  Sparkles,
  TerminalSquare,
  Zap,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { METHODOLOGY_TEMPLATES } from '@vibelens/shared';
import { useWorkspace } from '@/context/WorkspaceContext';
import { api } from '@/lib/api';
import { copyText } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export function IntegrationsPage() {
  const { projectKey, versionName, activeVersion } = useWorkspace();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: api.getHealth,
  });

  const { data: integration } = useQuery({
    queryKey: ['agent-integration', projectKey, versionName, activeVersion?.parentVersionName],
    queryFn: () =>
      api.getAgentIntegration({
        projectKey: projectKey || 'aurora-commerce',
        versionName: versionName || 'v1.2.0',
        baseVersion: activeVersion?.parentVersionName || 'v1.1.0',
      }),
  });

  const handleCopy = async (id: string, text: string) => {
    await copyText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const autoEnableSnippet = `# 在被测项目根目录执行一次，即可告别手动粘贴提示词！
# 1. 初始化项目绑定（若已有 .vibelens.json 可跳过）
vibelens init --project ${projectKey || 'my-app'} --name "${projectKey || 'My AI App'}" --url ${integration?.serverUrl || 'http://127.0.0.1:4310'}

# 2. 一键开启 4 层全自动同步（Always-On 常驻规则 + Cursor alwaysApply + Git post-commit 钩子 + Claude Code Hooks）
vibelens auto enable

# 3. 查看自动同步启用状态
vibelens auto status

# 4. 可选：启动实时监听守护（测试一跑完秒级自动上报报告与截图）
vibelens watch --version ${versionName || 'v1.0.0'}`;

  const cliBootstrapSnippet = `# 手动增量同步最新 Git 提交与测试报告（也可交由 Hook 自动触发）
vibelens sync --version ${versionName || 'v1.0.0'} --json

# 查看全生命周期进度与待人类拍板决策
vibelens lifecycle status --version ${versionName || 'v1.0.0'} --json
vibelens decision list --version ${versionName || 'v1.0.0'} --status pending --json

# 随时关闭并清理自动同步钩子（保留你原有的规则与脚本）
vibelens auto disable`;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">本地 AI 编程工具对接中心（全生命周期 CLI + Skill + 引导提示词）</h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          零外部云端依赖：将下方 <strong>Skill 文件</strong> 与 <strong>6 阶段全生命周期提示词</strong> 直接接入 Claude Code、Cursor、Codex 或 Antigravity，让 AI 通过 <code className="font-mono">vibelens</code> CLI 自动同步需求、决策、任务、测试证据与发布验收。
        </p>
      </div>

      {/* Local Deployment Health Strip */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center gap-1.5">
              <Server className="size-3.5 text-emerald-500" />
              本地服务地址
            </CardDescription>
            <CardTitle className="font-mono text-xs">{integration?.serverUrl || 'http://127.0.0.1:4310'}</CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-emerald-600 dark:text-emerald-400">
            {health?.ok ? '运行中 · 单进程托管 API + SSE + Web UI' : '正在检测状态...'}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center gap-1.5">
              <Database className="size-3.5 text-sky-500" />
              本地 SQLite 存储（WAL）
            </CardDescription>
            <CardTitle className="font-mono text-[11px] break-all">
              {health?.dbPath || '~/.vibelens/vibelens.db'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground">
            单文件零运维，可直接复制备份
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardDescription className="flex items-center gap-1.5">
              <HardDrive className="size-3.5 text-violet-500" />
              本地证据文件目录
            </CardDescription>
            <CardTitle className="font-mono text-[11px] break-all">
              {health?.artifactsDir || '~/.vibelens/artifacts'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground">
            截图 / Trace / 日志本地持久化供 Fix Packet 引用
          </CardContent>
        </Card>
      </div>

      {/* Step 1: Zero-Prompt Full Auto-Sync (Recommended) */}
      <Card className="border-primary/40 bg-primary/[0.02]">
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="passed" className="text-[10px]">推荐 · 免提示词自更新</Badge>
              <CardTitle className="flex items-center gap-1.5">
                <Zap className="size-4 text-primary" />
                第一步：一键开启全自动同步（告别每次手动贴提示词）
              </CardTitle>
            </div>
            <CardDescription className="mt-1">
              运行一次 <code className="font-mono font-semibold">vibelens auto enable</code>，平台自动配置 4 层同步机制：此后你只管用自然语言让 AI 干活，看板自动跟随更新。
            </CardDescription>
          </div>
          <Button
            size="sm"
            onClick={() => handleCopy('auto-enable', autoEnableSnippet)}
          >
            {copiedId === 'auto-enable' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copiedId === 'auto-enable' ? '已复制命令' : '复制一键开启命令'}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-card p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Sparkles className="size-3.5 text-sky-500" />
                1. Always-On 常驻规则
              </div>
              <p className="text-[11px] text-muted-foreground">
                自动注入 <code className="font-mono">AGENTS.md</code>、<code className="font-mono">CLAUDE.md</code> 与 Cursor <code className="font-mono">alwaysApply: true</code>，AI 天生自觉同步状态。
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <GitCommitHorizontal className="size-3.5 text-emerald-500" />
                2. Git post-commit 钩子
              </div>
              <p className="text-[11px] text-muted-foreground">
                每次 <code className="font-mono">git commit</code> 自动写入故事线；带 <code className="font-mono">TASK-XX</code> 自动更新任务状态与 Commit SHA。
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <TerminalSquare className="size-3.5 text-violet-500" />
                3. Claude Code 原生 Hook
              </div>
              <p className="text-[11px] text-muted-foreground">
                自动写入 <code className="font-mono">.claude/settings.json</code>，AI 每轮结束或跑完 Bash 测试命令后自动触发静默同步。
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Radio className="size-3.5 text-amber-500" />
                4. vibelens watch 监听
              </div>
              <p className="text-[11px] text-muted-foreground">
                监听 Playwright / Vitest / JUnit 报告文件变化，测试跑完秒级自动上报，看板通过 SSE 实时刷新。
              </p>
            </div>
          </div>

          <pre className="overflow-x-auto rounded-lg border border-border bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200">
            {autoEnableSnippet}
          </pre>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-muted-foreground">
              常用辅助命令（手动触发增量同步 / 卸载自动钩子）：
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleCopy('cli-boot', cliBootstrapSnippet)}
            >
              {copiedId === 'cli-boot' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copiedId === 'cli-boot' ? '已复制' : '复制辅助命令'}
            </Button>
          </div>
          <pre className="overflow-x-auto rounded-lg border border-border bg-muted/50 p-3 font-mono text-[11px] leading-relaxed text-foreground">
            {cliBootstrapSnippet}
          </pre>
        </CardContent>
      </Card>

      {/* Step 2: Built-in Skill Installer & Viewer */}
      {integration && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              <Sparkles className="size-4 text-primary" />
              第二步：安装本地 AI 编程工具 Skill（内置反“测试剧场”护栏）
            </CardTitle>
            <CardDescription>
              通过 CLI 一键安装到你的项目目录，或直接复制下方完整的 <code className="font-mono">SKILL.md</code> / Cursor Rule。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-4">
              {integration.targets.map((t) => {
                const installCmd = `vibelens skill install --target ${t.id}`;
                return (
                  <div
                    key={t.id}
                    className="flex flex-col justify-between rounded-lg border border-border p-3 space-y-2"
                  >
                    <div>
                      <div className="text-xs font-semibold">{t.label}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                        {t.relativePath}
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">{t.description}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full justify-between font-mono text-[11px]"
                      onClick={() => handleCopy(`install-${t.id}`, installCmd)}
                    >
                      <span className="truncate">{installCmd}</span>
                      {copiedId === `install-${t.id}` ? (
                        <Check className="size-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="size-3.5" />
                      )}
                    </Button>
                  </div>
                );
              })}
            </div>

            <Tabs defaultValue="always-on">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList>
                  <TabsTrigger value="always-on">Always-On 常驻协议（AGENTS.md / CLAUDE.md）</TabsTrigger>
                  <TabsTrigger value="skill-md">标准 SKILL.md（全量指令）</TabsTrigger>
                  <TabsTrigger value="cursor-mdc">Cursor Rule (alwaysApply: true)</TabsTrigger>
                </TabsList>
                <Button
                  size="sm"
                  onClick={() =>
                    handleCopy(
                      'skill-raw',
                      integration.alwaysOnRulesMarkdown || integration.skillMarkdown,
                    )
                  }
                >
                  {copiedId === 'skill-raw' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copiedId === 'skill-raw' ? '已复制常驻协议' : '复制常驻协议'}
                </Button>
              </div>
              <TabsContent value="always-on">
                <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200 whitespace-pre-wrap">
                  {integration.alwaysOnRulesMarkdown || ''}
                </pre>
              </TabsContent>
              <TabsContent value="skill-md">
                <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200 whitespace-pre-wrap">
                  {integration.skillMarkdown}
                </pre>
              </TabsContent>
              <TabsContent value="cursor-mdc">
                <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200 whitespace-pre-wrap">
                  {integration.cursorRuleMdc}
                </pre>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      )}

      {/* Step 3: 5 Copy-Paste Scenario Integration Prompts */}
      {integration && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">
                第三步：{integration.prompts.length} 套开箱即用的对接提示词（已自动注入当前项目{' '}
                <span className="font-mono">{projectKey}</span> 与版本{' '}
                <span className="font-mono">{versionName}</span>）
              </h2>
              <p className="text-xs text-muted-foreground">
                直接复制贴入本地 AI 编程工具对话框即可触发对应的 CLI 自动化闭环；场景 1 与场景 5 已实时注入本项目的测试设计方法论基线。
              </p>
            </div>
            {integration.methodologyPolicy && (
              <Button size="sm" variant="outline" asChild>
                <Link to="/settings">
                  <Compass className="size-3.5 text-sky-500" />
                  当前方法论：
                  {METHODOLOGY_TEMPLATES.find(
                    (t) => t.id === integration.methodologyPolicy?.templateId,
                  )?.title ?? '自定义基线'}
                  （必选 {integration.methodologyPolicy.requiredMethods.length} 项）
                </Link>
              </Button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {integration.prompts.map((p) => (
              <Card key={p.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="info">{p.badge}</Badge>
                      <CardTitle>{p.title}</CardTitle>
                    </div>
                    <CardDescription className="mt-1">{p.description}</CardDescription>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => handleCopy(`prompt-${p.id}`, p.rendered)}
                  >
                    {copiedId === `prompt-${p.id}` ? (
                      <Check className="size-3.5" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
                    {copiedId === `prompt-${p.id}` ? '已复制' : '复制提示词'}
                  </Button>
                </CardHeader>
                <CardContent>
                  <pre className="max-h-60 overflow-auto rounded-lg border border-border bg-muted/50 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-foreground">
                    {p.rendered}
                  </pre>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
