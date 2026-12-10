// Operational log for the API. Entries carry only fixed event names and safe metadata
// (route, status, stable error code, error class name, provider HTTP status, duration).
// Never pass request bodies, prompts, model output, error messages or client addresses:
// provider error messages can echo request content, and addresses are personal data.

export type SafeLogValue = string | number | boolean | null;

const SAFE_TOKEN = /^[A-Za-z0-9_.:\/-]{0,80}$/;

function sanitize(value: SafeLogValue): SafeLogValue {
  if (typeof value === 'string') {
    return SAFE_TOKEN.test(value) ? value : '<redacted>';
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  return value;
}

export function logApiEvent(event: string, meta: Record<string, SafeLogValue> = {}): void {
  const entry: Record<string, SafeLogValue> = { event: sanitize(event) };
  for (const [key, value] of Object.entries(meta)) {
    if (SAFE_TOKEN.test(key)) entry[key] = sanitize(value);
  }
  console.error('[api]', JSON.stringify(entry));
}

/** Class name of a thrown value, without its message (which may carry request content). */
export function errorKind(err: unknown): string {
  if (err === null) return 'null';
  if (err === undefined) return 'undefined';
  if (typeof err === 'object' || typeof err === 'function') {
    const name = (err as { constructor?: { name?: unknown } }).constructor?.name;
    return typeof name === 'string' && name ? name : 'Object';
  }
  return typeof err;
}
