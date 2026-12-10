import type { Express } from 'express';
import { generatePedagogy } from '../services/pedagogy.service';
import { parsePedagogyRequest } from '../validation/requests';
import { registerGenerationEndpoint, type GenerationRouteDeps } from './generation';

export const PEDAGOGY_PATH = '/api/gemini/generate-pedagogy';

// REST Endpoint: Server-side grounded Gemini generation of pedagogical material.
// Request contract: validation/requests.ts (pedagogyRequestSchema).
export function registerPedagogyRoutes(app: Express, deps: GenerationRouteDeps): void {
  registerGenerationEndpoint(app, PEDAGOGY_PATH, deps, parsePedagogyRequest, generatePedagogy);
}
