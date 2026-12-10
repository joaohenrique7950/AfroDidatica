import type { BibliographyEntry, HistoricalPoint, PrimaryDocument } from '../../src/types';
import { defaultHistoricalPoints } from '../../src/data/defaultDataset';
import { polarisHistoricalPoints } from '../../src/data/polarisPoints';

// Read-only index over the datasets bundled with the application. Generation endpoints
// receive identifiers and resolve the historical context here, so a client cannot replace
// the canonical description, documents or bibliography with text of its own.
//
// Inclusion in a dataset is not evidence of historical validity: the curated set is an
// editorial selection and the Polaris set is an automated extraction. Prompts label them
// as such. The data files are imported, never modified.

export type DatasetId = 'curated' | 'polaris';

export interface CorpusEntry {
  dataset: DatasetId;
  point: HistoricalPoint;
}

export const CORPUS_LANGUAGES = ['pt', 'en', 'fr', 'es'] as const;
export type CorpusLanguage = (typeof CORPUS_LANGUAGES)[number];

function buildIndex(): ReadonlyMap<string, CorpusEntry> {
  const index = new Map<string, CorpusEntry>();
  const sources: [DatasetId, HistoricalPoint[]][] = [
    ['curated', defaultHistoricalPoints],
    ['polaris', polarisHistoricalPoints]
  ];
  for (const [dataset, points] of sources) {
    for (const point of points) {
      if (index.has(point.id)) {
        throw new Error(`Duplicate historical point id in bundled datasets: ${point.id}`);
      }
      index.set(point.id, { dataset, point });
    }
  }
  return index;
}

const INDEX = buildIndex();

export function corpusSize(): number {
  return INDEX.size;
}

export function findPoint(pointId: string): CorpusEntry | undefined {
  return INDEX.get(pointId);
}

export function findDocument(point: HistoricalPoint, documentId: string): PrimaryDocument | undefined {
  return (point.primaryDocuments ?? []).find((doc) => doc.id === documentId);
}

export function findBibliography(point: HistoricalPoint, index: number): BibliographyEntry | undefined {
  const entries = point.bibliography ?? [];
  return Number.isInteger(index) && index >= 0 && index < entries.length ? entries[index] : undefined;
}

/** Localised corpus text: requested language, then Portuguese (the reference language). */
export function localized(record: Record<string, string> | undefined, language: CorpusLanguage): string {
  if (!record) return '';
  return record[language] || record.pt || '';
}
