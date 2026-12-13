import { createServer } from 'vite';
import path from 'node:path';
import { chromium } from 'playwright';

const harness = path.resolve('harness/reason-cards');
const server = await createServer({
  root: harness, configFile: false, logLevel: 'error',
  optimizeDeps: { entries: ['index.html'], include: ['react', 'react-dom', 'react-dom/client', 'react-native-web'] },
  resolve: { alias: [{ find: /^react-native$/, replacement: 'react-native-web' }], dedupe: ['react', 'react-dom'] },
  server: { port: 5231, strictPort: true, fs: { allow: [path.resolve('.')] } },
});
await server.listen();
const browser = await chromium.launch();
const outputs = [];
let failed = false;
for (const mode of ['fixtures', 'empty']) {
  for (const [width, height] of [[320, 640], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://localhost:5231/index.html?state=${mode}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForTimeout(700);
    const report = await page.evaluate(() => {
      const doc = document.documentElement;
      const buttons = [...document.querySelectorAll('[role="button"]')].map(node => {
        const rect = node.getBoundingClientRect();
        return { label: node.getAttribute('aria-label') || node.textContent, height: Math.round(rect.height), inside: rect.left >= -0.5 && rect.right <= innerWidth + 0.5 };
      });
      return { overflowX: doc.scrollWidth - doc.clientWidth, empty: document.body.textContent.includes('Nothing needs you'), buttons };
    });
    const small = report.buttons.filter(button => button.height < 44 || !button.inside);
    if (errors.length || report.overflowX > 0 || small.length || (mode === 'empty' && !report.empty)) {
      failed = true;
      console.error(mode, `${width}x${height}`, JSON.stringify({ errors, overflowX: report.overflowX, empty: report.empty, small }));
    }
    const file = `/tmp/reason-cards-${mode}-${width}.png`;
    await page.screenshot({ path: file });
    outputs.push(file);
    await page.close();
  }
}
await browser.close();
await server.close();
if (failed) process.exit(1);
console.log('REASON_CARDS_VIEW_OK', outputs.join(' '));
