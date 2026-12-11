import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Globe2, Pencil, Plus, Trash2 } from 'lucide-react';
import type { EnvironmentColor, ProjectEnvironmentDTO } from '@vibelens/shared';
import { api } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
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
import { EnvBadge } from '@/components/biz/EnvBadge';

function serializeVars(vars: Record<string, string>): string {
  return Object.entries(vars)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
}

function parseVars(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (key) out[key] = val;
  }
  return out;
}

export function EnvironmentManagerCard({ projectKey }: { projectKey: string }) {
  const qc = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [isEditingExisting, setIsEditingExisting] = useState(false);
  const [envKey, setEnvKey] = useState('');
  const [label, setLabel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [color, setColor] = useState<EnvironmentColor>('sky');
  const [description, setDescription] = useState('');
  const [varsText, setVarsText] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { data: environments = [] } = useQuery({
    queryKey: ['environments', projectKey],
    queryFn: () => api.listEnvironments(projectKey),
    enabled: Boolean(projectKey),
  });

  const openCreate = () => {
    setIsEditingExisting(false);
    setEnvKey('');
    setLabel('');
    setBaseUrl('');
    setColor('violet');
    setDescription('');
    setVarsText('');
    setIsDefault(false);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (env: ProjectEnvironmentDTO) => {
    setIsEditingExisting(true);
    setEnvKey(env.envKey);
    setLabel(env.label);
    setBaseUrl(env.baseUrl);
    setColor(env.color);
    setDescription(env.description);
    setVarsText(serializeVars(env.envVars));
    setIsDefault(env.isDefault);
    setFormError(null);
    setDialogOpen(true);
  };

  const upsertMutation = useMutation({
    mutationFn: () =>
      api.upsertEnvironment(projectKey, {
        envKey: envKey.trim().toLowerCase(),
        label: label.trim(),
        baseUrl: baseUrl.trim(),
        color,
        description: description.trim(),
        envVars: parseVars(varsText),
        isDefault,
        sortOrder: isEditingExisting
          ? (environments.find((e) => e.envKey === envKey)?.sortOrder ?? 10)
          : environments.length + 1,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['environments', projectKey] });
      qc.invalidateQueries({ queryKey: ['env-health'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setDialogOpen(false);
      setFormError(null);
    },
    onError: (err) => setFormError((err as Error).message || '保存环境失败'),
  });

  const deleteMutation = useMutation({
    mutationFn: (key: string) => api.deleteEnvironment(projectKey, key),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['environments', projectKey] });
      qc.invalidateQueries({ queryKey: ['env-health'] });
    },
  });

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-1.5">
              <Globe2 className="size-4 text-sky-600 dark:text-sky-400" />
              多环境管理（Local / Dev / Staging / Prod）
            </CardTitle>
            <CardDescription>
              为每个环境配置独立 Base URL 与自定义注入变量；本地一键触发测试或 CLI{' '}
              <code className="font-mono">--env</code> 上报时将按环境隔离追踪健康度。
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={openCreate}>
            <Plus className="size-3.5" />
            新增自定义环境
          </Button>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {environments.map((env) => {
              const varCount = Object.keys(env.envVars).length;
              return (
                <div
                  key={env.id}
                  className="rounded-lg border border-border bg-muted/20 p-3 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <EnvBadge envKey={env.envKey} color={env.color} />
                      <span className="text-xs font-semibold">{env.label}</span>
                      {env.isDefault && (
                        <Badge variant="outline" className="text-[9px] px-1 py-0">
                          默认
                        </Badge>
                      )}
                      {varCount > 0 && (
                        <Badge variant="muted" className="text-[9px] px-1 py-0 font-mono">
                          {varCount} 变量
                        </Badge>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground truncate">
                      {env.baseUrl || '未配置 Base URL（可在编辑中补充）'}
                    </div>
                    {env.description && (
                      <p className="text-[11px] text-muted-foreground">{env.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      title="编辑环境配置"
                      onClick={() => openEdit(env)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    {!env.isDefault && env.envKey !== 'local' && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-muted-foreground hover:text-rose-600"
                        title="删除此环境"
                        onClick={() => deleteMutation.mutate(env.envKey)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{isEditingExisting ? `编辑环境 ${envKey}` : '新增测试环境'}</DialogTitle>
            <DialogDescription>
              本地测试执行器运行该环境时会自动注入{' '}
              <code className="font-mono">VIBELENS_ENV</code>、
              <code className="font-mono">VIBELENS_BASE_URL / BASE_URL</code> 与下方自定义环境变量。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-medium">环境标识 (envKey)</label>
                <Input
                  className="font-mono"
                  placeholder="例如: qa / uat / canary"
                  disabled={isEditingExisting}
                  value={envKey}
                  onChange={(e) => setEnvKey(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">展示名称</label>
                <Input
                  placeholder="例如: QA 联调环境"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1">
                <label className="font-medium">Base URL</label>
                <Input
                  className="font-mono"
                  placeholder="https://staging.your-app.com"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="font-medium">徽标颜色</label>
                <Select value={color} onValueChange={(v) => setColor(v as EnvironmentColor)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="emerald">翠绿 (Local)</SelectItem>
                    <SelectItem value="sky">天蓝 (Dev)</SelectItem>
                    <SelectItem value="amber">琥珀 (Staging)</SelectItem>
                    <SelectItem value="rose">玫红 (Prod)</SelectItem>
                    <SelectItem value="violet">紫色 (Custom)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-medium">环境说明</label>
              <Input
                placeholder="简述该环境的用途、测试账号策略或注意事项..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <label className="font-medium">附加注入环境变量（每行 KEY=VALUE，仅限非敏感配置）</label>
              <Textarea
                rows={3}
                className="font-mono text-[11px]"
                placeholder={'API_PREFIX=/api/v1\nMOCK_PAYMENT=true'}
                value={varsText}
                onChange={(e) => setVarsText(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-between rounded-md border border-border bg-muted/20 p-2.5">
              <div>
                <div className="font-medium">设为默认执行环境</div>
                <div className="text-[11px] text-muted-foreground">
                  新建本地执行器时默认选中该环境
                </div>
              </div>
              <Switch checked={isDefault} onCheckedChange={setIsDefault} />
            </div>

            {formError && (
              <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-rose-700 dark:text-rose-300">
                {formError}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              取消
            </Button>
            <Button
              disabled={!envKey.trim() || !label.trim() || upsertMutation.isPending}
              onClick={() => upsertMutation.mutate()}
            >
              {upsertMutation.isPending ? '保存中...' : '保存环境配置'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
