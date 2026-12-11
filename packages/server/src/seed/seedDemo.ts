import type { PlatformService } from '../services/platformService.js';

function makeMockScreenshotSvg(params: {
  title: string;
  url: string;
  badge: string;
  badgeColor: string;
  highlightText: string;
  detailLine: string;
}): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
  </defs>
  <rect width="960" height="540" rx="12" fill="url(#bg)"/>
  <rect x="0" y="0" width="960" height="44" fill="#0b1220"/>
  <circle cx="24" cy="22" r="6" fill="#ef4444"/>
  <circle cx="44" cy="22" r="6" fill="#f59e0b"/>
  <circle cx="64" cy="22" r="6" fill="#10b981"/>
  <rect x="96" y="10" width="520" height="24" rx="6" fill="#1e293b"/>
  <text x="112" y="26" fill="#94a3b8" font-family="ui-monospace, Consolas, monospace" font-size="12">${params.url}</text>
  <rect x="760" y="10" width="176" height="24" rx="12" fill="${params.badgeColor}"/>
  <text x="848" y="26" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif" font-size="12" font-weight="700">${params.badge}</text>

  <rect x="40" y="76" width="880" height="420" rx="10" fill="#111827" stroke="#334155" stroke-width="1.5"/>
  <text x="72" y="122" fill="#f8fafc" font-family="system-ui, sans-serif" font-size="22" font-weight="700">${params.title}</text>
  <rect x="72" y="148" width="816" height="1" fill="#1f2937"/>

  <rect x="72" y="176" width="380" height="128" rx="8" fill="#1e293b" stroke="#334155"/>
  <text x="92" y="206" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="13">订单摘要 / 页面交互区域</text>
  <rect x="92" y="224" width="240" height="14" rx="4" fill="#334155"/>
  <rect x="92" y="248" width="180" height="14" rx="4" fill="#334155"/>
  <rect x="92" y="272" width="120" height="18" rx="4" fill="#3b82f6"/>

  <rect x="480" y="176" width="408" height="128" rx="8" fill="#1f1215" stroke="${params.badgeColor}" stroke-width="2" stroke-dasharray="6 4"/>
  <text x="502" y="210" fill="#fda4af" font-family="system-ui, sans-serif" font-size="14" font-weight="700">断言失败捕获焦点</text>
  <text x="502" y="242" fill="#ffffff" font-family="ui-monospace, Consolas, monospace" font-size="13">${params.highlightText}</text>
  <text x="502" y="274" fill="#cbd5e1" font-family="ui-monospace, Consolas, monospace" font-size="12">${params.detailLine}</text>

  <rect x="72" y="332" width="816" height="132" rx="8" fill="#090d16" stroke="#1e293b"/>
  <text x="92" y="362" fill="#38bdf8" font-family="ui-monospace, Consolas, monospace" font-size="12">DOM / Network Telemetry Snapshot</text>
  <text x="92" y="392" fill="#e2e8f0" font-family="ui-monospace, Consolas, monospace" font-size="12">Viewport: 1440x900 | Framework: Playwright Chromium | Captured by TestLens Agent</text>
  <text x="92" y="422" fill="#f87171" font-family="ui-monospace, Consolas, monospace" font-size="12">${params.detailLine}</text>
</svg>`;
  return Buffer.from(svg, 'utf-8').toString('base64');
}

export function seedDemoProject(service: PlatformService, force = false): {
  seeded: boolean;
  projectKey: string;
} {
  const existing = service.listProjects();
  if (!force && existing.some((p) => p.key === 'aurora-commerce')) {
    return { seeded: false, projectKey: 'aurora-commerce' };
  }
  if (force && existing.some((p) => p.key === 'aurora-commerce')) {
    service.deleteProject('aurora-commerce');
  }

  const projectKey = 'aurora-commerce';
  service.createProject({
    key: projectKey,
    name: '极光 AI 电商履约系统 (Demo)',
    description:
      '演示项目：完整展示 AI 驱动研发系统跨 v1.0.0 → v1.1.0 → v1.2.0 多版本迭代的用例演进、Partial Run 局部重跑、失败聚类与 AI Fix Packet 闭环。',
    repoPath: 'E:\\AiPrj\\aiworkspace\\aurora-commerce',
    defaultBranch: 'main',
  });

  // 1. Features
  service.upsertFeature(projectKey, {
    featureKey: 'FEAT-AUTH',
    name: '账号认证与多端会话',
    description: '登录、MFA 校验、Token 刷新与权限隔离',
    sortOrder: 1,
  });
  service.upsertFeature(projectKey, {
    featureKey: 'FEAT-CART',
    name: '购物车与阶梯计价引擎',
    description: 'SKU 合并、满减叠加、跨境税费与库存锁定',
    sortOrder: 2,
  });
  service.upsertFeature(projectKey, {
    featureKey: 'FEAT-CHECKOUT',
    name: '结算支付与订单履约',
    description: '优惠券核销、幂等下单、支付回调与异常回滚',
    sortOrder: 3,
  });
  service.upsertFeature(projectKey, {
    featureKey: 'FEAT-AI-SEARCH',
    name: 'AI 语义导购与推荐',
    description: '自然语言意图识别、多轮对话筛选与合规兜底',
    sortOrder: 4,
  });

  // 2. Version v1.0.0 (Baseline Released)
  service.createVersion(projectKey, {
    versionName: 'v1.0.0',
    status: 'released',
    gitBranch: 'release/1.0',
    releaseNotes: 'MVP 基线版本：登录、基础购物车、单券结算与关键词搜索上线。',
    inheritScope: false,
  });

  service.upsertCases(
    projectKey,
    [
      {
        caseKey: 'TC-AUTH-01',
        featureKey: 'FEAT-AUTH',
        title: '邮箱密码登录成功并写入 HttpOnly 会话 Cookie',
        caseType: 'e2e',
        priority: 'P0',
        automationRef: 'tests/e2e/auth.spec.ts::login_success',
        source: 'ai_calibrated',
        reviewStatus: 'approved',
        preconditions: '存在已激活测试账号 demo@aurora.dev',
        steps: [
          { index: 1, action: '访问 /login 并输入合法邮箱密码', expected: '表单校验通过' },
          { index: 2, action: '点击“登录”按钮', expected: '跳转至 /dashboard 并写入 session cookie' },
        ],
        expectedResult: '返回 200 且个人头像可见',
        tags: ['auth', 'smoke'],
        changeNote: 'v1.0.0 基线创建',
        createdBy: 'claude-code',
      },
      {
        caseKey: 'TC-AUTH-02',
        featureKey: 'FEAT-AUTH',
        title: '连续 5 次错误密码触发账号临时锁定',
        caseType: 'api',
        priority: 'P1',
        automationRef: 'tests/api/auth.test.ts::lockout_after_5_attempts',
        source: 'ai_generated',
        reviewStatus: 'approved',
        preconditions: '清空 Redis 失败计数',
        steps: [
          { index: 1, action: '连续提交 5 次错误密码', expected: '前 4 次返回 401，第 5 次返回 429' },
        ],
        expectedResult: '返回 429 LOCKED 及解锁剩余秒数',
        tags: ['auth', 'security'],
        changeNote: 'v1.0.0 基线创建',
        createdBy: 'claude-code',
      },
      {
        caseKey: 'TC-CART-01',
        featureKey: 'FEAT-CART',
        title: '同 SKU 多次加入购物车正确合并数量并重算小计',
        caseType: 'unit',
        priority: 'P0',
        automationRef: 'tests/unit/cart.spec.ts::merge_duplicate_sku',
        source: 'ai_calibrated',
        reviewStatus: 'approved',
        preconditions: '商品 SKU-101 单价 199.00 元，库存 50',
        steps: [
          { index: 1, action: '加入 SKU-101 x 2', expected: '小计为 398.00' },
          { index: 2, action: '再次加入 SKU-101 x 1', expected: '条目数仍为 1，数量 3，小计 597.00' },
        ],
        expectedResult: '金额保留两位小数无浮点误差',
        tags: ['cart', 'pricing'],
        changeNote: 'v1.0.0 基线创建',
        createdBy: 'cursor-agent',
      },
      {
        caseKey: 'TC-CART-02',
        featureKey: 'FEAT-CART',
        title: '超库存加购阻止提交并提示最大可购数量',
        caseType: 'api',
        priority: 'P1',
        automationRef: 'tests/api/cart.test.ts::reject_over_stock',
        source: 'ai_generated',
        reviewStatus: 'approved',
        preconditions: 'SKU-202 剩余库存为 3',
        steps: [{ index: 1, action: 'POST /api/cart/items 数量=5', expected: '返回 409 INSUFFICIENT_STOCK' }],
        expectedResult: '返回剩余库存 3 且购物车未脏写',
        tags: ['cart', 'inventory'],
        changeNote: 'v1.0.0 基线创建',
        createdBy: 'cursor-agent',
      },
      {
        caseKey: 'TC-CHK-01',
        featureKey: 'FEAT-CHECKOUT',
        title: '使用满 300 减 50 优惠券完成标准下单',
        caseType: 'e2e',
        priority: 'P0',
        automationRef: 'tests/e2e/checkout.spec.ts::apply_coupon_and_pay',
        source: 'ai_calibrated',
        reviewStatus: 'approved',
        preconditions: '购物车总价 398 元，持有有效券 COUPON-300-50',
        steps: [
          { index: 1, action: '进入结算页选择 COUPON-300-50', expected: '实付金额实时更新为 348.00' },
          { index: 2, action: '点击提交订单并模拟支付回调', expected: '订单状态变为 PAID，券状态变为 USED' },
        ],
        expectedResult: '订单号生成且支付金额与券扣减严格一致',
        tags: ['checkout', 'payment'],
        changeNote: 'v1.0.0 基线创建',
        createdBy: 'claude-code',
      },
      {
        caseKey: 'TC-CHK-02',
        featureKey: 'FEAT-CHECKOUT',
        title: '旧版积分纯文本兑换入口（v1.2 已下线）',
        caseType: 'e2e',
        priority: 'P2',
        automationRef: 'tests/e2e/checkout.spec.ts::legacy_points_box',
        source: 'manual',
        reviewStatus: 'approved',
        preconditions: '账号拥有 500 积分',
        steps: [{ index: 1, action: '在旧版积分输入框填写 500', expected: '抵扣 5.00 元' }],
        expectedResult: '旧版输入框抵扣生效',
        tags: ['checkout', 'legacy'],
        changeNote: 'v1.0.0 基线创建',
        createdBy: 'qa-lead',
      },
      {
        caseKey: 'TC-SRCH-01',
        featureKey: 'FEAT-AI-SEARCH',
        title: '关键词搜索返回按相关性排序的商品卡片',
        caseType: 'e2e',
        priority: 'P1',
        automationRef: 'tests/e2e/search.spec.ts::keyword_search_results',
        source: 'ai_generated',
        reviewStatus: 'approved',
        preconditions: '商品索引已构建',
        steps: [{ index: 1, action: '搜索框输入“降噪耳机”回车', expected: '展示至少 3 个匹配商品卡片' }],
        expectedResult: '首屏渲染耗时 < 800ms',
        tags: ['search'],
        changeNote: 'v1.0.0 基线创建',
        createdBy: 'codex-cli',
      },
    ],
    'v1.0.0',
  );

  service.ingestRun({
    projectKey,
    versionName: 'v1.0.0',
    runType: 'full',
    framework: 'playwright',
    triggerSource: 'cli',
    gitBranch: 'release/1.0',
    gitCommit: '8f1a20c',
    startedAt: '2026-12-01T10:00:00.000Z',
    finishedAt: '2026-12-01T10:01:42.000Z',
    results: [
      { caseKey: 'TC-AUTH-01', title: '邮箱密码登录成功', status: 'passed', durationMs: 1420 },
      { caseKey: 'TC-AUTH-02', title: '连续 5 次错误密码锁定', status: 'passed', durationMs: 320 },
      { caseKey: 'TC-CART-01', title: '同 SKU 合并计算', status: 'passed', durationMs: 42 },
      { caseKey: 'TC-CART-02', title: '超库存加购拦截', status: 'passed', durationMs: 185 },
      { caseKey: 'TC-CHK-01', title: '满减券标准下单', status: 'passed', durationMs: 2150 },
      { caseKey: 'TC-CHK-02', title: '旧版积分兑换入口', status: 'passed', durationMs: 1320 },
      { caseKey: 'TC-SRCH-01', title: '关键词搜索展示', status: 'passed', durationMs: 980 },
    ],
  });

  // 3. Version v1.1.0 (Inherits v1.0.0 -> upgrades TC-AUTH-01 to @v2, adds MFA & AI Search)
  service.createVersion(projectKey, {
    versionName: 'v1.1.0',
    parentVersionName: 'v1.0.0',
    status: 'released',
    gitBranch: 'release/1.1',
    releaseNotes: '新增登录图形验证码 + MFA 二步验证；新增 AI 自然语言导购意图解析。',
    inheritScope: true,
  });

  service.upsertCases(
    projectKey,
    [
      {
        caseKey: 'TC-AUTH-01',
        featureKey: 'FEAT-AUTH',
        title: '邮箱密码登录成功（含设备指纹校验与 HttpOnly 会话）',
        caseType: 'e2e',
        priority: 'P0',
        automationRef: 'tests/e2e/auth.spec.ts::login_success',
        source: 'ai_calibrated',
        reviewStatus: 'approved',
        preconditions: '存在已激活测试账号 demo@aurora.dev 且信任当前设备',
        steps: [
          { index: 1, action: '访问 /login 并输入合法邮箱密码', expected: '表单校验通过' },
          { index: 2, action: '提交登录并校验设备指纹头 X-Device-Id', expected: '跳转至 /dashboard 且刷新令牌下发' },
        ],
        expectedResult: '返回 200、写入 HttpOnly Cookie 与设备信任标记',
        tags: ['auth', 'smoke', 'device-trust'],
        changeNote: 'v1.1.0 新增设备指纹校验步骤',
        createdBy: 'claude-code',
      },
      {
        caseKey: 'TC-AUTH-03',
        featureKey: 'FEAT-AUTH',
        title: '新设备登录强制弹出 TOTP 二步验证码校验',
        caseType: 'e2e',
        priority: 'P0',
        automationRef: 'tests/e2e/auth.spec.ts::mfa_challenge_new_device',
        source: 'ai_generated',
        reviewStatus: 'approved',
        preconditions: '账号已开启 TOTP MFA，使用全新浏览器上下文',
        steps: [
          { index: 1, action: '输入正确邮箱密码提交', expected: '弹出 6 位验证码对话框而非直接进入首页' },
          { index: 2, action: '填入正确 TOTP 码提交', expected: '校验通过进入 /dashboard' },
        ],
        expectedResult: '未通过 MFA 前禁止访问任何受保护 API',
        tags: ['auth', 'mfa'],
        changeNote: 'v1.1.0 新增 MFA 功能用例',
        createdBy: 'claude-code',
      },
      {
        caseKey: 'TC-SRCH-02',
        featureKey: 'FEAT-AI-SEARCH',
        title: 'AI 导购解析“2000元以内适合通勤的轻便降噪耳机”生成结构化筛选条件',
        caseType: 'ai_eval',
        priority: 'P1',
        automationRef: 'tests/eval/ai-search.spec.ts::intent_price_and_scene',
        source: 'ai_calibrated',
        reviewStatus: 'approved',
        preconditions: 'AI 导购意图模型在线',
        steps: [
          { index: 1, action: '输入自然语言导购需求', expected: '抽取 priceMax=2000, category=headphone, tags=[ANC, lightweight]' },
        ],
        expectedResult: '结构化过滤准确率 100%，不返回超预算商品',
        tags: ['ai-eval', 'search'],
        changeNote: 'v1.1.0 新增 AI 语义导购',
        createdBy: 'antigravity',
      },
    ],
    'v1.1.0',
  );

  // v1.1.0 Round #1 (one failure) -> Fix -> Round #2 (all pass)
  const r11_1 = service.ingestRun({
    projectKey,
    versionName: 'v1.1.0',
    runType: 'full',
    framework: 'playwright',
    triggerSource: 'cli',
    gitBranch: 'release/1.1',
    gitCommit: '4c9e11a',
    startedAt: '2026-12-05T14:20:00.000Z',
    finishedAt: '2026-12-05T14:22:18.000Z',
    results: [
      { caseKey: 'TC-AUTH-01', title: '邮箱密码登录成功', status: 'passed', durationMs: 1510 },
      { caseKey: 'TC-AUTH-02', title: '连续 5 次错误密码锁定', status: 'passed', durationMs: 295 },
      {
        caseKey: 'TC-AUTH-03',
        title: '新设备登录强制 MFA',
        status: 'failed',
        durationMs: 2840,
        errorMessage: 'Expected status 403 before MFA verification, received 200',
        stackTrace:
          'AssertionError: Expected status 403 before MFA verification\n    at tests/e2e/auth.spec.ts:88:14\n    at node_modules/playwright/lib/worker.js:112:5',
        assertionDiff: { operator: 'toBe', expected: '403', actual: '200' },
      },
      { caseKey: 'TC-CART-01', title: '同 SKU 合并计算', status: 'passed', durationMs: 39 },
      { caseKey: 'TC-CART-02', title: '超库存加购拦截', status: 'passed', durationMs: 176 },
      { caseKey: 'TC-CHK-01', title: '满减券标准下单', status: 'passed', durationMs: 2040 },
      { caseKey: 'TC-CHK-02', title: '旧版积分兑换入口', status: 'passed', durationMs: 1290 },
      { caseKey: 'TC-SRCH-01', title: '关键词搜索展示', status: 'passed', durationMs: 910 },
      { caseKey: 'TC-SRCH-02', title: 'AI 导购意图解析', status: 'passed', durationMs: 1650 },
    ],
  });

  service.recordFixAttempt(projectKey, {
    versionName: 'v1.1.0',
    caseKey: 'TC-AUTH-03',
    fromRunId: r11_1.id,
    commitSha: '7d2b84e',
    agentName: 'claude-code',
    summary: '在 authMiddleware 中增加 mfa_verified 声明检查，未完成二步校验前拒绝访问业务接口。',
    outcome: 'pending',
  });

  service.ingestRun({
    projectKey,
    versionName: 'v1.1.0',
    runType: 'partial',
    framework: 'playwright',
    triggerSource: 'ai-agent',
    gitBranch: 'release/1.1',
    gitCommit: '7d2b84e',
    startedAt: '2026-12-05T14:35:00.000Z',
    finishedAt: '2026-12-05T14:35:15.000Z',
    results: [
      { caseKey: 'TC-AUTH-03', title: '新设备登录强制 MFA', status: 'passed', durationMs: 1620 },
    ],
  });

  // 4. Version v1.2.0 (Active Testing! Shows rich multi-version evolution, regression, stale, deprecated, screenshots, Fix Packet)
  service.createVersion(projectKey, {
    versionName: 'v1.2.0',
    parentVersionName: 'v1.1.0',
    status: 'testing',
    gitBranch: 'feat/v1.2-multi-coupon',
    releaseNotes: '支持多张优惠券与会员折扣叠加计价；下线旧版积分纯文本入口；重构结算页按钮组件。',
    inheritScope: true,
  });

  // Deprecate TC-CHK-02 in v1.2.0
  service.updatePlanScopeRole(projectKey, 'v1.2.0', 'TC-CHK-02', 'deprecated');

  // Upgrade TC-CHK-01 to @v2 and add new v1.2.0 cases
  service.upsertCases(
    projectKey,
    [
      {
        caseKey: 'TC-CHK-01',
        featureKey: 'FEAT-CHECKOUT',
        title: '满减券与 VIP 95 折叠加下单且精确四舍五入（不出现负金额）',
        caseType: 'e2e',
        priority: 'P0',
        automationRef: 'tests/e2e/checkout.spec.ts::apply_coupon_and_pay',
        source: 'ai_calibrated',
        reviewStatus: 'approved',
        preconditions: 'VIP 会员购物车总价 398.00 元，叠加满 300 减 50 券 + 会员 95 折',
        steps: [
          { index: 1, action: '进入结算页勾选满减券与 VIP 折扣', expected: '先折后减或按规则计算：398 * 0.95 - 50 = 328.10' },
          { index: 2, action: '点击“确认并支付”按钮完成下单', expected: 'POST /api/orders 返回 201，实付 328.10' },
        ],
        expectedResult: '服务端与前端试算金额误差为 0.00，支付金额严格等于 328.10',
        tags: ['checkout', 'payment', 'multi-coupon'],
        changeNote: 'v1.2.0 叠加 VIP 95 折计算规则',
        createdBy: 'antigravity',
      },
      {
        caseKey: 'TC-CHK-03',
        featureKey: 'FEAT-CHECKOUT',
        title: '双券叠加后金额边界（折后金额小于门槛券时自动失效不可提交）',
        caseType: 'api',
        priority: 'P0',
        automationRef: 'tests/api/checkout.test.ts::coupon_stack_threshold_guard',
        source: 'ai_generated',
        reviewStatus: 'approved',
        preconditions: '商品总价 310.00 元，VIP 95 折后 294.50 元（低于满 300 门槛）',
        steps: [
          { index: 1, action: 'POST /api/orders/preview 同时传入 VIP 折扣与满 300 减 50 券', expected: '提示满减券不满足折后门槛，不应用该券' },
        ],
        expectedResult: '返回 200 且 rejectedCoupons 包含 COUPON-300-50，不返回 500',
        tags: ['checkout', 'boundary', 'multi-coupon'],
        changeNote: 'v1.2.0 新增叠券边界校验',
        createdBy: 'claude-code',
      },
      {
        caseKey: 'TC-CART-03',
        featureKey: 'FEAT-CART',
        title: '结算栏优惠明细卡片视觉回归检查（含移动端换行对齐）',
        caseType: 'visual',
        priority: 'P1',
        automationRef: 'tests/visual/checkout-summary.spec.ts::discount_breakdown_card',
        source: 'ai_generated',
        reviewStatus: 'pending',
        preconditions: '1440x900 视口加载双券叠加结算页',
        steps: [
          { index: 1, action: '展开优惠明细折叠面板并截图比对', expected: '像素差异 < 0.2%，价格右对齐' },
        ],
        expectedResult: '视觉基线对比通过',
        tags: ['visual', 'checkout'],
        changeNote: 'v1.2.0 新增视觉回归用例',
        createdBy: 'cursor-agent',
      },
    ],
    'v1.2.0',
  );

  // Mark TC-SRCH-01 as stale because search header changed in v1.2
  service.markCaseStale(
    projectKey,
    'TC-SRCH-01',
    true,
    'v1.2.0 重构了顶部搜索栏与 AI 导购统一入口，请确认关键词搜索回归步骤是否需更新',
  );

  const shot1 = makeMockScreenshotSvg({
    title: 'Checkout 结算页 — 多券叠加下单失败现场',
    url: 'http://127.0.0.1:3000/checkout?mode=multi-coupon',
    badge: 'FAILED · HTTP 500',
    badgeColor: '#e11d48',
    highlightText: 'Expected payableAmount: 328.10 | Received: NaN (500)',
    detailLine: 'POST /api/orders -> 500 TypeError: Cannot read properties of undefined (reading "discountRate")',
  });

  const shot2 = makeMockScreenshotSvg({
    title: 'Checkout UI 重构 — 提交按钮定位超时',
    url: 'http://127.0.0.1:3000/checkout/summary',
    badge: 'LOCATOR TIMEOUT',
    badgeColor: '#d97706',
    highlightText: 'TimeoutError: waiting for locator("[data-testid=legacy-summary-toggle]")',
    detailLine: 'Element detached or renamed to [data-testid="discount-breakdown-trigger"] in commit a91f02d',
  });

  // v1.2.0 Round #1 (Full Run: 3 failures)
  const r12_1 = service.ingestRun({
    projectKey,
    versionName: 'v1.2.0',
    runType: 'full',
    framework: 'playwright',
    triggerSource: 'cli',
    gitBranch: 'feat/v1.2-multi-coupon',
    gitCommit: 'a91f02d',
    startedAt: '2026-12-09T11:10:00.000Z',
    finishedAt: '2026-12-09T11:12:45.000Z',
    results: [
      { caseKey: 'TC-AUTH-01', title: '邮箱密码登录成功', status: 'passed', durationMs: 1480 },
      { caseKey: 'TC-AUTH-02', title: '连续 5 次错误密码锁定', status: 'passed', durationMs: 310 },
      { caseKey: 'TC-AUTH-03', title: '新设备登录强制 MFA', status: 'passed', durationMs: 1590 },
      { caseKey: 'TC-CART-01', title: '同 SKU 合并计算', status: 'passed', durationMs: 44 },
      {
        caseKey: 'TC-CART-02',
        title: '超库存加购拦截',
        status: 'failed',
        durationMs: 290,
        errorMessage: 'expect(response.status).toBe(409) // received 400',
        stackTrace:
          'AssertionError: expect(received).toBe(expected)\n    at tests/api/cart.test.ts:45:29\n    at src/services/cartService.ts:112:11',
        assertionDiff: { operator: 'toBe', expected: '409', actual: '400' },
      },
      {
        caseKey: 'TC-CHK-01',
        title: '满减券与 VIP 95 折叠加下单',
        status: 'failed',
        durationMs: 3420,
        errorMessage: 'POST /api/orders failed with 500: Cannot read properties of undefined (reading "discountRate")',
        stackTrace:
          'Error: POST /api/orders failed with 500: Cannot read properties of undefined (reading "discountRate")\n    at PricingEngine.applyCouponStack (src/domain/pricing/couponStack.ts:74:23)\n    at OrderController.createOrder (src/api/orders.ts:118:19)\n    at tests/e2e/checkout.spec.ts:62:11\n    at node_modules/playwright/lib/worker.js:209:12',
        assertionDiff: {
          operator: 'toEqual',
          expected: '{ status: 201, payableAmount: 328.10 }',
          actual: '{ status: 500, error: "TypeError: Cannot read properties of undefined (reading \'discountRate\')" }',
        },
        consoleLogs: [
          { level: 'error', message: 'Uncaught (in promise) Error: Order submission failed (HTTP 500)', timestamp: '2026-12-09T11:11:32.104Z' },
        ],
        networkErrors: [
          {
            method: 'POST',
            url: '/api/orders',
            status: 500,
            statusText: 'Internal Server Error',
            responsePreview: '{"code":"INTERNAL_ERROR","message":"Cannot read properties of undefined (reading \'discountRate\')"}',
          },
        ],
        artifacts: [
          {
            kind: 'screenshot',
            label: '失败瞬间截图 — 结算页 500 报错',
            stepIndex: 2,
            fileName: 'tc-chk-01-failure.svg',
            mimeType: 'image/svg+xml',
            contentBase64: shot1,
          },
        ],
      },
      {
        caseKey: 'TC-CHK-03',
        title: '双券叠加折后低于门槛自动失效',
        status: 'failed',
        durationMs: 410,
        errorMessage: 'POST /api/orders failed with 500: Cannot read properties of undefined (reading "discountRate")',
        stackTrace:
          'Error: POST /api/orders failed with 500: Cannot read properties of undefined (reading "discountRate")\n    at PricingEngine.applyCouponStack (src/domain/pricing/couponStack.ts:74:23)\n    at tests/api/checkout.test.ts:39:17',
        assertionDiff: {
          operator: 'toBe',
          expected: '200 (rejectedCoupons: ["COUPON-300-50"])',
          actual: '500 Internal Server Error',
        },
        networkErrors: [
          {
            method: 'POST',
            url: '/api/orders/preview',
            status: 500,
            statusText: 'Internal Server Error',
            responsePreview: '{"code":"INTERNAL_ERROR","message":"Cannot read properties of undefined (reading \'discountRate\')"}',
          },
        ],
      },
      {
        caseKey: 'TC-CART-03',
        title: '结算栏优惠明细卡片视觉回归检查',
        status: 'failed',
        durationMs: 5120,
        errorMessage: 'TimeoutError: waiting for locator("[data-testid=legacy-summary-toggle]") to be visible',
        stackTrace:
          'TimeoutError: locator.click: Timeout 5000ms exceeded.\n    at tests/visual/checkout-summary.spec.ts:24:48\n    at node_modules/playwright/lib/client/locator.js:94:18',
        artifacts: [
          {
            kind: 'screenshot',
            label: '元素定位超时截图',
            stepIndex: 1,
            fileName: 'tc-cart-03-timeout.svg',
            mimeType: 'image/svg+xml',
            contentBase64: shot2,
          },
        ],
      },
      { caseKey: 'TC-SRCH-01', title: '关键词搜索展示', status: 'passed', durationMs: 890 },
      { caseKey: 'TC-SRCH-02', title: 'AI 导购意图解析', status: 'passed', durationMs: 1740 },
    ],
  });

  // Record an AI fix attempt that fixed TC-CART-02, and a failed first attempt on TC-CHK-01
  service.recordFixAttempt(projectKey, {
    versionName: 'v1.2.0',
    caseKey: 'TC-CART-02',
    fromRunId: r12_1.id,
    commitSha: 'c42e81b',
    agentName: 'claude-code',
    summary: '恢复 cartService 中超库存校验抛出 ConflictError(409) 而非 ValidationError(400)。',
    outcome: 'pending',
  });

  const r12_1Detail = service.getRunDetail(r12_1.id);
  const chk01Result = r12_1Detail.results.find((r) => r.caseKey === 'TC-CHK-01');
  const cart03Result = r12_1Detail.results.find((r) => r.caseKey === 'TC-CART-03');

  if (chk01Result) {
    service.updateResultTriage(
      chk01Result.id,
      {
        triageStatus: 'confirmed_bug',
        triageNote: '确认是 PricingEngine.applyCouponStack 未判空 vipProfile 导致的真实 500 缺陷，严禁修改断言！',
      },
      true,
    );
    service.recordFixAttempt(projectKey, {
      versionName: 'v1.2.0',
      caseKey: 'TC-CHK-01',
      errorSignature: chk01Result.errorSignature,
      fromRunId: r12_1.id,
      commitSha: 'd01a34f',
      agentName: 'cursor-agent',
      summary: '尝试在前端请求体补传 vipTier 字段，但后端 preview 接口仍读取 undefined.discountRate，未解决根因。',
      outcome: 'still_failing',
    });
  }

  if (cart03Result) {
    service.updateResultTriage(
      cart03Result.id,
      {
        triageStatus: 'outdated_case',
        triageNote: 'v1.2.0 重构结算卡片后按钮 data-testid 已改为 discount-breakdown-trigger，可同步更新脚本与用例快照。',
      },
      true,
    );
  }

  // v1.2.0 Round #2 (Partial Run after AI fixed TC-CART-02!)
  service.ingestRun({
    projectKey,
    versionName: 'v1.2.0',
    runType: 'partial',
    framework: 'vitest',
    triggerSource: 'ai-agent',
    gitBranch: 'feat/v1.2-multi-coupon',
    gitCommit: 'c42e81b',
    startedAt: '2026-12-09T11:28:00.000Z',
    finishedAt: '2026-12-09T11:28:06.000Z',
    results: [
      { caseKey: 'TC-CART-02', title: '超库存加购拦截', status: 'passed', durationMs: 182 },
    ],
  });

  return { seeded: true, projectKey };
}
