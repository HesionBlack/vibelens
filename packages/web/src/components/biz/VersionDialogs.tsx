import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  GitBranch,
  Info,
  Pencil,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  analyzeVersionHealth,
  parseSemver,
  suggestNextVersions,
  validateVersionCandidate,
  type PreviousVersionAction,
  type ReleaseVersionDTO,
  type SemverBumpType,
  type VersionStatus,
} from '@vibelens/shared';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export const VERSION_STATUS_META: Record<
  VersionStatus,
  { label: string; dotClass: string; badgeClass: string }
> = {
  planning: {
    label: '规划中',
    dotClass: 'bg-sky-500',
    badgeClass: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  testing: {
    label: '迭代中',
    dotClass: 'bg-amber-500',
    badgeClass: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  released: {
    label: '已发布',
    dotClass: 'bg-emerald-500',
    badgeClass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  archived: {
    label: '已归档',
    dotClass: 'bg-zinc-400',
    badgeClass: 'border-border bg-muted text-muted-foreground',
  },
};

export function CutVersionDialog({
  open,
  onOpenChange,
  projectKey,
  versions,
  activeVersionName,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectKey: string;
  versions: ReleaseVersionDTO[];
  activeVersionName: string;
  onCreated: (versionName: string) => void;
}) {
  const qc = useQueryClient();
  const versionsDesc = useMemo(() => [...versions].reverse(), [versions]);

  // Default parent to the newest non-archived version (or current active version)
  const defaultParent = useMemo(() => {
    if (versions.length === 0) return '__none__';
    const active = versions.find((v) => v.versionName === activeVersionName);
    if (active && active.status !== 'archived') return active.versionName;
    const latestNonArchived = versionsDesc.find((v) => v.status !== 'archived');
    return latestNonArchived?.versionName ?? versionsDesc[0].versionName;
  }, [versions, versionsDesc, activeVersionName]);

  const [parentVer, setParentVer] = useState<string>(defaultParent);
  const [selectedBump, setSelectedBump] = useState<SemverBumpType>('minor');
  const [verNameInput, setVerNameInput] = useState('');
  const [verBranchInput, setVerBranchInput] = useState('main');
  const [verNotesInput, setVerNotesInput] = useState('');
  const [prevAction, setPrevAction] = useState<PreviousVersionAction>('release');
  const [submitError, setSubmitError] = useState<string | null>(null);

  const existingNames = useMemo(() => versions.map((v) => v.versionName), [versions]);
  const parentObj = useMemo(
    () => (parentVer === '__none__' ? null : versions.find((v) => v.versionName === parentVer) ?? null),
    [versions, parentVer],
  );

  const nextGuide = useMemo(
    () => suggestNextVersions(existingNames, parentVer === '__none__' ? null : parentVer, 'rc'),
    [existingNames, parentVer],
  );

  // Reset wizard whenever opened or parent changes
  useEffect(() => {
    if (!open) return;
    setParentVer(defaultParent);
    setVerNotesInput('');
    setSubmitError(null);
  }, [open, defaultParent]);

  useEffect(() => {
    if (!open) return;
    const preferred =
      nextGuide.suggestions.find((s) => s.recommended) ?? nextGuide.suggestions[0];
    if (preferred) {
      setSelectedBump(preferred.bumpType);
      setVerNameInput(preferred.versionName);
      setVerBranchInput(preferred.recommendedBranch);
    }
    if (parentObj && (parentObj.status === 'testing' || parentObj.status === 'planning')) {
      setPrevAction('release');
    } else {
      setPrevAction('keep');
    }
  }, [open, parentVer, nextGuide, parentObj]);

  const validation = useMemo(
    () =>
      validateVersionCandidate({
        versionName: verNameInput,
        parentVersionName: parentVer === '__none__' ? null : parentVer,
        existingVersionNames: existingNames,
        allowNonStrict: false,
      }),
    [verNameInput, parentVer, existingNames],
  );

  const createMutation = useMutation({
    mutationFn: () =>
      api.createVersion(projectKey, {
        versionName: validation.canonicalName || verNameInput.trim(),
        parentVersionName: parentVer === '__none__' ? null : parentVer,
        gitBranch: verBranchInput.trim() || 'main',
        releaseNotes: verNotesInput.trim(),
        inheritScope: parentVer !== '__none__',
        previousVersionAction: parentObj ? prevAction : 'keep',
        strictSemver: true,
        status: 'testing',
      }),
    onSuccess: (v) => {
      qc.invalidateQueries();
      onCreated(v.versionName);
      onOpenChange(false);
      setSubmitError(null);
    },
    onError: (err) => {
      setSubmitError((err as Error).message || '创建版本失败');
    },
  });

  const phaseBadge =
    nextGuide.phase === 'initial'
      ? { text: '首次初始化 · 建议从 v0.1.0 孵化或 v1.0.0 起步', cls: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300' }
      : nextGuide.phase === 'zero_major_dev'
        ? { text: '0.y.z 孵化期 · 达到 MVP 后升 v1.0.0', cls: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300' }
        : { text: '1.x+ 正式演进期 · 严格遵循 SemVer 2.0.0', cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle>切出新迭代版本（SemVer 2.0.0 规范向导）</DialogTitle>
            <Badge variant="outline" className={cn('text-[10px]', phaseBadge.cls)}>
              {phaseBadge.text}
            </Badge>
          </div>
          <DialogDescription>
            根据本次改动的业务影响级别自动推算规范版本号，继承父版本回归基线，并可选自动收口上一版本状态。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Step 1: Parent Baseline */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">1. 选择继承的基线版本</label>
            <Select value={parentVer} onValueChange={setParentVer}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">空白版本（不继承历史用例基线）</SelectItem>
                {versionsDesc.map((v) => (
                  <SelectItem key={v.versionName} value={v.versionName}>
                    <span className="font-mono font-semibold">{v.versionName}</span>
                    <span className="ml-2 text-[11px] text-muted-foreground">
                      [{VERSION_STATUS_META[v.status].label}] · 继承其非废弃用例为回归基线
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Step 2: SemVer Change Type Cards */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">
              2. 选择本次迭代的变更级别（自动推荐标准版本号）
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {nextGuide.suggestions.map((sug) => {
                const active =
                  selectedBump === sug.bumpType && verNameInput.trim() === sug.versionName;
                return (
                  <button
                    key={sug.bumpType}
                    type="button"
                    onClick={() => {
                      setSelectedBump(sug.bumpType);
                      setVerNameInput(sug.versionName);
                      setVerBranchInput(sug.recommendedBranch);
                      setSubmitError(null);
                    }}
                    className={cn(
                      'rounded-lg border p-2.5 text-left transition-all cursor-pointer',
                      active
                        ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/40'
                        : 'border-border bg-card hover:border-primary/40 hover:bg-muted/30',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-foreground">
                        {sug.versionName}
                      </span>
                      <Badge
                        variant={sug.recommended ? 'default' : 'outline'}
                        className="text-[10px]"
                      >
                        {sug.shortTag}
                      </Badge>
                    </div>
                    <div className="mt-1 text-[11px] font-semibold text-foreground/90">
                      {sug.label}
                    </div>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">
                      {sug.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Version Input & Live SemVer Guard */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold">3. 新版本号（支持微调，自动严格校验）</label>
              <Input
                className="font-mono"
                placeholder="例如: v1.5.0 / v1.4.1 / v1.5.0-rc.1"
                value={verNameInput}
                onChange={(e) => {
                  setVerNameInput(e.target.value);
                  setSubmitError(null);
                }}
              />
              {verNameInput.trim() && (
                <div className="pt-0.5 text-[11px]">
                  {validation.valid ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="size-3.5" />
                      符合 SemVer 2.0.0 规范且严格递增
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5 text-rose-600 dark:text-rose-400">
                      <AlertTriangle className="size-3.5 shrink-0" />
                      <span>{validation.error}</span>
                      {validation.canonicalName &&
                        validation.canonicalName !== verNameInput.trim() && (
                          <button
                            type="button"
                            onClick={() => setVerNameInput(validation.canonicalName!)}
                            className="inline-flex items-center gap-0.5 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary hover:bg-primary/20 cursor-pointer"
                          >
                            <Wand2 className="size-2.5" />
                            改为 {validation.canonicalName}
                          </button>
                        )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold">关联 Git 分支</label>
              <Input
                className="font-mono"
                placeholder="例如: feat/v1.5.0"
                value={verBranchInput}
                onChange={(e) => setVerBranchInput(e.target.value)}
              />
            </div>
          </div>

          {/* Step 4: Parent Lifecycle Closure */}
          {parentObj && (parentObj.status === 'testing' || parentObj.status === 'planning') && (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/[0.05] p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                <Sparkles className="size-3.5" />
                <span>
                  父版本 <code className="font-mono">{parentObj.versionName}</code> 当前仍为「
                  {VERSION_STATUS_META[parentObj.status].label}」，切版时同步处理：
                </span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 text-[11px]">
                {(
                  [
                    {
                      id: 'release' as const,
                      title: '标为「已发布」(推荐)',
                      desc: '已完成交付，锁定历史基线',
                    },
                    {
                      id: 'archive' as const,
                      title: '标为「已归档」',
                      desc: '实验/过渡版本不再活跃维护',
                    },
                    {
                      id: 'keep' as const,
                      title: '保持「迭代中」',
                      desc: '需要与新版本并行开发测试',
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPrevAction(opt.id)}
                    className={cn(
                      'rounded-md border px-2.5 py-2 text-left transition-colors cursor-pointer',
                      prevAction === opt.id
                        ? 'border-primary bg-background font-medium shadow-2xs'
                        : 'border-border/70 bg-background/50 text-muted-foreground hover:bg-background',
                    )}
                  >
                    <div className="font-semibold text-foreground">{opt.title}</div>
                    <div className="mt-0.5 text-[10px] text-muted-foreground">{opt.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Release notes */}
          <div className="space-y-1">
            <label className="text-xs font-semibold">版本变更说明</label>
            <Textarea
              rows={2}
              placeholder="简述本版本的核心目标、新增模块或缺陷修复范围..."
              value={verNotesInput}
              onChange={(e) => setVerNotesInput(e.target.value)}
            />
          </div>

          {/* Concise SemVer 2.0.0 Cheat Sheet */}
          <div className="rounded-lg border border-border bg-muted/35 px-3 py-2 text-[11px] text-muted-foreground flex items-start gap-2">
            <Info className="size-3.5 shrink-0 mt-0.5 text-primary" />
            <div className="leading-relaxed">
              <strong className="text-foreground">SemVer 2.0.0 速查：</strong>
              格式为 <code className="font-mono text-foreground">vMAJOR.MINOR.PATCH</code>。
              未正式上线用 <code className="font-mono">0.y.z</code> 孵化；上线后{' '}
              <code className="font-mono">PATCH(+0.0.1)</code> 修 Bug，
              <code className="font-mono">MINOR(+0.1.0)</code> 加兼容功能，
              <code className="font-mono">MAJOR(+1.0.0)</code> 做破坏性重构，灰度提测加{' '}
              <code className="font-mono">-rc.1</code>。
            </div>
          </div>

          {submitError && (
            <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {submitError}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            onClick={() => createMutation.mutate()}
            disabled={!validation.valid || createMutation.isPending}
          >
            {createMutation.isPending ? '创建中...' : `创建 ${validation.canonicalName || '新版本'}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ManageVersionsDialog({
  open,
  onOpenChange,
  projectKey,
  versions,
  activeVersionName,
  onSelectVersion,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectKey: string;
  versions: ReleaseVersionDTO[];
  activeVersionName: string;
  onSelectVersion: (versionName: string) => void;
}) {
  const qc = useQueryClient();
  const versionsDesc = useMemo(() => [...versions].reverse(), [versions]);
  const healthIssues = useMemo(() => analyzeVersionHealth(versions), [versions]);

  const [editingName, setEditingName] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Older active versions (keep the newest active version untouched)
  const staleActiveVersions = useMemo(() => {
    const actives = versionsDesc.filter(
      (v) => v.status === 'testing' || v.status === 'planning',
    );
    return actives.slice(1); // all except the newest active one
  }, [versionsDesc]);

  const updateMutation = useMutation({
    mutationFn: (params: {
      versionName: string;
      status?: VersionStatus;
      newVersionName?: string;
    }) =>
      api.updateVersion(projectKey, params.versionName, {
        status: params.status,
        newVersionName: params.newVersionName,
        strictSemver: true,
      }),
    onSuccess: (updated, vars) => {
      qc.invalidateQueries();
      if (vars.newVersionName && activeVersionName === vars.versionName) {
        onSelectVersion(updated.versionName);
      }
      setEditingName(null);
      setErrorMsg(null);
      setNotice(
        vars.newVersionName
          ? `已将版本号 ${vars.versionName} 规范重命名为 ${updated.versionName}`
          : `已更新 ${updated.versionName} 状态为「${VERSION_STATUS_META[updated.status].label}」`,
      );
    },
    onError: (err) => {
      setErrorMsg((err as Error).message || '更新版本失败');
    },
  });

  const batchStatusMutation = useMutation({
    mutationFn: (params: { versionNames: string[]; status: VersionStatus }) =>
      api.batchUpdateVersionStatus(projectKey, params.versionNames, params.status),
    onSuccess: (res, vars) => {
      qc.invalidateQueries();
      setErrorMsg(null);
      setNotice(
        `已批量将 ${res.updated} 个历史版本更新为「${VERSION_STATUS_META[vars.status].label}」`,
      );
    },
    onError: (err) => {
      setErrorMsg((err as Error).message || '批量更新失败');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (versionName: string) => api.deleteVersion(projectKey, versionName),
    onSuccess: (_res, deletedName) => {
      qc.invalidateQueries();
      setConfirmDelete(null);
      setErrorMsg(null);
      setNotice(`已删除版本 ${deletedName}`);
      if (activeVersionName === deletedName) {
        const remaining = versionsDesc.filter((v) => v.versionName !== deletedName);
        onSelectVersion(remaining.length > 0 ? remaining[0].versionName : '');
      }
    },
    onError: (err) => {
      setErrorMsg((err as Error).message || '删除版本失败');
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitBranch className="size-4 text-primary" />
            <span>版本迭代管理与 SemVer 规范治理</span>
          </DialogTitle>
          <DialogDescription>
            所有版本按 SemVer 2.0.0 语义降序排列（最新版本置顶）。可随时规范化旧版本号、收口历史迭代状态或清理误建实验版本。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {/* Health Audit & One-Click Governance */}
          {healthIssues.length > 0 && (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/[0.06] p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="size-4" />
                  <span>检测到 {healthIssues.length} 项版本号 / 状态治理建议</span>
                </div>
                {staleActiveVersions.length > 0 && (
                  <Button
                    size="sm"
                    variant="default"
                    className="h-7 text-[11px]"
                    disabled={batchStatusMutation.isPending}
                    onClick={() =>
                      batchStatusMutation.mutate({
                        versionNames: staleActiveVersions.map((v) => v.versionName),
                        status: 'released',
                      })
                    }
                  >
                    <CheckCircle2 className="size-3.5" />
                    一键将 {staleActiveVersions.length} 个历史旧版标为「已发布」
                  </Button>
                )}
              </div>
              <ul className="space-y-1 text-[11px] text-amber-900/90 dark:text-amber-200/90">
                {healthIssues.map((issue, idx) => (
                  <li key={idx} className="flex flex-wrap items-center gap-1.5">
                    <span>• {issue.message}</span>
                    {issue.code === 'non_strict_semver' &&
                      issue.versionName &&
                      issue.suggestedName &&
                      !versions.some((v) => v.versionName === issue.suggestedName) && (
                        <button
                          type="button"
                          onClick={() =>
                            updateMutation.mutate({
                              versionName: issue.versionName!,
                              newVersionName: issue.suggestedName!,
                            })
                          }
                          className="inline-flex items-center gap-0.5 rounded bg-amber-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white hover:bg-amber-700 cursor-pointer"
                        >
                          <Wand2 className="size-2.5" />
                          规范为 {issue.suggestedName}
                        </button>
                      )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(notice || errorMsg) && (
            <div
              className={cn(
                'flex items-center justify-between rounded-md px-3 py-2 text-xs',
                errorMsg
                  ? 'border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  : 'border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
              )}
            >
              <span>{errorMsg || notice}</span>
              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setErrorMsg(null);
                }}
                className="opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}

          {/* Version Table */}
          <div className="overflow-hidden rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">版本号（SemVer 降序）</th>
                  <th className="px-3 py-2 font-medium">基线血缘</th>
                  <th className="px-3 py-2 font-medium">生命周期状态</th>
                  <th className="px-3 py-2 font-medium">用例 / 通过率</th>
                  <th className="px-3 py-2 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {versionsDesc.map((v) => {
                  const parsed = parseSemver(v.versionName);
                  const isEditing = editingName === v.versionName;
                  const isDeleting = confirmDelete === v.versionName;
                  return (
                    <tr
                      key={v.id}
                      className={cn(
                        'transition-colors hover:bg-muted/25',
                        v.versionName === activeVersionName && 'bg-primary/[0.03]',
                      )}
                    >
                      <td className="px-3 py-2.5">
                        {isEditing ? (
                          <div className="flex items-center gap-1">
                            <Input
                              className="h-7 w-32 font-mono text-xs"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && renameDraft.trim()) {
                                  updateMutation.mutate({
                                    versionName: v.versionName,
                                    newVersionName: renameDraft.trim(),
                                  });
                                }
                              }}
                            />
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-emerald-600"
                              disabled={!renameDraft.trim() || updateMutation.isPending}
                              onClick={() =>
                                updateMutation.mutate({
                                  versionName: v.versionName,
                                  newVersionName: renameDraft.trim(),
                                })
                              }
                            >
                              <Check className="size-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              onClick={() => setEditingName(null)}
                            >
                              <X className="size-3.5" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectVersion(v.versionName);
                                onOpenChange(false);
                              }}
                              className="font-mono font-semibold hover:text-primary hover:underline cursor-pointer"
                            >
                              {v.versionName}
                            </button>
                            {v.versionName === activeVersionName && (
                              <Badge variant="outline" className="text-[9px] px-1 py-0">
                                当前
                              </Badge>
                            )}
                            {parsed && !parsed.isStrict && (
                              <Badge
                                variant="outline"
                                className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[9px] px-1 py-0"
                              >
                                非标准→{parsed.normalized}
                              </Badge>
                            )}
                            {parsed?.isZeroMajor && (
                              <Badge variant="muted" className="text-[9px] px-1 py-0">
                                0.x 孵化
                              </Badge>
                            )}
                            {parsed?.isPrerelease && (
                              <Badge variant="info" className="text-[9px] px-1 py-0">
                                预发布
                              </Badge>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {v.parentVersionName ? `← ${v.parentVersionName}` : '根基线'}
                      </td>
                      <td className="px-3 py-2.5">
                        <Select
                          value={v.status}
                          onValueChange={(nextStatus) =>
                            updateMutation.mutate({
                              versionName: v.versionName,
                              status: nextStatus as VersionStatus,
                            })
                          }
                        >
                          <SelectTrigger className="h-7 w-28 text-[11px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(Object.keys(VERSION_STATUS_META) as VersionStatus[]).map((st) => (
                              <SelectItem key={st} value={st}>
                                <span className="inline-flex items-center gap-1.5">
                                  <span
                                    className={cn(
                                      'size-1.5 rounded-full',
                                      VERSION_STATUS_META[st].dotClass,
                                    )}
                                  />
                                  {VERSION_STATUS_META[st].label}
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                        {v.stats ? (
                          <span>
                            {v.stats.plannedTotal} 例 ·{' '}
                            <span
                              className={cn(
                                v.stats.executedTotal > 0 && v.stats.overallPassRate >= 100
                                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                  : '',
                              )}
                            >
                              {v.stats.executedTotal > 0 ? `${v.stats.overallPassRate}%` : '未测'}
                            </span>{' '}
                            ({v.stats.runCount} Run)
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          {!isEditing && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              title="重命名 / 规范化版本号"
                              onClick={() => {
                                setEditingName(v.versionName);
                                setRenameDraft(parsed?.normalized || v.versionName);
                              }}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                          )}
                          {v.status !== 'archived' && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              title="归档此版本"
                              onClick={() =>
                                updateMutation.mutate({
                                  versionName: v.versionName,
                                  status: 'archived',
                                })
                              }
                            >
                              <Archive className="size-3.5" />
                            </Button>
                          )}
                          {isDeleting ? (
                            <div className="inline-flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="destructive"
                                className="h-7 px-2 text-[10px]"
                                disabled={deleteMutation.isPending}
                                onClick={() => deleteMutation.mutate(v.versionName)}
                              >
                                确认删
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-6"
                                onClick={() => setConfirmDelete(null)}
                              >
                                <X className="size-3" />
                              </Button>
                            </div>
                          ) : (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7 text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10"
                              title="删除此版本"
                              onClick={() => setConfirmDelete(v.versionName)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteVersionDialog({
  open,
  onOpenChange,
  projectKey,
  projectName,
  version,
  versions,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectKey: string;
  projectName?: string;
  version?: ReleaseVersionDTO;
  versions: ReleaseVersionDTO[];
  onDeleted: (nextVersionName: string) => void;
}) {
  const qc = useQueryClient();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const deleteMutation = useMutation({
    mutationFn: () => api.deleteVersion(projectKey, version!.versionName),
    onSuccess: () => {
      const remainingDesc = [...versions]
        .reverse()
        .filter((v) => v.versionName !== version?.versionName);
      const nextVer =
        remainingDesc.find((v) => v.status === 'testing' || v.status === 'planning')?.versionName ??
        remainingDesc[0]?.versionName ??
        '';
      setErrorMsg(null);
      onOpenChange(false);
      onDeleted(nextVer);
      qc.invalidateQueries();
    },
    onError: (err) => {
      setErrorMsg((err as Error).message || '删除版本失败');
    },
  });

  if (!version) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
            <AlertTriangle className="size-4" />
            确认删除迭代版本
          </DialogTitle>
          <DialogDescription>
            即将从项目 <strong className="text-foreground">{projectName || projectKey}</strong>{' '}
            中永久删除版本{' '}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono font-semibold text-foreground">
              {version.versionName}
            </code>
            。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 rounded-lg border border-rose-500/25 bg-rose-500/[0.04] p-3 text-xs">
          <div className="font-medium text-foreground">
            此操作将移除该版本下的：开发任务、决策记录、测试计划、执行 Run 与该版本专属截图/GIF 证据。
          </div>
          <div className="text-[11px] text-muted-foreground">
            • 当前概览：{version.stats?.plannedTotal ?? 0} 条计划用例 · {version.stats?.runCount ?? 0} 次执行记录
            <br />• 安全说明：仅删除该版本数据，<strong>不会删除项目其他版本、主干用例库定义或磁盘源代码</strong>。
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            variant="destructive"
            onClick={() => deleteMutation.mutate()}
            disabled={deleteMutation.isPending}
          >
            <Trash2 className="size-3.5" />
            {deleteMutation.isPending ? '删除中...' : `确认删除 ${version.versionName}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
