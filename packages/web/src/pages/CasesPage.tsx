import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Compass,
  FolderPlus,
  Folders,
  GitCompare,
  History,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  DESIGN_METHOD_CATALOG,
  type CaseType,
  type DesignMethod,
  type Priority,
  type ReviewStatus,
  type ScopeRole,
  type TestCaseDTO,
} from '@testlens/shared';
import { useWorkspace } from '@/context/WorkspaceContext';
import { api } from '@/lib/api';
import { cn, formatDateTime, formatDuration } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DesignMethodBadge,
  PriorityBadge,
  ResultStatusBadge,
  ReviewStatusBadge,
  ScopeRoleBadge,
} from '@/components/biz/StatusBadge';

const METHOD_META_MAP = new Map(DESIGN_METHOD_CATALOG.map((m) => [m.id, m]));

const columnHelper = createColumnHelper<TestCaseDTO>();

export function CasesPage() {
  const qc = useQueryClient();
  const { projectKey, versionName } = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();

  const viewMode: 'modules' | 'all' = searchParams.get('view') === 'all' ? 'all' : 'modules';
  const activeModuleKey = searchParams.get('feature') || '';

  const [moduleSearch, setModuleSearch] = useState('');
  const [flatFeatureFilter, setFlatFeatureFilter] = useState<string>('all');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [reviewFilter, setReviewFilter] = useState<string>('all');
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [staleOnly, setStaleOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [reviewBanner, setReviewBanner] = useState<string | null>(null);

  const [selectedCaseKey, setSelectedCaseKey] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createFeatureOpen, setCreateFeatureOpen] = useState(false);

  // Create feature form state
  const [newFeatKey, setNewFeatKey] = useState('');
  const [newFeatName, setNewFeatName] = useState('');
  const [newFeatDesc, setNewFeatDesc] = useState('');

  // Create case form state
  const [newKey, setNewKey] = useState('');
  const [newFeature, setNewFeature] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<CaseType>('e2e');
  const [newPriority, setNewPriority] = useState<Priority>('P1');
  const [newDesignMethod, setNewDesignMethod] = useState<DesignMethod>('scenario');
  const [newRequirementRef, setNewRequirementRef] = useState('');
  const [newAutoRef, setNewAutoRef] = useState('');
  const [newExpected, setNewExpected] = useState('');

  const { data: features = [], isLoading: loadingFeatures } = useQuery({
    queryKey: ['features', projectKey],
    queryFn: () => api.listFeatures(projectKey),
    enabled: Boolean(projectKey),
  });

  // Reset activeModuleKey if switching to a project that does not contain it
  useEffect(() => {
    if (!loadingFeatures && activeModuleKey && features.length > 0) {
      if (!features.some((f) => f.featureKey === activeModuleKey)) {
        const next = new URLSearchParams(searchParams);
        next.delete('feature');
        setSearchParams(next, { replace: true });
      }
    }
  }, [projectKey, features, loadingFeatures, activeModuleKey, searchParams, setSearchParams]);

  const effectiveFeatureKey =
    viewMode === 'modules'
      ? activeModuleKey
      : flatFeatureFilter !== 'all'
        ? flatFeatureFilter
        : '';

  const openModule = (featureKey: string) => {
    const next = new URLSearchParams(searchParams);
    next.delete('view');
    if (featureKey) {
      next.set('feature', featureKey);
    } else {
      next.delete('feature');
    }
    setSearchParams(next);
    setRoleFilter('all');
    setStatusFilter('all');
    setReviewFilter('all');
    setMethodFilter('all');
    setStaleOnly(false);
    setSearch('');
  };

  const switchViewMode = (mode: 'modules' | 'all') => {
    const next = new URLSearchParams(searchParams);
    if (mode === 'all') {
      next.set('view', 'all');
      next.delete('feature');
    } else {
      next.delete('view');
    }
    setSearchParams(next);
  };

  const openCreateCaseDialog = (presetFeatureKey?: string) => {
    const targetFeat =
      presetFeatureKey ||
      activeModuleKey ||
      (flatFeatureFilter !== 'all' ? flatFeatureFilter : '') ||
      features[0]?.featureKey ||
      'FEAT-GENERAL';
    setNewFeature(targetFeat);
    setCreateOpen(true);
  };

  const { data: coverage } = useQuery({
    queryKey: ['methodology-coverage', projectKey, versionName],
    queryFn: () => api.getMethodologyCoverage(projectKey, versionName || undefined),
    enabled: Boolean(projectKey),
  });

  // Unfiltered version cases for accurate per-module summary cards
  const { data: allVersionCases = [] } = useQuery({
    queryKey: ['cases-summary', projectKey, versionName],
    queryFn: () =>
      api.listCases(projectKey, {
        versionName: versionName || undefined,
      }),
    enabled: Boolean(projectKey),
  });

  const activeFeatureObj = useMemo(
    () => features.find((f) => f.featureKey === activeModuleKey) ?? null,
    [features, activeModuleKey],
  );

  const activeFeatureCoverage = useMemo(() => {
    if (!coverage || !effectiveFeatureKey) return null;
    return coverage.features.find((f) => f.featureKey === effectiveFeatureKey) ?? null;
  }, [coverage, effectiveFeatureKey]);

  // Build per-module summary cards combining features + version cases + methodology coverage
  const moduleSummaries = useMemo(() => {
    const casesByFeature = new Map<string, TestCaseDTO[]>();
    for (const c of allVersionCases) {
      const list = casesByFeature.get(c.featureKey) ?? [];
      list.push(c);
      casesByFeature.set(c.featureKey, list);
    }
    const covByFeature = new Map((coverage?.features ?? []).map((f) => [f.featureKey, f]));

    const summaries = features.map((feat) => {
      const list = casesByFeature.get(feat.featureKey) ?? [];
      const activeList = list.filter((c) => c.scopeRole !== 'deprecated');
      const total = activeList.length;
      const p0Count = activeList.filter((c) => c.priority === 'P0').length;
      const passed = activeList.filter((c) => c.effectiveStatus === 'passed').length;
      const failed = activeList.filter(
        (c) => c.effectiveStatus === 'failed' || c.effectiveStatus === 'blocked',
      ).length;
      const flaky = activeList.filter((c) => c.effectiveStatus === 'flaky').length;
      const untested = activeList.filter(
        (c) => !c.effectiveStatus || c.effectiveStatus === 'untested',
      ).length;
      const executed = passed + failed + flaky;
      const passRate = executed > 0 ? Math.round((passed / executed) * 100) : null;
      const needsHuman = activeList.filter((c) => c.reviewStatus === 'needs_human').length;
      const aiApproved = activeList.filter((c) => c.reviewStatus === 'ai_approved').length;
      const approved = activeList.filter((c) => c.reviewStatus === 'approved').length;
      const staleCount = activeList.filter((c) => c.isStale).length;
      const cov = covByFeature.get(feat.featureKey);

      return {
        feature: feat,
        total,
        p0Count,
        passed,
        failed,
        flaky,
        untested,
        executed,
        passRate,
        needsHuman,
        aiApproved,
        approved,
        staleCount,
        coverageRate: cov?.coverageRate ?? 0,
        groundedRate: cov?.groundedRate ?? 0,
        pyramidCounts: cov?.pyramidCounts ?? { unit: 0, api: 0, e2e: 0, visual: 0, ai_eval: 0 },
        missingRequiredCount: cov?.missingRequired.length ?? 0,
      };
    });

    if (!moduleSearch.trim()) return summaries;
    const q = moduleSearch.trim().toLowerCase();
    return summaries.filter(
      (s) =>
        s.feature.name.toLowerCase().includes(q) ||
        s.feature.featureKey.toLowerCase().includes(q) ||
        s.feature.description.toLowerCase().includes(q),
    );
  }, [features, allVersionCases, coverage, moduleSearch]);

  const showCasesList = viewMode === 'all' || Boolean(activeModuleKey);

  const { data: cases = [], isLoading } = useQuery({
    queryKey: [
      'cases',
      projectKey,
      versionName,
      effectiveFeatureKey,
      roleFilter,
      statusFilter,
      reviewFilter,
      methodFilter,
      staleOnly,
      search,
    ],
    queryFn: () =>
      api.listCases(projectKey, {
        versionName: versionName || undefined,
        featureKey: effectiveFeatureKey || undefined,
        scopeRole: roleFilter !== 'all' ? roleFilter : undefined,
        effectiveStatus: statusFilter !== 'all' ? statusFilter : undefined,
        reviewStatus: reviewFilter !== 'all' ? reviewFilter : undefined,
        designMethod: methodFilter !== 'all' ? methodFilter : undefined,
        staleOnly,
        search: search || undefined,
      }),
    enabled: Boolean(projectKey && showCasesList),
  });

  const createFeatureMutation = useMutation({
    mutationFn: () =>
      api.upsertFeature(projectKey, {
        featureKey: newFeatKey.trim(),
        name: newFeatName.trim(),
        description: newFeatDesc.trim(),
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['features', projectKey] });
      setCreateFeatureOpen(false);
      setNewFeatKey('');
      setNewFeatName('');
      setNewFeatDesc('');
      openModule(created.featureKey);
    },
  });

  const autoReviewMutation = useMutation({
    mutationFn: () => api.autoReviewCases(projectKey, versionName || undefined, false),
    onSuccess: (res) => {
      qc.invalidateQueries();
      setReviewBanner(
        `AI 自动初审完成：评估 ${res.evaluated} 条 → AI 放行 ${res.aiApproved} 条，需人工复核 ${res.needsHuman} 条`,
      );
      setTimeout(() => setReviewBanner(null), 5000);
    },
  });

  const batchApproveAiMutation = useMutation({
    mutationFn: () => api.batchApproveAiReviewed(projectKey, versionName || undefined),
    onSuccess: (res) => {
      qc.invalidateQueries();
      setReviewBanner(`已批量人工认可 ${res.approvedCount} 条 AI 已审用例`);
      setTimeout(() => setReviewBanner(null), 4000);
    },
  });

  const aiApprovedCount = (showCasesList ? cases : allVersionCases).filter(
    (c) => c.reviewStatus === 'ai_approved',
  ).length;
  const needsHumanCount = (showCasesList ? cases : allVersionCases).filter(
    (c) => c.reviewStatus === 'needs_human',
  ).length;
  const hasActiveCaseFilters =
    roleFilter !== 'all' ||
    statusFilter !== 'all' ||
    reviewFilter !== 'all' ||
    methodFilter !== 'all' ||
    staleOnly ||
    Boolean(search.trim()) ||
    (viewMode === 'all' && flatFeatureFilter !== 'all');

  const createMutation = useMutation({
    mutationFn: () =>
      api.upsertCases(projectKey, versionName || undefined, [
        {
          caseKey: newKey.trim().toUpperCase(),
          featureKey: newFeature.trim() || 'FEAT-GENERAL',
          title: newTitle.trim(),
          caseType: newType,
          priority: newPriority,
          designMethod: newDesignMethod,
          requirementRef: newRequirementRef.trim(),
          automationRef: newAutoRef.trim(),
          expectedResult: newExpected.trim(),
          source: 'manual',
          reviewStatus: 'approved',
          changeNote: `在版本 ${versionName || 'main'} 中新建`,
          createdBy: 'human-qa',
        },
      ]),
    onSuccess: () => {
      qc.invalidateQueries();
      setCreateOpen(false);
      setNewKey('');
      setNewTitle('');
      setNewRequirementRef('');
      setNewAutoRef('');
      setNewExpected('');
    },
  });

  const columns = useMemo(
    () => [
      columnHelper.accessor('caseKey', {
        header: '用例 Key',
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="flex items-center gap-1 whitespace-nowrap">
              <span className="font-mono font-semibold text-foreground">{row.caseKey}</span>
              <Badge variant="outline" className="font-mono text-[10px]">
                @v{row.planCaseVersionNo ?? row.currentVersionNo}
              </Badge>
              {row.isStale && <Badge variant="stale">Stale</Badge>}
            </div>
          );
        },
      }),
      columnHelper.accessor((row) => row.latestVersion.title, {
        id: 'title',
        header: '用例标题 & 自动化定位',
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="max-w-md">
              <div className="font-medium text-foreground line-clamp-1" title={row.latestVersion.title}>
                {row.latestVersion.title}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                {!activeModuleKey && (
                  <span className="shrink-0 max-w-[130px] truncate font-medium text-foreground/70">
                    {row.featureName}
                  </span>
                )}
                {row.requirementRef && (
                  <span
                    className="shrink-0 max-w-[160px] truncate rounded bg-sky-500/10 px-1.5 py-0.2 text-[10px] font-mono text-sky-700 dark:text-sky-300"
                    title={`需求锚点：${row.requirementRef}`}
                  >
                    {row.requirementRef}
                  </span>
                )}
                {row.automationRef && (
                  <span className="font-mono truncate max-w-[260px]" title={row.automationRef}>
                    {row.automationRef}
                  </span>
                )}
              </div>
            </div>
          );
        },
      }),
      columnHelper.accessor('scopeRole', {
        header: '角色',
        cell: (info) => <span className="whitespace-nowrap"><ScopeRoleBadge role={info.getValue()} /></span>,
      }),
      columnHelper.accessor('priority', {
        header: '级别',
        cell: (info) => <PriorityBadge priority={info.getValue()} />,
      }),
      columnHelper.accessor('caseType', {
        header: '分层 / 方法论',
        cell: (info) => (
          <div className="flex flex-col items-start gap-1 whitespace-nowrap">
            <Badge variant="muted">{info.getValue().toUpperCase()}</Badge>
            <DesignMethodBadge method={info.row.original.designMethod} />
          </div>
        ),
      }),
      columnHelper.accessor('effectiveStatus', {
        header: '执行态',
        cell: (info) => (
          <div className="flex items-center gap-1.5 whitespace-nowrap">
            <ResultStatusBadge status={info.getValue()} />
            {info.row.original.lastDurationMs != null && (
              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                {formatDuration(info.row.original.lastDurationMs)}
              </span>
            )}
          </div>
        ),
      }),
      columnHelper.accessor('reviewStatus', {
        header: '审核 / 质量分',
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <ReviewStatusBadge status={row.reviewStatus} />
              <span
                className={cn(
                  'font-mono text-[11px] tabular-nums',
                  row.qualityScore >= 85
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : row.qualityScore >= 70
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400',
                )}
                title={row.reviewNote || `质量分 ${row.qualityScore}`}
              >
                {row.qualityScore}分
              </span>
              {row.qualityFlags.length > 0 && (
                <span title={row.qualityFlags.map((f) => f.message).join('；')}>
                  <AlertTriangle className="size-3.5 text-amber-500" />
                </span>
              )}
            </div>
          );
        },
      }),
    ],
    [activeModuleKey],
  );

  const table = useReactTable({
    data: cases,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          {viewMode === 'modules' && activeModuleKey ? (
            <>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <button
                  type="button"
                  onClick={() => openModule('')}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-foreground hover:bg-accent transition-colors cursor-pointer"
                >
                  <ArrowLeft className="size-3.5" />
                  全部功能模块
                </button>
                <ChevronRight className="size-3.5 opacity-60" />
                <span className="font-mono text-[11px]">{activeModuleKey}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-semibold tracking-tight">
                  {activeFeatureObj?.name || activeModuleKey}
                </h1>
                <Badge variant="outline" className="font-mono text-[11px]">
                  {versionName || '全部版本'} · {cases.length} 条用例
                </Badge>
              </div>
              {activeFeatureObj?.description && (
                <p className="text-xs text-muted-foreground">{activeFeatureObj.description}</p>
              )}
            </>
          ) : (
            <>
              <h1 className="text-lg font-semibold tracking-tight">多版本测试用例库</h1>
              <p className="text-xs text-muted-foreground">
                当前展示版本 <span className="font-mono font-semibold">{versionName || '全部'}</span> 的功能模块与用例快照；点击任意模块卡片可进入查看对应测试用例。
              </p>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Switcher */}
          <div className="inline-flex items-center rounded-md border border-border bg-muted/40 p-0.5">
            <button
              type="button"
              onClick={() => switchViewMode('modules')}
              className={cn(
                'inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                viewMode === 'modules'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <LayoutGrid className="size-3.5" />
              按模块浏览
            </button>
            <button
              type="button"
              onClick={() => switchViewMode('all')}
              className={cn(
                'inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                viewMode === 'all'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <List className="size-3.5" />
              全部用例
            </button>
          </div>

          {/* Quick Module Switcher when inside a module */}
          {viewMode === 'modules' && activeModuleKey && features.length > 1 && (
            <Select value={activeModuleKey} onValueChange={(v) => openModule(v)}>
              <SelectTrigger className="w-44 h-8 text-xs">
                <SelectValue placeholder="切换模块" />
              </SelectTrigger>
              <SelectContent>
                {features.map((f) => (
                  <SelectItem key={f.featureKey} value={f.featureKey}>
                    {f.name} ({f.featureKey})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Button
            size="sm"
            variant="outline"
            onClick={() => autoReviewMutation.mutate()}
            disabled={autoReviewMutation.isPending}
          >
            <Sparkles className="size-3.5" />
            {autoReviewMutation.isPending ? 'AI 初审中...' : 'AI 一键初审'}
          </Button>
          {aiApprovedCount > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => batchApproveAiMutation.mutate()}
              disabled={batchApproveAiMutation.isPending}
            >
              <CheckCheck className="size-3.5" />
              认可 AI 已审 ({aiApprovedCount})
            </Button>
          )}
          <Button size="sm" variant="ghost" asChild>
            <Link to="/settings">
              <Settings className="size-3.5" />
              策略设置
            </Link>
          </Button>
          {!showCasesList && (
            <Button size="sm" variant="outline" onClick={() => setCreateFeatureOpen(true)}>
              <FolderPlus className="size-3.5" />
              新建模块
            </Button>
          )}
          <Button size="sm" onClick={() => openCreateCaseDialog()}>
            <Plus className="size-3.5" />
            {activeModuleKey ? '在本模块新建用例' : '新建测试用例'}
          </Button>
        </div>
      </div>

      {reviewBanner && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          <span>{reviewBanner}</span>
          {needsHumanCount > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (!showCasesList) switchViewMode('all');
                setReviewFilter('needs_human');
              }}
            >
              仅看需人工复核 ({needsHumanCount})
            </Button>
          )}
        </div>
      )}

      {/* Methodology & Grounding Coverage Strip */}
      {coverage && coverage.totalCases > 0 && (
        <Card>
          <CardContent className="p-3.5 space-y-2.5">
            {(() => {
              const scopeLabel = activeFeatureCoverage
                ? `模块「${activeFeatureCoverage.featureName}」`
                : `版本 ${versionName || '全部'}`;
              const covRate = activeFeatureCoverage
                ? activeFeatureCoverage.coverageRate
                : coverage.overallCoverageRate;
              const groundedRate = activeFeatureCoverage
                ? activeFeatureCoverage.groundedRate
                : coverage.groundedRate;
              const missingReq = activeFeatureCoverage
                ? activeFeatureCoverage.missingRequired
                : coverage.missingRequired;
              const methodCounts = activeFeatureCoverage
                ? activeFeatureCoverage.methodCounts
                : coverage.overallMethodCounts;
              const pyramid = activeFeatureCoverage
                ? activeFeatureCoverage.pyramidCounts
                : coverage.pyramidCounts;
              const suggestions = activeFeatureCoverage
                ? activeFeatureCoverage.suggestions
                : coverage.suggestions;

              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Compass className="size-4 text-sky-500" />
                      <span className="font-semibold">{scopeLabel} · 测试设计方法论覆盖体检</span>
                      <Badge
                        variant={
                          covRate >= 80 ? 'passed' : covRate >= 50 ? 'flaky' : 'failed'
                        }
                        className="font-mono"
                      >
                        必选覆盖 {covRate}%
                      </Badge>
                      <Badge
                        variant={
                          groundedRate >= 80 ? 'passed' : groundedRate >= 50 ? 'flaky' : 'outline'
                        }
                        className="font-mono"
                        title="已填写需求/规则锚点（requirementRef）的用例占比，用于防止 AI 脱离 PRD 脑补用例"
                      >
                        需求锚定 {groundedRate}%
                      </Badge>
                      <span className="text-[11px] text-muted-foreground font-mono">
                        Unit {pyramid.unit} · API {pyramid.api} · E2E {pyramid.e2e}
                      </span>
                    </div>
                    <Button size="sm" variant="ghost" asChild className="h-7 text-[11px]">
                      <Link to="/settings">配置方法论基线</Link>
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {coverage.policy.requiredMethods
                      .filter((m) => m !== 'unspecified')
                      .map((m) => {
                        const meta = METHOD_META_MAP.get(m);
                        const count = methodCounts[m] ?? 0;
                        const active = showCasesList && methodFilter === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              if (!showCasesList) switchViewMode('all');
                              setMethodFilter(active ? 'all' : m);
                            }}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors cursor-pointer',
                              active
                                ? 'border-primary bg-primary text-primary-foreground'
                                : count > 0
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                                  : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20',
                            )}
                            title={meta ? `${meta.label} (${meta.englishName}) — ${meta.whenToUse}` : m}
                          >
                            <span className="font-mono font-semibold">{meta?.shortCode ?? m}</span>
                            <span>{meta?.label ?? m}</span>
                            <span className="font-mono opacity-80">{count}</span>
                          </button>
                        );
                      })}
                    {(methodCounts.unspecified ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!showCasesList) switchViewMode('all');
                          setMethodFilter(methodFilter === 'unspecified' ? 'all' : 'unspecified');
                        }}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] transition-colors cursor-pointer',
                          showCasesList && methodFilter === 'unspecified'
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-muted/50 text-muted-foreground hover:bg-accent',
                        )}
                      >
                        <span>未标注</span>
                        <span className="font-mono">{methodCounts.unspecified}</span>
                      </button>
                    )}
                  </div>

                  {(missingReq.length > 0 || suggestions.length > 0) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-amber-700 dark:text-amber-400">
                      {suggestions.slice(0, 2).map((s, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1">
                          <AlertTriangle className="size-3 shrink-0" />
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              );
            })()}
          </CardContent>
        </Card>
      )}

      {/* VIEW 1: MODULE CARDS OVERVIEW */}
      {!showCasesList ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Folders className="size-4 text-primary" />
              <span>
                共 <strong className="text-foreground font-mono">{features.length}</strong> 个功能模块，
                版本 <span className="font-mono">{versionName || '全部'}</span> 合计{' '}
                <strong className="text-foreground font-mono">{allVersionCases.length}</strong> 条计划用例
              </span>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
              <Input
                className="pl-8 h-8 text-xs"
                placeholder="搜索模块名称 / Feature Key..."
                value={moduleSearch}
                onChange={(e) => setModuleSearch(e.target.value)}
              />
            </div>
          </div>

          {loadingFeatures ? (
            <Card>
              <CardContent className="py-16 text-center text-xs text-muted-foreground">
                正在加载功能模块...
              </CardContent>
            </Card>
          ) : moduleSummaries.length === 0 ? (
            <Card>
              <CardContent className="py-16 text-center space-y-3">
                <Folders className="mx-auto size-8 text-muted-foreground/50" />
                <div className="text-sm font-medium">
                  {moduleSearch.trim() ? '未找到匹配的功能模块' : '当前项目还没有功能模块'}
                </div>
                <p className="text-xs text-muted-foreground">
                  {moduleSearch.trim()
                    ? '请尝试其他关键词或清空搜索条件。'
                    : '可以先新建功能模块，或让 AI 编程工具通过 testlens case upsert 自动创建模块与用例。'}
                </p>
                {!moduleSearch.trim() && (
                  <Button size="sm" onClick={() => setCreateFeatureOpen(true)}>
                    <FolderPlus className="size-3.5" />
                    新建第一个功能模块
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {moduleSummaries.map((m) => {
                const totalForBar = Math.max(m.total, 1);
                const passPct = (m.passed / totalForBar) * 100;
                const failPct = (m.failed / totalForBar) * 100;
                const flakyPct = (m.flaky / totalForBar) * 100;

                return (
                  <Card
                    key={m.feature.featureKey}
                    onClick={() => openModule(m.feature.featureKey)}
                    className="group cursor-pointer transition-all hover:border-primary/60 hover:shadow-md"
                  >
                    <CardContent className="p-4 flex h-full flex-col justify-between gap-3.5">
                      {/* Card Top */}
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                                {m.feature.name}
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                              {m.feature.featureKey}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <Badge variant="outline" className="font-mono text-xs font-semibold">
                              {m.total} 条
                            </Badge>
                            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                          </div>
                        </div>
                        <p className="text-[11px] text-muted-foreground line-clamp-2 min-h-[2rem]">
                          {m.feature.description || '点击查看该功能模块下的全部测试用例、执行证据与版本演进。'}
                        </p>
                      </div>

                      {/* Execution Progress Bar */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <div className="flex items-center gap-2 tabular-nums">
                            {m.executed === 0 ? (
                              <span className="text-muted-foreground">待执行 ({m.untested} 未测)</span>
                            ) : (
                              <>
                                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                                  通过 {m.passed}
                                </span>
                                {m.failed > 0 && (
                                  <span className="font-medium text-rose-600 dark:text-rose-400">
                                    失败 {m.failed}
                                  </span>
                                )}
                                {m.flaky > 0 && (
                                  <span className="font-medium text-amber-600 dark:text-amber-400">
                                    Flaky {m.flaky}
                                  </span>
                                )}
                                {m.untested > 0 && (
                                  <span className="text-muted-foreground">未测 {m.untested}</span>
                                )}
                              </>
                            )}
                          </div>
                          <span className="font-mono font-semibold text-foreground tabular-nums">
                            {m.passRate !== null ? `${m.passRate}%` : '—'}
                          </span>
                        </div>
                        <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
                          {m.passed > 0 && (
                            <div
                              className="bg-emerald-500 transition-all"
                              style={{ width: `${passPct}%` }}
                            />
                          )}
                          {m.failed > 0 && (
                            <div
                              className="bg-rose-500 transition-all"
                              style={{ width: `${failPct}%` }}
                            />
                          )}
                          {m.flaky > 0 && (
                            <div
                              className="bg-amber-500 transition-all"
                              style={{ width: `${flakyPct}%` }}
                            />
                          )}
                        </div>
                      </div>

                      {/* Bottom Metadata Pills */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border pt-2.5 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1">
                          {m.p0Count > 0 && (
                            <Badge variant="failed" className="text-[10px]">
                              P0 · {m.p0Count}
                            </Badge>
                          )}
                          {m.needsHuman > 0 && (
                            <Badge variant="stale" className="text-[10px]">
                              需复核 {m.needsHuman}
                            </Badge>
                          )}
                          {m.staleCount > 0 && (
                            <Badge variant="flaky" className="text-[10px]">
                              Stale {m.staleCount}
                            </Badge>
                          )}
                          {m.total > 0 && (
                            <Badge
                              variant={m.coverageRate >= 80 ? 'passed' : 'outline'}
                              className="font-mono text-[10px]"
                              title={`必选测试方法论覆盖率 ${m.coverageRate}% · 需求锚定率 ${m.groundedRate}%`}
                            >
                              方法论 {m.coverageRate}%
                            </Badge>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          U:{m.pyramidCounts.unit} A:{m.pyramidCounts.api} E:{m.pyramidCounts.e2e}
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* VIEW 2: FULL-WIDTH CASES TABLE (DRILL-DOWN MODULE VIEW OR ALL CASES VIEW) */
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
              <Input
                className="pl-8"
                placeholder="搜索用例 Key / 标题 / 需求锚点 / 自动化脚本路径..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {viewMode === 'all' && (
              <Select value={flatFeatureFilter} onValueChange={setFlatFeatureFilter}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="所属模块" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">全部模块</SelectItem>
                  {features.map((f) => (
                    <SelectItem key={f.featureKey} value={f.featureKey}>
                      {f.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="w-28">
                <SelectValue placeholder="迭代角色" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部角色</SelectItem>
                <SelectItem value="added">新增</SelectItem>
                <SelectItem value="modified">变更</SelectItem>
                <SelectItem value="regression">回归</SelectItem>
                <SelectItem value="deprecated">废弃</SelectItem>
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-28">
                <SelectValue placeholder="执行状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部执行态</SelectItem>
                <SelectItem value="passed">通过</SelectItem>
                <SelectItem value="failed">失败</SelectItem>
                <SelectItem value="flaky">Flaky</SelectItem>
                <SelectItem value="untested">未测</SelectItem>
              </SelectContent>
            </Select>
            <Select value={reviewFilter} onValueChange={setReviewFilter}>
              <SelectTrigger className="w-32">
                <SelectValue placeholder="审核状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部审核态</SelectItem>
                <SelectItem value="needs_human">需人工复核</SelectItem>
                <SelectItem value="ai_approved">AI 已审通过</SelectItem>
                <SelectItem value="approved">人工已审</SelectItem>
                <SelectItem value="pending">待审核</SelectItem>
                <SelectItem value="rejected">已打回</SelectItem>
              </SelectContent>
            </Select>
            <Select value={methodFilter} onValueChange={setMethodFilter}>
              <SelectTrigger className="w-36">
                <SelectValue placeholder="设计方法论" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部方法论</SelectItem>
                {DESIGN_METHOD_CATALOG.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.shortCode} · {m.label}
                  </SelectItem>
                ))}
                <SelectItem value="unspecified">未标注</SelectItem>
              </SelectContent>
            </Select>
            <Button
              variant={staleOnly ? 'default' : 'outline'}
              size="sm"
              onClick={() => setStaleOnly((s) => !s)}
            >
              <AlertTriangle className="size-3.5" />
              仅看 Stale
            </Button>
            {hasActiveCaseFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFlatFeatureFilter('all');
                  setRoleFilter('all');
                  setStatusFilter('all');
                  setReviewFilter('all');
                  setMethodFilter('all');
                  setStaleOnly(false);
                  setSearch('');
                }}
              >
                <RotateCcw className="size-3.5" />
                重置
              </Button>
            )}
          </div>

          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    {table.getHeaderGroups().map((hg) => (
                      <tr key={hg.id} className="border-b border-border bg-muted/40">
                        {hg.headers.map((header) => (
                          <th
                            key={header.id}
                            className="px-3 py-2.5 text-left font-semibold whitespace-nowrap text-muted-foreground"
                          >
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody className="divide-y divide-border">
                    {isLoading ? (
                      <tr>
                        <td colSpan={columns.length} className="py-12 text-center text-muted-foreground">
                          加载用例中...
                        </td>
                      </tr>
                    ) : cases.length === 0 ? (
                      <tr>
                        <td colSpan={columns.length} className="py-12 text-center space-y-2 text-muted-foreground">
                          <div>当前筛选条件下暂无测试用例</div>
                          {activeModuleKey && !hasActiveCaseFilters && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openCreateCaseDialog(activeModuleKey)}
                            >
                              <Plus className="size-3.5" />
                              在「{activeFeatureObj?.name || activeModuleKey}」新建第一条用例
                            </Button>
                          )}
                        </td>
                      </tr>
                    ) : (
                      table.getRowModel().rows.map((row) => (
                        <tr
                          key={row.id}
                          onClick={() => setSelectedCaseKey(row.original.caseKey)}
                          className="cursor-pointer transition-colors hover:bg-muted/40"
                        >
                          {row.getVisibleCells().map((cell) => (
                            <td key={cell.id} className="px-3 py-2.5">
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Create Feature / Module Dialog */}
      <Dialog open={createFeatureOpen} onOpenChange={setCreateFeatureOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>新建功能模块</DialogTitle>
            <DialogDescription>
              创建模块后将立即展示在模块总览卡片中，可点进模块维护测试用例。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">模块标识（Feature Key）</label>
              <Input
                placeholder="例如：F07-billing 或 FEAT-AUTH"
                value={newFeatKey}
                onChange={(e) => setNewFeatKey(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">模块名称</label>
              <Input
                placeholder="例如：账单结算与发票管理"
                value={newFeatName}
                onChange={(e) => setNewFeatName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">模块描述（可选）</label>
              <Textarea
                rows={2}
                placeholder="简述该模块负责的核心业务能力与边界"
                value={newFeatDesc}
                onChange={(e) => setNewFeatDesc(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateFeatureOpen(false)}>
              取消
            </Button>
            <Button
              onClick={() => createFeatureMutation.mutate()}
              disabled={!newFeatKey.trim() || !newFeatName.trim() || createFeatureMutation.isPending}
            >
              创建并进入模块
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Case Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>新建测试用例（归属 {versionName || '主干'}）</DialogTitle>
            <DialogDescription>创建后会自动生成 @v1 快照并加入当前版本测试计划。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-medium">用例编号 Key</label>
                <Input
                  placeholder="TC-AUTH-09"
                  value={newKey}
                  onChange={(e) => setNewKey(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">所属 Feature Key</label>
                <Select value={newFeature} onValueChange={setNewFeature}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {features.map((f) => (
                      <SelectItem key={f.featureKey} value={f.featureKey}>
                        {f.featureKey} · {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">用例标题</label>
              <Input
                placeholder="描述要验证的核心业务行为"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-medium">测试类型</label>
                <Select value={newType} onValueChange={(v) => setNewType(v as CaseType)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="e2e">E2E</SelectItem>
                    <SelectItem value="api">API</SelectItem>
                    <SelectItem value="unit">Unit</SelectItem>
                    <SelectItem value="visual">Visual</SelectItem>
                    <SelectItem value="ai_eval">AI Eval</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">优先级</label>
                <Select value={newPriority} onValueChange={(v) => setNewPriority(v as Priority)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="P0">P0 核心阻断</SelectItem>
                    <SelectItem value="P1">P1 重要功能</SelectItem>
                    <SelectItem value="P2">P2 一般场景</SelectItem>
                    <SelectItem value="P3">P3 低优先级</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">测试设计方法论</label>
                <Select
                  value={newDesignMethod}
                  onValueChange={(v) => setNewDesignMethod(v as DesignMethod)}
                >
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {DESIGN_METHOD_CATALOG.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.shortCode} · {m.label}
                      </SelectItem>
                    ))}
                    <SelectItem value="unspecified">未标注</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">需求 / 规则锚点（requirementRef，防 AI 幻觉）</label>
              <Input
                placeholder="例如：PRD#3.2 合规分级拦截 / Story-104"
                value={newRequirementRef}
                onChange={(e) => setNewRequirementRef(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">自动化脚本映射（可选）</label>
              <Input
                placeholder="tests/e2e/auth.spec.ts::case_name"
                value={newAutoRef}
                onChange={(e) => setNewAutoRef(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">预期结果</label>
              <Textarea
                placeholder="清晰描述可断言的验收标准"
                value={newExpected}
                onChange={(e) => setNewExpected(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>取消</Button>
            <Button
              onClick={() => createMutation.mutate()}
              disabled={!newKey.trim() || !newTitle.trim() || createMutation.isPending}
            >
              保存用例
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Case Detail, Version Snapshot Diff & Cross-Version Timeline Drawer */}
      <CaseDetailSheet
        projectKey={projectKey}
        versionName={versionName}
        caseKey={selectedCaseKey}
        onClose={() => setSelectedCaseKey(null)}
      />
    </div>
  );
}

function CaseDetailSheet({
  projectKey,
  versionName,
  caseKey,
  onClose,
}: {
  projectKey: string;
  versionName: string;
  caseKey: string | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [editTitle, setEditTitle] = useState('');
  const [editExpected, setEditExpected] = useState('');
  const [editDesignMethod, setEditDesignMethod] = useState<DesignMethod>('unspecified');
  const [editRequirementRef, setEditRequirementRef] = useState('');
  const [changeNote, setChangeNote] = useState('');
  const [diffFrom, setDiffFrom] = useState<number>(1);
  const [diffTo, setDiffTo] = useState<number>(2);

  const { data } = useQuery({
    queryKey: ['case-detail', projectKey, caseKey],
    queryFn: async () => {
      const res = await api.getCaseDetail(projectKey, caseKey!);
      setEditTitle(res.testCase.latestVersion.title);
      setEditExpected(res.testCase.latestVersion.expectedResult);
      setEditDesignMethod(res.testCase.designMethod || 'unspecified');
      setEditRequirementRef(res.testCase.requirementRef || '');
      setChangeNote('');
      if (res.versions.length >= 2) {
        setDiffTo(res.versions[0].versionNo);
        setDiffFrom(res.versions[1].versionNo);
      }
      return res;
    },
    enabled: Boolean(projectKey && caseKey),
  });

  const { data: diffData } = useQuery({
    queryKey: ['case-diff', projectKey, caseKey, diffFrom, diffTo],
    queryFn: () => api.getCaseVersionDiff(projectKey, caseKey!, diffFrom, diffTo),
    enabled: Boolean(projectKey && caseKey && (data?.versions.length ?? 0) >= 2 && diffFrom !== diffTo),
  });

  const upgradeMutation = useMutation({
    mutationFn: () => {
      const tc = data!.testCase;
      return api.upsertCases(projectKey, versionName || undefined, [
        {
          caseKey: tc.caseKey,
          featureKey: tc.featureKey,
          title: editTitle.trim(),
          caseType: tc.caseType,
          priority: tc.priority,
          designMethod: editDesignMethod,
          requirementRef: editRequirementRef.trim(),
          automationRef: tc.automationRef,
          preconditions: tc.latestVersion.preconditions,
          steps: tc.latestVersion.steps,
          expectedResult: editExpected.trim(),
          tags: tc.latestVersion.tags,
          source: 'ai_calibrated',
          reviewStatus: 'approved',
          changeNote: changeNote.trim() || `在 ${versionName} 升级用例快照`,
          createdBy: 'human-qa',
        },
      ]);
    },
    onSuccess: () => {
      qc.invalidateQueries();
    },
  });

  const clearStaleMutation = useMutation({
    mutationFn: () => api.markCaseStale(projectKey, caseKey!, false, ''),
    onSuccess: () => qc.invalidateQueries(),
  });

  const reviewMutation = useMutation({
    mutationFn: (payload: { reviewStatus: ReviewStatus; reviewedBy: string; reviewNote: string }) =>
      api.updateCaseReview(projectKey, caseKey!, payload),
    onSuccess: () => qc.invalidateQueries(),
  });

  const scopeMutation = useMutation({
    mutationFn: (role: ScopeRole) => api.updatePlanScopeRole(projectKey, versionName, caseKey!, role),
    onSuccess: () => qc.invalidateQueries(),
  });

  return (
    <Sheet open={caseKey !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="max-w-3xl overflow-hidden">
        {!data ? (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
            加载用例档案中...
          </div>
        ) : (
          <>
            <SheetHeader>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="font-mono font-semibold">
                  {data.testCase.caseKey}
                </Badge>
                <Badge variant="info" className="font-mono">
                  当前最新 @v{data.testCase.currentVersionNo}
                </Badge>
                <PriorityBadge priority={data.testCase.priority} />
                <DesignMethodBadge method={data.testCase.designMethod} />
                {data.testCase.isStale && <Badge variant="stale">Stale 待复核</Badge>}
              </div>
              <SheetTitle className="mt-1">{data.testCase.latestVersion.title}</SheetTitle>
              <SheetDescription className="font-mono text-[11px]">
                {data.testCase.featureName}
                {data.testCase.requirementRef ? ` · 需求锚点: ${data.testCase.requirementRef}` : ' · 未标注需求锚点'}
                {' · '}
                {data.testCase.automationRef || '尚未绑定自动化脚本'}
              </SheetDescription>
            </SheetHeader>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {data.testCase.isStale && (
                <div className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-violet-500/30 bg-violet-500/10 p-3 text-xs">
                  <div>
                    <div className="font-semibold text-violet-700 dark:text-violet-300">
                      过期提醒（Stale）
                    </div>
                    <p className="mt-0.5 text-muted-foreground">{data.testCase.staleReason}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => clearStaleMutation.mutate()}
                  >
                    确认有效，清除标记
                  </Button>
                </div>
              )}

              <Tabs defaultValue="detail">
                <TabsList>
                  <TabsTrigger value="detail">详情与升级快照</TabsTrigger>
                  <TabsTrigger value="diff">
                    <GitCompare className="size-3.5" />
                    版本快照 Diff ({data.versions.length})
                  </TabsTrigger>
                  <TabsTrigger value="timeline">
                    <History className="size-3.5" />
                    跨版本时间轴 ({data.timeline.length})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="detail" className="space-y-4">
                  <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <ReviewStatusBadge status={data.testCase.reviewStatus} />
                        <Badge variant="outline" className="font-mono">
                          质量体检 {data.testCase.qualityScore}/100
                        </Badge>
                        {data.testCase.reviewedBy && (
                          <span className="text-[11px] text-muted-foreground">
                            审核方：{data.testCase.reviewedBy}
                          </span>
                        )}
                      </div>
                      {versionName && (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-muted-foreground">{versionName} 角色：</span>
                          <Select
                            value={
                              data.plans.find((p) => p.versionName === versionName)?.scopeRole ??
                              'regression'
                            }
                            onValueChange={(v) => scopeMutation.mutate(v as ScopeRole)}
                          >
                            <SelectTrigger className="w-24">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="added">新增</SelectItem>
                              <SelectItem value="modified">变更</SelectItem>
                              <SelectItem value="regression">回归</SelectItem>
                              <SelectItem value="deprecated">本版废弃</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </div>

                    {data.testCase.reviewNote && (
                      <div className="rounded-md bg-background/80 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                        {data.testCase.reviewNote}
                      </div>
                    )}

                    {data.testCase.qualityFlags.length > 0 && (
                      <div className="space-y-1">
                        {data.testCase.qualityFlags.map((flag, i) => (
                          <div
                            key={i}
                            className="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-400"
                          >
                            <AlertTriangle className="size-3 shrink-0" />
                            <span className="font-mono">[{flag.code}]</span>
                            <span>{flag.message}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <Button
                        size="sm"
                        variant={data.testCase.reviewStatus === 'approved' ? 'default' : 'outline'}
                        onClick={() =>
                          reviewMutation.mutate({
                            reviewStatus: 'approved',
                            reviewedBy: 'human',
                            reviewNote: '人工审核通过',
                          })
                        }
                      >
                        <CheckCircle2 className="size-3.5" />
                        人工批准
                      </Button>
                      <Button
                        size="sm"
                        variant={data.testCase.reviewStatus === 'ai_approved' ? 'default' : 'outline'}
                        onClick={() =>
                          reviewMutation.mutate({
                            reviewStatus: 'ai_approved',
                            reviewedBy: 'ai-reviewer',
                            reviewNote: '标记为 AI 审核通过',
                          })
                        }
                      >
                        <Bot className="size-3.5" />
                        AI 已审通过
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          reviewMutation.mutate({
                            reviewStatus: 'rejected',
                            reviewedBy: 'human',
                            reviewNote: '用例质量未达标，请补充步骤或明确断言后重提',
                          })
                        }
                      >
                        <XCircle className="size-3.5" />
                        打回重写
                      </Button>
                    </div>
                  </div>

                  {/* Steps */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold">前置条件与测试步骤</div>
                    {data.testCase.latestVersion.preconditions && (
                      <div className="rounded-md bg-muted/50 px-3 py-2 text-xs">
                        <span className="font-medium">前置条件：</span>
                        {data.testCase.latestVersion.preconditions}
                      </div>
                    )}
                    <div className="space-y-1.5">
                      {data.testCase.latestVersion.steps.map((s) => (
                        <div key={s.index} className="rounded-md border border-border p-2.5 text-xs">
                          <div className="font-medium">
                            {s.index}. {s.action}
                          </div>
                          {s.expected && (
                            <div className="mt-1 text-muted-foreground">预期：{s.expected}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Upgrade Snapshot Form */}
                  <div className="rounded-lg border border-border p-4 space-y-3">
                    <div className="text-xs font-semibold">
                      迭代编辑（保存将自动生成不可变快照 @v{data.testCase.currentVersionNo + 1}）
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">用例标题</label>
                      <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="space-y-1">
                        <label className="text-xs text-muted-foreground">测试设计方法论（designMethod）</label>
                        <Select
                          value={editDesignMethod}
                          onValueChange={(v) => setEditDesignMethod(v as DesignMethod)}
                        >
                          <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {DESIGN_METHOD_CATALOG.map((m) => (
                              <SelectItem key={m.id} value={m.id}>
                                {m.shortCode} · {m.label}（{m.englishName}）
                              </SelectItem>
                            ))}
                            <SelectItem value="unspecified">未标注</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs text-muted-foreground">需求/规则锚点（requirementRef）</label>
                        <Input
                          placeholder="如：PRD#2.1 手机号登录"
                          value={editRequirementRef}
                          onChange={(e) => setEditRequirementRef(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">预期结果</label>
                      <Textarea
                        value={editExpected}
                        onChange={(e) => setEditExpected(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">变更说明（Change Note）</label>
                      <Input
                        placeholder="例：v1.2 新增会员折扣叠加规则"
                        value={changeNote}
                        onChange={(e) => setChangeNote(e.target.value)}
                      />
                    </div>
                    <Button
                      size="sm"
                      onClick={() => upgradeMutation.mutate()}
                      disabled={upgradeMutation.isPending}
                    >
                      保存并派生新快照版本
                    </Button>
                  </div>
                </TabsContent>

                <TabsContent value="diff" className="space-y-4">
                  {data.versions.length < 2 ? (
                    <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                      该用例当前仅有 @v1 一个快照版本，暂无历史差异对比。
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 text-xs">
                        <span>对比快照：</span>
                        <Select
                          value={String(diffFrom)}
                          onValueChange={(v) => setDiffFrom(Number(v))}
                        >
                          <SelectTrigger className="w-28 font-mono"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {data.versions.map((v) => (
                              <SelectItem key={v.versionNo} value={String(v.versionNo)}>
                                @v{v.versionNo}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <span>→</span>
                        <Select
                          value={String(diffTo)}
                          onValueChange={(v) => setDiffTo(Number(v))}
                        >
                          <SelectTrigger className="w-28 font-mono"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {data.versions.map((v) => (
                              <SelectItem key={v.versionNo} value={String(v.versionNo)}>
                                @v{v.versionNo}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {diffData && (
                        <div className="space-y-2.5">
                          {diffData.fields.map((f) => (
                            <div
                              key={f.field}
                              className={cn(
                                'rounded-lg border overflow-hidden text-xs',
                                f.changed ? 'border-amber-500/40' : 'border-border opacity-70',
                              )}
                            >
                              <div className="flex items-center justify-between bg-muted/50 px-3 py-1.5 font-medium">
                                <span>{f.label}</span>
                                <Badge variant={f.changed ? 'flaky' : 'muted'}>
                                  {f.changed ? '已变更' : '未变更'}
                                </Badge>
                              </div>
                              <div className="grid grid-cols-2 divide-x divide-border">
                                <pre className="whitespace-pre-wrap bg-rose-500/[0.04] p-2.5 font-sans text-[11px]">
                                  {f.before || '（空）'}
                                </pre>
                                <pre className="whitespace-pre-wrap bg-emerald-500/[0.04] p-2.5 font-sans text-[11px]">
                                  {f.after || '（空）'}
                                </pre>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </TabsContent>

                <TabsContent value="timeline" className="space-y-3">
                  {data.timeline.map((ev, idx) => (
                    <div
                      key={idx}
                      className="relative flex gap-3 rounded-lg border border-border p-3 text-xs"
                    >
                      <div className="mt-0.5">
                        <Badge
                          variant={
                            ev.kind === 'fix_attempt'
                              ? 'info'
                              : ev.status === 'passed'
                                ? 'passed'
                                : ev.status === 'failed'
                                  ? 'failed'
                                  : 'stale'
                          }
                        >
                          {ev.kind === 'version_created'
                            ? '快照'
                            : ev.kind === 'fix_attempt'
                              ? 'AI 修复'
                              : '执行'}
                        </Badge>
                      </div>
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">{ev.title}</span>
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {formatDateTime(ev.timestamp)}
                          </span>
                        </div>
                        <p className="text-muted-foreground">{ev.detail}</p>
                      </div>
                    </div>
                  ))}
                </TabsContent>
              </Tabs>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
