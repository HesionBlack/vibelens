import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  Compass,
  FileCheck2,
  Film,
  FolderKanban,
  GitBranch,
  Info,
  Layers,
  ListChecks,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  findAncestorIds,
  type LayoutedMindMapNode,
  type MindMapLayoutResult,
  type MindMapNodeKind,
  type MindMapStatusTone,
} from '@/lib/mindmapLayout';

export interface MindMapCanvasHandle {
  fitToView: () => void;
  focusNode: (nodeId: string) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
}

interface MindMapCanvasProps {
  layout: MindMapLayoutResult;
  selectedNodeId: string | null;
  highlightedIds?: Set<string>;
  fitTriggerKey: string;
  onSelectNode: (node: LayoutedMindMapNode) => void;
  onToggleCollapse: (nodeId: string) => void;
}

const TONE_STYLES: Record<
  MindMapStatusTone,
  {
    edge: string;
    bar: string;
    dot: string;
    badge: string;
    borderHover: string;
  }
> = {
  brand: {
    edge: '#6366f1',
    bar: 'bg-primary',
    dot: 'bg-sky-400',
    badge: 'bg-primary-foreground/15 text-primary-foreground',
    borderHover: 'hover:border-primary/80',
  },
  success: {
    edge: '#10b981',
    bar: 'bg-emerald-500',
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    borderHover: 'hover:border-emerald-500/60',
  },
  progress: {
    edge: '#0ea5e9',
    bar: 'bg-sky-500',
    dot: 'bg-sky-500',
    badge: 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
    borderHover: 'hover:border-sky-500/60',
  },
  warning: {
    edge: '#f59e0b',
    bar: 'bg-amber-500',
    dot: 'bg-amber-500',
    badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    borderHover: 'hover:border-amber-500/60',
  },
  danger: {
    edge: '#f43f5e',
    bar: 'bg-rose-500',
    dot: 'bg-rose-500',
    badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
    borderHover: 'hover:border-rose-500/60',
  },
  neutral: {
    edge: '#94a3b8',
    bar: 'bg-slate-400 dark:bg-slate-500',
    dot: 'bg-slate-400',
    badge: 'bg-muted text-muted-foreground',
    borderHover: 'hover:border-slate-400/70',
  },
};

function NodeKindIcon({ kind, className }: { kind: MindMapNodeKind; className?: string }) {
  switch (kind) {
    case 'root':
      return <Sparkles className={className} />;
    case 'domain':
      return <Boxes className={className} />;
    case 'stage':
      return <Compass className={className} />;
    case 'module':
      return <Layers className={className} />;
    case 'task':
      return <FolderKanban className={className} />;
    case 'decision':
      return <Scale className={className} />;
    case 'action':
      return <AlertTriangle className={className} />;
    case 'gate_check':
      return <ShieldCheck className={className} />;
    case 'case':
      return <ListChecks className={className} />;
    case 'version':
      return <GitBranch className={className} />;
    case 'group':
      return <FileCheck2 className={className} />;
    default:
      return <Info className={className} />;
  }
}

const MIN_SCALE = 0.25;
const MAX_SCALE = 2.0;

export const MindMapCanvas = forwardRef<MindMapCanvasHandle, MindMapCanvasProps>(
  function MindMapCanvas(
    { layout, selectedNodeId, highlightedIds, fitTriggerKey, onSelectNode, onToggleCollapse },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const layoutRef = useRef(layout);
    layoutRef.current = layout;
    const [transform, setTransform] = useState({ x: 0, y: 0, scale: 0.9 });
    const [isDragging, setIsDragging] = useState(false);
    const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

    const dragStateRef = useRef<{
      active: boolean;
      captured: boolean;
      pointerId: number;
      startX: number;
      startY: number;
      originX: number;
      originY: number;
      moved: boolean;
    }>({
      active: false,
      captured: false,
      pointerId: -1,
      startX: 0,
      startY: 0,
      originX: 0,
      originY: 0,
      moved: false,
    });

    const fitToView = useCallback(() => {
      const el = containerRef.current;
      if (!el) return;
      const vw = el.clientWidth;
      const vh = el.clientHeight;
      if (vw <= 0 || vh <= 0) return;

      const { bounds } = layoutRef.current;
      const scaleX = vw / bounds.width;
      const scaleY = vh / bounds.height;
      const nextScale = Math.min(1.05, Math.max(0.32, Math.min(scaleX, scaleY) * 0.96));
      const boundsCx = bounds.minX + bounds.width / 2;
      const boundsCy = bounds.minY + bounds.height / 2;

      setTransform({
        x: vw / 2 - boundsCx * nextScale,
        y: vh / 2 - boundsCy * nextScale,
        scale: nextScale,
      });
    }, []);

    const focusNode = useCallback(
      (nodeId: string) => {
        const el = containerRef.current;
        if (!el) return;
        const target = layout.nodes.find((n) => n.node.id === nodeId);
        if (!target) return;
        const vw = el.clientWidth;
        const vh = el.clientHeight;
        setTransform((prev) => {
          const nextScale = Math.max(prev.scale, 0.92);
          return {
            x: vw / 2 - target.cx * nextScale,
            y: vh / 2 - target.cy * nextScale,
            scale: nextScale,
          };
        });
      },
      [layout.nodes],
    );

    const zoomAroundCenter = useCallback((factor: number) => {
      const el = containerRef.current;
      if (!el) return;
      const cx = el.clientWidth / 2;
      const cy = el.clientHeight / 2;
      setTransform((prev) => {
        const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, prev.scale * factor));
        const ratio = nextScale / prev.scale;
        return {
          x: cx - (cx - prev.x) * ratio,
          y: cy - (cy - prev.y) * ratio,
          scale: nextScale,
        };
      });
    }, []);

    const resetZoom = useCallback(() => {
      const el = containerRef.current;
      if (!el) return;
      const vw = el.clientWidth;
      const vh = el.clientHeight;
      const { bounds } = layout;
      const boundsCx = bounds.minX + bounds.width / 2;
      const boundsCy = bounds.minY + bounds.height / 2;
      setTransform({
        x: vw / 2 - boundsCx,
        y: vh / 2 - boundsCy,
        scale: 1,
      });
    }, [layout]);

    useImperativeHandle(
      ref,
      () => ({
        fitToView,
        focusNode,
        zoomIn: () => zoomAroundCenter(1.2),
        zoomOut: () => zoomAroundCenter(1 / 1.2),
        resetZoom,
      }),
      [fitToView, focusNode, zoomAroundCenter, resetZoom],
    );

    // Re-fit when perspective / layout mode / project / version changes
    useEffect(() => {
      const timer = requestAnimationFrame(() => {
        fitToView();
      });
      return () => cancelAnimationFrame(timer);
      // Intentionally triggered by fitTriggerKey rather than every collapse toggle
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fitTriggerKey]);

    // Non-passive wheel zoom centered around pointer
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;

        setTransform((prev) => {
          const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, prev.scale * factor));
          const ratio = nextScale / prev.scale;
          return {
            x: px - (px - prev.x) * ratio,
            y: py - (py - prev.y) * ratio,
            scale: nextScale,
          };
        });
      };
      el.addEventListener('wheel', onWheel, { passive: false });
      return () => el.removeEventListener('wheel', onWheel);
    }, []);

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      // Ignore clicks on buttons/controls inside canvas
      const target = e.target as HTMLElement;
      if (target.closest('[data-mm-control="true"]')) return;

      dragStateRef.current = {
        active: true,
        captured: false,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originX: transform.x,
        originY: transform.y,
        moved: false,
      };
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragStateRef.current.active) return;
      const dx = e.clientX - dragStateRef.current.startX;
      const dy = e.clientY - dragStateRef.current.startY;
      if (!dragStateRef.current.moved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
        dragStateRef.current.moved = true;
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture(dragStateRef.current.pointerId);
          dragStateRef.current.captured = true;
        } catch {
          // ignore if capture is unavailable
        }
      }
      if (dragStateRef.current.moved) {
        setTransform((prev) => ({
          ...prev,
          x: dragStateRef.current.originX + dx,
          y: dragStateRef.current.originY + dy,
        }));
      }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragStateRef.current.active) return;
      const wasCaptured = dragStateRef.current.captured;
      dragStateRef.current.active = false;
      dragStateRef.current.captured = false;
      setIsDragging(false);
      if (wasCaptured) {
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          // ignore if pointer capture already released
        }
      }
    };

    const activePathIds = useMemo(() => {
      const targetId = hoveredNodeId || selectedNodeId;
      if (!targetId) return new Set<string>();
      return findAncestorIds(targetId, layout.parentMap);
    }, [hoveredNodeId, selectedNodeId, layout.parentMap]);

    return (
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={cn(
          'relative h-full w-full overflow-hidden rounded-xl border border-border bg-muted/25 select-none',
          isDragging ? 'cursor-grabbing' : 'cursor-grab',
        )}
        style={{
          backgroundImage:
            'radial-gradient(circle, color-mix(in oklab, var(--foreground) 14%, transparent) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
          backgroundPosition: `${transform.x % 20}px ${transform.y % 20}px`,
        }}
      >
        {/* World Transform Layer */}
        <div
          className="absolute left-0 top-0 will-change-transform"
          style={{
            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
            transformOrigin: '0 0',
          }}
        >
          {/* Bezier Edges Layer */}
          <svg
            width={1}
            height={1}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              overflow: 'visible',
              pointerEvents: 'none',
            }}
          >
            {layout.edges.map((edge) => {
              const dx = Math.abs(edge.toX - edge.fromX) * 0.54;
              const c1x = edge.side === 'right' ? edge.fromX + dx : edge.fromX - dx;
              const c2x = edge.side === 'right' ? edge.toX - dx : edge.toX + dx;
              const d = `M ${edge.fromX} ${edge.fromY} C ${c1x} ${edge.fromY}, ${c2x} ${edge.toY}, ${edge.toX} ${edge.toY}`;
              const isActivePath =
                activePathIds.has(edge.fromId) && activePathIds.has(edge.toId);
              const strokeColor = TONE_STYLES[edge.tone].edge;

              return (
                <path
                  key={edge.id}
                  d={d}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isActivePath ? 2.6 : 1.75}
                  strokeOpacity={isActivePath ? 0.92 : 0.42}
                  strokeLinecap="round"
                  className="transition-[stroke-opacity,stroke-width] duration-150"
                />
              );
            })}
          </svg>

          {/* Interactive HTML Nodes Layer */}
          {layout.nodes.map((item) => {
            const { node, depth, side } = item;
            const isRoot = depth === 0;
            const isSelected = selectedNodeId === node.id;
            const isMatch = Boolean(highlightedIds && highlightedIds.has(node.id));
            const isOnActivePath = activePathIds.has(node.id);
            const toneStyle = TONE_STYLES[node.tone];
            const hasChildren = item.totalChildren > 0;
            const toggleOnLeft = side === 'left';

            return (
              <div
                key={node.id}
                style={{
                  position: 'absolute',
                  left: item.x,
                  top: item.y,
                  width: item.width,
                  height: item.height,
                }}
                onMouseEnter={() => setHoveredNodeId(node.id)}
                onMouseLeave={() => setHoveredNodeId((prev) => (prev === node.id ? null : prev))}
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (dragStateRef.current.moved) return;
                    onSelectNode(item);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (hasChildren) onToggleCollapse(node.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectNode(item);
                    }
                  }}
                  className={cn(
                    'group relative flex h-full w-full flex-col justify-center overflow-hidden rounded-xl border px-3 py-2 text-left transition-all duration-150 cursor-pointer',
                    isRoot
                      ? 'border-primary bg-primary text-primary-foreground shadow-lg ring-4 ring-primary/15'
                      : 'border-border bg-card text-card-foreground shadow-xs hover:shadow-md',
                    !isRoot && toneStyle.borderHover,
                    isSelected && !isRoot && 'border-primary ring-2 ring-primary/30 shadow-md',
                    isSelected && isRoot && 'ring-4 ring-sky-400/50',
                    isMatch && 'ring-2 ring-amber-500 border-amber-500 shadow-md',
                    !isSelected && !isMatch && isOnActivePath && !isRoot && 'border-foreground/30',
                  )}
                >
                  {/* Semantic Left Accent Bar for non-root nodes */}
                  {!isRoot && (
                    <span
                      className={cn(
                        'absolute left-0 top-2 bottom-2 w-1 rounded-r-full',
                        toneStyle.bar,
                      )}
                    />
                  )}

                  {/* Top Row: Icon + Title + Badge */}
                  <div className={cn('flex items-center gap-1.5 min-w-0', !isRoot && 'pl-1.5')}>
                    <span
                      className={cn(
                        'flex shrink-0 items-center justify-center rounded-md',
                        isRoot
                          ? 'size-6 bg-primary-foreground/15 text-primary-foreground'
                          : 'size-5 bg-muted/80 text-muted-foreground',
                      )}
                    >
                      <NodeKindIcon kind={node.kind} className={isRoot ? 'size-3.5' : 'size-3'} />
                    </span>

                    <span
                      className={cn(
                        'truncate font-semibold tracking-tight flex-1',
                        isRoot ? 'text-sm' : depth === 1 ? 'text-[13px]' : 'text-xs',
                      )}
                      title={node.title}
                    >
                      {node.title}
                    </span>

                    {node.meta?.isCurrent && (
                      <span
                        className="size-2 shrink-0 rounded-full bg-sky-500 animate-pulse"
                        title="当前所处位置"
                      />
                    )}

                    {node.meta?.hasVisualEvidence && (
                      <span
                        className="inline-flex shrink-0 items-center gap-0.5 rounded bg-violet-500/15 px-1 py-0.5 font-mono text-[9px] font-semibold text-violet-700 dark:text-violet-300 leading-none"
                        title="含实测画面，点击以 GIF 动图回放测试动作"
                      >
                        <Film className="size-2.5" />
                        GIF
                      </span>
                    )}

                    {node.countBadge && (
                      <span
                        className={cn(
                          'shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none',
                          toneStyle.badge,
                        )}
                      >
                        {node.countBadge}
                      </span>
                    )}
                  </div>

                  {/* Subtitle */}
                  {node.subtitle && (
                    <div
                      className={cn(
                        'mt-1 truncate text-[11px] leading-tight',
                        !isRoot && 'pl-1.5',
                        isRoot ? 'text-primary-foreground/75' : 'text-muted-foreground',
                      )}
                      title={node.subtitle}
                    >
                      {node.subtitle}
                    </div>
                  )}

                  {/* Mini Progress Bar for root / depth-1 / modules / stages */}
                  {typeof node.meta?.progress === 'number' && (isRoot || depth <= 2) && (
                    <div
                      className={cn(
                        'mt-1.5 h-1 w-full overflow-hidden rounded-full',
                        !isRoot && 'ml-1.5 w-[calc(100%-0.375rem)]',
                        isRoot ? 'bg-primary-foreground/20' : 'bg-muted',
                      )}
                    >
                      <div
                        className={cn(
                          'h-full rounded-full transition-all',
                          isRoot ? 'bg-emerald-400' : toneStyle.bar,
                        )}
                        style={{ width: `${Math.min(100, Math.max(0, node.meta.progress))}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Expand / Collapse Toggle Pill */}
                {hasChildren && !isRoot && (
                  <button
                    type="button"
                    data-mm-control="true"
                    title={
                      item.collapsed
                        ? `展开 ${item.hiddenChildrenCount} 个子节点`
                        : '折叠该分支'
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleCollapse(node.id);
                    }}
                    className={cn(
                      'absolute top-1/2 -translate-y-1/2 z-10 flex h-5 min-w-5 items-center justify-center rounded-full border border-border bg-card px-1 font-mono text-[10px] font-semibold shadow-xs transition-all cursor-pointer',
                      toggleOnLeft ? '-left-3' : '-right-3',
                      item.collapsed
                        ? 'border-primary/50 bg-primary text-primary-foreground hover:scale-110'
                        : 'text-muted-foreground hover:border-foreground/40 hover:text-foreground hover:scale-110',
                    )}
                  >
                    {item.collapsed ? (
                      <span className="flex items-center gap-0.5">
                        <Plus className="size-2.5" />
                        {item.hiddenChildrenCount}
                      </span>
                    ) : (
                      <Minus className="size-2.5" />
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Bottom-left Semantic Legend Overlay */}
        <div
          data-mm-control="true"
          className="pointer-events-auto absolute bottom-3 left-3 z-20 flex max-w-[calc(100%-13.5rem)] items-center gap-x-2.5 gap-y-1 overflow-hidden rounded-lg border border-border/80 bg-card/90 px-2.5 py-1.5 text-[11px] text-muted-foreground shadow-xs backdrop-blur-sm"
        >
          <span className="inline-flex shrink-0 items-center gap-1">
            <span className="size-2 rounded-full bg-emerald-500" />
            通过
          </span>
          <span className="inline-flex shrink-0 items-center gap-1">
            <span className="size-2 rounded-full bg-sky-500" />
            进行中
          </span>
          <span className="inline-flex shrink-0 items-center gap-1">
            <span className="size-2 rounded-full bg-amber-500" />
            待确认
          </span>
          <span className="inline-flex shrink-0 items-center gap-1">
            <span className="size-2 rounded-full bg-rose-500" />
            风险
          </span>
          <span className="hidden 2xl:inline truncate text-muted-foreground/70">
            · 滚轮缩放 / 拖拽画布 / 双击折展
          </span>
        </div>

        {/* Bottom-right Zoom & Fit Controls */}
        <div
          data-mm-control="true"
          className="pointer-events-auto absolute bottom-3 right-3 z-20 flex items-center gap-1 rounded-lg border border-border/80 bg-card/90 p-1 shadow-xs backdrop-blur-sm"
        >
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            title="缩小"
            onClick={() => zoomAroundCenter(1 / 1.2)}
          >
            <ZoomOut className="size-3.5" />
          </Button>
          <button
            type="button"
            onClick={resetZoom}
            title="重置为 100%"
            className="min-w-11 rounded px-1.5 py-1 text-center font-mono text-[11px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            {Math.round(transform.scale * 100)}%
          </button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            title="放大"
            onClick={() => zoomAroundCenter(1.2)}
          >
            <ZoomIn className="size-3.5" />
          </Button>
          <div className="mx-0.5 h-4 w-px bg-border" />
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            title="自适应居中"
            onClick={fitToView}
          >
            <Maximize2 className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            title="重置视角"
            onClick={resetZoom}
          >
            <RotateCcw className="size-3.5" />
          </Button>
        </div>

        {/* Subtle Top-left Live Node Count Indicator */}
        <div
          data-mm-control="true"
          className="pointer-events-none absolute left-3 top-3 z-20 flex items-center gap-1.5 rounded-md border border-border/70 bg-card/85 px-2.5 py-1 text-[11px] text-muted-foreground backdrop-blur-sm"
        >
          <CheckCircle2 className="size-3 text-emerald-500" />
          <span>当前展开 {layout.nodes.length} 个状态节点</span>
        </div>
      </div>
    );
  },
);
