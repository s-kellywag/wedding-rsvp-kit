#!/usr/bin/env node
/* ============================================================================
   End-to-end proof, no Google needed.

   1. Starts the mock backend (scripts/rsvp-mock-backend.py) and `astro dev`
      with RSVP_WEBAPP_URL pointed at the mock.
   2. Opens /rsvp?t=demo in headless Chromium, answers every event, adds a +1
      and two children with ages, and sends the RSVP through the real form
      and the real /api/rsvp proxy.
   3. Asserts the mock recorded it in demo/out/rsvps.json.
   4. Tampers: posts a payload the form would never send (an uninvited event,
      an extra adult, five children) for a household allowed no +1 and two
      children, and asserts the SERVER clamped it.
   5. Reopens the link and checks the prefilled "Update RSVP" state, and that a
      Portuguese household is routed to /pt-br/rsvp.

   Nothing is sent anywhere: the mock writes only to demo/out/.
   Run: npm run test:e2e
   ============================================================================ */
import { chromium } from 'playwright';
import { readFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { startServers, ROOT } from '../scripts/lib-servers.mjs';

const OUT = join(ROOT, 'demo', 'out');
rmSync(OUT, { recursive: true, force: true });

const rsvps = () => (existsSync(join(OUT, 'rsvps.json')) ? JSON.parse(readFileSync(join(OUT, 'rsvps.json'), 'utf8')) : []);
const step = (msg) => console.log(`  ✓ ${msg}`);

const servers = await startServers({ outDir: OUT });
const browser = await chromium.launch();
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  // Stay offline: block every request that is not to the local site (e.g. web fonts).
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (r) => r.abort());

  // ---- 1. Fill and send the form as household "demo" ---------------------
  await page.goto(`${servers.base}/rsvp?t=demo`);
  await page.getByText('Step 1 of 7', { exact: true }).waitFor();
  for (let i = 0; i < 4; i++) {
    await page.getByText('Yes, count me in', { exact: true }).click();
    await page.waitForTimeout(700); // the screen auto-advances after a short pause
  }
  await page.getByText('I am bringing a +1', { exact: true }).click();
  await page.fill('#plusOneName', 'Guest One Partner');
  await page.selectOption('#childCount', '2');
  await page.fill('#childName-0', 'Child One A');
  await page.fill('#childAge-0', '8');
  await page.fill('#childName-1', 'Child One B');
  await page.fill('#childAge-1', '5');
  await page.getByRole('button', { name: /Next/ }).click();
  await page.fill('#dietary', 'one vegetarian');
  await page.getByRole('button', { name: /Next/ }).click();
  await page.getByRole('button', { name: 'Send RSVP' }).click();
  await page.getByText('Thank you — your RSVP is in!', { exact: true }).waitFor();
  step('form submitted through /api/rsvp');

  let recs = rsvps();
  assert.equal(recs.length, 1, 'mock recorded exactly one RSVP');
  const first = recs[0];
  assert.equal(first.household, 'G00001');
  assert.deepEqual(first.saved.perEvent, {
    beachPicnic: 'yes', rehearsalDinner: 'yes', ceremonyReception: 'yes', dayAfterBrunch: 'yes',
  });
  assert.deepEqual(first.saved.companions.map((c) => [c.type, c.name, c.age ?? null]), [
    ['adult', 'Guest One Partner', null],
    ['child', 'Child One A', 8],
    ['child', 'Child One B', 5],
  ]);
  assert.deepEqual(first.adjustments, []);
  step('mock recorded the RSVP in demo/out/rsvps.json (1 adult + 2 children, no clamps)');

  // ---- 2. Tampered payload: the server must clamp it ---------------------
  const tampered = await page.evaluate(async () => {
    const body = {
      token: 'partial', // invited to 2 events, no +1, max 2 children
      language: 'en',
      perEvent: { beachPicnic: 'yes', ceremonyReception: 'yes', rehearsalDinner: 'yes' },
      companions: [
        { name: 'Uninvited Adult', type: 'adult', perEvent: {} },
        ...[1, 2, 3, 4, 5].map((n) => ({ name: `Extra Child ${n}`, type: 'child', age: 4, perEvent: {} })),
      ],
      dietary: '', songRequest: '', notes: '=IMPORTXML("x")',
    };
    const r = await fetch('/api/rsvp', { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
    return r.json();
  });
  assert.equal(tampered.ok, true);
  for (const a of ['event_not_invited:rehearsalDinner', 'adults_clamped', 'children_clamped']) {
    assert.ok(tampered.adjustments.includes(a), `server reported ${a}`);
  }
  recs = rsvps();
  const clamped = recs[recs.length - 1];
  assert.equal(clamped.household, 'G00003');
  assert.equal(clamped.saved.companions.filter((c) => c.type === 'adult').length, 0);
  assert.equal(clamped.saved.companions.filter((c) => c.type === 'child').length, 2);
  assert.ok(!('rehearsalDinner' in clamped.saved.perEvent));
  assert.ok(clamped.saved.notes.startsWith("'="), 'formula text neutralized');
  step(`server clamp applied: ${tampered.adjustments.join(', ')}`);

  // ---- 3. Reopen the link: prefilled "Update" state ----------------------
  await page.goto(`${servers.base}/rsvp?t=demo`);
  await page.getByRole('button', { name: 'Update RSVP' }).waitFor();
  step('reopening the link shows the saved answers with "Update RSVP"');

  // ---- 4. Portuguese household routes to /pt-br/rsvp ---------------------
  await page.goto(`${servers.base}/rsvp?t=ptbr`);
  await page.waitForURL(/\/pt-br\/rsvp\?.*t=ptbr/);
  await page.getByText('Etapa 1 de', { exact: false }).first().waitFor();
  step('pt-BR household redirected to /pt-br/rsvp with the token intact');

  // ---- 5. Bad token ------------------------------------------------------
  await page.goto(`${servers.base}/rsvp?t=bad-token`);
  await page.getByText('Link not found', { exact: true }).waitFor();
  step('an unknown token shows "Link not found"');

  console.log('\ne2e: PASS');
} catch (e) {
  failed = true;
  console.error('\ne2e: FAIL\n', e);
} finally {
  await browser.close();
  servers.stop();
}
process.exit(failed ? 1 : 0);
