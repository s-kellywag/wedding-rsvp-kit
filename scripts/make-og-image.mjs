#!/usr/bin/env node
/* Render public/og-image.png (1200x630 link-preview card) from the config and
   the kit's own SVG art. Run: npm run og-image */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib-servers.mjs';

const cfg = readFileSync(join(ROOT, 'src', 'config', 'wedding.ts'), 'utf8');
const pick = (re) => (cfg.match(re) || [])[1] || '';
const first = pick(/first: '([^']+)'/);
const second = pick(/second: '([^']+)'/);
const short = pick(/short: '([^']+)'/);
const city = pick(/city: '([^']+)'/);
const art = readFileSync(join(ROOT, 'public', 'assets', 'rsvp-art.svg'), 'utf8');

const html = `<!doctype html><html><head><style>
body{margin:0;width:1200px;height:630px;display:grid;grid-template-columns:1fr 520px;background:#f2f1ea;font-family:Georgia,serif;color:#1d1f1a}
.l{display:flex;flex-direction:column;justify-content:center;padding:0 72px}
h1{font-size:96px;line-height:.95;margin:0;font-weight:500}
.amp{color:#d0543c}
p{font-family:ui-monospace,monospace;letter-spacing:.2em;text-transform:uppercase;font-size:24px;margin:28px 0 0}
.r{overflow:hidden}.r svg{width:520px;height:630px}
</style></head><body><div class="l"><h1>${first}<br><span class="amp">&amp;</span> ${second}</h1><p>${short} · ${city}</p></div><div class="r">${art}</div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.screenshot({ path: join(ROOT, 'public', 'og-image.png') });
await browser.close();
console.log('wrote public/og-image.png');
