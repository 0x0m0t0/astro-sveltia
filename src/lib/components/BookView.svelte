<script lang="ts">
	// One book, shared by the full page (/shelf/<slug>/) and the overlay the
	// listing opens by shallow routing. `onclose` is only set in the overlay.
	import type { ShelfBook } from '#lib/tsekado-map.ts'
	import { shelfAdmin, editUrl } from '#lib/shelfAdmin.svelte.ts'
	import ImageCarousel from './ImageCarousel.svelte'

	let {
		book,
		tsekadoUrl,
		onclose,
		chipLinks = true
	}: {
		book: ShelfBook
		tsekadoUrl: string
		onclose?: () => void
		/** Genre/tag chips filter the public shelf; off where that would leave the page (share links). */
		chipLinks?: boolean
	} = $props()

	const publisher = $derived(book.details.find(([k]) => k === 'Publisher')?.[1] ?? '')

	// --- Read more: clamped to 5 lines; the toggle only shows when the text
	// overflows. Observed rather than measured once, because in the overlay the
	// paragraph has no size until the dialog opens, and widths change.
	let expanded = $state(false)
	let overflowing = $state(false)
	let descEl = $state<HTMLParagraphElement>()
	$effect(() => {
		void book.id
		expanded = false
	})
	$effect(() => {
		if (!descEl) return
		const el = descEl
		const ro = new ResizeObserver(() => {
			if (!expanded) overflowing = el.scrollHeight > el.clientHeight + 1
		})
		ro.observe(el)
		return () => ro.disconnect()
	})
</script>

<div class="bv-container">
{#if onclose}
	<!-- Pinned to the corner of the pane/overlay while it scrolls, so a tall
	     cover never pushes the way out below the fold. -->
	<div class="close-row">
		<button type="button" class="close" onclick={onclose} aria-label="Close">×</button>
	</div>
{/if}
<article class="book-view">
	<div class="media">
		{#if book.images.length}
			<!-- keyed: a different book starts again at its cover -->
			{#key book.id}
				<ImageCarousel images={book.images} title={book.title} />
			{/key}
		{:else}
			<div class="fallback" aria-hidden="true">
				<span class="text-sm opacity-70">{publisher}</span>
				<span class="text-xl leading-tight">{book.title}</span>
				<span class="text-sm opacity-70">{book.author}</span>
			</div>
		{/if}
	</div>

	<div class="text">
		<header class="flex items-start gap-[2px]">
			<div class="flex flex-1 flex-col gap-[2px]">
				<h1 class="text-xl leading-tight">{book.title}</h1>
				{#if book.subtitle}<p class="opacity-70">{book.subtitle}</p>{/if}
				{#if book.author}<p class="opacity-70">{book.author}</p>{/if}
			</div>
			{#if shelfAdmin.current && tsekadoUrl}
				<a href={editUrl(tsekadoUrl, book.id)} target="_blank" rel="noopener" class="edit">edit ↗</a>
			{/if}
		</header>

		{#if book.description}
			<div class="flex flex-col items-start gap-[2px]">
				<p
					id="desc-{book.id}"
					bind:this={descEl}
					class={['whitespace-pre-line', !expanded && 'line-clamp-5']}
				>
					{book.description}
				</p>
				{#if overflowing}
					<button
						type="button"
						class="has-parens cursor-pointer text-sm underline"
						aria-expanded={expanded}
						aria-controls="desc-{book.id}"
						onclick={() => (expanded = !expanded)}
					>
						{expanded ? 'read less' : 'read more'}
					</button>
				{/if}
			</div>
		{/if}

		{#if book.genres.length || book.tags.length || book.collections.length}
			<ul class="flex flex-wrap gap-[2px] text-sm">
				{#each book.collections as collection (collection)}
					<li>
						{#if chipLinks}<a href="/shelf/?collection={encodeURIComponent(collection)}" class="chip hover-soft">{collection}</a>
						{:else}<span class="chip">{collection}</span>{/if}
					</li>
				{/each}
				{#each book.genres as genre (genre)}
					<li>
						{#if chipLinks}<a href="/shelf/?genre={encodeURIComponent(genre)}" class="chip hover-soft">{genre}</a>
						{:else}<span class="chip">{genre}</span>{/if}
					</li>
				{/each}
				{#each book.tags as tag (tag)}
					<li>
						{#if chipLinks}<a href="/shelf/?tag={encodeURIComponent(tag)}" class="chip hover-soft">#{tag}</a>
						{:else}<span class="chip">#{tag}</span>{/if}
					</li>
				{/each}
			</ul>
		{/if}

		{#if book.details.length}
			<dl class="flex flex-col border-t text-sm">
				{#each book.details as [label, value] (label)}
					<div class="flex justify-between gap-[2px] border-b py-[2px]">
						<dt class="opacity-70">{label}</dt>
						<dd class="text-right">
							{#if label === 'Series' && book.series && chipLinks}
								<!-- the whole series on the shelf, in order -->
								<a href="/shelf/?series={encodeURIComponent(book.series)}" title="Every item of {book.series}">{value}</a>
							{:else}{value}{/if}
						</dd>
					</div>
				{/each}
			</dl>
		{/if}

		{#if !onclose}
			<p class="text-sm"><a href="/shelf/">← whole shelf</a></p>
		{/if}
	</div>
</article>
</div>

<style>
	/* Laid out by its own width, not the viewport's: the same view is a full
	   page, a phone overlay and a narrow desktop pane. */
	.bv-container {
		container-type: inline-size;
		width: 100%;
	}
	.book-view {
		display: flex;
		flex-direction: column;
		gap: 2px;
		width: 100%;
	}
	@container (min-width: 44rem) {
		.book-view {
			flex-direction: row;
			align-items: flex-start;
		}
		.media,
		.text {
			width: 50%;
		}
	}
	/* The images fill the height the container offers (--fill-h: the pane,
	   the sheet or the page below its bar), the whole viewport by default. */
	.media {
		--stage-h: var(--fill-h, 100dvh);
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	:global(.dark) .close {
		background: var(--color-dark);
	}
	.close:hover {
		background: var(--color-hover);
	}
	.fallback {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		/* the same height as the image carousel */
		height: var(--stage-h);
		width: 100%;
		padding: 2px;
		background: var(--color-hover);
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 2px;
	}
	.chip {
		display: inline-block;
		border: 1px solid currentColor;
		padding: 0 2px;
	}
	.edit {
		flex: none;
		padding: 0 2px;

		font-size: 0.75rem;
		line-height: 1.6;
		color: lightslategray;
		font-size: 0.7rem;
	}


	.close-row {
		position: sticky;
		top: 0;
		z-index: 2;
		display: flex;
		justify-content: flex-end;
		height: 0;
	}
	.close {
		margin: 2px;
		background: var(--color-mauve);
		flex: none;
		display: grid;
		place-items: center;
		width: 1.75rem;
		height: 1.75rem;
		border: 1px solid currentColor;
		font-size: 1.1rem;
		line-height: 1;
		cursor: pointer;
	}
	/* chips and the edit button are not text links: no site-wide parens */
	.chip::before,
	.chip::after,
	.edit::before,
	.edit::after {
		display: none !important;
	}
</style>
