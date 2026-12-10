process.env.NODE_ENV = 'test';
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { __setAiClientForTesting } from '../server';
import type { GeminiModelClient } from '../server';
import {
  CASES,
  runCase,
  installNetworkGuard,
  type CaseRecord,
  type CharacterizationCase,
  type MockBehavior,
  type SdkWireRecord
} from './fixtures/gemini-characterization.harness';
import { apiResponse, startApp, validPedagogy, validQuiz, VALID_QUIZ_JSON, type RunningApp } from './fixtures/security.harness';

// The B01 harness (kept byte-for-byte) mocks a provider response as { text }, the only field
// the PRE server read. The server now accepts only the API shape with completion metadata
// (candidates + finishReason) and rejects responses without it. A recorded { text } mock
// stands for a complete generation, so it is converted to that shape with finishReason STOP;
// mocks without a `text` key ('empty-object') pass through unchanged and are rejected.
function setHarnessClient(client: GeminiModelClient | null): void {
  __setAiClientForTesting(
    client && {
      models: {
        generateContent: async (params) => {
          const response = (await client.models.generateContent(params)) as Record<string, unknown> | null;
          return response && typeof response === 'object' && 'text' in response && !('candidates' in response)
            ? apiResponse(response.text as string | null | undefined)
            : response;
        }
      }
    }
  );
}

// Transition matrix over the PRE characterization (tests/fixtures/gemini-characterization.pre.json).
//
// The golden file and its harness are kept byte-for-byte: they document the behaviour of
// the server before the security hardening. Each recorded case is classified here as
//   invariant - the recorded outcome still holds (status, response contract, model config);
//   changed   - the outcome changed on purpose (reason given per case);
//   retired   - the behaviour was removed on purpose.
// Expected values below are written from the new contract, not derived from POST runs.
//
// Retired as a whole: the legacy request contract, where the client sent the historical
// context as free text (pointName, description, selectedDoc, selectedBib, duration as a
// string). Every recorded request is first replayed verbatim and must now be rejected with
// 400 before any model call. Each case is then replayed in its migrated form (identifiers
// resolved by the server) and checked against the matrix.

const golden = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'tests/fixtures/gemini-characterization.pre.json'), 'utf-8')
) as { records: CaseRecord[]; sdkWire: SdkWireRecord };

type Change = 'invariant' | 'changed' | 'retired';

interface MatrixEntry {
  change: Change;
  reason: string;
  /** Migrated request body; undefined keeps the recorded request (method, path, body). */
  body?: unknown;
  /** Model behaviour for the migrated run; undefined keeps the recorded mock. */
  mock?: MockBehavior;
  expect: { status: number; code?: string; calls: number; titlePrefix?: string; error?: string };
  /** Text that must not appear anywhere in the response. */
  mustNotLeak?: string[];
}

const P = (o: Record<string, unknown> = {}) => {
  const base = validPedagogy({ curriculum: undefined, documentId: undefined, bibliographyIndex: undefined, onboardingFocus: undefined, sourceLanguage: undefined });
  const body: Record<string, unknown> = { ...base, ...o };
  for (const k of Object.keys(body)) if (body[k] === undefined) delete body[k];
  return body;
};
const Q = (o: Record<string, unknown> = {}) => {
  const body: Record<string, unknown> = { ...validQuiz({ documentId: undefined, onboardingFocus: undefined, sourceLanguage: undefined }), ...o };
  for (const k of Object.keys(body)) if (body[k] === undefined) delete body[k];
  return body;
};
const lessons = (n: number) => ({ value: n, unit: 'lessons' });
const ALL_FOCUS = ['social_scale', 'administration', 'writing_sources', 'religions', 'trade_networks', 'gender_history'];
const ok200 = (titlePrefix?: string) => ({ status: 200, calls: 1, titlePrefix });
const bad = (code: string, error?: string) => ({ status: 400, code, calls: 0, error });
const QUIZ_OK: MockBehavior = { kind: 'text', text: VALID_QUIZ_JSON };
const MISSING_P = 'Missing required parameters (language, pointId, format, duration, gradeLevel).';
const MISSING_Q = 'Missing required parameters (language, pointId, gradeLevel).';
const INVALID_LANG = 'Invalid language code.';

const MATRIX: Record<string, MatrixEntry> = {
  'P01-pt-lesson_plan-full': { change: 'invariant', reason: 'response contract, title label, model and temperature unchanged; prompt rebuilt from corpus ids', body: P({ documentId: 'stela_tanyidamani', bibliographyIndex: 0, onboardingFocus: ['social_scale'], curriculum: 'História' }), expect: ok200('Plano de Aula - ') },
  'P02-en-activity-ptOnlyDoc-bareBib': { change: 'invariant', reason: 'English title label unchanged', body: P({ language: 'en', format: 'activity', documentId: 'stela_tanyidamani', bibliographyIndex: 0 }), expect: ok200('Activity Sheet - ') },
  'P03-fr-didactic_sequence-allFocus': { change: 'invariant', reason: 'French title label unchanged; duration now counted in lessons', body: P({ language: 'fr', format: 'didactic_sequence', duration: lessons(2), onboardingFocus: ALL_FOCUS, documentId: 'stela_tanyidamani', bibliographyIndex: 0 }), expect: ok200('Séquence Didactique - ') },
  'P04-es-lesson_plan-minimal-undefinedFields': { change: 'invariant', reason: 'Spanish title label unchanged; optional fields may be absent', body: P({ language: 'es', pointId: 'great_zimbabwe' }), expect: ok200('Plan de Clase - ') },
  'P05-sw-activity-nonNative-ptFallback': { change: 'changed', reason: 'non-native output language: title uses the interface-language label instead of the raw format code', body: P({ language: 'sw', format: 'activity', documentId: 'stela_tanyidamani', bibliographyIndex: 0 }), expect: ok200('Activity Sheet - ') },
  'P06-zh-CN-didactic_sequence': { change: 'changed', reason: 'non-native output language: title label instead of raw format code', body: P({ language: 'zh-CN', format: 'didactic_sequence', duration: lessons(2), onboardingFocus: ['religions'] }), expect: ok200('Didactic Sequence - ') },
  'P07-pt-BR-regionalVariant-notNative': { change: 'changed', reason: 'output language restricted to the languages offered by the interface', body: P({ language: 'pt-BR' }), expect: bad('invalid_language', INVALID_LANG) },
  'P08-en-abc-IntlThrows-EnglishFallback': { change: 'changed', reason: 'unsupported language rejected instead of silently falling back to English', body: P({ language: 'en-abc', format: 'activity' }), expect: bad('invalid_language', INVALID_LANG) },
  'P09-und-root': { change: 'changed', reason: 'unsupported language rejected', body: P({ language: 'und', format: 'activity' }), expect: bad('invalid_language', INVALID_LANG) },
  'P10-pt-unknownFormat': { change: 'changed', reason: 'unknown format rejected (was generated and titled as a didactic sequence)', body: P({ format: 'podcast' }), expect: bad('invalid_request') },
  'P11-yo-unknownFormat-rawTitle': { change: 'changed', reason: 'unknown format rejected', body: P({ language: 'yo', format: 'podcast' }), expect: bad('invalid_request') },
  'P12-en-emptyFocusArray-numericFields-templateChars': { change: 'changed', reason: 'no coercion: numeric gradeLevel and bare-number duration rejected', body: P({ language: 'en', gradeLevel: 7, duration: 90, onboardingFocus: [] }), expect: bad('invalid_request') },
  'P13-es-bibNoteMissingLanguage': { change: 'invariant', reason: 'Spanish activity title label unchanged', body: P({ language: 'es', format: 'activity', bibliographyIndex: 0 }), expect: ok200('Ficha de Actividades - ') },
  'P20-missing-all': { change: 'invariant', reason: 'status and missing-parameter class kept; message lists the new required fields', body: {}, expect: bad('missing_parameters', MISSING_P) },
  'P21-missing-format': { change: 'invariant', reason: 'missing format still 400', body: P({ format: undefined }), expect: bad('missing_parameters', MISSING_P) },
  'P22-empty-language': { change: 'invariant', reason: 'empty language still counts as missing', body: P({ language: '' }), expect: bad('missing_parameters', MISSING_P) },
  'P23-numeric-language': { change: 'invariant', reason: 'same status and message', body: P({ language: 12 }), expect: bad('invalid_language', INVALID_LANG) },
  'P24-array-language': { change: 'invariant', reason: 'same status and message', body: P({ language: ['pt'] }), expect: bad('invalid_language', INVALID_LANG) },
  'P25-uppercase-language': { change: 'invariant', reason: 'same status and message', body: P({ language: 'PT' }), expect: bad('invalid_language', INVALID_LANG) },
  'P26-underscore-language': { change: 'invariant', reason: 'same status and message', body: P({ language: 'pt_BR' }), expect: bad('invalid_language', INVALID_LANG) },
  'P27-focus-as-string-TypeError': { change: 'changed', reason: 'was 500 exposing a TypeError message; now 400 before any work', body: P({ onboardingFocus: 'social_scale' }), expect: bad('invalid_request'), mustNotLeak: ['is not a function'] },
  'P28-malformed-selectedDoc-TypeError': { change: 'changed', reason: 'documents are resolved by id; a document of another point is rejected', body: P({ documentId: 'rosetta_kemet' }), expect: bad('invalid_request'), mustNotLeak: ['Cannot read properties'] },
  'P29-empty-text': { change: 'changed', reason: 'empty model output is an invalid provider response (502)', body: P(), expect: { status: 502, code: 'invalid_provider_response', calls: 1 } },
  'P30-null-text': { change: 'changed', reason: 'as P29', body: P(), expect: { status: 502, code: 'invalid_provider_response', calls: 1 } },
  'P31-no-text-field': { change: 'changed', reason: 'as P29', body: P(), expect: { status: 502, code: 'invalid_provider_response', calls: 1 } },
  'P32-upstream-Error': { change: 'changed', reason: 'provider failure is 502 with a fixed message; the error message is no longer returned', body: P(), expect: { status: 502, code: 'provider_error', calls: 1 }, mustNotLeak: ['synthetic upstream failure'] },
  'P33-upstream-non-Error': { change: 'changed', reason: 'non-Error throw handled as provider failure', body: P(), expect: { status: 502, code: 'provider_error', calls: 1 } },
  'P34-no-client-no-key': { change: 'changed', reason: 'missing credentials: 503 without naming the variable', body: P(), expect: { status: 503, code: 'generation_unavailable', calls: 0 }, mustNotLeak: ['GEMINI_API_KEY', 'Settings'] },
  'P35-no-key-takes-precedence-over-malformed-doc': { change: 'changed', reason: 'validation now precedes the credential check', body: P({ documentId: 'rosetta_kemet' }), expect: bad('invalid_request'), mustNotLeak: ['GEMINI_API_KEY'] },
  'Q01-pt-full': { change: 'retired', reason: 'a 1-question quiz was accepted; the contract now requires exactly 3 questions', body: Q({ documentId: 'ezana_stone', onboardingFocus: ['religions'] }), expect: { status: 502, code: 'invalid_provider_response', calls: 1 } },
  'Q02-en-minimal': { change: 'retired', reason: 'as Q01', body: Q({ language: 'en' }), expect: { status: 502, code: 'invalid_provider_response', calls: 1 } },
  'Q03-fr-ptOnlyDoc': { change: 'retired', reason: 'as Q01', body: Q({ language: 'fr', documentId: 'ezana_stone' }), expect: { status: 502, code: 'invalid_provider_response', calls: 1 } },
  'Q04-sw-docWithoutContent': { change: 'retired', reason: 'as Q01', body: Q({ language: 'sw', documentId: 'ezana_stone' }), expect: { status: 502, code: 'invalid_provider_response', calls: 1 } },
  'Q05-es-emptyFocus': { change: 'retired', reason: 'as Q01', body: Q({ language: 'es', onboardingFocus: [] }), expect: { status: 502, code: 'invalid_provider_response', calls: 1 } },
  'Q06-en-abc-IntlFallback': { change: 'changed', reason: 'unsupported language rejected', body: Q({ language: 'en-abc' }), expect: bad('invalid_language', INVALID_LANG) },
  'Q07-zh-CN': { change: 'retired', reason: 'as Q01', body: Q({ language: 'zh-CN', onboardingFocus: ['religions'] }), expect: { status: 502, code: 'invalid_provider_response', calls: 1 } },
  'Q08-object-not-array': { change: 'changed', reason: 'non-array output was relayed with 200; now rejected', body: Q(), expect: { status: 502, code: 'invalid_provider_response', calls: 1 } },
  'Q20-missing-all': { change: 'invariant', reason: 'status and missing-parameter class kept', body: {}, expect: bad('missing_parameters', MISSING_Q) },
  'Q21-missing-pointName': { change: 'invariant', reason: 'missing point still 400 (now pointId)', body: { language: 'pt' }, expect: bad('missing_parameters', MISSING_Q) },
  'Q22-invalid-language': { change: 'invariant', reason: 'same status and message', body: Q({ language: 'english' }), expect: bad('invalid_language', INVALID_LANG) },
  'Q23-numeric-language': { change: 'invariant', reason: 'same status and message', body: Q({ language: 7 }), expect: bad('invalid_language', INVALID_LANG) },
  'Q24-focus-as-string-TypeError': { change: 'changed', reason: 'was 500 with a TypeError message; now 400', body: Q({ onboardingFocus: 'religions' }), expect: bad('invalid_request'), mustNotLeak: ['is not a function'] },
  'Q25-empty-text': { change: 'changed', reason: 'empty output: 502', body: Q(), expect: { status: 502, code: 'invalid_provider_response', calls: 1 } },
  'Q26-invalid-JSON': { change: 'changed', reason: 'unparsable output: 502 without the parser message', body: Q(), expect: { status: 502, code: 'invalid_provider_response', calls: 1 }, mustNotLeak: ['JSON', 'Unexpected token'] },
  'Q27-upstream-Error': { change: 'changed', reason: 'provider failure: 502, message not forwarded', body: Q({ language: 'en' }), expect: { status: 502, code: 'provider_error', calls: 1 }, mustNotLeak: ['synthetic quiz failure'] },
  'Q28-upstream-non-Error': { change: 'changed', reason: 'non-Error throw: 502', body: Q({ language: 'en' }), expect: { status: 502, code: 'provider_error', calls: 1 } },
  'Q29-no-client-no-key': { change: 'changed', reason: 'missing credentials: 503', body: Q(), expect: { status: 503, code: 'generation_unavailable', calls: 0 }, mustNotLeak: ['GEMINI_API_KEY'] },
  'Q30-no-key-takes-precedence-over-bad-focus': { change: 'changed', reason: 'validation precedes the credential check', body: Q({ onboardingFocus: 'religions' }), expect: bad('invalid_request'), mustNotLeak: ['GEMINI_API_KEY'] },
  'H01-GET-pedagogy-404': { change: 'invariant', reason: 'status 404 kept; body is now JSON instead of an HTML page', expect: { status: 404, code: 'not_found', calls: 0 } },
  'H02-GET-quiz-404': { change: 'invariant', reason: 'as H01', expect: { status: 404, code: 'not_found', calls: 0 } },
  'H03-POST-unknown-api-404': { change: 'invariant', reason: 'as H01', expect: { status: 404, code: 'not_found', calls: 0 } },
  'H04-malformed-JSON-body-400': { change: 'invariant', reason: 'status 400 kept; JSON error body', expect: { status: 400, code: 'invalid_json', calls: 0 } },
  'H05-non-JSON-content-type': { change: 'changed', reason: 'non-JSON Content-Type is 415 (was parsed as an empty body)', expect: { status: 415, code: 'unsupported_media_type', calls: 0 } },
  'H06-body-over-100kb-413': { change: 'invariant', reason: 'status 413 kept; limit lowered to 16 KiB', expect: { status: 413, code: 'payload_too_large', calls: 0 } },
  'H07-trailing-slash': { change: 'invariant', reason: 'trailing slash still routed', body: P({ format: 'activity' }), expect: ok200() }
};

const QUIZ_CASES_WITH_VALID_REPLAY = ['Q01-pt-full', 'Q02-en-minimal', 'Q03-fr-ptOnlyDoc', 'Q04-sw-docWithoutContent', 'Q05-es-emptyFocus', 'Q07-zh-CN'];

let running: RunningApp;
let guard: ReturnType<typeof installNetworkGuard>;

test.before(async () => {
  guard = installNetworkGuard();
  running = await startApp();
});

test.after(async () => {
  __setAiClientForTesting(null);
  guard.restore();
  await running.close();
});

function migrated(c: CharacterizationCase, entry: MatrixEntry): CharacterizationCase {
  const next: CharacterizationCase = { ...c, recordBody: undefined };
  if (entry.body !== undefined) next.body = entry.body;
  if (entry.mock !== undefined) next.mock = entry.mock;
  return next;
}

function assertExpectation(record: CaseRecord, entry: MatrixEntry, label: string) {
  assert.strictEqual(record.status, entry.expect.status, `${label}: status`);
  assert.strictEqual(record.generateContentCalls.length, entry.expect.calls, `${label}: model calls`);
  const body = record.body as Record<string, unknown>;
  if (entry.expect.code) {
    assert.ok(record.contentType?.includes('application/json'), `${label}: JSON error body`);
    assert.strictEqual(body.code, entry.expect.code, `${label}: code`);
    assert.strictEqual(typeof body.error, 'string', `${label}: error field kept`);
  }
  if (entry.expect.error) assert.strictEqual(body.error, entry.expect.error, `${label}: message`);
  if (entry.expect.titlePrefix) assert.ok(String(body.title).startsWith(entry.expect.titlePrefix), `${label}: title ${body.title}`);
  const serialized = JSON.stringify(record.body);
  for (const fragment of entry.mustNotLeak ?? []) {
    assert.ok(!serialized.includes(fragment), `${label}: response must not contain "${fragment}"`);
  }
}

test('Transition matrix covers every recorded PRE case exactly once', () => {
  assert.deepStrictEqual(CASES.map((c) => c.id), golden.records.map((r) => r.id), 'harness and golden must still agree');
  assert.deepStrictEqual(Object.keys(MATRIX).sort(), golden.records.map((r) => r.id).sort());
});

test('Retired: every recorded legacy request is rejected before reaching the model', async (t) => {
  for (const c of CASES.filter((x) => (x.method ?? 'POST') === 'POST' && x.body !== undefined && !x.rawBody && !x.contentType && !x.path.endsWith('unknown'))) {
    await t.test(c.id, async () => {
      const record = await runCase(running.baseUrl, c, setHarnessClient);
      assert.strictEqual(record.status, 400);
      assert.strictEqual(record.generateContentCalls.length, 0);
      assert.ok(['missing_parameters', 'invalid_request'].includes((record.body as any).code), JSON.stringify(record.body));
    });
  }
});

test('Recorded cases replayed in migrated form follow the matrix', async (t) => {
  for (const c of CASES) {
    const entry = MATRIX[c.id];
    await t.test(`${c.id} [${entry.change}]`, async () => {
      const record = await runCase(running.baseUrl, migrated(c, entry), setHarnessClient);
      assertExpectation(record, entry, c.id);
      const pre = golden.records.find((r) => r.id === c.id)!;
      if (record.status === 200 && pre.status === 200) {
        // Invariants of a successful generation against the recorded PRE call.
        const call = record.generateContentCalls[0] as any;
        const preCall = pre.generateContentCalls[0] as any;
        assert.strictEqual(call.model, preCall.model, 'model unchanged');
        assert.strictEqual(call.config.temperature, preCall.config.temperature, 'temperature unchanged');
        assert.deepStrictEqual(Object.keys(record.body as object).sort(), Object.keys(pre.body as object).sort(), 'response keys unchanged');
        if (c.path.endsWith('pedagogy') || c.path.endsWith('pedagogy/')) {
          assert.strictEqual((record.body as any).text, (pre.body as any).text, 'model text relayed unchanged');
          assert.strictEqual((record.body as any).htmlContent, (pre.body as any).htmlContent);
        }
        assert.strictEqual(typeof call.config.systemInstruction, 'string');
        assert.ok(!('tools' in call.config) && !('toolConfig' in call.config), 'no tools offered to the model');
      }
    });
  }
});

test('Quiz cases replayed with a 3-question answer keep the response contract and model config', async (t) => {
  for (const id of QUIZ_CASES_WITH_VALID_REPLAY) {
    await t.test(id, async () => {
      const c = CASES.find((x) => x.id === id)!;
      const entry = MATRIX[id];
      const record = await runCase(running.baseUrl, { ...migrated(c, entry), mock: QUIZ_OK }, setHarnessClient);
      assert.strictEqual(record.status, 200);
      const body = record.body as { questions: unknown[] };
      assert.deepStrictEqual(Object.keys(body), ['questions']);
      assert.deepStrictEqual(body.questions, JSON.parse(VALID_QUIZ_JSON));
      const pre = golden.records.find((r) => r.id === id)!.generateContentCalls[0] as any;
      const call = record.generateContentCalls[0] as any;
      assert.strictEqual(call.model, pre.model);
      assert.strictEqual(call.config.temperature, pre.config.temperature);
      assert.strictEqual(call.config.responseMimeType, pre.config.responseMimeType);
      assert.deepStrictEqual(call.config.responseSchema, pre.config.responseSchema, 'SDK response schema unchanged');
    });
  }
});

test('Real SDK client: lazy creation, reuse, headers and endpoint unchanged; one provider call per request', async () => {
  const savedKey = process.env.GEMINI_API_KEY;
  const start = guard.intercepted.length;
  const statuses: number[] = [];
  try {
    __setAiClientForTesting(null);
    process.env.GEMINI_API_KEY = 'b01-fake-key-A-not-a-credential';
    guard.setNextResponseText('SYNTHETIC SDK WIRE OUTPUT');
    let res = await fetch(`${running.baseUrl}/api/gemini/generate-pedagogy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(MATRIX['P01-pt-lesson_plan-full'].body)
    });
    statuses.push(res.status);
    await res.text();
    process.env.GEMINI_API_KEY = 'b01-fake-key-B-not-a-credential';
    guard.setNextResponseText(VALID_QUIZ_JSON);
    res = await fetch(`${running.baseUrl}/api/gemini/generate-quiz`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validQuiz())
    });
    statuses.push(res.status);
    await res.text();
  } finally {
    __setAiClientForTesting(null);
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedKey;
    guard.setNextResponseText('SYNTHETIC SDK WIRE OUTPUT');
  }
  const intercepted = guard.intercepted.slice(start);
  assert.deepStrictEqual(statuses, golden.sdkWire.responses.map((r) => r.status));
  assert.strictEqual(intercepted.length, golden.sdkWire.intercepted.length, 'exactly one provider call per request (no SDK retries)');
  intercepted.forEach((r, i) => {
    const pre = golden.sdkWire.intercepted[i];
    assert.strictEqual(r.url, pre.url);
    assert.strictEqual(r.method, pre.method);
    assert.deepStrictEqual(r.headers, pre.headers, 'headers, including the reused first key, unchanged');
    const body = r.body as any;
    const preBody = pre.body as any;
    assert.strictEqual(body.generationConfig.temperature, preBody.generationConfig.temperature);
    assert.ok(Number.isInteger(body.generationConfig.maxOutputTokens), 'output ceiling now sent');
    assert.ok(!('tools' in body) && !('toolConfig' in body));
  });
  assert.deepStrictEqual(
    (intercepted[1].body as any).generationConfig.responseSchema,
    (golden.sdkWire.intercepted[1].body as any).generationConfig.responseSchema
  );
});

test('No request leaves the host: only the stubbed SDK scenario reached a non-loopback URL', () => {
  assert.strictEqual(guard.intercepted.length, golden.sdkWire.intercepted.length);
  for (const r of guard.intercepted) {
    assert.strictEqual(new URL(r.url).hostname, 'generativelanguage.googleapis.com');
  }
});

test('Test client injection is rejected in production and leaves the current client in place', async () => {
  const calls: string[] = [];
  const clientA: GeminiModelClient = {
    models: { generateContent: async () => (calls.push('A'), apiResponse('from A')) }
  };
  const clientB: GeminiModelClient = {
    models: { generateContent: async () => (calls.push('B'), apiResponse('from B')) }
  };
  const previousEnv = process.env.NODE_ENV;
  try {
    __setAiClientForTesting(clientA);
    process.env.NODE_ENV = 'production';
    assert.throws(() => __setAiClientForTesting(clientB), {
      message: 'Test client injection is prohibited in production.'
    });
    assert.throws(() => __setAiClientForTesting(null), {
      message: 'Test client injection is prohibited in production.'
    });
  } finally {
    process.env.NODE_ENV = previousEnv;
  }
  const res = await fetch(`${running.baseUrl}/api/gemini/generate-pedagogy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(P({ language: 'en', format: 'activity' }))
  });
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(calls, ['A']);
  __setAiClientForTesting(null);
});

test('Importing the server module does not start a listener', { timeout: 60000 }, async () => {
  const entry = pathToFileURL(path.resolve(process.cwd(), 'server.ts')).href;
  const env: NodeJS.ProcessEnv = { ...process.env, PORT: '0' };
  delete env.NODE_ENV;
  delete env.GEMINI_API_KEY;
  const child = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      `const m = await import(${JSON.stringify(entry)});
       console.log('EXPORTS:' + ['app', 'setupServer', '__setAiClientForTesting'].map((k) => k + '=' + typeof m[k]).join(','));`
    ],
    { cwd: process.cwd(), env, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => (stdout += d.toString()));
  child.stderr.on('data', (d) => (stderr += d.toString()));
  const exitCode = await new Promise<number | null>((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve(null);
    }, 45000);
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
  assert.strictEqual(exitCode, 0, `import child must exit on its own (stderr: ${stderr})`);
  assert.ok(stdout.includes('EXPORTS:app=function,setupServer=function,__setAiClientForTesting=function'), stdout);
  assert.ok(!stdout.includes('Server successfully running'), stdout);
});
