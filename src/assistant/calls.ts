import config from '../constants/companion.json' with { type: 'json' };
import { companionRequest, companionURL } from './desktop.ts';
import type { AssistantState } from './types.ts';

export type DesktopCall = {
  id: string | null; phase: 'idle' | 'ringing' | 'active'; threadId: string | null; threadName: string;
  message: string; source: 'camera' | 'screen'; camera?: string; audio?: string; audioStats?: Record<string, unknown> | null;
  startedAt: number; phoneFrameAt: number; videoReady: boolean;
};
export type DesktopCallState = { call: DesktopCall; video: { ready: boolean; source: 'camera' | 'screen'; capabilities: string[] } };
export type DesktopCallFrame = { frame: { jpeg: string; at: number; source: 'camera' | 'screen' } | null };

const ID = /^[A-Za-z0-9-]{8,64}$/;
const MESSAGE_CHARS = 240;
const text = (value: unknown) => typeof value === 'string' ? value : '';
const phase = (value: unknown): DesktopCall['phase'] => value === 'ringing' || value === 'active' ? value : 'idle';
const source = (value: unknown): DesktopCall['source'] => value === 'screen' ? 'screen' : 'camera';
const number = (value: unknown) => Number.isFinite(value) ? Number(value) : 0;

function callView(value: unknown): DesktopCall {
  const record = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    id: typeof record.id === 'string' && ID.test(record.id) ? record.id : null,
    phase: phase(record.phase),
    threadId: typeof record.threadId === 'string' ? record.threadId : null,
    threadName: text(record.threadName).slice(0, 80),
    message: text(record.message).slice(0, MESSAGE_CHARS),
    source: source(record.source), camera: text(record.camera), audio: text(record.audio) || 'off',
    audioStats: record.audioStats && typeof record.audioStats === 'object' ? record.audioStats as Record<string, unknown> : null,
    startedAt: number(record.startedAt), phoneFrameAt: number(record.phoneFrameAt),
    videoReady: record.videoReady === true,
  };
}

type Link = AssistantState['desktop'];
export async function callCurrent(connection: Link, key: string, transport: typeof fetch, signal: AbortSignal): Promise<DesktopCallState> {
  const data = await companionRequest(connection.baseUrl, key, transport, '/calls/current', 'GET', signal);
  const video = data?.video && typeof data.video === 'object' ? data.video as Record<string, unknown> : {};
  return { call: callView(data?.call), video: { ready: video.ready === true, source: source(video.source),
    capabilities: Array.isArray(video.capabilities) ? video.capabilities.filter(item => typeof item === 'string') : [] } };
}

const action = (connection: Link, key: string, transport: typeof fetch, signal: AbortSignal, path: string, body: unknown) =>
  companionRequest(connection.baseUrl, key, transport, path, 'POST', signal, body).then(data => callView(data?.call));

export const callAccept = (connection: Link, key: string, transport: typeof fetch, signal: AbortSignal, id: string) =>
  action(connection, key, transport, signal, '/calls/accept', { id });
export const callDecline = (connection: Link, key: string, transport: typeof fetch, signal: AbortSignal, id: string) =>
  action(connection, key, transport, signal, '/calls/decline', { id });
export const callEnd = (connection: Link, key: string, transport: typeof fetch, signal: AbortSignal, id: string, reason = 'phone-ended') =>
  action(connection, key, transport, signal, '/calls/end', { id, reason });
export const callSource = (connection: Link, key: string, transport: typeof fetch, signal: AbortSignal, id: string, next: 'camera' | 'screen') =>
  action(connection, key, transport, signal, '/calls/source', { id, source: next });

export async function callFrame(connection: Link, key: string, transport: typeof fetch, signal: AbortSignal): Promise<DesktopCallFrame['frame']> {
  const data = await companionRequest(connection.baseUrl, key, transport, '/calls/frame', 'GET', signal);
  const frame = data?.frame && typeof data.frame === 'object' ? data.frame as Record<string, unknown> : null;
  if (!frame || typeof frame.jpeg !== 'string' || !frame.jpeg.startsWith('data:image/jpeg;base64,')) return null;
  return { jpeg: frame.jpeg, at: number(frame.at), source: source(frame.source) };
}

/** Authenticated push channel for live frames; polling stays the fallback. */
export function callStreamUrl(connection: Link, id: string): string {
  if (!ID.test(id)) throw new Error('This call is no longer current.');
  return `${companionURL(connection.baseUrl)}/calls/stream?call=${encodeURIComponent(id)}`;
}

const JPEG_BASE64 = '/9j/'; // Base64 of FF D8 FF: every JPEG payload starts here.
export function readCallFrameMessage(data: unknown): string | null {
  if (typeof data !== 'string' || data.length > config.callFrameChars) return null;
  try {
    const parsed = JSON.parse(data);
    const jpeg = parsed?.t === 'frame' && typeof parsed.jpeg === 'string' ? parsed.jpeg : '';
    return jpeg.startsWith(JPEG_BASE64) && jpeg.length <= config.callFrameChars ? jpeg : null;
  } catch { return null; }
}

export async function callSee(connection: Link, key: string, transport: typeof fetch, signal: AbortSignal, id: string, jpeg: string) {
  if (!jpeg.startsWith('data:image/jpeg;base64,')) throw new Error('That snapshot is not a JPEG.');
  if (jpeg.length > config.callFrameChars) throw new Error('That snapshot is too large to share.');
  await companionRequest(connection.baseUrl, key, transport, '/calls/see', 'POST', signal, { id, jpeg });
}

export type CallSignal = { n: number; kind: 'answer' | 'ice'; payload: { sdp?: string; candidate?: unknown } };
const SIGNAL_BYTES = 64 * 1024;
export async function callSignal(connection: Link, key: string, transport: typeof fetch, signal: AbortSignal, id: string, kind: 'offer' | 'ice', payload: unknown) {
  const body = { id, kind, payload };
  if (JSON.stringify(body).length > SIGNAL_BYTES) throw new Error('That signal is too large.');
  await companionRequest(connection.baseUrl, key, transport, '/calls/signal', 'POST', signal, body);
}
export async function callSignals(connection: Link, key: string, transport: typeof fetch, signal: AbortSignal, after = 0): Promise<{ signals: CallSignal[]; cursor: number }> {
  const data = await companionRequest(connection.baseUrl, key, transport, `/calls/signal?after=${Number.isSafeInteger(after) && after > 0 ? after : 0}`, 'GET', signal);
  const list = Array.isArray(data?.signals) ? data.signals : [];
  return { cursor: Number.isSafeInteger(data?.cursor) ? Number(data.cursor) : after,
    signals: list.map((item: any) => ({ n: Number(item?.n) || 0, kind: item?.kind === 'answer' ? 'answer' as const : 'ice' as const,
      payload: item?.payload && typeof item.payload === 'object' ? item.payload as CallSignal['payload'] : {} })).filter((item: any) => item.n > 0) };
}
