process.env.NODE_ENV = 'test';
import test from 'node:test';
import assert from 'node:assert';
import { __setAiClientForTesting } from '../server';
import { apiResponse, startApp, validPedagogy, validQuiz, VALID_QUESTIONS, type RunningApp } from './fixtures/security.harness';

// HTTP contracts of the generation endpoints (request validation, error shape, success
// shape). Runs on a local test instance with explicit test limits.

let running: RunningApp;
let baseUrl: string;

test.before(async () => {
  running = await startApp();
  baseUrl = running.baseUrl;
});

test.after(async () => {
  __setAiClientForTesting(null);
  await running.close();
});

test('HTTP API Contracts for Gemini Endpoints', async (t) => {
  await t.test('POST /api/gemini/generate-pedagogy returns 400 when missing required parameters', async () => {
    const res = await fetch(`${baseUrl}/api/gemini/generate-pedagogy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.strictEqual(res.status, 400);
    const body = (await res.json()) as { error?: string; code?: string };
    assert.strictEqual(body.error, 'Missing required parameters (language, pointId, format, duration, gradeLevel).');
    assert.strictEqual(body.code, 'missing_parameters');
  });

  await t.test('POST /api/gemini/generate-pedagogy returns 400 on invalid language code', async () => {
    const res = await fetch(`${baseUrl}/api/gemini/generate-pedagogy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validPedagogy({ language: 'invalid_code!!!' }))
    });
    assert.strictEqual(res.status, 400);
    const body = (await res.json()) as { error?: string; code?: string };
    assert.strictEqual(body.error, 'Invalid language code.');
    assert.strictEqual(body.code, 'invalid_language');
  });

  await t.test('POST /api/gemini/generate-quiz returns 400 when missing required parameters', async () => {
    const res = await fetch(`${baseUrl}/api/gemini/generate-quiz`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.strictEqual(res.status, 400);
    const body = (await res.json()) as { error?: string };
    assert.strictEqual(body.error, 'Missing required parameters (language, pointId, gradeLevel).');
  });

  await t.test('POST /api/gemini/generate-quiz returns 400 on invalid language code', async () => {
    const res = await fetch(`${baseUrl}/api/gemini/generate-quiz`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validQuiz({ language: '999' }))
    });
    assert.strictEqual(res.status, 400);
    const body = (await res.json()) as { error?: string };
    assert.strictEqual(body.error, 'Invalid language code.');
  });

  await t.test('GET /api/gemini/generate-pedagogy returns a JSON 404', async () => {
    const res = await fetch(`${baseUrl}/api/gemini/generate-pedagogy`, { method: 'GET' });
    assert.strictEqual(res.status, 404);
    assert.deepStrictEqual(await res.json(), { error: 'Not found.', code: 'not_found' });
  });

  await t.test('POST /api/gemini/generate-pedagogy handles missing API key cleanly (503, no variable name)', async () => {
    __setAiClientForTesting(null);
    const originalKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const res = await fetch(`${baseUrl}/api/gemini/generate-pedagogy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validPedagogy())
      });
      assert.strictEqual(res.status, 503);
      const body = (await res.json()) as { error?: string; code?: string };
      assert.strictEqual(body.code, 'generation_unavailable');
      assert.ok(body.error && !body.error.includes('GEMINI_API_KEY'));
    } finally {
      if (originalKey) {
        process.env.GEMINI_API_KEY = originalKey;
      }
    }
  });

  await t.test('POST /api/gemini/generate-pedagogy returns valid response contract with mock', async () => {
    const mockOutput = '## Plano de Aula - Reino de Kush\n\nConteúdo didático estruturado.';
    __setAiClientForTesting({
      models: {
        generateContent: async () => apiResponse(mockOutput)
      }
    });

    const res = await fetch(`${baseUrl}/api/gemini/generate-pedagogy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validPedagogy())
    });

    assert.strictEqual(res.status, 200);
    const body = (await res.json()) as { title?: string; text?: string; htmlContent?: string };
    assert.strictEqual(body.title, 'Plano de Aula - Reino de Cuxe (Kush / Méroe)');
    assert.strictEqual(body.text, mockOutput);
    assert.strictEqual(body.htmlContent, mockOutput);
  });

  await t.test('POST /api/gemini/generate-quiz returns the 3-question contract with mock', async () => {
    __setAiClientForTesting({
      models: {
        generateContent: async () => apiResponse(JSON.stringify(VALID_QUESTIONS))
      }
    });

    const res = await fetch(`${baseUrl}/api/gemini/generate-quiz`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validQuiz())
    });

    assert.strictEqual(res.status, 200);
    const body = (await res.json()) as { questions?: any[] };
    assert.ok(Array.isArray(body.questions));
    assert.strictEqual(body.questions.length, 3);
    assert.deepStrictEqual(body.questions, VALID_QUESTIONS);
  });

  await t.test('POST /api/gemini/generate-quiz rejects a 1-question answer (formerly accepted)', async () => {
    __setAiClientForTesting({
      models: {
        generateContent: async () => apiResponse(JSON.stringify(VALID_QUESTIONS.slice(0, 1)))
      }
    });
    const res = await fetch(`${baseUrl}/api/gemini/generate-quiz`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validQuiz())
    });
    assert.strictEqual(res.status, 502);
    assert.strictEqual(((await res.json()) as { code?: string }).code, 'invalid_provider_response');
  });
});
