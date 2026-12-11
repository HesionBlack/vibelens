import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bot,
  Check,
  Compass,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  DESIGN_METHOD_CATALOG,
  METHODOLOGY_TEMPLATES,
  type AutoReviewPolicy,
  type DesignMethod,
  type MethodologyPolicy,
  type Priority,
  type QualityGateRules,
} from '@vibelens/shared';
import { useWorkspace } from '@/context/WorkspaceContext';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { DeleteVersionDialog, ManageVersionsDialog } from '@/components/biz/VersionDialogs';
import { EnvironmentManagerCard } from '@/components/biz/EnvironmentManagerCard';
import { Separator } from '@/components/ui/separator';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const ALL_PRIORITIES: Priority[] = ['P0', 'P1', 'P2', 'P3'];

const REVIEW_PRESETS: Array<{
  id: string;
  title: string;
  desc: string;
  policy: AutoReviewPolicy;
}> = [
  {
    id: 'balanced',
    title: '稳健分级（推荐）',
    desc: 'P1/P2/P3 体检达标自动 AI 放行；P0 核心与高风险告警转人工复核',
    policy: {
      enabled: true,
      autoApprovePriorities: ['P1', 'P2', 'P3'],
      minQualityScore: 80,
      requireHumanOnP0: true,
      requireHumanOnDowngrade: true,
      requireHumanOnQualityWarning: true,
      autoApproveUnchangedRegression: true,
    },
  },
  {
    id: 'turbo',
    title: '极致效率（全级别 AI 自动审）',
    desc: 'P0~P3 全部由 AI 规则初审放行，仅拦截高风险“测试剧场”与缩水变更',
    policy: {
      enabled: true,
      autoApprovePriorities: ['P0', 'P1', 'P2', 'P3'],
      minQualityScore: 75,
      requireHumanOnP0: false,
      requireHumanOnDowngrade: true,
      requireHumanOnQualityWarning: true,
      autoApproveUnchangedRegression: true,
    },
  },
  {
    id: 'strict',
    title: '严格人工审核',
    desc: '关闭 AI 自动放行，所有新入库或变更用例均需人工审核',
    policy: {
      enabled: false,
      autoApprovePriorities: [],
      minQualityScore: 90,
      requireHumanOnP0: true,
      requireHumanOnDowngrade: true,
      requireHumanOnQualityWarning: true,
      autoApproveUnchangedRegression: false,
    },
  },
];

export function SettingsPage() {
  const qc = useQueryClient();
  const {
    projects,
    versions,
    projectKey,
    versionName,
    activeProject,
    activeVersion,
    setProjectKey,
    setVersionName,
  } = useWorkspace();

  const [manageVerOpen, setManageVerOpen] = useState(false);
  const [deleteVerOpen, setDeleteVerOpen] = useState(false);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmKey, setDeleteConfirmKey] = useState('');

  const [policy, setPolicy] = useState<AutoReviewPolicy>(REVIEW_PRESETS[0].policy);
  const [methodologyPolicy, setMethodologyPolicy] = useState<MethodologyPolicy>(
    METHODOLOGY_TEMPLATES[0].policy,
  );
  const [gateRules, setGateRules] = useState<QualityGateRules>({
    p0MustPassRate: 100,
    minOverallPassRate: 95,
    maxNewRegressions: 0,
    maxUntriagedFailures: 0,
    blockOnStaleCases: false,
  });
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const { data: fetchedPolicy } = useQuery({
    queryKey: ['review-policy', projectKey],
    queryFn: () => api.getReviewPolicy(projectKey),
    enabled: Boolean(projectKey),
  });

  const { data: fetchedMethodology } = useQuery({
    queryKey: ['methodology-policy', projectKey],
    queryFn: () => api.getMethodologyPolicy(projectKey),
    enabled: Boolean(projectKey),
  });

  const { data: fetchedGate } = useQuery({
    queryKey: ['gate-rules', projectKey],
    queryFn: () => api.getQualityGateRules(projectKey),
    enabled: Boolean(projectKey),
  });

  useEffect(() => {
    if (fetchedPolicy) setPolicy(fetchedPolicy);
  }, [fetchedPolicy]);

  useEffect(() => {
    if (fetchedMethodology) setMethodologyPolicy(fetchedMethodology);
  }, [fetchedMethodology]);

  useEffect(() => {
    if (fetchedGate) setGateRules(fetchedGate);
  }, [fetchedGate]);

  const showToast = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 3500);
  };

  const savePolicyMutation = useMutation({
    mutationFn: () => api.updateReviewPolicy(projectKey, policy),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['review-policy', projectKey] });
      showToast('AI 自动审核策略已保存');
    },
  });

  const saveAndRunAutoReviewMutation = useMutation({
    mutationFn: async () => {
      await api.updateReviewPolicy(projectKey, policy);
      return api.autoReviewCases(projectKey, versionName || undefined, false);
    },
    onSuccess: (res) => {
      qc.invalidateQueries();
      showToast(
        `策略已生效：评估 ${res.evaluated} 条用例 → AI 放行 ${res.aiApproved} 条，需人工复核 ${res.needsHuman} 条`,
      );
    },
  });

  const saveGateMutation = useMutation({
    mutationFn: () => api.updateQualityGate(projectKey, gateRules),
    onSuccess: () => {
      qc.invalidateQueries();
      showToast('发布质量门禁规则已更新');
    },
  });

  const saveMethodologyMutation = useMutation({
    mutationFn: () => api.updateMethodologyPolicy(projectKey, methodologyPolicy),
    onSuccess: () => {
      qc.invalidateQueries();
      showToast('测试设计方法论基线已保存，AI 提示词与覆盖体检已同步更新');
    },
  });

  const deleteProjectMutation = useMutation({
    mutationFn: () => api.deleteProject(projectKey),
    onSuccess: () => {
      const remaining = projects.filter((p) => p.key !== projectKey);
      setDeleteDialogOpen(false);
      setDeleteConfirmKey('');
      if (remaining.length > 0) {
        setProjectKey(remaining[0].key);
      } else {
        setProjectKey('');
        setVersionName('');
      }
      qc.invalidateQueries();
    },
  });

  const cycleMethodLevel = (methodId: DesignMethod) => {
    setMethodologyPolicy((prev) => {
      const isReq = prev.requiredMethods.includes(methodId);
      const isRec = prev.recommendedMethods.includes(methodId);
      if (isReq) {
        return {
          ...prev,
          templateId: 'custom',
          requiredMethods: prev.requiredMethods.filter((m) => m !== methodId),
          recommendedMethods: Array.from(new Set([...prev.recommendedMethods, methodId])),
        };
      }
      if (isRec) {
        return {
          ...prev,
          templateId: 'custom',
          recommendedMethods: prev.recommendedMethods.filter((m) => m !== methodId),
        };
      }
      return {
        ...prev,
        templateId: 'custom',
        requiredMethods: Array.from(new Set([...prev.requiredMethods, methodId])),
      };
    });
  };

  const togglePriority = (p: Priority) => {
    setPolicy((prev) => {
      const exists = prev.autoApprovePriorities.includes(p);
      const nextList = exists
        ? prev.autoApprovePriorities.filter((x) => x !== p)
        : [...prev.autoApprovePriorities, p];
      return {
        ...prev,
        autoApprovePriorities: nextList,
        ...(p === 'P0' ? { requireHumanOnP0: exists } : {}),
      };
    });
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">系统设置与自动化策略</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            为当前项目 <span className="font-mono font-semibold">{activeProject?.name || projectKey}</span> 配置{' '}
            <strong>AI 用例分级自动审核策略</strong> 与 <strong>发布质量门禁规则</strong>，降低人工重复评审成本。
          </p>
        </div>
        {savedNotice && (
          <Badge variant="passed" className="px-3 py-1 text-xs">
            <Check className="size-3.5" />
            {savedNotice}
          </Badge>
        )}
      </div>

      {/* Card 1: AI Auto-Review Policy */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-1.5">
                <Bot className="size-4 text-primary" />
                AI 用例分级自动审核策略（Auto-Review Policy）
              </CardTitle>
              <CardDescription className="mt-0.5">
                新用例经 CLI 入库或跨版本升级时自动运行静态质量体检，按以下策略自动分流为「AI 已审」或「需人工复核」。
              </CardDescription>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground">启用自动初审</span>
              <Switch
                checked={policy.enabled}
                onCheckedChange={(v) => setPolicy((p) => ({ ...p, enabled: v }))}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Presets */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-muted-foreground">快速策略预设</div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {REVIEW_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setPolicy(preset.policy)}
                  className="rounded-lg border border-border bg-muted/25 p-3 text-left transition-colors hover:border-primary/60 hover:bg-accent/50 cursor-pointer"
                >
                  <div className="text-xs font-semibold">{preset.title}</div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {preset.desc}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <Separator />

          {/* Granular Controls */}
          <div className={cn('space-y-4', !policy.enabled && 'opacity-50 pointer-events-none')}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium">允许 AI 自动放行的用例优先级</div>
                <p className="text-[11px] text-muted-foreground">
                  勾选的优先级在通过质量体检后将直接标记为 <code className="font-mono">ai_approved</code>
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {ALL_PRIORITIES.map((p) => {
                  const active = policy.autoApprovePriorities.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => togglePriority(p)}
                      className={cn(
                        'h-8 w-12 rounded-md border text-xs font-mono font-semibold transition-colors cursor-pointer',
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-muted-foreground hover:bg-accent',
                      )}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium">最低自动放行质量体检分（0 ~ 100）</div>
                <p className="text-[11px] text-muted-foreground">
                  低于该分数的用例自动转入「需人工复核」队列（缺步骤、预期空泛等将扣分）
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  className="w-24 text-center font-mono"
                  value={policy.minQualityScore}
                  onChange={(e) =>
                    setPolicy((prev) => ({
                      ...prev,
                      minQualityScore: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                    }))
                  }
                />
                <span className="text-xs text-muted-foreground">分</span>
              </div>
            </div>

            <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium">P0 核心用例强制人工把关</div>
                  <p className="text-[11px] text-muted-foreground">
                    开启后，所有 P0 关键业务/合规/安全用例默认转人工复核；关闭后 P0 也可由 AI 自动放行
                  </p>
                </div>
                <Switch
                  checked={policy.requireHumanOnP0}
                  onCheckedChange={(v) =>
                    setPolicy((prev) => ({
                      ...prev,
                      requireHumanOnP0: v,
                      autoApprovePriorities: v
                        ? prev.autoApprovePriorities.filter((x) => x !== 'P0')
                        : Array.from(new Set(['P0', ...prev.autoApprovePriorities])) as Priority[],
                    }))
                  }
                />
              </div>

              <Separator />

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium">跨版本升级疑似“弱化验收标准”强制转人工</div>
                  <p className="text-[11px] text-muted-foreground">
                    检测到快照升级时步骤数减少或预期结果大幅缩水，禁止 AI 静默放行
                  </p>
                </div>
                <Switch
                  checked={policy.requireHumanOnDowngrade}
                  onCheckedChange={(v) => setPolicy((prev) => ({ ...prev, requireHumanOnDowngrade: v }))}
                />
              </div>

              <Separator />

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium">高风险“测试剧场”规则告警强制转人工</div>
                  <p className="text-[11px] text-muted-foreground">
                    拦截空预期结果或“正常/成功/OK”等不可断言描述
                  </p>
                </div>
                <Switch
                  checked={policy.requireHumanOnQualityWarning}
                  onCheckedChange={(v) =>
                    setPolicy((prev) => ({ ...prev, requireHumanOnQualityWarning: v }))
                  }
                />
              </div>

              <Separator />

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium">未变更的回归基线用例自动放行</div>
                  <p className="text-[11px] text-muted-foreground">
                    从上一版本继承且未修改内容的 Regression 用例直接 AI 放行，避免重复人工审核
                  </p>
                </div>
                <Switch
                  checked={policy.autoApproveUnchangedRegression}
                  onCheckedChange={(v) =>
                    setPolicy((prev) => ({ ...prev, autoApproveUnchangedRegression: v }))
                  }
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => savePolicyMutation.mutate()}
              disabled={savePolicyMutation.isPending}
            >
              仅保存策略
            </Button>
            <Button
              size="sm"
              onClick={() => saveAndRunAutoReviewMutation.mutate()}
              disabled={saveAndRunAutoReviewMutation.isPending}
            >
              <Sparkles className="size-3.5" />
              保存并立即对当前版本执行 AI 初审
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Card 2: Testing Methodology Baseline */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            <Compass className="size-4 text-sky-600 dark:text-sky-400" />
            测试设计方法论基线（ISTQB + 风险驱动 + 测试金字塔）
          </CardTitle>
          <CardDescription>
            配置项目必选/推荐测试方法论；保存后将<strong>自动注入「AI 工具对接中心」的生成提示词</strong>，并驱动用例库与 CLI <code className="font-mono">vibelens case coverage</code> 的覆盖盲区检查。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Methodology Presets */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-muted-foreground">按系统类型选择方法论预设</div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {METHODOLOGY_TEMPLATES.map((tpl) => {
                const selected = methodologyPolicy.templateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setMethodologyPolicy(tpl.policy)}
                    className={cn(
                      'rounded-lg border p-3 text-left transition-colors cursor-pointer',
                      selected
                        ? 'border-primary bg-primary/5'
                        : 'border-border bg-muted/25 hover:border-primary/60 hover:bg-accent/50',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{tpl.title}</span>
                      {selected && <Badge variant="info">当前模板</Badge>}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                      {tpl.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <Separator />

          {/* Method Matrix Toggle */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-medium">方法论覆盖等级（点击卡片循环切换：必选 → 推荐 → 忽略）</div>
                <p className="text-[11px] text-muted-foreground">
                  标记为「必选」的方法论若在某功能模块下为 0 条，将在用例库与 CLI 体检中提示补全。
                </p>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <Badge variant="info">必选 ({methodologyPolicy.requiredMethods.length})</Badge>
                <Badge variant="outline">推荐 ({methodologyPolicy.recommendedMethods.length})</Badge>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {DESIGN_METHOD_CATALOG.map((m) => {
                const isReq = methodologyPolicy.requiredMethods.includes(m.id);
                const isRec = methodologyPolicy.recommendedMethods.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => cycleMethodLevel(m.id)}
                    className={cn(
                      'rounded-lg border p-2.5 text-left transition-colors cursor-pointer',
                      isReq
                        ? 'border-sky-500/60 bg-sky-500/10'
                        : isRec
                          ? 'border-border bg-muted/40'
                          : 'border-dashed border-border/70 opacity-60 hover:opacity-90',
                    )}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-semibold">
                        <span className="font-mono text-[11px] text-muted-foreground mr-1">
                          {m.shortCode}
                        </span>
                        {m.label}
                      </span>
                      <Badge variant={isReq ? 'info' : isRec ? 'outline' : 'muted'}>
                        {isReq ? '必选' : isRec ? '推荐' : '忽略'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[10px] leading-snug text-muted-foreground line-clamp-2">
                      {m.whenToUse}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium">未标注 designMethod 时在质量体检中提醒扣分</div>
                <p className="text-[11px] text-muted-foreground">
                  开启后，AI 或人工入库未声明测试方法论的用例将扣 6 分并提示补充标注
                </p>
              </div>
              <Switch
                checked={methodologyPolicy.requireDesignMethodTag}
                onCheckedChange={(v) =>
                  setMethodologyPolicy((prev) => ({ ...prev, requireDesignMethodTag: v }))
                }
              />
            </div>

            <Separator />

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium">要求每条用例标注需求/规则锚点（requirementRef，防 AI 幻觉）</div>
                <p className="text-[11px] text-muted-foreground">
                  开启后，缺少 PRD/规则依据将体检扣分；若既无需求锚点又无自动化定位，触发高风险“孤立脑补用例”告警并强制转人工
                </p>
              </div>
              <Switch
                checked={methodologyPolicy.requireRequirementRef}
                onCheckedChange={(v) =>
                  setMethodologyPolicy((prev) => ({ ...prev, requireRequirementRef: v }))
                }
              />
            </div>

            <Separator />

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium">启用测试金字塔分层约束（Testing Trophy）</div>
                <p className="text-[11px] text-muted-foreground">
                  引导 AI 将纯校验/边界/判定表逻辑下沉到 Unit/API，并在 E2E 占比过高时告警
                </p>
              </div>
              <Switch
                checked={methodologyPolicy.enforceTestPyramidGuidance}
                onCheckedChange={(v) =>
                  setMethodologyPolicy((prev) => ({ ...prev, enforceTestPyramidGuidance: v }))
                }
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium">项目专属补充测试规范（自动注入 AI 用例生成提示词）</label>
            <Textarea
              rows={2}
              placeholder="例如：所有保险文案合规检测必须覆盖通过/提示/强拦截三类分支；写接口需验证幂等与越权拦截..."
              value={methodologyPolicy.customRules}
              onChange={(e) =>
                setMethodologyPolicy((prev) => ({
                  ...prev,
                  templateId: 'custom',
                  customRules: e.target.value,
                }))
              }
            />
          </div>

          <div className="flex justify-end">
            <Button
              size="sm"
              onClick={() => saveMethodologyMutation.mutate()}
              disabled={saveMethodologyMutation.isPending}
            >
              <Compass className="size-3.5" />
              保存测试方法论基线
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Card 2.5: Multi-Environment Management */}
      <EnvironmentManagerCard projectKey={projectKey} />

      {/* Card 3: Quality Gate Rules */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            <ShieldCheck className="size-4 text-emerald-600 dark:text-emerald-400" />
            发布质量门禁规则（Quality Gate）
          </CardTitle>
          <CardDescription>
            页面质量门禁与 CLI 命令 <code className="font-mono">vibelens gate check</code> 共用以下规则。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium">P0 核心用例最低通过率（%）</label>
              <Input
                type="number"
                min={0}
                max={100}
                className="font-mono"
                value={gateRules.p0MustPassRate}
                onChange={(e) =>
                  setGateRules((r) => ({ ...r, p0MustPassRate: Number(e.target.value) || 0 }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">版本总体有效最低通过率（%）</label>
              <Input
                type="number"
                min={0}
                max={100}
                className="font-mono"
                value={gateRules.minOverallPassRate}
                onChange={(e) =>
                  setGateRules((r) => ({ ...r, minOverallPassRate: Number(e.target.value) || 0 }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">允许跨版本新增回归上限（条）</label>
              <Input
                type="number"
                min={0}
                className="font-mono"
                value={gateRules.maxNewRegressions}
                onChange={(e) =>
                  setGateRules((r) => ({ ...r, maxNewRegressions: Number(e.target.value) || 0 }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium">允许未豁免失败用例上限（条）</label>
              <Input
                type="number"
                min={0}
                className="font-mono"
                value={gateRules.maxUntriagedFailures}
                onChange={(e) =>
                  setGateRules((r) => ({ ...r, maxUntriagedFailures: Number(e.target.value) || 0 }))
                }
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 p-3">
            <div>
              <div className="text-xs font-medium">存在 Stale 待复核过期用例时阻断发布</div>
              <p className="text-[11px] text-muted-foreground">
                开启后，需先确认所有被代码变更标为 Stale 的用例才能通过门禁
              </p>
            </div>
            <Switch
              checked={gateRules.blockOnStaleCases}
              onCheckedChange={(v) => setGateRules((r) => ({ ...r, blockOnStaleCases: v }))}
            />
          </div>

          <div className="flex justify-end">
            <Button
              size="sm"
              onClick={() => saveGateMutation.mutate()}
              disabled={saveGateMutation.isPending}
            >
              <SlidersHorizontal className="size-3.5" />
              保存门禁规则
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Card 4: Danger Zone — Delete Version / Project */}
      <Card className="border-rose-500/35">
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
            <AlertTriangle className="size-4" />
            危险操作区 · 版本与项目删除
          </CardTitle>
          <CardDescription>
            支持单独删除项目 <span className="font-mono font-semibold">{activeProject?.name || projectKey}</span>{' '}
            下的任意迭代版本，或永久删除整个项目。均不会影响磁盘源代码目录。
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* Delete Version Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 p-3">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold">
                删除或管理迭代版本（当前 {versions.length} 个版本）
              </div>
              <p className="text-[11px] text-muted-foreground">
                {versionName
                  ? `可单独删除当前版本 ${versionName}（不影响其他版本与主干用例库），或打开版本治理列表批量管理。`
                  : '当前项目暂无可删除版本。'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {versions.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => setManageVerOpen(true)}>
                  <SlidersHorizontal className="size-3.5" />
                  管理全部版本
                </Button>
              )}
              {versionName && (
                <Button size="sm" variant="destructive" onClick={() => setDeleteVerOpen(true)}>
                  <Trash2 className="size-3.5" />
                  删除版本 {versionName}
                </Button>
              )}
            </div>
          </div>

          {/* Delete Project Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/25 bg-rose-500/[0.03] p-3">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                永久删除当前项目（{projectKey}）
              </div>
              <p className="text-[11px] text-muted-foreground">
                将永久移除该项目下的全部迭代版本、任务看板、决策记录、测试用例、执行历史与本地证据文件。
              </p>
            </div>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                setDeleteConfirmKey('');
                setDeleteDialogOpen(true);
              }}
            >
              <Trash2 className="size-3.5" />
              删除此项目
            </Button>
          </div>
        </CardContent>
      </Card>

      <ManageVersionsDialog
        open={manageVerOpen}
        onOpenChange={setManageVerOpen}
        projectKey={projectKey}
        versions={versions}
        activeVersionName={versionName}
        onSelectVersion={setVersionName}
      />

      <DeleteVersionDialog
        open={deleteVerOpen}
        onOpenChange={setDeleteVerOpen}
        projectKey={projectKey}
        projectName={activeProject?.name}
        version={activeVersion}
        versions={versions}
        onDeleted={setVersionName}
      />

      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="size-4" />
              确认永久删除项目
            </DialogTitle>
            <DialogDescription>
              请输入项目标识 <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{projectKey}</code> 以确认永久删除{' '}
              <strong className="text-foreground">{activeProject?.name || projectKey}</strong>。
            </DialogDescription>
          </DialogHeader>
          <Input
            placeholder={projectKey}
            value={deleteConfirmKey}
            onChange={(e) => setDeleteConfirmKey(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
              取消
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteProjectMutation.mutate()}
              disabled={deleteConfirmKey.trim() !== projectKey || deleteProjectMutation.isPending}
            >
              <Trash2 className="size-3.5" />
              {deleteProjectMutation.isPending ? '删除中...' : '确认永久删除'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
