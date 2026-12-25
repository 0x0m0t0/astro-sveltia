<script lang="ts">
	// The wishlist, for whoever holds a share link (/shelf/wishlist/?s=<token>).
	// The page is static; the list is read live from the Edge Script, which
	// checks the link's signature and its 30-day expiry. Read-only: no edit
	// links, no filters beyond search.
	import { onMount } from 'svelte'
	import HomeO from '#lib/components/HomeO.svelte'
	import BookView from '#lib/components/BookView.svelte'
	import BottomSheet from '#lib/components/BottomSheet.svelte'
	import { shelfApi, formatDay } from '#lib/shelfAdmin.svelte.ts'
	import type { ShelfBook } from '#lib/tsekado-map.ts'

	type Status = 'loading' | 'ok' | 'expired' | 'invalid' | 'error'
	let status = $state<Status>('loading')
	let books = $state<ShelfBook[]>([])
	let expiresAt = $state<number | null>(null)
	let q = $state('')

	onMount(async () => {
		const token = new URLSearchParams(location.search).get('s')
		if (!token) return void (status = 'invalid')
		try {
			const res = await fetch(`${shelfApi}wishlist?s=${encodeURIComponent(token)}`)
			const body = await res.json().catch(() => null)
			if (res.status === 410) return void (status = 'expired')
			if (res.status === 403) return void (status = 'invalid')
			if (!res.ok) return void (status = 'error')
			books = body.books
			expiresAt = body.expiresAt
			status = 'ok'
		} catch {
			status = 'error'
		}
	})

	const fold = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
	const shown = $derived.by(() => {
		const terms = fold(q).split(/\s+/).filter(Boolean)
		if (!terms.length) return books
		return books.filter((b) => {
			const hay = fold(`${b.title} ${b.subtitle} ${b.author} ${b.details.map(([, v]) => v).join(' ')}`)
			return terms.every((t) => hay.includes(t))
		})
	})

	// --- Opening one: a pane beside the list on desktop, an overlay on phones.
	// Local state only, so the URL (with its token) never changes.
	let open = $state<ShelfBook | null>(null)
	let desktop = $state(false)
	$effect(() => {
		const mq = matchMedia('(min-width: 1024px)')
		desktop = mq.matches
		const update = () => (desktop = mq.matches)
		mq.addEventListener('change', update)
		return () => mq.removeEventListener('change', update)
	})
	let barHeight = $state(0)
	let paneEl = $state<HTMLElement>()
	$effect(() => {
		void open
		if (paneEl) {
			paneEl.scrollTop = 0
			paneEl.focus({ preventScroll: true })
		}
	})
	const close = () => (open = null)
	function onKeydown(e: KeyboardEvent) {
		if (open && desktop && e.key === 'Escape' && !document.querySelector('dialog[open]')) close()
	}
	let sheet = $state<BottomSheet>()

	let broken = $state(new Set<string>())
	const coverOf = (b: ShelfBook) => (b.thumbnail && !broken.has(b.id) ? b.thumbnail : '')
</script>

<svelte:window onkeydown={onKeydown} />

<svelte:head>
	<title>{open ? `${open.title} — ` : ''}Wishlist — oxomoto</title>
	<!-- a private link: not for search engines, and never sent on as a referrer -->
	<meta name="robots" content="noindex, nofollow" />
	<meta name="referrer" content="no-referrer" />
</svelte:head>

<main class={['shelf-root flex w-full flex-col', open && desktop && 'with-pane']} style="--bar-h: {barHeight}px">
	<div
		class="bg-mauve dark:bg-dark sticky top-0 z-20 -mx-[2px] -mt-[2px] flex flex-wrap items-center gap-[2px] border-b p-[2px] text-sm"
		bind:clientHeight={barHeight}
	>
		<HomeO />
		<h1 class="px-[2px]">Wishlist</h1>
		{#if status === 'ok'}
			<label class="min-w-40 flex-1 sm:max-w-72">
				<span class="sr-only">Search</span>
				<input
					type="search"
					bind:value={q}
					placeholder="Search the wishlist…"
					class="h-8 w-full border bg-transparent px-[2px]"
				/>
			</label>
			<p class="ml-auto opacity-70">
				{shown.length}
				{shown.length === 1 ? 'item' : 'items'}{#if expiresAt}{` · link works until ${formatDay(expiresAt)}`}{/if}
			</p>
		{/if}
	</div>

	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div
		class="body"
		onclick={(e) => {
			if (open && desktop && !(e.target as Element).closest('a, button, input')) close()
		}}
	>
		{#if status === 'loading'}
			<p class="py-16 text-center text-sm opacity-70" aria-live="polite">Loading the wishlist…</p>
		{:else if status === 'expired'}
			<p class="py-16 text-center text-sm opacity-70">This link has expired. Ask for a new one.</p>
		{:else if status === 'invalid'}
			<p class="py-16 text-center text-sm opacity-70">This link is not valid.</p>
		{:else if status === 'error'}
			<p class="py-16 text-center text-sm opacity-70">The wishlist could not be loaded. Try again later.</p>
		{:else if shown.length === 0}
			<p class="py-16 text-center text-sm opacity-70">{books.length ? 'Nothing matches.' : 'The wishlist is empty.'}</p>
		{:else}
			<ul class="grid-view">
				{#each shown as book (book.id)}
					<li class="book" aria-current={open?.id === book.id ? 'true' : undefined}>
						<button type="button" class="cover-btn" aria-label={book.title} onclick={() => (open = book)}>
							{#if coverOf(book)}
								<img
									src={coverOf(book)}
									alt=""
									width={300}
									height={400}
									loading="lazy"
									class="cover"
									onerror={() => (broken = new Set(broken).add(book.id))}
								/>
							{:else}
								<span class="cover fallback" aria-hidden="true">
									<span></span>
									<span class="leading-tight">{book.title}</span>
									<span class="text-xs opacity-70">{book.author || book.subtitle}</span>
								</span>
							{/if}
						</button>
						<button type="button" class="title" onclick={() => (open = book)}>{book.title}</button>
						{#if book.author || book.subtitle}<p class="meta">{book.author || book.subtitle}</p>{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	{#if open && desktop}
		<aside
			class="pane bg-mauve text-darkSand dark:bg-dark dark:text-darkText"
			aria-label={open.title}
			tabindex="-1"
			bind:this={paneEl}
		>
			<BookView book={open} tsekadoUrl="" onclose={close} chipLinks={false} />
		</aside>
	{/if}
</main>

{#if open && !desktop}
	<BottomSheet label={open.title} onclose={close} bind:this={sheet}>
		<BookView book={open} tsekadoUrl="" onclose={() => sheet?.close()} chipLinks={false} />
	</BottomSheet>
{/if}

<style>
	.body {
		flex: 1;
	}
	.grid-view {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
		gap: 2px;
		padding: 2px 0 3rem;
	}
	@media (min-width: 1024px) {
		.grid-view {
			grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
		}
	}
	.book {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		padding-bottom: 2px;
	}
	.cover-btn {
		display: block;
		padding: 0;
		cursor: pointer;
	}
	.cover {
		display: block;
		width: 100%;
		aspect-ratio: 3 / 4;
		object-fit: contain;
		object-position: center;
		background: var(--color-hover);
	}
	.fallback {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		padding: 2px;
		font-size: 0.9rem;
		text-align: left;
		background: var(--color-hover);
	}
	.book[aria-current='true'] .cover-btn {
		outline: 2px solid currentColor;
		outline-offset: -2px;
	}
	.title,
	.meta {
		padding: 0 2px;
		font-size: 0.8rem;
		line-height: 1.35;
		text-align: left;
	}
	.title {
		font-weight: 600;
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}
	.title:hover {
		text-decoration: none;
	}
	.meta {
		opacity: 0.7;
	}

	/* desktop pane, as on /shelf */
	.shelf-root {
		--pane-w: clamp(24rem, 38vw, 42rem);
	}
	.with-pane .body {
		padding-right: calc(var(--pane-w) + 2px);
	}
	.pane {
		/* the book's images fill the pane's height, exactly (fixed top and
		   bottom: its size never depends on its content) */
		container-type: size;
		--fill-h: 100cqh;
		position: fixed;
		top: var(--bar-h);
		right: 0;
		bottom: 0;
		z-index: 15;
		width: var(--pane-w);
		overflow-y: auto;
		overscroll-behavior: contain;
		border-left: 1px solid currentColor;
		outline: none;
	}

</style>
