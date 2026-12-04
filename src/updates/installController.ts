import { APP_VERSION } from '../constants/appConfig.ts';
import { RELEASE_SOURCE, UPDATE_CONFIG, UPDATE_MESSAGES } from './config.ts';
import { compareVersions } from './releases.ts';
import type { AppRelease } from './releases.ts';

export type InstallState = Readonly<{
  status: 'idle' | 'downloading' | 'verifying' | 'cancelling' | 'ready' | 'permission-required' | 'installation-requested' | 'installing' | 'error';
  version: string | null;
  received: number;
  total: number;
  error: string;
}>;

export interface InstallerAdapter {
  download(request: { requestId: string; version: string; bytes: number; sha256: string }): Promise<{ version: string; bytes: number }>;
  cancel(requestId: string): Promise<void>;
  install(): Promise<'permission-required' | 'installation-requested'>;
  openSettings(): Promise<void>;
  subscribe(listener: (event: { requestId: string; phase: 'downloading' | 'verifying'; received: number; total: number }) => void): () => void;
}

// Hex characters: a raw SHA-256 is exactly 32 bytes, without the release API's digest prefix.
const SHA256_HEX = /^[a-f0-9]{64}$/i;
// GitHub's stable-tag asset route; URLs are checked locally but never passed to the adapter.
const RELEASE_DOWNLOAD_PATH = '/releases/download/v';
// Opaque correlation IDs, unique across controllers in this JS runtime, without clock/OS dependencies.
const REQUEST_ID_PREFIX = 'apk-download-';
let requestSequence = 0n;
const NATIVE_ERROR_PREFIX = /^ERR_/i; // Expo may prefix native error codes; never inspect their messages.
const NATIVE_MESSAGES = {
  invalid: UPDATE_MESSAGES.invalid,
  network: 'Could not download the update. Check your connection and try again.',
  http: 'The update could not be downloaded. Try again later.',
  timeout: 'The update download took too long. Please try again.',
  cancelled: 'The update download was cancelled.',
  storage: 'Could not save the update. Check your free space and try again.',
  integrity: 'The update file could not be verified. Download it again.',
  package: 'This update is not for this app. Download it again.',
  version: 'This update version could not be verified. Check for a newer update.',
  signer: 'The update signature could not be verified. Download it again.',
  sdk: 'This update is not compatible with this Android version.',
  missing: 'The update file is missing. Download it again.',
  busy: 'Another update action is in progress. Please wait and try again.',
  launch: 'Could not open Android installation controls. Please try again.',
  permission: 'Allow this app to install updates in Android settings, then try Install again.',
} as const; // Fixed user-facing copy: native exceptions can contain private paths, URLs and server bodies.
const UNKNOWN_ERROR = 'Could not complete the update action. Please try again.';
const UNSUPPORTED_ERROR = 'In-app installation is not available on this device.';
const IDLE_STATE: InstallState = Object.freeze({ status: 'idle', version: null, received: 0, total: 0, error: '' });

type NativeCode = keyof typeof NATIVE_MESSAGES;
type Transfer = {
  requestId: string;
  version: string;
  bytes: number;
  sha256: string;
  started: boolean;
  cancelled: boolean;
  cancelSent: boolean;
};

function nativeCode(error: unknown): NativeCode | null {
  const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : null;
  if (typeof code !== 'string') return null;
  const normalized = code.replace(NATIVE_ERROR_PREFIX, '').toLowerCase();
  return Object.hasOwn(NATIVE_MESSAGES, normalized) ? normalized as NativeCode : null;
}

function safeError(error: unknown): string {
  const code = nativeCode(error);
  return code === null ? UNKNOWN_ERROR : NATIVE_MESSAGES[code];
}

function validRelease(release: AppRelease): boolean {
  if (!release || typeof release.version !== 'string' || compareVersions(release.version, APP_VERSION) !== 1) return false;
  const asset = release.android;
  const name = `${UPDATE_CONFIG.apkPrefix}-${release.version}${UPDATE_CONFIG.apkSuffix}`;
  return !!asset && typeof asset === 'object'
    && asset.name === name && asset.url === `${RELEASE_SOURCE.web}${RELEASE_DOWNLOAD_PATH}${release.version}/${name}`
    && Number.isSafeInteger(asset.bytes) && asset.bytes > 0 && asset.bytes <= UPDATE_CONFIG.maxApkBytes
    && typeof asset.sha256 === 'string' && SHA256_HEX.test(asset.sha256);
}

export class InstallController {
  private readonly adapter: InstallerAdapter | null;
  private readonly publish: (state: InstallState) => void;
  private current: InstallState = IDLE_STATE;
  private unsubscribe: (() => void) | null = null;
  private transfer: Transfer | null = null;
  private ready = false;
  private installing = false;
  private openingSettings = false;
  private disposed = false;

  constructor(adapter: InstallerAdapter | null, publish: (state: InstallState) => void) {
    this.adapter = adapter;
    this.publish = publish;
    try {
      this.unsubscribe = adapter?.subscribe(event => this.progress(event)) ?? null;
    } catch (error) {
      this.adapter = null;
      this.setState({ ...IDLE_STATE, status: 'error', error: safeError(error) });
    }
  }

  get state(): InstallState { return this.current; }
  get support(): boolean { return this.adapter !== null; }
  get supported(): boolean { return this.support; }
  get canInstall(): boolean { return this.support && this.ready && !this.blocked; }

  private get blocked(): boolean {
    return this.disposed || this.transfer !== null || this.installing || this.openingSettings;
  }

  private setState(state: InstallState): void {
    if (this.disposed) return;
    this.current = Object.freeze(state);
    this.publish(this.current);
  }

  private fail(message: string): void {
    this.setState({ ...this.current, status: 'error', error: message });
  }

  private progress(event: Parameters<Parameters<InstallerAdapter['subscribe']>[0]>[0]): void {
    const transfer = this.transfer;
    if (this.disposed || !transfer || transfer.cancelled || !event || event.requestId !== transfer.requestId) return;
    if (event.phase !== 'downloading' && event.phase !== 'verifying') return;
    if (!Number.isSafeInteger(event.received) || event.received < this.current.received || event.received > transfer.bytes || event.total !== transfer.bytes) return;
    if (this.current.status === 'verifying' && event.phase === 'downloading') return;
    this.setState({ ...this.current, status: event.phase, received: event.received });
  }

  async download(release: AppRelease): Promise<void> {
    // Gate synchronously, including against reentrant publish/adapter callbacks.
    if (this.blocked) return;
    if (!this.adapter) { this.fail(UNSUPPORTED_ERROR); return; }
    this.ready = false;
    if (!validRelease(release)) { this.fail(NATIVE_MESSAGES.invalid); return; }
    const asset = release.android!;
    requestSequence += 1n;
    const transfer: Transfer = {
      requestId: `${REQUEST_ID_PREFIX}${requestSequence}`, version: release.version,
      bytes: asset.bytes, sha256: asset.sha256.toLowerCase(), started: false, cancelled: false, cancelSent: false,
    };
    this.transfer = transfer;
    this.setState({ status: 'downloading', version: transfer.version, received: 0, total: transfer.bytes, error: '' });
    try {
      // A subscriber may cancel or dispose synchronously before native work starts.
      if (this.disposed || transfer.cancelled) return;
      transfer.started = true;
      const { requestId, version, bytes, sha256 } = transfer;
      const result = await this.adapter.download({ requestId, version, bytes, sha256 });
      if (this.disposed || this.transfer !== transfer || transfer.cancelled) return;
      if (!result || result.version !== version) { this.fail(NATIVE_MESSAGES.version); return; }
      if (result.bytes !== bytes) { this.fail(NATIVE_MESSAGES.integrity); return; }
      this.ready = true;
      this.transfer = null;
      this.setState({ status: 'ready', version, received: bytes, total: bytes, error: '' });
    } catch (error) {
      if (!this.disposed && this.transfer === transfer && !transfer.cancelled) this.fail(safeError(error));
    } finally {
      if (this.transfer === transfer) {
        this.transfer = null;
        if (transfer.cancelled) this.setState(IDLE_STATE);
      }
    }
  }

  cancel(): void {
    const transfer = this.transfer;
    if (this.disposed || !transfer || transfer.cancelled) return;
    transfer.cancelled = true;
    this.setState({ ...this.current, status: 'cancelling', error: '' });
    this.cancelNative(transfer);
  }

  private cancelNative(transfer: Transfer): void {
    if (!transfer.started || transfer.cancelSent) return;
    transfer.cancelSent = true;
    // Cancellation acknowledgement is not transfer completion. The download's finally releases the gate.
    try { void this.adapter?.cancel(transfer.requestId).catch(() => {}); } catch { /* Cleanup is best effort. */ }
  }

  async install(): Promise<void> {
    if (this.blocked) return;
    if (!this.adapter) { this.fail(UNSUPPORTED_ERROR); return; }
    if (!this.ready) { this.fail(NATIVE_MESSAGES.missing); return; }
    this.installing = true;
    this.setState({ ...this.current, status: 'installing', error: '' });
    try {
      if (this.disposed) return;
      const result = await this.adapter.install();
      if (this.disposed) return;
      if (result !== 'permission-required' && result !== 'installation-requested') {
        this.ready = false;
        this.fail(UNKNOWN_ERROR);
        return;
      }
      this.installing = false;
      // Retain the file for explicit retries: launching Android never proves the update was installed.
      this.setState({ ...this.current, status: result, error: '' });
    } catch (error) {
      if (this.disposed) return;
      const code = nativeCode(error);
      this.ready = code === 'launch' || code === 'permission';
      this.installing = false;
      this.fail(safeError(error));
    } finally {
      this.installing = false;
    }
  }

  async openSettings(): Promise<void> {
    if (this.blocked) return;
    if (!this.adapter) { this.fail(UNSUPPORTED_ERROR); return; }
    if (!this.ready) { this.fail(NATIVE_MESSAGES.missing); return; }
    this.openingSettings = true;
    try {
      await this.adapter.openSettings();
      // Returning from settings grants nothing in JS; only a later explicit install asks native again.
    } catch (error) {
      if (!this.disposed) this.fail(safeError(error));
    } finally {
      this.openingSettings = false;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const unsubscribe = this.unsubscribe;
    this.unsubscribe = null;
    try { unsubscribe?.(); } catch { /* Do not prevent transfer cleanup if the subscription has already gone. */ }
    if (this.transfer) {
      this.transfer.cancelled = true;
      this.cancelNative(this.transfer);
    }
  }
}
