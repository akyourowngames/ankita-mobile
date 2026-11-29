import { FINGERPRINT_PATTERN } from './pairingProtocol.ts';
import type { DesktopLink } from './types.ts';

export type DesktopHealth = 'none' | 'repair' | 'ready';

/** A pairing without a fingerprint cannot be pinned, so it must be paired again. */
export function desktopHealth(desktop: DesktopLink): DesktopHealth {
  if (!desktop.baseUrl) return 'none';
  return FINGERPRINT_PATTERN.test(desktop.fingerprint || '') ? 'ready' : 'repair';
}
