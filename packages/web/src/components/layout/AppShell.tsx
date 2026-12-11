import React, { useMemo, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Bot,
  Compass,
  FolderGit2,
  FolderPlus,
  GitBranch,
  Grid3X3,
  KanbanSquare,
  Layers,
  LayoutDashboard,
  ListChecks,
  Moon,
  Network,
  Plus,
  Rocket,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  TerminalSquare,
  Trash2,
} from 'lucide-react';
import { analyzeVersionHealth, isStrictSemver } from '@vibelens/shared';
import { useWorkspace } from '@/context/WorkspaceContext';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  CutVersionDialog,
  DeleteVersionDialog,
  ManageVersionsDialog,
  VERSION_STATUS_META,
} from '@/components/biz/VersionDialogs';

const NAV_GROUPS = [
  {
    label: 'VibeCoding 全生命周期',
    items: [
      { to: '/', label: '项目指挥台', icon: Compass, end: true },
      { to: '/mindmap', label: '项目状态脑图', icon: Network },
      { to: '/tasks', label: '需求与任务看板', icon: KanbanSquare },
      { to: '/release', label: '发布与验收中心', icon: Rocket },
    ],
  },
  {
    label: '测试与质量闭环',
    items: [
      { to: '/quality', label: '测试质量大盘', icon: LayoutDashboard },
      { to: '/cases', label: '测试用例库', icon: ListChecks },
      { to: '/matrix', label: '多版本演进矩阵', icon: Grid3X3 },
      { to: '/runs', label: '执行记录与对比', icon: Activity },
      { to: '/triage', label: 'AI 诊断与修复', icon: Bot },
    ],
  },
  {
    label: '对接与配置',
    items: [
      { to: '/integrations', label: 'AI 工具对接中心', icon: TerminalSquare },
      { to: '/settings', label: '系统设置', icon: Settings },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const location = useLocation();
  const {
    projects,
    versions,
    projectKey,
    versionName,
    activeProject,
    activeVersion,
    setProjectKey,
    setVersionName,
    theme,
    toggleTheme,
    sseConnected,
    isLoading,
  } = useWorkspace();

  const seedDemoMutation = useMutation({
    mutationFn: () => api.seedDemo(true),
    onSuccess: (res) => {
      qc.invalidateQueries();
      setProjectKey(res.projectKey);
    },
  });

  const [newProjOpen, setNewProjOpen] = useState(false);
  const [projKeyInput, setProjKeyInput] = useState('');
  const [projNameInput, setProjNameInput] = useState('');
  const [projRepoInput, setProjRepoInput] = useState('');

  const [deleteProjOpen, setDeleteProjOpen] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');

  const [newVerOpen, setNewVerOpen] = useState(false);
  const [manageVerOpen, setManageVerOpen] = useState(false);
  const [deleteVerOpen, setDeleteVerOpen] = useState(false);

  // SemVer descending groups for crisp human-friendly version selector
  const versionGroups = useMemo(() => {
    const desc = [...versions].reverse();
    return {
      active: desc.filter((v) => v.status === 'testing' || v.status === 'planning'),
      released: desc.filter((v) => v.status === 'released'),
      archived: desc.filter((v) => v.status === 'archived'),
    };
  }, [versions]);

  const versionHealthIssues = useMemo(() => analyzeVersionHealth(versions), [versions]);

  const createProjectMutation = useMutation({
    mutationFn: () =>
      api.createProject({
        key: projKeyInput.trim(),
        name: projNameInput.trim(),
        repoPath: projRepoInput.trim(),
      }),
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ['projects'] });
      setProjectKey(p.key);
      setNewProjOpen(false);
      setProjKeyInput('');
      setProjNameInput('');
      setProjRepoInput('');
    },
  });

  const deleteProjectMutation = useMutation({
    mutationFn: () => api.deleteProject(projectKey),
    onSuccess: () => {
      const remaining = projects.filter((p) => p.key !== projectKey);
      setDeleteProjOpen(false);
      setDeleteConfirmInput('');
      if (remaining.length > 0) {
        setProjectKey(remaining[0].key);
      } else {
        setProjectKey('');
        setVersionName('');
      }
      qc.invalidateQueries();
    },
  });

  return (
    <div className="flex min-h-screen w-full bg-background text-foreground">
      {/* Sidebar */}
      <aside className="sticky top-0 flex h-screen w-56 shrink-0 flex-col border-r border-border bg-card/70">
        <div className="flex h-13 items-center gap-2.5 border-b border-border px-4">
          <div className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Sparkles className="size-4" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-bold tracking-tight">VibeLens</div>
            <div className="text-[10px] text-muted-foreground">VibeCoding 全生命周期中枢</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto space-y-4 p-2.5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="space-y-0.5">
              <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                {group.label}
              </div>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-2xs'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                    )
                  }
                >
                  <item.icon className="size-3.5 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="border-t border-border p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span
                className={cn(
                  'size-2 rounded-full',
                  sseConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500',
                )}
              />
              {sseConnected ? '本地服务已实时同步' : '本地连接重连中...'}
            </span>
          </div>
          <div className="rounded-md bg-muted/70 px-2.5 py-1.5 font-mono text-[10px] text-muted-foreground">
            CLI: vibelens --json
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Global Context Bar */}
        <header className="sticky top-0 z-30 flex min-h-13 flex-wrap items-center justify-between gap-2 border-b border-border bg-card/85 px-5 py-1.5 backdrop-blur-sm">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <FolderGit2 className="size-3.5 text-muted-foreground" />
              <Select value={projectKey} onValueChange={setProjectKey}>
                <SelectTrigger className="w-44">
                  <SelectValue placeholder="选择被测项目" />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p) => (
                    <SelectItem key={p.key} value={p.key}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="icon"
                title="新建项目"
                onClick={() => setNewProjOpen(true)}
              >
                <Plus className="size-3.5" />
              </Button>
              {projectKey && (
                <Button
                  variant="ghost"
                  size="icon"
                  title="删除当前项目"
                  className="text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10"
                  onClick={() => {
                    setDeleteConfirmInput('');
                    setDeleteProjOpen(true);
                  }}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              )}
            </div>

            <div className="h-4 w-px bg-border" />

            <div className="flex items-center gap-1.5">
              <GitBranch className="size-3.5 text-muted-foreground" />
              <Select value={versionName} onValueChange={setVersionName}>
                <SelectTrigger className="w-44 font-mono">
                  <SelectValue placeholder="选择迭代版本" />
                </SelectTrigger>
                <SelectContent>
                  {versionGroups.active.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>活跃迭代（SemVer 最新置顶）</SelectLabel>
                      {versionGroups.active.map((v) => (
                        <SelectItem key={v.versionName} value={v.versionName}>
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className={cn(
                                'size-1.5 rounded-full shrink-0',
                                VERSION_STATUS_META[v.status].dotClass,
                              )}
                            />
                            <span className="font-mono font-medium">{v.versionName}</span>
                            <span className="text-[10px] text-muted-foreground">
                              {VERSION_STATUS_META[v.status].label}
                            </span>
                            {!isStrictSemver(v.versionName) && (
                              <span className="rounded bg-amber-500/15 px-1 text-[9px] text-amber-700 dark:text-amber-300">
                                非标
                              </span>
                            )}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  {versionGroups.active.length > 0 && versionGroups.released.length > 0 && (
                    <SelectSeparator />
                  )}
                  {versionGroups.released.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>已发布基线</SelectLabel>
                      {versionGroups.released.map((v) => (
                        <SelectItem key={v.versionName} value={v.versionName}>
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className={cn(
                                'size-1.5 rounded-full shrink-0',
                                VERSION_STATUS_META[v.status].dotClass,
                              )}
                            />
                            <span className="font-mono">{v.versionName}</span>
                            <span className="text-[10px] text-muted-foreground">已发布</span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  {(versionGroups.active.length > 0 || versionGroups.released.length > 0) &&
                    versionGroups.archived.length > 0 && <SelectSeparator />}
                  {versionGroups.archived.length > 0 && (
                    <SelectGroup>
                      <SelectLabel>已归档历史</SelectLabel>
                      {versionGroups.archived.map((v) => (
                        <SelectItem key={v.versionName} value={v.versionName}>
                          <span className="inline-flex items-center gap-1.5 opacity-75">
                            <span
                              className={cn(
                                'size-1.5 rounded-full shrink-0',
                                VERSION_STATUS_META[v.status].dotClass,
                              )}
                            />
                            <span className="font-mono">{v.versionName}</span>
                            <span className="text-[10px] text-muted-foreground">已归档</span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setNewVerOpen(true)}
                disabled={!projectKey}
              >
                <Layers className="size-3.5" />
                切出新版本
              </Button>
              {projectKey && versions.length > 0 && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative text-muted-foreground hover:text-foreground"
                  title={
                    versionHealthIssues.length > 0
                      ? `版本管理与规范治理（${versionHealthIssues.length} 项建议）`
                      : '版本管理与规范治理'
                  }
                  onClick={() => setManageVerOpen(true)}
                >
                  <SlidersHorizontal className="size-3.5" />
                  {versionHealthIssues.length > 0 && (
                    <span className="absolute right-1 top-1 size-2 rounded-full bg-amber-500 ring-2 ring-card" />
                  )}
                </Button>
              )}
              {projectKey && versionName && (
                <Button
                  variant="ghost"
                  size="icon"
                  title={`删除当前版本 ${versionName}`}
                  className="text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10"
                  onClick={() => setDeleteVerOpen(true)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {versionName && (
              <Badge variant="outline" className="hidden md:inline-flex font-mono text-[11px]">
                {projectKey}@{versionName}
              </Badge>
            )}
            <Button variant="ghost" size="icon" onClick={toggleTheme} title="切换亮色/暗色主题">
              {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
          </div>
        </header>

        <main className="flex-1 p-5">
          {!isLoading && projects.length === 0 && location.pathname !== '/integrations' ? (
            <div className="mx-auto mt-16 max-w-lg rounded-xl border border-dashed border-border bg-card p-8 text-center shadow-2xs">
              <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-xl bg-muted text-foreground">
                <FolderPlus className="size-5" />
              </div>
              <h2 className="text-base font-semibold tracking-tight">当前工作区数据为空</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                你可以新建一个被测项目，或在本地代码仓库运行{' '}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono">
                  vibelens init --project &lt;key&gt; --name &lt;name&gt;
                </code>{' '}
                由 AI 编程工具自动接入。
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <Button size="sm" onClick={() => setNewProjOpen(true)}>
                  <Plus className="size-3.5" />
                  新建项目
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <Link to="/integrations">
                    <TerminalSquare className="size-3.5" />
                    查看 CLI / Skill 对接指引
                  </Link>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => seedDemoMutation.mutate()}
                  disabled={seedDemoMutation.isPending}
                >
                  {seedDemoMutation.isPending ? '导入中...' : '加载演示数据'}
                </Button>
              </div>
            </div>
          ) : !isLoading &&
            projects.length > 0 &&
            versions.length === 0 &&
            location.pathname !== '/integrations' &&
            location.pathname !== '/settings' ? (
            <div className="mx-auto mt-16 max-w-lg rounded-xl border border-dashed border-border bg-card p-8 text-center shadow-2xs">
              <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-xl bg-muted text-foreground">
                <GitBranch className="size-5" />
              </div>
              <h2 className="text-base font-semibold tracking-tight">
                项目「{activeProject?.name || projectKey}」暂无迭代版本
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                点击下方按钮按 <strong>SemVer 2.0.0</strong> 规范创建首个迭代版本（例如孵化期{' '}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono">v0.1.0</code> 或正式版{' '}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono">v1.0.0</code>）。
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <Button size="sm" onClick={() => setNewVerOpen(true)}>
                  <Layers className="size-3.5" />
                  创建首个迭代版本
                </Button>
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      {/* Create Project Dialog */}
      <Dialog open={newProjOpen} onOpenChange={setNewProjOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>新建被测项目</DialogTitle>
            <DialogDescription>
              创建本地项目空间后，可在代码仓库运行 `vibelens init` 快速绑定 CLI。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">项目标识 Key（英文/数字/中划线）</label>
              <Input
                placeholder="例如: insurance-workbench"
                value={projKeyInput}
                onChange={(e) => setProjKeyInput(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">项目名称</label>
              <Input
                placeholder="例如: 保险团队 AI 工作台"
                value={projNameInput}
                onChange={(e) => setProjNameInput(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">本地代码路径（可选）</label>
              <Input
                placeholder="例如: E:\AiPrj\aiworkspace\workbench"
                value={projRepoInput}
                onChange={(e) => setProjRepoInput(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewProjOpen(false)}>
              取消
            </Button>
            <Button
              onClick={() => createProjectMutation.mutate()}
              disabled={!projKeyInput.trim() || !projNameInput.trim() || createProjectMutation.isPending}
            >
              创建项目
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Project Confirm Dialog */}
      <Dialog open={deleteProjOpen} onOpenChange={setDeleteProjOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="size-4" />
              确认永久删除项目
            </DialogTitle>
            <DialogDescription>
              即将永久删除项目{' '}
              <strong className="text-foreground">
                {activeProject?.name || projectKey} ({projectKey})
              </strong>{' '}
              及其名下所有迭代版本、阶段记录、任务、决策、测试用例、执行记录与本地截图证据。此操作不可恢复。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <label className="text-xs font-medium">
              请输入项目 Key <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{projectKey}</code> 以确认删除：
            </label>
            <Input
              placeholder={projectKey}
              value={deleteConfirmInput}
              onChange={(e) => setDeleteConfirmInput(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteProjOpen(false)}>
              取消
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteProjectMutation.mutate()}
              disabled={
                deleteConfirmInput.trim() !== projectKey || deleteProjectMutation.isPending
              }
            >
              <Trash2 className="size-3.5" />
              {deleteProjectMutation.isPending ? '删除中...' : '确认永久删除'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* SemVer 2.0.0 Cut New Version Wizard */}
      <CutVersionDialog
        open={newVerOpen}
        onOpenChange={setNewVerOpen}
        projectKey={projectKey}
        versions={versions}
        activeVersionName={versionName}
        onCreated={setVersionName}
      />

      {/* Version Lifecycle & SemVer Governance Dialog */}
      <ManageVersionsDialog
        open={manageVerOpen}
        onOpenChange={setManageVerOpen}
        projectKey={projectKey}
        versions={versions}
        activeVersionName={versionName}
        onSelectVersion={setVersionName}
      />

      {/* Delete Current Version Confirm Dialog */}
      <DeleteVersionDialog
        open={deleteVerOpen}
        onOpenChange={setDeleteVerOpen}
        projectKey={projectKey}
        projectName={activeProject?.name}
        version={activeVersion}
        versions={versions}
        onDeleted={setVersionName}
      />
    </div>
  );
}
