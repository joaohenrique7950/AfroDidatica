import type { Express } from 'express';
import { generateQuiz } from '../services/quiz.service';
import { parseQuizRequest } from '../validation/requests';
import { registerGenerationEndpoint, type GenerationRouteDeps } from './generation';

export const QUIZ_PATH = '/api/gemini/generate-quiz';

// REST Endpoint: Server-side quiz generator using JSON schema.
// Request contract: validation/requests.ts (quizRequestSchema); response contract:
// validation/quiz-response.ts.
export function registerQuizRoutes(app: Express, deps: GenerationRouteDeps): void {
  registerGenerationEndpoint(app, QUIZ_PATH, deps, parseQuizRequest, generateQuiz);
}
