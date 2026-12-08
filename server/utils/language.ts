// Resolve a language code (e.g. "sw", "zh-CN") to its English name for the model prompt.
// Previously every code other than pt/en/fr was sent to Gemini as "Spanish".
export const LANGUAGE_CODE_PATTERN = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/;

export function isValidLanguageCode(language: unknown): language is string {
  return typeof language === 'string' && LANGUAGE_CODE_PATTERN.test(language);
}

export function languageNameFor(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || 'English';
  } catch {
    return 'English';
  }
}
