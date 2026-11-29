import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { APK_POLICY, UPDATE_CONFIG, RELEASE_SOURCE } from '../src/updates/config.ts';

const root = new URL('../', import.meta.url);
const require = createRequire(import.meta.url);

test('native and JavaScript update policies share repository, asset limits and filename suffix', () => {
  assert.equal(RELEASE_SOURCE.web, `https://github.com/${APK_POLICY.repository}`);
  assert.equal(UPDATE_CONFIG.maxApkBytes, APK_POLICY.maxApkBytes);
  assert.equal(UPDATE_CONFIG.apkSuffix, APK_POLICY.apkSuffix);
  assert.ok(APK_POLICY.maxCacheBytes >= APK_POLICY.maxApkBytes);
  assert.ok(APK_POLICY.bufferBytes < APK_POLICY.maxApkBytes);
  assert.ok(APK_POLICY.readTimeoutMs < APK_POLICY.downloadTimeoutMs);
  assert.deepEqual(APK_POLICY.redirectHosts, ['release-assets.githubusercontent.com', 'objects.githubusercontent.com']);
});

test('Android update permission plugin is idempotent and does not add storage permissions', () => {
  const { applyUpdateManifest } = require('../plugins/with-apk-updater.cjs');
  const manifest = { manifest: { 'uses-permission': [{ $: { 'android:name': 'android.permission.INTERNET' } }], application: [{}] } };
  applyUpdateManifest(manifest);
  applyUpdateManifest(manifest);
  assert.deepEqual(manifest.manifest['uses-permission'].map(item => item.$['android:name']), ['android.permission.INTERNET', 'android.permission.REQUEST_INSTALL_PACKAGES']);
  assert.deepEqual(manifest.manifest.application, [{}]);
});

test('local updater is registered for Android and survives Expo prebuild', async () => {
  const read = async name => JSON.parse(await fs.readFile(new URL(name, root), 'utf8'));
  const module = await read('modules/ankita-updater/expo-module.config.json');
  assert.deepEqual(module.platforms, ['android']);
  assert.deepEqual(module.android.modules, ['com.chief.mobile.updater.AnkitaUpdaterModule']);
  const app = await read('app.json');
  assert.ok(app.expo.plugins.includes('./plugins/with-apk-updater.cjs'));
  const manifest = await fs.readFile(new URL('android/app/src/main/AndroidManifest.xml', root), 'utf8');
  assert.equal(manifest.match(/android\.permission\.REQUEST_INSTALL_PACKAGES/g)?.length, 1);
});
