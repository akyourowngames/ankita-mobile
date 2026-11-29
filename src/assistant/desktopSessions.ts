import config from '../constants/companion.json' with { type: 'json' };
import { abortable } from '../api/abortable.ts';
import { companionRequest, type DesktopEvent } from './desktop.ts';
import { ToolFault } from './schema.ts';
import type { AssistantState } from './types.ts';

export type DesktopPendingApproval = { requestId: string; name: string; detail: string };
export type DesktopSessionSummary = {
  id: string; name: string; color: string | null; emoji: string | null;
  projectId: string | null; projectName: string | null;
  lastMessage: string; lastMessageAt: string | null;
  running: boolean; pendingApprovals: number;
};
export type DesktopSessionMessage = { id: string; role: 'user' | 'assistant'; content: string };
export type DesktopSessionTool = { id: string; name: string; status: 'succeeded' | 'failed'; detail: string; result: string; failed: boolean };
export type DesktopSessionDetail = {
  session: { id: string; name: string; color: string | null; emoji: string | null; projectId: string | null; projectName: string | null; running: boolean; turnId: string | null };
  messages: DesktopSessionMessage[]; tools: DesktopSessionTool[]; pending: DesktopPendingApproval[];
};
export type DesktopSessionEvents = {
  id: string; sequence: number; oldestSequence: number; reset: boolean;
  running: boolean; turnId: string | null; pending: DesktopPendingApproval[]; events: DesktopEvent[];
};

const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/; // Mirrors the desktop slug contract.
const TEXT_CHARS = config.textChars;

function sessionPath(id: string, suffix = '') {
  if (!SESSION_ID.test(id)) throw new ToolFault('desktop_session', 'This computer session is not available.');
  return `/sessions/${encodeURIComponent(id)}${suffix}`;
}
function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(item => Boolean(item) && typeof item === 'object') as Record<string, unknown>[] : [];
}
function text(value: unknown) { return typeof value === 'string' ? value : ''; }
function name(value: unknown) { return typeof value === 'string' && value ? value : ''; }
function nullable(value: unknown) { return typeof value === 'string' ? value : null; }
function pending(list: unknown): DesktopPendingApproval[] {
  return records(list).map(item => ({ requestId: text(item.requestId), name: text(item.name) || 'Tool', detail: text(item.detail) })).filter(item => item.requestId);
}
function busy(error: unknown) { return error instanceof Error && /HTTP 409/.test(error.message); }

export async function desktopSessionList(connection: AssistantState['desktop'], key: string, transport: typeof fetch, signal: AbortSignal): Promise<{ computer: string; sessions: DesktopSessionSummary[] }> {
  const data = await companionRequest(connection.baseUrl, key, transport, '/sessions', 'GET', signal);
  const sessions = records(data?.sessions).map(item => ({
    id: name(item.id), name: name(item.name) || 'Teammate', color: nullable(item.color), emoji: nullable(item.emoji),
    projectId: nullable(item.projectId), projectName: nullable(item.projectName),
    lastMessage: text(item.lastMessage).slice(0, TEXT_CHARS), lastMessageAt: nullable(item.lastMessageAt),
    running: item.running === true, pendingApprovals: Number.isSafeInteger(item.pendingApprovals) ? item.pendingApprovals as number : 0,
  })).filter(item => item.id);
  return { computer: text(data?.computer), sessions };
}

export async function desktopSessionRead(connection: AssistantState['desktop'], key: string, id: string, transport: typeof fetch, signal: AbortSignal): Promise<DesktopSessionDetail> {
  const data = await companionRequest(connection.baseUrl, key, transport, sessionPath(id), 'GET', signal);
  const session = data?.session && typeof data.session === 'object' ? data.session as Record<string, unknown> : null;
  if (!session || session.id !== id) throw new ToolFault('desktop_session', 'The computer sent an unexpected session. Update both apps and try again.');
  const messages = records(data.messages).map((item, index) => ({
    id: name(item.id) || `${id}-${index}`, role: item.role === 'user' ? 'user' as const : 'assistant' as const, content: text(item.content),
  })).filter(item => item.content);
  const tools = records(data.tools).map((item, index) => ({
    id: name(item.id) || `${id}-tool-${index}`, name: name(item.name) || 'tool',
    status: item.status === 'failed' ? 'failed' as const : 'succeeded' as const,
    detail: text(item.detail), result: text(item.result), failed: item.failed === true,
  }));
  return {
    session: {
      id, name: name(session.name) || 'Teammate', color: nullable(session.color), emoji: nullable(session.emoji),
      projectId: nullable(session.projectId), projectName: nullable(session.projectName),
      running: session.running === true, turnId: nullable(session.turnId),
    },
    messages, tools, pending: pending(data.pending),
  };
}

export async function desktopSessionEvents(connection: AssistantState['desktop'], key: string, id: string, after: number, transport: typeof fetch, signal: AbortSignal): Promise<DesktopSessionEvents> {
  if (!Number.isSafeInteger(after) || after < 0) throw new ToolFault('desktop_cursor', 'The session cursor is invalid.');
  const data = await companionRequest(connection.baseUrl, key, transport, `${sessionPath(id, '/events')}?after=${after}`, 'GET', signal);
  if (data?.id !== id || !Number.isSafeInteger(data.sequence)) throw new ToolFault('desktop_session', 'The computer sent an unexpected session update. Update both apps and try again.');
  const events: DesktopEvent[] = records(data.events)
    .filter(item => Number.isSafeInteger(item.sequence) && (item.sequence as number) > after)
    .map(item => ({
      sequence: item.sequence as number, type: text(item.type), detail: text(item.detail),
      ...(typeof item.name === 'string' ? { name: item.name } : {}), ...(item.failed === true ? { failed: true } : {}),
    }));
  return {
    id, sequence: data.sequence as number,
    oldestSequence: Number.isSafeInteger(data.oldestSequence) ? data.oldestSequence as number : 1,
    reset: data.reset === true, running: data.running === true,
    turnId: nullable(data.turnId), pending: pending(data.pending), events,
  };
}

export async function desktopSessionSend(connection: AssistantState['desktop'], key: string, id: string, message: string, transport: typeof fetch, signal: AbortSignal): Promise<{ turnId: string | null }> {
  const body = message.trim();
  if (!body || body.length > config.textChars) throw new ToolFault('desktop_message', 'Write a shorter message for this computer session.');
  const attempt = () => companionRequest(connection.baseUrl, key, transport, sessionPath(id, '/messages'), 'POST', signal, { text: body }).then(data => ({ turnId: nullable(data?.turnId) }));
  try {
    return await attempt();
  } catch (error) {
    if (!busy(error)) throw error;
    // A stop just before this send can leave the desktop finishing teardown.
    await abortable(new Promise<void>(resolve => { setTimeout(resolve, config.stopGraceMs); }), signal);
    try { return await attempt(); }
    catch (second) {
      if (busy(second)) throw new ToolFault('desktop_busy', 'The assistant is already replying on this computer.');
      throw second;
    }
  }
}

export async function desktopSessionApproval(connection: AssistantState['desktop'], key: string, id: string, requestId: string, allow: boolean, transport: typeof fetch, signal: AbortSignal): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw new ToolFault('desktop_approval', 'This approval is no longer available.');
  try { await companionRequest(connection.baseUrl, key, transport, sessionPath(id, `/approvals/${requestId}`), 'POST', signal, { allow }); }
  catch (error) {
    if (busy(error)) throw new ToolFault('desktop_pending', 'This approval was already handled on the computer.');
    throw error;
  }
}

export async function desktopSessionStop(connection: AssistantState['desktop'], key: string, id: string, transport: typeof fetch, signal: AbortSignal): Promise<boolean> {
  const data = await companionRequest(connection.baseUrl, key, transport, sessionPath(id, '/stop'), 'POST', signal);
  return data?.stopped === true;
}

/** Best-effort: release this phone's server-side watch slot when the screen closes. */
export async function desktopSessionUnwatch(connection: AssistantState['desktop'], key: string, id: string, transport: typeof fetch, signal: AbortSignal): Promise<void> {
  try { await companionRequest(connection.baseUrl, key, transport, sessionPath(id, '/events'), 'DELETE', signal); } catch { /* the idle TTL also frees it */ }
}
