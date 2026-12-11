import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Download,
  GitBranch,
  Layers,
  LayoutGrid,
  Network,
  PanelRightClose,
  Search,
  Split,
  X,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { api } from '@/lib/api';
import { cn, copyText } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  collectDefaultCollapsedIds,
  exportMindMapToMarkdown,
  exportMindMapToSvg,
  filterTreeToRiskBranches,
  findPathToNode,
  layoutMindMap,
  searchMindMapNodes,
  type LayoutedMindMapNode,
  type MindMapLayoutMode,
  type MindMapStatusTone,
  type MindMapTreeNode,
} from '@/lib/mindmapLayout';
import { buildMindMapTree, type MindMapPerspective } from '@/lib/mindmapData';
import { MindMapCanvas, type MindMapCanvasHandle } from '@/components/biz/MindMapCanvas';
import { MindMapCaseReplayPanel } from '@/components/biz/MindMapCaseReplayPanel';
import { EvidenceDrawer } from '@/components/biz/EvidenceDrawer';

const TONE_BADGE_MAP: Record<MindMapStatusTone, { label: string; className: string }> = {
  brand: {
    label: '核心根节点',
    className: 'bg-primary/10 text-primary border-primary/30',
  },
  success: {
    label: '健康 / 已完成',
    className: 'bg-emerald-500/12 text-emerald-700 border-emerald-500/30 dark:text-emerald-300',
  },
  progress: {
    label: '推进中',
    className: 'bg-sky-500/12 text-sky-700 border-sky-500/30 dark:text-sky-300',
  },
  warning: {
    label: '待确认 / 提醒',
    className: 'bg-amber-500/15 text-amber-700 border-amber-500/30 dark:text-amber-300',
  },
  danger: {
    label: '风险 / 阻塞',
    className: 'bg-rose-500/15 text-rose-700 border-rose-500/30 dark:text-rose-300',
  },
  neutral: {
    label: '未开始 / 归档',
    className: 'bg-muted text-muted-foreground border-border',
  },
};

const PERSPECTIVE_OPTIONS: Array<{
  id: MindMapPerspective;
  label: string;
  desc: string;
  icon: typeof Network;
}> = [
  { id: 'panorama', label: '全景状态', desc: '生命周期 + 任务 + 决策 + 门禁 + 大模块/功能/用例', icon: Network },
  { id: 'modules', label: '功能与用例树', desc: '大模块 → 下属功能 → 测试用例与测试情况', icon: Layers },
  { id: 'versions', label: '版本脉络', desc: '跨 SemVer 版本质量总览', icon: GitBranch },
];

export function MindMapPage() {
  const navigate = useNavigate();
  const canvasRef = useRef<MindMapCanvasHandle | null>(null);
  const { projectKey, versionName, activeProject, versions, setVersionName } = useWorkspace();

  const [perspective, setPerspective] = useState<MindMapPerspective>('panorama');
  const [layoutMode, setLayoutMode] = useState<MindMapLayoutMode>('balanced');
  const [onlyRisk, setOnlyRisk] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [collapseOverrides, setCollapseOverrides] = useState<Record<string, boolean>>({});
  const [collapseMode, setCollapseMode] = useState<'default' | 'expanded'>('default');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [evidenceResultId, setEvidenceResultId] = useState<number | null>(null);
  const [copiedMd, setCopiedMd] = useState(false);

  const enabled = Boolean(projectKey && versionName);

  const { data: features = [] } = useQuery({
    queryKey: ['features', projectKey],
    queryFn: () => api.listFeatures(projectKey),
    enabled: Boolean(projectKey),
  });

  const { data: overview, isLoading: loadingOverview } = useQuery({
    queryKey: ['lifecycle', projectKey, versionName],
    queryFn: () => api.getLifecycleOverview(projectKey, versionName || undefined),
    enabled,
  });

  const { data: dashboard } = useQuery({
    queryKey: ['dashboard', projectKey, versionName],
    queryFn: () => api.getDashboard(projectKey, versionName || undefined),
    enabled,
  });

  const { data: tasks = [] } = useQuery({
    queryKey: ['tasks', projectKey, versionName],
    queryFn: () => api.listTasks(projectKey, { versionName: versionName || undefined }),
    enabled,
  });

  const { data: decisions = [] } = useQuery({
    queryKey: ['decisions', projectKey, versionName],
    queryFn: () => api.listDecisions(projectKey, { versionName: versionName || undefined }),
    enabled,
  });

  const { data: cases = [] } = useQuery({
    queryKey: ['cases', projectKey, versionName],
    queryFn: () => api.listCases(projectKey, { versionName: versionName || undefined }),
    enabled,
  });

  // Build full tree for active perspective
  const rawTree = useMemo<MindMapTreeNode>(
    () =>
      buildMindMapTree(perspective, {
        project: activeProject,
        versionName,
        versions,
        features,
        overview,
        dashboard,
        tasks,
        decisions,
        cases,
      }),
    [
      perspective,
      activeProject,
      versionName,
      versions,
      features,
      overview,
      dashboard,
      tasks,
      decisions,
      cases,
    ],
  );

  // Optionally isolate risk/warning branches
  const activeTree = useMemo(
    () => (onlyRisk ? filterTreeToRiskBranches(rawTree) : rawTree),
    [rawTree, onlyRisk],
  );

  // Reset overrides whenever project, version, perspective, or risk filter changes
  const structureResetKey = `${projectKey}|${versionName}|${perspective}|${onlyRisk ? 'risk' : 'all'}`;
  useEffect(() => {
    setCollapseMode('default');
    setCollapseOverrides({});
    setSelectedNodeId(null);
  }, [structureResetKey]);

  // Search matching & auto-expand matched paths
  const matchedIds = useMemo(
    () => searchMindMapNodes(activeTree, searchQuery),
    [activeTree, searchQuery],
  );
  const highlightedSet = useMemo(() => new Set(matchedIds), [matchedIds]);

  const searchExpandedIds = useMemo(() => {
    const set = new Set<string>();
    if (!searchQuery.trim() || matchedIds.length === 0) return set;
    for (const id of matchedIds.slice(0, 12)) {
      const path = findPathToNode(activeTree, id);
      if (!path) continue;
      for (let i = 0; i < path.length - 1; i += 1) {
        set.add(path[i]);
      }
    }
    return set;
  }, [searchQuery, matchedIds, activeTree]);

  // Synchronous collapsed IDs (never flashes uncollapsed on first load)
  const collapsedIds = useMemo(() => {
    const base =
      collapseMode === 'expanded'
        ? new Set<string>()
        : collectDefaultCollapsedIds(activeTree);
    for (const [id, isCollapsed] of Object.entries(collapseOverrides)) {
      if (isCollapsed) base.add(id);
      else base.delete(id);
    }
    for (const id of searchExpandedIds) {
      base.delete(id);
    }
    return base;
  }, [activeTree, collapseMode, collapseOverrides, searchExpandedIds]);

  // Compute node positions & Bezier edges
  const layout = useMemo(
    () => layoutMindMap(activeTree, collapsedIds, layoutMode),
    [activeTree, collapsedIds, layoutMode],
  );

  // Lookup selected node from current layout (or fallback to searching tree)
  const selectedLayoutNode = useMemo<LayoutedMindMapNode | null>(() => {
    if (!selectedNodeId) return null;
    return layout.nodes.find((n) => n.node.id === selectedNodeId) ?? null;
  }, [layout.nodes, selectedNodeId]);

  const selectedCase = useMemo(() => {
    if (!selectedLayoutNode || selectedLayoutNode.node.kind !== 'case') return null;
    const ck = selectedLayoutNode.node.meta?.caseKey;
    if (!ck) return null;
    return cases.find((c) => c.caseKey === ck) ?? null;
  }, [selectedLayoutNode, cases]);

  const handleToggleCollapse = (nodeId: string) => {
    const currentlyCollapsed = collapsedIds.has(nodeId);
    setCollapseOverrides((prev) => ({
      ...prev,
      [nodeId]: !currentlyCollapsed,
    }));
  };

  const handleExpandAll = () => {
    setCollapseMode('expanded');
    setCollapseOverrides({});
    requestAnimationFrame(() => canvasRef.current?.fitToView());
  };

  const handleResetCollapse = () => {
    setCollapseMode('default');
    setCollapseOverrides({});
    requestAnimationFrame(() => canvasRef.current?.fitToView());
  };

  const handleFocusFirstMatch = () => {
    if (matchedIds.length === 0) return;
    const firstId = matchedIds[0];
    setSelectedNodeId(firstId);
    requestAnimationFrame(() => canvasRef.current?.focusNode(firstId));
  };

  const handleExportSvg = () => {
    const svg = exportMindMapToSvg(layout);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vibelens-mindmap-${projectKey || 'project'}-${versionName || 'latest'}-${perspective}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyMarkdown = async () => {
    const md = exportMindMapToMarkdown(activeTree);
    await copyText(md);
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 1800);
  };

  const handleJumpToTarget = (node: MindMapTreeNode) => {
    if (node.meta?.switchVersionName && node.meta.switchVersionName !== versionName) {
      setVersionName(node.meta.switchVersionName);
    }
    if (node.meta?.targetPath) {
      navigate(node.meta.targetPath);
    }
  };

  const fitTriggerKey = `${structureResetKey}|${layoutMode}|${Boolean(overview)}|${tasks.length}|${cases.length}|${versions.length}`;

  return (
    <div className="flex h-[calc(100vh-5.5rem)] min-h-[580px] flex-col gap-3">
      {/* Top Compact Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 pr-1">
            <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Network className="size-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight leading-none">项目状态脑图</h1>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                大模块 → 下属功能 → 测试用例与执行动作 GIF 回放，一图掌控全局
              </p>
            </div>
          </div>

          <div className="hidden xl:block h-6 w-px bg-border mx-0.5" />

          {/* Perspective Switcher */}
          <div className="inline-flex items-center rounded-lg border border-border bg-muted/50 p-0.5">
            {PERSPECTIVE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = perspective === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.desc}
                  onClick={() => setPerspective(opt.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-all cursor-pointer',
                    active
                      ? 'bg-card text-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon className="size-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Layout Mode Switcher */}
          <div className="inline-flex items-center rounded-lg border border-border bg-muted/50 p-0.5">
            <button
              type="button"
              title="左右发散脑图（均衡俯瞰）"
              onClick={() => setLayoutMode('balanced')}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-all cursor-pointer',
                layoutMode === 'balanced'
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Split className="size-3.5" />
              <span className="hidden sm:inline">左右脑图</span>
            </button>
            <button
              type="button"
              title="向右树状展开（适合深层浏览）"
              onClick={() => setLayoutMode('right')}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-all cursor-pointer',
                layoutMode === 'right'
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <LayoutGrid className="size-3.5" />
              <span className="hidden sm:inline">向右展开</span>
            </button>
          </div>
        </div>

        {/* Right Controls: Search + Risk Filter + Expand/Export */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative w-44 sm:w-52">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleFocusFirstMatch();
              }}
              placeholder="搜索模块 / 任务 / 用例..."
              className="h-8 pl-8 pr-12 text-xs"
            />
            {searchQuery && (
              <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
                {matchedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleFocusFirstMatch}
                    title="定位到首个匹配节点"
                    className="rounded bg-amber-500/20 px-1 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300 cursor-pointer"
                  >
                    {matchedIds.length}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-3" />
                </button>
              </div>
            )}
          </div>

          <Button
            variant={onlyRisk ? 'destructive' : 'outline'}
            size="sm"
            className="h-8 text-xs"
            onClick={() => setOnlyRisk((v) => !v)}
            title="只高亮展示存在失败、阻塞或待人工确认的风险分支"
          >
            <AlertTriangle className="size-3.5" />
            仅看风险
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={handleExpandAll}
            title="展开所有节点"
          >
            <ChevronsUpDown className="size-3.5" />
            <span className="hidden md:inline">全部展开</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={handleResetCollapse}
            title="恢复默认聚焦层级"
          >
            <ChevronsDownUp className="size-3.5" />
            <span className="hidden md:inline">收起次要</span>
          </Button>

          <Button
            variant="outline"
            size="icon"
            className="size-8"
            onClick={handleCopyMarkdown}
            title="复制 Markdown 脑图大纲（可粘贴到 XMind / 飞书 / Markmap）"
          >
            {copiedMd ? (
              <Check className="size-3.5 text-emerald-500" />
            ) : (
              <Copy className="size-3.5" />
            )}
          </Button>

          <Button
            variant="outline"
            size="icon"
            className="size-8"
            onClick={handleExportSvg}
            title="导出高清 SVG 矢量脑图"
          >
            <Download className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Main Interactive Mind Map Workspace + Optional Right Inspector */}
      <div className="relative flex min-h-0 flex-1 gap-3">
        <div className="relative min-w-0 flex-1">
          {loadingOverview && !overview ? (
            <div className="flex h-full items-center justify-center rounded-xl border border-border bg-card text-xs text-muted-foreground">
              正在构建项目状态脑图...
            </div>
          ) : (
            <MindMapCanvas
              ref={canvasRef}
              layout={layout}
              selectedNodeId={selectedNodeId}
              highlightedIds={highlightedSet}
              fitTriggerKey={fitTriggerKey}
              onSelectNode={(item) => setSelectedNodeId(item.node.id)}
              onToggleCollapse={handleToggleCollapse}
            />
          )}
        </div>

        {/* Right Node Inspector Panel */}
        {selectedLayoutNode && (
          <aside
            className={cn(
              'flex shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm transition-[width] duration-200',
              selectedCase ? 'w-[410px] xl:w-[450px]' : 'w-80',
            )}
          >
            <div className="flex items-start justify-between gap-2 border-b border-border px-4 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-[10px] font-medium',
                      TONE_BADGE_MAP[selectedLayoutNode.node.tone].className,
                    )}
                  >
                    {selectedLayoutNode.node.meta?.badgeText ||
                      TONE_BADGE_MAP[selectedLayoutNode.node.tone].label}
                  </Badge>
                  {selectedLayoutNode.node.meta?.code && (
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {selectedLayoutNode.node.meta.code}
                    </Badge>
                  )}
                </div>
                <h2 className="mt-1.5 text-sm font-semibold leading-snug">
                  {selectedLayoutNode.node.title}
                </h2>
                {selectedLayoutNode.node.subtitle && (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {selectedLayoutNode.node.subtitle}
                  </p>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 shrink-0 text-muted-foreground"
                title="关闭详情面板"
                onClick={() => setSelectedNodeId(null)}
              >
                <PanelRightClose className="size-4" />
              </Button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
              {/* Case Execution Action GIF Replay Player */}
              {selectedCase && (
                <MindMapCaseReplayPanel
                  testCase={selectedCase}
                  onOpenEvidenceDrawer={(rid) => setEvidenceResultId(rid)}
                />
              )}

              {/* Progress Bar */}
              {typeof selectedLayoutNode.node.meta?.progress === 'number' && (
                <div className="space-y-1.5 rounded-lg border border-border/80 bg-muted/30 p-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground">完成 / 通过进度</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {selectedLayoutNode.node.meta.progress}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{
                        width: `${Math.min(100, Math.max(0, selectedLayoutNode.node.meta.progress))}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Description */}
              {selectedLayoutNode.node.meta?.description && (
                <div className="space-y-1">
                  <div className="text-[11px] font-medium text-muted-foreground">状态说明</div>
                  <p className="rounded-lg bg-muted/40 p-2.5 leading-relaxed text-foreground/90">
                    {selectedLayoutNode.node.meta.description}
                  </p>
                </div>
              )}

              {/* Structured Fields */}
              {selectedLayoutNode.node.meta?.fields &&
                selectedLayoutNode.node.meta.fields.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-muted-foreground">关键指标</div>
                    <div className="divide-y divide-border/70 rounded-lg border border-border/80 bg-background/40">
                      {selectedLayoutNode.node.meta.fields.map((field) => (
                        <div
                          key={field.label}
                          className="flex items-start justify-between gap-3 px-3 py-2"
                        >
                          <span className="shrink-0 text-muted-foreground">{field.label}</span>
                          <span className="text-right font-medium text-foreground break-all">
                            {field.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Child Nodes Preview */}
              {selectedLayoutNode.node.children && selectedLayoutNode.node.children.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      下级节点 ({selectedLayoutNode.node.children.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleCollapse(selectedLayoutNode.node.id)}
                      className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                    >
                      {selectedLayoutNode.collapsed ? '在脑图中展开' : '在脑图中折叠'}
                    </button>
                  </div>
                  <div className="space-y-1">
                    {selectedLayoutNode.node.children.slice(0, 16).map((child) => (
                      <button
                        key={child.id}
                        type="button"
                        onClick={() => {
                          if (selectedLayoutNode.collapsed) {
                            handleToggleCollapse(selectedLayoutNode.node.id);
                          }
                          setSelectedNodeId(child.id);
                          setTimeout(() => canvasRef.current?.focusNode(child.id), 40);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/20 px-2.5 py-1.5 text-left transition-colors hover:bg-accent cursor-pointer"
                      >
                        <span className="truncate font-medium">{child.title}</span>
                        <div className="flex shrink-0 items-center gap-1">
                          {child.meta?.hasVisualEvidence && (
                            <span className="rounded bg-violet-500/15 px-1 py-0.5 font-mono text-[9px] font-semibold text-violet-600 dark:text-violet-300">
                              GIF
                            </span>
                          )}
                          {child.countBadge && (
                            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                              {child.countBadge}
                            </span>
                          )}
                        </div>
                      </button>
                    ))}
                    {selectedLayoutNode.node.children.length > 16 && (
                      <div className="pt-1 text-center text-[11px] text-muted-foreground">
                        其余 {selectedLayoutNode.node.children.length - 16} 项请在画布中展开浏览
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Footer Quick Navigation Actions */}
            <div className="flex flex-col gap-2 border-t border-border bg-muted/20 p-3">
              {selectedLayoutNode.node.meta?.switchVersionName &&
                selectedLayoutNode.node.meta.switchVersionName !== versionName && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full justify-center text-xs"
                    onClick={() => {
                      const targetVer = selectedLayoutNode.node.meta?.switchVersionName;
                      if (targetVer) {
                        setVersionName(targetVer);
                        setPerspective('panorama');
                      }
                    }}
                  >
                    <GitBranch className="size-3.5" />
                    切换到 {selectedLayoutNode.node.meta.switchVersionName} 全景脑图
                  </Button>
                )}

              {selectedLayoutNode.node.meta?.targetPath && (
                <Button
                  size="sm"
                  className="w-full justify-center text-xs"
                  onClick={() => handleJumpToTarget(selectedLayoutNode.node)}
                >
                  <span>{selectedLayoutNode.node.meta.targetLabel || '前往详情页面'}</span>
                  <ArrowRight className="size-3.5" />
                </Button>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Full Evidence Chain Drawer when drilling deeper from a Mind Map test case */}
      <EvidenceDrawer
        resultId={evidenceResultId}
        onClose={() => setEvidenceResultId(null)}
      />
    </div>
  );
}
