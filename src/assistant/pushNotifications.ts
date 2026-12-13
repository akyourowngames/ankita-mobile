import { Platform } from 'react-native';
import { companionURL } from './desktop.ts';
import { expoProjectId, registrationBody, validateTap, type PushScope } from './pushPayload.ts';
import type { AssistantState } from './types.ts';

type Notifications = typeof import('expo-notifications');
export { expoProjectId, validateTap } from './pushPayload.ts';

async function announce(os: Notifications, platform: string) {
  os.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });
  if (platform === 'android') {
    await os.setNotificationChannelAsync('ankita-computer', { name: 'Computer agent updates', importance: os.AndroidImportance.DEFAULT });
    await os.setNotificationChannelAsync('ankita-cards', { name: 'Quiet updates', importance: os.AndroidImportance.DEFAULT, showBadge: false });
  }
}

async function granted(os: Notifications) {
  const permission = await os.getPermissionsAsync();
  if (permission.granted || permission.ios?.status === os.IosAuthorizationStatus.PROVISIONAL) return true;
  if (!permission.canAskAgain) return false;
  const next = await os.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: false, allowBadge: false } });
  return next.granted || next.ios?.status === os.IosAuthorizationStatus.PROVISIONAL;
}

export async function registerDesktopPush(options: {
  connection: AssistantState['desktop']; key: string; scope: PushScope; transport: typeof fetch; signal: AbortSignal;
  projectId?: string; platform?: string; load?: () => Promise<Notifications>;
}): Promise<PushScope> {
  const projectId = options.projectId ?? expoProjectId();
  if (!projectId) throw new Error('Add the Expo project ID to build push notifications.');
  const platform = options.platform ?? Platform.OS;
  const os = await (options.load ?? (() => import('expo-notifications')))();
  await announce(os, platform);
  if (!await granted(os)) throw new Error('Notification permission was denied. Enable notifications in phone settings.');
  let token: { data?: unknown };
  try { token = await os.getExpoPushTokenAsync({ projectId }); }
  catch { throw new Error('Push registration failed. Check the Expo project, push credentials and connection.'); }
  const body = registrationBody(String(token.data ?? ''), options.scope, platform);
  const response = await options.transport(`${companionURL(options.connection.baseUrl)}/push/register`, {
    method: 'POST', headers: { authorization: `Bearer ${options.key}`, 'content-type': 'application/json' },
    body: JSON.stringify(body), signal: options.signal, redirect: 'error', credentials: 'omit',
  });
  if (!response.ok) throw new Error('The computer rejected notification registration.');
  return options.scope;
}

export async function unregisterDesktopPush(options: { connection: AssistantState['desktop']; key: string; transport: typeof fetch; signal: AbortSignal }) {
  const response = await options.transport(`${companionURL(options.connection.baseUrl)}/push/register`, {
    method: 'DELETE', headers: { authorization: `Bearer ${options.key}` }, signal: options.signal, redirect: 'error', credentials: 'omit',
  });
  if (!response.ok && response.status !== 401) throw new Error('The computer did not confirm. Try again.');
}

export async function attachDesktopPushTaps(open: (sessionId: string) => void, load: () => Promise<Notifications> = () => import('expo-notifications')): Promise<() => void> {
  const os = await load();
  let disposed = false;
  const seen = new Set<string>();
  const route = (response: Awaited<ReturnType<Notifications['getLastNotificationResponse']>>) => {
    if (disposed || !response) return;
    const target = validateTap(response.notification.request.content.data);
    if (!target || seen.has(response.notification.request.identifier)) return;
    seen.add(response.notification.request.identifier);
    if (target.kind === 'card') { if (target.sessionId) open(target.sessionId); return; } // Quiet cards open their thread.
    if (target.kind !== 'call') open(target.sessionId); // A call rings from the live call poll, not a session open.
    os.clearLastNotificationResponse?.();
  };
  const listener = os.addNotificationResponseReceivedListener(route);
  try { route(os.getLastNotificationResponse()); }
  catch (error) { listener.remove(); throw error; }
  return () => { disposed = true; listener.remove(); };
}
