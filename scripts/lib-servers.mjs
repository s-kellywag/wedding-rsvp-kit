/* Start the mock backend + `astro dev` for local demos, tests and screenshots.
   Both bind to 127.0.0.1 only. Nothing here talks to Google or sends anything. */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

async function waitFor(url, ms = 60_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`timed out waiting for ${url}`);
}

export async function startServers({ mockPort = 8788, sitePort = 4329, outDir = join(ROOT, 'demo', 'out') } = {}) {
  const procs = [];
  const mock = spawn('python3', [join(ROOT, 'scripts', 'rsvp-mock-backend.py'), String(mockPort), '--out', outDir], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  procs.push(mock);
  const site = spawn(process.execPath, [join(ROOT, 'node_modules', 'astro', 'astro.js'), 'dev', '--host', '127.0.0.1', '--port', String(sitePort)], {
    cwd: ROOT,
    env: { ...process.env, RSVP_WEBAPP_URL: `http://127.0.0.1:${mockPort}`, ASTRO_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  procs.push(site);
  const logs = [];
  for (const p of procs) {
    p.stdout.on('data', (d) => logs.push(String(d)));
    p.stderr.on('data', (d) => logs.push(String(d)));
  }
  const stop = () => procs.forEach((p) => p.kill('SIGTERM'));
  try {
    await waitFor(`http://127.0.0.1:${mockPort}/?t=demo`);
    await waitFor(`http://127.0.0.1:${sitePort}/en/`);
  } catch (e) {
    stop();
    console.error(logs.join(''));
    throw e;
  }
  return { base: `http://127.0.0.1:${sitePort}`, outDir, stop, logs };
}
