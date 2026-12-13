// Plain copy and one load/act seam for the phone's Call reasons screen. Kept pure
// so node tests can fake the transport and assert every message.
import { callAct, callReasons, type DesktopReasonAction, type DesktopReasonList } from './calls.ts';
import type { AssistantState } from './types.ts';

type Link = AssistantState['desktop'];
export type ReasonCardsLoaded = { ok: true; list: DesktopReasonList } | { ok: false; message: string };
export type ReasonCardActed = { ok: true } | { ok: false; message: string };

const COPY = {
  desktop_pairing: 'Pair your computer to see its call reasons.',
  desktop_revoked: 'This computer disconnected phone alerts. Pair it again.',
  desktop_rate_limited: 'The computer asked for a pause. Try again shortly.',
  desktop_unavailable: 'Could not reach the computer. Check it is awake and on the same network.',
} as const;
const DEFAULT_LOAD = 'Could not load call reasons.';
const ACTED = 'That reason may already be handled. The list has been refreshed.';

const codeOf = (error: unknown) => {
  const code = (error as { code?: unknown })?.code;
  return typeof code === 'string' ? code : '';
};

export async function loadReasonCards(connection: Link, key: string, transport: typeof fetch, signal: AbortSignal): Promise<ReasonCardsLoaded> {
  try {
    return { ok: true, list: await callReasons(connection, key, transport, signal) };
  } catch (error) {
    if (signal.aborted) return { ok: false, message: 'Loading stopped.' };
    return { ok: false, message: COPY[codeOf(error) as keyof typeof COPY] || DEFAULT_LOAD };
  }
}

export async function actReasonCard(connection: Link, key: string, transport: typeof fetch, signal: AbortSignal, targetId: string, action: DesktopReasonAction): Promise<ReasonCardActed> {
  try {
    await callAct(connection, key, transport, signal, targetId, action);
    return { ok: true };
  } catch (error) {
    if (signal.aborted) return { ok: false, message: 'That action was stopped.' };
    const code = codeOf(error);
    // The transport collapses 404/409 into desktop_unavailable, so anything after
    // a deliberate action shares one honest "may already be handled" line.
    if (code === 'desktop_unavailable' || code === 'desktop_rate_limited' || code === 'desktop_revoked') {
      return { ok: false, message: ACTED };
    }
    return { ok: false, message: COPY[code as keyof typeof COPY] || 'Could not send that action.' };
  }
}
