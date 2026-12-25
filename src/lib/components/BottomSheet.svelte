<script lang="ts">
	// A bottom drawer for small screens: slides up, closes by dragging it down
	// (by the handle, or by pulling the content down once it is scrolled to the
	// top), by tapping the dimmed area above it, by Escape or by Back.
	//
	// It is a modal <dialog>: top layer, focus kept inside, page behind inert.
	// The drag follows the finger 1:1 and can be caught again mid-way; on
	// release it closes if pulled far enough or flicked down fast enough.
	import type { Snippet } from 'svelte'

	let { label, onclose, children }: { label: string; onclose: () => void; children: Snippet } = $props()

	let dialog = $state<HTMLDialogElement>()
	let drawer = $state<HTMLElement>()
	let closing = false

	const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

	function show(el: HTMLDialogElement) {
		el.showModal()
	}

	/** Slide out from wherever the drawer is, then hand over to the owner, once. */
	export function close() {
		if (closing) return
		closing = true
		// onclose usually goes Back: calling it twice would leave the site.
		let done = false
		const finish = () => {
			if (done) return
			done = true
			onclose()
		}
		if (!drawer || reduced()) return finish()
		drawer.style.transition = 'transform 0.22s cubic-bezier(0.32, 0.72, 0, 1)'
		drawer.style.transform = 'translateY(100%)'
		dialog?.classList.add('leaving')
		drawer.addEventListener('transitionend', finish, { once: true })
		// in case transitionend never fires (tab hidden, …)
		setTimeout(finish, 300)
	}

	// --- dragging --------------------------------------------------------------
	let startY = 0
	let lastY = 0
	let lastT = 0
	let velocity = 0
	let dragging = false

	function begin(y: number) {
		dragging = true
		startY = lastY = y
		lastT = performance.now()
		velocity = 0
		if (drawer) drawer.style.transition = 'none'
	}
	function move(y: number) {
		if (!dragging || !drawer) return
		const now = performance.now()
		velocity = (y - lastY) / Math.max(1, now - lastT)
		lastY = y
		lastT = now
		// pulling up past the top gives a little, then stops (rubber band)
		const dy = y - startY
		const offset = dy >= 0 ? dy : -Math.sqrt(-dy) * 2
		drawer.style.transform = `translateY(${offset}px)`
	}
	function end() {
		if (!dragging || !drawer) return
		dragging = false
		const dy = lastY - startY
		const far = dy > Math.min(160, drawer.offsetHeight * 0.3)
		const flick = velocity > 0.6 && dy > 20
		if (far || flick) return close()
		drawer.style.transition = 'transform 0.3s cubic-bezier(0.32, 0.72, 0, 1)'
		drawer.style.transform = ''
	}

	// The handle: pointer events, any input.
	function onHandleDown(e: PointerEvent) {
		;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
		begin(e.clientY)
	}

	// The content: a downward pull only takes over once it is scrolled to the
	// top; otherwise it scrolls as usual. Touch listeners must be non-passive
	// to stop the page from scrolling, hence an attachment, not on:… props.
	function pullToClose(el: HTMLElement) {
		let armed = false
		let y0 = 0
		const start = (e: TouchEvent) => {
			armed = el.scrollTop <= 0
			y0 = e.touches[0].clientY
		}
		const moveT = (e: TouchEvent) => {
			const y = e.touches[0].clientY
			if (!dragging) {
				if (!armed || y - y0 < 6 || el.scrollTop > 0) return
				begin(y0)
			}
			e.preventDefault()
			move(y)
		}
		const stop = () => {
			armed = false
			end()
		}
		el.addEventListener('touchstart', start, { passive: true })
		el.addEventListener('touchmove', moveT, { passive: false })
		el.addEventListener('touchend', stop)
		el.addEventListener('touchcancel', stop)
		return () => {
			el.removeEventListener('touchstart', start)
			el.removeEventListener('touchmove', moveT)
			el.removeEventListener('touchend', stop)
			el.removeEventListener('touchcancel', stop)
		}
	}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	class="sheet-dialog"
	aria-label={label}
	bind:this={dialog}
	{@attach show}
	oncancel={(e) => {
		e.preventDefault()
		close()
	}}
	onclick={(e) => {
		if (e.target === e.currentTarget) close()
	}}
>
	<div class="drawer bg-mauve text-darkSand dark:bg-dark dark:text-darkText" bind:this={drawer}>
		<div
			class="handle"
			role="button"
			tabindex="0"
			aria-label="Close (or drag down)"
			onpointerdown={onHandleDown}
			onpointermove={(e) => move(e.clientY)}
			onpointerup={end}
			onpointercancel={end}
			onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), close())}
		>
			<span class="grip" aria-hidden="true"></span>
		</div>
		<div class="body" {@attach pullToClose}>
			{@render children()}
		</div>
	</div>
</dialog>

<style>
	.sheet-dialog {
		position: fixed;
		inset: 0;
		width: 100vw;
		max-width: none;
		height: 100dvh;
		max-height: none;
		margin: 0;
		border: 0;
		padding: 0;
		background: rgb(0 0 0 / 0.45);
		overflow: hidden;
		animation: dim 0.24s ease;
		transition: background-color 0.22s ease;
	}
	.sheet-dialog::backdrop {
		background: transparent;
	}
	.sheet-dialog:global(.leaving) {
		background: rgb(0 0 0 / 0);
	}
	/* the page behind does not scroll while the drawer is open */
	:global(html:has(dialog.sheet-dialog[open])) {
		overflow: hidden;
	}

	.drawer {
		position: absolute;
		inset: auto 0 0 0;
		display: flex;
		flex-direction: column;
		max-height: calc(100dvh - 2.5rem);
		border-top: 1px solid currentColor;
		padding-bottom: env(safe-area-inset-bottom);
		animation: rise 0.34s cubic-bezier(0.32, 0.72, 0, 1);
		will-change: transform;
	}
	.handle {
		flex: none;
		display: grid;
		place-items: center;
		height: 1.5rem;
		cursor: grab;
		touch-action: none;
		outline-offset: -2px;
	}
	.handle:active {
		cursor: grabbing;
	}
	.grip {
		width: 2.5rem;
		height: 4px;
		background: currentColor;
		opacity: 0.35;
	}
	.body {
		/* what a child can fill: the drawer's max height less the handle */
		--fill-h: calc(100dvh - 4rem - env(safe-area-inset-bottom));
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	@keyframes rise {
		from {
			transform: translateY(100%);
		}
	}
	@keyframes dim {
		from {
			background-color: rgb(0 0 0 / 0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.sheet-dialog,
		.drawer {
			animation: none;
			transition: none;
		}
	}
</style>
