import { APP_VERSION } from '../constants/appConfig.ts';
import { compareVersions } from './releases.ts';

export type ReleaseHighlight = { title: string; detail: string; destination?: 'providers' | 'privacy' | 'work' | 'updates' | 'assistant' | 'tasks' };
export type ReleaseNotes = { version: string; title: string; highlights: ReleaseHighlight[] };
export const RELEASE_HISTORY: ReleaseNotes[] = [
  { version: '2.2.0', title: 'Stay up to date, without the interruption', highlights: [
    { title: 'Quiet update checks', detail: 'Ankita checks for new releases when you open the app. You choose when to leave your work and update.', destination: 'updates' },
    { title: 'See what changed', detail: 'A short introduction explains the changes since the version you last viewed. Read it now or come back later.' },
    { title: 'Find it without the digging', detail: 'Search chats, tasks, notes, memories and finished files together. Tap the search icon, or use Ctrl / ⌘ K with a keyboard. Searches stay on your device.' },
    { title: 'A little less to keep in your head', detail: 'Your workspace brings upcoming tasks forward, with quick task and note capture. It stays compact on phones and opens into two columns on larger screens.', destination: 'assistant' },
    { title: 'Know what comes next', detail: 'Tasks are grouped by overdue, today, upcoming and no date. Complete one in your workspace or open it to make a change.', destination: 'tasks' },
  ] },
  { version: '2.1.1', title: 'A more reliable connection', highlights: [
    { title: 'Android connections fixed', detail: 'Provider and model checks can send requests correctly on Android again.', destination: 'providers' },
    { title: 'Better provider setup', detail: 'Kilo uses its current gateway. Cancel a check without losing what you typed, and see clearer connection errors.', destination: 'providers' },
  ] },
  { version: '2.1.0', title: 'Your work stays with you', highlights: [
    { title: 'Saved on your device', detail: 'Saved credentials and selected files survive app restarts. Private keys stay out of conversation exports.', destination: 'privacy' },
    { title: 'You approve the changes', detail: 'Review phone-tool actions before they change your saved information.' },
    { title: 'Pick up longer work', detail: 'Use a paired worker for persistent requests, recovery and completed files.', destination: 'work' },
  ] },
];

export function changesSince(lastSeen: string | null, current = APP_VERSION): ReleaseNotes[] {
  return RELEASE_HISTORY.filter(release => {
    const relativeToCurrent = compareVersions(release.version, current);
    if (relativeToCurrent === null || relativeToCurrent > 0) return false;
    return lastSeen === null ? release.version === current : compareVersions(release.version, lastSeen) === 1;
  });
}
