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

/** Approval/finished taps open a session; call taps ring; cards open their thread. */
export function validateTap(data: unknown): PushTap | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  if (record.kind === 'call') {
    if (typeof record.callId !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(record.callId)) return null;
    return { sessionId: typeof record.sessionId === 'string' && SESSION_ID.test(record.sessionId) ? record.sessionId : '', kind: 'call', callId: record.callId };
  }
  if (record.kind === 'card') {
    if (typeof record.reasonId !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(record.reasonId)) return null;
    const sessionId = typeof record.sessionId === 'string' && SESSION_ID.test(record.sessionId) ? record.sessionId : '';
    return { kind: 'card', sessionId, reasonId: record.reasonId };
  }
  if (record.kind !== 'approval' && record.kind !== 'finished') return null;
  if (typeof record.sessionId !== 'string' || !SESSION_ID.test(record.sessionId)) return null;
  return { sessionId: record.sessionId, kind: record.kind };
}

export function registrationBody(token: string, scope: PushScope, platform: string) {
  if (!TOKEN.test(token)) throw new Error('The platform did not return a valid push token.');
  if (!PUSH_SCOPES.includes(scope)) throw new Error('Choose who this computer may alert you about.');
  return { token, scope, platform: platform.slice(0, 32) };
}
