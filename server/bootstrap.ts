import express from 'express';
import path from 'path';
import { PORT } from './config';
import { app } from './app';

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
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server successfully running on port ${PORT}`);
  });
  return server;
}
