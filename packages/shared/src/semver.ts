export type SemverBumpType = 'patch' | 'minor' | 'major' | 'prerelease' | 'graduate';
export type PrereleaseTag = 'alpha' | 'beta' | 'rc';

export interface ParsedSemver {
  raw: string;
  normalized: string; // Always canonical vMAJOR.MINOR.PATCH[-prerelease]
  major: number;
  minor: number;
  patch: number;
  prerelease: string[]; // e.g. ['rc', '1']
  isStrict: boolean; // True iff strictly matches v?MAJOR.MINOR.PATCH(-prerelease)? without missing segments
  isZeroMajor: boolean; // 0.y.z initial development phase
  isPrerelease: boolean;
}

export interface SemverSuggestion {
  bumpType: SemverBumpType;
  versionName: string;
  label: string;
  shortTag: string;
  description: string;
  recommendedBranch: string;
  recommended: boolean;
}

export interface VersionHealthIssue {
  code: 'non_strict_semver' | 'multiple_active_versions' | 'parent_order_inversion';
  severity: 'warning' | 'info';
  versionName?: string;
  suggestedName?: string;
  message: string;
}

const STRICT_SEMVER_RE =
  /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

const LOOSE_SEMVER_RE =
  /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

/**
 * Parse a version string according to SemVer 2.0.0 (with loose fallback for legacy names like "v0.1").
 */
export function parseSemver(raw: string): ParsedSemver | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const strict = STRICT_SEMVER_RE.exec(trimmed);
  if (strict) {
    const major = Number(strict[1]);
    const minor = Number(strict[2]);
    const patch = Number(strict[3]);
    const preRaw = strict[4] || '';
    const prerelease = preRaw ? preRaw.split('.') : [];
    const normalized = formatSemver(major, minor, patch, prerelease);
    return {
      raw: trimmed,
      normalized,
      major,
      minor,
      patch,
      prerelease,
      isStrict: trimmed === normalized, // strictly canonical with leading 'v' and 3 segments
      isZeroMajor: major === 0,
      isPrerelease: prerelease.length > 0,
    };
  }

  const loose = LOOSE_SEMVER_RE.exec(trimmed);
  if (loose) {
    const major = Number(loose[1]);
    const minor = loose[2] !== undefined ? Number(loose[2]) : 0;
    const patch = loose[3] !== undefined ? Number(loose[3]) : 0;
    const preRaw = loose[4] || '';
    const prerelease = preRaw ? preRaw.split('.') : [];
    const normalized = formatSemver(major, minor, patch, prerelease);
    return {
      raw: trimmed,
      normalized,
      major,
      minor,
      patch,
      prerelease,
      isStrict: false,
      isZeroMajor: major === 0,
      isPrerelease: prerelease.length > 0,
    };
  }

  return null;
}

export function formatSemver(
  major: number,
  minor: number,
  patch: number,
  prerelease: string[] = [],
): string {
  const base = `v${major}.${minor}.${patch}`;
  return prerelease.length > 0 ? `${base}-${prerelease.join('.')}` : base;
}

export function isStrictSemver(versionName: string): boolean {
  const parsed = parseSemver(versionName);
  return Boolean(parsed && parsed.isStrict);
}

/**
 * Normalize loose inputs like "1.4.0" or "v1.4" into canonical SemVer "v1.4.0".
 * Returns null if the string cannot be interpreted as a version number.
 */
export function normalizeSemver(versionName: string): string | null {
  const parsed = parseSemver(versionName);
  return parsed ? parsed.normalized : null;
}

function comparePrerelease(a: string[], b: string[]): number {
  // SemVer 2.0.0 Rule 11: A normal version has HIGHER precedence than a pre-release version
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1;
  if (b.length === 0) return -1;

  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const idA = a[i];
    const idB = b[i];
    if (idA === undefined) return -1;
    if (idB === undefined) return 1;
    if (idA === idB) continue;

    const numA = /^\d+$/.test(idA);
    const numB = /^\d+$/.test(idB);
    if (numA && numB) {
      return Number(idA) - Number(idB);
    }
    // Numeric identifiers always have lower precedence than non-numeric identifiers
    if (numA && !numB) return -1;
    if (!numA && numB) return 1;
    return idA.localeCompare(idB);
  }
  return 0;
}

/**
 * Compare two version strings by SemVer 2.0.0 precedence (ascending: older < newer).
 * Non-semver strings sort before semver strings by natural locale compare.
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (pa && pb) {
    if (pa.major !== pb.major) return pa.major - pb.major;
    if (pa.minor !== pb.minor) return pa.minor - pb.minor;
    if (pa.patch !== pb.patch) return pa.patch - pb.patch;
    const preCmp = comparePrerelease(pa.prerelease, pb.prerelease);
    if (preCmp !== 0) return preCmp;
    // Tie-break canonical "v0.1.0" after legacy "v0.1" deterministically
    if (pa.isStrict !== pb.isStrict) return pa.isStrict ? 1 : -1;
    return a.localeCompare(b, undefined, { numeric: true });
  }
  if (pa && !pb) return 1;
  if (!pa && pb) return -1;
  return a.localeCompare(b, undefined, { numeric: true });
}

/**
 * Compute the next SemVer version from a base version string.
 */
export function bumpSemver(
  baseVersion: string | null | undefined,
  bumpType: SemverBumpType,
  preTag: PrereleaseTag = 'rc',
): string {
  const parsed = baseVersion ? parseSemver(baseVersion) : null;
  if (!parsed) {
    switch (bumpType) {
      case 'major':
        return 'v1.0.0';
      case 'prerelease':
        return `v0.1.0-${preTag}.1`;
      case 'patch':
        return 'v0.0.1';
      case 'graduate':
      case 'minor':
      default:
        return 'v0.1.0';
    }
  }

  switch (bumpType) {
    case 'graduate': {
      // Promote v1.4.0-rc.2 -> v1.4.0; if already stable, bump patch
      if (parsed.isPrerelease) {
        return formatSemver(parsed.major, parsed.minor, parsed.patch);
      }
      return formatSemver(parsed.major, parsed.minor, parsed.patch + 1);
    }
    case 'patch': {
      // If base is a prerelease (e.g. v1.4.0-rc.1), graduating to v1.4.0 is the next stable patch
      if (parsed.isPrerelease) {
        return formatSemver(parsed.major, parsed.minor, parsed.patch);
      }
      return formatSemver(parsed.major, parsed.minor, parsed.patch + 1);
    }
    case 'minor': {
      if (parsed.isPrerelease && parsed.patch === 0) {
        return formatSemver(parsed.major, parsed.minor, 0);
      }
      return formatSemver(parsed.major, parsed.minor + 1, 0);
    }
    case 'major': {
      if (parsed.isZeroMajor) {
        // SemVer 2.0.0: graduating 0.y.z initial dev -> v1.0.0 first public stable release
        return 'v1.0.0';
      }
      if (parsed.isPrerelease && parsed.minor === 0 && parsed.patch === 0) {
        return formatSemver(parsed.major, 0, 0);
      }
      return formatSemver(parsed.major + 1, 0, 0);
    }
    case 'prerelease': {
      if (parsed.isPrerelease) {
        // Increment existing prerelease counter if same tag (rc.1 -> rc.2)
        const [tag, num] = parsed.prerelease;
        if (tag === preTag && num && /^\d+$/.test(num)) {
          return formatSemver(parsed.major, parsed.minor, parsed.patch, [
            preTag,
            String(Number(num) + 1),
          ]);
        }
        return formatSemver(parsed.major, parsed.minor, parsed.patch, [preTag, '1']);
      }
      // Next minor prerelease candidate (e.g. v1.3.0 -> v1.4.0-rc.1)
      return formatSemver(parsed.major, parsed.minor + 1, 0, [preTag, '1']);
    }
  }
}

function avoidCollision(
  candidate: string,
  bumpType: SemverBumpType,
  existingSet: Set<string>,
  preTag: PrereleaseTag = 'rc',
): string {
  let current = candidate;
  let guard = 0;
  while (existingSet.has(current) && guard < 100) {
    current = bumpSemver(current, bumpType === 'graduate' ? 'patch' : bumpType, preTag);
    guard += 1;
  }
  return current;
}

/**
 * Generate SemVer 2.0.0 next-version recommendations for UI wizard and CLI `version next`.
 */
export function suggestNextVersions(
  existingVersionNames: string[],
  baseVersionName?: string | null,
  preTag: PrereleaseTag = 'rc',
): {
  baseVersion: string | null;
  phase: 'initial' | 'zero_major_dev' | 'stable_evolution';
  suggestions: SemverSuggestion[];
} {
  const existingSet = new Set<string>();
  for (const name of existingVersionNames) {
    existingSet.add(name);
    const norm = normalizeSemver(name);
    if (norm) existingSet.add(norm);
  }

  const sorted = [...existingVersionNames].sort(compareSemver);
  const resolvedBase =
    baseVersionName && existingVersionNames.includes(baseVersionName)
      ? baseVersionName
      : sorted.length > 0
        ? sorted[sorted.length - 1]
        : null;

  if (!resolvedBase) {
    return {
      baseVersion: null,
      phase: 'initial',
      suggestions: [
        {
          bumpType: 'minor',
          versionName: 'v0.1.0',
          label: 'MVP 孵化首版 (0.y.z)',
          shortTag: '推荐首版',
          description: 'SemVer 2.0.0 规范：正式上线前用 0.y.z 快速迭代，功能与接口可自由演进。',
          recommendedBranch: 'feat/v0.1.0',
          recommended: true,
        },
        {
          bumpType: 'major',
          versionName: 'v1.0.0',
          label: '首个正式稳定版 (1.0.0)',
          shortTag: '正式上线',
          description: '已有线上稳定产品或首批对外交付里程碑时使用，后续遵循严格兼容性约束。',
          recommendedBranch: 'release/v1.0.0',
          recommended: false,
        },
        {
          bumpType: 'prerelease',
          versionName: `v0.1.0-${preTag}.1`,
          label: '内部预览 / 提测版',
          shortTag: '预发布',
          description: '先发灰度/内测候选包，验证通过后再升级为正式版 v0.1.0。',
          recommendedBranch: 'rc/v0.1.0-rc.1',
          recommended: false,
        },
      ],
    };
  }

  const parsedBase = parseSemver(resolvedBase);
  const isZeroMajor = parsedBase ? parsedBase.isZeroMajor : false;
  const isPre = parsedBase ? parsedBase.isPrerelease : false;

  const suggestions: SemverSuggestion[] = [];

  if (isPre) {
    const gradVer = avoidCollision(bumpSemver(resolvedBase, 'graduate'), 'graduate', existingSet);
    suggestions.push({
      bumpType: 'graduate',
      versionName: gradVer,
      label: '转正式发布版',
      shortTag: '转正推荐',
      description: `当前 ${resolvedBase} 为预发布版，测试验证通过后去掉后缀晋升为正式版本。`,
      recommendedBranch: `release/${gradVer}`,
      recommended: true,
    });
    const nextPre = avoidCollision(
      bumpSemver(resolvedBase, 'prerelease', preTag),
      'prerelease',
      existingSet,
      preTag,
    );
    suggestions.push({
      bumpType: 'prerelease',
      versionName: nextPre,
      label: '下一候选轮次 (RC)',
      shortTag: '继续提测',
      description: '预发布期间发现缺陷或补齐细节，递增候选版本号继续验证。',
      recommendedBranch: `rc/${nextPre}`,
      recommended: false,
    });
  } else {
    const patchVer = avoidCollision(bumpSemver(resolvedBase, 'patch'), 'patch', existingSet);
    const minorVer = avoidCollision(bumpSemver(resolvedBase, 'minor'), 'minor', existingSet);
    const majorVer = avoidCollision(bumpSemver(resolvedBase, 'major'), 'major', existingSet);
    const preVer = avoidCollision(
      bumpSemver(resolvedBase, 'prerelease', preTag),
      'prerelease',
      existingSet,
      preTag,
    );

    suggestions.push({
      bumpType: 'patch',
      versionName: patchVer,
      label: 'PATCH · 缺陷修复 / 微调',
      shortTag: '修 Bug',
      description: '仅包含向下兼容的缺陷修复、样式修正、文案调整或热修（Hotfix），不增新特性。',
      recommendedBranch: `fix/${patchVer}`,
      recommended: false,
    });

    suggestions.push({
      bumpType: 'minor',
      versionName: minorVer,
      label: isZeroMajor ? 'MINOR · 孵化期功能迭代' : 'MINOR · 新功能迭代',
      shortTag: '常规推荐',
      description: isZeroMajor
        ? '0.y.z 孵化期新增核心功能模块或阶段性交付，达到完整 MVP 后再升 v1.0.0。'
        : '新增向下兼容的功能特性或模块增强，是最常用的迭代版本号递增方式。',
      recommendedBranch: `feat/${minorVer}`,
      recommended: true,
    });

    suggestions.push({
      bumpType: 'major',
      versionName: majorVer,
      label: isZeroMajor ? 'MAJOR · 晋升 1.0 正式版' : 'MAJOR · 架构大版本重构',
      shortTag: isZeroMajor ? '首次正式版' : '大重构',
      description: isZeroMajor
        ? '标志产品结束 0.x 孵化期，对外发布首个正式稳定里程碑 v1.0.0。'
        : '包含不兼容的 API/数据结构变更、核心架构重构或跨代产品升级。',
      recommendedBranch: `release/${majorVer}`,
      recommended: false,
    });

    suggestions.push({
      bumpType: 'prerelease',
      versionName: preVer,
      label: 'RC · 预发布 / 灰度提测',
      shortTag: '提测候选',
      description: '面向大改动的预发布候选版，供团队灰度验收，稳定后可一键晋升正式版。',
      recommendedBranch: `rc/${preVer}`,
      recommended: false,
    });
  }

  return {
    baseVersion: resolvedBase,
    phase: isZeroMajor ? 'zero_major_dev' : 'stable_evolution',
    suggestions,
  };
}

/**
 * Validate a candidate version name against SemVer 2.0.0 rules & monotonic parent ordering.
 */
export function validateVersionCandidate(params: {
  versionName: string;
  parentVersionName?: string | null;
  existingVersionNames?: string[];
  allowNonStrict?: boolean;
}): {
  valid: boolean;
  canonicalName: string | null;
  error?: string;
  warnings: string[];
} {
  const warnings: string[] = [];
  const raw = params.versionName.trim();
  if (!raw) {
    return { valid: false, canonicalName: null, error: '版本号不能为空', warnings };
  }

  const parsed = parseSemver(raw);
  if (!parsed) {
    return {
      valid: false,
      canonicalName: null,
      error: `版本号 "${raw}" 不符合 SemVer 2.0.0 格式，应为 vMAJOR.MINOR.PATCH（例如 v0.1.0、v1.4.0、v1.4.1 或 v1.5.0-rc.1）`,
      warnings,
    };
  }

  if (!parsed.isStrict && !params.allowNonStrict) {
    return {
      valid: false,
      canonicalName: parsed.normalized,
      error: `版本号 "${raw}" 缺少标准三段位或前缀，请使用规范格式 "${parsed.normalized}"`,
      warnings,
    };
  }

  if (params.existingVersionNames?.includes(parsed.normalized)) {
    return {
      valid: false,
      canonicalName: parsed.normalized,
      error: `版本 ${parsed.normalized} 已存在，请递增版本号`,
      warnings,
    };
  }

  if (params.parentVersionName) {
    const cmp = compareSemver(parsed.normalized, params.parentVersionName);
    if (cmp <= 0) {
      return {
        valid: false,
        canonicalName: parsed.normalized,
        error: `新版本号 ${parsed.normalized} 必须高于所继承的父版本 ${params.parentVersionName}（禁止版本号倒退）`,
        warnings,
      };
    }
  }

  return { valid: true, canonicalName: parsed.normalized, warnings };
}

/**
 * Audit a project's existing versions and surface actionable SemVer / lifecycle hygiene issues.
 */
export function analyzeVersionHealth(
  versions: Array<{
    versionName: string;
    status: 'planning' | 'testing' | 'released' | 'archived';
    parentVersionName?: string | null;
  }>,
): VersionHealthIssue[] {
  const issues: VersionHealthIssue[] = [];

  for (const v of versions) {
    const parsed = parseSemver(v.versionName);
    if (!parsed) {
      issues.push({
        code: 'non_strict_semver',
        severity: 'warning',
        versionName: v.versionName,
        message: `版本 "${v.versionName}" 不符合 SemVer 2.0.0 规范（vMAJOR.MINOR.PATCH），建议重命名规范化。`,
      });
    } else if (!parsed.isStrict) {
      issues.push({
        code: 'non_strict_semver',
        severity: 'warning',
        versionName: v.versionName,
        suggestedName: parsed.normalized,
        message: `版本 "${v.versionName}" 缺少标准三段位，建议规范为 "${parsed.normalized}"（若为误建实验版本可直接删除）。`,
      });
    }

    if (v.parentVersionName && compareSemver(v.versionName, v.parentVersionName) <= 0) {
      issues.push({
        code: 'parent_order_inversion',
        severity: 'warning',
        versionName: v.versionName,
        message: `版本 "${v.versionName}" 的语义版本号不高于其父版本 "${v.parentVersionName}"，存在版本血缘倒挂。`,
      });
    }
  }

  const activeVersions = versions.filter(
    (v) => v.status === 'testing' || v.status === 'planning',
  );
  if (activeVersions.length > 2) {
    issues.push({
      code: 'multiple_active_versions',
      severity: 'info',
      message: `当前有 ${activeVersions.length} 个版本同时处于「规划/迭代中」，建议将已完成的历史旧版本标记为「已发布 (Released)」或「已归档 (Archived)」，只保留当前活跃迭代。`,
    });
  }

  return issues;
}
