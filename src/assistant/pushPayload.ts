export type PushScope = 'assigned' | 'all';
export const PUSH_SCOPES: PushScope[] = ['assigned', 'all'];
const PROJECT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/;
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export function expoProjectId(): string {
  const value = process.env.EXPO_PUBLIC_EAS_PROJECT_ID?.trim() || '';
  return PROJECT.test(value) ? value : '';
}

export type PushTap =
  | { kind: 'approval' | 'finished'; sessionId: string }
  | { kind: 'call'; sessionId: string; callId: string }
  | { kind: 'card'; sessionId: string; reasonId: string };

export const DEFAULT_ACTION_IDENTIFIER = 'expo.modules.notifications.actions.DEFAULT';
export type PushResponse = {
  actionIdentifier?: string;
  notification?: { request?: { identifier?: string; content?: { data?: unknown } } };
};
type PushEvents = {
  addNotificationResponseReceivedListener(listener: (response: PushResponse) => void): { remove(): void };
  getLastNotificationResponse?(): PushResponse | null;
  clearLastNotificationResponse?(): void;
};

const REASON_ID = /^[A-Za-z0-9-]{1,64}$/;

/** Approval/finished taps open a session; call taps ring; cards open their reason list. */
export function validateTap(data: unknown): PushTap | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  if (record.kind === 'call') {
    if (typeof record.callId !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(record.callId)) return null;
    return { sessionId: typeof record.sessionId === 'string' && SESSION_ID.test(record.sessionId) ? record.sessionId : '', kind: 'call', callId: record.callId };
  }
  if (record.kind === 'card') {
    // New desktops send a top-level reasonId and cards[]; older ones sent only cards[].
    let reasonId = typeof record.reasonId === 'string' ? record.reasonId : '';
    if (!reasonId && Array.isArray(record.cards)) {
      const first = record.cards[0];
      if (first && typeof first === 'object' && typeof (first as { id?: unknown }).id === 'string') reasonId = (first as { id: string }).id;
    }
    if (!REASON_ID.test(reasonId)) return null;
    const sessionId = typeof record.sessionId === 'string' && SESSION_ID.test(record.sessionId) ? record.sessionId : '';
    return { kind: 'card', sessionId, reasonId };
  }
  if (record.kind !== 'approval' && record.kind !== 'finished') return null;
  if (typeof record.sessionId !== 'string' || !SESSION_ID.test(record.sessionId)) return null;
  return { sessionId: record.sessionId, kind: record.kind };
}

/** Route notification taps once: default action only, one delivery per identifier. */
export function attachPushResponses(os: PushEvents, open: (tap: PushTap) => void): () => void {
  const seen = new Set<string>();
  const route = (response?: PushResponse | null) => {
    if (!response) return;
    if (response.actionIdentifier && response.actionIdentifier !== DEFAULT_ACTION_IDENTIFIER) return;
    const identifier = response.notification?.request?.identifier;
    if (!identifier || seen.has(identifier)) return;
    const tap = validateTap(response.notification?.request?.content?.data);
    if (!tap) return;
    seen.add(identifier);
    try { open(tap); }
    finally { try { os.clearLastNotificationResponse?.(); } catch {} }
  };
  const listener = os.addNotificationResponseReceivedListener(route);
  try { route(os.getLastNotificationResponse?.()); }
  catch (error) { listener.remove(); throw error; }
  return () => listener.remove();
}

export function registrationBody(token: string, scope: PushScope, platform: string) {
  if (!TOKEN.test(token)) throw new Error('The platform did not return a valid push token.');
  if (!PUSH_SCOPES.includes(scope)) throw new Error('Choose who this computer may alert you about.');
  return { token, scope, platform: platform.slice(0, 32) };
}
