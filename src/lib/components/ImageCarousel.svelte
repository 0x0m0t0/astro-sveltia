<script lang="ts">
	// The images of one book: cover first, then the gallery.
	//
	// Inline, the stage is --stage-h tall (33vh unless the parent says; the
	// thumbnail strip comes out of that height, so the two fill it exactly); ⤢ (or a click on the image) opens
	// a full-screen viewer at the same image. Both are native scroll-snap
	// scrollers, so swiping, trackpads and momentum behave as the platform
	// does; buttons, arrow keys and thumbnails just scroll them. The current
	// slide is read back from the scroll position, so every way of moving
	// keeps the counter in sync.
	//
	// The viewer is a modal <dialog>: it sits in the top layer, above the pane
	// and the phone overlay, and works where element fullscreen does not
	// (iPhone). Where the browser allows it, it also goes truly full screen.
	import { tick } from 'svelte'

	type Image = { src: string; caption: string }

	let { images, title }: { images: Image[]; title: string } = $props()

	const id = $props.id()
	let track = $state<HTMLElement>()
	let thumbs = $state<HTMLElement>()
	let viewer = $state<HTMLDialogElement>()
	let vtrack = $state<HTMLElement>()
	let index = $state(0)
	let vindex = $state(0)
	let full = $state(false)

	const many = $derived(images.length > 1)
	const label = (i: number) => images[i]?.caption || (i === 0 ? 'Cover' : `Image ${i + 1}`)
	const clamp = (i: number) => Math.max(0, Math.min(images.length - 1, i))
	const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')

	function scrollTo(el: HTMLElement | undefined, i: number, behavior: ScrollBehavior = smooth()) {
		el?.scrollTo({ left: clamp(i) * el.clientWidth, behavior })
	}
	const go = (i: number) => scrollTo(track, i)
	const vgo = (i: number) => scrollTo(vtrack, i)

	/** Reads the slide index back from a track's scroll position, once per frame. */
	function reader(get: () => HTMLElement | undefined, set: (i: number) => void) {
		let frame = 0
		return () => {
			cancelAnimationFrame(frame)
			frame = requestAnimationFrame(() => {
				const el = get()
				if (el) set(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)))
			})
		}
	}
	const onScroll = reader(() => track, (i) => (index = i))
	const onViewerScroll = reader(() => vtrack, (i) => (vindex = i))

	/** Arrow keys, Home and End move a track. */
	function keys(e: KeyboardEvent, at: number, move: (i: number) => void) {
		if (!many) return
		const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: images.length - 1 }[e.key]
		if (to === undefined) return
		e.preventDefault()
		move(to)
	}

	// When a track changes width (pane resized, screen rotated, fullscreen
	// entered), snap back to the slide it was on instead of landing between two.
	function keepSlide(el: HTMLElement, at: () => number) {
		const ro = new ResizeObserver(() => scrollTo(el, at(), 'auto'))
		ro.observe(el)
		return () => ro.disconnect()
	}
	$effect(() => (track ? keepSlide(track, () => index) : undefined))
	$effect(() => (vtrack ? keepSlide(vtrack, () => vindex) : undefined))

	// Keep the active thumbnail in view along the strip (without moving the page).
	$effect(() => {
		const el = thumbs?.children[index] as HTMLElement | undefined
		if (!el || !thumbs) return
		thumbs.scrollTo({ left: el.offsetLeft - (thumbs.clientWidth - el.clientWidth) / 2, behavior: 'smooth' })
	})

	// --- Full screen ---------------------------------------------------------
	async function openFull(at = index) {
		full = true
		vindex = at
		await tick()
		viewer?.showModal()
		scrollTo(vtrack, at, 'auto')
		viewer?.requestFullscreen?.().catch(() => {
			/* not allowed or not supported: the dialog already fills the screen */
		})
	}
	function closeFull() {
		if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
		viewer?.close()
	}
	/** However the viewer closed (×, Escape, leaving fullscreen), come back to its image. */
	function onViewerClose() {
		full = false
		scrollTo(track, vindex, 'auto')
	}
	function onFullscreenChange() {
		// Escape in real fullscreen only leaves fullscreen: close the viewer too.
		if (!document.fullscreenElement && viewer?.open) viewer.close()
	}
</script>

<svelte:document onfullscreenchange={onFullscreenChange} />

<!-- Arrow keys work from anywhere inside: the track or a thumbnail. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
	class={['carousel', many && 'many']}
	role="region"
	aria-roledescription="carousel"
	aria-label="Images of {title}"
	onkeydown={(e) => keys(e, index, go)}
>
	<div class="stage">
		<!-- A scrollable region must be reachable by keyboard (WCAG 2.1.1). -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div
			class="track"
			role="group"
			bind:this={track}
			onscroll={onScroll}
			tabindex={many ? 0 : -1}
			aria-label={many ? 'Slides: use the arrow keys to move between images' : 'Image'}
		>
			{#each images as img, i (img.src)}
				<figure
					class="slide"
					id="{id}-slide-{i}"
					aria-roledescription="slide"
					aria-label="{i + 1} of {images.length}: {label(i)}"
				>
					<!-- the image itself opens the viewer; the ⤢ button is the keyboard way -->
					<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
					<img
						src={img.src}
						alt={i === 0 ? title : `${title}: ${label(i)}`}
						width={600}
						height={800}
						loading={i < 2 ? 'eager' : 'lazy'}
						fetchpriority={i === 0 ? 'high' : undefined}
						draggable="false"
						onclick={() => openFull(i)}
					/>
				</figure>
			{/each}
		</div>

		{#if many}
			<button type="button" class="nav prev" onclick={() => go(index - 1)} disabled={index === 0} aria-label="Previous image">‹</button>
			<button
				type="button"
				class="nav next"
				onclick={() => go(index + 1)}
				disabled={index === images.length - 1}
				aria-label="Next image"
			>
				›
			</button>
			<span class="counter" aria-live="polite">{index + 1} / {images.length}</span>
		{/if}
		<button type="button" class="expand" onclick={() => openFull()} aria-label="View full screen" title="Full screen">⤢</button>
	</div>

	{#if images[index]?.caption}
		<p class="caption">{images[index].caption}</p>
	{/if}

	{#if many}
		<div class="thumbs" bind:this={thumbs}>
			{#each images as img, i (img.src)}
				<button
					type="button"
					class="thumb"
					aria-label="Show {label(i)}"
					aria-controls="{id}-slide-{i}"
					aria-current={i === index ? 'true' : undefined}
					onclick={() => go(i)}
				>
					<img src={img.src} alt="" width={45} height={60} loading="lazy" draggable="false" />
				</button>
			{/each}
		</div>
	{/if}
</div>

{#if full}
	<dialog
		class="viewer"
		bind:this={viewer}
		aria-label="{title}, full screen"
		onclose={onViewerClose}
		onkeydown={(e) => keys(e, vindex, vgo)}
	>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div class="vtrack" bind:this={vtrack} onscroll={onViewerScroll} tabindex="0" role="group" aria-label="Images">
			{#each images as img, i (img.src)}
				<figure class="vslide" aria-roledescription="slide" aria-label="{i + 1} of {images.length}: {label(i)}">
					<img src={img.src} alt={i === 0 ? title : `${title}: ${label(i)}`} loading={Math.abs(i - vindex) < 2 ? 'eager' : 'lazy'} draggable="false" />
				</figure>
			{/each}
		</div>
		{#if many}
			<button type="button" class="vnav prev" onclick={() => vgo(vindex - 1)} disabled={vindex === 0} aria-label="Previous image">‹</button>
			<button
				type="button"
				class="vnav next"
				onclick={() => vgo(vindex + 1)}
				disabled={vindex === images.length - 1}
				aria-label="Next image"
			>
				›
			</button>
		{/if}
		<div class="vbar">
			<span aria-live="polite">{#if many}{vindex + 1} / {images.length}{/if}{#if images[vindex]?.caption} · {images[vindex].caption}{/if}</span>
			<button type="button" class="vclose" onclick={closeFull} aria-label="Close full screen">×</button>
		</div>
	</dialog>
{/if}

<style>
	.carousel {
		display: flex;
		flex-direction: column;
		gap: 2px;
		width: 100%;
	}
	.stage {
		position: relative;
	}

	/* --- inline: --stage-h tall (thumbnails included), black around the image --- */
	.carousel {
		--thumbs-h: 0px;
	}
	.carousel.many {
		--thumbs-h: calc(3.75rem + 2px);
	}
	.track {
		display: flex;
		height: calc(var(--stage-h, 33vh) - var(--thumbs-h));
		min-height: 12rem;
		overflow-x: auto;
		overflow-y: hidden;
		scroll-snap-type: x mandatory;
		overscroll-behavior-x: contain;
		scrollbar-width: none;
		background: #000;
		outline: none;
	}
	.track::-webkit-scrollbar,
	.vtrack::-webkit-scrollbar,
	.thumbs::-webkit-scrollbar {
		display: none;
	}
	.track:focus-visible {
		box-shadow: inset 0 0 0 2px #fff;
	}
	.slide,
	.vslide {
		flex: 0 0 100%;
		min-width: 0;
		margin: 0;
		overflow: hidden;
		scroll-snap-align: start;
		scroll-snap-stop: always;
	}
	/* The whole image, scaled to fit (up or down), never cropped. */
	.slide img,
	.vslide img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: contain;
		user-select: none;
	}
	.slide img {
		cursor: zoom-in;
	}

	.nav,
	.expand {
		position: absolute;
		display: grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border: 1px solid currentColor;
		background: var(--color-mauve);
		font-size: 1.25rem;
		line-height: 1;
		cursor: pointer;
		opacity: 0.85;
		transition: opacity 0.15s ease;
	}
	.nav {
		top: 50%;
		margin-top: -1rem;
	}
	.expand {
		right: 2px;
		bottom: 2px;
		width: 1.75rem;
		height: 1.75rem;
		font-size: 1rem;
	}
	:global(.dark) .nav,
	:global(.dark) .expand,
	:global(.dark) .counter {
		background: var(--color-dark);
	}
	.nav:hover,
	.expand:hover {
		opacity: 1;
	}
	.nav:disabled {
		opacity: 0;
		pointer-events: none;
	}
	.nav.prev {
		left: 2px;
	}
	.nav.next {
		right: 2px;
	}
	/* Touch screens swipe; the arrows would only cover the image. */
	@media (hover: none) {
		.nav,
		.vnav {
			display: none;
		}
	}
	.counter {
		position: absolute;
		left: 2px;
		bottom: 2px;
		padding: 0 2px;
		background: var(--color-mauve);
		font-size: 0.7rem;
		font-variant-numeric: tabular-nums;
	}
	.caption {
		padding: 0 2px;
		font-size: 0.8rem;
		opacity: 0.7;
	}

	.thumbs {
		display: flex;
		gap: 2px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.thumb {
		flex: none;
		width: 2.8rem;
		height: 3.75rem;
		padding: 0;
		background: #000;
		cursor: pointer;
		opacity: 0.55;
		outline-offset: -2px;
		transition: opacity 0.15s ease;
	}
	.thumb:hover,
	.thumb[aria-current='true'] {
		opacity: 1;
	}
	.thumb[aria-current='true'] {
		outline: 2px solid currentColor;
	}
	.thumb img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: contain;
	}

	/* --- full screen viewer --- */
	.viewer {
		position: fixed;
		inset: 0;
		width: 100vw;
		max-width: none;
		height: 100dvh;
		max-height: none;
		margin: 0;
		border: 0;
		padding: 0;
		background: #000;
		color: #fff;
		overflow: hidden;
	}
	.viewer::backdrop {
		background: #000;
	}
	.vtrack {
		display: flex;
		width: 100%;
		height: 100%;
		overflow-x: auto;
		overflow-y: hidden;
		scroll-snap-type: x mandatory;
		overscroll-behavior: contain;
		scrollbar-width: none;
		outline: none;
	}
	.vnav,
	.vclose {
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		border: 1px solid rgb(255 255 255 / 0.6);
		background: rgb(0 0 0 / 0.5);
		color: #fff;
		font-size: 1.5rem;
		line-height: 1;
		cursor: pointer;
	}
	.vnav {
		position: absolute;
		top: 50%;
		margin-top: -1.25rem;
	}
	.vnav.prev {
		left: 2px;
	}
	.vnav.next {
		right: 2px;
	}
	.vnav:disabled {
		opacity: 0;
		pointer-events: none;
	}
	.vbar {
		position: absolute;
		inset: 0 0 auto 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 2px;
		padding: 2px;
		padding-top: max(2px, env(safe-area-inset-top));
		font-size: 0.8rem;
		font-variant-numeric: tabular-nums;
		text-shadow: 0 1px 2px #000;
	}

	@media (prefers-reduced-motion: reduce) {
		.nav,
		.expand,
		.thumb {
			transition: none;
		}
	}
</style>
