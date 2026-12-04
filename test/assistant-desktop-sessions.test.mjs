import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import policy from '../src/assistant/companionPolicy.cjs';
import { desktopSessionList, desktopSessionRead, desktopSessionEvents, desktopSessionSend, desktopSessionApproval, desktopSessionStop } from '../src/assistant/desktopSessions.ts';

const desktopRoot = process.env.ANKITA_DESKTOP_REPO || path.resolve('..', 'copilot-chat'); // Test discovery only.
const { PhonePairing } = await import(pathToFileURL(path.join(desktopRoot, 'desktop/electron/phone-pairing.mjs')).href);

const safeStorage = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async value => Buffer.from(`encrypted:${value}`, 'utf8'),
  decryptStringAsync: async bytes => ({ result: Buffer.from(bytes).toString('utf8').replace(/^encrypted:/, '') }),
  getSelectedStorageBackend: () => 'fixture',
};

/** Minimal engine stand-in: real teammates, turns, transcripts and approvals without a provider. */
function createEngine() {
  const teammates = [
    { id: 'chief', name: 'Ankita', color: '#b9a27c', emoji: '✦', projectId: null, lastMessage: '', lastMessageAt: null },
    { id: 'research', name: 'Research desk', color: '#8eb8ad', emoji: '◌', projectId: null, lastMessage: '', lastMessageAt: null },
  ];
  const transcripts = new Map(teammates.map(item => [item.id, []]));
  const listeners = new Set(), turns = new Map(), turnIds = new Map(), pending = new Map(), slow = new Map(), cancelled = new Set();
  let sequence = 0;
  const emit = event => { for (const listener of listeners) listener(event); };
  const finish = (id, turnId) => { turnIds.delete(id); turns.delete(id); emit({ type: 'turn-end', threadId: id, turnId }); };
  const engine = {
    turns, turnIds, approvals: { pending },
    listTeammates: () => teammates.map(item => ({ ...item })),
    listProjects: () => [],
    listApprovals: () => [...pending].map(([requestId, entry]) => ({ requestId, threadId: entry.threadId, toolName: entry.toolName, detail: entry.detail })),
    loadThread: id => transcripts.get(id) || [],
    init: async () => {},
    onEvent: listener => { listeners.add(listener); return () => listeners.delete(listener); },
    async send(id, text) {
      const turnId = randomUUID();
      turnIds.set(id, turnId); turns.set(id, Promise.resolve());
      const thread = transcripts.get(id);
      thread.push({ id: randomUUID(), role: 'user', content: text });
      queueMicrotask(async () => {
        emit({ type: 'turn-start', threadId: id, turnId });
        if (text.includes('approve')) {
          const requestId = randomUUID();
          let decide;
          const approval = new Promise(resolve => { decide = resolve; });
          pending.set(requestId, { threadId: id, toolName: 'write_file', detail: 'Create notes.txt', resolve: decide });
          emit({ type: 'approval-request', threadId: id, turnId, requestId, toolName: 'write_file', detail: 'Create notes.txt' });
          const allowed = await approval;
          emit({ type: 'approval-resolved', requestId });
          thread.push({ id: randomUUID(), role: 'assistant', content: allowed ? 'Approved reply' : 'Denied reply' });
        } else if (text.includes('slow')) {
          await new Promise(resolve => slow.set(id, resolve));
          if (!cancelled.has(id)) thread.push({ id: randomUUID(), role: 'assistant', content: 'Slow reply' });
        } else {
          emit({ type: 'assistant-delta', threadId: id, turnId, text: 'Desktop ' });
          thread.push({ id: randomUUID(), role: 'assistant', content: `Desktop reply for ${text}` });
        }
        cancelled.delete(id); slow.delete(id);
        finish(id, turnId);
      });
      return { turnId };
    },
    respondApproval: (requestId, answer) => { const entry = pending.get(requestId); if (!entry) return false; pending.delete(requestId); entry.resolve(answer === 'yes'); return true; },
    cancel: id => { cancelled.add(id); const request = slow.get(id); if (request) request(); else for (const [requestId, entry] of pending) if (entry.threadId === id) { pending.delete(requestId); entry.resolve(false); } },
    secretHistory: { clean: value => String(value ?? '') },
  };
  return engine;
}

function transport(ca) {
  return async (input, init = {}) => {
    const url = new URL(String(input));
    const body = init.body ? Buffer.from(String(init.body)) : null;
    return await new Promise((resolve, reject) => {
      const request = https.request({
        hostname: url.hostname, port: url.port, path: `${url.pathname}${url.search}`,
        method: init.method || 'GET', headers: init.headers, ca, rejectUnauthorized: true,
      }, response => {
        const chunks = [];
        response.on('data', chunk => chunks.push(chunk));
        response.on('end', () => resolve(new Response(Buffer.concat(chunks), { status: response.statusCode || 500, headers: response.headers })));
      });
      request.on('error', reject);
      if (init.signal) {
        if (init.signal.aborted) request.destroy(new Error('cancelled'));
        else init.signal.addEventListener('abort', () => request.destroy(new Error('cancelled')), { once: true });
      }
      if (body) request.write(body);
      request.end();
    });
  };
}

async function fixture() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ankita-sessions-'));
  const engine = createEngine();
  const pairing = new PhonePairing({
    configFile: path.join(directory, 'pairing.json'), devicesFile: path.join(directory, 'devices.json'),
    safeStorage, engine, addresses: ['127.0.0.1'], hostname: 'fixture-host', platform: 'win32',
  });
  await pairing.start();
  if (pairing.state !== 'ready') throw new Error(`Fixture pairing service did not start: ${pairing.error}`);
  const fetch = transport(pairing.certificate().pem);
  const base = `https://127.0.0.1:${pairing.port}`;
  const invite = await pairing.createInvitation();
  const started = await fetch(`${base}/v1/ankita-companion/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: invite.code, deviceName: 'Krish phone', platform: 'android' }) });
  const startedJson = await started.json();
  await pairing.respondPairing(startedJson.requestId, true, 'chief');
  const claimed = await fetch(`${base}/v1/ankita-companion/pair/${startedJson.requestId}`, { headers: { 'x-pair-secret': startedJson.secret } });
  const claimedJson = await claimed.json();
  const token = claimedJson.token;
  return {
    pairing, engine, token, deviceId: claimedJson.device.id, fetch, config: { enabled: true, baseUrl: base },
    close: async () => { await pairing.close(); await fs.rm(directory, { recursive: true, force: true }); },
  };
}

async function waitFor(check, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error('Timed out waiting for the fixture session');
}

test('the companion policy admits only the six session shapes', () => {
  const base = 'https://192.168.1.20:8443/v1/ankita-companion';
  const allowed = [['/sessions', 'GET'], ['/sessions/chief', 'GET'], ['/sessions/chief/events?after=3', 'GET'], ['/sessions/chief/events', 'DELETE'], ['/sessions/chief/messages', 'POST'], [`/sessions/chief/approvals/${'a'.repeat(36)}`, 'POST'], ['/sessions/chief/stop', 'POST']];
  for (const [pathname, method] of allowed) assert.ok(policy.companionTarget(`${base}${pathname}`, method).href.endsWith(pathname), `${method} ${pathname}`);
  const denied = [['/sessions/chief', 'POST'], ['/sessions/chief', 'DELETE'], ['/sessions/chief/events', 'POST'], ['/sessions/../chief', 'GET'], ['/sessions/chief/events?after=x', 'GET'], ['/sessions/chief/messages/extra', 'POST'], ['/sessions/chief/approvals/short', 'POST'], ['/sessions/a/b', 'GET']];
  for (const [pathname, method] of denied) assert.throws(() => policy.companionTarget(`${base}${pathname}`, method), `${method} ${pathname}`);
});

test('a paired phone lists, reads and messages any teammate', async () => {
  const f = await fixture();
  const signal = new AbortController().signal;
  try {
    const listed = await desktopSessionList(f.config, f.token, f.fetch, signal);
    assert.deepEqual(listed.sessions.map(item => item.id).sort(), ['chief', 'research']);
    assert.ok(listed.sessions.every(item => item.running === false && item.pendingApprovals === 0));

    const sent = await desktopSessionSend(f.config, f.token, 'research', 'Hello from the phone', f.fetch, signal);
    assert.equal(typeof sent.turnId, 'string');
    const read = await waitFor(async () => {
      const result = await desktopSessionRead(f.config, f.token, 'research', f.fetch, signal);
      return result.messages.some(message => message.content === 'Hello from the phone') && !result.session.running ? result : null;
    });
    assert.ok(read.messages.some(message => message.content === 'Desktop reply for Hello from the phone'));
    const busy = await desktopSessionSend(f.config, f.token, 'chief', 'slow work', f.fetch, signal);
    await waitFor(() => f.engine.turns.has('chief'));
    await assert.rejects(desktopSessionSend(f.config, f.token, 'chief', 'again', f.fetch, signal), /already replying/);
    assert.equal(await desktopSessionStop(f.config, f.token, 'chief', f.fetch, signal), true);
    await waitFor(() => !f.engine.turns.has('chief'));
    assert.ok(busy.turnId);
    await assert.rejects(desktopSessionRead(f.config, f.token, 'missing-agent', f.fetch, signal), /HTTP 404/);
  } finally { await f.close(); }
});

test('events watch a desktop-started turn and an approval can be answered once', async () => {
  const f = await fixture();
  const signal = new AbortController().signal;
  try {
    await desktopSessionEvents(f.config, f.token, 'chief', 0, f.fetch, signal);
    const started = await f.engine.send('chief', 'approve this action');
    let cursor = 0, seen = [], waiting = null;
    await waitFor(async () => {
      const update = await desktopSessionEvents(f.config, f.token, 'chief', cursor, f.fetch, signal);
      assert.equal(update.reset, false);
      for (const event of update.events) seen.push(event);
      cursor = update.sequence;
      if (update.pending.length) waiting = update.pending[0];
      return waiting ? true : null;
    });
    assert.equal(waiting.name, 'write_file');
    assert.ok(seen.some(event => event.type === 'approval' && event.name === 'write_file'));
    const sequences = seen.map(event => event.sequence);
    assert.deepEqual(sequences, [...sequences].sort((a, b) => a - b));
    await desktopSessionApproval(f.config, f.token, 'chief', waiting.requestId, true, f.fetch, signal);
    await assert.rejects(desktopSessionApproval(f.config, f.token, 'chief', waiting.requestId, false, f.fetch, signal), error => error.code === 'desktop_pending');
    await waitFor(() => !f.engine.turns.has('chief'));
    const final = await desktopSessionEvents(f.config, f.token, 'chief', cursor, f.fetch, signal);
    assert.equal(final.running, false);
    assert.equal(final.pending.length, 0);
    assert.ok(final.events.some(event => event.type === 'done'));
    assert.ok(final.events.some(event => event.type === 'approval-resolved'));
    assert.ok(started.turnId);
  } finally { await f.close(); }
});

test('a revoked phone reports a re-pair fault instead of a generic failure', async () => {
  const f = await fixture();
  try {
    await f.pairing.revokeDevice(f.deviceId);
    await assert.rejects(desktopSessionList(f.config, f.token, f.fetch, new AbortController().signal), error => error.code === 'desktop_revoked');
  } finally { await f.close(); }
});

test('rate limits and removed phones map to safe recovery faults', async () => {
  const connection = { enabled: true, baseUrl: 'https://192.168.1.20:8443' };
  const limited = async () => new Response(JSON.stringify({ error: 'wait' }), { status: 429, headers: { 'content-type': 'application/json' } });
  await assert.rejects(desktopSessionList(connection, 'a'.repeat(43), limited, new AbortController().signal), error => error.code === 'desktop_rate_limited');
  const revoked = async () => new Response('{}', { status: 401 });
  await assert.rejects(desktopSessionList(connection, 'a'.repeat(43), revoked, new AbortController().signal), error => error.code === 'desktop_revoked');
});
