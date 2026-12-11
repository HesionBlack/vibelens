import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { describe, it, expect, afterEach } from 'vitest';
import { parseReportFile } from './index.js';

describe('@testlens/cli report adapters', () => {
  const dirs: string[] = [];

  afterEach(() => {
    for (const d of dirs.splice(0)) {
      fs.rmSync(d, { recursive: true, force: true });
    }
  });

  it('parses Vitest JSON, Playwright JSON (with screenshot attachment), and JUnit XML', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'testlens-cli-'));
    dirs.push(dir);

    // 1. Vitest JSON
    const vitestPath = path.join(dir, 'vitest.json');
    fs.writeFileSync(
      vitestPath,
      JSON.stringify({
        testResults: [
          {
            name: 'tests/cart.test.ts',
            assertionResults: [
              { fullName: 'Cart > adds item', title: 'adds item', status: 'passed', duration: 12 },
              {
                fullName: 'Cart > rejects overstock',
                title: 'rejects overstock',
                status: 'failed',
                duration: 28,
                failureMessages: ['AssertionError: expected 400 to be 409\n at cart.test.ts:10'],
              },
            ],
          },
        ],
      }),
    );
    const vitestItems = parseReportFile('vitest', vitestPath);
    expect(vitestItems).toHaveLength(2);
    expect(vitestItems[1].status).toBe('failed');

    // 2. Playwright JSON with local screenshot
    const shotPath = path.join(dir, 'fail.png');
    fs.writeFileSync(shotPath, Buffer.from('fake-png-bytes'));
    const pwPath = path.join(dir, 'pw.json');
    fs.writeFileSync(
      pwPath,
      JSON.stringify({
        suites: [
          {
            title: 'Checkout',
            file: 'tests/e2e/checkout.spec.ts',
            specs: [
              {
                title: '[TC-CHK-01] applies coupon',
                file: 'tests/e2e/checkout.spec.ts',
                tests: [
                  {
                    status: 'unexpected',
                    results: [
                      {
                        status: 'failed',
                        duration: 1230,
                        error: { message: 'HTTP 500', stack: 'Error: HTTP 500' },
                        attachments: [
                          { name: 'screenshot', contentType: 'image/png', path: shotPath },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    );
    const pwItems = parseReportFile('playwright', pwPath);
    expect(pwItems).toHaveLength(1);
    expect(pwItems[0].status).toBe('failed');
    expect(pwItems[0].artifacts?.[0].contentBase64).toBe(
      Buffer.from('fake-png-bytes').toString('base64'),
    );

    // 3. JUnit XML
    const junitPath = path.join(dir, 'junit.xml');
    fs.writeFileSync(
      junitPath,
      `<testsuites><testsuite name="api"><testcase classname="test_auth" name="test_login" time="0.25"/><testcase classname="test_auth" name="test_mfa" time="0.41"><failure message="Expected 403">AssertionError: 200 != 403</failure></testcase></testsuite></testsuites>`,
    );
    const junitItems = parseReportFile('junit', junitPath);
    expect(junitItems).toHaveLength(2);
    expect(junitItems[0].status).toBe('passed');
    expect(junitItems[1].status).toBe('failed');
  });
});
