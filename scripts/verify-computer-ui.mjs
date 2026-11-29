import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { createWebServer } from './serve-web.mjs';

// Browser-only fixtures: no network, no real provider, no real desktop.
const PHONE = { width: 390, height: 844 }; // CSS viewport fixture.
const SMALL_PHONE = { width: 320, height: 640 }; // Narrow regression fixture.
const WIDE = { width: 1024, height: 800 }; // Two-pane fixture (window >= 960).
const TIMEOUT_MS = 20_000;
const TOUCH_PX = 44;
const STORAGE_KEY = 'chief.mobile.state.v1';
const TAB_SECRET_PREFIX = 'chief.tab-secret.';
const DESKTOP_KEY = 'assistant.desktop';
const FIXTURE_TOKEN = 'fixture-phone-key-never-used-over-the-network';
const FINGERPRINT = `${'AB:'.repeat(31)}CD`;
const DESKTOP_ORIGIN = 'https://192.168.1.20:8443';
const COMPANION = `${DESKTOP_ORIGIN}/v1/ankita-companion`;
const REQUEST_ID = '11111111-2222-3333-4444-555555555555';
const artifactDir = process.env.ANKITA_COMPUTER_UI_ARTIFACT_DIR || await fs.mkdtemp(path.join(os.tmpdir(), 'ankita-computer-mobile-ui-'));

const capabilities = { version: 1, tools: ['desktop_run'], approvals: true, sessions: true, computer: 'Studio desktop', device: { id: 'fixture-device', name: 'Phone' }, teammate: { id: 'chief', name: 'Ankita' }, fingerprint: FINGERPRINT };
const sessionList = { computer: 'Studio desktop', sessions: [
  { id: 'chief', name: 'Ankita', color: '#b9a27c', emoji: '✦', projectId: null, projectName: null, lastMessage: 'Prepared the plan', lastMessageAt: new Date(Date.now() - 120000).toISOString(), running: false, pendingApprovals: 1 },
  { id: 'research', name: 'Research desk', color: '#8eb8ad', emoji: '◌', projectId: null, projectName: 'Notes', lastMessage: 'Reading sources', lastMessageAt: new Date(Date.now() - 60000).toISOString(), running: true, pendingApprovals: 0 },
] };
const sessionView = id => ({ session: { id, name: id === 'chief' ? 'Ankita' : 'Research desk', color: null, emoji: null, projectId: null, projectName: null, running: id === 'research', turnId: null },
  messages: [{ id: 'm1', role: 'user', content: 'Plan the trip' }, { id: 'm2', role: 'assistant', content: id === 'chief' ? 'Desktop reply for Plan the trip' : 'Reading sources now' }], tools: [], pending: id === 'chief' ? [{ requestId: REQUEST_ID, name: 'write_file', detail: 'Create notes.txt in the workspace' }] : [], truncated: false });
const eventsView = id => ({ id, sequence: 0, oldestSequence: 1, reset: false, running: id === 'research', turnId: null, pending: id === 'chief' ? [{ requestId: REQUEST_ID, name: 'write_file', detail: 'Create notes.txt in the workspace' }] : [], events: [] });

const web = createWebServer();
await new Promise(resolve => web.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: PHONE });
const page = await context.newPage();
page.setDefaultTimeout(TIMEOUT_MS);
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(error.message));
const button = name => page.getByRole('button', { name, exact: true });
const shot = async name => { await fs.mkdir(artifactDir, { recursive: true }); await page.screenshot({ path: path.join(artifactDir, `${name}.png`) }); };
let revoked = false, companionRequests = 0;
const relayPaths = [];
const answers = { messages: { turnId: null }, approvals: { accepted: true }, stop: { stopped: false }, push: { registered: false, scope: null }, register: { registered: true, scope: 'all' } };

await page.route('**/__chief/session', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: 'fixture-session' }) }));
await page.route('**/__chief_companion', async route => {
  companionRequests += 1;
  const request = JSON.parse(route.request().postData() || '{}');
  const url = new URL(String(request.url || ''));
  const suffix = url.pathname.slice('/v1/ankita-companion'.length) || '/';
  const method = String(request.method || 'GET');
  relayPaths.push(`${method} ${suffix}`);
  if (process.env.COMPUTER_VERIFY_DEBUG) console.log(`RELAY ${method} ${suffix}`);
  const reply = body => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  if (revoked) return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Pair this phone with the desktop first.' }) });
  if (suffix === '/capabilities') return reply(capabilities);
  if (suffix === '/push') return reply(answers.push);
  if (suffix === '/push/register') return reply(answers.register);
  if (suffix === '/sessions') return reply(sessionList);
  if (/^\/sessions\/[a-z-]+$/.test(suffix)) return reply(sessionView(suffix.split('/')[2]));
  if (/^\/sessions\/[a-z-]+\/events$/.test(suffix)) { if (method === 'DELETE') return reply({ watching: false }); return reply(eventsView(suffix.split('/')[2])); }
  if (/^\/sessions\/[a-z-]+\/messages$/.test(suffix)) return reply(answers.messages);
  if (/^\/sessions\/[a-z-]+\/approvals\/[0-9a-f-]+$/.test(suffix)) return reply(answers.approvals);
  if (/^\/sessions\/[a-z-]+\/stop$/.test(suffix)) return reply(answers.stop);
  return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'fixture' }) });
});

const openSettings = async () => { if (await button('Conversations').count()) await button('Conversations').click(); await button('Settings').click(); await button('Close sidebar').waitFor({ state: 'hidden' }); };
const openComputer = async () => {
  await openSettings(); await button('Computer sessions').click();
  try { await page.getByRole('button', { name: /^Open Ankita/ }).waitFor(); }
  catch (error) {
    await fs.mkdir(artifactDir, { recursive: true });
    await page.screenshot({ path: path.join(artifactDir, 'debug-computer.png') }).catch(() => {});
    console.error('COMPUTER_DEBUG', JSON.stringify({ requests: companionRequests, paths: relayPaths.slice(-12), text: (await page.locator('body').innerText()).slice(0, 700), artifacts: artifactDir }));
    throw error;
  }
};
try {
  await page.goto(`http://127.0.0.1:${web.address().port}/`);
  await button('Get started').waitFor();
  await button('Get started').click();
  await page.getByRole('textbox', { name: 'Your name', exact: true }).fill('Verification');
  await button('Continue').click();
  await button('Set up my provider').click();
  await button('Add Custom provider').click();
  await page.getByRole('textbox', { name: 'Provider name', exact: true }).fill('Fixture provider');
  await page.getByRole('textbox', { name: 'API base URL', exact: true }).fill('https://provider.invalid/v1');
  const keySwitch = page.getByRole('switch', { name: 'API key required' });
  if (await keySwitch.isChecked()) await keySwitch.click();
  await page.getByRole('textbox', { name: 'Model ID', exact: true }).fill('fixture-model');
  await button('Save provider').click();
  await button('Start chatting').waitFor();
  await button('Start chatting').click();
  await page.addInitScript(({ storageKey, prefix, desktopKey, token, origin, fingerprint }) => {
    const state = JSON.parse(localStorage.getItem(storageKey));
    state.assistant.desktop = { enabled: true, baseUrl: origin, name: 'Studio desktop', deviceId: 'fixture-device', deviceName: 'Verification’s Android phone', teammateName: 'Ankita', fingerprint, pairedAt: Date.now() };
    localStorage.setItem(storageKey, JSON.stringify(state));
    localStorage.setItem(prefix + desktopKey, token);
  }, { storageKey: STORAGE_KEY, prefix: TAB_SECRET_PREFIX, desktopKey: DESKTOP_KEY, token: FIXTURE_TOKEN, origin: DESKTOP_ORIGIN, fingerprint: FINGERPRINT });
  await page.reload();
  await page.getByRole('textbox', { name: 'Message', exact: true }).waitFor();
  await openComputer();
  await page.getByText('Research desk', { exact: true }).first().waitFor();
  await page.getByText('Prepared the plan', { exact: true }).first().waitFor();
  await shot('01-computer-list-390');

  await page.getByRole('button', { name: /^Open Ankita/ }).click();
  await page.getByText('Desktop reply for Plan the trip', { exact: true }).waitFor();
  await page.getByText('Approval needed', { exact: true }).waitFor();
  await page.getByText('Write File', { exact: true }).waitFor();
  const card = await button('Allow once').boundingBox(), decline = await button('Decline').boundingBox();
  assert.ok(card && decline && card.height >= TOUCH_PX && decline.height >= TOUCH_PX, 'Approval actions are comfortable tap targets');
  assert.ok(card.y !== decline.y || card.x !== decline.x, 'Approval actions stack instead of overlapping at 390px');
  await button('Review').click();
  await page.getByText('Review action', { exact: true }).waitFor();
  await page.getByText('Create notes.txt in the workspace', { exact: true }).last().waitFor();
  await button('Allow once').last().click();
  await page.getByText('Allow once', { exact: true }).waitFor({ state: 'hidden' }).catch(() => {});
  await page.getByLabel('Close review').click().catch(() => {});
  await page.getByText('Allowed on the computer.', { exact: true }).waitFor();
  await shot('02-computer-session-390');

  await page.setViewportSize(SMALL_PHONE);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Computer session fits 320px');
  await shot('03-computer-session-320');
  await page.setViewportSize(WIDE);
  await button('Back').click();
  await page.getByRole('button', { name: /^Open Research desk/ }).click();
  await page.getByText('Reading sources now', { exact: true }).waitFor();
  assert.equal(await page.getByText('Computer', { exact: true }).count() > 0, true, 'The list stays visible beside the detail on wide screens');
  assert.equal(await page.getByRole('button', { name: /^Open Ankita/ }).count(), 1, 'Two-pane keeps the list mounted');
  await shot('04-computer-two-pane-1024');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Two-pane fits the window');

  revoked = true;
  const before = companionRequests;
  await openComputer();
  await page.getByText('Phone disconnected', { exact: true }).waitFor();
  const stoppedAt = companionRequests;
  await page.waitForTimeout(6000);
  assert.equal(companionRequests, stoppedAt, `Revoked state must stop polling (was ${before}, then ${stoppedAt})`);
  await shot('05-computer-revoked-390');
  assert.deepEqual(pageErrors, []);
  console.log('COMPUTER_UI_OK: list, session, approval card and review, 320px fit, 1024px two-pane, revoked stop');
  console.log(`COMPUTER_UI_ARTIFACTS=${artifactDir}`);
} finally {
  await browser.close();
  await new Promise(resolve => web.close(resolve));
  if (!process.argv.includes('--keep-artifacts')) {
    assert.equal(path.dirname(await fs.realpath(artifactDir)), await fs.realpath(os.tmpdir()), 'Cleanup stays inside the temporary directory');
    await fs.rm(artifactDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}
