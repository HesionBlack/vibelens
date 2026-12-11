import fs from 'node:fs';
import path from 'node:path';
import type { IngestResultItem, ResultStatus, RunnerFramework } from '@vibelens/shared';

function readArtifactBase64(filePath: string, reportDir: string): string | undefined {
  const candidates = [filePath, path.resolve(reportDir, filePath)];
  for (const p of candidates) {
    if (p && fs.existsSync(p) && fs.statSync(p).isFile()) {
      return fs.readFileSync(p).toString('base64');
    }
  }
  return undefined;
}

function inferArtifactKind(contentType: string, name?: string) {
  const ct = contentType.toLowerCase();
  if (ct === 'image/gif' || /\.gif$/i.test(name || '')) return 'gif' as const;
  if (ct.startsWith('video/') || /\.(webm|mp4)$/i.test(name || '')) return 'video' as const;
  if (ct.startsWith('image/')) return 'screenshot' as const;
  return 'raw_log' as const;
}

function parsePlaywrightJson(raw: string, reportDir: string): IngestResultItem[] {
  const data = JSON.parse(raw) as { suites?: Array<Record<string, unknown>> };
  const items: IngestResultItem[] = [];

  const walkSuite = (suite: Record<string, unknown>, prefix: string[]) => {
    const title = typeof suite.title === 'string' && suite.title ? suite.title : '';
    const file = typeof suite.file === 'string' ? suite.file : '';
    const nextPrefix = title ? [...prefix, title] : prefix;

    const specs = (suite.specs as Array<Record<string, unknown>> | undefined) ?? [];
    for (const spec of specs) {
      const specTitle = String(spec.title ?? 'Unnamed spec');
      const specFile = String(spec.file ?? file ?? '');
      const tests = (spec.tests as Array<Record<string, unknown>> | undefined) ?? [];
      for (const t of tests) {
        const results = (t.results as Array<Record<string, unknown>> | undefined) ?? [];
        const last = results[results.length - 1] ?? {};
        const pwStatus = String(t.status ?? last.status ?? 'passed');
        let status: ResultStatus = 'passed';
        if (pwStatus === 'expected' || pwStatus === 'passed') status = 'passed';
        else if (pwStatus === 'flaky') status = 'flaky';
        else if (pwStatus === 'skipped') status = 'skipped';
        else status = 'failed';

        const errObj = (last.error as { message?: string; stack?: string } | undefined) ?? {};
        const artifacts: NonNullable<IngestResultItem['artifacts']> = [];
        const attachments =
          (last.attachments as Array<{
            name?: string;
            contentType?: string;
            path?: string;
            body?: string;
          }>) ?? [];

        for (const att of attachments) {
          const contentType = att.contentType || 'application/octet-stream';
          if (att.path) {
            const b64 = readArtifactBase64(att.path, reportDir);
            if (b64) {
              artifacts.push({
                kind: inferArtifactKind(contentType, att.path),
                label: att.name || path.basename(att.path),
                fileName: path.basename(att.path),
                mimeType: contentType,
                contentBase64: b64,
              });
            }
          } else if (att.body) {
            artifacts.push({
              kind: inferArtifactKind(contentType, att.name),
              label: att.name || 'attachment',
              fileName: `${att.name || 'attachment'}.bin`,
              mimeType: contentType,
              contentBase64: att.body,
            });
          }
        }

        items.push({
          title: [...nextPrefix, specTitle].join(' > '),
          automationRef: specFile ? `${specFile}::${specTitle}` : specTitle,
          caseType: 'e2e',
          status,
          durationMs: Number(last.duration ?? 0),
          errorMessage: errObj.message || '',
          stackTrace: errObj.stack || '',
          artifacts,
        });
      }
    }

    for (const child of (suite.suites as Array<Record<string, unknown>> | undefined) ?? []) {
      walkSuite(child, nextPrefix);
    }
  };

  for (const s of data.suites ?? []) walkSuite(s, []);
  return items;
}

function parseVitestJson(raw: string): IngestResultItem[] {
  const data = JSON.parse(raw) as {
    testResults?: Array<{
      name?: string;
      assertionResults?: Array<{
        fullName?: string;
        title?: string;
        status?: string;
        duration?: number;
        failureMessages?: string[];
      }>;
    }>;
  };
  const items: IngestResultItem[] = [];
  for (const suite of data.testResults ?? []) {
    const file = suite.name ? path.basename(suite.name) : '';
    for (const ar of suite.assertionResults ?? []) {
      const st = String(ar.status ?? 'passed');
      const status: ResultStatus =
        st === 'passed' ? 'passed' : st === 'pending' || st === 'skipped' ? 'skipped' : 'failed';
      const failureText = (ar.failureMessages ?? []).join('\n');
      const title = ar.fullName || ar.title || 'Unnamed test';
      items.push({
        title,
        automationRef: file ? `${file}::${ar.title || title}` : title,
        caseType: 'unit',
        status,
        durationMs: Math.round(Number(ar.duration ?? 0)),
        errorMessage: failureText.split('\n')[0] || '',
        stackTrace: failureText,
      });
    }
  }
  return items;
}

function parseGenericJson(raw: string, reportDir: string): IngestResultItem[] {
  const parsed = JSON.parse(raw) as unknown;
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as { results?: unknown[] }).results)
      ? (parsed as { results: unknown[] }).results
      : [];
  return (list as Array<Record<string, unknown>>).map((r) => {
    const rawArts = (r.artifacts as Array<Record<string, unknown>> | undefined) ?? [];
    const artifacts: NonNullable<IngestResultItem['artifacts']> = [];
    for (const a of rawArts) {
      let b64 = typeof a.contentBase64 === 'string' ? a.contentBase64 : undefined;
      if (!b64 && typeof a.filePath === 'string') {
        b64 = readArtifactBase64(a.filePath, reportDir);
      }
      const fileName = String(a.fileName || (typeof a.filePath === 'string' ? path.basename(a.filePath) : 'artifact.png'));
      const mimeType = String(a.mimeType || 'image/png');
      artifacts.push({
        kind: (a.kind as NonNullable<IngestResultItem['artifacts']>[number]['kind']) || inferArtifactKind(mimeType, fileName),
        label: String(a.label || fileName),
        stepIndex: typeof a.stepIndex === 'number' ? a.stepIndex : undefined,
        fileName,
        mimeType,
        contentBase64: b64,
        url: typeof a.url === 'string' ? a.url : undefined,
      });
    }

    return {
      caseKey: typeof r.caseKey === 'string' ? r.caseKey : undefined,
      automationRef: typeof r.automationRef === 'string' ? r.automationRef : undefined,
      title: String(r.title || r.caseKey || 'Unnamed test'),
      featureKey: typeof r.featureKey === 'string' ? r.featureKey : undefined,
      caseType: (r.caseType as IngestResultItem['caseType']) || 'api',
      priority: (r.priority as IngestResultItem['priority']) || 'P1',
      status: (r.status as ResultStatus) || 'passed',
      durationMs: Number(r.durationMs ?? 0),
      errorMessage: String(r.errorMessage ?? ''),
      stackTrace: String(r.stackTrace ?? ''),
      assertionDiff: (r.assertionDiff as IngestResultItem['assertionDiff']) ?? null,
      consoleLogs: (r.consoleLogs as IngestResultItem['consoleLogs']) ?? [],
      networkErrors: (r.networkErrors as IngestResultItem['networkErrors']) ?? [],
      artifacts,
    };
  });
}

function unescapeXml(str: string): string {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseJunitXml(raw: string): IngestResultItem[] {
  const items: IngestResultItem[] = [];
  const tcRegex = /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/gi;
  let match: RegExpExecArray | null;
  while ((match = tcRegex.exec(raw)) !== null) {
    const attrs = match[1] || '';
    const body = match[2] || '';
    const getAttr = (name: string) => {
      const m = new RegExp(`${name}="([^"]*)"`, 'i').exec(attrs);
      return m ? unescapeXml(m[1]) : '';
    };
    const name = getAttr('name') || 'Unnamed test';
    const classname = getAttr('classname');
    const timeSec = Number(getAttr('time') || 0);
    const hasSkipped = /<skipped\b/i.test(body);
    const failMatch = /<(?:failure|error)\b([^>]*)>([\s\S]*?)<\/(?:failure|error)>/i.exec(body);
    let status: ResultStatus = 'passed';
    let errorMessage = '';
    let stackTrace = '';
    if (hasSkipped) {
      status = 'skipped';
    } else if (failMatch) {
      status = 'failed';
      const msgM = /message="([^"]*)"/i.exec(failMatch[1] || '');
      stackTrace = unescapeXml((failMatch[2] || '').trim());
      errorMessage = msgM ? unescapeXml(msgM[1]) : stackTrace.split('\n')[0] || 'Test failed';
    }
    items.push({
      title: classname ? `${classname}::${name}` : name,
      automationRef: classname ? `${classname}::${name}` : name,
      caseType: 'unit',
      status,
      durationMs: Math.round(timeSec * 1000),
      errorMessage,
      stackTrace,
    });
  }
  return items;
}

export function detectReportFramework(filePath: string, raw: string): Exclude<RunnerFramework, 'auto'> {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.xml') || raw.trimStart().startsWith('<')) return 'junit';
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (Array.isArray(parsed.suites)) return 'playwright';
    if (Array.isArray(parsed.testResults)) return 'vitest';
  } catch {
    // fallback generic
  }
  return 'generic';
}

export function parseReportFileServer(
  filePath: string,
  framework: RunnerFramework = 'auto',
): { framework: Exclude<RunnerFramework, 'auto'>; items: IngestResultItem[] } {
  const abs = path.resolve(filePath);
  const raw = fs.readFileSync(abs, 'utf8');
  const dir = path.dirname(abs);
  const resolved = framework === 'auto' ? detectReportFramework(abs, raw) : framework;
  switch (resolved) {
    case 'playwright':
      return { framework: 'playwright', items: parsePlaywrightJson(raw, dir) };
    case 'vitest':
      return { framework: 'vitest', items: parseVitestJson(raw) };
    case 'junit':
      return { framework: 'junit', items: parseJunitXml(raw) };
    case 'generic':
    default:
      return { framework: 'generic', items: parseGenericJson(raw, dir) };
  }
}

export const AUTO_REPORT_CANDIDATES = [
  'playwright-report.json',
  'test-results/results.json',
  'test-results.json',
  'vitest-report.json',
  'vitest-results.json',
  'reports/playwright.json',
  'reports/vitest.json',
  'reports/junit.xml',
  'junit.xml',
];
