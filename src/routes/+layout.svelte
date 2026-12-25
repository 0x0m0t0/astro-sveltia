<script lang="ts">
	import '../app.css'
	import Header from '#lib/components/Header.svelte'
	import Footer from '#lib/components/Footer.svelte'
	import { onMount } from 'svelte'
	import { onNavigate } from '$app/navigation'
	import { page } from '$app/state'

	let { children } = $props()

	// /shelf is a full-screen tool with its own top bar (and a corner link home).
	// By path, not route id: a book not built yet lands on the error page, whose route id is unset.
	const bare = $derived(page.url.pathname.startsWith('/shelf'))

	onMount(() => {
		document.querySelectorAll('[data-track]').forEach((button) => {
			button.addEventListener('click', () => {
				if (typeof (window as any).rybbit !== 'undefined') {
					const eventName = button.getAttribute('data-track') || 'Button Click'
					;(window as any).rybbit.event(eventName, {
						buttonId: button.id || '',
						buttonText: button.textContent?.trim() || '',
						pageLocation: window.location.pathname
					})
				}
			})
		})
	})

	onNavigate((navigation) => {
		// Shallow navigations (e.g. /shelf's filters and book overlay) only change
		// the URL: no page swap to animate.
		if (!document.startViewTransition || navigation.shallow) return
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve()
				await navigation.complete
			})
		})
	})
</script>

<div class="bg-mauve text-darkSand dark:bg-dark dark:text-darkText flex flex-grow flex-col">
	{#if !bare}<Header />{/if}
	{@render children()}
	<Footer />
</div>
