import { describe, expect, it } from 'vitest';
import {
  analyzeVersionHealth,
  bumpSemver,
  compareSemver,
  parseSemver,
  suggestNextVersions,
  validateVersionCandidate,
} from './semver.js';

describe('@vibelens/shared semver', () => {
  it('sorts versions by SemVer 2.0.0 precedence including prerelease and loose legacy names', () => {
    const input = ['v1.4.0', 'v1.0.0', 'v0.1', 'v1.4.0-rc.10', 'v1.4.0-rc.2', 'v1.1.0', 'v0.2.0'];
    const sorted = [...input].sort(compareSemver);
    expect(sorted).toEqual([
      'v0.1',
      'v0.2.0',
      'v1.0.0',
      'v1.1.0',
      'v1.4.0-rc.2',
      'v1.4.0-rc.10',
      'v1.4.0',
    ]);
  });

  it('detects strict vs non-strict semver and normalizes loose versions', () => {
    const loose = parseSemver('v0.1');
    expect(loose?.isStrict).toBe(false);
    expect(loose?.normalized).toBe('v0.1.0');

    const strict = parseSemver('v1.4.0-rc.1');
    expect(strict?.isStrict).toBe(true);
    expect(strict?.isPrerelease).toBe(true);
  });

  it('bumps patch, minor, major, prerelease and graduates prerelease correctly', () => {
    expect(bumpSemver('v0.2.0', 'minor')).toBe('v0.3.0');
    expect(bumpSemver('v0.2.0', 'major')).toBe('v1.0.0');
    expect(bumpSemver('v1.3.0', 'patch')).toBe('v1.3.1');
    expect(bumpSemver('v1.3.0', 'minor')).toBe('v1.4.0');
    expect(bumpSemver('v1.3.0', 'major')).toBe('v2.0.0');
    expect(bumpSemver('v1.3.0', 'prerelease', 'rc')).toBe('v1.4.0-rc.1');
    expect(bumpSemver('v1.4.0-rc.1', 'prerelease', 'rc')).toBe('v1.4.0-rc.2');
    expect(bumpSemver('v1.4.0-rc.2', 'graduate')).toBe('v1.4.0');
  });

  it('suggests collision-free next versions and rejects version downgrade', () => {
    const sug = suggestNextVersions(['v1.0.0', 'v1.1.0', 'v1.2.0'], 'v1.1.0');
    const minor = sug.suggestions.find((s) => s.bumpType === 'minor');
    expect(minor?.versionName).toBe('v1.3.0'); // skips existing v1.2.0

    const downgrade = validateVersionCandidate({
      versionName: 'v0.1.0',
      parentVersionName: 'v1.0.0',
    });
    expect(downgrade.valid).toBe(false);
    expect(downgrade.error).toContain('必须高于');

    const nonStrict = validateVersionCandidate({
      versionName: 'v0.1',
      parentVersionName: null,
    });
    expect(nonStrict.valid).toBe(false);
    expect(nonStrict.canonicalName).toBe('v0.1.0');
  });

  it('audits version hygiene issues accurately', () => {
    const issues = analyzeVersionHealth([
      { versionName: 'v0.1', status: 'testing' },
      { versionName: 'v1.0.0', status: 'testing' },
      { versionName: 'v1.1.0', status: 'testing' },
      { versionName: 'v1.2.0', status: 'testing' },
    ]);
    expect(issues.some((i) => i.code === 'non_strict_semver' && i.versionName === 'v0.1')).toBe(
      true,
    );
    expect(issues.some((i) => i.code === 'multiple_active_versions')).toBe(true);
  });
});
