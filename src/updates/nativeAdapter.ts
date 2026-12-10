import type { InstallerAdapter } from './installController.ts';

// Shape of the local Expo module (modules/ankita-updater); kept dependency-free
// so tests can drive the adapter with a fake module in Node.
export type UpdaterProgress = { requestId: string; phase: 'downloading' | 'verifying'; received: number; total: number };
export type UpdaterModule = {
  download(requestId: string, version: string, bytes: number, sha256: string): Promise<{ version: string; bytes: number }>;
  cancel(requestId: string): Promise<void>;
  install(): Promise<'permission-required' | 'installation-requested'>;
  openSettings(): Promise<void>;
  addListener(event: 'progress', listener: (event: UpdaterProgress) => void): { remove(): void };
};

/** Null when the native module is absent (web, iOS, a development build without it). */
export function createUpdaterAdapter(module: UpdaterModule | null): InstallerAdapter | null {
  if (!module) return null;
  return {
    download: request => module.download(request.requestId, request.version, request.bytes, request.sha256),
    cancel: requestId => module.cancel(requestId),
    install: () => module.install(),
    openSettings: () => module.openSettings(),
    subscribe: listener => {
      const subscription = module.addListener('progress', listener);
      return () => subscription.remove();
    },
  };
}
