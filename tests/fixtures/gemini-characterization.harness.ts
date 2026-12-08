// Characterization harness for the Gemini-backed HTTP endpoints (phase 2 backend modularization).
//
// The expected records in `gemini-characterization.pre.json` were produced by running
// these cases against the PRE-refactor server (baseline 6a2be3d). They must never be
// regenerated to accommodate a behavioural change: a mismatch means behaviour changed.
//
// Every fixture below is synthetic. No real teacher/student content and no credentials.
import type { GeminiModelClient } from '../../server';

export type MockBehavior =
  | { kind: 'text'; text: string | null | undefined }
  | { kind: 'empty-object' }
  | { kind: 'throw-error'; message: string }
  | { kind: 'throw-value'; value: unknown }
  | { kind: 'no-client' };

export interface CharacterizationCase {
  id: string;
  path: string;
  method?: string;
  body?: unknown;
  rawBody?: string;
  contentType?: string;
  mock: MockBehavior;
  recordBody?: boolean;
}

export interface CaseRecord {
  id: string;
  status: number;
  contentType: string | null;
  body: unknown;
  generateContentCalls: unknown[];
  consoleErrors: { label: unknown; errorMessage: unknown }[];
}

export const JSON_PARSE_ERROR_TOKEN = '<JSON.parse SyntaxError message>';

const PEDAGOGY = '/api/gemini/generate-pedagogy';
const QUIZ = '/api/gemini/generate-quiz';

const fullDoc = {
  title: { pt: 'Estela sintética de teste', en: 'Synthetic test stela', fr: 'Stèle synthétique', es: 'Estela sintética' },
  source: { pt: 'Fonte fictícia A', en: 'Fictional source A', fr: 'Source fictive A', es: 'Fuente ficticia A' },
  content: { pt: 'Texto sintético em português.', en: 'Synthetic text in English.', fr: 'Texte synthétique.', es: 'Texto sintético.' }
};

// Only Portuguese keys: exercises the `|| .pt` fallbacks for every other language.
const ptOnlyDoc = {
  title: { pt: 'Documento só em português' },
  source: { pt: 'Fonte só em português' },
  content: { pt: 'Conteúdo só em português, com "aspas" e ${chaves}.' }
};

const fullBib = {
  author: 'Autora Fictícia',
  year: 2001,
  title: 'Obra de teste sintética',
  note: { pt: 'Nota sintética pt', en: 'Synthetic note en' }
};

const bareBib = { author: 'Autor Sem Data', title: 'Obra sem ano nem nota' };

const pedagogyBase = {
  pointName: 'Reino de Kush',
  eraLabel: 'Antiguidade',
  regionLabel: 'Vale do Nilo',
  period: '1070 AEC - 350 EC',
  description: 'Descrição sintética para caracterização.',
  duration: '2 aulas',
  gradeLevel: 'middle',
  curriculum: 'História'
};

const quizBase = {
  pointName: 'Império de Axum',
  description: 'Descrição sintética de quiz.',
  gradeLevel: 'high'
};

const okText = (t = 'SYNTHETIC MODEL OUTPUT'): MockBehavior => ({ kind: 'text', text: t });
const quizJson = JSON.stringify([
  { question: 'Pergunta sintética?', options: ['A', 'B', 'C', 'D'], answerIndex: 2, explanation: 'Explicação sintética.' }
]);

export const CASES: CharacterizationCase[] = [
  // ---- Pedagogy: native languages, formats, grounding blocks -------------------------
  {
    id: 'P01-pt-lesson_plan-full',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'pt', format: 'lesson_plan', onboardingFocus: ['social_scale', 'unknown_focus_key'], selectedDoc: fullDoc, selectedBib: fullBib },
    mock: okText()
  },
  {
    id: 'P02-en-activity-ptOnlyDoc-bareBib',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'en', format: 'activity', selectedDoc: ptOnlyDoc, selectedBib: bareBib },
    mock: okText()
  },
  {
    id: 'P03-fr-didactic_sequence-allFocus',
    path: PEDAGOGY,
    body: {
      ...pedagogyBase,
      language: 'fr',
      format: 'didactic_sequence',
      onboardingFocus: ['social_scale', 'administration', 'writing_sources', 'religions', 'trade_networks', 'gender_history'],
      selectedDoc: fullDoc,
      selectedBib: fullBib
    },
    mock: okText()
  },
  {
    id: 'P04-es-lesson_plan-minimal-undefinedFields',
    path: PEDAGOGY,
    body: { language: 'es', pointName: 'Gran Zimbabue', format: 'lesson_plan' },
    mock: okText()
  },
  {
    id: 'P05-sw-activity-nonNative-ptFallback',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'sw', format: 'activity', selectedDoc: ptOnlyDoc, selectedBib: fullBib },
    mock: okText()
  },
  {
    id: 'P06-zh-CN-didactic_sequence',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'zh-CN', format: 'didactic_sequence', onboardingFocus: ['religions'] },
    mock: okText()
  },
  {
    id: 'P07-pt-BR-regionalVariant-notNative',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'pt-BR', format: 'lesson_plan', selectedDoc: fullDoc },
    mock: okText()
  },
  {
    id: 'P08-en-abc-IntlThrows-EnglishFallback',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'en-abc', format: 'activity' },
    mock: okText()
  },
  {
    id: 'P09-und-root',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'und', format: 'activity' },
    mock: okText()
  },
  {
    id: 'P10-pt-unknownFormat',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'pt', format: 'podcast' },
    mock: okText()
  },
  {
    id: 'P11-yo-unknownFormat-rawTitle',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'yo', format: 'podcast' },
    mock: okText()
  },
  {
    id: 'P12-en-emptyFocusArray-numericFields-templateChars',
    path: PEDAGOGY,
    body: { ...pedagogyBase, pointName: 'Kush ${injected} "quoted" `tick`', gradeLevel: 7, duration: 90, language: 'en', format: 'lesson_plan', onboardingFocus: [] },
    mock: okText()
  },
  {
    id: 'P13-es-bibNoteMissingLanguage',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'es', format: 'activity', selectedBib: fullBib },
    mock: okText()
  },
  // ---- Pedagogy: error paths --------------------------------------------------------
  { id: 'P20-missing-all', path: PEDAGOGY, body: {}, mock: okText() },
  { id: 'P21-missing-format', path: PEDAGOGY, body: { language: 'pt', pointName: 'Kush' }, mock: okText() },
  { id: 'P22-empty-language', path: PEDAGOGY, body: { language: '', pointName: 'Kush', format: 'activity' }, mock: okText() },
  { id: 'P23-numeric-language', path: PEDAGOGY, body: { language: 12, pointName: 'Kush', format: 'activity' }, mock: okText() },
  { id: 'P24-array-language', path: PEDAGOGY, body: { language: ['pt'], pointName: 'Kush', format: 'activity' }, mock: okText() },
  { id: 'P25-uppercase-language', path: PEDAGOGY, body: { language: 'PT', pointName: 'Kush', format: 'activity' }, mock: okText() },
  { id: 'P26-underscore-language', path: PEDAGOGY, body: { language: 'pt_BR', pointName: 'Kush', format: 'activity' }, mock: okText() },
  {
    id: 'P27-focus-as-string-TypeError',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'pt', format: 'activity', onboardingFocus: 'religions' },
    mock: okText()
  },
  {
    id: 'P28-malformed-selectedDoc-TypeError',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'en', format: 'activity', selectedDoc: { note: 'no title' } },
    mock: okText()
  },
  { id: 'P29-empty-text', path: PEDAGOGY, body: { ...pedagogyBase, language: 'pt', format: 'activity' }, mock: { kind: 'text', text: '' } },
  { id: 'P30-null-text', path: PEDAGOGY, body: { ...pedagogyBase, language: 'pt', format: 'activity' }, mock: { kind: 'text', text: null } },
  { id: 'P31-no-text-field', path: PEDAGOGY, body: { ...pedagogyBase, language: 'pt', format: 'activity' }, mock: { kind: 'empty-object' } },
  {
    id: 'P32-upstream-Error',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'fr', format: 'activity' },
    mock: { kind: 'throw-error', message: 'synthetic upstream failure' }
  },
  {
    id: 'P33-upstream-non-Error',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'fr', format: 'activity' },
    mock: { kind: 'throw-value', value: 'synthetic thrown string' }
  },
  {
    id: 'P34-no-client-no-key',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'pt', format: 'lesson_plan' },
    mock: { kind: 'no-client' }
  },
  {
    id: 'P35-no-key-takes-precedence-over-malformed-doc',
    path: PEDAGOGY,
    body: { ...pedagogyBase, language: 'en', format: 'activity', selectedDoc: { note: 'no title' } },
    mock: { kind: 'no-client' }
  },

  // ---- Quiz: success paths ----------------------------------------------------------
  {
    id: 'Q01-pt-full',
    path: QUIZ,
    body: { ...quizBase, language: 'pt', selectedDoc: fullDoc, onboardingFocus: ['trade_networks', 'gender_history'] },
    mock: okText(quizJson)
  },
  { id: 'Q02-en-minimal', path: QUIZ, body: { language: 'en', pointName: 'Meroë' }, mock: okText(quizJson) },
  {
    id: 'Q03-fr-ptOnlyDoc',
    path: QUIZ,
    body: { ...quizBase, language: 'fr', selectedDoc: ptOnlyDoc },
    mock: okText(quizJson)
  },
  {
    id: 'Q04-sw-docWithoutContent',
    path: QUIZ,
    body: { ...quizBase, language: 'sw', selectedDoc: { title: { pt: 'x' } } },
    mock: okText(quizJson)
  },
  { id: 'Q05-es-emptyFocus', path: QUIZ, body: { ...quizBase, language: 'es', onboardingFocus: [] }, mock: okText(quizJson) },
  { id: 'Q06-en-abc-IntlFallback', path: QUIZ, body: { ...quizBase, language: 'en-abc' }, mock: okText(quizJson) },
  { id: 'Q07-zh-CN', path: QUIZ, body: { ...quizBase, language: 'zh-CN', onboardingFocus: ['religions'] }, mock: okText(quizJson) },
  { id: 'Q08-object-not-array', path: QUIZ, body: { ...quizBase, language: 'pt' }, mock: okText('{"unexpected":true}') },
  // ---- Quiz: error paths ------------------------------------------------------------
  { id: 'Q20-missing-all', path: QUIZ, body: {}, mock: okText(quizJson) },
  { id: 'Q21-missing-pointName', path: QUIZ, body: { language: 'pt' }, mock: okText(quizJson) },
  { id: 'Q22-invalid-language', path: QUIZ, body: { language: 'english', pointName: 'Kush' }, mock: okText(quizJson) },
  { id: 'Q23-numeric-language', path: QUIZ, body: { language: 7, pointName: 'Kush' }, mock: okText(quizJson) },
  { id: 'Q24-focus-as-string-TypeError', path: QUIZ, body: { ...quizBase, language: 'pt', onboardingFocus: 'religions' }, mock: okText(quizJson) },
  { id: 'Q25-empty-text', path: QUIZ, body: { ...quizBase, language: 'pt' }, mock: { kind: 'text', text: '' } },
  { id: 'Q26-invalid-JSON', path: QUIZ, body: { ...quizBase, language: 'pt' }, mock: okText('not json at all') },
  { id: 'Q27-upstream-Error', path: QUIZ, body: { ...quizBase, language: 'en' }, mock: { kind: 'throw-error', message: 'synthetic quiz failure' } },
  { id: 'Q28-upstream-non-Error', path: QUIZ, body: { ...quizBase, language: 'en' }, mock: { kind: 'throw-value', value: { code: 1 } } },
  { id: 'Q29-no-client-no-key', path: QUIZ, body: { ...quizBase, language: 'pt' }, mock: { kind: 'no-client' } },
  {
    id: 'Q30-no-key-takes-precedence-over-bad-focus',
    path: QUIZ,
    body: { ...quizBase, language: 'pt', onboardingFocus: 'religions' },
    mock: { kind: 'no-client' }
  },

  // ---- HTTP surface ------------------------------------------------------------------
  { id: 'H01-GET-pedagogy-404', path: PEDAGOGY, method: 'GET', mock: okText() },
  { id: 'H02-GET-quiz-404', path: QUIZ, method: 'GET', mock: okText() },
  { id: 'H03-POST-unknown-api-404', path: '/api/gemini/unknown', body: { language: 'pt' }, mock: okText() },
  {
    id: 'H04-malformed-JSON-body-400',
    path: PEDAGOGY,
    rawBody: '{"language": "pt",',
    contentType: 'application/json',
    mock: okText(),
    recordBody: false
  },
  {
    id: 'H05-non-JSON-content-type',
    path: PEDAGOGY,
    rawBody: 'language=pt&pointName=Kush&format=activity',
    contentType: 'application/x-www-form-urlencoded',
    mock: okText()
  },
  {
    id: 'H06-body-over-100kb-413',
    path: QUIZ,
    rawBody: JSON.stringify({ language: 'pt', pointName: 'Kush', description: 'x'.repeat(110 * 1024) }),
    contentType: 'application/json',
    mock: okText(quizJson),
    recordBody: false
  },
  {
    id: 'H07-trailing-slash',
    path: PEDAGOGY + '/',
    body: { ...pedagogyBase, language: 'en', format: 'activity' },
    mock: okText()
  }
];

function buildMock(behavior: MockBehavior, calls: unknown[]): GeminiModelClient {
  return {
    models: {
      generateContent: async (params: any) => {
        calls.push(JSON.parse(JSON.stringify(params)));
        switch (behavior.kind) {
          case 'text':
            return { text: behavior.text };
          case 'empty-object':
            return {};
          case 'throw-error':
            throw new Error(behavior.message);
          case 'throw-value':
            throw behavior.value;
          default:
            throw new Error('unreachable mock behaviour');
        }
      }
    }
  };
}

function jsonParseErrorMessage(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  try {
    JSON.parse(text);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : null;
  }
}

export async function runCase(
  baseUrl: string,
  c: CharacterizationCase,
  setClient: (client: GeminiModelClient | null) => void
): Promise<CaseRecord> {
  const calls: unknown[] = [];
  const consoleErrors: CaseRecord['consoleErrors'] = [];
  const savedKey = process.env.GEMINI_API_KEY;

  if (c.mock.kind === 'no-client') {
    setClient(null);
    delete process.env.GEMINI_API_KEY;
  } else {
    setClient(buildMock(c.mock, calls));
  }

  const originalConsoleError = console.error;
  console.error = (label?: unknown, err?: unknown) => {
    consoleErrors.push({ label, errorMessage: err instanceof Error ? err.message : err === undefined ? null : String(err) });
  };

  try {
    const method = c.method ?? 'POST';
    const init: RequestInit = { method };
    if (method !== 'GET') {
      init.headers = { 'Content-Type': c.contentType ?? 'application/json' };
      init.body = c.rawBody ?? JSON.stringify(c.body);
    }
    const res = await fetch(`${baseUrl}${c.path}`, init);
    const contentType = res.headers.get('content-type');
    const rawText = await res.text();
    let body: unknown = rawText;
    if (contentType && contentType.includes('application/json')) {
      body = JSON.parse(rawText);
    }
    if (c.recordBody === false) {
      // Express/body-parser level errors: the HTML page and the finalhandler stack log contain
      // absolute paths and engine wording. Keep only status, content type and error name.
      body = '<not recorded>';
      for (const entry of consoleErrors) {
        entry.label = typeof entry.label === 'string' ? entry.label.split('\n')[0].split(':')[0] : entry.label;
      }
    }

    // JSON.parse error wording is engine-specific; normalise it for the invalid-JSON case.
    const parseMessage = c.mock.kind === 'text' ? jsonParseErrorMessage(c.mock.text) : null;
    if (parseMessage && body && typeof body === 'object' && (body as any).error === parseMessage) {
      body = { ...(body as object), error: JSON_PARSE_ERROR_TOKEN };
    }
    for (const entry of consoleErrors) {
      if (parseMessage && entry.errorMessage === parseMessage) entry.errorMessage = JSON_PARSE_ERROR_TOKEN;
    }

    return { id: c.id, status: res.status, contentType, body, generateContentCalls: calls, consoleErrors };
  } finally {
    console.error = originalConsoleError;
    setClient(null);
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedKey;
  }
}

// ---- Wire-level capture through the real @google/genai SDK (network stubbed) ----------

export interface InterceptedRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

export const SDK_FAKE_RESPONSE_TEXT = 'SYNTHETIC SDK WIRE OUTPUT';

/**
 * Replaces globalThis.fetch: loopback traffic passes through; every other destination is
 * captured and answered locally with a synthetic Gemini response. Nothing leaves the host.
 */
export function installNetworkGuard() {
  const originalFetch = globalThis.fetch;
  const intercepted: InterceptedRequest[] = [];
  let nextResponseText = SDK_FAKE_RESPONSE_TEXT;

  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const host = new URL(url).hostname;
    if (host === '127.0.0.1' || host === 'localhost') {
      return originalFetch(input, init);
    }
    const headers: Record<string, string> = {};
    new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).forEach((value, key) => {
      headers[key] = value.replace(/gl-node\/v[\d.]+/g, 'gl-node/<node-version>');
    });
    let body: unknown = init?.body ?? null;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        // keep raw string
      }
    }
    intercepted.push({ url, method: init?.method ?? 'GET', headers, body });
    const payload = {
      candidates: [{ content: { role: 'model', parts: [{ text: nextResponseText }] }, finishReason: 'STOP', index: 0 }]
    };
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;

  return {
    intercepted,
    setNextResponseText(text: string) {
      nextResponseText = text;
    },
    restore() {
      globalThis.fetch = originalFetch;
    }
  };
}

export interface SdkWireRecord {
  responses: { status: number; body: unknown }[];
  intercepted: InterceptedRequest[];
}

/**
 * Lazy construction of the real GoogleGenAI client from GEMINI_API_KEY, its reuse across
 * requests (the key is changed between calls; a reused client keeps the first key) and the
 * exact wire payload/headers produced for one pedagogy and one quiz request.
 */
export async function runSdkWireScenario(
  baseUrl: string,
  setClient: (client: GeminiModelClient | null) => void,
  guard: ReturnType<typeof installNetworkGuard>
): Promise<SdkWireRecord> {
  const savedKey = process.env.GEMINI_API_KEY;
  const start = guard.intercepted.length;
  const responses: SdkWireRecord['responses'] = [];
  try {
    setClient(null);
    process.env.GEMINI_API_KEY = 'b01-fake-key-A-not-a-credential';
    guard.setNextResponseText(SDK_FAKE_RESPONSE_TEXT);
    const pedagogy = CASES.find((c) => c.id === 'P01-pt-lesson_plan-full')!;
    let res = await fetch(`${baseUrl}${pedagogy.path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pedagogy.body)
    });
    responses.push({ status: res.status, body: await res.json() });

    process.env.GEMINI_API_KEY = 'b01-fake-key-B-not-a-credential';
    guard.setNextResponseText(quizJson);
    const quiz = CASES.find((c) => c.id === 'Q01-pt-full')!;
    res = await fetch(`${baseUrl}${quiz.path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(quiz.body)
    });
    responses.push({ status: res.status, body: await res.json() });
  } finally {
    setClient(null);
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedKey;
    guard.setNextResponseText(SDK_FAKE_RESPONSE_TEXT);
  }
  return { responses, intercepted: guard.intercepted.slice(start) };
}
