import type { ErrorRequestHandler, RequestHandler, Response } from 'express';
import { errorKind, logApiEvent } from './log';

// Every API error leaves the server through this module. The response body is
// { error, code } (plus `fields` for validation errors): `error` is a fixed, human-readable
// sentence kept for the existing frontend, `code` is stable for programmatic use. No error
// message from a thrown value, stack trace, path, prompt or provider output is ever sent.

export type ApiErrorCode =
  | 'invalid_json'
  | 'invalid_request'
  | 'missing_parameters'
  | 'invalid_language'
  | 'unknown_point'
  | 'payload_too_large'
  | 'unsupported_media_type'
  | 'not_found'
  | 'rate_limited'
  | 'generation_budget_exhausted'
  | 'capacity_exceeded'
  | 'generation_unavailable'
  | 'provider_error'
  | 'invalid_provider_response'
  | 'generation_timeout'
  | 'client_closed'
  | 'internal_error';

export interface FieldIssue {
  field: string;
  issue: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    readonly publicMessage: string,
    readonly options: { fields?: FieldIssue[]; retryAfterSeconds?: number; logReason?: string; providerStatus?: number } = {}
  ) {
    super(publicMessage);
    this.name = 'ApiError';
  }
}

export const PUBLIC_MESSAGES = {
  invalidJson: 'Bad Request: the request body is not valid JSON.',
  notJsonObject: 'The request body must be a JSON object.',
  payloadTooLarge: 'The request body is too large.',
  unsupportedMediaType: 'Content-Type must be application/json.',
  notFound: 'Not found.',
  rateLimited: 'Too many generation requests. Please wait before trying again.',
  generationBudgetExhausted: 'The generation service has reached its usage limit for now. Please try again later.',
  capacityExceeded: 'The generation service is busy. Please try again in a moment.',
  unavailable: 'The generation service is temporarily unavailable.',
  providerError: 'The generation service failed to produce a response.',
  invalidProviderResponse: 'The generation service returned an invalid response.',
  incompleteGeneration: 'The generation service did not complete the material. Please try again.',
  bodyNotDecodable: 'Bad Request: the request body could not be decoded.',
  /** Logged only: the client closed the connection, so nothing can be sent. */
  clientClosed: 'Client closed the request.',
  timeout: 'The generation took too long and was cancelled.',
  internal: 'Internal server error.'
} as const;

export function sendApiError(res: Response, error: ApiError): void {
  if (error.options.retryAfterSeconds !== undefined) {
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil(error.options.retryAfterSeconds))));
  }
  const body: { error: string; code: ApiErrorCode; fields?: FieldIssue[] } = {
    error: error.publicMessage,
    code: error.code
  };
  if (error.options.fields && error.options.fields.length > 0) body.fields = error.options.fields;
  res.status(error.status).json(body);
}

/** Maps errors raised by Express' body parser (they carry `type` and `status`). */
function fromBodyParser(err: unknown): ApiError | null {
  if (!err || typeof err !== 'object') return null;
  const type = (err as { type?: unknown }).type;
  switch (type) {
    case 'entity.parse.failed':
      return new ApiError(400, 'invalid_json', PUBLIC_MESSAGES.invalidJson);
    case 'entity.too.large':
      return new ApiError(413, 'payload_too_large', PUBLIC_MESSAGES.payloadTooLarge);
    case 'encoding.unsupported':
    case 'charset.unsupported':
      return new ApiError(415, 'unsupported_media_type', PUBLIC_MESSAGES.unsupportedMediaType);
    case 'request.size.invalid':
    case 'request.aborted':
    case 'entity.verify.failed':
    case 'stream.encoding.set':
    case 'stream.not.readable':
    case 'parameters.too.many':
      return new ApiError(400, 'invalid_request', 'Bad Request: the request body could not be read.');
    default:
      return null;
  }
}

/** Normalises anything thrown (including null/undefined) into a safe ApiError. */
export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const parserError = fromBodyParser(err);
  if (parserError) return parserError;
  return new ApiError(500, 'internal_error', PUBLIC_MESSAGES.internal, { logReason: errorKind(err) });
}

export function logApiError(route: string, error: ApiError, startedAt?: number): void {
  logApiEvent('api_error', {
    route,
    status: error.status,
    code: error.code,
    reason: error.options.logReason ?? null,
    providerStatus: error.options.providerStatus ?? null,
    ms: startedAt === undefined ? null : Date.now() - startedAt
  });
}

/** JSON 404 for unknown /api paths and methods, so they never fall through to the SPA. */
export const apiNotFound: RequestHandler = (_req, res) => {
  sendApiError(res, new ApiError(404, 'not_found', PUBLIC_MESSAGES.notFound));
};

/**
 * A compressed body that cannot be decompressed (corrupt data, trailing bytes after the
 * stream) reaches the error handler as the zlib error wrapped by body-parser: it carries a
 * zlib code and no body-parser `type`. It is the client's fault: 400, never 500.
 */
function fromBodyDecoding(err: unknown): ApiError | null {
  if (!err || typeof err !== 'object') return null;
  const code = (err as { code?: unknown }).code;
  if (typeof code === 'string' && /^Z_[A-Z_]+$/.test(code)) {
    return new ApiError(400, 'invalid_request', PUBLIC_MESSAGES.bodyNotDecodable, { logReason: 'body_decode_failed' });
  }
  return null;
}

/** Final error handler for the API routes (body-parser failures and anything uncaught). */
export const apiErrorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const apiError = fromBodyDecoding(err) ?? toApiError(err);
  logApiError(`${req.baseUrl}${req.path}`, apiError);
  sendApiError(res, apiError);
};
