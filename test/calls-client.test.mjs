import test from 'node:test';
import assert from 'node:assert/strict';
import { callAccept, callCurrent, callFrame, callSee, callSignal, callSignals, callSource, callStreamUrl, readCallFrameMessage } from '../src/assistant/calls.ts';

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
