import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const harness = path.resolve('harness/call-live');
const shim = name => path.join(harness, name);
const result = await build({
  entryPoints: [path.join(harness, 'main.tsx')],
  bundle: true, write: false, format: 'iife', jsx: 'automatic', logLevel: 'silent',
  loader: { '.js': 'jsx' },
  alias: {
    'react-native': 'react-native-web',
    'react-native-safe-area-context': shim('safe-area.tsx'),
    '@expo/vector-icons/Ionicons': shim('icons.tsx'),
  },
  define: { 'process.env.NODE_ENV': '"development"', process: '__processShim', __DEV__: 'true', global: 'globalThis' },
  nodePaths: [path.resolve('node_modules')],
});
const bundle = result.outputFiles[0].text;
const browser = await chromium.launch();
const outputs = [];
let failed = false;
for (const mode of ['live', 'quiet', 'legacy']) {
  for (const [width, height] of [[390, 844], [320, 640]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setContent(`<!doctype html><html><body style="margin:0;background:#111"><div id="root" style="position:fixed;inset:0;display:flex"></div><script>var __processShim={env:{NODE_ENV:"development"}};window.__meterMode='${mode}'</script><script>${bundle}</script></body></html>`, { waitUntil: 'load' });
    await page.waitForTimeout(600);
    const report = await page.evaluate(() => {
      const doc = document.documentElement;
      const meter = document.querySelector('[aria-label="Microphone level"]');
      const fill = meter?.firstElementChild;
      return { overflowX: doc.scrollWidth - doc.clientWidth, meter: Boolean(meter), width: fill ? fill.getBoundingClientRect().width : 0 };
    });
    if (errors.length || report.overflowX > 0 || (mode !== 'legacy' && (!report.meter || report.width <= 0)) || (mode === 'legacy' && report.meter)) {
      failed = true;
      console.error(mode, `${width}x${height}`, JSON.stringify({ errors, ...report }));
    }
    const file = `/tmp/call-live-${mode}-${width}.png`;
    await page.screenshot({ path: file });
    outputs.push(file);
    await page.close();
  }
}
await browser.close();
if (failed) process.exit(1);
console.log('CALL_LIVE_VIEW_OK', outputs.join(' '));
