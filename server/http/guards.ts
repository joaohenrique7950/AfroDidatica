import express, { type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import type { ServerLimits } from '../config';
import { ApiError, PUBLIC_MESSAGES, logApiError, sendApiError } from './errors';

// Resource controls of the generation endpoints. Three separate mechanisms:
//
//   A. HTTP quota (per client): every request to a generation endpoint counts, valid or not,
//      whatever its outcome. Applied before the body is read (then the Content-Type check
//      and the bounded JSON parser).
//   B. Generation budget (per instance): counts model calls, not HTTP requests. One unit is
//      reserved when a call is dispatched, after validation, context resolution and the
//      credential check, and is never refunded (disconnect, timeout, abort, invalid output or
//      provider failure). A request rejected before dispatch does not consume it.
//   C. Concurrency gate (per instance): bounds the calls in progress; a slot is held until the
//      local operation settles.
//
// B and C are checked and reserved together, synchronously, immediately before the call is
// started: no other request can interleave between the check and the reservation.
//
// Client identity (A) is the address Express resolves for the request. With the default
// trust-proxy setting (no hops trusted) it is the TCP peer: headers sent by the client,
// such as X-Forwarded-For, are ignored. Behind a reverse proxy every client shares the
// proxy's address until AF_TRUST_PROXY_HOPS is set for a verified topology. IPv6 clients
// are grouped by prefix (ipv6Subnet). Students behind one school NAT share one identity.

// ---- A. HTTP quota and request guards ----------------------------------------------------

export interface GenerationGuards {
  perClient: RequestHandler;
  requireJson: RequestHandler;
  jsonBody: RequestHandler;
}

export function createGenerationGuards(limits: ServerLimits): GenerationGuards {
  // No skip options: the counter is incremented when the request arrives and is never
  // decremented, so a disconnect or an error response does not refund it.
  const perClient = rateLimit({
    windowMs: limits.rateWindowMs,
    limit: limits.ratePerClient,
    ipv6Subnet: limits.ipv6Subnet,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => {
      const retryAfter = Number(res.getHeader('Retry-After'));
      const error = new ApiError(429, 'rate_limited', PUBLIC_MESSAGES.rateLimited, {
        retryAfterSeconds: Number.isFinite(retryAfter) ? retryAfter : undefined
      });
      logApiError(req.path, error);
      sendApiError(res, error);
    }
  });

  // req.is() is false for a body of another type (or without a type) and null when there
  // is no body at all; an empty request continues and fails validation with 400.
  const requireJson: RequestHandler = (req, res, next) => {
    if (req.is('application/json') === false) {
      const error = new ApiError(415, 'unsupported_media_type', PUBLIC_MESSAGES.unsupportedMediaType);
      logApiError(req.path, error);
      sendApiError(res, error);
      return;
    }
    next();
  };

  // Compressed bodies (gzip/deflate) stay accepted; the size limit applies to the
  // decompressed body. Decoding failures are mapped to 400 by the API error handler.
  const jsonBody = express.json({ limit: limits.jsonBodyLimitBytes, strict: true });

  return { perClient, requireJson, jsonBody };
}

// ---- Static files (production) -------------------------------------------------------------

/** Lists the files under the build directory (excluding HTML), as URL paths. */
export function listStaticAssets(distPath: string, maxFiles = 10000): Set<string> {
  const assets = new Set<string>();
  const walk = (dir: string, prefix: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (assets.size >= maxFiles) return;
      const urlPath = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), urlPath);
      else if (entry.isFile() && !/\.html?$/i.test(entry.name)) assets.add(urlPath);
    }
  };
  walk(distPath, '');
  return assets;
}

export interface StaticLimiters {
  /** Requests answered with index.html: `/`, `/index.html` and every SPA fallback path. */
  documents: RequestHandler;
  /** Requests for files that exist in the build (JS, CSS, images). */
  assets: RequestHandler;
}

/**
 * Two per-client limiters mounted before express.static, so every path that reads from the
 * build directory is counted exactly once. A request counts as an asset only when its path
 * is one of the files present in the build at startup; anything else (including missing
 * assets, which fall through to the SPA fallback) counts as a document request.
 */
export function createStaticLimiters(limits: ServerLimits, assets: ReadonlySet<string>): StaticLimiters {
  const isRead = (method: string) => method === 'GET' || method === 'HEAD';
  const isAsset = (urlPath: string) => assets.has(urlPath);
  const common = {
    windowMs: 60 * 1000,
    ipv6Subnet: limits.ipv6Subnet,
    standardHeaders: 'draft-7' as const,
    legacyHeaders: false,
    message: 'Too many requests.'
  };
  const documents = rateLimit({
    ...common,
    limit: limits.staticPerClientPerMinute,
    skip: (req) => !isRead(req.method) || isAsset(req.path)
  });
  const assetsLimiter = rateLimit({
    ...common,
    limit: limits.staticAssetsPerClientPerMinute,
    skip: (req) => !isRead(req.method) || !isAsset(req.path)
  });
  return { documents, assets: assetsLimiter };
}

// ---- B. Generation budget ------------------------------------------------------------------

/**
 * Model calls admitted by this instance in any interval of `windowMs` (sliding window over
 * admission times, monotonic clock). A unit is consumed by `reserve()` and never returned.
 * State is per process: a restart starts with an empty window.
 */
export class GenerationBudget {
  private admissions: number[] = [];
  private head = 0;

  constructor(
    readonly limit: number,
    readonly windowMs: number,
    private readonly now: () => number = () => performance.now()
  ) {}

  private prune(at: number): void {
    const cutoff = at - this.windowMs;
    while (this.head < this.admissions.length && this.admissions[this.head] <= cutoff) this.head += 1;
    if (this.head > 1024 && this.head * 2 > this.admissions.length) {
      this.admissions = this.admissions.slice(this.head);
      this.head = 0;
    }
  }

  /** Units consumed in the current window. */
  get used(): number {
    this.prune(this.now());
    return this.admissions.length - this.head;
  }

  /** Milliseconds until a unit becomes available, or 0 when one is available now. */
  waitMs(): number {
    const at = this.now();
    this.prune(at);
    if (this.admissions.length - this.head < this.limit) return 0;
    return Math.max(1, this.admissions[this.head] + this.windowMs - at);
  }

  /** Consumes one unit. Callers check `waitMs() === 0` first, in the same synchronous step. */
  reserve(): void {
    const at = this.now();
    this.prune(at);
    if (this.admissions.length - this.head >= this.limit) throw new Error('generation budget exhausted');
    this.admissions.push(at);
  }
}

// ---- C. Concurrency ------------------------------------------------------------------------

/**
 * Bounds the model calls running at once. A slot is released only when the underlying
 * call settles, never when the client is answered: after a timeout or a disconnect the call
 * may still be running (abort is client-side only), and it keeps holding its slot until it ends.
 */
export class GenerationGate {
  private running = 0;

  constructor(readonly capacity: number) {}

  get inFlight(): number {
    return this.running;
  }

  get full(): boolean {
    return this.running >= this.capacity;
  }

  /** Returns a release function, or null when every slot is taken. */
  tryAcquire(): (() => void) | null {
    if (this.full) return null;
    this.running += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.running -= 1;
    };
  }
}

// ---- Admission and execution -----------------------------------------------------------------

export interface GenerationRunOptions {
  gate: GenerationGate;
  budget: GenerationBudget;
  timeoutMs: number;
  /** Fires when the client connection closes before the response is sent. */
  clientSignal?: AbortSignal;
}

type AbortCause = 'timeout' | 'client_closed';

function abortError(cause: AbortCause): ApiError {
  return cause === 'timeout'
    ? new ApiError(504, 'generation_timeout', PUBLIC_MESSAGES.timeout, { logReason: 'timeout' })
    : new ApiError(499, 'client_closed', PUBLIC_MESSAGES.clientClosed, { logReason: 'client_closed' });
}

/**
 * Admits and runs one model call.
 *
 * Admission (synchronous, nothing can interleave): a client that already left is not
 * admitted; a full gate answers 503 and a spent budget answers 429, both without consuming
 * anything; otherwise a slot and a budget unit are reserved and the call is started at once.
 * From then on the unit stays consumed whatever happens, including a synchronous throw
 * from the call (counted conservatively as dispatched).
 *
 * The call receives an AbortSignal that fires on timeout or when the client disconnects; the
 * SDK forwards it to fetch, which stops waiting for the response. The provider may still
 * process and bill the request. The slot stays taken until the call actually settles.
 */
export async function runGeneration<T>(options: GenerationRunOptions, call: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const { gate, budget, clientSignal } = options;
  if (clientSignal?.aborted) throw abortError('client_closed');
  if (gate.full) {
    throw new ApiError(503, 'capacity_exceeded', PUBLIC_MESSAGES.capacityExceeded, { retryAfterSeconds: 5 });
  }
  const waitMs = budget.waitMs();
  if (waitMs > 0) {
    throw new ApiError(429, 'generation_budget_exhausted', PUBLIC_MESSAGES.generationBudgetExhausted, {
      retryAfterSeconds: Math.ceil(waitMs / 1000),
      logReason: 'budget_exhausted'
    });
  }
  const release = gate.tryAcquire()!;
  budget.reserve();

  const controller = new AbortController();
  let cause: AbortCause | undefined;
  let rejectEarly: (reason: ApiError) => void = () => {};
  const early = new Promise<never>((_, reject) => {
    rejectEarly = reject;
  });
  early.catch(() => {}); // observed through the race below
  const abortWith = (reason: AbortCause) => {
    if (cause) return;
    cause = reason;
    controller.abort();
    rejectEarly(abortError(reason));
  };
  const timer = setTimeout(() => abortWith('timeout'), options.timeoutMs);
  const onClientClose = () => abortWith('client_closed');
  clientSignal?.addEventListener('abort', onClientClose, { once: true });

  let operation: Promise<T>;
  try {
    operation = Promise.resolve(call(controller.signal));
  } catch (err) {
    clearTimeout(timer);
    clientSignal?.removeEventListener('abort', onClientClose);
    release();
    throw err;
  }
  operation.then(release, release);
  try {
    return await Promise.race([operation, early]);
  } catch (err) {
    if (cause && !(err instanceof ApiError && (err.code === 'generation_timeout' || err.code === 'client_closed'))) {
      // The call rejected because of our abort before the early rejection won the race.
      throw abortError(cause);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    clientSignal?.removeEventListener('abort', onClientClose);
  }
}
