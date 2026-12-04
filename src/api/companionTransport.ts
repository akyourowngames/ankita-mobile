export type CompanionMode = 'relay' | 'system' | 'pinned';

let preview = false;

/** Only call from the development UI; release builds ignore preview via `dev: false`. */
export function enableUnverifiedPreview() {
  preview = true;
}

export function unverifiedPreview(): boolean {
  return preview;
}

/**
 * Android must pin the scanned certificate. iOS and the web page keep the
 * older system-trust path (documented limitation). In a development build
 * without the native module, an explicit preview opt-in may use system trust.
 */
export function resolveCompanionMode(input: { platform: string; hasNative: boolean; hasPin: boolean; dev: boolean; preview: boolean }): CompanionMode {
  if (input.platform === 'web') return 'relay';
  if (input.platform === 'ios') return 'system';
  if (input.hasNative && input.hasPin) return 'pinned';
  if (input.dev && input.preview) return 'system';
  if (!input.hasNative) throw new Error('This build cannot verify the computer. Open the Ankita app build.');
  throw new Error('Pair this computer again with a code so the app can verify it.');
}
