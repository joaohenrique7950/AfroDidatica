import type { Express } from 'express';
import type { GenerationGuards } from '../http/guards';
import { logApiError, sendApiError, toApiError } from '../http/errors';
import { logApiEvent } from '../http/log';
import type { GenerationRuntime, GenerationRequestContext } from '../services/pedagogy.service';

export interface GenerationRouteDeps {
  guards: GenerationGuards;
  runtime: GenerationRuntime;
}

/**
 * Registers a POST generation endpoint. Order: per-client HTTP quota and Content-Type check
 * (no body read yet), bounded JSON parsing, validation, context resolution, then admission
 * (concurrency slot + generation budget) and the model call. Every failure is answered
 * through the central error mapping.
 *
 * When the client closes the connection before the response is sent, the model call is
 * aborted (the provider may still finish and bill it; its budget unit stays consumed) and
 * nothing is written to the closed connection.
 */
export function registerGenerationEndpoint<Req, Res>(
  app: Express,
  path: string,
  deps: GenerationRouteDeps,
  parse: (body: unknown) => Req,
  generate: (request: Req, runtime: GenerationRuntime, context: GenerationRequestContext) => Promise<Res>
): void {
  const { guards, runtime } = deps;
  app.post(path, guards.perClient, guards.requireJson, guards.jsonBody, async (req, res) => {
    const startedAt = Date.now();
    const clientGone = new AbortController();
    const onClose = () => {
      if (!res.writableFinished) clientGone.abort();
    };
    res.once('close', onClose);
    try {
      const request = parse(req.body);
      const result = await generate(request, runtime, { clientSignal: clientGone.signal });
      if (clientGone.signal.aborted || res.destroyed) {
        logApiEvent('api_error', { route: path, status: 499, code: 'client_closed', reason: 'client_closed', providerStatus: null, ms: Date.now() - startedAt });
        return;
      }
      logApiEvent('generation_ok', { route: path, status: 200, ms: Date.now() - startedAt });
      res.json(result);
    } catch (err) {
      const apiError = toApiError(err);
      logApiError(path, apiError, startedAt);
      if (clientGone.signal.aborted || res.destroyed) return;
      sendApiError(res, apiError);
    } finally {
      res.off('close', onClose);
    }
  });
}
