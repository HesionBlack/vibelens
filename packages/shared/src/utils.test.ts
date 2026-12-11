import { describe, it, expect } from 'vitest';
import {
  analyzeMethodologyCoverage,
  auditAndEvaluateCaseReview,
  classifyFailureCategory,
  computeErrorSignature,
  diffCaseVersions,
  renderFixPacketMarkdown,
} from './utils.js';
import { AutoReviewPolicySchema, MethodologyPolicySchema } from './schemas.js';

describe('@vibelens/shared utils', () => {
  it('computes identical error signatures regardless of UUID/timestamp/port noise', () => {
    const sig1 = computeErrorSignature(
      'POST http://localhost:3001/api/orders failed at 2026-12-09T10:11:12Z for 123e4567-e89b-12d3-a456-426614174000 in 45ms',
      'Error\n    at PricingEngine.apply (src/pricing.ts:74:23)\n    at node_modules/fastify/index.js:12:4',
    );
    const sig2 = computeErrorSignature(
      'POST http://localhost:4100/api/orders failed at 2026-12-09T12:00:00Z for 999e4567-e89b-12d3-a456-426614174999 in 81ms',
      'Error\n    at PricingEngine.apply (src/pricing.ts:91:11)\n    at node_modules/fastify/index.js:99:1',
    );
    expect(sig1).toBe(sig2);
    expect(sig1).toMatch(/^err_[0-9a-f]{8}$/);
  });

  it('diffs two case snapshot versions accurately', () => {
    const diffs = diffCaseVersions(
      {
        id: 1,
        caseId: 1,
        versionNo: 1,
        title: 'Login v1',
        preconditions: 'User active',
        steps: [{ index: 1, action: 'Enter email', expected: 'OK' }],
        expectedResult: '200 OK',
        tags: ['auth'],
        changeNote: 'v1',
        createdBy: 'ai',
        createdAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 2,
        caseId: 1,
        versionNo: 2,
        title: 'Login v2 with MFA',
        preconditions: 'User active',
        steps: [{ index: 1, action: 'Enter email + OTP', expected: 'OK' }],
        expectedResult: '200 OK',
        tags: ['auth', 'mfa'],
        changeNote: 'v2',
        createdBy: 'ai',
        createdAt: '2026-12-02T00:00:00Z',
      },
    );
    expect(diffs.find((d) => d.field === 'title')?.changed).toBe(true);
    expect(diffs.find((d) => d.field === 'preconditions')?.changed).toBe(false);
    expect(diffs.find((d) => d.field === 'steps')?.changed).toBe(true);
  });

  it('classifies failure categories and renders Fix Packet markdown', () => {
    expect(classifyFailureCategory('TimeoutError: waiting for locator("#btn")')).toBe('flaky_env');
    expect(classifyFailureCategory('strict mode violation: locator resolved to 2 elements')).toBe(
      'outdated_case',
    );
    const md = renderFixPacketMarkdown({
      generatedAt: '2026-12-09T00:00:00Z',
      projectKey: 'demo',
      versionName: 'v1.2.0',
      errorSignature: 'err_12345678',
      guardrailInstruction: 'DO NOT weaken assertions',
      triageStatus: 'confirmed_bug',
      triageNote: 'Real 500 bug',
      suspectedCategory: 'code_bug',
      cases: [],
      previousFixAttempts: [],
      recommendedCliFlow: ['vibelens gate check --version v1.2.0 --json'],
    });
    expect(md).toContain('DO NOT weaken assertions');
    expect(md).toContain('vibelens gate check');
  });

  it('evaluates tiered auto-review policy and detects vague assertions & downgrade', () => {
    const balanced = AutoReviewPolicySchema.parse({});
    const p1Good = auditAndEvaluateCaseReview({
      priority: 'P1',
      caseType: 'e2e',
      title: '用户搜索降噪耳机返回匹配列表',
      expectedResult: '首屏返回至少 3 条匹配商品且渲染耗时小于 800ms',
      steps: [{ index: 1, action: '输入关键词回车', expected: '列表更新' }],
      automationRef: 'tests/search.spec.ts::keyword',
      policy: balanced,
    });
    expect(p1Good.recommendedStatus).toBe('ai_approved');
    expect(p1Good.qualityScore).toBe(100);

    const p0Good = auditAndEvaluateCaseReview({
      priority: 'P0',
      caseType: 'e2e',
      title: '核销优惠券并完成支付',
      expectedResult: '订单状态为 PAID 且优惠券状态为 USED',
      steps: [{ index: 1, action: '提交订单', expected: '201' }],
      automationRef: 'tests/checkout.spec.ts::pay',
      policy: balanced,
    });
    expect(p0Good.recommendedStatus).toBe('needs_human');

    const p1Vague = auditAndEvaluateCaseReview({
      priority: 'P1',
      caseType: 'api',
      title: '调用接口校验',
      expectedResult: '成功',
      steps: [],
      automationRef: '',
      policy: { ...balanced, requireHumanOnP0: false, autoApprovePriorities: ['P0', 'P1', 'P2', 'P3'] },
    });
    expect(p1Vague.recommendedStatus).toBe('needs_human');
    expect(p1Vague.qualityFlags.some((f) => f.code === 'VAGUE_EXPECTED')).toBe(true);
  });

  it('analyzes methodology coverage and flags missing required dimensions', () => {
    const policy = MethodologyPolicySchema.parse({});
    const report = analyzeMethodologyCoverage({
      projectKey: 'demo',
      versionName: 'v1.0',
      policy,
      cases: [
        {
          featureKey: 'FEAT-AUTH',
          featureName: '登录认证',
          designMethod: 'scenario',
          requirementRef: 'PRD#2.1 手机号验证码登录',
          caseType: 'e2e',
          scopeRole: 'added',
        },
        {
          featureKey: 'FEAT-AUTH',
          featureName: '登录认证',
          designMethod: 'boundary_value',
          requirementRef: 'PRD#2.1 验证码6位边界',
          caseType: 'api',
          scopeRole: 'added',
        },
        {
          featureKey: 'FEAT-AUTH',
          featureName: '登录认证',
          designMethod: 'unspecified',
          requirementRef: '',
          caseType: 'e2e',
          scopeRole: 'added',
        },
      ],
    });
    expect(report.totalCases).toBe(3);
    expect(report.taggedCases).toBe(2);
    expect(report.groundedCases).toBe(2);
    expect(report.groundedRate).toBe(67);
    expect(report.coveredRequired).toContain('scenario');
    expect(report.coveredRequired).toContain('boundary_value');
    expect(report.missingRequired).toContain('security_auth');
    expect(report.features).toHaveLength(1);
    expect(report.features[0].missingRequired).toContain('equivalence_partition');

    const orphan = auditAndEvaluateCaseReview({
      priority: 'P1',
      caseType: 'e2e',
      designMethod: 'scenario',
      requirementRef: '',
      requireRequirementRef: true,
      title: '疑似脑补的孤立测试场景',
      expectedResult: '页面弹出特定提示并跳转至某页面',
      steps: [{ index: 1, action: '点击提交', expected: '弹出提示' }],
      automationRef: '',
      policy: AutoReviewPolicySchema.parse({}),
    });
    expect(orphan.recommendedStatus).toBe('needs_human');
    expect(orphan.qualityFlags.some((f) => f.code === 'ORPHAN_UNGROUNDED_CASE')).toBe(true);
  });
});
