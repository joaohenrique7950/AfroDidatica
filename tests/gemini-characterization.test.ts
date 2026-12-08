process.env.NODE_ENV = 'test';
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import type { Server } from 'node:http';
import { app, __setAiClientForTesting } from '../server';
import type { GeminiModelClient } from '../server';
import {
  CASES,
  runCase,
  installNetworkGuard,
  runSdkWireScenario,
  type CaseRecord,
  type SdkWireRecord
} from './fixtures/gemini-characterization.harness';

// Expected behaviour captured from the PRE-refactor server (see harness header).
const golden = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'tests/fixtures/gemini-characterization.pre.json'), 'utf-8')
) as { records: CaseRecord[]; sdkWire: SdkWireRecord };

let server: Server;
let baseUrl: string;
let guard: ReturnType<typeof installNetworkGuard>;

test.before(async () => {
  guard = installNetworkGuard();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address && typeof address === 'object') {
        baseUrl = `http://127.0.0.1:${address.port}`;
      }
      resolve();
    });
  });
});

test.after(async () => {
  __setAiClientForTesting(null);
  guard.restore();
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

test('Gemini endpoints: requests, payloads and HTTP responses match PRE characterization', async (t) => {
  assert.deepStrictEqual(
    CASES.map((c) => c.id),
    golden.records.map((r) => r.id),
    'case list must match the recorded characterization'
  );
  for (const c of CASES) {
    await t.test(c.id, async () => {
      const actual = await runCase(baseUrl, c, __setAiClientForTesting);
      const expected = golden.records.find((r) => r.id === c.id);
      assert.deepStrictEqual(actual, expected);
    });
  }
});

test('Real SDK client: lazy creation from GEMINI_API_KEY, reuse, headers and wire payload match PRE', async () => {
  const actual = await runSdkWireScenario(baseUrl, __setAiClientForTesting, guard);
  assert.deepStrictEqual(actual, golden.sdkWire);
  assert.ok(actual.intercepted.every((r) => r.headers['user-agent'] === 'aistudio-build'));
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
    models: { generateContent: async () => (calls.push('A'), { text: 'from A' }) }
  };
  const clientB: GeminiModelClient = {
    models: { generateContent: async () => (calls.push('B'), { text: 'from B' }) }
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
  const res = await fetch(`${baseUrl}/api/gemini/generate-pedagogy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'en', pointName: 'Kush', format: 'activity' })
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
