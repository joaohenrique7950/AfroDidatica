process.env.NODE_ENV = 'test';
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import zlib from 'node:zlib';
import { spawn, type ChildProcess } from 'node:child_process';
import { readServerLimits } from '../server/config';
import { GenerationBudget } from '../server/http/guards';
import { assessCompletion } from '../server/services/gemini.service';
import { comparisonKey, parseQuizOutput } from '../server/validation/quiz-response';
import { PUBLIC_MESSAGES } from '../server/http/errors';
import { AI_MATERIAL_NOTICE, aiMaterialNotice, markdownWithNotice, plainTextWithNotice } from '../src/utils/aiNotice';
import {
  PEDAGOGY,
  QUIZ,
  apiResponse,
  post,
  startApp,
  stubClient,
  useStub,
  validPedagogy,
  validQuiz,
  captureConsole,
  waitFor,
  sleep,
  VALID_QUESTIONS,
  VALID_QUIZ_JSON,
  type RunningApp
} from './fixtures/security.harness';

// AF-SEC-BE-01-RM1: focal remediation of the review findings RV-01..RV-07.
// Every server runs on 127.0.0.1 with stubbed model clients or a stubbed provider endpoint;
// no request reaches Gemini.

// ---- network guard: provider-bound requests are answered locally, anything else refused ----
const originalFetch = globalThis.fetch;
const externalAttempts: string[] = [];
type Responder = () => Response | Promise<Response>;
let providerResponder: Responder | null = null;
let providerCalls = 0;
globalThis.fetch = (async (input: any, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const host = new URL(url).hostname;
  if (host === '127.0.0.1' || host === 'localhost') return originalFetch(input, init);
  if (host === 'generativelanguage.googleapis.com' && providerResponder) {
    providerCalls += 1;
    return providerResponder();
  }
  externalAttempts.push(url);
  throw new Error('External network access is not allowed in tests');
}) as typeof fetch;

const jsonResponse = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

/** Runs fn with the real SDK client and a local provider endpoint answering `body`. */
async function withRealSdk<T>(body: unknown, fn: () => Promise<T>): Promise<T> {
  useStub(null);
  const saved = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'rm1-fake-key-not-a-credential';
  providerResponder = () => jsonResponse(body);
  try {
    return await fn();
  } finally {
    providerResponder = null;
    useStub(null);
    if (saved === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = saved;
  }
}

const apps: RunningApp[] = [];
async function app(overrides: Parameters<typeof startApp>[0] = {}) {
  const running = await startApp(overrides);
  apps.push(running);
  return running;
}

test.after(async () => {
  useStub(null);
  for (const a of apps) await a.close();
  globalThis.fetch = originalFetch;
  assert.deepStrictEqual(externalAttempts, [], 'no request left the host');
});

/** Raw HTTP POST that destroys the connection once `shouldDrop()` holds (client disconnect). */
function postAndDisconnect(baseUrl: string, urlPath: string, body: unknown, shouldDrop: () => boolean, headers: Record<string, string> = {}): Promise<string> {
  const { port } = new URL(baseUrl);
  return new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port, path: urlPath, method: 'POST', headers: { 'content-type': 'application/json', ...headers } }, (res) => {
      res.resume();
      res.on('end', () => resolve(String(res.statusCode)));
    });
    req.on('error', () => resolve('disconnected'));
    req.end(JSON.stringify(body));
    const poll = setInterval(() => {
      if (shouldDrop()) {
        clearInterval(poll);
        req.destroy();
      }
    }, 5);
    setTimeout(() => clearInterval(poll), 3000);
  });
}

/** Model stub with a fixed latency that counts calls started and completed (ignores abort). */
function latencyStub(ms: number, text = 'Material sintético completo.') {
  const counters = { started: 0, completed: 0, aborted: 0 };
  useStub({
    client: {
      models: {
        generateContent: async (params) => {
          counters.started += 1;
          (params.config?.abortSignal as AbortSignal | undefined)?.addEventListener('abort', () => (counters.aborted += 1));
          await sleep(ms);
          counters.completed += 1;
          return apiResponse(text);
        }
      }
    },
    calls: [],
    releaseAll: () => {},
    pending: () => 0
  });
  return counters;
}

// ==== RV-01 / RV-04: generation budget, separate from the HTTP quota ===========================
test('RV-01 generation budget: counted at dispatch, never refunded, bounded per instance', async (t) => {
  await t.test('sliding window over admissions (fake monotonic clock): never more than the limit in any window', () => {
    let now = 0;
    const budget = new GenerationBudget(3, 1000, () => now);
    budget.reserve();
    now = 100;
    budget.reserve();
    now = 200;
    budget.reserve();
    assert.strictEqual(budget.used, 3);
    assert.strictEqual(budget.waitMs(), 800, 'available when the oldest admission leaves the window');
    now = 999;
    assert.ok(budget.waitMs() > 0, 'still exhausted inside the window');
    assert.throws(() => budget.reserve(), /exhausted/);
    now = 1000;
    assert.strictEqual(budget.waitMs(), 0, 'recovers exactly one window after the first admission');
    budget.reserve();
    assert.ok(budget.waitMs() > 0, 'the recovered unit is consumed again');

    // Property check: random attempts over time; every interval of one window holds <= limit.
    let t2 = 0;
    const b2 = new GenerationBudget(5, 1000, () => t2);
    const admitted: number[] = [];
    let seed = 7;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let i = 0; i < 5000; i++) {
      t2 += Math.floor(rand() * 60);
      if (b2.waitMs() === 0) {
        b2.reserve();
        admitted.push(t2);
      }
    }
    for (let i = 0; i < admitted.length; i++) {
      let j = i;
      while (j < admitted.length && admitted[j] < admitted[i] + 1000) j++;
      assert.ok(j - i <= 5, `window starting at ${admitted[i]} admitted ${j - i}`);
    }
    assert.ok(admitted.length > 50, 'the budget kept admitting over time (recovery)');
  });

  await t.test('control: without disconnects exactly the budget reaches the model', async () => {
    const counters = latencyStub(50);
    const a = await app({ rateAggregate: 3 });
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await post(a.baseUrl, PEDAGOGY, validPedagogy())).status);
    assert.deepStrictEqual(statuses, [200, 200, 200, 429, 429]);
    assert.strictEqual(counters.started, 3);
  });

  await t.test('client disconnects after admission do not refund the budget (reviewer H01)', { timeout: 30000 }, async () => {
    const counters = latencyStub(400);
    const a = await app({ rateAggregate: 3, maxConcurrentGenerations: 64 });
    for (let i = 0; i < 10; i++) {
      const before = counters.started;
      await postAndDisconnect(a.baseUrl, PEDAGOGY, validPedagogy(), () => counters.started > before);
      await sleep(40);
    }
    await waitFor(() => counters.completed === counters.started, 5000);
    const after = await post(a.baseUrl, PEDAGOGY, validPedagogy());
    assert.ok(counters.started <= 3, `budget 3 but ${counters.started} model calls`);
    assert.strictEqual(counters.started, 3);
    assert.strictEqual(after.status, 429);
    assert.strictEqual(after.json.code, 'generation_budget_exhausted');
  });

  await t.test('default gate and per-client quota, 4 identities disconnecting: model calls <= budget (reviewer probe)', { timeout: 30000 }, async () => {
    const counters = latencyStub(300);
    const defaults = readServerLimits({});
    const a = await app({ ...defaults, rateAggregate: 6, trustProxyHops: 1 });
    const outcomes: Record<string, number> = {};
    for (let round = 0; round < 12; round++) {
      const results = await Promise.all(
        ['10.0.0.1', '10.0.0.2', '10.0.0.3', '10.0.0.4'].map((ip) => {
          const before = counters.started;
          return postAndDisconnect(a.baseUrl, PEDAGOGY, validPedagogy(), () => counters.started > before, { 'x-forwarded-for': ip });
        })
      );
      for (const r of results) outcomes[r] = (outcomes[r] ?? 0) + 1;
      await sleep(320);
    }
    await waitFor(() => a.instance.gate.inFlight === 0, 5000);
    const legit = await post(a.baseUrl, PEDAGOGY, validPedagogy(), { headers: { 'X-Forwarded-For': '10.9.9.9' } });
    assert.ok(counters.started <= 6, `budget 6 but ${counters.started} calls (${JSON.stringify(outcomes)})`);
    assert.strictEqual(legit.status, 429, 'the spent budget also applies to the next legitimate client');
  });

  await t.test('concurrent admission is atomic: 40 simultaneous valid requests, budget 5 -> exactly 5 calls', { timeout: 30000 }, async () => {
    const counters = latencyStub(100);
    const a = await app({ rateAggregate: 5, maxConcurrentGenerations: 64, trustProxyHops: 1 });
    const results = await Promise.all(
      Array.from({ length: 40 }, (_, i) => post(a.baseUrl, i % 2 ? QUIZ : PEDAGOGY, i % 2 ? validQuiz() : validPedagogy(), { headers: { 'X-Forwarded-For': `198.18.0.${i + 1}` } }))
    );
    const statuses = results.map((r) => r.status);
    assert.strictEqual(counters.started, 5);
    assert.strictEqual(statuses.filter((s) => s === 429).length, 35);
    assert.strictEqual(a.instance.budget.used, 5);
  });

  await t.test('capacity refusals (503) and every pre-dispatch rejection leave the budget untouched', { timeout: 30000 }, async () => {
    const stub = stubClient({ kind: 'hang', honourAbort: false });
    useStub(stub);
    const a = await app({ rateAggregate: 4, maxConcurrentGenerations: 1 });
    const first = post(a.baseUrl, PEDAGOGY, validPedagogy());
    await waitFor(() => stub.pending() === 1);
    for (let i = 0; i < 3; i++) assert.strictEqual((await post(a.baseUrl, PEDAGOGY, validPedagogy())).status, 503);
    assert.strictEqual(a.instance.budget.used, 1, '503 capacity does not consume');
    stub.releaseAll('DONE');
    assert.strictEqual((await first).status, 200);
    await waitFor(() => a.instance.gate.inFlight === 0);

    const rejected = [
      await post(a.baseUrl, PEDAGOGY, { language: 'pt' }),
      await post(a.baseUrl, PEDAGOGY, null, { raw: '{"language": ' }),
      await post(a.baseUrl, PEDAGOGY, null, { raw: 'x', contentType: 'text/plain' }),
      await post(a.baseUrl, PEDAGOGY, validPedagogy({ curriculum: 'x'.repeat(20000) })),
      await post(a.baseUrl, PEDAGOGY, validPedagogy({ pointId: 'atlantis' }))
    ].map((r) => r.status);
    assert.deepStrictEqual(rejected, [400, 400, 415, 413, 400]);
    useStub(null);
    const saved = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      assert.strictEqual((await post(a.baseUrl, PEDAGOGY, validPedagogy())).status, 503, 'no credentials');
    } finally {
      if (saved !== undefined) process.env.GEMINI_API_KEY = saved;
    }
    assert.strictEqual(a.instance.budget.used, 1, 'none of the rejected requests consumed the budget');
  });

  await t.test('pre-dispatch rejections still consume the per-client HTTP quota', async () => {
    useStub(stubClient({ kind: 'text', text: 'OK' }));
    const a = await app({ ratePerClient: 3 });
    assert.strictEqual((await post(a.baseUrl, PEDAGOGY, { language: 'pt' })).status, 400);
    assert.strictEqual((await post(a.baseUrl, PEDAGOGY, null, { raw: '{' })).status, 400);
    assert.strictEqual((await post(a.baseUrl, PEDAGOGY, validPedagogy())).status, 200);
    const res = await post(a.baseUrl, PEDAGOGY, validPedagogy());
    assert.strictEqual(res.status, 429);
    assert.strictEqual(res.json.code, 'rate_limited');
    assert.strictEqual(a.instance.budget.used, 1);
  });

  await t.test('a dispatched call stays counted after provider failure, invalid or incomplete output, and timeout', { timeout: 30000 }, async () => {
    const a = await app({ rateAggregate: 100, generationTimeoutMs: 1000 });
    useStub(stubClient({ kind: 'throw', value: new Error('provider down') }));
    assert.strictEqual((await post(a.baseUrl, PEDAGOGY, validPedagogy())).status, 502);
    useStub(stubClient({ kind: 'text', text: 'not a quiz' }));
    assert.strictEqual((await post(a.baseUrl, QUIZ, validQuiz())).status, 502);
    useStub(stubClient({ kind: 'text', text: 'partial', finishReason: 'MAX_TOKENS' }));
    assert.strictEqual((await post(a.baseUrl, PEDAGOGY, validPedagogy())).status, 502);
    const hang = stubClient({ kind: 'hang', honourAbort: true });
    useStub(hang);
    assert.strictEqual((await post(a.baseUrl, PEDAGOGY, validPedagogy())).status, 504);
    assert.strictEqual(a.instance.budget.used, 4);
  });

  await t.test('a synchronous throw while dispatching is counted conservatively', async () => {
    const a = await app({ rateAggregate: 10 });
    useStub({
      client: { models: { generateContent: (() => { throw new Error('sync failure'); }) as any } },
      calls: [],
      releaseAll: () => {},
      pending: () => 0
    });
    assert.strictEqual((await post(a.baseUrl, PEDAGOGY, validPedagogy())).status, 502);
    assert.strictEqual(a.instance.budget.used, 1);
    assert.strictEqual(a.instance.gate.inFlight, 0);
  });

  await t.test('client disconnect aborts the call; the slot is held until the local operation settles', { timeout: 30000 }, async () => {
    const stub = stubClient({ kind: 'hang', honourAbort: false });
    useStub(stub);
    const capture = captureConsole();
    try {
      const a = await app({ maxConcurrentGenerations: 1, rateAggregate: 10 });
      const outcome = await postAndDisconnect(a.baseUrl, PEDAGOGY, validPedagogy(), () => stub.pending() === 1);
      assert.strictEqual(outcome, 'disconnected');
      await waitFor(() => stub.calls[0]?.signal?.aborted === true, 2000);
      assert.strictEqual(a.instance.gate.inFlight, 1, 'slot held while the call has not settled');
      assert.strictEqual((await post(a.baseUrl, PEDAGOGY, validPedagogy())).status, 503);
      stub.releaseAll('LATE');
      await waitFor(() => a.instance.gate.inFlight === 0);
      assert.strictEqual(a.instance.budget.used, 1, 'the aborted call stays counted');
      assert.ok(capture.lines.some((l) => l.includes('"code":"client_closed"')), 'disconnect logged');
      assert.ok(!capture.lines.some((l) => l.includes('LATE')), 'output of the late call is not logged');
    } finally {
      capture.restore();
    }
  });

  await t.test('budget exhaustion answers 429 with a Retry-After within the window', async () => {
    useStub(stubClient({ kind: 'text', text: 'OK' }));
    const a = await app({ rateAggregate: 1, rateWindowMs: 60000 });
    assert.strictEqual((await post(a.baseUrl, PEDAGOGY, validPedagogy())).status, 200);
    const res = await post(a.baseUrl, PEDAGOGY, validPedagogy());
    assert.strictEqual(res.status, 429);
    assert.strictEqual(res.json.error, PUBLIC_MESSAGES.generationBudgetExhausted);
    const retry = Number(res.headers.get('retry-after'));
    assert.ok(retry >= 1 && retry <= 60, `Retry-After ${retry}`);
  });

  await t.test('recovery after the window; budget state is per process (a new instance starts empty: documented limit)', async () => {
    useStub(stubClient({ kind: 'text', text: 'OK' }));
    const a = await app({ rateAggregate: 1, rateWindowMs: 1000 });
    assert.strictEqual((await post(a.baseUrl, PEDAGOGY, validPedagogy())).status, 200);
    assert.strictEqual((await post(a.baseUrl, PEDAGOGY, validPedagogy())).status, 429);
    await sleep(1100);
    assert.strictEqual((await post(a.baseUrl, PEDAGOGY, validPedagogy())).status, 200);
    const restarted = await app({ rateAggregate: 1, rateWindowMs: 60000 });
    assert.strictEqual(restarted.instance.budget.used, 0);
  });

  await t.test('configuration: budget and static limits are validated at startup', () => {
    assert.throws(() => readServerLimits({ AF_RATE_AGGREGATE: '0' }), /AF_RATE_AGGREGATE must be an integer/);
    assert.throws(() => readServerLimits({ AF_STATIC_ASSETS_PER_CLIENT_PER_MINUTE: '50' }), /AF_STATIC_ASSETS_PER_CLIENT_PER_MINUTE must be an integer/);
    assert.strictEqual(readServerLimits({}).staticAssetsPerClientPerMinute, 3000);
  });
});

// ==== RV-02: completion policy ==================================================================
test('RV-02 only complete generations are accepted', async (t) => {
  await t.test('assessCompletion: explicit handling of every completion state', () => {
    const part = (text: string, extra: Record<string, unknown> = {}) => ({ text, ...extra });
    const cand = (parts: unknown[], finishReason?: unknown) => ({ candidates: [{ content: { parts }, ...(finishReason === undefined ? {} : { finishReason }) }] });
    const cases: [string, unknown, string | true][] = [
      ['STOP with text', cand([part('ok')], 'STOP'), true],
      ['MAX_TOKENS with text', cand([part('partial')], 'MAX_TOKENS'), 'finish_max_tokens'],
      ['SAFETY with partial text', cand([part('partial')], 'SAFETY'), 'finish_safety'],
      ['RECITATION with partial text', cand([part('partial')], 'RECITATION'), 'finish_recitation'],
      ['LANGUAGE', cand([part('x')], 'LANGUAGE'), 'finish_language'],
      ['OTHER', cand([part('x')], 'OTHER'), 'finish_other'],
      ['BLOCKLIST', cand([part('x')], 'BLOCKLIST'), 'finish_blocklist'],
      ['PROHIBITED_CONTENT', cand([], 'PROHIBITED_CONTENT'), 'finish_prohibited_content'],
      ['SPII', cand([part('x')], 'SPII'), 'finish_spii'],
      ['FINISH_REASON_UNSPECIFIED', cand([part('x')], 'FINISH_REASON_UNSPECIFIED'), 'finish_finish_reason_unspecified'],
      ['missing finishReason', cand([part('x')]), 'finish_missing'],
      ['null finishReason', cand([part('x')], null), 'finish_missing'],
      ['unknown finishReason', cand([part('x')], 'SOMETHING_NEW'), 'finish_unrecognized'],
      ['non-string finishReason', cand([part('x')], 3), 'finish_unrecognized'],
      ['prompt blocked', { promptFeedback: { blockReason: 'SAFETY' }, candidates: [] }, 'prompt_blocked'],
      ['prompt blocked with a candidate', { promptFeedback: { blockReason: 'OTHER' }, ...cand([part('x')], 'STOP') }, 'prompt_blocked'],
      ['no candidates', { candidates: [] }, 'no_candidate'],
      ['candidates missing', { text: 'legacy mock shape' }, 'no_candidate'],
      ['two candidates', { candidates: [{ content: { parts: [part('a')] }, finishReason: 'STOP' }, { content: { parts: [part('b')] }, finishReason: 'STOP' }] }, 'multiple_candidates'],
      ['function call part', cand([{ functionCall: { name: 'x', args: {} } }], 'STOP'), 'non_text_part'],
      ['text plus inline data', cand([part('a'), { inlineData: { mimeType: 'image/png', data: 'AA' } }], 'STOP'), 'non_text_part'],
      ['only a thought part', cand([part('thinking', { thought: true })], 'STOP'), 'empty_output'],
      ['empty text', cand([part('')], 'STOP'), 'empty_output'],
      ['blank text', cand([part('  \n ')], 'STOP'), 'empty_output'],
      ['no parts', cand([], 'STOP'), 'empty_output'],
      ['parts not an array', { candidates: [{ content: { parts: 'x' }, finishReason: 'STOP' }] }, 'empty_output'],
      ['part not an object', cand(['x'], 'STOP'), 'unexpected_part'],
      ['null response', null, 'no_candidate'],
      ['string response', 'text', 'no_candidate']
    ];
    for (const [label, response, expected] of cases) {
      const result = assessCompletion(response);
      if (expected === true) assert.deepStrictEqual(result, { complete: true, text: 'ok' }, label);
      else assert.deepStrictEqual(result, { complete: false, reason: expected }, label);
    }
    assert.deepStrictEqual(assessCompletion(cand([part('plan', { thought: true }), part('A'), part('B', { thoughtSignature: 'sig' })], 'STOP')), { complete: true, text: 'AB' }, 'thought parts skipped');
  });

  const FULL_LOOKING_PLAN = '## Plano de Aula\n### 🎯 Objetivos de Aprendizagem\n* Item\n### 📝 Avaliação\n* Item\n### 📚 Glossário\n* Termo';
  const sdkCases: [string, string, unknown, number][] = [
    ['pedagogy STOP', PEDAGOGY, apiResponse(FULL_LOOKING_PLAN, 'STOP'), 200],
    ['pedagogy MAX_TOKENS, structurally complete-looking text', PEDAGOGY, apiResponse(FULL_LOOKING_PLAN, 'MAX_TOKENS'), 502],
    ['pedagogy MAX_TOKENS, truncated text', PEDAGOGY, apiResponse('## Título\n### 🎯 Objetivos\n* Compreender', 'MAX_TOKENS'), 502],
    ['pedagogy SAFETY with partial text', PEDAGOGY, apiResponse('partial', 'SAFETY'), 502],
    ['pedagogy RECITATION with partial text', PEDAGOGY, apiResponse('partial', 'RECITATION'), 502],
    ['pedagogy without finishReason', PEDAGOGY, apiResponse(FULL_LOOKING_PLAN, null), 502],
    ['pedagogy prompt blocked', PEDAGOGY, { promptFeedback: { blockReason: 'SAFETY' } }, 502],
    ['pedagogy empty candidate', PEDAGOGY, apiResponse(undefined, 'STOP'), 502],
    ['quiz STOP', QUIZ, apiResponse(VALID_QUIZ_JSON, 'STOP'), 200],
    ['quiz MAX_TOKENS with a JSON that parses and conforms', QUIZ, apiResponse(VALID_QUIZ_JSON, 'MAX_TOKENS'), 502],
    ['quiz OTHER', QUIZ, apiResponse(VALID_QUIZ_JSON, 'OTHER'), 502]
  ];
  for (const [label, route, body, expected] of sdkCases) {
    await t.test(`real SDK, stubbed provider: ${label} -> ${expected}, one provider call`, async () => {
      await withRealSdk(body, async () => {
        const a = await app();
        const capture = captureConsole();
        const before = providerCalls;
        let res;
        try {
          res = await post(a.baseUrl, route, route === QUIZ ? validQuiz() : validPedagogy());
        } finally {
          capture.restore();
        }
        assert.strictEqual(res.status, expected, res.text);
        assert.strictEqual(providerCalls - before, 1, 'no automatic regeneration');
        if (expected === 502) {
          assert.strictEqual(res.json.code, 'invalid_provider_response');
          assert.ok([PUBLIC_MESSAGES.incompleteGeneration, PUBLIC_MESSAGES.invalidProviderResponse].includes(res.json.error));
          assert.ok(!res.text.includes('Objetivos') && !res.text.includes('partial') && !res.text.includes('Pergunta'), 'partial output never relayed');
          assert.ok(!capture.lines.some((l) => l.includes('Objetivos') || l.includes('partial')), 'output never logged');
        }
      });
    });
  }

  await t.test('log reason names the completion state (bounded values only)', async () => {
    await withRealSdk(apiResponse('partial', 'MAX_TOKENS'), async () => {
      const a = await app();
      const capture = captureConsole();
      try {
        await post(a.baseUrl, PEDAGOGY, validPedagogy());
      } finally {
        capture.restore();
      }
      assert.ok(capture.lines.some((l) => l.includes('"reason":"finish_max_tokens"')), capture.lines.join('\n'));
    });
  });

  await t.test('output token ceilings are still sent to the model', async () => {
    const stub = stubClient({ kind: 'text', text: 'OK' });
    useStub(stub);
    const a = await app();
    await post(a.baseUrl, PEDAGOGY, validPedagogy());
    useStub(stubClient({ kind: 'text', text: VALID_QUIZ_JSON }));
    assert.strictEqual(stub.calls[0].config.maxOutputTokens, readServerLimits({}).pedagogyMaxOutputTokens);
  });
});

// ==== RV-06: quiz contract under Unicode ========================================================
test('RV-06 quiz: Unicode-aware emptiness and duplicates; legitimate distinctions kept', async (t) => {
  const q = (n: number, options = ['Opção A', 'Opção B', 'Opção C', 'Opção D'], extra: Record<string, unknown> = {}) => ({ question: `Pergunta ${n}?`, options, answerIndex: 1, explanation: 'Explicação.', ...extra });
  const quiz = (...questions: unknown[]) => JSON.stringify(questions);
  const rejected: [string, string][] = [
    ['duplicate options NFC vs NFD', quiz(q(1, ['Méroé', 'Méroé', 'C', 'D']), q(2), q(3))],
    ['duplicate options differing by a zero-width space', quiz(q(1, ['Axum', 'Ax​um', 'C', 'D']), q(2), q(3))],
    ['duplicate options differing by a soft hyphen', quiz(q(1, ['Axum', 'Ax­um', 'C', 'D']), q(2), q(3))],
    ['duplicate options fullwidth vs ASCII', quiz(q(1, ['Axum', 'Ａｘｕｍ', 'C', 'D']), q(2), q(3))],
    ['duplicate options with a bidi mark', quiz(q(1, ['Kush', '‏Kush', 'C', 'D']), q(2), q(3))],
    ['duplicate options, ideographic space', quiz(q(1, ['Grande Zimbabwe', 'Grande　Zimbabwe', 'C', 'D']), q(2), q(3))],
    ['option made only of a zero-width space', quiz(q(1, ['​', 'B', 'C', 'D']), q(2), q(3))],
    ['option made only of format characters', quiz(q(1, ['⁠﻿‍', 'B', 'C', 'D']), q(2), q(3))],
    ['blank question (zero-width only)', quiz(q(1, undefined, { question: '​​' }), q(2), q(3))],
    ['blank explanation (format characters only)', quiz(q(1, undefined, { explanation: '­' }), q(2), q(3))],
    ['three identical questions', quiz(q(1), q(1), q(1))],
    ['two questions identical after normalisation', quiz(q(1), q(2, undefined, { question: '  pergunta 1? ' }), q(3))]
  ];
  for (const [label, text] of rejected) {
    await t.test(`rejected: ${label}`, () => {
      assert.throws(() => parseQuizOutput(text), (err: any) => err.status === 502 && err.code === 'invalid_provider_response');
    });
  }
  const accepted: [string, string][] = [
    ['diacritics distinguish options', quiz(q(1, ['Meroe', 'Méroé', 'Meroé', 'Méroe']), q(2), q(3))],
    ['Arabic options', quiz(q(1, ['أكسوم', 'مروي', 'كوش', 'قرطاج']), q(2), q(3))],
    ['Chinese options', quiz(q(1, ['阿克苏姆', '麦罗埃', '库施', '迦太基']), q(2), q(3))],
    ['Greek accents distinguish options', quiz(q(1, ['Αξώμ', 'Αξωμ', 'Μερόη', 'Κους']), q(2), q(3))],
    ['legitimate zero-width joiner inside one option only', quiz(q(1, ['می‌خواهم', 'کوش', 'مروئه', 'آکسوم']), q(2), q(3))]
  ];
  for (const [label, text] of accepted) {
    await t.test(`accepted: ${label}`, () => {
      const parsed = parseQuizOutput(text);
      assert.deepStrictEqual(parsed, JSON.parse(text), 'relayed unchanged (no normalisation of the output)');
    });
  }
  await t.test('comparison key: NFKC, format characters removed, whitespace collapsed, lowercase', () => {
    assert.strictEqual(comparisonKey(' Ａｘ​um  Empire '), 'axum empire');
    assert.notStrictEqual(comparisonKey('Méroé'), comparisonKey('Meroe'));
  });
  await t.test('end to end: a quiz with NFD duplicates is rejected with 502 after one model call', async () => {
    const stub = stubClient({ kind: 'text', text: quiz(q(1, ['Méroé', 'Méroé', 'C', 'D']), q(2), q(3)) });
    useStub(stub);
    const a = await app();
    const res = await post(a.baseUrl, QUIZ, validQuiz());
    assert.strictEqual(res.status, 502);
    assert.strictEqual(stub.calls.length, 1);
  });
  await t.test('counterproof: the valid fixture still passes', () => {
    assert.deepStrictEqual(parseQuizOutput(VALID_QUIZ_JSON), VALID_QUESTIONS);
  });
});

// ==== RV-07: compressed bodies ==================================================================
test('RV-07 compressed bodies: decoding failures are 400, limits apply to decompressed data, no budget used', async (t) => {
  const stub = stubClient({ kind: 'text', text: 'OK' });
  const a = await app({ rateAggregate: 100 });
  const send = (payload: Buffer, encoding: string) => {
    const { port } = new URL(a.baseUrl);
    return new Promise<{ status: number; body: string }>((resolve) => {
      const req = http.request({ host: '127.0.0.1', port, path: PEDAGOGY, method: 'POST', headers: { 'content-type': 'application/json', 'content-encoding': encoding, 'content-length': payload.length } }, (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode!, body }));
      });
      req.end(payload);
    });
  };
  const body = JSON.stringify(validPedagogy());
  const cases: [string, Buffer, string, number, string | null][] = [
    ['valid gzip', zlib.gzipSync(body), 'gzip', 200, null],
    ['gzip with 1 KiB of trailing bytes', Buffer.concat([zlib.gzipSync(body), Buffer.alloc(1024, 0x41)]), 'gzip', 400, 'invalid_request'],
    ['gzip with 1 MiB of trailing bytes', Buffer.concat([zlib.gzipSync(body), Buffer.alloc(1024 * 1024, 0x41)]), 'gzip', 400, 'invalid_request'],
    ['corrupt gzip', Buffer.from('1f8b0800000000000003ffffffffffff', 'hex'), 'gzip', 400, 'invalid_request'],
    ['corrupt deflate', Buffer.from('not deflate data at all'), 'deflate', 400, 'invalid_request'],
    ['gzip that inflates above the limit', zlib.gzipSync(JSON.stringify(validPedagogy({ curriculum: ' '.repeat(2_000_000) }))), 'gzip', 413, 'payload_too_large'],
    ['unsupported encoding', zlib.brotliCompressSync(body), 'br', 415, 'unsupported_media_type']
  ];
  for (const [label, payload, encoding, status, code] of cases) {
    await t.test(`${label} -> ${status}`, async () => {
      useStub(stub);
      const capture = captureConsole();
      const usedBefore = a.instance.budget.used;
      let res;
      try {
        res = await send(payload, encoding);
      } finally {
        capture.restore();
      }
      assert.strictEqual(res.status, status, res.body);
      if (code) {
        const json = JSON.parse(res.body);
        assert.strictEqual(json.code, code);
        assert.ok(!/zlib|header check|Z_|unexpected end/i.test(res.body), 'no decoder message');
        assert.strictEqual(a.instance.budget.used, usedBefore, 'no generation budget consumed');
        if (status === 400) assert.ok(capture.lines.some((l) => l.includes('"reason":"body_decode_failed"')), capture.lines.join('\n'));
      }
    });
  }
  await t.test('the server stays responsive after decoding failures', async () => {
    useStub(stub);
    assert.strictEqual((await post(a.baseUrl, PEDAGOGY, validPedagogy())).status, 200);
  });
});

// ==== RV-03: AI notice independent of the model =================================================
test('RV-03 AI-generated notice is added by the application, once per surface', async (t) => {
  const content = '## Plano\nConteúdo do modelo sem aviso.';
  await t.test('exports carry the notice once, before the unchanged content', () => {
    for (const lang of ['pt', 'en', 'fr', 'es'] as const) {
      const md = markdownWithNotice('# T', content, lang);
      const txt = plainTextWithNotice('T', content, lang);
      for (const out of [md, txt]) {
        assert.strictEqual(out.split(AI_MATERIAL_NOTICE[lang]).length - 1, 1, `${lang}: exactly once`);
        assert.ok(out.indexOf(AI_MATERIAL_NOTICE[lang]) < out.indexOf(content), 'before the content');
        assert.ok(out.endsWith(content), 'content unchanged');
      }
    }
    assert.strictEqual(aiMaterialNotice('sw'), AI_MATERIAL_NOTICE.en, 'other languages fall back to English');
  });
  await t.test('interface: notice outside the editable text, in view and edit modes; quiz notice only for AI questions', () => {
    const generator = fs.readFileSync(path.resolve('src/components/PedagogyGenerator.tsx'), 'utf8');
    const noticeAt = generator.indexOf('id="ai-generated-notice"');
    assert.ok(noticeAt > 0 && noticeAt < generator.indexOf('{isEditing ? ('), 'rendered before (outside) the view/edit switch');
    assert.match(generator, /<p id="ai-generated-notice"[^>]*>\s*\{aiMaterialNotice\(language\)\}\s*<\/p>/, 'renders the fixed text');
    assert.ok(!/setAiDraft\([^)]*aiMaterialNotice/.test(generator), 'never inserted into the editable text');
    const quiz = fs.readFileSync(path.resolve('src/components/QuizSimulator.tsx'), 'utf8');
    assert.match(quiz, /questionsFromAi && questions\.length > 0 && \(\s*<p id="ai-quiz-notice"[^>]*>\s*\{aiQuizNotice\(language\)\}\s*<\/p>/);
    assert.match(quiz, /setQuestions\(data\.questions\);\s*setQuestionsFromAi\(true\);/, 'set for AI questions');
    assert.strictEqual(quiz.split('setQuestionsFromAi(false)').length - 1, 2, 'cleared for offline and procedural questions');
    const exportPanel = fs.readFileSync(path.resolve('src/components/ExportPanel.tsx'), 'utf8');
    assert.match(exportPanel, /const markdownContent = markdownWithNotice\(/);
    assert.match(exportPanel, /const plainTextContent = plainTextWithNotice\(/);
    assert.match(exportPanel, /<p id="export-ai-notice"[^>]*>\s*\{aiMaterialNotice\(language\)\}\s*<\/p>/);
    const pdf = fs.readFileSync(path.resolve('src/utils/pdfGenerator.ts'), 'utf8');
    assert.strictEqual(pdf.split('aiMaterialNotice(').length - 1, 1, 'PDF draws the notice once');
  });
});

// ==== RV-05: static paths in production =========================================================
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const port = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function startProduction(env: Record<string, string>): Promise<{ child: ChildProcess; baseUrl: string }> {
  const port = await freePort();
  const childEnv: NodeJS.ProcessEnv = { ...process.env, ...env, NODE_ENV: 'production', PORT: String(port) };
  for (const key of ['GEMINI_API_KEY', 'GOOGLE_API_KEY']) delete childEnv[key];
  for (const key of Object.keys(childEnv)) if (key.startsWith('AF_') && !(key in env)) delete childEnv[key];
  const child = spawn(process.execPath, ['--import', 'tsx', path.resolve('server.ts')], { cwd: process.cwd(), env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout!.on('data', (d) => (output += d.toString()));
  child.stderr!.on('data', (d) => (output += d.toString()));
  const started = Date.now();
  while (!output.includes('Server successfully running')) {
    if (child.exitCode !== null || Date.now() - started > 60000) {
      child.kill('SIGKILL');
      throw new Error(`server did not start: ${output}`);
    }
    await sleep(100);
  }
  return { child, baseUrl: `http://127.0.0.1:${port}` };
}

function stop(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null) return resolve();
    child.once('exit', () => resolve());
    child.kill('SIGKILL');
  });
}

test('RV-05 every path that serves index.html is limited; built assets have a separate, larger limit', { timeout: 120000 }, async () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'afrodidatica-rm1-dist-'));
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><div id="root"></div>');
  fs.mkdirSync(path.join(dist, 'assets'));
  fs.writeFileSync(path.join(dist, 'assets', 'index-abc123.js'), 'console.log(1)');
  fs.writeFileSync(path.join(dist, 'assets', 'index-abc123.css'), 'body{}');
  fs.writeFileSync(path.join(dist, 'favicon.svg'), '<svg/>');
  const proc = await startProduction({ DIST_PATH: dist, AF_STATIC_PER_CLIENT_PER_MINUTE: '10', AF_STATIC_ASSETS_PER_CLIENT_PER_MINUTE: '100' });
  try {
    const get = async (p: string, method = 'GET') => (await originalFetch(`${proc.baseUrl}${p}`, { method })).status;
    // index.html through three paths shares one counter: 10 allowed, then 429.
    const docs: number[] = [];
    for (const p of ['/', '/index.html', '/deep/route', '/', '/index.html', '/x', '/', '/index.html', '/y', '/']) docs.push(await get(p));
    assert.deepStrictEqual(docs, Array(10).fill(200));
    assert.strictEqual(await get('/'), 429, '`/` is limited');
    assert.strictEqual(await get('/index.html'), 429, '`/index.html` is limited');
    assert.strictEqual(await get('/another/route'), 429, 'SPA fallback is limited');
    assert.strictEqual(await get('/', 'HEAD'), 429, 'HEAD counts too');
    assert.strictEqual(await get('/assets/missing.js'), 429, 'a missing asset (served the fallback) counts as a document');
    // Built assets keep loading while documents are limited, up to their own limit.
    const assetStatuses: number[] = [];
    for (let i = 0; i < 100; i++) assetStatuses.push(await get(i % 3 === 0 ? '/assets/index-abc123.js' : i % 3 === 1 ? '/assets/index-abc123.css' : '/favicon.svg'));
    assert.deepStrictEqual(assetStatuses, Array(100).fill(200));
    assert.strictEqual(await get('/assets/index-abc123.js'), 429, 'assets have their own limit');
    // API paths are not affected by the static limiters.
    const api = await originalFetch(`${proc.baseUrl}/api/unknown`);
    assert.strictEqual(api.status, 404);
  } finally {
    await stop(proc.child);
    fs.rmSync(dist, { recursive: true, force: true });
  }
});

test('RV-05 registration order: static limiters before express.static and the fallback', () => {
  const source = fs.readFileSync(path.resolve('server/bootstrap.ts'), 'utf8');
  const documents = source.indexOf('app.use(staticLimiters.documents)');
  const assets = source.indexOf('app.use(staticLimiters.assets)');
  const staticFiles = source.indexOf('app.use(express.static(distPath))');
  const fallback = source.indexOf("app.get('*'");
  assert.ok(documents > 0 && assets > documents && staticFiles > assets && fallback > staticFiles, 'order: documents, assets, static, fallback');
});
