<script lang="ts">
  /* Renders an approved-photo group (guest or couple uploads) fetched at
     runtime from /api/rsvp?photos=1. listPhotos() is memoized, so multiple
     instances on a page share one request. Renders nothing until it has photos.

     Uploads are arbitrary compositions (we don't know where faces sit), so we do
     NOT hard-crop them to a fixed box — that clipped heads. Instead they flow in
     a masonry (CSS columns) layout at their natural aspect ratio, so every face
     stays visible. Each tile opens the shared lightbox (data-zoom + data-full). */
  import { onMount } from 'svelte';
  import { listPhotos, drivePhotoFull } from '../lib/photos';

  export let group: 'guests' | 'couple' = 'guests';
  export let heading = '';
  export let accent = 'text-shell';
  export let limit = 0; // 0 = show all
  export let expandLabel = 'View photo larger';

  let ids: string[] = [];
  onMount(async () => {
    const r = await listPhotos();
    const all = (group === 'couple' ? r.couple : r.guests) || [];
    ids = limit > 0 ? all.slice(0, limit) : all;
  });
</script>

{#if ids.length}
  <div class="mt-10">
    {#if heading}
      <h3 class={`eyebrow text-center ${accent}`}>{heading}</h3>
    {/if}
    <div class="mt-5 columns-2 gap-3.5 md:columns-3">
      {#each ids as id (id)}
        <button
          type="button"
          data-zoom
          data-full={drivePhotoFull(id)}
          aria-label={expandLabel}
          class="group mb-3.5 block w-full break-inside-avoid overflow-hidden rounded-card shadow-card"
        >
          <img
            src={drivePhotoFull(id, 800)}
            alt={heading || expandLabel}
            loading="lazy"
            class="w-full cursor-zoom-in transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </button>
      {/each}
    </div>
  </div>
{/if}
