// Server entry point and compatibility facade.
// `npm run dev` (tsx server.ts) and the esbuild bundle (dist/server.cjs) both start here.
// The implementation lives in ./server; this module keeps the public surface used by tests
// and tooling (app, setupServer, GeminiModelClient, __setAiClientForTesting) and the
// main-module guard, which must stay in this file because it compares this module's URL
// with the executed script.
import path from 'path';
import { fileURLToPath } from 'url';
import { app } from './server/app';
import { setupServer } from './server/bootstrap';

export type { GeminiModelClient } from './server/services/gemini.service';
export { __setAiClientForTesting } from './server/services/gemini.service';

function checkIsMainModule(): boolean {
  // CommonJS main module execution check
  if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
    return true;
  }
  // ESM main module execution check
  if (typeof import.meta !== 'undefined' && import.meta.url && process.argv[1]) {
    try {
      const modulePath = fileURLToPath(import.meta.url);
      const scriptPath = path.resolve(process.argv[1]);
      if (modulePath === scriptPath) return true;
    } catch {
      // ignore resolution error
    }
  }
  // Safe CLI runner fallback
  return Boolean(
    process.argv[1] &&
    (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.cjs'))
  );
}

export { app, setupServer };

const isMainModule = checkIsMainModule();

if (isMainModule && process.env.NODE_ENV !== 'test') {
  setupServer();
}
