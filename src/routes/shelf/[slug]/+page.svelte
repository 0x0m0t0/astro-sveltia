<script lang="ts">
	// The full page for a book: reached by its URL directly, a new tab, or a
	// reload of an overlay. From the listing a click opens BookView in place.
	import HomeO from '#lib/components/HomeO.svelte'
	import AdminLogin from '#lib/components/AdminLogin.svelte'
	import BookView from '#lib/components/BookView.svelte'
	import { liveShelf } from '#lib/shelfLive.svelte.ts'

	let { data } = $props()
	// The built book first, then its live version (new photos, edits) once loaded.
	$effect(() => {
		liveShelf.load()
	})
	const book = $derived(liveShelf.byId(data.book.id) ?? data.book)
</script>

<svelte:head>
	<title>{book.title} — Shelf — oxomoto</title>
	<meta
		name="description"
		content={book.description.slice(0, 160) || `${book.title}${book.author ? ` — ${book.author}` : ''}`}
	/>
	{#if book.cover}<meta property="og:image" content={book.cover} />{/if}
</svelte:head>

<!-- a fixed height, so the images below can fill the rest of the screen without measuring -->
<div class="bg-mauve dark:bg-dark sticky top-0 z-20 -mx-[2px] -mt-[2px] flex h-9 items-center gap-[2px] border-b p-[2px] text-sm">
	<HomeO />
	<a href="/shelf/">shelf</a>
	<span class="ml-auto"><AdminLogin tsekadoUrl={data.tsekadoUrl} /></span>
</div>

<!-- Opened directly (not shallow): the book has the whole width to itself. -->
<main class="shelf-root flex w-full flex-col pt-[2px] pb-12" style="--fill-h: calc(100dvh - 2.25rem)">
	<BookView {book} tsekadoUrl={data.tsekadoUrl} />
</main>
