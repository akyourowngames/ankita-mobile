import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { createWebServer } from './serve-web.mjs';

// Fresh README screenshots from the real web build, seeded like a phone that is
// paired with the desktop. No real provider, no real desktop, no network.
const OUT = path.resolve('docs/images');
const PHONE = { width: 390, height: 844 };
const WIDE = { width: 1024, height: 800 };
const STORAGE_KEY = 'chief.mobile.state.v1';
const TAB_SECRET = `chief.tab-secret.assistant.desktop`;
const TOKEN = 'readme-fixture-key-never-used';
const DESKTOP_ORIGIN = 'https://192.168.1.20:8443';
const FINGERPRINT = `${'AB:'.repeat(31)}CD`;
const now = Date.now();

const reasons = {
  state: { presence: 'away', quietHours: '22:00-07:00', day: '2026-12-13', spent: { normal: 1, urgent: 1 }, caps: { normal: 3, urgent: 3 }, held: 0, rulesEnabled: 2, mode: 'auto' },
  proposals: [{ id: 'rule-9', name: 'Nightly build watch', urgency: 'normal', trigger: 'job-failed', reasonTemplate: 'The {name} run failed', proposedAt: new Date(now - 3600_000).toISOString() }],
  reasons: [
    { id: 'reason-1', reason: 'Build failed on main', detail: 'test/core/startup-profile.test.mjs — 2 failures', urgency: 'urgent',
      chips: [{ kind: 'job', text: 'Nightly build' }, { kind: 'wait', text: 'waiting 12 min' }], actions: ['approve', 'decline', 'snooze', 'text'],
      delivery: 'ring', threadId: 'chief', at: new Date(now - 12 * 60_000).toISOString(), expiresAt: new Date(now + 86_400_000).toISOString(), rearmAt: null },
    { id: 'reason-2', reason: 'Toni replied to your email', detail: 'Re: launch plan — “Can we move this to Thursday?”', urgency: 'normal',
      chips: [{ kind: 'project', text: 'A.N.K.I.T.A' }], actions: ['decline', 'snooze', 'text'],
      delivery: 'card', threadId: 'chief', at: new Date(now - 2 * 3600_000).toISOString(), expiresAt: new Date(now + 86_400_000).toISOString(), rearmAt: new Date(now + 15 * 60_000).toISOString() },
  ],
};

const conversation = {
  id: 'chat-launch', title: 'Launch week', pinned: true,
  createdAt: now - 3600_000, updatedAt: now - 60_000,
  messages: [
    { id: 'm1', role: 'user', content: 'Plan the launch week. Keep it calm.', status: 'complete' },
    { id: 'm2', role: 'assistant', content: 'Three beats:\n\n1. **Monday** — publish the signed build.\n2. **Wednesday** — one post about reason cards and the live camera.\n3. **Friday** — read the replies and pick the next small thing.', status: 'complete' },
    { id: 'm3', role: 'user', content: 'What should I check first?', status: 'complete' },
    { id: 'm4', role: 'assistant', content: 'The phone rings with a reason card, and Answer actually connects. Everything else can wait.', status: 'complete' },
  ],
};

await fs.mkdir(OUT, { recursive: true });
const web = createWebServer();
await new Promise(resolve => web.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2 });
const page = await context.newPage();
page.setDefaultTimeout(20_000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const button = name => page.getByRole('button', { name, exact: true });
const shot = async name => {
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, name) });
  console.log('SHOT', name);
};

await page.route('**/__chief/session', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: 'fixture-session' }) }));
await page.route('**/__chief_companion', route => {
  const request = JSON.parse(route.request().postData() || '{}');
  const suffix = new URL(String(request.url || '')).pathname.slice('/v1/ankita-companion'.length) || '/';
  const reply = body => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  if (suffix === '/capabilities') return reply({ version: 1, tools: ['desktop_run'], approvals: true, sessions: true, computer: 'Studio desktop', device: { id: 'fixture-device', name: 'Phone' }, teammate: { id: 'chief', name: 'Ankita' }, fingerprint: FINGERPRINT });
  if (suffix === '/calls/reasons') return reply(reasons);
  if (suffix === '/push') return reply({ registered: false, scope: null });
  if (suffix === '/push/register') return reply({ registered: true, scope: 'all' });
  return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'fixture' }) });
});

try {
  await page.goto(`http://127.0.0.1:${web.address().port}/`);
  await button('Get started').waitFor();
  await button('Get started').click();
  await page.getByRole('textbox', { name: 'Your name', exact: true }).fill('Krish');
  await button('Continue').click();
  await button('Set up my provider').click();
  await button('Add Custom provider').click();
  await page.getByRole('textbox', { name: 'Provider name', exact: true }).fill('Ankita local');
  await page.getByRole('textbox', { name: 'API base URL', exact: true }).fill(`${DESKTOP_ORIGIN}/v1`);
  const keySwitch = page.getByRole('switch', { name: 'API key required' });
  if (await keySwitch.isChecked()) await keySwitch.click();
  await page.getByRole('textbox', { name: 'Model ID', exact: true }).fill('ankita-voice');
  await button('Save provider').click();
  await button('Start chatting').waitFor();
  await button('Start chatting').click();
  await page.getByRole('textbox', { name: 'Message', exact: true }).waitFor();
  // Onboarding is saved on a debounce; seeding before it flushes gets overwritten.
  // The seed itself runs at reload, before the app boots, so no late save can race it.
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key) || '{}').onboardingDone === true, STORAGE_KEY);
  await page.addInitScript(({ storageKey, tabSecret, token, origin, fingerprint }) => {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return;
    const state = JSON.parse(raw);
    state.teammates = state.teammates.map(teammate => teammate.id === 'chief' ? { ...teammate, name: 'Ankita' } : teammate);
    state.assistant.desktop = { enabled: true, baseUrl: origin, name: 'Studio desktop', deviceId: 'fixture-device', deviceName: 'Krish’s Android phone', teammateName: 'Ankita', fingerprint, pairedAt: Date.now() };
    localStorage.setItem(storageKey, JSON.stringify(state));
    localStorage.setItem(tabSecret, token);
  }, { storageKey: STORAGE_KEY, tabSecret: TAB_SECRET, token: TOKEN, origin: DESKTOP_ORIGIN, fingerprint: FINGERPRINT });
  await page.reload();
  await page.getByRole('textbox', { name: 'Message', exact: true }).waitFor();
  await page.getByText('Hi, Krish.', { exact: false }).first().waitFor();
  await shot('mobile-home.png');

  await page.addInitScript(({ storageKey, chat }) => {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return;
    const state = JSON.parse(raw);
    state.conversations = [chat];
    localStorage.setItem(storageKey, JSON.stringify(state));
  }, { storageKey: STORAGE_KEY, chat: conversation });
  await page.reload();
  await page.getByText('Three beats', { exact: false }).first().waitFor();
  await shot('mobile-chat.png');

  await button('Conversations').click();
  try { await button('Open Launch week').waitFor({ timeout: 8000 }); }
  catch (error) {
    const debug = await page.evaluate(key => ({
      conversations: (JSON.parse(localStorage.getItem(key) || '{}').conversations || []).map(chat => chat.title),
      desktop: !!JSON.parse(localStorage.getItem(key) || '{}').assistant?.desktop,
      text: document.body.innerText.slice(0, 400),
    }), STORAGE_KEY);
    console.error('DRAWER_DEBUG', JSON.stringify(debug));
    await page.screenshot({ path: '/tmp/mobile-drawer-debug.png' });
    throw error;
  }
  await shot('mobile-conversations.png');
  await button('Open Launch week').click();
  await page.getByText('Three beats', { exact: false }).first().waitFor();

  await button('Conversations').click();
  await button('Settings').click();
  await page.getByText('Assistant', { exact: true }).first().waitFor();
  await page.getByText('Assistant', { exact: true }).first().click();
  await page.getByText('Your workspace', { exact: true }).waitFor();
  await shot('mobile-assistant.png');

  await page.getByText('Call reasons', { exact: true }).click();
  await page.getByText('Build failed on main', { exact: true }).waitFor();
  await shot('mobile-reasons.png');

  await button('Back').click();
  await page.getByText('Your workspace', { exact: true }).waitFor();
  await button('Back').click();
  await page.getByText('Three beats', { exact: false }).first().waitFor();
  await page.setViewportSize(WIDE);
  await page.waitForTimeout(600);
  await shot('mobile-wide.png');

  if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`);
  console.log('CAPTURE_OK');
} finally {
  await browser.close();
  await new Promise(resolve => web.close(resolve));
}
