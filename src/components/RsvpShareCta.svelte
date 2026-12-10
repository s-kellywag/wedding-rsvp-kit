<script lang="ts">
  /* Token-aware "share your photos" CTA for /rsvp. Reads the household token
     (?t=) from the URL — the same one the personal link carries — and links
     straight to /share?t=<token> so guests land on the uploader already
     recognized, with no extra step. Renders nothing without a token (the page
     already tells those visitors to open their personal link). */
  import { onMount } from 'svelte';
  import { uploadParamsFromLocation } from '../lib/photos';
  import type { RsvpKey } from '../i18n/rsvp';

  export let dict: Record<RsvpKey, string>;
  export let closed = false; // true on the "RSVPs not open yet" page
  /* Locale of the RSVP page this CTA sits on. Optional + defaults to 'en' so the
     existing rsvp.astro usage (which doesn't pass it) keeps compiling. When
     'pt-BR', send guests to the co-equal Portuguese share page so they land on a
     Portuguese uploader; EN keeps the canonical unprefixed /share link. */
  export let locale: 'en' | 'pt-BR' = 'en';

  let token: string | null = null;
  onMount(() => {
    // Also persists the token to localStorage, so a later tokenless /share works.
    token = uploadParamsFromLocation().token;
  });

  const t = (k: RsvpKey) => dict[k];
  // PT guests → /pt-br/share (fully Portuguese page); EN → canonical /share.
  $: shareHref = token
    ? `${locale === 'pt-BR' ? '/pt-br/share' : '/share'}?t=${encodeURIComponent(token)}`
    : '';
</script>

{#if token}
  <!-- A quiet helper card, same as "this isn't me", so the page keeps a single
       coral action. A `bay` blue fill was tried and failed AA contrast. -->
  <aside
    class="flex w-full flex-col gap-[9px] rounded-card border border-rsvp-line bg-rsvp-paper-2 p-[18px] text-left shadow-rsvp-page"
  >
    <h2 class="font-mono text-xs font-bold uppercase tracking-label text-rsvp-ink">
      {t('share.heading')}
    </h2>
    <p class="text-rsvp-copy leading-[1.55] text-rsvp-ink-soft">
      {closed ? t('share.bodyClosed') : t('share.body')}
    </p>
    <a
      href={shareHref}
      class="self-start border-b-[1.5px] border-err-line pb-[3px] font-mono text-xs font-bold uppercase tracking-label text-brand-ink no-underline transition-colors hover:border-brand-ink hover:text-rsvp-ink"
    >
      {t('share.button')} →
    </a>
  </aside>
{/if}
