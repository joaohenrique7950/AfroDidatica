import { GoogleGenAI, type GenerateContentParameters } from '@google/genai';
import { ApiError, PUBLIC_MESSAGES } from '../http/errors';
import { errorKind } from '../http/log';

// Model used by every generation endpoint. Model, temperature, token ceiling and system
// instruction are chosen by the server only; no request field can set them, and the model
// is given no tools.
export const GEMINI_MODEL = 'gemini-3.5-flash';

// Minimal interface representing the Gemini models client capability for testing.
// The response is read defensively (see assessCompletion): test clients must return the
// same shape as the API, with candidates and finishReason.
export interface GeminiModelClient {
  models: {
    generateContent: (params: GenerateContentParameters) => Promise<unknown>;
  };
}

// Helper function for lazy initialization of GoogleGenAI to prevent crashing at startup if the key is missing.
// This module holds the only client instance of the server.
//
// Retries: the SDK retries only when httpOptions.retryOptions is set. It is deliberately
// left unset, so each request makes at most one provider call (pinned by a test).
let aiClient: GoogleGenAI | GeminiModelClient | null = null;

export function __setAiClientForTesting(client: GeminiModelClient | null) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Test client injection is prohibited in production.');
  }
  aiClient = client;
}

/** Returns the shared client. Without GEMINI_API_KEY the endpoints answer 503; startup is unaffected. */
export function getGeminiClient(): GoogleGenAI | GeminiModelClient {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      throw new ApiError(503, 'generation_unavailable', PUBLIC_MESSAGES.unavailable, { logReason: 'missing_api_key' });
    }
    aiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiClient;
}

// ---- Completion policy -------------------------------------------------------------------
//
// A response is accepted only when the generation is complete: exactly one candidate whose
// finishReason is STOP, no prompt block, only text parts (thought parts are skipped, as the
// SDK's `text` getter does), and some text. Anything else, including a missing or unknown
// finishReason, is rejected with 502 and never relayed. MAX_TOKENS (output cut at the token
// ceiling), SAFETY, RECITATION, LANGUAGE, BLOCKLIST, PROHIBITED_CONTENT, SPII, OTHER and
// FINISH_REASON_UNSPECIFIED all mean the text is partial or withheld. There is no automatic
// regeneration.

// FinishReason values of @google/genai 2.6.0, used only to keep log values bounded.
const KNOWN_FINISH_REASONS = new Set([
  'FINISH_REASON_UNSPECIFIED', 'STOP', 'MAX_TOKENS', 'SAFETY', 'RECITATION', 'LANGUAGE', 'OTHER',
  'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'MALFORMED_FUNCTION_CALL', 'IMAGE_SAFETY',
  'UNEXPECTED_TOOL_CALL', 'IMAGE_PROHIBITED_CONTENT', 'NO_IMAGE', 'IMAGE_RECITATION', 'IMAGE_OTHER'
]);

export type CompletionAssessment =
  | { complete: true; text: string }
  | { complete: false; reason: string };

const TEXT_PART_KEYS = new Set(['text', 'thought', 'thoughtSignature']);

/** Decides whether a provider response is a complete generation, and extracts its text. */
export function assessCompletion(response: unknown): CompletionAssessment {
  const r = (response && typeof response === 'object' ? response : {}) as {
    candidates?: unknown;
    promptFeedback?: { blockReason?: unknown };
  };
  if (r.promptFeedback && r.promptFeedback.blockReason !== undefined && r.promptFeedback.blockReason !== null) {
    return { complete: false, reason: 'prompt_blocked' };
  }
  if (!Array.isArray(r.candidates) || r.candidates.length === 0) return { complete: false, reason: 'no_candidate' };
  if (r.candidates.length > 1) return { complete: false, reason: 'multiple_candidates' };
  const candidate = (r.candidates[0] && typeof r.candidates[0] === 'object' ? r.candidates[0] : {}) as {
    finishReason?: unknown;
    content?: { parts?: unknown };
  };
  const finish = candidate.finishReason;
  if (finish === undefined || finish === null) return { complete: false, reason: 'finish_missing' };
  if (finish !== 'STOP') {
    const label = typeof finish === 'string' && KNOWN_FINISH_REASONS.has(finish) ? finish.toLowerCase() : 'unrecognized';
    return { complete: false, reason: `finish_${label}` };
  }
  const parts = candidate.content?.parts;
  if (!Array.isArray(parts)) return { complete: false, reason: 'empty_output' };
  let text = '';
  let anyText = false;
  for (const part of parts) {
    if (!part || typeof part !== 'object') return { complete: false, reason: 'unexpected_part' };
    for (const [key, value] of Object.entries(part)) {
      if (!TEXT_PART_KEYS.has(key) && value !== undefined && value !== null) return { complete: false, reason: 'non_text_part' };
    }
    const p = part as { text?: unknown; thought?: unknown };
    if (typeof p.text !== 'string' || p.thought === true) continue;
    anyText = true;
    text += p.text;
  }
  if (!anyText || text.trim() === '') return { complete: false, reason: 'empty_output' };
  return { complete: true, text };
}

/**
 * One model call. Returns the text of a complete generation only (assessCompletion).
 * Provider failures are converted to safe API errors: the provider's
 * message is never forwarded (it can echo request content); only its HTTP status is kept
 * for the log. Rate-limit or overload answers from the provider become 503.
 */
export async function callModel(client: GoogleGenAI | GeminiModelClient, params: GenerateContentParameters): Promise<string> {
  let response: unknown;
  try {
    response = await client.models.generateContent(params);
  } catch (err) {
    if (params.config?.abortSignal?.aborted) throw err; // reported as a timeout by runGeneration
    const status = typeof (err as { status?: unknown })?.status === 'number' ? (err as { status: number }).status : undefined;
    if (status === 429 || status === 503) {
      throw new ApiError(503, 'generation_unavailable', PUBLIC_MESSAGES.unavailable, {
        retryAfterSeconds: 30,
        logReason: `provider_${status}`,
        providerStatus: status
      });
    }
    throw new ApiError(502, 'provider_error', PUBLIC_MESSAGES.providerError, {
      logReason: errorKind(err),
      providerStatus: status
    });
  }
  const assessment = assessCompletion(response);
  if ('reason' in assessment) {
    const message = assessment.reason === 'empty_output' ? PUBLIC_MESSAGES.invalidProviderResponse : PUBLIC_MESSAGES.incompleteGeneration;
    throw new ApiError(502, 'invalid_provider_response', message, { logReason: assessment.reason });
  }
  return assessment.text;
}
