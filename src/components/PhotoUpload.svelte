<script lang="ts">
  /* Guest photo upload island (on /share and /pt-br/share). Reads ?t=<token>
     (+ optional ?k=<coupleKey>) from the URL, resizes each chosen image
     in-browser, and uploads via /api/rsvp. Token-gated server-side; guest
     uploads await the couple's approval.

     LOCALE: co-equal EN + PT-BR, copy-driven by the `strings` table below.
     The `locale` prop sets the default; on the UNPREFIXED /share route the page
     leaves it 'en' and we additionally honor a `?lang=pt`/`?lang=pt-BR` query
     param read client-side (onMount) so the live links keep working AND PT
     guests can get a PT UI without a new path. The /pt-br/share page passes
     locale="pt-BR" explicitly (no ?lang needed). */
  import { onMount } from 'svelte';
  import { uploadPhoto, uploadParamsFromLocation, uploadErrorCode } from '../lib/photos';

  type Loc = 'en' | 'pt-BR';
  export let locale: Loc = 'en';

  // Active locale: starts at the prop, may be upgraded to PT by ?lang= (only on
  // the unprefixed /share route, where the prop is the EN default).
  let loc: Loc = locale;

  // Per-locale copy. Functions take the runtime counts the markup needs.
  const strings = {
    en: {
      loading: 'Loading…',
      gateLead:
        'To add your photos, please open this page from your personal link, the same one we sent you to RSVP. Tap that link, then come back here and your uploader will appear.',
      gateHelp: "Can’t find it? Email us and we’ll resend your link.",
      chooseTitle: 'Choose photos',
      chooseHint: 'JPG or PNG · you can pick several at once',
      selected: (n: number) => `${n} photo${n > 1 ? 's' : ''} selected`,
      uploading: (done: number, total: number) => `Uploading ${done}/${total}…`,
      uploadBtn: (n: number) => `Upload ${n || ''} photo${n === 1 ? '' : 's'}`,
      thanks: (n: number) => `Thank you! ${n} photo${n === 1 ? '' : 's'} uploaded.`,
      thanksCouple: 'They’ll appear in the gallery shortly.',
      thanksGuest: 'They’ll appear in the gallery once the couple approve them.',
      resizeNote:
        'Photos are resized in your browser before uploading, so it’s quick even on mobile data.',
      err: {
        unreadable:
          "We couldn't read this one — iPhones often save photos as HEIC. On your phone: Settings → Camera → Formats → “Most Compatible”, or save it as a JPEG first, then try again.",
        too_large: "This photo's too large to upload even after resizing — try a different one.",
        rate_limited: "You're uploading quite fast — give it a minute, then add the rest.",
        token:
          "We couldn't tell which invitation this is from. Please open the share page from your personal link, then try again.",
        generic:
          'Something went wrong on our end uploading this one. Please try again in a moment, and if it keeps happening, just email it to us.',
      },
    },
    'pt-BR': {
      loading: 'Carregando…',
      gateLead:
        'Para enviar suas fotos, abra esta página pelo seu link pessoal, o mesmo que mandamos para você confirmar presença. Toque nesse link, volte aqui e o enviador de fotos vai aparecer.',
      gateHelp: 'Não acha o link? Mande um e-mail para a gente que reenviamos.',
      chooseTitle: 'Escolher fotos',
      chooseHint: 'JPG ou PNG · você pode escolher várias de uma vez',
      selected: (n: number) => `${n} foto${n > 1 ? 's' : ''} selecionada${n > 1 ? 's' : ''}`,
      uploading: (done: number, total: number) => `Enviando ${done}/${total}…`,
      uploadBtn: (n: number) => `Enviar ${n || ''} foto${n === 1 ? '' : 's'}`,
      thanks: (n: number) => `Obrigado! ${n} foto${n === 1 ? '' : 's'} enviada${n === 1 ? '' : 's'}.`,
      thanksCouple: 'Elas vão aparecer na galeria em breve.',
      thanksGuest: 'Elas vão aparecer na galeria assim que o casal aprovar.',
      resizeNote:
        'As fotos são redimensionadas no seu navegador antes do envio, então é rápido mesmo com dados móveis.',
      err: {
        unreadable:
          'Não conseguimos ler esta foto — iPhones costumam salvar as fotos em HEIC. No seu celular: Ajustes → Câmera → Formatos → “Mais Compatível”, ou salve como JPEG primeiro e tente de novo.',
        too_large: 'Esta foto é grande demais para enviar mesmo após o redimensionamento — tente outra.',
        rate_limited: 'Você está enviando bem rápido — espere um minutinho e mande o restante.',
        token:
          'Não conseguimos identificar de qual convite isto veio. Abra a página de fotos pelo seu link pessoal e tente novamente.',
        generic:
          'Algo deu errado do nosso lado ao enviar esta foto. Tente novamente em instantes e, se continuar, é só mandar para a gente por e-mail.',
      },
    },
  } as const;

  $: tx = strings[loc];

  // Map an upload error code (from lib/photos.uploadErrorCode) to localized copy.
  function errorMessage(error?: string): string {
    const code = uploadErrorCode(error);
    return tx.err[code];
  }

  let token: string | null = null;
  let coupleKey: string | null = null;
  let ready = false;
  let files: File[] = [];
  let busy = false;
  let done = 0;
  let total = 0;
  let finished = false;
  let results: { name: string; ok: boolean; error?: string }[] = [];

  onMount(() => {
    const p = uploadParamsFromLocation();
    token = p.token;
    coupleKey = p.coupleKey;
    // Honor ?lang= on the unprefixed /share route so PT guests get a PT UI
    // without a new path. The prop already covers /pt-br/share.
    const lang = new URLSearchParams(window.location.search).get('lang');
    if (lang === 'pt' || lang === 'pt-BR' || lang === 'pt-br') loc = 'pt-BR';
    else if (lang === 'en') loc = 'en';
    ready = true;
  });

  function onPick(e: Event) {
    const input = e.target as HTMLInputElement;
    files = input.files ? Array.from(input.files) : [];
    finished = false;
    results = [];
  }

  async function upload() {
    if ((!token && !coupleKey) || !files.length || busy) return;
    busy = true;
    done = 0;
    total = files.length;
    results = [];
    for (const f of files) {
      const r = await uploadPhoto(token ?? '', f, coupleKey || undefined);
      results = [...results, { name: f.name, ok: !!r.ok, error: r.error }];
      done++;
    }
    busy = false;
    finished = true;
    files = [];
  }

  $: okCount = results.filter((r) => r.ok).length;
  $: failed = results.filter((r) => !r.ok);
  // Group the failures by their friendly reason so the guest sees, per cause,
  // exactly which files didn't make it (instead of one blanket "HEIC" line).
  $: failGroups = (() => {
    const m = new Map<string, string[]>();
    for (const r of failed) {
      const msg = errorMessage(r.error);
      m.set(msg, [...(m.get(msg) ?? []), r.name]);
    }
    return [...m.entries()].map(([msg, names]) => ({ msg, names }));
  })();
</script>

{#if !ready}
  <p class="lead mx-auto text-center" role="status">{tx.loading}</p>
{:else if !token && !coupleKey}
  <div class="mx-auto max-w-xl rounded-card bg-paper-2 p-pad text-center">
    <p class="lead mx-auto">{tx.gateLead}</p>
    <p class="mt-3 text-sm text-ink-faint">{tx.gateHelp}</p>
  </div>
{:else}
  <div class="mx-auto max-w-xl">
    <label
      class="flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed border-line bg-paper-2 px-6 py-10 text-center"
    >
      <span class="font-mono text-sm uppercase tracking-label text-ink-soft">{tx.chooseTitle}</span>
      <span class="text-sm text-ink-faint">{tx.chooseHint}</span>
      <input type="file" accept="image/*" multiple class="sr-only" on:change={onPick} disabled={busy} />
    </label>

    {#if files.length}
      <p class="mt-3 text-center text-sm text-ink-soft">{tx.selected(files.length)}</p>
    {/if}

    <button
      type="button"
      on:click={upload}
      disabled={busy || !files.length}
      class="mt-5 w-full rounded-pill bg-brand px-8 py-4 font-mono font-bold uppercase tracking-label text-white shadow-btn disabled:opacity-60"
    >
      {busy ? tx.uploading(done, total) : tx.uploadBtn(files.length)}
    </button>

    {#if finished}
      <div class="mt-5 rounded-card bg-paper-2 p-pad text-center" role="status" aria-live="polite">
        {#if okCount}
          <p class="font-mono text-brand">{tx.thanks(okCount)}</p>
          <p class="mt-2 text-sm text-ink-soft">
            {coupleKey ? tx.thanksCouple : tx.thanksGuest}
          </p>
        {/if}
        {#each failGroups as g}
          <p class="mt-3 text-sm text-ink-soft">
            {g.msg}
            <span class="mt-1 block font-mono text-xs text-ink-faint">{g.names.join(', ')}</span>
          </p>
        {/each}
      </div>
    {/if}

    <p class="mt-4 text-center text-sm text-ink-faint">{tx.resizeNote}</p>
  </div>
{/if}
