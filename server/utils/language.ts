// Output languages accepted by the generators. The list mirrors the language picker of the
// interface (WORLD_LANGUAGES in src/utils/translator.ts); a test keeps both in sync.
// pt/en/fr/es also have localised corpus text and templates; for the other languages the
// model writes from the same context and translates the section headings.
export const GENERATION_LANGUAGES = [
  'pt', 'en', 'es', 'fr', 'it', 'de', 'sw', 'yo', 'zu', 'am', 'ar', 'hi', 'bn', 'zh-CN', 'ja', 'ko', 'vi', 'id'
] as const;

export type GenerationLanguage = (typeof GENERATION_LANGUAGES)[number];

export function isGenerationLanguage(language: unknown): language is GenerationLanguage {
  return typeof language === 'string' && (GENERATION_LANGUAGES as readonly string[]).includes(language);
}

// Resolve a language code (e.g. "sw", "zh-CN") to its English name for the model prompt.
export function languageNameFor(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || 'English';
  } catch {
    return 'English';
  }
}
