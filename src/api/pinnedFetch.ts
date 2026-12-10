import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import config from '../constants/companion.json' with { type: 'json' };
import { companionPinFor, pinOrigin } from './companionPin';
import { companionResponse } from './companionResponse';

type NativeResult = { status: number; body: string; contentType?: string };
type NativeStreamEvent = { requestId?: unknown; line?: unknown };
type NativeTls = {
  // Expo's native bridge accepts at most eight parameters, so the timeouts
  // travel together as [connectMs, readMs].
  request: (requestId: string, url: string, method: string, headers: Record<string, string>, body: string | null, pin: string, maxBytes: number, timeouts: number[]) => Promise<NativeResult>;
  cancel: (requestId: string) => Promise<void>;
  stream?: (requestId: string, url: string, headers: Record<string, string>, pin: string, timeouts: number[]) => Promise<boolean>;
  addListener?: (name: 'stream', listener: (event: NativeStreamEvent) => void) => void;
  removeListeners?: (count: number) => void;
};

const android = Platform.OS === 'android' ? requireOptionalNativeModule<NativeTls>('AnkitaTls') ?? null : null;
export const hasPinnedTransport = Boolean(android);

export class PinRequiredError extends Error {
  readonly code = 'pin_required';
  constructor() { super('This computer has no saved fingerprint. Pair it again with a code.'); this.name = 'PinRequiredError'; }
}
export class PinnedTlsUnavailable extends Error {
  readonly code = 'pinned_unavailable';
  constructor() { super('This build cannot verify the computer. Open the Ankita app build.'); this.name = 'PinnedTlsUnavailable'; }
}

function failure(error: unknown): Error {
  const code = (error as { code?: unknown })?.code;
  if (code === 'untrusted') return new Error('The computer certificate does not match the scanned code.');
  if (code === 'size') return new Error('The computer returned a response that is too large.');
  if (code === 'pin') return new Error('The saved computer fingerprint is invalid. Pair this computer again.');
  if (code === 'timeout') return new Error('The computer did not answer in time.');
  if (code === 'aborted') return Object.assign(new Error('The request was stopped.'), { name: 'AbortError' });
  if (code === 'method') return new Error('This computer does not accept that request.');
  return error instanceof Error ? error : new Error('Could not reach the computer.');
}

let nextRequest = 0;
function requestId() { nextRequest = (nextRequest + 1) % 1_000_000; return `ankita-${Date.now().toString(36)}-${nextRequest}`; }

export async function pinnedCompanionFetch(input: string, options: RequestInit = {}): Promise<Response> {  if (!android) throw new PinnedTlsUnavailable();
  const pin = companionPinFor(pinOrigin(input));
  if (!pin) throw new PinRequiredError();
  const signal = options.signal ?? undefined;
  signal?.throwIfAborted();
  const headers: Record<string, string> = {};
  new Headers(options.headers).forEach((value, key) => { headers[key] = value; });
  const id = requestId();
  try {
    const result = await new Promise<NativeResult>((resolve, reject) => {
      const abort = () => { void android.cancel(id).catch(() => {}); reject(Object.assign(new Error('The request was stopped.'), { name: 'AbortError' })); };
      if (signal?.aborted) { abort(); return; }
      signal?.addEventListener('abort', abort, { once: true });
      android.request(id, String(input), (options.method || 'GET').toUpperCase(), headers, typeof options.body === 'string' ? options.body : null, pin, config.responseBytes, [config.nativeConnectMs, config.nativeReadMs])
        .then(resolve, reject)
        .finally(() => signal?.removeEventListener('abort', abort));
    });
    return companionResponse(Number(result.status) || 0, String(result.body ?? ''), result.contentType || '');
  } catch (error) {
    throw failure(error);
  }
}

const STREAM_EVENT = 'stream';
/**
 * Live NDJSON lines over the pinned TLS connection. Returns a stop function,
 * or null when this build has no pinned stream (polling remains the fallback).
 * `done` fires if the desktop ends the stream on its own while we care.
 */
export function startPinnedStream(input: string, token: string, onLine: (line: string) => void, done: () => void): (() => void) | null {
  if (!android || typeof android.stream !== 'function') return null;
  const pin = companionPinFor(pinOrigin(input));
  if (!pin) return null;
  const id = requestId();
  let stopped = false;
  const listener = (event: NativeStreamEvent) => {
    if (event?.requestId === id && typeof event.line === 'string') onLine(event.line);
  };
  android.addListener?.(STREAM_EVENT, listener);
  void android.stream(id, input, { authorization: `Bearer ${token}` }, pin, [config.nativeConnectMs, config.nativeReadMs])
    .catch(() => {})
    .finally(() => {
      try { android.removeListeners?.(1); } catch {}
      if (!stopped) done();
    });
  return () => {
    stopped = true;
    try { void android.cancel(id); } catch {}
  };
}
