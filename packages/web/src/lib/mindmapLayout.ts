export type MindMapStatusTone =
  | 'success'
  | 'progress'
  | 'warning'
  | 'danger'
  | 'neutral'
  | 'brand';

export type MindMapNodeKind =
  | 'root'
  | 'group'
  | 'domain'
  | 'stage'
  | 'module'
  | 'task'
  | 'decision'
  | 'action'
  | 'gate_check'
  | 'case'
  | 'version'
  | 'info';

export type MindMapLayoutMode = 'balanced' | 'right';
export type MindMapSide = 'center' | 'left' | 'right';

export interface MindMapDetailField {
  label: string;
  value: string;
}

export interface MindMapNodeMeta {
  code?: string;
  badgeText?: string;
  progress?: number; // 0..100
  description?: string;
  fields?: MindMapDetailField[];
  targetPath?: string;
  targetLabel?: string;
  switchVersionName?: string;
  isRisk?: boolean;
  isCurrent?: boolean;
  defaultCollapsed?: boolean;
  /** Preferred side when layoutMode === 'balanced' (applied on depth 1 nodes) */
  preferredSide?: 'left' | 'right';
  /** Test case drill-down metadata for inline Action GIF Replay inspector */
  caseKey?: string;
  lastResultId?: number | null;
  artifactCount?: number;
  hasVisualEvidence?: boolean;
}

export interface MindMapTreeNode {
  id: string;
  kind: MindMapNodeKind;
  title: string;
  subtitle?: string;
  tone: MindMapStatusTone;
  countBadge?: string;
  meta?: MindMapNodeMeta;
  children?: MindMapTreeNode[];
}

export interface LayoutedMindMapNode {
  node: MindMapTreeNode;
  depth: number;
  side: MindMapSide;
  x: number; // left coordinate of card
  y: number; // top coordinate of card
  width: number;
  height: number;
  cx: number;
  cy: number;
  parentId: string | null;
  collapsed: boolean;
  totalChildren: number;
  hiddenChildrenCount: number;
}

export interface LayoutedMindMapEdge {
  id: string;
  fromId: string;
  toId: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  side: MindMapSide;
  tone: MindMapStatusTone;
}

export interface MindMapLayoutResult {
  nodes: LayoutedMindMapNode[];
  edges: LayoutedMindMapEdge[];
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
  parentMap: Record<string, string | null>;
}

const H_GAP = 52;
const V_GAP = 12;

function getNodeDimensions(node: MindMapTreeNode, depth: number): { width: number; height: number } {
  if (depth === 0) {
    return { width: 270, height: 96 };
  }
  if (depth === 1) {
    return { width: 224, height: 68 };
  }
  if (node.kind === 'module' || node.kind === 'stage' || node.kind === 'version') {
    return { width: 228, height: 62 };
  }
  if (node.kind === 'group') {
    return { width: 204, height: 52 };
  }
  return { width: 236, height: 54 };
}

interface InternalMeasured {
  node: MindMapTreeNode;
  depth: number;
  width: number;
  height: number;
  collapsed: boolean;
  visibleChildren: InternalMeasured[];
  subtreeHeight: number;
  totalChildren: number;
}

function measureTree(
  node: MindMapTreeNode,
  depth: number,
  collapsedIds: Set<string>,
): InternalMeasured {
  const { width, height } = getNodeDimensions(node, depth);
  const rawChildren = node.children ?? [];
  const collapsed = rawChildren.length > 0 && collapsedIds.has(node.id);
  const visibleChildren = collapsed
    ? []
    : rawChildren.map((child) => measureTree(child, depth + 1, collapsedIds));

  let childrenHeight = 0;
  if (visibleChildren.length > 0) {
    childrenHeight =
      visibleChildren.reduce((sum, c) => sum + c.subtreeHeight, 0) +
      V_GAP * (visibleChildren.length - 1);
  }

  return {
    node,
    depth,
    width,
    height,
    collapsed,
    visibleChildren,
    subtreeHeight: Math.max(height, childrenHeight),
    totalChildren: rawChildren.length,
  };
}

function layoutSideBranch(
  branch: InternalMeasured,
  side: 'left' | 'right',
  anchorX: number,
  topY: number,
  parentId: string,
  parentAnchorX: number,
  parentAnchorY: number,
  nodes: LayoutedMindMapNode[],
  edges: LayoutedMindMapEdge[],
  parentMap: Record<string, string | null>,
) {
  const cy = topY + branch.subtreeHeight / 2;
  const y = cy - branch.height / 2;
  const x = side === 'right' ? anchorX : anchorX - branch.width;

  nodes.push({
    node: branch.node,
    depth: branch.depth,
    side,
    x,
    y,
    width: branch.width,
    height: branch.height,
    cx: x + branch.width / 2,
    cy,
    parentId,
    collapsed: branch.collapsed,
    totalChildren: branch.totalChildren,
    hiddenChildrenCount: branch.collapsed ? branch.totalChildren : 0,
  });
  parentMap[branch.node.id] = parentId;

  const toX = side === 'right' ? x : x + branch.width;
  edges.push({
    id: `${parentId}->${branch.node.id}`,
    fromId: parentId,
    toId: branch.node.id,
    fromX: parentAnchorX,
    fromY: parentAnchorY,
    toX,
    toY: cy,
    side,
    tone: branch.node.tone,
  });

  if (branch.visibleChildren.length === 0) return;

  const totalChildrenHeight =
    branch.visibleChildren.reduce((sum, c) => sum + c.subtreeHeight, 0) +
    V_GAP * (branch.visibleChildren.length - 1);

  let childTop = cy - totalChildrenHeight / 2;
  const childAnchorX = side === 'right' ? x + branch.width + H_GAP : x - H_GAP;
  const nextParentAnchorX = side === 'right' ? x + branch.width : x;

  for (const child of branch.visibleChildren) {
    layoutSideBranch(
      child,
      side,
      childAnchorX,
      childTop,
      branch.node.id,
      nextParentAnchorX,
      cy,
      nodes,
      edges,
      parentMap,
    );
    childTop += child.subtreeHeight + V_GAP;
  }
}

export function layoutMindMap(
  root: MindMapTreeNode,
  collapsedIds: Set<string>,
  mode: MindMapLayoutMode,
): MindMapLayoutResult {
  const rootDims = getNodeDimensions(root, 0);
  const rawChildren = root.children ?? [];
  const rootCollapsed = rawChildren.length > 0 && collapsedIds.has(root.id);

  const nodes: LayoutedMindMapNode[] = [];
  const edges: LayoutedMindMapEdge[] = [];
  const parentMap: Record<string, string | null> = { [root.id]: null };

  const rootX = -rootDims.width / 2;
  const rootY = -rootDims.height / 2;
  const rootCy = 0;

  nodes.push({
    node: root,
    depth: 0,
    side: 'center',
    x: rootX,
    y: rootY,
    width: rootDims.width,
    height: rootDims.height,
    cx: 0,
    cy: rootCy,
    parentId: null,
    collapsed: rootCollapsed,
    totalChildren: rawChildren.length,
    hiddenChildrenCount: rootCollapsed ? rawChildren.length : 0,
  });

  if (!rootCollapsed && rawChildren.length > 0) {
    const measuredChildren = rawChildren.map((child) => measureTree(child, 1, collapsedIds));

    let leftBranches: InternalMeasured[] = [];
    let rightBranches: InternalMeasured[] = [];

    if (mode === 'right') {
      rightBranches = measuredChildren;
    } else {
      // Respect preferredSide if specified; otherwise balance by subtreeHeight
      const unspecified: InternalMeasured[] = [];
      for (const child of measuredChildren) {
        if (child.node.meta?.preferredSide === 'left') {
          leftBranches.push(child);
        } else if (child.node.meta?.preferredSide === 'right') {
          rightBranches.push(child);
        } else {
          unspecified.push(child);
        }
      }
      let leftH = leftBranches.reduce((s, b) => s + b.subtreeHeight + V_GAP, 0);
      let rightH = rightBranches.reduce((s, b) => s + b.subtreeHeight + V_GAP, 0);
      for (const child of unspecified) {
        if (rightH <= leftH) {
          rightBranches.push(child);
          rightH += child.subtreeHeight + V_GAP;
        } else {
          leftBranches.push(child);
          leftH += child.subtreeHeight + V_GAP;
        }
      }
    }

    const layoutGroup = (branches: InternalMeasured[], side: 'left' | 'right') => {
      if (branches.length === 0) return;
      const groupGap = V_GAP + 10;
      const totalH =
        branches.reduce((sum, b) => sum + b.subtreeHeight, 0) + groupGap * (branches.length - 1);
      let cursorY = rootCy - totalH / 2;
      const anchorX = side === 'right' ? rootX + rootDims.width + H_GAP : rootX - H_GAP;
      const rootEdgeX = side === 'right' ? rootX + rootDims.width : rootX;

      for (const branch of branches) {
        layoutSideBranch(
          branch,
          side,
          anchorX,
          cursorY,
          root.id,
          rootEdgeX,
          rootCy,
          nodes,
          edges,
          parentMap,
        );
        cursorY += branch.subtreeHeight + groupGap;
      }
    };

    layoutGroup(leftBranches, 'left');
    layoutGroup(rightBranches, 'right');
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.x + n.width > maxX) maxX = n.x + n.width;
    if (n.y + n.height > maxY) maxY = n.y + n.height;
  }

  const pad = 42;
  minX -= pad;
  minY -= pad;
  maxX += pad;
  maxY += pad;

  return {
    nodes,
    edges,
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    },
    parentMap,
  };
}

export function collectDefaultCollapsedIds(root: MindMapTreeNode): Set<string> {
  const result = new Set<string>();
  const walk = (node: MindMapTreeNode) => {
    if (node.meta?.defaultCollapsed && node.children && node.children.length > 0) {
      result.add(node.id);
    }
    for (const c of node.children ?? []) {
      walk(c);
    }
  };
  walk(root);
  return result;
}

export function collectIdsByMaxDepth(root: MindMapTreeNode, maxExpandedDepth: number): Set<string> {
  const result = new Set<string>();
  const walk = (node: MindMapTreeNode, depth: number) => {
    if (depth >= maxExpandedDepth && node.children && node.children.length > 0) {
      result.add(node.id);
    }
    for (const c of node.children ?? []) {
      walk(c, depth + 1);
    }
  };
  walk(root, 0);
  return result;
}

export function findAncestorIds(nodeId: string, parentMap: Record<string, string | null>): Set<string> {
  const set = new Set<string>();
  let cur: string | null | undefined = nodeId;
  while (cur) {
    set.add(cur);
    cur = parentMap[cur];
  }
  return set;
}

export function searchMindMapNodes(root: MindMapTreeNode, query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const matches: string[] = [];
  const walk = (node: MindMapTreeNode) => {
    const haystack = [
      node.title,
      node.subtitle ?? '',
      node.meta?.code ?? '',
      node.meta?.badgeText ?? '',
      node.meta?.description ?? '',
    ]
      .join(' ')
      .toLowerCase();
    if (haystack.includes(q)) {
      matches.push(node.id);
    }
    for (const c of node.children ?? []) {
      walk(c);
    }
  };
  walk(root);
  return matches;
}

export function findPathToNode(root: MindMapTreeNode, targetId: string): string[] | null {
  if (root.id === targetId) return [root.id];
  for (const child of root.children ?? []) {
    const sub = findPathToNode(child, targetId);
    if (sub) return [root.id, ...sub];
  }
  return null;
}

export function filterTreeToRiskBranches(root: MindMapTreeNode): MindMapTreeNode {
  const filterChildren = (node: MindMapTreeNode): MindMapTreeNode | null => {
    const keptChildren = (node.children ?? [])
      .map(filterChildren)
      .filter((n): n is MindMapTreeNode => n !== null);
    const isSelfRisk = Boolean(node.meta?.isRisk || node.tone === 'danger' || node.tone === 'warning');
    if (isSelfRisk || keptChildren.length > 0) {
      return {
        ...node,
        meta: { ...node.meta, defaultCollapsed: false },
        children: keptChildren.length > 0 ? keptChildren : node.children,
      };
    }
    return null;
  };

  const keptRootChildren = (root.children ?? [])
    .map(filterChildren)
    .filter((n): n is MindMapTreeNode => n !== null);

  if (keptRootChildren.length === 0) {
    return {
      ...root,
      children: [
        {
          id: `${root.id}:all-clear`,
          kind: 'info',
          title: '当前无风险或阻塞项',
          subtitle: '全部阶段、任务、决策与测试门禁均状态健康',
          tone: 'success',
          meta: {
            preferredSide: 'right',
            description: '切换到「全量状态」可查看项目完整脑图结构。',
          },
        },
      ],
    };
  }

  return {
    ...root,
    children: keptRootChildren,
  };
}

export function exportMindMapToMarkdown(root: MindMapTreeNode): string {
  const lines: string[] = [];
  const walk = (node: MindMapTreeNode, depth: number) => {
    const badge = node.countBadge ? ` [${node.countBadge}]` : '';
    const sub = node.subtitle ? ` — ${node.subtitle}` : '';
    if (depth === 0) {
      lines.push(`# ${node.title}${badge}${sub}`);
    } else if (depth === 1) {
      lines.push(`\n## ${node.title}${badge}${sub}`);
    } else {
      const indent = '  '.repeat(depth - 2);
      lines.push(`${indent}- **${node.title}**${badge}${sub}`);
    }
    for (const c of node.children ?? []) {
      walk(c, depth + 1);
    }
  };
  walk(root, 0);
  return lines.join('\n') + '\n';
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1)}…`;
}

const SVG_TONE_COLORS: Record<
  MindMapStatusTone,
  { stroke: string; fill: string; accent: string; text: string; sub: string }
> = {
  brand: {
    stroke: '#1e293b',
    fill: '#0f172a',
    accent: '#38bdf8',
    text: '#f8fafc',
    sub: '#cbd5e1',
  },
  success: {
    stroke: '#10b981',
    fill: '#ffffff',
    accent: '#10b981',
    text: '#0f172a',
    sub: '#64748b',
  },
  progress: {
    stroke: '#0ea5e9',
    fill: '#ffffff',
    accent: '#0ea5e9',
    text: '#0f172a',
    sub: '#64748b',
  },
  warning: {
    stroke: '#f59e0b',
    fill: '#ffffff',
    accent: '#f59e0b',
    text: '#0f172a',
    sub: '#64748b',
  },
  danger: {
    stroke: '#f43f5e',
    fill: '#ffffff',
    accent: '#f43f5e',
    text: '#0f172a',
    sub: '#64748b',
  },
  neutral: {
    stroke: '#94a3b8',
    fill: '#ffffff',
    accent: '#94a3b8',
    text: '#0f172a',
    sub: '#64748b',
  },
};

export function exportMindMapToSvg(layout: MindMapLayoutResult): string {
  const { bounds, edges, nodes } = layout;
  const edgeSvg = edges
    .map((e) => {
      const dx = Math.abs(e.toX - e.fromX) * 0.55;
      const c1x = e.side === 'right' ? e.fromX + dx : e.fromX - dx;
      const c2x = e.side === 'right' ? e.toX - dx : e.toX + dx;
      const color = SVG_TONE_COLORS[e.tone].accent;
      return `<path d="M ${e.fromX} ${e.fromY} C ${c1x} ${e.fromY}, ${c2x} ${e.toY}, ${e.toX} ${e.toY}" fill="none" stroke="${color}" stroke-opacity="0.48" stroke-width="2" />`;
    })
    .join('\n  ');

  const nodeSvg = nodes
    .map((item) => {
      const palette = SVG_TONE_COLORS[item.node.tone];
      const isRoot = item.depth === 0;
      const rx = isRoot ? 14 : 10;
      const titleY = item.y + (item.node.subtitle ? item.height * 0.44 : item.height * 0.56);
      const subY = item.y + item.height * 0.74;
      const titleText = escapeXml(truncateText(item.node.title, isRoot ? 20 : 22));
      const subText = item.node.subtitle
        ? escapeXml(truncateText(item.node.subtitle, isRoot ? 28 : 26))
        : '';
      const badge = item.node.countBadge ? escapeXml(item.node.countBadge) : '';
      return `
  <g>
    <rect x="${item.x}" y="${item.y}" width="${item.width}" height="${item.height}" rx="${rx}" fill="${palette.fill}" stroke="${palette.stroke}" stroke-width="${isRoot ? 2 : 1.5}" />
    ${!isRoot ? `<rect x="${item.x}" y="${item.y + 8}" width="4" height="${item.height - 16}" rx="2" fill="${palette.accent}" />` : ''}
    <text x="${item.x + 14}" y="${titleY}" font-family="Inter, PingFang SC, Microsoft YaHei, sans-serif" font-size="${isRoot ? 14 : 12}" font-weight="600" fill="${palette.text}">${titleText}</text>
    ${subText ? `<text x="${item.x + 14}" y="${subY}" font-family="Inter, PingFang SC, Microsoft YaHei, sans-serif" font-size="10.5" fill="${palette.sub}">${subText}</text>` : ''}
    ${badge ? `<text x="${item.x + item.width - 10}" y="${titleY}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="10" font-weight="600" fill="${palette.accent}">${badge}</text>` : ''}
  </g>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${bounds.minX} ${bounds.minY} ${bounds.width} ${bounds.height}" width="${Math.round(bounds.width)}" height="${Math.round(bounds.height)}">
  <rect x="${bounds.minX}" y="${bounds.minY}" width="${bounds.width}" height="${bounds.height}" fill="#f8fafc" />
  ${edgeSvg}
  ${nodeSvg}
</svg>`;
}
