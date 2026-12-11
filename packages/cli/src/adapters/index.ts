import fs from 'node:fs';
import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import type { IngestResultItem, ResultStatus } from '@vibelens/shared';

export type SupportedFramework = 'playwright' | 'vitest' | 'junit' | 'generic';

function readArtifactBase64(filePath: string, reportDir: string): string | undefined {
  const candidates = [filePath, path.resolve(reportDir, filePath)];
  for (const p of candidates) {
    if (p && fs.existsSync(p) && fs.statSync(p).isFile()) {
      return fs.readFileSync(p).toString('base64');
    }
  }
  return undefined;
}

function parsePlaywrightJson(raw: string, reportDir: string): IngestResultItem[] {
  const data = JSON.parse(raw) as {
    suites?: Array<Record<string, unknown>>;
  };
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
          const inferKind = (ct: string, name?: string) => {
            if (ct === 'image/gif' || /\.gif$/i.test(name || '')) return 'gif' as const;
            if (ct.startsWith('video/') || /\.(webm|mp4)$/i.test(name || '')) return 'video' as const;
            if (ct.startsWith('image/')) return 'screenshot' as const;
            return 'raw_log' as const;
          };
          if (att.path) {
            const b64 = readArtifactBase64(att.path, reportDir);
            if (b64) {
              artifacts.push({
                kind: inferKind(contentType, att.path),
                label: att.name || path.basename(att.path),
                fileName: path.basename(att.path),
                mimeType: contentType,
                contentBase64: b64,
              });
            }
          } else if (att.body) {
            artifacts.push({
              kind: inferKind(contentType, att.name),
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

    const children = (suite.suites as Array<Record<string, unknown>> | undefined) ?? [];
    for (const child of children) {
      walkSuite(child, nextPrefix);
    }
  };

  for (const s of data.suites ?? []) {
    walkSuite(s, []);
  }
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

  for (const fileRes of data.testResults ?? []) {
    const filePath = fileRes.name ? path.basename(fileRes.name) : '';
    for (const a of fileRes.assertionResults ?? []) {
      let status: ResultStatus = 'passed';
      if (a.status === 'passed') status = 'passed';
      else if (a.status === 'pending' || a.status === 'skipped' || a.status === 'todo') {
        status = 'skipped';
      } else {
        status = 'failed';
      }

      const failText = (a.failureMessages ?? []).join('\n\n');
      const firstLine = failText.split('\n')[0] || '';
      items.push({
        title: a.fullName || a.title || 'Unnamed test',
        automationRef: filePath ? `${filePath}::${a.title || a.fullName}` : a.fullName || '',
        caseType: 'unit',
        status,
        durationMs: Math.round(Number(a.duration ?? 0)),
        errorMessage: firstLine,
        stackTrace: failText,
      });
    }
  }
  return items;
}

function parseJunitXml(raw: string): IngestResultItem[] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    isArray: (name) => name === 'testsuite' || name === 'testcase',
  });
  const parsed = parser.parse(raw) as {
    testsuites?: { testsuite?: Array<Record<string, unknown>> };
    testsuite?: Array<Record<string, unknown>>;
  };

  const suites = parsed.testsuites?.testsuite ?? parsed.testsuite ?? [];
  const items: IngestResultItem[] = [];

  for (const suite of suites) {
    const cases = (suite.testcase as Array<Record<string, unknown>> | undefined) ?? [];
    for (const tc of cases) {
      const classname = String(tc['@_classname'] ?? '');
      const name = String(tc['@_name'] ?? 'Unnamed testcase');
      const timeSec = Number(tc['@_time'] ?? 0);

      let status: ResultStatus = 'passed';
      let errorMessage = '';
      let stackTrace = '';

      const failure = tc.failure as Record<string, unknown> | string | undefined;
      const errNode = tc.error as Record<string, unknown> | string | undefined;

      if (tc.skipped !== undefined) {
        status = 'skipped';
      } else if (failure || errNode) {
        status = 'failed';
        const node = failure ?? errNode;
        if (typeof node === 'string') {
          errorMessage = node.split('\n')[0] || 'Test failed';
          stackTrace = node;
        } else if (node && typeof node === 'object') {
          errorMessage = String(node['@_message'] ?? node['#text'] ?? 'Test failed');
          stackTrace = String(node['#text'] ?? errorMessage);
        }
      }

      items.push({
        title: classname ? `${classname} :: ${name}` : name,
        automationRef: classname ? `${classname}::${name}` : name,
        caseType: 'api',
        status,
        durationMs: Math.round(timeSec * 1000),
        errorMessage,
        stackTrace,
      });
    }
  }
  return items;
}

function parseGenericJson(raw: string, reportDir: string): IngestResultItem[] {
  const parsed = JSON.parse(raw) as IngestResultItem[] | { results: IngestResultItem[] };
  const list = Array.isArray(parsed) ? parsed : parsed.results ?? [];

  return list.map((item) => ({
    ...item,
    artifacts: (item.artifacts ?? []).map((art) => {
      if (!art.contentBase64 && art.fileName) {
        const b64 = readArtifactBase64(art.fileName, reportDir);
        if (b64) {
          return {
            ...art,
            fileName: path.basename(art.fileName),
            contentBase64: b64,
          };
        }
      }
      return art;
    }),
  }));
}

export function parseReportFile(
  framework: SupportedFramework,
  reportFilePath: string,
): IngestResultItem[] {
  const absPath = path.resolve(reportFilePath);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Report file not found: ${absPath}`);
  }
  const raw = fs.readFileSync(absPath, 'utf-8');
  const reportDir = path.dirname(absPath);

  switch (framework) {
    case 'playwright':
      return parsePlaywrightJson(raw, reportDir);
    case 'vitest':
      return parseVitestJson(raw);
    case 'junit':
      return parseJunitXml(raw);
    case 'generic':
      return parseGenericJson(raw, reportDir);
    default:
      throw new Error(`Unsupported framework: ${framework}`);
  }
}
