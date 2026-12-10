// Shared helpers for the backend security tests. Every test starts its own local app
// instance on 127.0.0.1 with explicit limits (test values, never the operational
// defaults), so rate-limit and concurrency tests never touch a deployed service.
// All model clients are local stubs: no request reaches Gemini.
import type { Server } from 'node:http';
import { createApp, type AppInstance } from '../../server/app';
import { readServerLimits, type ServerLimits } from '../../server/config';
import { __setAiClientForTesting, type GeminiModelClient } from '../../server';

export const PEDAGOGY = '/api/gemini/generate-pedagogy';
export const QUIZ = '/api/gemini/generate-quiz';

/** Test limits: generous rate limits so functional tests are not throttled. */
export const TEST_LIMITS: ServerLimits = {
  ...readServerLimits({}),
  ratePerClient: 100000,
  rateAggregate: 100000,
  staticPerClientPerMinute: 100000,
  maxConcurrentGenerations: 8,
  generationTimeoutMs: 5000
};

export interface RunningApp {
  baseUrl: string;
  instance: AppInstance;
  close: () => Promise<void>;
}

export async function startApp(overrides: Partial<ServerLimits> = {}): Promise<RunningApp> {
  const instance = createApp({ ...TEST_LIMITS, ...overrides });
  const server: Server = await new Promise((resolve) => {
    const s = instance.app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const address = server.address();
  const port = address && typeof address === 'object' ? address.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    instance,
    // Also drops connections still waiting on a response, so a test that failed while a request was
    // in flight ends the run promptly instead of waiting for the client's 300 s headers timeout.
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
        server.closeAllConnections();
      })
  };
}

export async function post(
  baseUrl: string,
  path: string,
  body: unknown,
  options: { headers?: Record<string, string>; raw?: string; contentType?: string | null } = {}
): Promise<{ status: number; headers: Headers; text: string; json: any }> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.contentType !== null) headers['Content-Type'] = options.contentType ?? 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers,
    body: options.raw ?? JSON.stringify(body)
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

// ---- Valid payloads (identifiers from the bundled datasets) ------------------------------

export function validPedagogy(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    language: 'pt',
    sourceLanguage: 'pt',
    pointId: 'kush_meroe',
    format: 'lesson_plan',
    duration: { value: 50, unit: 'minutes' },
    gradeLevel: 'middle',
    curriculum: 'BNCC EF06HI07',
    documentId: 'stela_tanyidamani',
    bibliographyIndex: 0,
    onboardingFocus: ['social_scale', 'trade_networks'],
    ...overrides
  };
}

export function validQuiz(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    language: 'pt',
    sourceLanguage: 'pt',
    pointId: 'aksum_empire',
    documentId: 'ezana_stone',
    gradeLevel: 'high',
    onboardingFocus: ['religions'],
    ...overrides
  };
}

export const VALID_QUESTIONS = [
  {
    question: 'Pergunta sintética 1?',
    options: ['Opção A', 'Opção B', 'Opção C', 'Opção D'],
    answerIndex: 0,
    explanation: 'Explicação sintética 1.'
  },
  {
    question: 'Pergunta sintética 2?',
    options: ['Alfa', 'Beta', 'Gama', 'Delta'],
    answerIndex: 3,
    explanation: 'Explicação sintética 2.'
  },
  {
    question: 'Pergunta sintética 3?',
    options: ['Um', 'Dois', 'Três', 'Quatro'],
    answerIndex: 2,
    explanation: 'Explicação sintética 3.'
  }
];
export const VALID_QUIZ_JSON = JSON.stringify(VALID_QUESTIONS);

// ---- Model client stubs -------------------------------------------------------------------

export interface RecordedCall {
  model: unknown;
  contents: unknown;
  config: Record<string, unknown>;
  signal: AbortSignal | undefined;
}

/**
 * Provider response in the API shape (GenerateContentResponse): one candidate with its
 * finishReason. Stubs return this shape so the completion policy is exercised; a null or
 * undefined text gives a candidate without parts.
 */
export function apiResponse(text: string | null | undefined, finishReason: string | null = 'STOP', extra: Record<string, unknown> = {}) {
  const candidate: Record<string, unknown> = {
    content: { role: 'model', parts: text === null || text === undefined ? [] : [{ text }] },
    index: 0
  };
  if (finishReason !== null) candidate.finishReason = finishReason;
  return { candidates: [candidate], ...extra };
}

export type StubBehavior =
  | { kind: 'text'; text: string | null | undefined; finishReason?: string | null }
  | { kind: 'response'; response: unknown }
  | { kind: 'throw'; value: unknown }
  | { kind: 'hang'; honourAbort: boolean };

export interface StubClient {
  client: GeminiModelClient;
  calls: RecordedCall[];
  /** Settles every pending 'hang' call with a complete response carrying the given text. */
  releaseAll: (text?: string) => void;
  pending: () => number;
}

export function stubClient(behavior: StubBehavior): StubClient {
  const calls: RecordedCall[] = [];
  const waiting: { resolve: (v: unknown) => void; settled: boolean }[] = [];
  const client: GeminiModelClient = {
    models: {
      generateContent: async (params) => {
        const { abortSignal, ...config } = (params.config ?? {}) as Record<string, unknown> & { abortSignal?: AbortSignal };
        calls.push({ model: params.model, contents: params.contents, config, signal: abortSignal });
        if (behavior.kind === 'text') return apiResponse(behavior.text, behavior.finishReason === undefined ? 'STOP' : behavior.finishReason);
        if (behavior.kind === 'response') return behavior.response;
        if (behavior.kind === 'throw') throw behavior.value;
        return new Promise<unknown>((resolve, reject) => {
          const entry = { resolve, settled: false };
          waiting.push(entry);
          if (behavior.honourAbort && abortSignal) {
            abortSignal.addEventListener('abort', () => {
              entry.settled = true;
              const err = new Error('This operation was aborted');
              err.name = 'AbortError';
              reject(err);
            });
          }
        });
      }
    }
  };
  return {
    client,
    calls,
    releaseAll: (text = 'RELEASED') => {
      for (const entry of waiting) {
        if (!entry.settled) {
          entry.settled = true;
          entry.resolve(apiResponse(text));
        }
      }
    },
    pending: () => waiting.filter((w) => !w.settled).length
  };
}

export function useStub(stub: StubClient | null): void {
  __setAiClientForTesting(stub ? stub.client : null);
}

// ---- Console capture ------------------------------------------------------------------------

export function captureConsole(): { lines: string[]; restore: () => void } {
  const lines: string[] = [];
  const original = { error: console.error, warn: console.warn, log: console.log, info: console.info };
  const capture = (...args: unknown[]) => {
    lines.push(
      args
        .map((a) => {
          if (a instanceof Error) return `${a.name}: ${a.message}\n${a.stack ?? ''}`;
          if (typeof a === 'string') return a;
          try {
            return JSON.stringify(a);
          } catch {
            return String(a);
          }
        })
        .join(' ')
    );
  };
  console.error = capture;
  console.warn = capture;
  console.log = capture;
  console.info = capture;
  return {
    lines,
    restore: () => {
      Object.assign(console, original);
    }
  };
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls until the predicate holds (bounded), for asynchronous slot releases. */
export async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('condition not reached in time');
    await sleep(10);
  }
}
