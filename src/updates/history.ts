import { APP_VERSION } from '../constants/appConfig.ts';
import { compareVersions } from './releases.ts';

export type ReleaseHighlight = { title: string; detail: string; destination?: 'providers' | 'privacy' | 'work' | 'updates' | 'assistant' | 'tasks' };
export type ReleaseNotes = { version: string; title: string; highlights: ReleaseHighlight[] };
export const RELEASE_HISTORY: ReleaseNotes[] = [
  { version: '2.5.1', title: 'Reasons you can act on', highlights: [
    { title: 'Quiet updates have a home', detail: 'Tap a quiet update to open Call reasons: why Ankita reached out, how urgent it is, and Approve, Decline, Snooze fifteen minutes or Text me. “Never call for this rule” is one tap away.', destination: 'updates' },
    { title: 'Allow suggested calls', detail: 'Ankita can suggest calling rules — the nightly build, a watched page, a time you choose. Nothing rings until you allow it on this screen.', destination: 'updates' },
    { title: 'Answer from the notification', detail: 'The Answer and Decline buttons now truly connect or decline, even when the app was closed. Declining a reason call resolves the reason instead of only stopping the ring.', destination: 'updates' },
    { title: 'Know today’s budget', detail: 'The screen shows normal and urgent rings used, held reasons, whether you are away, and quiet hours — the same restraint the computer promises.', destination: 'updates' },
  ] },
  { version: '2.5.0', title: 'Calls that say why', highlights: [
    { title: 'The reason comes first', detail: 'Before you answer, the ring screen says why Ankita is calling, how urgent it is, and which project or task it is about. Approve, snooze fifteen minutes or ask for text without picking up.', destination: 'updates' },
    { title: 'She can call for real reasons', detail: 'Allow rules for a failing nightly job, a finished background task, an approval that blocks work, a watched status page or a revision time you choose. Three normal and three urgent rings a day, quiet hours, and never while you are at the laptop.', destination: 'updates' },
    { title: 'Urgent is loud, normal is polite', detail: 'Urgent calls use the alarm stream and repeat once, asking once for Do-Not-Disturb access. Normal calls ring once. Silent reasons arrive as quiet cards grouped together.', destination: 'updates' },
    { title: 'One honest line afterwards', detail: 'After a connected reason call, a short factual summary is saved to memory: what it was about, how long you spoke and how the reason ended.', destination: 'updates' },
  ] },
  { version: '2.4.0', title: 'Calls you can watch live', highlights: [
    { title: 'Real live video', detail: 'The computer now streams its camera as you speak — about 12 frames a second over the paired connection — instead of sending the phone one still image at a time.', destination: 'updates' },
    { title: 'A call card on the island', detail: 'While a call rings or runs, the desktop island shows what the phone sees, the phone’s own camera when shared, the audio state and the two buttons the moment needs.', destination: 'updates' },
    { title: 'Steady picture, less radio noise', detail: 'Frames skip instead of piling up when the phone lags, and the stream stops the instant a call ends.', destination: 'updates' },
  ] },
  { version: '2.3.1', title: 'A calmer, clearer call', highlights: [
    { title: 'Full-screen video', detail: 'The call now fills the whole screen, with controls that wrap cleanly on small phones and an End button you cannot miss.', destination: 'updates' },
    { title: 'Hear the reply', detail: 'Calls use a real call audio session with the speakerphone, so replies are audible and the screen stays awake.', destination: 'updates' },
    { title: 'Your real webcam', detail: 'The computer prefers its physical webcam over virtual screen-capture cameras, so you see the room, not the desktop.', destination: 'updates' },
    { title: 'No more ghost turns', detail: 'Quiet rooms, echo and repeated “Ankita” no longer start requests. Ankita only answers when you actually say something.', destination: 'updates' },
  ] },
  { version: '2.3.0', title: 'Call your computer, and see through its eyes', highlights: [
    { title: 'A real call from your computer', detail: 'Your computer can call this phone. It rings with Ankita’s own ringtone, vibrates and takes over the screen; accept to open the call.', destination: 'updates' },
    { title: 'See the laptop camera live', detail: 'During a call the phone shows the computer’s camera, with a button to switch to its screen. Frames stay on your local network and are never saved.', destination: 'updates' },
    { title: 'Talk both ways', detail: 'Speak normally: the computer transcribes your voice, answers in the conversation you were already in, and replies by voice. Speaking over a reply stops it. A quiet foreground service keeps the call alive with the screen off.', destination: 'updates' },
    { title: 'Show your phone to the computer', detail: 'Share this phone’s camera from the call screen and the computer sees a small live preview while you talk.' },
  ] },
  { version: '2.2.1', title: 'Updates that finish inside the app', highlights: [
    { title: 'Download and install from Ankita', detail: 'When a release appears, Ankita can fetch the verified file automatically and hand it to Android’s installer. One confirmation, and your conversations stay on this device.', destination: 'updates' },
    { title: 'Checked before it runs', detail: 'The APK is compared against the published SHA-256, and the file’s package, version and signer are verified before Android will use it.', destination: 'updates' },
    { title: 'One-time signing reset', detail: 'This release introduces Ankita’s permanent release key. If you are on 2.1.x or 2.2.0, uninstall and reinstall once; every later update installs in place.' },
  ] },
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
