<script lang="ts">
  /* ==========================================================================
     RSVPForm.svelte — the interactive RSVP island (client:load).

     On mount: reads ?t= from the URL, fetches the household's GATED data from
     /api/rsvp, and asks for per-event yes/no for INVITED events only, a +1 name
     only when plusOneAllowed, a child count capped at childrenAllowed, plus
     dietary / song / notes. Submits via the text/plain POST helper (no custom
     headers). The server is authoritative — this UI gating is UX only and
     mirrors the entitlements the server enforces.

     SHAPE: one question per screen instead of one long
     scroll, so the card stays small enough to sit on the artwork. Answering an
     event advances automatically; everything else advances on Next. The FIELDS,
     their order, the validation rules and the submit payload are unchanged —
     only how many of them are on screen at once. A review screen closes the
     flow so nobody is trapped by the auto-advance, every answer can be changed
     from there, and a household that has already replied lands on it directly.

     Visuals: Claude Design's RSVP restyle. Tailwind TOKENS ONLY — the
     page-scoped `rsvp-*` surfaces, `brand-deep`/`brand-ink` for anything that
     carries meaning, `note-*` for advice and `err-*` for failure.

     Two restyle rules that are load-bearing, not taste:
     • Coral means CHOSEN and SUBMIT, nothing else. Something needing an answer
       gets a 2px ink edge — never coral, which the guest has just been taught
       means "yes".
     • Yes and no fill identically, so declining is never the lesser path.

     Accessibility: every input has a <label>; the radio inputs are sr-only but
     real, so keyboard and AT behavior is unchanged and the focus ring is drawn
     on the pill via peer-focus-visible. Each step change moves focus to the new
     step's heading and is announced through a polite live region, so a screen
     reader or keyboard user is never stranded. Errors are wired with
     aria-describedby, meaning is never color-only, tap targets are ≥50px.
     ========================================================================== */
  import { onMount, onDestroy, tick } from 'svelte';
  import {
    fetchHousehold,
    submitRsvp,
    tokenFromLocation,
    requestRsvpLink,
    EVENT_KEYS,
    type EventKey,
    type YesNo,
    type Companion,
    type RsvpGetSuccess,
  } from '../lib/rsvp';
  import { ICONS, EVENT_ICONS, RSVP_PATH } from '../lib/site';
  import RsvpShareCta from './RsvpShareCta.svelte';
  import type { Locale } from '../i18n/config';
  import type { RsvpKey } from '../i18n/rsvp';

  /* Props from the .astro page (dictionary + locale resolved server/page-side). */
  export let locale: Locale = 'en';
  export let dict: Record<RsvpKey, string> = {} as Record<RsvpKey, string>;
  /** Pre-formatted deadline for the review screen. Empty falls back to the
   *  "date to follow" copy. */
  export let deadline = '';
  /** Per-event dates, already formatted for this locale by the page (they come
   *  from EVENT_DATES in lib/site, so EN and PT-BR can't drift). */
  export let eventDates: Partial<Record<EventKey, string>> = {};

  /** Translate with optional {var} interpolation. */
  function t(key: RsvpKey, vars?: Record<string, string>): string {
    let s = dict[key] ?? key;
    if (vars) for (const k in vars) s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), vars[k]);
    return s;
  }

  /* Per-event dictionary keys: event.<key>, event.<key>When, event.<key>Where,
     event.<key>Note (an empty Note hides the paragraph). */
  const evKey = (ev: EventKey, suffix = '') => `event.${ev}${suffix}` as RsvpKey;
  const EVENT_LABEL = Object.fromEntries(EVENT_KEYS.map((k) => [k, evKey(k)])) as Record<EventKey, RsvpKey>;
  const EVENT_WHEN = Object.fromEntries(EVENT_KEYS.map((k) => [k, evKey(k, 'When')])) as Record<EventKey, RsvpKey>;
  const EVENT_WHERE = Object.fromEntries(EVENT_KEYS.map((k) => [k, evKey(k, 'Where')])) as Record<EventKey, RsvpKey>;
  const EVENT_NOTE = Object.fromEntries(EVENT_KEYS.map((k) => [k, evKey(k, 'Note')])) as Record<EventKey, RsvpKey>;

  type Phase = 'loading' | 'noToken' | 'invalid' | 'backendDown' | 'ready' | 'done';
  let phase: Phase = 'loading';

  let token = '';
  let data: RsvpGetSuccess | null = null;

  /* form model */
  let perEvent: Partial<Record<EventKey, YesNo>> = {};
  let bringPlusOne = false;
  let plusOneName = '';
  let childCount = 0;
  let childNames: string[] = [];
  let childAges: (number | null)[] = [];
  let dietary = '';
  let songRequest = '';
  let notes = '';

  /* submit state */
  let submitting = false;
  let resultPhase: 'success' | 'declined' | 'error' | null = null;
  let resultClamped = false;
  /* True when a submit failed and we could NOT establish whether it saved. */
  let resultUnsure = false;
  /* "Email me my link", on the no-token screen. */
  let linkEmail = '';
  let linkState: 'idle' | 'sending' | 'sent' | 'failed' | 'needEmail' = 'idle';

  async function handleLinkRequest() {
    if (linkState === 'sending') return;
    if (!linkEmail.trim() || linkEmail.indexOf('@') < 1) {
      linkState = 'needEmail';
      return;
    }
    linkState = 'sending';
    const res = await requestRsvpLink(linkEmail.trim(), locale);
    /* The server never says whether the address matched, so neither can we. The
       only thing we can honestly distinguish is "we couldn't reach the server". */
    linkState = res.ok ? 'sent' : 'failed';
  }

  /* Set a few seconds into a submit, so a slow send visibly reassures rather
     than looking dead. A tester pressed Send three times without it. */
  let submitFeelsSlow = false;
  let slowTimer: ReturnType<typeof setTimeout> | null = null;
  let resultError = ''; // technical detail surfaced on failure (logged, never shown)
  let errors: Partial<Record<EventKey, boolean>> & { plusOne?: boolean } = {};
  let childErrors: boolean[] = [];
  let eventsNeedAnswer = false;

  /* ---- steps ---------------------------------------------------------------
     Built from the household's entitlements, so a guest invited to one event
     with no party allowance sees three screens, and one invited to everything
     with a +1 and children sees seven. */
  type Step =
    | { kind: 'event'; ev: EventKey }
    | { kind: 'party' }
    | { kind: 'details' }
    | { kind: 'review' };

  let stepIndex = 0;
  let stepInitialized = false;
  let startAtReview = false;
  let headingEl: HTMLElement | null = null;
  let advanceTimer: ReturnType<typeof setTimeout> | null = null;

  /* derived */
  $: invitedEvents = data ? EVENT_KEYS.filter((k) => data!.entitlements.events[k]) : [];
  $: plusOneAllowed = data ? data.entitlements.plusOneAllowed > 0 : false;
  $: childrenAllowed = data ? data.entitlements.childrenAllowed : 0;
  $: childOptions = Array.from({ length: childrenAllowed + 1 }, (_, i) => i);
  $: hasParty = plusOneAllowed || childrenAllowed > 0;

  $: steps = (
    data
      ? [
          ...invitedEvents.map((ev) => ({ kind: 'event', ev }) as Step),
          ...(hasParty ? [{ kind: 'party' } as Step] : []),
          { kind: 'details' } as Step,
          { kind: 'review' } as Step,
        ]
      : []
  ) as Step[];
  $: current = steps[stepIndex];
  $: reviewIndex = steps.length - 1;

  /* A household that already replied lands on the review screen — they came to
     change something, not to answer from scratch. */
  $: if (steps.length && !stepInitialized) {
    stepInitialized = true;
    if (startAtReview) stepIndex = reviewIndex;
  }

  function stepTitle(step: Step | undefined): string {
    if (!step) return '';
    if (step.kind === 'event') return t(EVENT_LABEL[step.ev]);
    if (step.kind === 'party') return t('companions.heading');
    if (step.kind === 'details') return t('step.detailsHeading');
    return t('step.reviewHeading');
  }

  /* Announced politely on every step change, so AT users hear where they are. */
  $: announce = current
    ? `${t('step.of', { n: String(stepIndex + 1), total: String(steps.length) })} — ${stepTitle(current)}`
    : '';

  async function focusHeading() {
    await tick();
    headingEl?.focus();
  }

  function clearSlowTimer() {
    if (slowTimer) clearTimeout(slowTimer);
    slowTimer = null;
  }
  onDestroy(clearSlowTimer);

  function clearAdvance() {
    if (advanceTimer) clearTimeout(advanceTimer);
    advanceTimer = null;
  }
  onDestroy(clearAdvance);

  /** Validate only what's on the current screen, so a guest is never blocked by
   *  a field they haven't reached. `validate()` still runs over everything at
   *  submit time — this is in addition to it, never instead. */
  function currentStepValid(): boolean {
    if (!current) return true;
    if (current.kind === 'event') {
      const answered = perEvent[current.ev] === 'yes' || perEvent[current.ev] === 'no';
      errors[current.ev] = !answered;
      errors = errors;
      return answered;
    }
    if (current.kind === 'party') {
      let ok = true;
      if (bringPlusOne && plusOneAllowed && plusOneName.trim() === '') {
        errors.plusOne = true;
        ok = false;
      } else {
        errors.plusOne = false;
      }
      childErrors = [];
      for (let i = 0; i < childCount; i++) {
        const a = childAges[i];
        const okAge = typeof a === 'number' && a >= 0 && a <= 17;
        childErrors[i] = !okAge;
        if (!okAge) ok = false;
      }
      errors = errors;
      childErrors = childErrors;
      return ok;
    }
    return true;
  }

  function next() {
    clearAdvance();
    if (!currentStepValid()) return;
    if (stepIndex < steps.length - 1) {
      stepIndex += 1;
      focusHeading();
    }
  }

  function back() {
    clearAdvance();
    if (stepIndex > 0) {
      stepIndex -= 1;
      focusHeading();
    }
  }

  function goTo(index: number) {
    clearAdvance();
    stepIndex = Math.max(0, Math.min(index, steps.length - 1));
    focusHeading();
  }

  /** Answering an event advances on its own, so the guest "clicks through from
   *  screen to screen". The short delay lets the guest SEE their answer fill
   *  before the screen changes; without it the tap feels like it went nowhere.
   *  Back is always available, and the review screen can reach any answer. */
  function onEventAnswered() {
    eventsNeedAnswer = false;
    clearAdvance();
    if (stepIndex >= steps.length - 1) return;
    advanceTimer = setTimeout(() => {
      advanceTimer = null;
      next();
    }, 320);
  }

  /**
   * Resolve an explicit ?lang= into a locale. Accepts the loose forms guests and
   * links use in the wild (pt / pt-br / pt-BR), same as the /share uploader.
   */
  function localeFromParam(value: string | null): Locale | null {
    if (!value) return null;
    const v = value.toLowerCase();
    if (v === 'pt' || v === 'pt-br') return 'pt-BR';
    if (v === 'en') return 'en';
    return null;
  }

  /** Send the guest to the same RSVP page in `target`, query string intact. */
  function switchLocale(target: Locale) {
    const url = new URL(window.location.href);
    url.pathname = RSVP_PATH[target];
    window.location.replace(url.pathname + url.search);
  }

  onMount(async () => {
    /* LANGUAGE, before anything else.
       The invitation link is a single fixed URL (/rsvp?t=…), so Portuguese
       guests can't be given a different one — the page has to route them. An
       explicit ?lang= always wins (it's either a human using the toggle or a
       link built on purpose); otherwise we follow the household's stored
       RSVP_Language below, once we know it. Redirecting rather than swapping the
       dictionary keeps the server-rendered chrome and the form in the same
       language. Only ever one hop: the target route's locale matches, so it
       won't bounce again. */
    const pinned = localeFromParam(new URLSearchParams(window.location.search).get('lang'));
    if (pinned && pinned !== locale) {
      switchLocale(pinned);
      return;
    }

    const tk = tokenFromLocation();
    if (!tk) {
      phase = 'noToken';
      return;
    }
    token = tk;
    await load(pinned);
  });

  /**
   * Fetch the household, retrying transient failures.
   *
   * The Apps Script backend cold-starts, and a cold start can outlast the
   * serverless function's timeout — observed in testing: one request times out,
   * the next answers in under a second. Guests are also on mobile data. A single
   * attempt therefore shows "Back in a moment" to people whose link is perfectly
   * fine, and most won't try again. So: up to three attempts with a short
   * backoff, and a "Try again" button if all three fail.
   *
   * A missing household is NOT retried — that answer won't change.
   */
  async function load(pinned: Locale | null = null) {
    phase = 'loading';
    const attempts = 3;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const res = await fetchHousehold(token);

      if (res.ok) {
        // The household's own language, unless the guest pinned one.
        if (!pinned && res.language && res.language !== locale && RSVP_PATH[res.language]) {
          switchLocale(res.language);
          return;
        }
        data = res;
        hydrateFromCurrent(res);
        phase = 'ready';
        return;
      }

      if (res.error === 'invalid_token' || res.error === 'missing_token') {
        // The household genuinely isn't there: "Link not found".
        phase = 'invalid';
        return;
      }

      /* Everything else is OUR problem, not the guest's link: backend
         unconfigured, GAS unreachable, a non-JSON upstream reply
         (`upstream_bad_response`), an HTTP error. */
      if (typeof console !== 'undefined') {
        console.warn(`[RSVP] backend error (attempt ${attempt}/${attempts}):`, res.error, res.detail ?? '');
      }
      if (attempt < attempts) {
        await new Promise((r) => setTimeout(r, attempt * 700));
      } else {
        phase = 'backendDown';
      }
    }
  }

  function hydrateFromCurrent(res: RsvpGetSuccess) {
    // Prefill from any previous submission so editing is seamless.
    for (const k of EVENT_KEYS) {
      if (res.entitlements.events[k]) perEvent[k] = res.current.perEvent[k] ?? '';
    }
    const adults = res.current.companions.filter((c) => c.type === 'adult');
    const kids = res.current.companions.filter((c) => c.type === 'child');
    if (adults.length > 0) {
      bringPlusOne = true;
      plusOneName = adults[0].name;
    }
    childCount = Math.min(kids.length, res.entitlements.childrenAllowed);
    childNames = kids.slice(0, childCount).map((c) => c.name);
    childAges = kids.slice(0, childCount).map((c) => (typeof c.age === 'number' ? c.age : null));
    dietary = res.current.dietary;
    songRequest = res.current.songRequest;
    notes = res.current.notes;
    startAtReview = res.current.status === 'Submitted' || res.current.status === 'Declined-All';
  }

  /* Keep the per-child arrays in sync with the selected count. */
  function onChildCountChange() {
    const names = childNames.slice(0, childCount);
    while (names.length < childCount) names.push('');
    childNames = names;
    const ages = childAges.slice(0, childCount);
    while (ages.length < childCount) ages.push(null);
    childAges = ages;
  }

  function validate(): boolean {
    errors = {};
    childErrors = [];
    eventsNeedAnswer = false;
    let valid = true;
    for (const k of invitedEvents) {
      if (perEvent[k] !== 'yes' && perEvent[k] !== 'no') {
        errors[k] = true;
        eventsNeedAnswer = true;
        valid = false;
      }
    }
    if (bringPlusOne && plusOneAllowed && plusOneName.trim() === '') {
      errors.plusOne = true;
      valid = false;
    }
    // Each child must have a valid age (0–17). Names stay optional.
    for (let i = 0; i < childCount; i++) {
      const a = childAges[i];
      const okAge = typeof a === 'number' && a >= 0 && a <= 17;
      childErrors[i] = !okAge;
      if (!okAge) valid = false;
    }
    errors = errors; // trigger reactivity
    childErrors = childErrors;
    return valid;
  }

  async function handleSubmit() {
    if (!data || submitting) return;
    if (!validate()) return;
    submitting = true;
    resultPhase = null;
    submitFeelsSlow = false;
    if (slowTimer) clearTimeout(slowTimer);
    slowTimer = setTimeout(() => {
      submitFeelsSlow = true;
    }, 4000);

    const companions: Companion[] = [];
    if (plusOneAllowed && bringPlusOne) {
      companions.push({
        name: plusOneName.trim(),
        type: 'adult',
        perEvent: { ...perEvent }, // mirror primary's events (server clamps)
      });
    }
    for (let i = 0; i < childCount; i++) {
      const a = childAges[i];
      companions.push({
        name: (childNames[i] ?? '').trim(),
        type: 'child',
        age: typeof a === 'number' ? a : undefined,
        perEvent: { ...perEvent },
      });
    }

    const res = await submitRsvp({
      token,
      language: locale,
      perEvent,
      companions,
      dietary: dietary.trim(),
      songRequest: songRequest.trim(),
      notes: notes.trim(),
    });

    if (slowTimer) clearTimeout(slowTimer);
    slowTimer = null;
    submitFeelsSlow = false;

    if (res.ok) {
      submitting = false;
      resultClamped = (res.adjustments?.length ?? 0) > 0;
      resultPhase = res.status === 'Declined-All' ? 'declined' : 'success';
      phase = 'done';
      return;
    }

    // Keep the technical detail in the console for debugging; guests only see
    // the friendly copy (no raw error codes on screen).
    resultError = res.error + (res.detail ? ' — ' + res.detail : '');
    if (typeof console !== 'undefined') console.warn('[RSVP] submit failed:', resultError);

    /* A lost reply is NOT proof the RSVP failed. Observed in testing: the row was
       written to the sheet and only the response went missing, and the guest was
       told it had gone wrong — the one outcome that could make someone believe
       they aren't on the list. So before showing any error, ask the guest list
       what it actually holds now. */
    const check = await verifySaved();
    submitting = false;
    if (check.state === 'saved') {
      resultPhase = check.status === 'Declined-All' ? 'declined' : 'success';
      phase = 'done';
      return;
    }

    /* Three outcomes, three different truths:
         saved     → the thank-you screen (above)
         notsaved  → the guest list says it isn't there, so "try again" is right
         unknown   → we couldn't check either; never claim it failed */
    resultUnsure = check.state === 'unknown';
    resultPhase = 'error';
  }

  type SaveCheck =
    | { state: 'saved'; status: string }
    | { state: 'notsaved' }
    | { state: 'unknown' };

  /**
   * Re-read the household and work out whether the submit landed after all.
   * `unknown` is kept distinct from `notsaved` on purpose: telling a guest their
   * RSVP failed when we simply couldn't check is the mistake this whole path
   * exists to avoid.
   */
  async function verifySaved(): Promise<SaveCheck> {
    const check = await fetchHousehold(token);
    if (!check.ok) return { state: 'unknown' };
    const stored = check.current.perEvent;
    const answersMatch = invitedEvents.every((k) => (stored[k] ?? '') === (perEvent[k] ?? ''));
    const isDone =
      check.current.status === 'Submitted' || check.current.status === 'Declined-All';
    return answersMatch && isDone
      ? { state: 'saved', status: check.current.status }
      : { state: 'notsaved' };
  }

  /* Review-screen summaries. */
  $: partySummary = (() => {
    const bits: string[] = [];
    if (plusOneAllowed && bringPlusOne) bits.push(plusOneName.trim() || t('companions.plusOneLabel'));
    for (let i = 0; i < childCount; i++) {
      const name = (childNames[i] ?? '').trim();
      const age = childAges[i];
      bits.push(name ? (typeof age === 'number' ? `${name} (${age})` : name) : t('companions.childName'));
    }
    return bits.length ? bits.join(' · ') : t('step.justYou');
  })();
  $: detailsSummary = [dietary.trim(), songRequest.trim(), notes.trim()].filter(Boolean).join(' · ');

  /* One error block per screen: a failed submit, an unanswered event caught at
     submit time, or the current event screen being skipped past. */
  $: showStepError =
    resultPhase === 'error' ||
    eventsNeedAnswer ||
    (current?.kind === 'event' && !!errors[current.ev]);

  /* The current question is unanswered and has been flagged: the card takes a
     2px ink edge, never coral (coral means "chosen"). */
  $: stepNeedsAnswer = current?.kind === 'event' && !!errors[current.ev];
</script>

<!-- ===== LOADING ===== -->
{#if phase === 'loading'}
  <div
    class="mx-auto flex max-w-md flex-col items-center gap-4 rounded-card border-[1.5px] border-rsvp-line-2 bg-rsvp-card px-5 py-[34px] shadow-rsvp-page"
  >
    <!-- Three dots rather than a spinner. global.css flattens the animation
         under prefers-reduced-motion, leaving them static. -->
    <div class="flex items-center gap-[7px]" aria-hidden="true">
      <span class="h-[10px] w-[10px] animate-rsvp-dot rounded-full bg-brand"></span>
      <span class="h-[10px] w-[10px] animate-rsvp-dot rounded-full bg-err-line [animation-delay:0.2s]"></span>
      <span class="h-[10px] w-[10px] animate-rsvp-dot rounded-full bg-rsvp-line-2 [animation-delay:0.4s]"></span>
    </div>
    <p role="status" class="text-center font-mono text-rsvp-micro uppercase tracking-label text-rsvp-ink-soft">
      {t('state.loading')}
    </p>
  </div>

<!-- ===== NO TOKEN ===== -->
{:else if phase === 'noToken'}
  <div
    class="mx-auto flex max-w-md flex-col items-center gap-[13px] rounded-card border-[1.5px] border-rsvp-line-2 bg-rsvp-card p-6 text-center shadow-rsvp-page"
  >
    <span
      class="inline-flex h-[46px] w-[46px] items-center justify-center rounded-full border-[1.5px] border-note-line bg-note font-mono text-rsvp-badge font-bold text-note-badge"
      aria-hidden="true">?</span
    >
    <p class="font-display text-2xl leading-[1.25] text-rsvp-ink">{t('state.noTokenHeading')}</p>
    <p class="text-rsvp-ink-soft">{t('state.noToken')}</p>
    {#if linkState === 'sent'}
      <!-- Deliberately identical whether or not the address matched. -->
      <p role="status" class="rounded-card border border-note-line bg-note px-[15px] py-[13px] text-rsvp-copy leading-[1.5] text-note-ink">
        {t('link.sent')}
      </p>
    {:else}
      <!-- Self-service first: most guests can get their own link back without
           waiting on a reply. The address is looked up server-side and the link
           is emailed there; it's never returned to this page. -->
      <form class="flex w-full flex-col gap-2 text-left" on:submit|preventDefault={handleLinkRequest}>
        <label for="linkEmail" class="font-mono text-xs uppercase tracking-label text-rsvp-ink-soft">
          {t('link.label')}
        </label>
        <input
          id="linkEmail"
          type="email"
          inputmode="email"
          autocomplete="email"
          bind:value={linkEmail}
          placeholder={t('link.placeholder')}
          aria-invalid={linkState === 'needEmail' ? 'true' : undefined}
          aria-describedby={linkState === 'needEmail' || linkState === 'failed' ? 'link-msg' : undefined}
          class="min-h-[50px] rounded-card bg-rsvp-paper px-4 py-[13px] text-base text-rsvp-ink transition-colors hover:border-rsvp-ink-faint placeholder:text-rsvp-ink-faint {linkState ===
          'needEmail'
            ? 'border-2 border-rsvp-ink'
            : 'border-[1.5px] border-rsvp-line-2'}"
        />
        {#if linkState === 'needEmail' || linkState === 'failed'}
          <p id="link-msg" role="alert" class="flex items-start gap-2 font-mono text-xs text-rsvp-ink">
            <span aria-hidden="true" class="font-bold">!</span>
            {linkState === 'needEmail' ? t('link.needEmail') : t('link.failed')}
          </p>
        {/if}
        <button
          type="submit"
          disabled={linkState === 'sending'}
          class="flex min-h-[52px] items-center justify-center rounded-pill bg-brand-deep px-6 py-3 font-mono text-xs font-bold uppercase tracking-label text-cream shadow-rsvp-btn transition-transform hover:bg-brand-hover active:translate-y-[3px] active:shadow-none disabled:bg-brand-press disabled:text-sending-ink disabled:shadow-none"
        >
          {linkState === 'sending' ? t('link.sending') : t('link.send')}
        </button>
      </form>

      <!-- And the human fallback, for the ~30% with no email on the list. -->
      <a
        class="border-b-[1.5px] border-err-line pb-[3px] font-mono text-xs font-bold uppercase tracking-label text-brand-ink no-underline transition-colors hover:border-brand-ink hover:text-rsvp-ink"
        href={t('help.linkRequestHref')}>{t('state.noTokenAsk')}</a
      >
    {/if}
  </div>

<!-- ===== INVALID TOKEN ===== -->
{:else if phase === 'invalid'}
  <div
    class="mx-auto flex max-w-md flex-col items-center gap-[13px] rounded-card border-[1.5px] border-rsvp-line-2 bg-rsvp-card p-6 text-center shadow-rsvp-page"
  >
    <span
      class="inline-flex h-[46px] w-[46px] items-center justify-center rounded-full border-[1.5px] border-err-line bg-err-bg font-mono text-rsvp-badge font-bold text-brand-ink"
      aria-hidden="true">!</span
    >
    <p class="font-display text-2xl leading-[1.25] text-rsvp-ink">{t('state.invalidHeading')}</p>
    <p class="text-rsvp-ink-soft">{t('state.invalidToken')}</p>
    <a
      class="border-b-[1.5px] border-err-line pb-[3px] font-mono text-xs font-bold uppercase tracking-label text-brand-ink no-underline transition-colors hover:border-brand-ink hover:text-rsvp-ink"
      href={t('help.contactHref')}>{t('help.contact')}</a
    >
  </div>

<!-- ===== BACKEND DOWN ===== -->
{:else if phase === 'backendDown'}
  <div
    class="mx-auto flex max-w-md flex-col items-center gap-[13px] rounded-card border-[1.5px] border-rsvp-line-2 bg-rsvp-card p-6 text-center shadow-rsvp-page"
  >
    <span
      class="inline-flex h-[46px] w-[46px] items-center justify-center rounded-full border-[1.5px] border-mist-line bg-mist font-mono text-sm font-bold text-rsvp-ink-soft"
      aria-hidden="true">···</span
    >
    <p class="font-display text-2xl leading-[1.25] text-rsvp-ink">{t('state.backendDownHeading')}</p>
    <p class="text-rsvp-ink-soft">{t('state.backendDown')}</p>
    <button
      type="button"
      on:click={() => load()}
      class="flex min-h-[48px] items-center justify-center rounded-pill bg-brand-deep px-6 py-3 font-mono text-xs font-bold uppercase tracking-label text-cream shadow-rsvp-btn transition-transform hover:bg-brand-hover active:translate-y-[3px] active:shadow-none"
    >
      {t('state.retry')}
    </button>
    <a
      class="border-b-[1.5px] border-err-line pb-[3px] font-mono text-xs font-bold uppercase tracking-label text-brand-ink no-underline transition-colors hover:border-brand-ink hover:text-rsvp-ink"
      href={t('help.contactHref')}>{t('help.contact')}</a
    >
  </div>

<!-- ===== DONE ===== -->
{:else if phase === 'done'}
  <div
    class="mx-auto flex max-w-md flex-col items-center gap-[14px] rounded-card border-[1.5px] border-rsvp-line-2 bg-rsvp-card px-5 py-8 text-center shadow-rsvp-page"
    role="status"
    aria-live="polite"
  >
    {#if resultPhase !== 'declined'}
      <!-- A toast, not a tick. The declined state deliberately has no mark at
           all — a badge there makes a polite "no" feel judged. -->
      <img src={ICONS.glass} alt="" width="86" height="86" class="h-[86px] w-[86px] object-contain" />
    {/if}
    <p class="font-display text-3xl leading-[1.2] text-rsvp-ink">
      {resultPhase === 'declined' ? t('submit.declinedHeading') : t('submit.success')}
    </p>
    <p class="text-rsvp-ink-soft">
      {resultPhase === 'declined' ? t('submit.declinedAll') : t('submit.successEdit')}
    </p>
    {#if resultClamped}
      <div class="mt-1 flex items-start gap-[10px] rounded-card border border-note-line bg-note px-[15px] py-[13px] text-left">
        <span class="mt-[6px] h-2 w-2 flex-none rounded-full bg-brand" aria-hidden="true"></span>
        <span class="text-sm leading-[1.5] text-note-ink">{t('submit.clamped')}</span>
      </div>
    {/if}
  </div>

  <!-- The photo prompt belongs here: the RSVP is in, so this is the one moment
       the guest has nothing else to do. It reads the same
       token from the URL, so the link it hands out is already personal. -->
  <div class="mt-4">
    <RsvpShareCta {dict} {locale} />
  </div>

<!-- ===== READY: the stepper ===== -->
{:else if phase === 'ready' && data && current}
  <div
    class="mx-auto flex w-full max-w-md flex-col gap-4 rounded-card bg-rsvp-card p-4 text-left shadow-rsvp-page sm:p-5 {stepNeedsAnswer
      ? 'border-2 border-rsvp-ink'
      : 'border-[1.5px] border-rsvp-line-2'}"
  >
    <!-- Progress. The dots are decorative; the words carry it. -->
    <div class="flex items-center justify-between gap-3">
      <span class="font-mono text-rsvp-micro uppercase tracking-label text-rsvp-ink-soft">
        {t('step.of', { n: String(stepIndex + 1), total: String(steps.length) })}
      </span>
      <div class="flex items-center gap-[5px]" aria-hidden="true">
        {#each steps as _, i (i)}
          <span
            class="h-[6px] rounded-pill transition-all {i === stepIndex
              ? 'w-[18px] bg-brand-deep'
              : i < stepIndex
                ? 'w-[6px] bg-rsvp-pill-line'
                : 'w-[6px] bg-rsvp-line'}"
          ></span>
        {/each}
      </div>
    </div>
    <p class="sr-only" role="status" aria-live="polite">{announce}</p>

    <!-- ---------- one event per screen ---------- -->
    {#if current.kind === 'event'}
      <div class="flex flex-col items-center gap-1 text-center">
        <img
          src={EVENT_ICONS[current.ev]}
          alt=""
          width="48"
          height="48"
          class="h-12 w-12 object-contain"
        />
        <h2
          bind:this={headingEl}
          tabindex="-1"
          class="font-display text-2xl leading-[1.15] text-rsvp-ink outline-none"
        >
          {t(EVENT_LABEL[current.ev])}
        </h2>
        <p class="font-mono text-rsvp-micro uppercase tracking-label text-brand-ink">
          {eventDates[current.ev] ?? t('event.dateUnknown')}{t(EVENT_WHEN[current.ev])
            ? ` · ${t(EVENT_WHEN[current.ev])}`
            : ''}
        </p>
        {#if t(EVENT_WHERE[current.ev])}
          <p class="font-mono text-rsvp-micro uppercase tracking-label text-rsvp-ink-soft">
            {t(EVENT_WHERE[current.ev])}
          </p>
        {/if}
        {#if t(EVENT_NOTE[current.ev])}
          <p class="mt-2 text-rsvp-copy leading-[1.5] text-rsvp-ink">{t(EVENT_NOTE[current.ev])}</p>
        {/if}
        <p class="mt-2 text-rsvp-copy text-rsvp-ink-soft">{t('event.willYouAttend')}</p>
      </div>

      <div
        class="flex flex-col gap-2.5"
        role="radiogroup"
        aria-label={t(EVENT_LABEL[current.ev])}
        aria-describedby={errors[current.ev] ? 'step-error' : undefined}
      >
        <label class="block cursor-pointer">
          <input
            type="radio"
            name={`ev-${current.ev}`}
            value="yes"
            bind:group={perEvent[current.ev]}
            on:change={onEventAnswered}
            class="peer sr-only"
          />
          <!-- Chosen = coral fill + medium weight, the same for both answers, so
               declining is never the lesser path. No dot, no tick: the fill is
               the answer and the label says which one. -->
          <span
            class="flex min-h-[52px] items-center justify-center gap-3 rounded-pill border-[1.5px] border-rsvp-pill-line bg-rsvp-pill-rest px-[18px] py-[13px] text-center text-base text-rsvp-ink shadow-rsvp-pill transition-colors hover:border-rsvp-ink-faint hover:bg-note hover:bg-none peer-checked:border-brand-ink peer-checked:bg-brand-deep peer-checked:bg-none peer-checked:font-medium peer-checked:text-cream peer-checked:shadow-none peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-[3px] peer-focus-visible:outline-brand-deep"
          >
            {t('event.yes')}
          </span>
        </label>
        <label class="block cursor-pointer">
          <input
            type="radio"
            name={`ev-${current.ev}`}
            value="no"
            bind:group={perEvent[current.ev]}
            on:change={onEventAnswered}
            class="peer sr-only"
          />
          <span
            class="flex min-h-[52px] items-center justify-center gap-3 rounded-pill border-[1.5px] border-rsvp-pill-line bg-rsvp-pill-rest px-[18px] py-[13px] text-center text-base text-rsvp-ink shadow-rsvp-pill transition-colors hover:border-rsvp-ink-faint hover:bg-note hover:bg-none peer-checked:border-brand-ink peer-checked:bg-brand-deep peer-checked:bg-none peer-checked:font-medium peer-checked:text-cream peer-checked:shadow-none peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-[3px] peer-focus-visible:outline-brand-deep"
          >
            {t('event.no')}
          </span>
        </label>
      </div>

    <!-- ---------- your party ---------- -->
    {:else if current.kind === 'party'}
      <div class="flex flex-col items-center gap-1 text-center">
        <img src={ICONS.chair} alt="" width="48" height="48" class="h-12 w-12 object-contain" />
        <h2
          bind:this={headingEl}
          tabindex="-1"
          class="font-display text-2xl leading-[1.15] text-rsvp-ink outline-none"
        >
          {t('companions.heading')}
        </h2>
      </div>

      {#if plusOneAllowed}
        <label class="flex min-h-[48px] cursor-pointer items-center gap-3">
          <input type="checkbox" bind:checked={bringPlusOne} class="peer sr-only" />
          <!-- A checkbox keeps its tick: it has no sibling to compare against.
               The tick is nested inside the box, so it can't be a peer target
               itself — the box toggles it via a descendant selector. -->
          <span
            class="relative flex h-6 w-6 flex-none items-center justify-center rounded-[9px] border-[1.5px] border-rsvp-line-2 bg-rsvp-paper transition-colors peer-checked:border-brand-ink peer-checked:bg-brand-deep peer-checked:[&>svg]:opacity-100 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-[3px] peer-focus-visible:outline-brand-deep"
            aria-hidden="true"
          >
            <svg
              class="h-3.5 w-3.5 text-cream opacity-0 transition-opacity"
              viewBox="0 0 14 14"
              fill="none"
              stroke="currentColor"
              stroke-width="2.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M2 7.5 L5.4 11 L12 3.5" />
            </svg>
          </span>
          <span class="text-base text-rsvp-ink">{t('companions.bringPlusOne')}</span>
        </label>
        {#if bringPlusOne}
          <div class="flex flex-col gap-[7px]">
            <label for="plusOneName" class="font-mono text-xs uppercase tracking-label text-rsvp-ink-soft">
              {t('companions.plusOneName')}
            </label>
            <input
              id="plusOneName"
              type="text"
              bind:value={plusOneName}
              placeholder={t('companions.plusOnePlaceholder')}
              aria-invalid={errors.plusOne ? 'true' : undefined}
              aria-describedby={errors.plusOne ? 'err-plusone' : undefined}
              class="min-h-[50px] rounded-card bg-rsvp-paper px-4 py-[13px] text-base text-rsvp-ink transition-colors hover:border-rsvp-ink-faint placeholder:text-rsvp-ink-faint {errors.plusOne
                ? 'border-2 border-rsvp-ink'
                : 'border-[1.5px] border-rsvp-line-2'}"
            />
            {#if errors.plusOne}
              <p id="err-plusone" role="alert" class="flex items-start gap-2 font-mono text-xs text-rsvp-ink">
                <span aria-hidden="true" class="font-bold">!</span>
                {t('valid.plusOneNameRequired')}
              </p>
            {/if}
          </div>
        {/if}
      {/if}

      {#if childrenAllowed > 0}
        <div class="flex flex-col gap-[7px]">
          <label for="childCount" class="font-mono text-xs uppercase tracking-label text-rsvp-ink-soft">
            {t('companions.childCount')}
          </label>
          <div class="relative">
            <select
              id="childCount"
              bind:value={childCount}
              on:change={onChildCountChange}
              class="w-full appearance-none rounded-card border-[1.5px] border-rsvp-line-2 bg-rsvp-paper px-4 py-[13px] pr-10 text-base text-rsvp-ink transition-colors hover:border-rsvp-ink-faint"
            >
              {#each childOptions as n (n)}
                <option value={n}>{n === 0 ? t('companions.none') : n}</option>
              {/each}
            </select>
            <span
              class="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-mono text-rsvp-micro text-rsvp-ink-soft"
              aria-hidden="true">⌄</span
            >
          </div>
        </div>
        {#each Array(childCount) as _, i (i)}
          <!-- Labels and inputs are placed in EXPLICIT grid rows rather than
               being two independent columns. The age column is narrow, so its
               label can still wrap (PT-BR "Idade" is fine, but a longer
               translation, or a large accessibility text size, would) — and when
               it does, the row grows and BOTH inputs stay on the same line
               instead of one dropping below the other. -->
          <div class="grid grid-cols-[1fr_92px] items-end gap-x-2.5 gap-y-[7px]">
            <label
              for={`childName-${i}`}
              class="col-start-1 row-start-1 font-mono text-xs uppercase tracking-label text-rsvp-ink-soft"
            >
              {t('companions.childName')} {i + 1}
            </label>
            <label
              for={`childAge-${i}`}
              class="col-start-2 row-start-1 font-mono text-xs uppercase tracking-label text-rsvp-ink-soft"
            >
              {t('companions.childAge')}
            </label>
            <input
              id={`childName-${i}`}
              type="text"
              bind:value={childNames[i]}
              placeholder={t('companions.childNamePlaceholder')}
              class="col-start-1 row-start-2 min-h-[50px] rounded-card border-[1.5px] border-rsvp-line-2 bg-rsvp-paper px-4 py-[13px] text-base text-rsvp-ink transition-colors hover:border-rsvp-ink-faint placeholder:text-rsvp-ink-faint"
            />
            <input
              id={`childAge-${i}`}
              type="number"
              min="0"
              max="17"
              inputmode="numeric"
              bind:value={childAges[i]}
              placeholder={t('companions.childAgePlaceholder')}
              aria-invalid={childErrors[i] ? 'true' : undefined}
              aria-describedby={childErrors[i] ? `err-childage-${i}` : undefined}
              class="col-start-2 row-start-2 min-h-[50px] rounded-card bg-rsvp-paper px-3 py-[13px] text-base text-rsvp-ink transition-colors hover:border-rsvp-ink-faint placeholder:text-rsvp-ink-faint {childErrors[i]
                ? 'border-2 border-rsvp-ink'
                : 'border-[1.5px] border-rsvp-line-2'}"
            />
            {#if childErrors[i]}
              <p
                id={`err-childage-${i}`}
                role="alert"
                class="col-span-2 row-start-3 flex items-start gap-2 font-mono text-xs text-rsvp-ink"
              >
                <span aria-hidden="true" class="font-bold">!</span>
                {t('valid.childAgeRequired')}
              </p>
            {/if}
          </div>
        {/each}
      {/if}

    <!-- ---------- the free-text extras ---------- -->
    {:else if current.kind === 'details'}
      <div class="flex flex-col items-center gap-1 text-center">
        <h2
          bind:this={headingEl}
          tabindex="-1"
          class="font-display text-2xl leading-[1.15] text-rsvp-ink outline-none"
        >
          {t('step.detailsHeading')}
        </h2>
      </div>

      <div class="flex flex-col gap-[7px]">
        <label for="dietary" class="font-mono text-xs font-bold uppercase tracking-label text-rsvp-ink">
          {t('field.dietary')}
        </label>
        <p id="dietary-help" class="text-sm leading-[1.5] text-rsvp-ink-soft">{t('field.dietaryHelp')}</p>
        <input
          id="dietary"
          type="text"
          bind:value={dietary}
          placeholder={t('field.dietaryPlaceholder')}
          aria-describedby="dietary-help"
          class="min-h-[50px] rounded-card border-[1.5px] border-rsvp-line-2 bg-rsvp-paper px-4 py-[13px] text-base text-rsvp-ink transition-colors hover:border-rsvp-ink-faint placeholder:text-rsvp-ink-faint"
        />
      </div>
      <div class="flex flex-col gap-[7px]">
        <label for="song" class="font-mono text-xs font-bold uppercase tracking-label text-rsvp-ink">
          {t('field.song')}
        </label>
        <p id="song-help" class="text-sm leading-[1.5] text-rsvp-ink-soft">{t('field.songHelp')}</p>
        <input
          id="song"
          type="text"
          bind:value={songRequest}
          placeholder={t('field.songPlaceholder')}
          aria-describedby="song-help"
          class="min-h-[50px] rounded-card border-[1.5px] border-rsvp-line-2 bg-rsvp-paper px-4 py-[13px] text-base text-rsvp-ink transition-colors hover:border-rsvp-ink-faint placeholder:text-rsvp-ink-faint"
        />
      </div>
      <div class="flex flex-col gap-[7px]">
        <label for="notes" class="font-mono text-xs font-bold uppercase tracking-label text-rsvp-ink">
          {t('field.notes')}
        </label>
        <textarea
          id="notes"
          rows="3"
          bind:value={notes}
          placeholder={t('field.notesPlaceholder')}
          class="min-h-[88px] rounded-card border-[1.5px] border-rsvp-line-2 bg-rsvp-paper px-4 py-[13px] text-base text-rsvp-ink transition-colors hover:border-rsvp-ink-faint placeholder:text-rsvp-ink-faint"
        ></textarea>
      </div>

    <!-- ---------- review + send ---------- -->
    {:else}
      <div class="flex flex-col items-center gap-1 text-center">
        <h2
          bind:this={headingEl}
          tabindex="-1"
          class="font-display text-2xl leading-[1.15] text-rsvp-ink outline-none"
        >
          {t('step.reviewHeading')}
        </h2>
        <p class="text-rsvp-copy text-rsvp-ink-soft">{t('step.reviewLead')}</p>
      </div>

      {#if data.current.status === 'Submitted' || data.current.status === 'Declined-All'}
        <!-- Their answers are already in the sheet. Without this, "Update RSVP"
             looks identical to "never sent", which is what led a tester to
             submit three times. -->
        <p class="flex items-start gap-2.5 rounded-card border border-note-line bg-note px-[15px] py-[13px]">
          <span aria-hidden="true" class="mt-[6px] h-2 w-2 flex-none rounded-full bg-brand"></span>
          <span class="text-rsvp-copy leading-[1.5] text-note-ink">{t('review.alreadySaved')}</span>
        </p>
      {/if}

      <ul class="flex flex-col gap-2">
        {#each invitedEvents as ev, i (ev)}
          <li
            class="flex items-center justify-between gap-3 rounded-card border border-rsvp-line bg-rsvp-paper px-4 py-3 {errors[
              ev
            ]
              ? 'border-2 border-rsvp-ink'
              : ''}"
          >
            <span class="flex flex-col">
              <span class="font-mono text-xs font-bold uppercase tracking-label text-rsvp-ink">
                {t(EVENT_LABEL[ev])}
              </span>
              <span class="text-rsvp-copy text-rsvp-ink-soft">
                {perEvent[ev] === 'yes'
                  ? t('event.yes')
                  : perEvent[ev] === 'no'
                    ? t('event.no')
                    : t('step.notAnswered')}
              </span>
            </span>
            <button
              type="button"
              on:click={() => goTo(i)}
              class="flex-none border-b-[1.5px] border-err-line pb-[2px] font-mono text-xs font-bold uppercase tracking-label text-brand-ink transition-colors hover:border-brand-ink hover:text-rsvp-ink"
            >
              {t('step.change')}
            </button>
          </li>
        {/each}

        {#if hasParty}
          <li class="flex items-center justify-between gap-3 rounded-card border border-rsvp-line bg-rsvp-paper px-4 py-3">
            <span class="flex flex-col">
              <span class="font-mono text-xs font-bold uppercase tracking-label text-rsvp-ink">
                {t('companions.heading')}
              </span>
              <span class="text-rsvp-copy text-rsvp-ink-soft">{partySummary}</span>
            </span>
            <button
              type="button"
              on:click={() => goTo(invitedEvents.length)}
              class="flex-none border-b-[1.5px] border-err-line pb-[2px] font-mono text-xs font-bold uppercase tracking-label text-brand-ink transition-colors hover:border-brand-ink hover:text-rsvp-ink"
            >
              {t('step.change')}
            </button>
          </li>
        {/if}

        <li class="flex items-center justify-between gap-3 rounded-card border border-rsvp-line bg-rsvp-paper px-4 py-3">
          <span class="flex flex-col">
            <span class="font-mono text-xs font-bold uppercase tracking-label text-rsvp-ink">
              {t('step.detailsHeading')}
            </span>
            <span class="text-rsvp-copy text-rsvp-ink-soft">
              {detailsSummary || t('step.nothingAdded')}
            </span>
          </span>
          <button
            type="button"
            on:click={() => goTo(reviewIndex - 1)}
            class="flex-none border-b-[1.5px] border-err-line pb-[2px] font-mono text-xs font-bold uppercase tracking-label text-brand-ink transition-colors hover:border-brand-ink hover:text-rsvp-ink"
          >
            {t('step.change')}
          </button>
        </li>
      </ul>

      <!-- Party policy, for every guest: the summary above shows who is coming,
           and this says that list is the whole invitation. -->
      <p class="text-center text-rsvp-copy text-rsvp-ink-soft">{t('review.partyPolicy')}</p>

      <!-- Deadline, where it actually matters: just before sending. -->
      <div class="flex items-center justify-center gap-[9px] rounded-pill border border-note-line bg-note px-4 py-2">
        <span class="h-2 w-2 flex-none rounded-full bg-brand" aria-hidden="true"></span>
        <span class="font-mono text-xs text-note-ink">
          {deadline ? t('page.deadline', { date: deadline }) : t('page.deadlinePlaceholder')}
        </span>
      </div>

      <button
        type="button"
        on:click={handleSubmit}
        disabled={submitting}
        class="flex min-h-[56px] items-center justify-center gap-2.5 rounded-pill px-5 py-[17px] font-mono text-rsvp-action font-bold uppercase tracking-action transition-transform max-[359px]:tracking-label
          {submitting
          ? 'bg-brand-press text-sending-ink shadow-none'
          : 'bg-brand-deep text-cream shadow-rsvp-btn hover:bg-brand-hover active:translate-y-[3px] active:shadow-none'}
          disabled:bg-brand-press disabled:text-sending-ink disabled:shadow-none"
      >
        {#if submitting}
          <span class="h-2 w-2 flex-none animate-rsvp-dot rounded-full bg-note" aria-hidden="true"></span>
        {/if}
        {submitting
          ? t('submit.sending')
          : data.current.status === 'Submitted' || data.current.status === 'Declined-All'
            ? t('submit.update')
            : t('submit.button')}
      </button>

      {#if submitting && submitFeelsSlow}
        <p role="status" aria-live="polite" class="text-center text-sm leading-[1.5] text-rsvp-ink-soft">
          {t('submit.slow')}
        </p>
      {/if}
    {/if}

    <!-- One error block per screen: `!` + words + surface, never color alone,
         and never coral (coral means "chosen"). -->
    {#if showStepError}
      <p
        id="step-error"
        role="alert"
        class="flex items-start gap-2.5 rounded-card border-[1.5px] border-err-line bg-err-bg px-[15px] py-[13px]"
      >
        <span aria-hidden="true" class="flex-none font-mono text-rsvp-micro font-bold leading-[1.4] text-brand-ink">!</span>
        <span class="text-rsvp-copy leading-[1.5] text-err-ink">
          {resultPhase === 'error'
            ? resultUnsure
              ? t('submit.unsure')
              : t('submit.error')
            : t('valid.eventRequired')}
        </span>
      </p>
    {/if}

    <!-- Back / Next. The review screen's action is the send button above, so it
         only needs Back. -->
    <div class="flex items-center justify-between gap-3">
      {#if stepIndex > 0}
        <button
          type="button"
          on:click={back}
          class="flex min-h-[48px] items-center gap-2 font-mono text-xs font-bold uppercase tracking-label text-rsvp-ink-soft transition-colors hover:text-rsvp-ink"
        >
          <span aria-hidden="true">←</span> {t('step.back')}
        </button>
      {:else}
        <span></span>
      {/if}

      {#if current.kind !== 'review'}
        <button
          type="button"
          on:click={next}
          class="flex min-h-[48px] items-center gap-2 rounded-pill bg-brand-deep px-6 py-3 font-mono text-xs font-bold uppercase tracking-label text-cream shadow-rsvp-btn transition-transform hover:bg-brand-hover active:translate-y-[3px] active:shadow-none"
        >
          {t('step.next')} <span aria-hidden="true">→</span>
        </button>
      {/if}
    </div>
  </div>
{/if}
