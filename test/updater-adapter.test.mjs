import test from 'node:test';
import assert from 'node:assert/strict';
import { createUpdaterAdapter } from '../src/updates/nativeAdapter.ts';

test('the updater adapter forwards every call and progress exactly', async () => {
  const calls = [];
  let listener = null, removed = false;
  const finger = 'a'.repeat(64);
  const module = {
    download: async (...args) => { calls.push(['download', ...args]); return { version: args[1], bytes: args[2] }; },
    cancel: async id => { calls.push(['cancel', id]); },
    install: async () => { calls.push(['install']); return 'installation-requested'; },
    openSettings: async () => { calls.push(['openSettings']); },
    addListener: (event, fn) => { calls.push(['listen', event]); listener = fn; return { remove: () => { removed = true; } }; },
  };
  const adapter = createUpdaterAdapter(module);
  assert.ok(adapter);
  const events = [];
  const off = adapter.subscribe(entry => events.push(entry));
  await adapter.download({ requestId: 'r1', version: '2.2.1', bytes: 10, sha256: finger });
  await adapter.cancel('r1');
  assert.equal(await adapter.install(), 'installation-requested');
  await adapter.openSettings();
  listener({ requestId: 'r1', phase: 'downloading', received: 5, total: 10 });
  off();
  assert.deepEqual(calls, [['listen', 'progress'], ['download', 'r1', '2.2.1', 10, finger], ['cancel', 'r1'], ['install'], ['openSettings']]);
  assert.deepEqual(events, [{ requestId: 'r1', phase: 'downloading', received: 5, total: 10 }]);
  assert.equal(removed, true, 'unsubscribing removes the native listener');
  assert.equal(createUpdaterAdapter(null), null, 'no native module means no in-app installs');
});
