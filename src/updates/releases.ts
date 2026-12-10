import { APP_VERSION } from '../constants/appConfig.ts';
import { abortable } from '../api/abortable.ts';
import { readJSON } from '../api/readJSON.ts';
import { RELEASE_SOURCE, UPDATE_CONFIG, UPDATE_MESSAGES } from './config.ts';

const STABLE_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const SHA256_DIGEST = /^sha256:([a-f0-9]{64})$/i;
export type ReleaseAsset = { name: string; url: string; bytes: number; sha256: string };
export type AppRelease = { version: string; title: string; url: string; publishedAt: number; notes: string; android: ReleaseAsset | null };
export type UpdateResult = { status: 'available' | 'current'; release: AppRelease };
export type UpdatePreferences = { automaticChecks: boolean; automaticDownloads: boolean; lastSeenVersion: string | null; lastCheckedAt: number | null };
export const DEFAULT_UPDATE_PREFERENCES: UpdatePreferences = { automaticChecks: true, automaticDownloads: true, lastSeenVersion: null, lastCheckedAt: null };

export function compareVersions(left: string, right: string): number | null {
  const parse = (value: string) => {
    if (!STABLE_VERSION.test(value)) return null;
    const parts = value.split('.').map(Number);
    return parts.every(Number.isSafeInteger) ? parts : null;
  };
  const a = parse(left), b = parse(right);
  if (!a || !b) return null;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  return 0;
}

export function restoreUpdatePreferences(value: unknown): UpdatePreferences {
  const data = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return {
    automaticChecks: typeof data.automaticChecks === 'boolean' ? data.automaticChecks : DEFAULT_UPDATE_PREFERENCES.automaticChecks,
    automaticDownloads: typeof data.automaticDownloads === 'boolean' ? data.automaticDownloads : DEFAULT_UPDATE_PREFERENCES.automaticDownloads,
    lastSeenVersion: typeof data.lastSeenVersion === 'string' && compareVersions(data.lastSeenVersion, APP_VERSION) !== null ? data.lastSeenVersion : null,
    lastCheckedAt: typeof data.lastCheckedAt === 'number' && Number.isSafeInteger(data.lastCheckedAt) && data.lastCheckedAt >= 0 ? data.lastCheckedAt : null,
  };
}

export function shouldCheckForUpdate(preferences: Pick<UpdatePreferences, 'automaticChecks' | 'lastCheckedAt'>, now: number): boolean {
  return preferences.automaticChecks && (preferences.lastCheckedAt === null || now < preferences.lastCheckedAt || now - preferences.lastCheckedAt >= UPDATE_CONFIG.checkIntervalMs);
}

/** Fetch a newly discovered release once per version; a cancel or failure stays manual. */
export function shouldAutoDownload(input: {
  status: string; release: AppRelease | null; supported: boolean; installStatus: string;
  preferences: Pick<UpdatePreferences, 'automaticChecks' | 'automaticDownloads'>; attemptedVersion: string | null;
}): boolean {
  const release = input.release;
  return input.status === 'available' && !!release?.android && input.supported && input.installStatus === 'idle'
    && input.preferences.automaticChecks && input.preferences.automaticDownloads && input.attemptedVersion !== release.version;
}

export class UpdateError extends Error {}

export function parseRelease(value: unknown): AppRelease {
  if (!value || typeof value !== 'object') throw new UpdateError(UPDATE_MESSAGES.invalid);
  const data = value as Record<string, unknown>;
  const tag = typeof data.tag_name === 'string' ? data.tag_name : '';
  const version = tag.startsWith('v') ? tag.slice(1) : '';
  const publishedAt = typeof data.published_at === 'string' ? Date.parse(data.published_at) : NaN;
  const url = `${RELEASE_SOURCE.web}/releases/tag/${tag}`;
  if (compareVersions(version, APP_VERSION) === null || data.draft !== false || data.prerelease !== false || data.html_url !== url || !Number.isFinite(publishedAt) || !Array.isArray(data.assets)) throw new UpdateError(UPDATE_MESSAGES.invalid);
  const name = `${UPDATE_CONFIG.apkPrefix}-${version}${UPDATE_CONFIG.apkSuffix}`;
  const candidates = data.assets.filter((asset: unknown) => !!asset && typeof asset === 'object' && (asset as Record<string, unknown>).name === name);
  let android: ReleaseAsset | null = null;
  if (candidates.length === 1) {
    const asset = candidates[0] as Record<string, unknown>;
    const digest = typeof asset.digest === 'string' ? SHA256_DIGEST.exec(asset.digest) : null;
    const download = `${RELEASE_SOURCE.web}/releases/download/${tag}/${name}`;
    if (asset.browser_download_url === download && asset.state === 'uploaded' && digest && typeof asset.size === 'number' && Number.isSafeInteger(asset.size) && asset.size > 0 && asset.size <= UPDATE_CONFIG.maxApkBytes) android = { name, url: download, bytes: asset.size, sha256: digest[1].toLowerCase() };
  }
  return {
    version, url, publishedAt, android,
    title: (typeof data.name === 'string' && data.name.trim() ? data.name.trim() : `${UPDATE_CONFIG.apkPrefix} ${version}`).slice(0, UPDATE_CONFIG.maxTitleChars),
    notes: typeof data.body === 'string' ? data.body.slice(0, UPDATE_CONFIG.maxNotesChars) : '',
  };
}

export async function checkForUpdate(fetcher: typeof fetch, signal: AbortSignal, currentVersion = APP_VERSION): Promise<UpdateResult> {
  signal.throwIfAborted();
  const controller = new AbortController();
  let timedOut = false;
  const cancel = () => controller.abort();
  signal.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, UPDATE_CONFIG.requestTimeoutMs);
  try {
    const response = await abortable(fetcher(RELEASE_SOURCE.api, { method: 'GET', headers: { Accept: 'application/vnd.github+json' }, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal }), controller.signal);
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new UpdateError(response.status === 403 || response.status === 429 ? UPDATE_MESSAGES.limited : UPDATE_MESSAGES.unavailable);
    }
    const release = parseRelease(await readJSON(response, controller.signal, UPDATE_CONFIG.maxMetadataBytes, 'The release service'));
    return { status: compareVersions(release.version, currentVersion) === 1 ? 'available' : 'current', release };
  } catch (error) {
    signal.throwIfAborted();
    if (timedOut) throw new UpdateError(UPDATE_MESSAGES.timeout);
    if (error instanceof UpdateError) throw error;
    throw new UpdateError(UPDATE_MESSAGES.unavailable);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}
