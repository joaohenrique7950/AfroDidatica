// Escapes text for insertion into HTML markup. Generated materials (model output, possibly
// edited by the teacher and restored from localStorage) are untrusted text: they must never
// be interpreted as markup, scripts or links when written into a document.
const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}
