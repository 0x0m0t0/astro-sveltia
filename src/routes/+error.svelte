<script lang="ts">
	// The site's error page. One case is not an error at all: a book added in
	// tsekado since the last deploy has no built page, so bunny serves
	// 404.html, the app lands here, and the book is looked up in the live shelf.
	import { page } from '$app/state'
	import HomeO from '#lib/components/HomeO.svelte'
	import BookView from '#lib/components/BookView.svelte'
	import { liveShelf } from '#lib/shelfLive.svelte.ts'

	const slug = $derived(page.status === 404 ? page.url.pathname.match(/^\/shelf\/([^/]+)\/?$/)?.[1] : undefined)
	$effect(() => {
		if (slug) liveShelf.load()
	})
	const book = $derived(slug ? liveShelf.bySlug(slug) : undefined)
	const message = $derived(page.status === 404 ? 'Nothing here.' : (page.error?.message ?? 'Something went wrong.'))
</script>

<svelte:head>
	<title>{book ? `${book.title} — Shelf` : page.status} — oxomoto</title>
</svelte:head>

{#if slug}
	<div class="bg-mauve dark:bg-dark sticky top-0 z-20 -mx-[2px] -mt-[2px] flex h-9 items-center gap-[2px] border-b p-[2px] text-sm">
		<HomeO />
		<a href="/shelf/">shelf</a>
	</div>

	<main class="shelf-root flex w-full flex-col pt-[2px] pb-12" style="--fill-h: calc(100dvh - 2.25rem)">
		{#if book}
			<!-- no tsekado address here: no edit link until the next deploy builds the page -->
			<BookView {book} tsekadoUrl="" />
		{:else if !liveShelf.settled}
			<p class="py-16 text-center text-sm opacity-70">Loading…</p>
		{:else}
			<p class="py-16 text-center text-sm opacity-70">
				This book is not on the shelf. <a href="/shelf/">← whole shelf</a>
			</p>
		{/if}
	</main>
{:else}
	<main class="flex flex-1 flex-col items-center justify-center gap-2 py-16 text-center">
		<h1 class="text-xl">{page.status}</h1>
		<p class="opacity-70">{message}</p>
		<p><a href="/">← home</a></p>
	</main>
{/if}
