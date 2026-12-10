import { z } from 'zod';
import { ApiError, PUBLIC_MESSAGES, type FieldIssue } from '../http/errors';
import { GENERATION_LANGUAGES, isGenerationLanguage } from '../utils/language';
import { CORPUS_LANGUAGES } from '../corpus/registry';

// Request contracts of the generation endpoints. Validation is deterministic and runs
// before any model call. Values are never coerced: a number where a string is expected
// (or an object where a number is expected) is rejected, not converted. Unknown fields
// are rejected, so a client cannot send replacement context the server would ignore
// silently. `null` is accepted for optional fields and means "absent".

export const PEDAGOGICAL_FORMATS = ['lesson_plan', 'activity', 'didactic_sequence'] as const;
export type PedagogicalFormat = (typeof PEDAGOGICAL_FORMATS)[number];

export const GRADE_LEVELS = ['primary', 'middle', 'high', 'university'] as const;
export type GradeLevel = (typeof GRADE_LEVELS)[number];

export const FOCUS_TOPICS = ['social_scale', 'administration', 'writing_sources', 'religions', 'trade_networks', 'gender_history'] as const;
export type FocusTopic = (typeof FOCUS_TOPICS)[number];

/** Duration bounds per unit. A lesson plan or activity is measured in minutes, a sequence in lessons. */
export const DURATION_RULES = {
  lesson_plan: { unit: 'minutes', min: 5, max: 480 },
  activity: { unit: 'minutes', min: 5, max: 480 },
  didactic_sequence: { unit: 'lessons', min: 1, max: 12 }
} as const;

export const TEXT_LIMITS = {
  pointId: 80,
  documentId: 80,
  curriculum: 300,
  maxBibliographyIndex: 99
} as const;

// Control characters other than tab, line feed and carriage return.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

const identifier = (max: number) =>
  z.string().min(1).max(max).refine((value) => !CONTROL_CHARS.test(value), { message: 'control_characters' });

const optional = <T extends z.ZodType>(schema: T) => schema.nullish().transform((value) => value ?? undefined);

const focusTopics = z
  .array(z.enum(FOCUS_TOPICS))
  .max(FOCUS_TOPICS.length)
  .refine((topics) => new Set(topics).size === topics.length, { message: 'duplicate_items' });

const common = {
  language: z.enum(GENERATION_LANGUAGES),
  sourceLanguage: optional(z.enum(CORPUS_LANGUAGES)),
  pointId: identifier(TEXT_LIMITS.pointId),
  documentId: optional(identifier(TEXT_LIMITS.documentId)),
  gradeLevel: z.enum(GRADE_LEVELS),
  onboardingFocus: optional(focusTopics)
};

export const pedagogyRequestSchema = z.strictObject({
  ...common,
  format: z.enum(PEDAGOGICAL_FORMATS),
  duration: z.strictObject({
    value: z.int(),
    unit: z.enum(['minutes', 'lessons'])
  }),
  curriculum: optional(
    z
      .string()
      .max(TEXT_LIMITS.curriculum)
      .refine((value) => !CONTROL_CHARS.test(value), { message: 'control_characters' })
  ),
  bibliographyIndex: optional(z.int().min(0).max(TEXT_LIMITS.maxBibliographyIndex))
});

export const quizRequestSchema = z.strictObject(common);

export type PedagogyRequest = z.infer<typeof pedagogyRequestSchema>;
export type QuizRequest = z.infer<typeof quizRequestSchema>;

export const PEDAGOGY_REQUIRED = ['language', 'pointId', 'format', 'duration', 'gradeLevel'] as const;
export const QUIZ_REQUIRED = ['language', 'pointId', 'gradeLevel'] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMissing(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

function toFieldIssues(error: z.ZodError): FieldIssue[] {
  const fields: FieldIssue[] = [];
  for (const issue of error.issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) fields.push({ field: key.slice(0, 64), issue: 'unknown_field' });
      continue;
    }
    const field = issue.path.map(String).join('.') || '(body)';
    const detail = issue.code === 'custom' ? issue.message : issue.code;
    fields.push({ field: field.slice(0, 64), issue: detail });
  }
  return fields.slice(0, 20);
}

function parseWith<T>(schema: z.ZodType<T>, required: readonly string[], body: unknown): T {
  if (!isPlainObject(body)) {
    throw new ApiError(400, 'invalid_request', PUBLIC_MESSAGES.notJsonObject);
  }
  const missing = required.filter((key) => isMissing(body[key]));
  if (missing.length > 0) {
    throw new ApiError(400, 'missing_parameters', `Missing required parameters (${required.join(', ')}).`, {
      fields: missing.map((field) => ({ field, issue: 'missing' }))
    });
  }
  if (!isGenerationLanguage(body.language)) {
    throw new ApiError(400, 'invalid_language', 'Invalid language code.', { fields: [{ field: 'language', issue: 'unsupported' }] });
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError(400, 'invalid_request', 'Invalid request parameters.', { fields: toFieldIssues(result.error) });
  }
  return result.data;
}

export function parsePedagogyRequest(body: unknown): PedagogyRequest {
  const request = parseWith(pedagogyRequestSchema, PEDAGOGY_REQUIRED, body);
  const rule = DURATION_RULES[request.format];
  const fields: FieldIssue[] = [];
  if (request.duration.unit !== rule.unit) {
    fields.push({ field: 'duration.unit', issue: `expected_${rule.unit}_for_${request.format}` });
  } else if (request.duration.value < rule.min || request.duration.value > rule.max) {
    fields.push({ field: 'duration.value', issue: `out_of_range_${rule.min}_${rule.max}` });
  }
  if (fields.length > 0) {
    throw new ApiError(400, 'invalid_request', 'Invalid request parameters.', { fields });
  }
  return request;
}

export function parseQuizRequest(body: unknown): QuizRequest {
  return parseWith(quizRequestSchema, QUIZ_REQUIRED, body);
}
