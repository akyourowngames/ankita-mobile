import { APP_NAME } from '../constants/appConfig.ts';

import APK_POLICY from '../../modules/ankita-updater/policy.json' with { type: 'json' };

export { APK_POLICY }; // Bytes and milliseconds: one compiled policy shared with the native downloader.
const REPOSITORY = APK_POLICY.repository;
export const RELEASE_SOURCE = {
  web: `https://github.com/${REPOSITORY}`,
  api: `https://api.github.com/repos/${REPOSITORY}/releases/latest`,
} as const;
export const UPDATE_CONFIG = {
  checkIntervalMs: 6 * 60 * 60 * 1000,
  requestTimeoutMs: 12_000,
  maxMetadataBytes: 512 * 1024,
  maxApkBytes: APK_POLICY.maxApkBytes,
  maxTitleChars: 120,
  maxNotesChars: 12_000,
  apkPrefix: APP_NAME,
  apkSuffix: APK_POLICY.apkSuffix,
} as const; // Milliseconds, bytes and characters: keep foreground checks infrequent and release data bounded.
export const UPDATE_MESSAGES = {
  unavailable: 'Could not check for updates. Check your connection and try again.',
  invalid: 'The update details could not be verified. Try again later.',
  limited: 'The release service is busy. Try checking again later.',
  timeout: 'The update check took too long. Try again when your connection is stronger.',
  openFailed: 'Could not open the release page. Check your connection and try again.',
} as const;
