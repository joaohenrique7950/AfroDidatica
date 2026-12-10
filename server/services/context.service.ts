import { ApiError } from '../http/errors';
import { findBibliography, findDocument, findPoint, type CorpusLanguage } from '../corpus/registry';
import type { ContextSelection } from '../prompts/context';
import type { GenerationLanguage } from '../utils/language';
import type { FocusTopic } from '../validation/requests';

export interface ContextRequest {
  language: GenerationLanguage;
  sourceLanguage?: CorpusLanguage;
  pointId: string;
  documentId?: string;
  bibliographyIndex?: number;
  onboardingFocus?: FocusTopic[];
  curriculum?: string;
}

/**
 * Language of the corpus text placed in the prompt: the one the client declares (its
 * interface language), else the output language when the corpus has it, else English
 * (the interface language used for every other output language).
 */
export function resolveSourceLanguage(request: Pick<ContextRequest, 'language' | 'sourceLanguage'>): CorpusLanguage {
  if (request.sourceLanguage) return request.sourceLanguage;
  const lang = request.language;
  return lang === 'pt' || lang === 'en' || lang === 'fr' || lang === 'es' ? lang : 'en';
}

/** Resolves identifiers against the bundled datasets. Unknown or unrelated ids are rejected. */
export function resolveContext(request: ContextRequest): ContextSelection {
  const entry = findPoint(request.pointId);
  if (!entry) {
    throw new ApiError(400, 'unknown_point', 'Unknown historical point.', { fields: [{ field: 'pointId', issue: 'not_found' }] });
  }
  const selection: ContextSelection = {
    entry,
    sourceLanguage: resolveSourceLanguage(request),
    focusTopics: request.onboardingFocus,
    curriculumNote: request.curriculum
  };
  if (request.documentId !== undefined) {
    selection.document = findDocument(entry.point, request.documentId);
    if (!selection.document) {
      throw new ApiError(400, 'invalid_request', 'Invalid request parameters.', {
        fields: [{ field: 'documentId', issue: 'not_in_point' }]
      });
    }
  }
  if (request.bibliographyIndex !== undefined) {
    selection.bibliography = findBibliography(entry.point, request.bibliographyIndex);
    if (!selection.bibliography) {
      throw new ApiError(400, 'invalid_request', 'Invalid request parameters.', {
        fields: [{ field: 'bibliographyIndex', issue: 'not_in_point' }]
      });
    }
  }
  return selection;
}
