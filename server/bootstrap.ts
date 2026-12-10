import express from 'express';
import path from 'path';
import { PORT } from './config';
import { app, serverLimits } from './app';
import { createStaticLimiters, listStaticAssets } from './http/guards';

// Serve compiled assets or boot Vite as dev middleware
export async function setupServer() {
  if (process.env.NODE_ENV !== 'production') {
    // Dynamic import: production bundles must not load Vite.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = process.env.DIST_PATH || path.resolve(process.cwd(), 'dist');
    // Per-client limits on every path that reads from the build directory, mounted before
    // express.static: index.html (`/`, `/index.html` and the SPA fallback below) has its own
    // limit, built assets a separate and larger one. Each request is counted once. /api
    // paths never get here (they end at the API 404 in app.ts).
    const staticLimiters = createStaticLimiters(serverLimits, listStaticAssets(distPath));
    app.use(staticLimiters.documents);
    app.use(staticLimiters.assets);
    app.use(express.static(distPath));
    // SPA fallback: every other GET path reads index.html from disk (counted above).
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server successfully running on port ${PORT}`);
  });
  return server;
}
