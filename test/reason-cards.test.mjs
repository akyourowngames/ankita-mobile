import test from 'node:test';
import assert from 'node:assert/strict';
import { loadReasonCards, actReasonCard } from '../src/assistant/reasonCards.ts';

const LINK = { enabled: true, baseUrl: 'https://192.168.1.10:8443', fingerprint: 'AA:BB', pairedAt: '2026-12-13' };
const signal = () => new AbortController().signal;
const ok = body => async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const fault = code => async () => { throw Object.assign(new Error(code), { code }); };

test('loading maps transport faults to plain copy', async () => {
  const list = await loadReasonCards(LINK, 'k', ok({ reasons: [], state: null, proposals: [] }), signal());
  assert.equal(list.ok, true);
  assert.deepEqual(list.list.reasons, []);
  const revoked = await loadReasonCards(LINK, 'k', fault('desktop_revoked'), signal());
  assert.equal(revoked.ok, false);
  assert.match(revoked.message, /Pair it again/);
  const unknown = await loadReasonCards(LINK, 'k', fault('weird'), signal());
  assert.equal(unknown.message, 'Could not load call reasons.');
});

test('acting reports one honest refreshed message for collapsed failures', async () => {
  assert.deepEqual(await actReasonCard(LINK, 'k', ok({ status: 'resolved' }), signal(), 'reason-1', 'approve'), { ok: true });
  const busy = await actReasonCard(LINK, 'k', fault('desktop_unavailable'), signal(), 'reason-1', 'approve');
  assert.equal(busy.ok, false);
  assert.match(busy.message, /may already be handled/);
  const aborted = new AbortController();
  aborted.abort();
  const stopped = await actReasonCard(LINK, 'k', fault('desktop_unavailable'), aborted.signal, 'reason-1', 'approve');
  assert.match(stopped.message, /stopped/i);
});
