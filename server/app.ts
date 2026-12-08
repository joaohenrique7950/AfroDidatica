import express from 'express';
import './config';
import { registerPedagogyRoutes } from './routes/pedagogy.routes';
import { registerQuizRoutes } from './routes/quiz.routes';

// Express application: middleware and API routes only. Static assets, the Vite dev
// middleware and the SPA fallback are attached later by setupServer() (bootstrap.ts),
// so the API routes are always registered before the fallback.
const app = express();

app.use(express.json());

registerPedagogyRoutes(app);
registerQuizRoutes(app);

export { app };
