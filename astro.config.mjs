import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
import tailwind from '@astrojs/tailwind';
import sitemap from '@astrojs/sitemap';
import vercel from '@astrojs/vercel';
import { UNLISTED_PAGES } from './src/lib/page-exceptions.mjs';
import { WEDDING } from './src/config/wedding.ts';

// https://astro.build/config
export default defineConfig({
  site: WEDDING.siteUrl,
  output: 'static',
  // The site is static; only /api/rsvp runs on demand. Any adapter that
  // supports on-demand routes works. The Vercel adapter is what the original
  // project used. Building with it does not deploy or link anything.
  adapter: vercel(),

  // The /api/rsvp proxy is a token-bearer API with NO cookies/session, so
  // Astro's CSRF origin check buys nothing here, and it 403s the text/plain
  // POST when the host differs from `site` (e.g. www vs apex). Disable it.
  // No dev toolbar: keeps local screenshots clean.
  devToolbar: { enabled: false },

  security: {
    checkOrigin: false,
  },

  // Co-equal EN + PT-BR. BOTH locales are prefixed (/en/ and /pt-br/);
  // neither language is served at bare root. `pt-BR` is the BCP-47 code;
  // its URL segment is `pt-br`.
  i18n: {
    defaultLocale: 'en',
    locales: ['en', { codes: ['pt-BR'], path: 'pt-br' }],
    routing: {
      prefixDefaultLocale: true,
      redirectToDefaultLocale: false,
    },
  },

  integrations: [
    tailwind({ applyBaseStyles: false }),
    svelte(),
    sitemap({
      // Unlisted pages (shared by direct link only) stay out of the sitemap.
      filter: (page) => !UNLISTED_PAGES.includes(new URL(page).pathname.replace(/\/?$/, '/')),
      i18n: {
        defaultLocale: 'en',
        locales: { en: 'en-US', 'pt-BR': 'pt-BR' },
      },
    }),
  ],
});
