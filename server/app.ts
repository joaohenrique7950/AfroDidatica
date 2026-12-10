import express, { type Express } from 'express';
import { readServerLimits, type ServerLimits } from './config';
import { registerPedagogyRoutes } from './routes/pedagogy.routes';
import { registerQuizRoutes } from './routes/quiz.routes';
import { createGenerationGuards, GenerationBudget, GenerationGate } from './http/guards';
import { apiErrorHandler, apiNotFound } from './http/errors';

// Express application: middleware and API routes only. Static assets, the Vite dev
// middleware and the SPA fallback are attached later by setupServer() (bootstrap.ts),
// so the API routes, the /api 404 and the API error handler always come first.
//
// './config' (imported above) loads .env before express() is called: Express reads
// NODE_ENV at creation time to decide whether error pages may show stack traces.

export interface AppInstance {
  app: Express;
  limits: ServerLimits;
  gate: GenerationGate;
  budget: GenerationBudget;
}

/** Builds an application with its own HTTP quota, generation budget and concurrency gate. */
export function createApp(limits: ServerLimits = readServerLimits()): AppInstance {
  const app = express();
  if (limits.trustProxyHops > 0) {
    // Hop count only (never `true`): the address that many proxies away is the client.
    app.set('trust proxy', limits.trustProxyHops);
  }

  const gate = new GenerationGate(limits.maxConcurrentGenerations);
  const budget = new GenerationBudget(limits.rateAggregate, limits.rateWindowMs);
  const deps = { guards: createGenerationGuards(limits), runtime: { gate, budget, limits } };

  registerPedagogyRoutes(app, deps);
  registerQuizRoutes(app, deps);

  // Unknown API paths and methods get a JSON 404 instead of the SPA page.
  app.use('/api', apiNotFound);
  app.use('/api', apiErrorHandler);

  return { app, limits, gate, budget };
}

const instance = createApp();
const app = instance.app;
const serverLimits = instance.limits;

export { app, serverLimits };
