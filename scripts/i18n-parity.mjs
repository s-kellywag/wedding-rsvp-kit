#!/usr/bin/env node
/* ============================================================================
   i18n PARITY CHECK — the single highest-value guard against one language
   silently lagging. Fails the build (exit 1) if:
     1. any UI string key in src/i18n/ui.ts is missing from either locale, or
     2. any content slug exists in one locale's directory but not the other,
     3. any page exists in one locale but not the other — unless it is named in
        ENGLISH_ONLY_PAGES (src/lib/page-exceptions.mjs), the explicit list of
        agreed English-only pages.

   Wired into `npm run build` (prebuilt as `check:i18n`). Pure Node, no deps:
   ui.ts is parsed as text (avoids TS module-resolution in plain Node).
   ============================================================================ */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { ENGLISH_ONLY_PAGES } from '../src/lib/page-exceptions.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LOCALES = ['en', 'pt-BR'];
const errors = [];

/* ---------- 1. UI string-key parity (ui.ts + rsvp.ts) ---------------------- */
function extractKeys(relPath, constName) {
  const src = readFileSync(join(ROOT, relPath), 'utf8');
  const start = src.indexOf(`export const ${constName}`);
  const end = src.indexOf('} as const;', start);
  const body = src.slice(start, end === -1 ? undefined : end);

  const keys = { en: new Set(), 'pt-BR': new Set() };
  let current = null;
  for (const line of body.split('\n')) {
    const enter = line.match(/^\s*(?:(en)|'(pt-BR)')\s*:\s*\{\s*$/);
    if (enter) {
      current = enter[1] || enter[2];
      continue;
    }
    if (!current) continue;
    const kv = line.match(/^\s*'([\w.-]+)'\s*:/);
    if (kv) keys[current].add(kv[1]);
  }
  return keys;
}

function diff(aName, a, bName, b, ctx) {
  for (const k of a) {
    if (!b.has(k)) errors.push(`[${ctx}] "${k}" present in ${aName} but missing in ${bName}`);
  }
}

const DICTS = [
  { path: 'src/i18n/ui.ts', name: 'ui' },
  { path: 'src/i18n/rsvp.ts', name: 'rsvp' },
];
let uiKeyTotal = 0;
for (const { path, name } of DICTS) {
  const keys = extractKeys(path, name);
  if (keys.en.size === 0) errors.push(`[${name}] parsed 0 keys for "en" — parser or file structure changed`);
  uiKeyTotal += keys.en.size;
  diff('en', keys.en, 'pt-BR', keys['pt-BR'], name);
  diff('pt-BR', keys['pt-BR'], 'en', keys.en, name);
}

/* ---------- 2. Content slug parity ----------------------------------------- */
const COLLECTIONS = ['events', 'faq', 'pages'];
function slugsFor(collection, locale) {
  const dir = join(ROOT, 'src/content', collection, locale);
  if (!existsSync(dir)) return new Set();
  return new Set(
    readdirSync(dir)
      .filter((f) => /\.(md|mdx)$/.test(f))
      .map((f) => f.replace(/\.(md|mdx)$/, '')),
  );
}

for (const collection of COLLECTIONS) {
  const en = slugsFor(collection, 'en');
  const pt = slugsFor(collection, 'pt-BR');
  if (en.size === 0 && pt.size === 0) continue; // collection unused so far
  diff('en', en, 'pt-BR', pt, `content/${collection}`);
  diff('pt-BR', pt, 'en', en, `content/${collection}`);
}

/* ---------- 3. Page parity -------------------------------------------------- */
// An English page is either src/pages/en/<route> or the unprefixed, canonical
// src/pages/<route> (as /rsvp and /share are). Its Portuguese twin must be
// src/pages/pt-br/<route>. The bare root (index) only redirects, and api/ holds
// endpoints, not pages — both are out of scope.
const PAGES = join(ROOT, 'src/pages');
function routesIn(dir, { skip = [] } = {}) {
  const out = new Set();
  if (!existsSync(dir)) return out;
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) {
        if (!skip.includes(relative(dir, p))) walk(p);
      } else if (/\.(astro|md|mdx)$/.test(e.name)) {
        out.add(relative(dir, p).replace(/\.(astro|md|mdx)$/, ''));
      }
    }
  };
  walk(dir);
  return out;
}
const enPages = new Set([
  ...routesIn(join(PAGES, 'en')),
  ...[...routesIn(PAGES, { skip: ['en', 'pt-br', 'api'] })].filter((r) => r !== 'index'),
]);
const ptPages = routesIn(join(PAGES, 'pt-br'));
const englishOnly = new Set(ENGLISH_ONLY_PAGES);
let pageCount = 0;
for (const r of enPages) {
  pageCount++;
  if (englishOnly.has(r)) continue;
  if (!ptPages.has(r)) errors.push(`[pages] "${r}" exists in en but not pt-BR (src/pages/pt-br/${r}.astro)`);
}
for (const r of ptPages) {
  if (!enPages.has(r)) errors.push(`[pages] "${r}" exists in pt-BR but not en`);
}
// Keep the exemption list honest: every entry must be a real page that really
// is English-only. A stale or redundant entry is an error, not a silent pass.
for (const r of englishOnly) {
  if (!enPages.has(r)) errors.push(`[pages] ENGLISH_ONLY_PAGES lists "${r}", but no such English page exists`);
  if (ptPages.has(r)) errors.push(`[pages] ENGLISH_ONLY_PAGES lists "${r}", but it has a pt-BR page — remove the exemption`);
}

/* ---------- report --------------------------------------------------------- */
if (errors.length) {
  console.error(`\n✗ i18n parity check FAILED (${errors.length} issue${errors.length > 1 ? 's' : ''}):`);
  for (const e of errors) console.error('  • ' + e);
  console.error('\nEN and PT-BR must stay co-equal. Add the missing key/file and re-run.\n');
  process.exit(1);
}

const uiCount = uiKeyTotal;
console.log(
  `✓ i18n parity OK — ${uiCount} UI keys (ui+rsvp) × ${LOCALES.length} locales + content slugs + ${pageCount} pages aligned` +
    (englishOnly.size ? ` (English-only by decision: ${[...englishOnly].join(', ')}).` : '.'),
);
