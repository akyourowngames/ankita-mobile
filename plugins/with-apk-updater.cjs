const { withAndroidManifest } = require('expo/config-plugins');
const INSTALL_PERMISSION = 'android.permission.REQUEST_INSTALL_PACKAGES';

function applyUpdateManifest(manifest) {
  const permissions = manifest.manifest['uses-permission'] ||= [];
  if (!permissions.some(item => item.$?.['android:name'] === INSTALL_PERMISSION)) permissions.push({ $: { 'android:name': INSTALL_PERMISSION } });
  return manifest;
}

module.exports = config => withAndroidManifest(config, mod => {
  applyUpdateManifest(mod.modResults);
  return mod;
});
module.exports.applyUpdateManifest = applyUpdateManifest;
