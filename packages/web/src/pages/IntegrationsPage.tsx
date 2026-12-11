import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Compass, Copy, Database, HardDrive, Server, Sparkles, TerminalSquare } from 'lucide-react';
import { Link } from 'react-router-dom';
import { METHODOLOGY_TEMPLATES } from '@testlens/shared';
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

  const cliBootstrapSnippet = `# 1. 在被测项目根目录初始化本地绑定（生成 .testlens.json）
testlens init --project ${projectKey || 'my-app'} --name "${projectKey || 'My AI App'}" --url ${integration?.serverUrl || 'http://127.0.0.1:4310'}

# 2. 一键安装本地 AI 编程工具 Skill（支持 agents / claude / codex / cursor）
testlens skill install --target agents

# 3. 验证本地连通性（所有命令支持 --json 供 AI 稳定解析）
testlens status --json

# 4. 上报 Playwright / Vitest / Pytest 测试结果
testlens ingest --framework playwright --report ./playwright-report.json --version ${versionName || 'v1.0.0'} --json`;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">本地 AI 编程工具对接中心（全生命周期 CLI + Skill + 引导提示词）</h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          零外部云端依赖：将下方 <strong>Skill 文件</strong> 与 <strong>6 阶段全生命周期提示词</strong> 直接接入 Claude Code、Cursor、Codex 或 Antigravity，让 AI 通过 <code className="font-mono">testlens</code> CLI 自动同步需求、决策、任务、测试证据与发布验收。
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
              {health?.dbPath || '~/.testlens/testlens.db'}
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
              {health?.artifactsDir || '~/.testlens/artifacts'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-[11px] text-muted-foreground">
            截图 / Trace / 日志本地持久化供 Fix Packet 引用
          </CardContent>
        </Card>
      </div>

      {/* Step 1: CLI Quickstart */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-1.5">
              <TerminalSquare className="size-4" />
              第一步：被测项目 CLI 快速接入
            </CardTitle>
            <CardDescription>
              所有 CLI 命令在传入 <code className="font-mono">--json</code> 时严格仅向 stdout 输出合法 JSON，并遵循退出码规范（0=通过，2=门禁未通过）。
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleCopy('cli-boot', cliBootstrapSnippet)}
          >
            {copiedId === 'cli-boot' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copiedId === 'cli-boot' ? '已复制' : '复制命令'}
          </Button>
        </CardHeader>
        <CardContent>
          <pre className="overflow-x-auto rounded-lg border border-border bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200">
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
                const installCmd = `testlens skill install --target ${t.id}`;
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

            <Tabs defaultValue="skill-md">
              <div className="flex items-center justify-between gap-2">
                <TabsList>
                  <TabsTrigger value="skill-md">标准 SKILL.md（Claude / Codex / Antigravity）</TabsTrigger>
                  <TabsTrigger value="cursor-mdc">Cursor Rule (.mdc)</TabsTrigger>
                </TabsList>
                <Button
                  size="sm"
                  onClick={() => handleCopy('skill-raw', integration.skillMarkdown)}
                >
                  {copiedId === 'skill-raw' ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copiedId === 'skill-raw' ? '已复制 SKILL.md' : '复制完整 SKILL.md'}
                </Button>
              </div>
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
