#!/usr/bin/env node
/* Take the README screenshots from the running build + mock backend (synthetic
   data only). Writes docs/screenshots/*.png. Run: npm run screenshots */
import { chromium } from 'playwright';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { startServers, ROOT } from './lib-servers.mjs';

const OUT = join(ROOT, 'docs', 'screenshots');
mkdirSync(OUT, { recursive: true });
const tmpOut = join(ROOT, 'demo', 'out', 'screenshots-run');
rmSync(tmpOut, { recursive: true, force: true });
const s = await startServers({ outDir: tmpOut });
const browser = await chromium.launch();
const shot = async (name, url, viewport, prep) => {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 });
  await page.goto(s.base + url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  if (prep) await prep(page);
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(OUT, name) });
  await page.close();
  console.log('  wrote docs/screenshots/' + name);
};
try {
  const desktop = { width: 1166, height: 760 };
  const phone = { width: 390, height: 844 };
  await shot('home-en.png', '/en/', desktop, async (p) => {
    // Freeze the floating icons so the shot is stable.
    await p.addStyleTag({ content: '.hero-icon img{animation:none!important}' });
  });
  await shot('schedule-en.png', '/en/#schedule', desktop);
  await shot('rsvp-form-pt.png', '/pt-br/rsvp?t=ptbr', phone, async (p) => {
    await p.getByText('Etapa 1 de', { exact: false }).first().waitFor();
  });
  await shot('rsvp-party-en.png', '/rsvp?t=demo', phone, async (p) => {
    for (let i = 0; i < 4; i++) {
      await p.getByText('Yes, count me in', { exact: true }).click();
      await p.waitForTimeout(700);
    }
    await p.getByText('I am bringing a +1', { exact: true }).click();
    await p.fill('#plusOneName', 'Guest One Partner');
    await p.selectOption('#childCount', '1');
    await p.fill('#childName-0', 'Child One A');
    await p.fill('#childAge-0', '8');
  });
  await shot('rsvp-answered-en.png', '/rsvp?t=answered', phone, async (p) => {
    await p.getByRole('button', { name: 'Update RSVP' }).waitFor();
  });
  await shot('rsvp-desktop-en.png', '/rsvp?t=demo', desktop, async (p) => {
    await p.getByText('Step 1 of', { exact: false }).first().waitFor();
  });
} finally {
  await browser.close();
  s.stop();
  rmSync(tmpOut, { recursive: true, force: true });
}
