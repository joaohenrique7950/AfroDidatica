import type { HistoricalPoint, Language, PedagogicalFormat } from '../types';

// Request bodies sent to the generation endpoints. The server resolves the historical
// context (description, documents, bibliography) from the identifiers; only the teacher's
// curriculum note travels as free text. Kept as pure functions so the payloads can be
// checked against the server contract in tests.

export interface PedagogyPayloadInput {
  outputLanguage: Language;
  uiLanguage: Language;
  point: HistoricalPoint;
  format: PedagogicalFormat;
  /** Raw value of the duration field (minutes, or lessons for a didactic sequence). */
  duration: string;
  gradeLevel: 'primary' | 'middle' | 'high' | 'university';
  curriculum: string;
  selectedDocId: string | null;
  /** Selection key used by the details panel: `${author}_${index}`. */
  selectedBibId: string | null;
  focusTopics: string[];
}

/**
 * Bounds accepted by the server for each format (copy of DURATION_RULES and
 * TEXT_LIMITS.curriculum in server/validation/requests.ts; parity is checked in tests).
 * The server stays the authority: these only stop a request the server would refuse.
 */
export const PEDAGOGY_DURATION_LIMITS: Record<PedagogicalFormat, { unit: 'minutes' | 'lessons'; min: number; max: number }> = {
  lesson_plan: { unit: 'minutes', min: 5, max: 480 },
  activity: { unit: 'minutes', min: 5, max: 480 },
  didactic_sequence: { unit: 'lessons', min: 1, max: 12 }
};
export const PEDAGOGY_CURRICULUM_MAX = 300;

export type PedagogyFieldError =
  | { field: 'duration'; unit: 'minutes' | 'lessons'; min: number; max: number }
  | { field: 'curriculum'; max: number };

/** Checks the fields the teacher types. Returns the first invalid field, or null when both are valid. */
export function validatePedagogyFields(input: { format: PedagogicalFormat; duration: string; curriculum: string }): PedagogyFieldError | null {
  const limits = PEDAGOGY_DURATION_LIMITS[input.format];
  const raw = input.duration.trim();
  const value = Number(raw);
  if (raw === '' || !Number.isInteger(value) || value < limits.min || value > limits.max) {
    return { field: 'duration', unit: limits.unit, min: limits.min, max: limits.max };
  }
  if (input.curriculum.trim().length > PEDAGOGY_CURRICULUM_MAX) {
    return { field: 'curriculum', max: PEDAGOGY_CURRICULUM_MAX };
  }
  return null;
}

/** Message shown next to the invalid field, in the interface language (English fallback). */
export function pedagogyFieldErrorMessage(error: PedagogyFieldError, language: Language): string {
  if (error.field === 'duration') {
    const { min, max } = error;
    const messages: Record<string, string> = error.unit === 'lessons'
      ? {
          pt: `Informe um número inteiro de aulas entre ${min} e ${max}.`,
          en: `Enter a whole number of lessons between ${min} and ${max}.`,
          fr: `Indiquez un nombre entier de séances entre ${min} et ${max}.`,
          es: `Indique un número entero de clases entre ${min} y ${max}.`
        }
      : {
          pt: `Informe a duração em minutos, um número inteiro entre ${min} e ${max}.`,
          en: `Enter the duration in minutes, a whole number between ${min} and ${max}.`,
          fr: `Indiquez la durée en minutes, un nombre entier entre ${min} et ${max}.`,
          es: `Indique la duración en minutos, un número entero entre ${min} y ${max}.`
        };
    return messages[language] ?? messages.en;
  }
  const messages: Record<string, string> = {
    pt: `O alinhamento curricular aceita até ${error.max} caracteres.`,
    en: `The curriculum alignment accepts up to ${error.max} characters.`,
    fr: `L'alignement curriculaire accepte au maximum ${error.max} caractères.`,
    es: `La alineación curricular admite hasta ${error.max} caracteres.`
  };
  return messages[language] ?? messages.en;
}

/** Returns null when a field holds a value the server would refuse (see validatePedagogyFields). */
export function buildPedagogyPayload(input: PedagogyPayloadInput) {
  if (validatePedagogyFields(input)) return null;
  const durationValue = Number(input.duration.trim());
  const bibliographyIndex = input.point.bibliography?.findIndex((b, i) => `${b.author}_${i}` === input.selectedBibId) ?? -1;
  return {
    language: input.outputLanguage,
    sourceLanguage: input.uiLanguage,
    pointId: input.point.id,
    format: input.format,
    duration: { value: durationValue, unit: input.format === 'didactic_sequence' ? 'lessons' : 'minutes' },
    gradeLevel: input.gradeLevel,
    curriculum: input.curriculum.trim() || null,
    documentId: input.point.primaryDocuments?.some((d) => d.id === input.selectedDocId) ? input.selectedDocId : null,
    bibliographyIndex: bibliographyIndex >= 0 ? bibliographyIndex : null,
    onboardingFocus: input.focusTopics
  };
}

export function buildQuizPayload(input: { outputLanguage: Language; uiLanguage: Language; point: HistoricalPoint; onboardingFocus: string[] }) {
  return {
    language: input.outputLanguage,
    sourceLanguage: input.uiLanguage,
    pointId: input.point.id,
    documentId: input.point.primaryDocuments?.[0]?.id ?? null,
    gradeLevel: 'high' as const,
    onboardingFocus: input.onboardingFocus
  };
}

/** Default duration of each format: minutes for a lesson or activity, lessons for a sequence. */
export function defaultDurationFor(format: PedagogicalFormat): string {
  return format === 'didactic_sequence' ? '3' : '50';
}
