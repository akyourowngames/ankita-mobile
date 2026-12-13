import config from '../constants/companion.json' with { type: 'json' };
import { companionRequest, companionURL } from './desktop.ts';
import type { AssistantState } from './types.ts';

export type DesktopCall = {
  id: string | null; phase: 'idle' | 'ringing' | 'active'; threadId: string | null; threadName: string;
  message: string; source: 'camera' | 'screen'; camera?: string; audio?: string; audioStats?: Record<string, unknown> | null;
  startedAt: number; phoneFrameAt: number; videoReady: boolean;
  reason?: DesktopCallReason | null; target?: string;
};
export type DesktopCallState = { call: DesktopCall; video: { ready: boolean; source: 'camera' | 'screen'; capabilities: string[] } };
export type DesktopCallFrame = { frame: { jpeg: string; at: number; source: 'camera' | 'screen' } | null };
export type DesktopCallReason = {
  id: string; reason: string; detail: string; urgency: 'silent' | 'normal' | 'urgent';
  chips: { kind: string; text: string }[]; actions: string[]; delivery: string;
  threadId: string | null; at: string; expiresAt: string; rearmAt: string | null;
};
export type DesktopReasonsState = { presence: 'present' | 'away'; quietHours: string; day: string; spent: { normal: number; urgent: number }; caps: { normal: number; urgent: number }; held: number; rulesEnabled: number; mode: string };
export type DesktopReasonProposal = { id: string; name: string; urgency: DesktopCallReason['urgency']; trigger: string; reasonTemplate: string; proposedAt: string };
export type DesktopReasonList = { reasons: DesktopCallReason[]; state: DesktopReasonsState | null; proposals: DesktopReasonProposal[] };
export const REASON_ACTIONS = ['approve', 'decline', 'snooze', 'text', 'mute-rule', 'accept-rule', 'skip-rule'] as const;
export type DesktopReasonAction = typeof REASON_ACTIONS[number];

const ID = /^[A-Za-z0-9-]{8,64}$/;
const IDENTIFIER = /^[A-Za-z0-9-]{1,64}$/;
const THREAD_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const MESSAGE_CHARS = 240;
const REASON_CHARS = 120;
const DETAIL_CHARS = 240;
const CHIP_CHARS = 40;
const CHIPS = 4;
const PROPOSALS = 10;
const REASON_KINDS = ['silent', 'normal', 'urgent'];
const text = (value: unknown) => typeof value === 'string' ? value : '';
const isoText = (value: unknown) => Number.isFinite(Date.parse(String(value))) ? new Date(String(value)).toISOString() : '';
const AUDIO_STATE_CHARS = 140; // Characters: matches the desktop's cap on the call audio line.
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
    reason: reasonView(record.reason), target: text(record.target).slice(0, MESSAGE_CHARS),
  };
}

function reasonView(value: unknown): DesktopCallReason | null {
  const record = value && typeof value === 'object' ? value as Record<string, unknown> : null;
  if (!record || typeof record.id !== 'string' || !IDENTIFIER.test(record.id) || typeof record.reason !== 'string') return null;
  const urgency = REASON_KINDS.includes(record.urgency as string) ? record.urgency as DesktopCallReason['urgency'] : 'silent';
  const chips = (Array.isArray(record.chips) ? record.chips : [])
    .map(chip => ({ kind: text(chip?.kind).slice(0, 16) || 'info', text: text(chip?.text).slice(0, CHIP_CHARS) }))
    .filter(chip => chip.text).slice(0, CHIPS);
  const actions = (Array.isArray(record.actions) ? record.actions : []).filter(action => typeof action === 'string' && (REASON_ACTIONS as readonly string[]).includes(action));
  return {
    id: record.id, reason: record.reason.slice(0, REASON_CHARS), detail: text(record.detail).slice(0, DETAIL_CHARS), urgency, chips, actions,
    delivery: text(record.delivery).slice(0, 16),
    threadId: typeof record.threadId === 'string' && THREAD_ID.test(record.threadId) ? record.threadId : null,
    at: isoText(record.at), expiresAt: isoText(record.expiresAt), rearmAt: isoText(record.rearmAt) || null,
  };
}

function proposalView(value: unknown): DesktopReasonProposal | null {
  const record = value && typeof value === 'object' ? value as Record<string, unknown> : null;
  if (!record || typeof record.id !== 'string' || !IDENTIFIER.test(record.id) || typeof record.name !== 'string') return null;
  const trigger = record.trigger && typeof record.trigger === 'object' ? text((record.trigger as Record<string, unknown>).kind) : '';
  const urgency = REASON_KINDS.includes(record.urgency as string) ? record.urgency as DesktopCallReason['urgency'] : 'silent';
  return {
    id: record.id, name: record.name.slice(0, 80), urgency, trigger: trigger.slice(0, 32) || 'rule',
    reasonTemplate: text(record.reasonTemplate).slice(0, REASON_CHARS), proposedAt: isoText(record.proposedAt),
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
export type CallAudioInfo = { state: string; level: number; gate: number };
export async function callSignals(connection: Link, key: string, transport: typeof fetch, signal: AbortSignal, after = 0): Promise<{ signals: CallSignal[]; cursor: number; audio: CallAudioInfo | null }> {
  const data = await companionRequest(connection.baseUrl, key, transport, `/calls/signal?after=${Number.isSafeInteger(after) && after > 0 ? after : 0}`, 'GET', signal);
  const list = Array.isArray(data?.signals) ? data.signals : [];
  const audio = data?.audio && typeof data.audio === 'object' ? data.audio as Record<string, unknown> : null;
  return { cursor: Number.isSafeInteger(data?.cursor) ? Number(data.cursor) : after,
    signals: list.map((item: any) => ({ n: Number(item?.n) || 0, kind: item?.kind === 'answer' ? 'answer' as const : 'ice' as const,
      payload: item?.payload && typeof item.payload === 'object' ? item.payload as CallSignal['payload'] : {} })).filter((item: any) => item.n > 0),
    audio: audio ? { state: text(audio.state).slice(0, AUDIO_STATE_CHARS), level: number(audio.level), gate: number(audio.gate) } : null };
}

export async function callReasons(connection: Link, key: string, transport: typeof fetch, signal: AbortSignal): Promise<DesktopReasonList> {
  const data = await companionRequest(connection.baseUrl, key, transport, '/calls/reasons', 'GET', signal);
  const state = data?.state && typeof data.state === 'object' ? data.state as Record<string, unknown> : null;
  const spent = state?.spent && typeof state.spent === 'object' ? state.spent as Record<string, unknown> : {};
  const caps = state?.caps && typeof state.caps === 'object' ? state.caps as Record<string, unknown> : {};
  return {
    reasons: (Array.isArray(data?.reasons) ? data.reasons as unknown[] : []).map(reasonView).filter((reason: DesktopCallReason | null): reason is DesktopCallReason => reason !== null).slice(0, 20),
    state: state ? {
      presence: state.presence === 'away' ? 'away' : 'present', quietHours: text(state.quietHours).slice(0, 20),
      day: text(state.day).slice(0, 10),
      spent: { normal: number(spent.normal), urgent: number(spent.urgent) },
      caps: { normal: number(caps.normal) || 3, urgent: number(caps.urgent) || 3 },
      held: number(state.held), rulesEnabled: number(state.rulesEnabled), mode: text(state.mode).slice(0, 8),
    } : null,
    proposals: (Array.isArray(data?.proposals) ? data.proposals as unknown[] : []).map(proposalView)
      .filter((proposal: DesktopReasonProposal | null): proposal is DesktopReasonProposal => proposal !== null).slice(0, PROPOSALS),
  };
}

export async function callAct(connection: Link, key: string, transport: typeof fetch, signal: AbortSignal, targetId: string, action: DesktopReasonAction) {
  if (!IDENTIFIER.test(targetId)) throw new Error('That call is no longer current.');
  if (!(REASON_ACTIONS as readonly string[]).includes(action)) throw new Error('That action is not supported.');
  const data = await companionRequest(connection.baseUrl, key, transport, '/calls/act', 'POST', signal, { reasonId: targetId, action });
  return { status: text(data?.status) || 'resolved' };
}

const CALL_LINK = /^chiefcall:\/\/call\/([A-Za-z0-9][A-Za-z0-9-]{0,63})\/?(?:\?a=(answer|decline))?$/;
export type CallLink = { id: string; action: 'answer' | 'decline' | null };

/** The only links this app acts on: chiefcall://call/<id> with an optional answer/decline hint. */
export function parseCallLink(value: unknown): CallLink | null {
  const match = CALL_LINK.exec(text(value));
  if (!match) return null;
  return { id: match[1], action: match[2] === 'answer' || match[2] === 'decline' ? match[2] : null };
}

export type PendingCallAction = { id: string; action: 'answer' | 'decline'; at: number };

/** A notification action only applies to the exact ringing call it named, once, and briefly. */
export function pendingCallAction(pending: PendingCallAction | null | undefined, call: DesktopCall | null | undefined, now: number, ttlMs: number): 'answer' | 'decline' | null {
  if (!pending || !call || call.phase !== 'ringing' || call.id !== pending.id) return null;
  if (!Number.isFinite(pending.at) || !Number.isFinite(now) || now - pending.at > ttlMs) return null;
  return pending.action === 'answer' || pending.action === 'decline' ? pending.action : null;
}

/** Decline resolves a reason call through /calls/act; a plain call uses /calls/decline. */
export function declineTarget(call: DesktopCall | null | undefined): { reasonId: string } | { callId: string } | null {
  if (call?.reason) return { reasonId: call.reason.id };
  return call?.id ? { callId: call.id } : null;
}

export function reasonDraftText(reason: DesktopCallReason | null | undefined) {
  return reason ? `What did you want to call about? (${reason.reason})` : 'What did you want to call about?';
}

/** Native ring flags: urgency picks the channel; a foreground app plays the JS ringtone instead. */
export function ringOptions(reason: DesktopCallReason | null | undefined, appActive: boolean) {
  const urgency = reason?.urgency === 'urgent' ? 'urgent' : 'normal';
  return { urgency, silent: appActive === true };
}
