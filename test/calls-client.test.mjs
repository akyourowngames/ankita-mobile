import test from 'node:test';
import assert from 'node:assert/strict';
import { callAccept, callAct, callCurrent, callFrame, callReasons, callSee, callSignal, callSignals, callSource, callStreamUrl, declineTarget, parseCallLink, pendingCallAction, readCallFrameMessage, reasonDraftText, ringOptions } from '../src/assistant/calls.ts';

const LINK = { enabled: true, baseUrl: 'https://192.168.1.10:8443', fingerprint: 'AA:BB', pairedAt: '2026-12-10' };
const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64')}`;

function transportFor(handler) {
  const calls = [];
  const transport = async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method, body: options.body ? JSON.parse(options.body) : null, headers: options.headers });
    return new Response(JSON.stringify(handler(String(url), options)), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { calls, transport };
}

test('a call state is sanitised and the client posts the paired key', async () => {
  const { calls, transport } = transportFor(() => ({ call: { id: 'call-1', phase: 'active', threadName: 'Chief', message: 'x'.repeat(500), source: 'screen', videoReady: true },
    video: { ready: true, source: 'screen', capabilities: ['camera', 'screen', 'see'] } }));
  const state = await callCurrent(LINK, 'phone-key', transport, new AbortController().signal);
  assert.equal(state.call.phase, 'active');
  assert.equal(state.call.source, 'screen');
  assert.equal(state.call.message.length, 240, 'the message is bounded');
  assert.deepEqual(state.video.capabilities, ['camera', 'screen', 'see']);
  assert.match(calls[0].url, /\/calls\/current$/);
  assert.equal(calls[0].headers.authorization, 'Bearer phone-key');
});

test('accept, source and frames use the documented routes and shapes', async () => {
  const { calls, transport } = transportFor(url => url.endsWith('/frame')
    ? { frame: { jpeg, at: 5, source: 'camera' } }
    : url.endsWith('/see') ? {} : { call: { id: 'call-1', phase: 'active', threadName: 'Chief', message: '', source: 'camera', videoReady: true } });
  const signal = new AbortController().signal;
  await callAccept(LINK, 'k', transport, signal, 'call-1');
  await callSource(LINK, 'k', transport, signal, 'call-1', 'screen');
  assert.deepEqual(calls[0].body, { id: 'call-1' });
  assert.deepEqual(calls[1].body, { id: 'call-1', source: 'screen' });
  assert.deepEqual(await callFrame(LINK, 'k', transport, signal), { jpeg, at: 5, source: 'camera' });
  await callSee(LINK, 'k', transport, signal, 'call-1', jpeg);
  assert.equal(calls.at(-1).url.endsWith('/calls/see'), true);
  await assert.rejects(callSee(LINK, 'k', transport, signal, 'call-1', 'not a jpeg'), /JPEG/);
  await assert.rejects(callSee(LINK, 'k', transport, signal, 'call-1', `data:image/jpeg;base64,${'A'.repeat(500000)}`), /too large/);
});

test('an empty frame is null, never a broken image', async () => {
  const { transport } = transportFor(() => ({ frame: null }));
  assert.equal(await callFrame(LINK, 'k', transport, new AbortController().signal), null);
});

test('signaling posts offer and ICE, and reads answers with a cursor', async () => {
  const { calls, transport } = transportFor(url => url.includes('/calls/signal?after=4')
    ? { signals: [{ n: 5, kind: 'answer', payload: { sdp: 'v=0' } }, { n: 6, kind: 'ice', payload: { candidate: { candidate: 'x' } } }], cursor: 6 }
    : {});
  const signal = new AbortController().signal;
  await callSignal(LINK, 'k', transport, signal, 'call-1', 'offer', { sdp: 'v=0' });
  assert.deepEqual(calls[0].body, { id: 'call-1', kind: 'offer', payload: { sdp: 'v=0' } });
  assert.equal(calls[0].url.endsWith('/calls/signal'), true);
  const data = await callSignals(LINK, 'k', transport, signal, 4);
  assert.equal(data.cursor, 6);
  assert.deepEqual(data.signals.map(item => item.kind), ['answer', 'ice']);
  assert.equal(data.audio, null, 'an older desktop without audio telemetry still parses');
});

test('the signal poll carries the live mic level and stage', async () => {
  const { transport } = transportFor(() => ({ signals: [], cursor: 9, audio: { state: 'listening', level: 412.6, gate: 300, extra: 'ignored' } }));
  const data = await callSignals(LINK, 'k', transport, new AbortController().signal, 9);
  assert.deepEqual(data.audio, { state: 'listening', level: 412.6, gate: 300 });
});

test('the live stream rides the paired root and rejects stale ids', () => {
  assert.equal(callStreamUrl(LINK, 'call-12345678'), 'https://192.168.1.10:8443/v1/ankita-companion/calls/stream?call=call-12345678');
  assert.throws(() => callStreamUrl(LINK, 'bad id'), /no longer current/);
});

test('stream messages are only accepted as JPEG frame pushes', () => {
  const b64 = jpeg.split(',')[1];
  assert.equal(readCallFrameMessage(JSON.stringify({ t: 'frame', jpeg: b64 })), b64);
  assert.equal(readCallFrameMessage(JSON.stringify({ t: 'frame', jpeg: 'AAAA' })), null, 'not a JPEG payload');
  assert.equal(readCallFrameMessage('not json'), null);
  assert.equal(readCallFrameMessage(JSON.stringify({ t: 'state', jpeg: b64 })), null, 'other message kinds are ignored');
  assert.equal(readCallFrameMessage(JSON.stringify({ t: 'frame', jpeg: b64 + 'x'.repeat(409600) })), null, 'oversized frames are dropped');
});

test('a ringing call carries a bounded reason card and target window', async () => {
  const { transport } = transportFor(() => ({ call: { id: 'call-12345678', phase: 'ringing', threadName: 'Chief', message: 'x', source: 'camera', videoReady: false,
    target: 'Build log',
    reason: { id: 'reason-1', reason: 'Build failed on main', detail: 'd'.repeat(500), urgency: 'urgent', delivery: 'ring',
      threadId: 'chief', at: '2026-12-13T10:00:00Z', expiresAt: '2026-12-14T10:00:00Z', rearmAt: null,
      chips: [{ kind: 'job', text: 'Nightly build' }, { kind: 'x', text: 'y'.repeat(80) }, { kind: 'z', text: 'one' }, { kind: 'w', text: 'two' }, { kind: 'v', text: 'three' }],
      actions: ['approve', 'snooze', 'bogus'] } } }));
  const state = await callCurrent(LINK, 'k', transport, new AbortController().signal);
  const reason = state.call.reason;
  assert.equal(reason.urgency, 'urgent');
  assert.equal(reason.detail.length, 240);
  assert.equal(reason.chips.length, 4);
  assert.equal(reason.chips[1].text.length, 40);
  assert.deepEqual(reason.actions, ['approve', 'snooze']);
  assert.equal(state.call.target, 'Build log');
  assert.equal(reason.threadId, 'chief');
  assert.equal(reason.at, '2026-12-13T10:00:00.000Z');
  assert.equal(reason.rearmAt, null);
  const broken = transportFor(() => ({ call: { id: 'call-12345678', phase: 'ringing', reason: { id: 'bad id', reason: 'x' } } }));
  assert.equal((await callCurrent(LINK, 'k', broken.transport, new AbortController().signal)).call.reason, null);
});

test('reason actions post to the paired root and listings are bounded', async () => {
  const { calls, transport } = transportFor(url => url.endsWith('/calls/act') ? { status: 'resolved' } : {
    reasons: [{ id: 'reason-1', reason: 'Build failed', urgency: 'normal', actions: ['decline'] }],
    state: { presence: 'away', quietHours: '22:00-07:00', day: '2026-12-13', spent: { normal: 1, urgent: 0 }, caps: { normal: 3, urgent: 3 }, held: 2, rulesEnabled: 1, mode: 'auto' },
    proposals: [{ id: 'rule-9', name: 'Nightly build', urgency: 'normal', trigger: { kind: 'job-failed' }, reasonTemplate: 'The {name} run failed', proposedAt: '2026-12-13T09:00:00Z' }, {}, { id: '../x' }],
  });
  const signal = new AbortController().signal;
  assert.equal((await callAct(LINK, 'k', transport, signal, 'reason-1', 'approve')).status, 'resolved');
  assert.deepEqual(calls[0].body, { reasonId: 'reason-1', action: 'approve' });
  assert.equal(calls[0].url.endsWith('/calls/act'), true);
  const listing = await callReasons(LINK, 'k', transport, signal);
  assert.equal(listing.reasons.length, 1);
  assert.equal(listing.state?.presence, 'away');
  assert.equal(listing.state?.held, 2);
  assert.equal(listing.proposals.length, 1);
  assert.equal(listing.state?.day, '2026-12-13');
  assert.deepEqual(listing.proposals[0], { id: 'rule-9', name: 'Nightly build', urgency: 'normal', trigger: 'job-failed', reasonTemplate: 'The {name} run failed', proposedAt: '2026-12-13T09:00:00.000Z' });
  await assert.rejects(callAct(LINK, 'k', transport, signal, 'bad id', 'approve'), /no longer current/);
  assert.equal((await callAct(LINK, 'k', transport, signal, 'rule-9', 'accept-rule')).status, 'resolved');
  assert.deepEqual(calls.at(-1).body, { reasonId: 'rule-9', action: 'accept-rule' });
  await assert.rejects(callAct(LINK, 'k', transport, signal, 'reason-1', 'explode'), /not supported/);
});

test('ring options map urgency and mute the native sound in the foreground', () => {
  assert.deepEqual(ringOptions({ urgency: 'urgent' }, false), { urgency: 'urgent', silent: false });
  assert.deepEqual(ringOptions({ urgency: 'silent' }, true), { urgency: 'normal', silent: true });
  assert.deepEqual(ringOptions(undefined, false), { urgency: 'normal', silent: false });
});

test('call links only accept the chiefcall route and a known answer hint', () => {
  assert.deepEqual(parseCallLink('chiefcall://call/call-12345678'), { id: 'call-12345678', action: null });
  assert.deepEqual(parseCallLink('chiefcall://call/call-12345678?a=answer'), { id: 'call-12345678', action: 'answer' });
  assert.deepEqual(parseCallLink('chiefcall://call/call-12345678/?a=decline'), { id: 'call-12345678', action: 'decline' });
  assert.equal(parseCallLink('chiefcall://other/call-12345678'), null);
  assert.equal(parseCallLink('https://call/call-12345678'), null);
  assert.equal(parseCallLink('chiefcall://call/call-12345678?a=maybe'), null);
  assert.equal(parseCallLink('chiefcall://call/call-12345678?x=1'), null);
  assert.equal(parseCallLink('chiefcall://call/a/b'), null);
});

test('a pending notification answer applies once to the exact ringing call', () => {
  const call = { id: 'call-12345678', phase: 'ringing', reason: { id: 'reason-1' } };
  assert.equal(pendingCallAction({ id: 'call-12345678', action: 'answer', at: 1000 }, call, 2000, 30000), 'answer');
  assert.equal(pendingCallAction({ id: 'call-other', action: 'answer', at: 1000 }, call, 2000, 30000), null);
  assert.equal(pendingCallAction({ id: 'call-12345678', action: 'answer', at: 1000 }, call, 40000, 30000), null, 'stale hints expire');
  assert.equal(pendingCallAction({ id: 'call-12345678', action: 'decline', at: 1000 }, { ...call, phase: 'active' }, 2000, 30000), null);
  assert.deepEqual(declineTarget(call), { reasonId: 'reason-1' });
  assert.deepEqual(declineTarget({ id: 'call-1', phase: 'ringing' }), { callId: 'call-1' });
  assert.equal(declineTarget(null), null);
  assert.match(reasonDraftText({ reason: 'Build failed on main' }), /Build failed on main/);
});
