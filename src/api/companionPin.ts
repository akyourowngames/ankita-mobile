import config from '../constants/companion.json' with { type: 'json' };

// One pin per paired computer origin. A single global value could be
// overwritten mid-pairing by another origin's polling loop.
const pins = new Map<string, string>();

export function pinOrigin(value: unknown): string {
  try {
    const url = new URL(String(value ?? ''));
    return ['https:', 'http:'].includes(url.protocol) ? url.origin.toLowerCase() : '';
  } catch { return ''; }
}

export function normalizeCompanionPin(value: unknown): string {
  const raw = String(value ?? '').replace(/:/g, '').trim().toLowerCase();
  return /^[0-9a-f]{64}$/.test(raw) ? raw : '';
}

export function setCompanionPin(origin: unknown, value: unknown) {
  const key = pinOrigin(origin);
  if (!key) return;
  pins.delete(key);
  const normalized = normalizeCompanionPin(value);
  if (!normalized) return;
  pins.set(key, normalized);
  while (pins.size > config.maxPinnedOrigins) {
    const oldest = pins.keys().next().value;
    if (oldest === undefined) break;
    pins.delete(oldest);
  }
}

export function companionPinFor(origin: unknown): string {
  const key = pinOrigin(origin);
  if (!key) return '';
  const value = pins.get(key);
  if (value === undefined) return '';
  pins.delete(key); pins.set(key, value);
  return value;
}

export function clearCompanionPin(origin: unknown) {
  pins.delete(pinOrigin(origin));
}

export function pinnedOrigins(): string[] {
  return [...pins.keys()];
}
