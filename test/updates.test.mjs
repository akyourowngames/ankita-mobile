import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { APP_VERSION } from '../src/constants/appConfig.ts';
import { initialState, restoreState } from '../src/core/state.ts';
import { UPDATE_CONFIG, RELEASE_SOURCE } from '../src/updates/config.ts';
import { compareVersions, parseRelease, checkForUpdate, shouldCheckForUpdate, shouldAutoDownload } from '../src/updates/releases.ts';
import { changesSince, RELEASE_HISTORY } from '../src/updates/history.ts';

const version = '9.2.0';
const assetName = `Ankita-${version}-android.apk`;
const release = () => ({ tag_name: `v${version}`, name: 'A useful release', draft: false, prerelease: false, html_url: `${RELEASE_SOURCE.web}/releases/tag/v${version}`, published_at: '2026-11-05T11:32:52Z', body: 'New things.\nNothing is installed without your approval.', assets: [{ name: assetName, size: 60_000_000, state: 'uploaded', digest: `sha256:${'a'.repeat(64)}`, browser_download_url: `${RELEASE_SOURCE.web}/releases/download/v${version}/${assetName}` }] });

test('stable semantic versions compare numerically and reject ambiguous values', () => {
  assert.equal(compareVersions('2.10.0', '2.9.9'), 1);  assert.equal(compareVersions('2.1.1', '2.1.1'), 0);
  assert.equal(compareVersions('1.99.99', '2.0.0'), -1);
  for (const invalid of ['v2.1.1', '2.1', '02.1.1', '2.1.1-beta', '2.1.1+local', 'Infinity.1.1', '9007199254740992.1.1']) assert.equal(compareVersions(invalid, APP_VERSION), null);
});

test('published releases accept only the configured project and matching APK', () => {
  const parsed = parseRelease(release());
  assert.equal(parsed.version, version);
  assert.equal(parsed.android.url, release().assets[0].browser_download_url);
  assert.equal(parsed.android.sha256, 'a'.repeat(64));
  for (const changed of [{ draft: true }, { prerelease: true }, { tag_name: 'v9.2.0-beta' }, { html_url: 'https://example.org/releases/tag/v9.2.0' }, { published_at: 'not a date' }]) assert.throws(() => parseRelease({ ...release(), ...changed }));
});

test('missing or unsafe assets cannot become install links', () => {
  for (const changed of [{ browser_download_url: 'javascript:alert(1)' }, { browser_download_url: `${RELEASE_SOURCE.web}.evil.test/releases/download/v${version}/${assetName}` }, { browser_download_url: `${release().assets[0].browser_download_url}?token=secret` }, { digest: null }, { size: -1 }, { size: UPDATE_CONFIG.maxApkBytes + 1 }, { name: '../update.apk' }, { state: 'new' }]) {
    assert.equal(parseRelease({ ...release(), assets: [{ ...release().assets[0], ...changed }] }).android, null);
  }
  assert.equal(parseRelease({ ...release(), assets: [] }).android, null);
  assert.equal(parseRelease({ ...release(), assets: [release().assets[0], release().assets[0]] }).android, null);
});

test('release copy is bounded and has no HTML interpretation', () => {
  const parsed = parseRelease({ ...release(), name: 'x'.repeat(1000), body: '<script>not executable</script>' + 'y'.repeat(UPDATE_CONFIG.maxNotesChars) });
  assert.ok(parsed.title.length <= UPDATE_CONFIG.maxTitleChars);
  assert.equal(parsed.notes.length, UPDATE_CONFIG.maxNotesChars);
  assert.match(parsed.notes, /^<script>/);
});

test('automatic checks respect opt-out, interval and future clock skew', () => {
  const now = 100_000_000;
  assert.equal(shouldCheckForUpdate({ automaticChecks: false, lastCheckedAt: null }, now), false);
  assert.equal(shouldCheckForUpdate({ automaticChecks: true, lastCheckedAt: null }, now), true);
  assert.equal(shouldCheckForUpdate({ automaticChecks: true, lastCheckedAt: now - 1 }, now), false);
  assert.equal(shouldCheckForUpdate({ automaticChecks: true, lastCheckedAt: now - UPDATE_CONFIG.checkIntervalMs }, now), true);
  assert.equal(shouldCheckForUpdate({ automaticChecks: true, lastCheckedAt: now + 1 }, now), true);
});

test('upgrade migration retains chats and preferences without inventing a prior version', () => {
  const old = initialState();
  delete old.updates;
  old.settings.name = 'Kept profile';
  const restored = restoreState(JSON.stringify(old));
  assert.equal(restored.settings.name, old.settings.name);
  assert.deepEqual(restored.updates, { automaticChecks: true, automaticDownloads: true, lastSeenVersion: null, lastCheckedAt: null });
  const saved = { ...restored, updates: { automaticChecks: false, automaticDownloads: false, lastSeenVersion: APP_VERSION, lastCheckedAt: 42 } };
  assert.deepEqual(restoreState(JSON.stringify(saved)).updates, saved.updates);
  assert.deepEqual(restoreState(JSON.stringify({ ...old, updates: { automaticChecks: 'yes', lastSeenVersion: 'corrupt', lastCheckedAt: -1 } })).updates, restored.updates);
});

test('what changed includes skipped versions but never repeats seen or future changes', () => {
  assert.deepEqual(changesSince(APP_VERSION, APP_VERSION), []);
  assert.deepEqual(changesSince('99.0.0', APP_VERSION), []);
  assert.deepEqual(changesSince(null, APP_VERSION).map(item => item.version), [APP_VERSION]);
  assert.ok(changesSince('2.0.0', APP_VERSION).length > 1);
  assert.ok(RELEASE_HISTORY.every((item, index) => index === 0 || compareVersions(RELEASE_HISTORY[index - 1].version, item.version) === 1));
});

test('live release request is credential-free and reports a newer stable version', async () => {
  const requests = [];
  const server = http.createServer((req, res) => { requests.push(req.headers); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(release())); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const result = await checkForUpdate(async (url, options) => {
      assert.equal(url, RELEASE_SOURCE.api);
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
      assert.equal(options.referrerPolicy, 'no-referrer');
      return fetch(`http://127.0.0.1:${server.address().port}`, options);
    }, new AbortController().signal);
    assert.equal(result.status, 'available');
    assert.equal(result.release.version, version);
    assert.equal(requests[0].authorization, undefined);
    assert.equal(requests[0].cookie, undefined);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('up-to-date and development versions never offer a downgrade', async () => {
  const fetcher = async () => Response.json(release());
  assert.equal((await checkForUpdate(fetcher, new AbortController().signal, version)).status, 'current');
  assert.equal((await checkForUpdate(fetcher, new AbortController().signal, '10.0.0')).status, 'current');
});

test('cancelling an in-flight request ignores a late response', async () => {
  const controller = new AbortController();
  let resolve;
  const pending = checkForUpdate(() => new Promise(done => { resolve = done; }), controller.signal);
  controller.abort();
  await assert.rejects(pending, error => error.name === 'AbortError');
  resolve(Response.json(release()));
});

test('release checks time out even when the transport ignores cancellation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = checkForUpdate(() => new Promise(() => {}), new AbortController().signal);
  t.mock.timers.tick(UPDATE_CONFIG.requestTimeoutMs);
  await assert.rejects(pending, /took too long/);
});

test('request failures are safe, bounded and cancellable', async () => {
  const signal = new AbortController().signal;
  for (const status of [401, 403, 404, 429, 500]) await assert.rejects(checkForUpdate(async () => new Response('sensitive remote details', { status }), signal), error => !error.message.includes('sensitive'));
  await assert.rejects(checkForUpdate(async () => new Response('x'.repeat(UPDATE_CONFIG.maxMetadataBytes + 1)), signal), /could not|couldn’t|too large/i);
  await assert.rejects(checkForUpdate(async () => { throw new Error('private network details'); }, signal), error => !error.message.includes('private network'));
  const aborted = new AbortController(); aborted.abort();
  let called = false;
  await assert.rejects(checkForUpdate(async () => { called = true; return Response.json(release()); }, aborted.signal));
  assert.equal(called, false);
});

test('automatic downloads fire once per version and never overrule a cancel or failure', () => {
  const parsed = parseRelease(release(), APP_VERSION);
  const preferences = { automaticChecks: true, automaticDownloads: true };
  const base = { status: 'available', release: parsed, supported: true, installStatus: 'idle', preferences, attemptedVersion: null };
  assert.equal(shouldAutoDownload(base), true);
  assert.equal(shouldAutoDownload({ ...base, attemptedVersion: version }), false, 'one attempt per version');
  assert.equal(shouldAutoDownload({ ...base, installStatus: 'error' }), false, 'a failure stays manual');
  assert.equal(shouldAutoDownload({ ...base, installStatus: 'ready' }), false);
  assert.equal(shouldAutoDownload({ ...base, preferences: { ...preferences, automaticDownloads: false } }), false);
  assert.equal(shouldAutoDownload({ ...base, preferences: { ...preferences, automaticChecks: false } }), false);
  assert.equal(shouldAutoDownload({ ...base, supported: false }), false, 'no native updater means no download');
  assert.equal(shouldAutoDownload({ ...base, status: 'checking' }), false);
  assert.equal(shouldAutoDownload({ ...base, release: null }), false);
});
