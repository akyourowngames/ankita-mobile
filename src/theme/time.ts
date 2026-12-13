const MINUTE = 60_000, HOUR = 3_600_000, DAY = 86_400_000;

/** Compact age label shared by every list; the desktop list needs it without UI imports. */
export function relativeTime(value: string | null | undefined, now = Date.now()): string {
  const time = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(time)) return '';
  const elapsed = Math.max(0, now - time);
  if (elapsed < MINUTE) return 'Just now';
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  return new Date(time).toLocaleDateString();
}
