import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Regression guard for the startup order "load .env, then create the Express app".
// Express fixes its environment (app.get('env')) when express() is called, and the error
// handler only hides stack traces when that environment is 'production'. If the .env file
// were loaded after the app is created, NODE_ENV=production coming only from .env would
// leave the app in development mode and error pages would expose stacks and file paths.
//
// The check runs in a fresh child process (nothing imported beforehand), from a temporary
// working directory holding a synthetic .env, without inheriting NODE_ENV or credentials.

const SERVER_ENTRY = pathToFileURL(path.resolve(process.cwd(), 'server.ts')).href;
const TSX_LOADER = import.meta.resolve('tsx');

const CHILD_SCRIPT = `
const { app } = await import(process.env.SERVER_ENTRY_URL);
const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/gemini/generate-pedagogy', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: '{"language": "pt",'
});
const body = await res.text();
server.close();
process.stdout.write('RESULT:' + JSON.stringify({
  appEnv: app.get('env'),
  dotenvMarker: process.env.AFRODIDATICA_TEST_DOTENV_MARKER ?? null,
  status: res.status,
  body
}) + '\\n');
`;

function runChild(cwd: string): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const env: NodeJS.ProcessEnv = { ...process.env, SERVER_ENTRY_URL: SERVER_ENTRY };
  for (const key of ['NODE_ENV', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENAI_API_KEY', 'PORT', 'DIST_PATH']) {
    delete env[key];
  }
  delete env.AFRODIDATICA_TEST_DOTENV_MARKER;
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--import', TSX_LOADER, '--input-type=module', '-e', CHILD_SCRIPT], {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    const timer = setTimeout(() => child.kill('SIGKILL'), 45000);
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

test('NODE_ENV=production set only in .env is applied before the Express app is created', { timeout: 60000 }, async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'afrodidatica-dotenv-'));
  try {
    fs.writeFileSync(path.join(cwd, '.env'), 'NODE_ENV=production\nAFRODIDATICA_TEST_DOTENV_MARKER=loaded\n');
    const { code, stdout, stderr } = await runChild(cwd);
    assert.strictEqual(code, 0, `child process failed (stderr: ${stderr})`);
    const line = stdout.split('\n').find((l) => l.startsWith('RESULT:'));
    assert.ok(line, `no result from child (stdout: ${stdout}, stderr: ${stderr})`);
    const result = JSON.parse(line.slice('RESULT:'.length)) as {
      appEnv: string;
      dotenvMarker: string | null;
      status: number;
      body: string;
    };

    assert.strictEqual(result.dotenvMarker, 'loaded', '.env from the working directory must be loaded');
    assert.strictEqual(result.appEnv, 'production', 'Express must be created after .env is loaded');

    // Malformed JSON is rejected by the body parser and handled by Express' final handler.
    assert.strictEqual(result.status, 400);
    assert.match(result.body, /Bad Request/);
    assert.doesNotMatch(result.body, /SyntaxError|\bat\s+\S+\s*\(|node_modules|\.js:\d+/, 'production error page must not expose stack traces');
    const repoRoot = process.cwd();
    for (const internal of [repoRoot, repoRoot.replace(/\\/g, '/'), repoRoot.replace(/\\/g, '\\\\')]) {
      assert.ok(!result.body.includes(internal), 'production error page must not expose internal paths');
    }
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
