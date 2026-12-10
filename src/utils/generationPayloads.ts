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

/** Returns null when the duration field does not hold a positive whole number. */
export function buildPedagogyPayload(input: PedagogyPayloadInput) {
  const durationValue = Number(input.duration);
  if (!Number.isInteger(durationValue) || durationValue <= 0) return null;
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
