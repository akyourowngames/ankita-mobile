import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTap, registrationBody, expoProjectId } from '../src/assistant/pushPayload.ts';
import policy from '../src/assistant/companionPolicy.cjs';

const TOKEN = 'ExponentPushToken[fixture]';

test('notification taps open only a known session and kind', () => {
  assert.deepEqual(validateTap({ kind: 'approval', sessionId: 'chief' }), { sessionId: 'chief', kind: 'approval' });
  assert.deepEqual(validateTap({ kind: 'finished', sessionId: 'research' }), { sessionId: 'research', kind: 'finished' });
  assert.equal(validateTap({ kind: 'other', sessionId: 'chief' }), null);
  assert.equal(validateTap({ kind: 'approval', sessionId: '../chief' }), null);
  assert.equal(validateTap({ kind: 'approval', sessionId: 'a/b' }), null);
  assert.equal(validateTap(null), null);
});

test('registration bodies are strict and bounded', () => {
  assert.deepEqual(registrationBody(TOKEN, 'all', 'android'), { token: TOKEN, scope: 'all', platform: 'android' });
  assert.throws(() => registrationBody('bad', 'all', 'android'), /valid push token/);
  assert.throws(() => registrationBody(TOKEN, 'everyone', 'android'), /alert/);
  assert.equal(registrationBody(TOKEN, 'assigned', 'x'.repeat(80)).platform.length, 32);
});

test('the Expo project id is accepted only when it looks real', () => {
  const previous = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  process.env.EXPO_PUBLIC_EAS_PROJECT_ID = '123e4567-e89b-12d3-a456-426614174000';
  assert.equal(expoProjectId(), '123e4567-e89b-12d3-a456-426614174000');
  process.env.EXPO_PUBLIC_EAS_PROJECT_ID = 'not-a-project';
  assert.equal(expoProjectId(), '');
  if (previous === undefined) delete process.env.EXPO_PUBLIC_EAS_PROJECT_ID; else process.env.EXPO_PUBLIC_EAS_PROJECT_ID = previous;
});

test('the companion policy admits only explicit push routes', () => {
  const base = 'https://192.168.1.20:8443/v1/ankita-companion';
  assert.ok(policy.companionTarget(`${base}/push`, 'GET'));
  assert.ok(policy.companionTarget(`${base}/push/register`, 'POST'));
  assert.ok(policy.companionTarget(`${base}/push/register`, 'DELETE'));
  assert.throws(() => policy.companionTarget(`${base}/push`, 'POST'));
  assert.throws(() => policy.companionTarget(`${base}/push/register`, 'GET'));
  assert.throws(() => policy.companionTarget(`${base}/push/other`, 'POST'));
});

test('call taps require a plausible call id and never open a session', async () => {
  assert.deepEqual(validateTap({ kind: 'call', callId: 'call-12345678', sessionId: 'chief' }), { kind: 'call', callId: 'call-12345678', sessionId: 'chief' });
  assert.equal(validateTap({ kind: 'call', callId: 'x' }), null);
  assert.equal(validateTap({ kind: 'call' }), null);
});

test('quiet card taps require a reason id and may open their thread', () => {
  assert.deepEqual(validateTap({ kind: 'card', reasonId: 'reason-1', sessionId: 'chief' }), { kind: 'card', reasonId: 'reason-1', sessionId: 'chief' });
  assert.deepEqual(validateTap({ kind: 'card', reasonId: 'reason-1' }), { kind: 'card', reasonId: 'reason-1', sessionId: '' });
  assert.equal(validateTap({ kind: 'card' }), null);
  assert.equal(validateTap({ kind: 'card', reasonId: '../x' }), null);
});

test('reason routes are explicitly allowed for the paired phone', () => {
  const base = 'https://192.168.1.20:8443/v1/ankita-companion';
  assert.ok(policy.companionTarget(`${base}/calls/reasons`, 'GET'));
  assert.ok(policy.companionTarget(`${base}/calls/act`, 'POST'));
  assert.throws(() => policy.companionTarget(`${base}/calls/reasons`, 'POST'));
  assert.throws(() => policy.companionTarget(`${base}/calls/act`, 'GET'));
});
