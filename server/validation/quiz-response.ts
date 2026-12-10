import { z } from 'zod';
import { ApiError, PUBLIC_MESSAGES } from '../http/errors';

// Contract of the quiz returned to the client. The model is asked for this shape through a
// response schema, but its output is untrusted: it is checked here and rejected (502) when
// it does not conform. It is never repaired, padded or truncated, and never retried.

export const QUIZ_LIMITS = {
  questions: 3,
  options: 4,
  questionChars: 500,
  optionChars: 200,
  explanationChars: 1500
} as const;

/**
 * Comparison key for emptiness and duplicate checks only; the text sent to the client is
 * never altered. Steps, each justified for comparing quiz text:
 *  - NFKC: canonical and compatibility equivalents compare equal (NFC vs NFD "Méroé",
 *    fullwidth "Ａｘｕｍ" vs "Axum"). Diacritics are kept: "Meroe" and "Méroé" stay distinct.
 *  - remove \p{Cf} (zero-width space/joiners, bidi marks, soft hyphen, BOM): invisible
 *    format characters must not make two options look different or a blank option non-empty.
 *  - collapse Unicode whitespace (\s with the u flag covers NBSP and other spaces) and trim.
 *  - lowercase (locale-independent), as before.
 * This proves textual distinctness only, not semantic diversity or historical accuracy.
 */
export const comparisonKey = (value: string) =>
  value.normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/\s+/gu, ' ').trim().toLowerCase();

const nonBlank = (max: number) =>
  z
    .string()
    .max(max)
    .refine((value) => comparisonKey(value).length > 0, { message: 'blank' });

const distinct = (values: string[]) => new Set(values.map(comparisonKey)).size === values.length;

const quizQuestion = z.strictObject({
  question: nonBlank(QUIZ_LIMITS.questionChars),
  options: z
    .array(nonBlank(QUIZ_LIMITS.optionChars))
    .length(QUIZ_LIMITS.options)
    .refine(distinct, { message: 'duplicate_options' }),
  answerIndex: z.int().min(0).max(QUIZ_LIMITS.options - 1),
  explanation: nonBlank(QUIZ_LIMITS.explanationChars)
});

export const quizResponseContract = z
  .array(quizQuestion)
  .length(QUIZ_LIMITS.questions)
  .refine((questions) => distinct(questions.map((q) => q.question)), { message: 'duplicate_questions' });

export type QuizQuestion = z.infer<typeof quizQuestion>;

function invalid(reason: string): ApiError {
  return new ApiError(502, 'invalid_provider_response', PUBLIC_MESSAGES.invalidProviderResponse, { logReason: reason });
}

/** Parses and validates the raw model text. Throws a 502 ApiError when it does not conform. */
export function parseQuizOutput(text: string | null | undefined): QuizQuestion[] {
  if (typeof text !== 'string' || text.trim() === '') throw invalid('empty_output');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw invalid('invalid_json_output');
  }
  const result = quizResponseContract.safeParse(parsed);
  if (!result.success) throw invalid('quiz_contract_violation');
  return result.data;
}
