import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCompanionPin, setCompanionPin, companionPinFor, clearCompanionPin, pinnedOrigins, pinOrigin } from '../src/api/companionPin.ts';
import { resolveCompanionMode } from '../src/api/companionTransport.ts';
import { desktopHealth } from '../src/assistant/desktopLink.ts';
import { companionResponse } from '../src/api/companionResponse.ts';
import { readJSON } from '../src/api/readJSON.ts';

const FINGERPRINT = `${'AB:'.repeat(31)}CD`; // 32 bytes rendered as colon-separated hex.
const PIN = `${'ab'.repeat(31)}cd`;
const SIGNAL = new AbortController().signal;

test('pins are stored per origin and normalize fingerprints', () => {
  setCompanionPin('https://192.168.1.20:8443', FINGERPRINT);
  setCompanionPin('https://10.0.0.5:9000', 'cd'.repeat(32));
  assert.equal(companionPinFor('https://192.168.1.20:8443/v1/ankita-companion'), PIN);
  assert.equal(companionPinFor('https://10.0.0.5:9000'), 'cd'.repeat(32));
  assert.equal(companionPinFor('https://192.168.1.99:8443'), '', 'origins never share a pin');
  assert.equal(normalizeCompanionPin('short'), '');
  assert.equal(pinOrigin('not a url'), '');
  assert.deepEqual(pinnedOrigins().sort(), ['https://10.0.0.5:9000', 'https://192.168.1.20:8443']);
  clearCompanionPin('https://192.168.1.20:8443');
  assert.equal(companionPinFor('https://192.168.1.20:8443'), '');
});

test('the transport fails closed without a pin or the native module', () => {
  assert.equal(resolveCompanionMode({ platform: 'web', hasNative: false, hasPin: false, dev: false, preview: false }), 'relay');
  assert.equal(resolveCompanionMode({ platform: 'ios', hasNative: false, hasPin: true, dev: false, preview: false }), 'system');
  assert.equal(resolveCompanionMode({ platform: 'android', hasNative: true, hasPin: true, dev: false, preview: false }), 'pinned');
  assert.throws(() => resolveCompanionMode({ platform: 'android', hasNative: true, hasPin: false, dev: false, preview: false }), /Pair this computer again/);
  assert.throws(() => resolveCompanionMode({ platform: 'android', hasNative: false, hasPin: true, dev: false, preview: false }), /cannot verify/);
  assert.equal(resolveCompanionMode({ platform: 'android', hasNative: false, hasPin: true, dev: true, preview: true }), 'system', 'development preview only');
  assert.throws(() => resolveCompanionMode({ platform: 'android', hasNative: false, hasPin: true, dev: false, preview: true }), /cannot verify/);
});

test('a saved pairing without a fingerprint is marked for repair', () => {
  assert.equal(desktopHealth({ enabled: true, baseUrl: '' }), 'none');
  assert.equal(desktopHealth({ enabled: true, baseUrl: 'https://192.168.1.20:8443', fingerprint: '' }), 'repair');
  assert.equal(desktopHealth({ enabled: true, baseUrl: 'https://192.168.1.20:8443', fingerprint: FINGERPRINT }), 'ready');
});

test('pinned responses stay readable JSON with a byte ceiling', async () => {
  const data = await readJSON(companionResponse(200, '{"sessions":[]}', 'application/json'), SIGNAL, 1024, 'The computer');
  assert.deepEqual(data, { sessions: [] });
  assert.equal(companionResponse(202, '{}').ok, true);
  assert.equal(companionResponse(409, '{}').ok, false);
  await assert.rejects(readJSON(companionResponse(200, JSON.stringify({ text: 'x'.repeat(200) })), SIGNAL, 80, 'The computer'), /too large/);
  await assert.rejects(readJSON(companionResponse(200, 'not json'), SIGNAL, 1024, 'The computer'), /invalid JSON/);
});
