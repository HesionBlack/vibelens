import type { EnvironmentColor, ProjectEnvironmentDTO } from '@vibelens/shared';
import { cn } from '@/lib/utils';

const COLOR_STYLES: Record<EnvironmentColor, { dot: string; badge: string }> = {
  emerald: {
    dot: 'bg-emerald-500',
    badge: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  sky: {
    dot: 'bg-sky-500',
    badge: 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  amber: {
    dot: 'bg-amber-500',
    badge: 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  rose: {
    dot: 'bg-rose-500',
    badge: 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  },
  violet: {
    dot: 'bg-violet-500',
    badge: 'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  },
};

const FALLBACK_COLOR_BY_KEY: Record<string, EnvironmentColor> = {
  local: 'emerald',
  dev: 'sky',
  staging: 'amber',
  prod: 'rose',
};

export function resolveEnvColor(
  envKey: string,
  environments?: ProjectEnvironmentDTO[],
): EnvironmentColor {
  const matched = environments?.find((e) => e.envKey === envKey);
  if (matched) return matched.color;
  return FALLBACK_COLOR_BY_KEY[envKey.toLowerCase()] ?? 'violet';
}

export function EnvBadge({
  envKey,
  label,
  color,
  environments,
  className,
}: {
  envKey: string;
  label?: string;
  color?: EnvironmentColor;
  environments?: ProjectEnvironmentDTO[];
  className?: string;
}) {
  const c = color ?? resolveEnvColor(envKey, environments);
  const style = COLOR_STYLES[c] ?? COLOR_STYLES.sky;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none',
        style.badge,
        className,
      )}
    >
      <span className={cn('size-1.5 rounded-full shrink-0', style.dot)} />
      <span>{label || envKey}</span>
    </span>
  );
}
