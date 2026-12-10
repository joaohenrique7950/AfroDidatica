import { GEMINI_MODEL, callModel, getGeminiClient } from './gemini.service';
import { resolveContext } from './context.service';
import { buildPedagogyPrompt, pedagogyTitle } from '../prompts/pedagogy.prompt';
import { buildDataBlock, pointDisplayName } from '../prompts/context';
import { languageNameFor } from '../utils/language';
import { ApiError, PUBLIC_MESSAGES } from '../http/errors';
import { runGeneration, type GenerationBudget, type GenerationGate } from '../http/guards';
import type { ServerLimits } from '../config';
import type { PedagogyRequest } from '../validation/requests';

export interface PedagogyResult {
  title: string;
  /** Markdown text written by the model. Untrusted: clients must render it as text. */
  text: string;
  /** Same Markdown text, kept under its historical name for the frontend. It is not HTML. */
  htmlContent: string;
}

export interface GenerationRuntime {
  gate: GenerationGate;
  budget: GenerationBudget;
  limits: ServerLimits;
}

/** Per-request context: the signal fires when the client disconnects before the response. */
export interface GenerationRequestContext {
  clientSignal?: AbortSignal;
}

// Server-side grounded Gemini generation of pedagogical material, for a validated request.
export async function generatePedagogy(request: PedagogyRequest, runtime: GenerationRuntime, context: GenerationRequestContext = {}): Promise<PedagogyResult> {
  const selection = resolveContext(request);
  const languageName = languageNameFor(request.language);

  const { systemInstruction, prompt } = buildPedagogyPrompt({
    language: request.language,
    languageName,
    format: request.format,
    gradeLevel: request.gradeLevel,
    duration: request.duration,
    dataBlock: buildDataBlock(selection),
    hasDocument: selection.document !== undefined,
    hasBibliography: selection.bibliography !== undefined,
    hasFocusTopics: (selection.focusTopics?.length ?? 0) > 0,
    hasCurriculumNote: (selection.curriculumNote?.trim() ?? '') !== ''
  });

  // Missing credentials are reported before admission: no slot or budget unit is taken.
  const ai = getGeminiClient();

  // callModel accepts only a complete generation (finishReason STOP); see gemini.service.ts.
  const aiTextOutput = await runGeneration(
    { gate: runtime.gate, budget: runtime.budget, timeoutMs: runtime.limits.generationTimeoutMs, clientSignal: context.clientSignal },
    (abortSignal) =>
      callModel(ai, {
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          temperature: 0.2, // low temperature for robust, structured, non-hallucinated pedagogical content
          maxOutputTokens: runtime.limits.pedagogyMaxOutputTokens,
          abortSignal
        }
      })
  );

  if (aiTextOutput.trim() === '') {
    throw new ApiError(502, 'invalid_provider_response', PUBLIC_MESSAGES.invalidProviderResponse, { logReason: 'empty_output' });
  }
  if (aiTextOutput.length > runtime.limits.pedagogyMaxResponseChars) {
    throw new ApiError(502, 'invalid_provider_response', PUBLIC_MESSAGES.invalidProviderResponse, { logReason: 'output_too_long' });
  }

  const title = pedagogyTitle(request.language, selection.sourceLanguage, request.format, pointDisplayName(selection.entry, selection.sourceLanguage));

  return {
    title,
    text: aiTextOutput,
    htmlContent: aiTextOutput
  };
}
