import dotenv from 'dotenv';

// Environment loading. This module must be evaluated before anything reads process.env:
// Express reads NODE_ENV when the app is created, and PORT is resolved once at load time.
// Server modules that depend on configuration import this module ahead of their own code.
dotenv.config();

export const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

// ---- Resource limits for the AI generation endpoints ------------------------------------
//
// Defaults are conservative starting points for one small instance. They are not derived
// from measured traffic or from an approved cost budget. Each value can be overridden
// through the environment; an override that is malformed or outside its allowed range
// stops the server at startup instead of silently weakening a limit.
//
// The counters live in process memory: they protect one instance only. Several replicas
// (or a restart) each keep their own counters.

export interface ServerLimits {
  /** Window of the per-client HTTP quota and of the generation budget. */
  rateWindowMs: number;
  /**
   * HTTP quota: requests to the generation endpoints (both together, valid or not) accepted
   * per client identity per window. Every request counts, whatever its outcome.
   */
  ratePerClient: number;
  /**
   * Generation budget: model calls admitted by this instance, for all clients together, in
   * any interval of rateWindowMs (sliding). A call is counted when it is dispatched and is
   * never refunded; requests rejected before dispatch do not consume it.
   */
  rateAggregate: number;
  /** Prefix length grouping IPv6 clients into one identity (a /56 is a common customer allocation). */
  ipv6Subnet: number;
  /** Requests per client per minute answered with index.html: `/`, `/index.html` and the SPA fallback. */
  staticPerClientPerMinute: number;
  /** Requests per client per minute for the built static assets (JS, CSS, images) in production. */
  staticAssetsPerClientPerMinute: number;
  /** Model calls running at the same time; further requests get 503 instead of queueing. */
  maxConcurrentGenerations: number;
  /** Time after which a model call is aborted and the client receives 504. */
  generationTimeoutMs: number;
  /** Maximum accepted JSON request body, in bytes. */
  jsonBodyLimitBytes: number;
  /** Output token ceilings sent to the model. */
  pedagogyMaxOutputTokens: number;
  quizMaxOutputTokens: number;
  /** Longest pedagogical text (characters) relayed to the client. */
  pedagogyMaxResponseChars: number;
  /**
   * Number of reverse-proxy hops whose X-Forwarded-For entries are trusted to identify the
   * client. 0 (default) trusts none: the socket peer is the client identity. Set it only
   * after the deployment topology has been verified. `true` is not accepted.
   */
  trustProxyHops: number;
}

interface LimitSpec {
  env: string;
  defaultValue: number;
  min: number;
  max: number;
}

export const LIMIT_SPECS: Record<keyof ServerLimits, LimitSpec> = {
  rateWindowMs: { env: 'AF_RATE_WINDOW_MS', defaultValue: 15 * 60 * 1000, min: 1000, max: 24 * 60 * 60 * 1000 },
  ratePerClient: { env: 'AF_RATE_PER_CLIENT', defaultValue: 30, min: 1, max: 10000 },
  rateAggregate: { env: 'AF_RATE_AGGREGATE', defaultValue: 300, min: 1, max: 100000 },
  ipv6Subnet: { env: 'AF_RATE_IPV6_SUBNET', defaultValue: 56, min: 32, max: 64 },
  staticPerClientPerMinute: { env: 'AF_STATIC_PER_CLIENT_PER_MINUTE', defaultValue: 300, min: 10, max: 100000 },
  staticAssetsPerClientPerMinute: { env: 'AF_STATIC_ASSETS_PER_CLIENT_PER_MINUTE', defaultValue: 3000, min: 100, max: 1000000 },
  maxConcurrentGenerations: { env: 'AF_GEN_MAX_CONCURRENT', defaultValue: 4, min: 1, max: 64 },
  generationTimeoutMs: { env: 'AF_GEN_TIMEOUT_MS', defaultValue: 90 * 1000, min: 1000, max: 10 * 60 * 1000 },
  jsonBodyLimitBytes: { env: 'AF_JSON_BODY_LIMIT_BYTES', defaultValue: 16 * 1024, min: 1024, max: 1024 * 1024 },
  pedagogyMaxOutputTokens: { env: 'AF_PEDAGOGY_MAX_OUTPUT_TOKENS', defaultValue: 8192, min: 256, max: 65536 },
  quizMaxOutputTokens: { env: 'AF_QUIZ_MAX_OUTPUT_TOKENS', defaultValue: 4096, min: 256, max: 65536 },
  pedagogyMaxResponseChars: { env: 'AF_PEDAGOGY_MAX_RESPONSE_CHARS', defaultValue: 60000, min: 1000, max: 1000000 },
  trustProxyHops: { env: 'AF_TRUST_PROXY_HOPS', defaultValue: 0, min: 0, max: 5 }
};

/** Reads the limits from an environment map. Throws on a malformed or out-of-range value. */
export function readServerLimits(env: NodeJS.ProcessEnv = process.env): ServerLimits {
  const limits = {} as ServerLimits;
  for (const [key, spec] of Object.entries(LIMIT_SPECS) as [keyof ServerLimits, LimitSpec][]) {
    const raw = env[spec.env];
    if (raw === undefined || raw.trim() === '') {
      limits[key] = spec.defaultValue;
      continue;
    }
    const trimmed = raw.trim();
    const value = Number(trimmed);
    if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(value) || value < spec.min || value > spec.max) {
      throw new Error(`${spec.env} must be an integer between ${spec.min} and ${spec.max}.`);
    }
    limits[key] = value;
  }
  return limits;
}
