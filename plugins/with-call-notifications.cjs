const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const FULL_SCREEN = 'android.permission.USE_FULL_SCREEN_INTENT';
const RINGTONE = 'ankita_ringtone.mp3';
const SCHEME = 'chiefcall';

function addPermission(manifest) {
  manifest['uses-permission'] = manifest['uses-permission'] || [];
  if (!manifest['uses-permission'].some(item => item?.$?.['android:name'] === FULL_SCREEN)) {
    manifest['uses-permission'].push({ $: { 'android:name': FULL_SCREEN } });
  }
}

function addCallScheme(manifest) {
  const app = (manifest.application || [])[0];
  if (!app) return;
  const activity = (app.activity || []).find(item => item?.$?.['android:name'] === '.MainActivity');
  if (!activity) return;
  activity['intent-filter'] = activity['intent-filter'] || [];
  const hasScheme = activity['intent-filter'].some(filter => (filter?.data || []).some(data => data?.$?.['android:scheme'] === SCHEME));
  if (hasScheme) return;
  activity['intent-filter'].push({
    action: [{ $: { 'android:action': 'android.intent.action.VIEW' } }],
    category: [{ $: { 'android:category': 'android.intent.category.DEFAULT' } }, { $: { 'android:category': 'android.intent.category.BROWSABLE' } }],
    data: [{ $: { 'android:scheme': SCHEME } }],
  });
}

module.exports = function withCallNotifications(config) {
  config = withAndroidManifest(config, cfg => {
    const manifest = cfg.modResults.manifest;
    addPermission(manifest);
    addCallScheme(manifest);
    return cfg;
  });
  config = withDangerousMod(config, ['android', async cfg => {
    const source = path.join(cfg.modRequest.projectRoot, 'assets', 'sounds', 'ringtone.mp3');
    const targetDir = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'raw');
    if (fs.existsSync(source)) {
      fs.mkdirSync(targetDir, { recursive: true });
      fs.copyFileSync(source, path.join(targetDir, RINGTONE));
    }
    return cfg;
  }]);
  return config;
};
