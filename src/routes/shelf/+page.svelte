<script lang="ts">
	import { tick, untrack } from 'svelte'
	import { afterNavigate, goto, preloadData } from '$app/navigation'
	import { page } from '$app/state'
	import HomeO from '#lib/components/HomeO.svelte'
	import BookView from '#lib/components/BookView.svelte'
	import BottomSheet from '#lib/components/BottomSheet.svelte'
	import MultiSelect from '#lib/components/MultiSelect.svelte'
	import AdminLogin from '#lib/components/AdminLogin.svelte'
	import { shelfAdmin, editUrl, formatDay, AuthError } from '#lib/shelfAdmin.svelte.ts'
	import { toCard, type ShelfBook, type ShelfCard } from '#lib/tsekado-map.ts'
	import { liveShelf } from '#lib/shelfLive.svelte.ts'

	let { data } = $props()

	type Sort = 'new' | 'alpha-asc' | 'alpha-desc' | 'author-asc' | 'year-desc' | 'year-asc'
	type View = 'grid' | 'list'
	/** What the shelf shows: books (default), periodicals, or (admins) the wishlist. */
	type Kind = 'book' | 'periodical' | 'wishlist'
	const KIND_LABEL: Record<Kind, string> = { book: 'Books', periodical: 'Periodicals', wishlist: 'Wishlist' }

	const SORT_OPTIONS: { value: Sort; label: string }[] = [
		{ value: 'new', label: 'Newest' },
		{ value: 'alpha-asc', label: 'Title A–Z' },
		{ value: 'alpha-desc', label: 'Title Z–A' },
		{ value: 'author-asc', label: 'Author A–Z' },
		{ value: 'year-desc', label: 'Year, newest' },
		{ value: 'year-asc', label: 'Year, oldest' }
	]

	/** Every value of a list field with how many items of the current kind carry it, A–Z. */
	function tally(pick: (b: ShelfCard) => string[]) {
		const counts = new Map<string, number>()
		for (const b of source) for (const v of pick(b)) counts.set(v, (counts.get(v) ?? 0) + 1)
		return [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => a.value.localeCompare(b.value))
	}
	const genreOptions = $derived(tally((b) => b.genres))
	const tagOptions = $derived(tally((b) => b.tags))
	const collectionOptions = $derived(tally((b) => b.collections))

	// --- State, mirrored into the query string so a view can be shared --------
	let q = $state('')
	let genres = $state<string[]>([])
	let tags = $state<string[]>([])
	let collections = $state<string[]>([])
	/** Set from a book's Series link: every item of that series, in series order. */
	let series = $state<string[]>([])
	let sort = $state<Sort>('new')
	let view = $state<View>('grid')
	let kind = $state<Kind>('book')
	let ready = false

	// --- Grid size: automatic (as many columns as fit) until the slider is
	// touched; then a fixed count, remembered on this device.
	// Up to 12 columns on wide screens, 4 on phones.
	let phone = $state(false)
	$effect(() => {
		const mq = matchMedia('(max-width: 767px)')
		phone = mq.matches
		const update = () => (phone = mq.matches)
		mq.addEventListener('change', update)
		return () => mq.removeEventListener('change', update)
	})
	const maxCols = $derived(phone ? 4 : 12)
	let cols = $state<number | null>(null)
	/** The count actually used: a choice made on a wide screen is capped on a phone. */
	const shownCols = $derived(cols === null ? null : Math.min(cols, maxCols))
	let autoCols = $state(6)
	let gridEl = $state<HTMLElement>()
	$effect(() => {
		const saved = Number(localStorage.getItem('shelf-cols'))
		if (saved >= 1 && saved <= 12) cols = saved
	})
	$effect(() => {
		if (cols === null) localStorage.removeItem('shelf-cols')
		else localStorage.setItem('shelf-cols', String(cols))
	})
	// What "auto" currently amounts to, so the slider starts from there.
	$effect(() => {
		if (!gridEl) return
		const el = gridEl
		const ro = new ResizeObserver(() => {
			if (cols === null) autoCols = getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length || autoCols
		})
		ro.observe(el)
		return () => ro.disconnect()
	})

	// --- Wishlist (admins): read live from the Edge Script, never prerendered.
	let wishlist = $state<ShelfBook[] | null>(null)
	let wishlistError = $state('')
	let wishlistLoading = $state(false)
	let wishlistNeedsLogin = $state(false)
	async function loadWishlist() {
		if (wishlistLoading) return
		wishlistLoading = true
		wishlistError = ''
		wishlistNeedsLogin = false
		try {
			wishlist = (await shelfAdmin.wishlist()).books
		} catch (e) {
			wishlistError = e instanceof Error ? e.message : 'The wishlist is unavailable.'
			wishlistNeedsLogin = e instanceof AuthError
			if (!wishlistNeedsLogin) wishlist = null
		} finally {
			wishlistLoading = false
		}
	}
	$effect(() => {
		if (kind !== 'wishlist') return
		if (!shelfAdmin.current) {
			kind = 'book' // logged out while looking at it
			return
		}
		if (!wishlist && !wishlistLoading && !wishlistError) loadWishlist()
	})
	// After a successful (re)sign-in, try once more. Keyed on the sign-in
	// count, not on "there is an error": a failure that is not about the
	// session (service down) must not be retried in a loop.
	let seenSignins = 0
	$effect(() => {
		const n = shelfAdmin.signins
		if (n === seenSignins) return
		seenSignins = n
		if (untrack(() => kind) === 'wishlist') {
			wishlistError = ''
			loadWishlist()
		}
	})

	// Built at deploy, then swapped for the live list once it loads.
	$effect(() => {
		liveShelf.load()
	})
	const shelfCards = $derived<ShelfCard[]>(liveShelf.books ? liveShelf.books.map(toCard) : data.books)

	const counts = $derived({
		book: shelfCards.filter((b) => b.itemType === 'book').length,
		periodical: shelfCards.filter((b) => b.itemType === 'periodical').length,
		wishlist: wishlist?.length ?? null
	})
	const kinds = $derived<Kind[]>([
		'book',
		...(counts.periodical ? (['periodical'] as const) : []),
		...(shelfAdmin.current ? (['wishlist'] as const) : [])
	])
	const wishlistCards = $derived((wishlist ?? []).map(toCard))
	const source = $derived<ShelfCard[]>(
		kind === 'wishlist' ? wishlistCards : shelfCards.filter((b) => b.itemType === kind)
	)

	/** Switching what is shown starts with fresh filters: genres differ per kind. */
	function setKind(next: Kind) {
		if (next === kind) return
		kind = next
		genres = []
		tags = []
		collections = []
		series = []
	}

	// --- Share the wishlist for 30 days
	let share = $state<{ url: string; expiresAt: number; copied: boolean } | null>(null)
	let sharing = $state(false)
	let shareError = $state('')
	async function shareWishlist() {
		sharing = true
		shareError = ''
		try {
			const link = await shelfAdmin.shareLink()
			let copied = false
			try {
				await navigator.clipboard.writeText(link.url)
				copied = true
			} catch {
				/* no clipboard access: the field below can be copied by hand */
			}
			share = { ...link, copied }
		} catch (e) {
			shareError = e instanceof Error ? e.message : 'Could not create a link.'
		} finally {
			sharing = false
		}
	}

	// Seeded from the URL after every real navigation, not just on mount: a
	// genre chip inside an open book navigates to /shelf/?genre=…, which reuses
	// this component. Shallow navigations (opening/closing a book, the URL
	// mirroring below) leave the filters alone: in Kit 3.5 they run this hook too.
	afterNavigate((nav) => {
		if (nav.shallow) return
		const p = new URLSearchParams(location.search)
		q = p.get('q') ?? ''
		genres = p.getAll('genre')
		tags = p.getAll('tag')
		collections = p.getAll('collection')
		series = p.getAll('series')
		const s = p.get('sort') as Sort | null
		sort = s && SORT_OPTIONS.some((o) => o.value === s) ? s : 'new'
		const v = p.get('view') ?? localStorage.getItem('shelf-view')
		if (v === 'list' || v === 'grid') view = v
		const k = p.get('type')
		kind = k === 'periodical' || k === 'wishlist' ? k : 'book'
		ready = true
	})

	$effect(() => {
		const p = new URLSearchParams()
		if (q.trim()) p.set('q', q.trim())
		for (const g of genres) p.append('genre', g)
		for (const t of tags) p.append('tag', t)
		for (const c of collections) p.append('collection', c)
		for (const s of series) p.append('series', s)
		if (sort !== 'new') p.set('sort', sort)
		if (view !== 'grid') p.set('view', view)
		if (kind !== 'book') p.set('type', kind)
		// Hands off while a book is open: the URL is the book's then.
		if (!ready || page.state.book) return
		localStorage.setItem('shelf-view', view)
		const qs = p.toString()
		if (qs === location.search.slice(1)) return
		// shallow: only the URL changes, no load runs and focus stays in the search box
		goto(`/shelf/${qs ? `?${qs}` : ''}`, { state: {}, shallow: true, replace: true, reset: false })
	})

	// --- Opening a book in place (shallow routing) ---------------------------
	// The URL becomes /shelf/<slug>/ while the grid or list stays mounted.
	// Desktop: the book opens in a pane on the right and the shelf keeps
	// scrolling (and stays clickable) beside it; another click swaps the book.
	// Phones: a full-screen overlay. Modified clicks (new tab, …), a direct
	// visit or a reload get the full static page instead.
	let desktop = $state(false)
	$effect(() => {
		const mq = matchMedia('(min-width: 1024px)')
		desktop = mq.matches
		const update = () => (desktop = mq.matches)
		mq.addEventListener('change', update)
		return () => mq.removeEventListener('change', update)
	})

	async function openBook(e: MouseEvent, card: ShelfCard) {
		if (kind === 'wishlist') {
			// No public page: open what is already loaded, in place.
			e.preventDefault()
			const book = wishlist?.find((b) => b.id === card.id)
			if (!book || page.state.book?.book.id === book.id) return
			goto(`/shelf/?type=wishlist&item=${book.slug}`, {
				state: { book: { book, tsekadoUrl: data.tsekadoUrl } },
				shallow: true,
				replace: !!page.state.book
			})
			return
		}
		if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
		e.preventDefault()
		const slug = card.slug
		if (page.state.book?.book.slug === slug) return
		const href = `/shelf/${slug}/`
		// Live data at hand: open it straight away (it may be newer than the build).
		const live = liveShelf.bySlug(slug)
		if (live) {
			goto(href, {
				state: { book: { book: live, tsekadoUrl: data.tsekadoUrl } },
				shallow: true,
				replace: !!page.state.book
			})
			return
		}
		const result = await preloadData(href)
		if (result.type === 'loaded' && result.status === 200) {
			// Swapping books replaces the entry, so one Back always closes the pane.
			goto(href, {
				state: { book: result.data as App.PageState['book'] },
				shallow: true,
				replace: !!page.state.book
			})
		} else {
			goto(href)
		}
	}
	const closeBook = () => history.back()
	// A book opened from the build is replaced by its live version when that arrives.
	const openBookData = $derived.by(() => {
		const open = page.state.book
		const live = open && liveShelf.byId(open.book.id)
		return live ? { ...open, book: live } : open
	})
	const openSlug = $derived(openBookData?.book.slug)
	const paneOpen = $derived(!!openBookData && desktop)

	let sheet = $state<BottomSheet>()

	// The pane starts at the top of each book and takes focus (without
	// scrolling the page), so keyboard users land in what they opened.
	let paneEl = $state<HTMLElement>()
	$effect(() => {
		void openSlug
		if (!paneEl) return
		paneEl.scrollTop = 0
		paneEl.focus({ preventScroll: true })
	})

	/** Desktop: a click on the shelf that is not on a control or a book closes the pane. */
	function onShelfClick(e: MouseEvent) {
		if (!paneOpen) return
		const target = e.target as Element
		if (target.closest('a, button, input, select, label, [role="group"]')) return
		closeBook()
	}
	function onKeydown(e: KeyboardEvent) {
		if (paneOpen && e.key === 'Escape' && !document.querySelector('dialog[open]')) closeBook()
	}

	// Accent- and case-insensitive, like tsekado's own search.
	const fold = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
	const cmp = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' })
	// Missing years sort last in either direction.
	const yearOf = (b: ShelfCard) => (b.year ? Number(b.year) : null)
	const byYear = (dir: 1 | -1) => (a: ShelfCard, b: ShelfCard) => {
		const ya = yearOf(a)
		const yb = yearOf(b)
		if (ya === null || yb === null) return ya === yb ? cmp(a.title, b.title) : ya === null ? 1 : -1
		return dir * (ya - yb) || cmp(a.title, b.title)
	}

	const filtered = $derived.by(() => {
		const terms = fold(q).split(/\s+/).filter(Boolean)
		const list = source.filter((b) => {
			// Within a list: any of the picked values. Across lists: all must match.
			if (genres.length && !genres.some((g) => b.genres.includes(g))) return false
			if (tags.length && !tags.some((t) => b.tags.includes(t))) return false
			if (collections.length && !collections.some((c) => b.collections.includes(c))) return false
			if (series.length && !series.includes(b.series)) return false
			if (!terms.length) return true
			const hay = fold(`${b.title} ${b.subtitle} ${b.author} ${b.publisher} ${b.year}`)
			return terms.every((t) => hay.includes(t))
		})
		const by: Record<Sort, (a: ShelfCard, b: ShelfCard) => number> = {
			new: (a, b) => b.addedAt - a.addedAt,
			'alpha-asc': (a, b) => cmp(a.title, b.title),
			'alpha-desc': (a, b) => cmp(b.title, a.title),
			'author-asc': (a, b) =>
				(a.author ? (b.author ? cmp(a.author, b.author) : -1) : b.author ? 1 : 0) || cmp(a.title, b.title),
			'year-desc': byYear(-1),
			'year-asc': byYear(1)
		}
		// A series reads in its own order (No. 1, 2, …) unless another sort is picked.
		if (series.length && sort === 'new') {
			return [...list].sort(
				(a, b) =>
					cmp(a.series, b.series) ||
					(a.seriesIndex ?? Infinity) - (b.seriesIndex ?? Infinity) ||
					cmp(a.title, b.title)
			)
		}
		return [...list].sort(by[sort])
	})

	// Covers that failed to load (e.g. a file missing on the server) fall back
	// to the drawn cover instead of an empty box.
	let broken = $state(new Set<string>())
	const coverOf = (b: ShelfCard) => (b.thumbnail && !broken.has(b.id) ? b.thumbnail : '')
	function coverFailed(id: string) {
		broken = new Set(broken).add(id)
	}

	const hasActiveFilters = $derived(
		q.trim() !== '' || genres.length > 0 || tags.length > 0 || collections.length > 0 || series.length > 0
	)

	function clearAll() {
		q = ''
		genres = []
		tags = []
		collections = []
		series = []
	}

	/** Table headers toggle between their two sorts. */
	function sortBy(asc: Sort, desc: Sort) {
		sort = sort === asc ? desc : asc
	}
	function ariaSort(asc: Sort, desc: Sort) {
		return sort === asc ? 'ascending' : sort === desc ? 'descending' : 'none'
	}

	// --- Virtual list -------------------------------------------------------
	// Only the rows in (and just around) the viewport are in the DOM. The page
	// scrolls as a whole, so the window is the scroller; the list's own offset
	// from the top of the document is measured after every layout change.
	const ROW = 44
	const OVERSCAN = 10
	let scrollY = $state(0)
	let innerHeight = $state(800)
	let barHeight = $state(0)
	let listTop = $state(0)
	let listEl = $state<HTMLElement>()

	function measure() {
		if (listEl) listTop = listEl.getBoundingClientRect().top + window.scrollY
	}
	$effect(() => {
		// re-measure when the list appears, or the bar above it changes height
		void [view, barHeight, filtered.length, paneOpen]
		tick().then(measure)
	})

	const first = $derived(Math.max(0, Math.floor((scrollY - listTop) / ROW) - OVERSCAN))
	const lastRow = $derived(
		Math.min(filtered.length, Math.ceil((scrollY - listTop + innerHeight) / ROW) + OVERSCAN)
	)
	const rows = $derived(filtered.slice(first, Math.max(first, lastRow)))
</script>

<svelte:window bind:scrollY bind:innerHeight onresize={measure} onkeydown={onKeydown} />

<svelte:head>
	<title>{openBookData ? `${openBookData.book.title} — Shelf` : 'Shelf'} — oxomoto</title>
	<meta name="description" content="Books on the shelf: art, photography, design and fiction." />
</svelte:head>

<main
	class={['shelf-root flex w-full flex-col', paneOpen && 'with-pane']}
	style="--bar-h: {barHeight}px; --row-h: {ROW}px"
>
	<!-- Top bar: home, every filter, the view switch and the count, in one row -->
	<div
		class="bar bg-mauve dark:bg-dark sticky top-0 z-20 -mx-[2px] -mt-[2px] flex flex-wrap items-center gap-[2px] border-b p-[2px] text-sm"
		bind:clientHeight={barHeight}
	>
		<HomeO />
		<h1 class="sr-only">Shelf</h1>

		<!-- What the search runs over: books by default -->
		{#if kinds.length > 1}
			<div class="segmented kinds" role="group" aria-label="Show">
				{#each kinds as k (k)}
					<button type="button" aria-pressed={kind === k} onclick={() => setKind(k)}>
						{KIND_LABEL[k]}{#if counts[k] !== null}<span class="opacity-60">&nbsp;{counts[k]}</span>{/if}
					</button>
				{/each}
			</div>
		{/if}

		<label class="control min-w-40 flex-1 sm:max-w-72">
			<span class="sr-only">Search</span>
			<input type="search" bind:value={q} placeholder="Search {KIND_LABEL[kind].toLowerCase()}: title, author, publisher…" class="w-full" />
		</label>

		{#if genreOptions.length}
			<MultiSelect label="Genres" options={genreOptions} bind:selected={genres} />
		{/if}
		{#if tagOptions.length}
			<MultiSelect label="Tags" options={tagOptions} bind:selected={tags} />
		{/if}
		{#if collectionOptions.length}
			<MultiSelect label="Collections" options={collectionOptions} bind:selected={collections} />
		{/if}

		<label class="control">
			<span class="sr-only">Sort by</span>
			<select bind:value={sort}>
				{#each SORT_OPTIONS as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
			</select>
		</label>

		{#if hasActiveFilters}
			<button type="button" class="has-parens cursor-pointer underline" onclick={clearAll}>clear</button>
		{/if}

		<p class="ml-auto opacity-70" aria-live="polite">
			{filtered.length}
			{{ book: ['book', 'books'], periodical: ['periodical', 'periodicals'], wishlist: ['wanted', 'wanted'] }[kind][
				filtered.length === 1 ? 0 : 1
			]}
		</p>

		{#if view === 'grid'}
			<label class="cols" title="Columns">
				<span class="sr-only">Columns</span>
				<input
					type="range"
					min="1"
					max={maxCols}
					step="1"
					value={shownCols ?? Math.min(autoCols, maxCols)}
					oninput={(e) => (cols = Number(e.currentTarget.value))}
				/>
				<span class="cols-n" aria-hidden="true">{shownCols ?? Math.min(autoCols, maxCols)}</span>
			</label>
			{#if cols !== null}
				<button type="button" class="has-parens cursor-pointer text-xs underline" onclick={() => (cols = null)}>auto</button>
			{/if}
		{/if}

		<AdminLogin tsekadoUrl={data.tsekadoUrl} />

		<div class="segmented" role="group" aria-label="View">
			<button type="button" aria-pressed={view === 'grid'} onclick={() => (view = 'grid')} title="Grid">
				<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"
					><path d="M1.5 1.5h5v5h-5zM9.5 1.5h5v5h-5zM1.5 9.5h5v5h-5zM9.5 9.5h5v5h-5z" /></svg
				>
				<span class="sr-only">Grid</span>
			</button>
			<button type="button" aria-pressed={view === 'list'} onclick={() => (view = 'list')} title="List">
				<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"
					><path d="M1.5 3h13M1.5 8h13M1.5 13h13" /></svg
				>
				<span class="sr-only">List</span>
			</button>
		</div>

		<!-- What is picked, right under the dropdowns: one click removes it. -->
		{#if genres.length || tags.length || collections.length || series.length}
			<ul class="picked" aria-label="Active filters">
				{#each series as s (s)}
					<li>
						<button
							type="button"
							class="pick hover-soft"
							aria-label="Remove series {s}"
							onclick={() => (series = series.filter((x) => x !== s))}
						>
							<span class="opacity-60">series</span> {s} <span aria-hidden="true">×</span>
						</button>
					</li>
				{/each}
				{#each collections as c (c)}
					<li>
						<button
							type="button"
							class="pick hover-soft"
							aria-label="Remove collection {c}"
							onclick={() => (collections = collections.filter((x) => x !== c))}
						>
							<span class="opacity-60">collection</span> {c} <span aria-hidden="true">×</span>
						</button>
					</li>
				{/each}
				{#each genres as g (g)}
					<li>
						<button
							type="button"
							class="pick hover-soft"
							aria-label="Remove genre {g}"
							onclick={() => (genres = genres.filter((x) => x !== g))}
						>
							<span class="opacity-60">genre</span> {g} <span aria-hidden="true">×</span>
						</button>
					</li>
				{/each}
				{#each tags as t (t)}
					<li>
						<button
							type="button"
							class="pick hover-soft"
							aria-label="Remove tag {t}"
							onclick={() => (tags = tags.filter((x) => x !== t))}
						>
							#{t} <span aria-hidden="true">×</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class="shelf-body" onclick={onShelfClick}>
		{#if kind === 'wishlist'}
			<!-- Admin only: share the wishlist with anyone, for 30 days. -->
			<div class="share-row text-sm">
				<button type="button" class="share-btn hover-soft" onclick={shareWishlist} disabled={sharing || !wishlist}>
					{sharing ? 'Creating link…' : 'Share wishlist · 30-day link'}
				</button>
				{#if share}
					<input
						class="share-url"
						readonly
						value={share.url}
						aria-label="Share link"
						onfocus={(e) => e.currentTarget.select()}
					/>
					<span class="opacity-70">
						{share.copied ? 'Copied. ' : ''}Works until {formatDay(share.expiresAt)}.
					</span>
				{/if}
				{#if shareError}<span class="text-tomato" role="alert">{shareError}</span>{/if}
			</div>
		{/if}

		{#if !data.configured && !liveShelf.books}
			<p class="py-16 text-center text-sm opacity-70">The shelf is not connected yet.</p>
		{:else if kind === 'wishlist' && !wishlist}
			<div class="py-16 text-center text-sm opacity-70" aria-live="polite">
				{#if wishlistLoading}
					Loading the wishlist…
				{:else if wishlistError}
					<p>{wishlistError}</p>
					{#if wishlistNeedsLogin}<button type="button" class="has-parens cursor-pointer underline" onclick={() => (shelfAdmin.loginRequested = true)}>
						sign in
					</button>{/if}
				{/if}
			</div>
		{:else if filtered.length === 0}
			<p class="py-16 text-center text-sm opacity-70">No books match these filters.</p>
		{:else if view === 'grid'}
			<ul
				class={['grid-view', shownCols !== null && 'fixed-cols']}
				style={shownCols !== null ? `--grid-cols: ${shownCols}` : undefined}
				bind:this={gridEl}
			>
				{#each filtered as book, i (book.id)}
					<li class="book" aria-current={openSlug === book.slug ? 'true' : undefined}>
						<a
							href={kind === 'wishlist' ? `/shelf/?type=wishlist&item=${book.slug}` : `/shelf/${book.slug}/`}
							class="cover-link"
							aria-label={book.title}
							onclick={(e) => openBook(e, book)}
						>
							{#if coverOf(book)}
								<img
									src={coverOf(book)}
									alt=""
									width={300}
									height={400}
									loading={i < 12 ? 'eager' : 'lazy'}
									class="cover"
									onerror={() => coverFailed(book.id)}
								/>
							{:else}
								<!-- Many copies have no cover scan; the fallback is part of the design. -->
								<span class="cover fallback" aria-hidden="true">
									<span class="text-xs opacity-70">{book.publisher}</span>
									<span class="leading-tight">{book.title}</span>
									<span class="text-xs opacity-70">{book.author || book.subtitle}</span>
								</span>
							{/if}
						</a>
						{#if shelfAdmin.current}
							<a href={editUrl(data.tsekadoUrl, book.id)} target="_blank" rel="noopener" class="edit-pill">edit</a>
						{/if}
						<a href={kind === 'wishlist' ? `/shelf/?type=wishlist&item=${book.slug}` : `/shelf/${book.slug}/`} class="title" onclick={(e) => openBook(e, book)}>
							<h2>{book.title}</h2>
						</a>
						{#if book.author || book.subtitle}<p class="meta">{book.author || book.subtitle}</p>{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<div
				class={['table', shelfAdmin.current && 'with-edit']}
				role="table"
				aria-label="Books"
				aria-rowcount={filtered.length + 1}
			>
				<div class="thead" role="rowgroup">
					<div class="tr" role="row" aria-rowindex={1}>
						<span role="columnheader" class="c-cover"><span class="sr-only">Cover</span></span>
						<span role="columnheader" aria-sort={ariaSort('alpha-asc', 'alpha-desc')}>
							<button type="button" onclick={() => sortBy('alpha-asc', 'alpha-desc')}>Title</button>
						</span>
						<span role="columnheader" class="c-author" aria-sort={sort === 'author-asc' ? 'ascending' : 'none'}>
							<button type="button" onclick={() => (sort = 'author-asc')}>Author</button>
						</span>
						<span role="columnheader" class="c-publisher">Publisher</span>
						<span role="columnheader" class="c-year" aria-sort={ariaSort('year-asc', 'year-desc')}>
							<button type="button" onclick={() => sortBy('year-desc', 'year-asc')}>Year</button>
						</span>
						<span role="columnheader" class="c-condition">Condition</span>
						{#if shelfAdmin.current}<span role="columnheader" class="c-edit"><span class="sr-only">Edit</span></span>{/if}
					</div>
				</div>

				<div class="tbody" role="rowgroup" bind:this={listEl} style="height: {filtered.length * ROW}px">
					<div class="window" style="transform: translateY({first * ROW}px)">
						{#each rows as book, i (book.id)}
							<div
								class="tr"
								role="row"
								aria-rowindex={first + i + 2}
								aria-current={openSlug === book.slug ? 'true' : undefined}
							>
								<span role="cell" class="c-cover">
									{#if coverOf(book)}
										<img
											src={coverOf(book)}
											alt=""
											width={30}
											height={40}
											loading="lazy"
											onerror={() => coverFailed(book.id)}
										/>
									{:else}
										<span class="thumb-fallback" aria-hidden="true"></span>
									{/if}
								</span>
								<span role="cell" class="c-title">
									<a href={kind === 'wishlist' ? `/shelf/?type=wishlist&item=${book.slug}` : `/shelf/${book.slug}/`} class="row-link" onclick={(e) => openBook(e, book)}>
										{book.title}
									</a>
									{#if book.subtitle}<span class="sub">{book.subtitle}</span>{/if}
								</span>
								<span role="cell" class="c-author">{book.author}</span>
								<span role="cell" class="c-publisher">{book.publisher}</span>
								<span role="cell" class="c-year">{book.year}</span>
								<span role="cell" class="c-condition">{book.condition}</span>
								{#if shelfAdmin.current}
									<span role="cell" class="c-edit">
										<a href={editUrl(data.tsekadoUrl, book.id)} target="_blank" rel="noopener" class="edit-link">edit</a>
									</span>
								{/if}
							</div>
						{/each}
					</div>
				</div>
			</div>
		{/if}
	</div>

	{#if openBookData && desktop}
		<!-- Desktop: a pane beside the shelf, which keeps scrolling underneath. -->
		<aside
			class="pane bg-mauve text-darkSand dark:bg-dark dark:text-darkText"
			aria-label={openBookData.book.title}
			tabindex="-1"
			bind:this={paneEl}
		>
			<BookView book={openBookData.book} tsekadoUrl={openBookData.tsekadoUrl} onclose={closeBook} />
		</aside>
	{/if}
</main>

{#if openBookData && !desktop}
	<!-- Small screens: a drawer from the bottom (drag down, tap above, × or Back to close). -->
	<BottomSheet label={openBookData.book.title} onclose={closeBook} bind:this={sheet}>
		<BookView book={openBookData.book} tsekadoUrl={openBookData.tsekadoUrl} onclose={() => sheet?.close()} />
	</BottomSheet>
{/if}

<style>
	/* One spacing unit for the whole shelf: 2px. */

	/* --- top bar --- */
	.control select,
	.control input {
		height: 2rem;
		border: 1px solid currentColor;
		background: transparent;
		padding: 0 2px;
		font: inherit;
	}
	.control select {
		background-color: var(--color-mauve);
		cursor: pointer;
	}
	:global(.dark) .control select {
		background-color: var(--color-dark);
	}
	.segmented {
		display: inline-flex;
		height: 2rem;
		border: 1px solid currentColor;
		overflow: hidden;
	}
	.segmented button {
		display: grid;
		place-items: center;
		width: 2rem;
		cursor: pointer;
		transition: background-color 0.2s ease;
	}
	.segmented button + button {
		border-left: 1px solid currentColor;
	}
	.segmented button:hover {
		background: var(--color-hover);
	}
	.segmented button[aria-pressed='true'] {
		background: currentColor;
	}
	.kinds button {
		display: inline-flex;
		align-items: center;
		width: auto;
		padding: 0 4px;
		white-space: nowrap;
	}
	/* explicit colours: the generic pressed style fills with currentColor,
	   which would follow the inverted text colour and hide the label */
	.kinds button[aria-pressed='true'] {
		background: var(--color-darkSand);
		color: var(--color-mauve);
	}
	:global(.dark) .kinds button[aria-pressed='true'] {
		background: var(--color-darkText);
		color: var(--color-dark);
	}
	.share-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 2px;
		padding: 2px 0;
	}
	.share-btn {
		height: 2rem;
		border: 1px solid currentColor;
		padding: 0 4px;
		cursor: pointer;
	}
	.share-btn:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.share-url {
		flex: 1;
		min-width: 12rem;
		max-width: 40rem;
		height: 2rem;
		border: 1px solid currentColor;
		background: transparent;
		padding: 0 2px;
		font: inherit;
		font-size: 0.75rem;
	}
	.segmented button[aria-pressed='true'] svg {
		stroke: var(--color-mauve);
	}
	:global(.dark) .segmented button[aria-pressed='true'] svg {
		stroke: var(--color-dark);
	}
	.segmented svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.2;
	}

	/* picked genres and tags: their own row under the controls */
	.picked {
		display: flex;
		flex-basis: 100%;
		flex-wrap: wrap;
		gap: 2px;
	}
	.pick {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		height: 1.5rem;
		border: 1px solid currentColor;
		padding: 0 2px;
		font-size: 0.75rem;
		cursor: pointer;
	}

	/* --- grid: edge to edge, as many columns as fit --- */
	.grid-view {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
		gap: 2px;
		width: 100%;
		padding: 2px 0 3rem;
	}
	@media (min-width: 1024px) {
		.grid-view {
			grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
		}
	}
	/* chosen with the slider */
	.grid-view.fixed-cols {
		grid-template-columns: repeat(var(--grid-cols), minmax(0, 1fr));
	}
	.cols {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		height: 2rem;
	}
	.cols input {
		width: 6rem;
		accent-color: currentColor;
		cursor: pointer;
	}
	.cols-n {
		min-width: 1.2rem;
		font-variant-numeric: tabular-nums;
		text-align: right;
	}
	.book {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
		padding-bottom: 2px;
	}
	.cover-link {
		position: relative;
		display: block;
		overflow: hidden;
	}
	.cover-link::before,
	.cover-link::after {
		display: none !important;
	}
	.cover-link img,
	.cover-link .fallback {
		transition: opacity 0.2s ease;
	}
	@media (hover: hover) {
		.cover-link:hover img,
		.cover-link:hover .fallback {
			opacity: 0.85;
		}
	}
	/* The whole cover, scaled to fit the 3:4 cell and centred, never cropped. */
	.cover {
		display: block;
		width: 100%;
		aspect-ratio: 3 / 4;
		object-fit: contain;
		object-position: top;
	}
	.fallback {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		padding: 2px;
		font-size: 0.9rem;
		background: var(--color-hover);
	}
	/* admin only: straight to the item in tsekado */
	.edit-pill {
		position: absolute;
		top: 2px;
		right: 2px;
		z-index: 1;
		padding: 0 2px;

		color: transparent;
		font-size: 0.7rem;
	}
	.edit-pill:hover {
		color:white;
		background-color: var(--color-tomato);
	}
	.edit-pill::before,
	.edit-pill::after {
		display: none !important;
	}
	.edit-link {
		position: relative;
		z-index: 1;
	}
	.title,
	.meta {
		font-size: 0.8rem;
		line-height: 1.35;
		padding: 0 2px;
	}
	.title {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.title::before,
	.title::after {
		display: none;
	}
	.title:hover {
		text-decoration: none;
	}
	.title h2 {
		font: inherit;
		font-weight: 600;
	}
	.meta {
		opacity: 0.7;
	}

	/* --- table (virtual list) --- */
	.table {
		width: 100%;
		padding-bottom: 3rem;
		font-size: 0.85rem;
	}
	.tr {
		--cols: 2rem minmax(10rem, 2.2fr) minmax(7rem, 1.3fr) minmax(7rem, 1.2fr) 3rem 5.5rem;
		display: grid;
		grid-template-columns: var(--cols);
		align-items: center;
		gap: 2px;
		padding: 0 2px;
	}
	.with-edit .tr {
		grid-template-columns: var(--cols) 2.5rem;
	}
	.thead {
		position: sticky;
		top: var(--bar-h);
		z-index: 10;
		background: var(--color-mauve);
		border-bottom: 1px solid currentColor;
	}
	:global(.dark) .thead {
		background: var(--color-dark);
	}
	.thead .tr {
		height: 1.75rem;
		font-size: 0.75rem;
		opacity: 0.75;
	}
	.thead button {
		cursor: pointer;
		font: inherit;
	}
	[aria-sort='ascending'] button::after {
		content: ' ↑';
	}
	[aria-sort='descending'] button::after {
		content: ' ↓';
	}
	.tbody {
		position: relative;
	}
	.window {
		will-change: transform;
	}
	.tbody .tr {
		position: relative;
		height: var(--row-h);
		border-bottom: 1px solid rgb(0 0 0 / 0.08);
		transition: background-color 0.15s ease;
	}
	:global(.dark) .tbody .tr {
		border-bottom-color: rgb(255 255 255 / 0.08);
	}
	.tbody .tr:hover {
		background: var(--color-hover);
	}
	.tbody .tr > span {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.c-cover img,
	.thumb-fallback {
		display: block;
		width: 1.9rem;
		height: 2.55rem;
		object-fit: contain;
		background: var(--color-hover);
	}
	.c-title {
		display: flex;
		flex-direction: column;
		line-height: 1.3;
	}
	.c-title .sub {
		font-size: 0.75rem;
		opacity: 0.6;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.row-link {
		overflow: hidden;
		text-overflow: ellipsis;
		font-weight: 600;
	}
	/* the whole row is the link's hit area */
	.row-link::before {
		display: none !important;
	}
	.row-link::after {
		content: '' !important;
		position: absolute;
		inset: 0;
		width: auto !important;
	}
	.c-year,
	.c-edit {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.c-author,
	.c-publisher,
	.c-condition {
		opacity: 0.8;
	}
	/* narrower screens keep the columns that identify a book */
	@media (max-width: 900px) {
		.tr {
			--cols: 2rem minmax(8rem, 2fr) minmax(6rem, 1.2fr) 3rem;
		}
		.c-publisher,
		.c-condition {
			display: none;
		}
	}
	@media (max-width: 560px) {
		.tr {
			--cols: 2rem minmax(0, 1fr);
		}
		.c-author,
		.c-year {
			display: none;
		}
	}

	/* --- the open book, marked in the shelf --- */
	.book[aria-current='true'] .cover-link {
		outline: 2px solid currentColor;
		outline-offset: -2px;
	}
	.book[aria-current='true'] .title {
		text-decoration: none;
	}
	.tbody .tr[aria-current='true'] {
		background: var(--color-hover);
	}
	.shelf-body {
		flex: 1;
	}

	/* --- desktop: dual pane --- */
	/* The shelf narrows to the left and keeps scrolling with the page; the
	   book sits in a fixed pane on the right with its own scroll. */
	.shelf-root {
		/* half the page each: the items fill the left half, the book the right */
		--pane-w: 50vw;
	}
	.with-pane .shelf-body {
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
		animation: slide 0.24s cubic-bezier(0.16, 1, 0.3, 1);
	}
	@keyframes slide {
		from {
			opacity: 0;
			transform: translateX(1rem);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.cover-link img,
		.cover-link .fallback,
		.tbody .tr {
			transition: none;
		}
		.pane {
			animation: none;
		}
	}
</style>
