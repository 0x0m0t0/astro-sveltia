<script lang="ts">
	import { onMount } from 'svelte'
	import type { PageData } from './$types'
	import { API, type Movie } from '#lib/api.ts'

	let { data }: { data: PageData } = $props()

	// The films load live in the browser from the site's Edge Script (it reads
	// Letterboxd); the rest of the page is static.
	let movies = $state<Movie[]>([])
	let loading = $state(true)
	let failed = $state(false)
	onMount(async () => {
		try {
			const res = await fetch(`${API}letterboxd`)
			if (!res.ok && res.status !== 502) throw new Error(String(res.status))
			movies = ((await res.json()).movies ?? []) as Movie[]
			failed = movies.length === 0
		} catch {
			failed = true
		} finally {
			loading = false
		}
	})

	const monthNames = [
		'January',
		'February',
		'March',
		'April',
		'May',
		'June',
		'July',
		'August',
		'September',
		'October',
		'November',
		'December'
	]

	function getOrdinalSuffix(day: number) {
		if (day > 3 && day < 21) return 'th'
		switch (day % 10) {
			case 1:
				return 'st'
			case 2:
				return 'nd'
			case 3:
				return 'rd'
			default:
				return 'th'
		}
	}

	function watched(iso: string) {
		const date = new Date(iso)
		const day = date.getDate()
		return `${day}${getOrdinalSuffix(day)} of ${monthNames[date.getMonth()]} ${date.getFullYear()}`
	}

	/** five stars, each full, half or empty, for drawing the score */
	function starParts(rating: number): ('full' | 'half' | 'empty')[] {
		return Array.from({ length: 5 }, (_, i) =>
			rating >= i + 1 ? 'full' : rating >= i + 0.5 ? 'half' : 'empty'
		)
	}
</script>

<svelte:head>
	<title>Now — oxomoto</title>
</svelte:head>

<main class="flex h-full flex-col items-center gap-4 px-4">
	<section class="w-80">
		<h2 class="bg-dark/10 my-4 w-full rounded-md p-2 text-center dark:bg-white/10">Now</h2>
		<ul aria-label="now activities" class="now">
			{#each data.activities as a}
				<li>{a.activity}</li>
			{/each}
		</ul>
	</section>

	<section class="flex w-full max-w-3xl flex-col items-center">
		<h2 class="bg-dark/10 my-4 w-80 rounded-md p-2 text-center dark:bg-white/10">
			Seen
			<a
				data-track="letterboxd"
				href="https://letterboxd.com/oxomoto/"
				rel="noopener"
				class="hover-soft rounded px-1 underline">( letterboxd )</a
			>
		</h2>

		<ul class="films" aria-busy={loading}>
			{#if loading}
				{#each { length: 6 } as _, i (i)}
					<li class="film" aria-hidden="true">
						<div class="poster skeleton"></div>
						<div class="mt-3 h-4 w-3/4 rounded bg-black/10 dark:bg-white/10"></div>
						<div class="mt-2 h-3 w-1/2 rounded bg-black/10 dark:bg-white/10"></div>
					</li>
				{/each}
			{/if}

			{#each movies as m (m.link ?? m.title)}
				<li class="film">
					<a href={m.link} class="poster-link" rel="noopener" aria-label="{m.title} on Letterboxd">
						<img
							src={m.poster ?? '/assets/placeholder/pattern_checkerboard.png'}
							alt=""
							width={300}
							height={450}
							loading="lazy"
							class="poster"
						/>
						<span class="overlay">
							{#if m.rating != null}
								<span class="score" aria-label="{m.rating} out of 5 stars">
									<span class="number">{m.rating.toFixed(1)}</span>
									<span class="stars" aria-hidden="true">
										{#each starParts(m.rating) as part, i (i)}<span class="star {part}">★</span>{/each}
									</span>
								</span>
							{:else}
								<span class="score unrated">not rated</span>
							{/if}
							{#if m.liked}<span class="icon" title="Liked" aria-label="liked">♥</span>{/if}
							{#if m.rewatch}<span class="icon" title="Rewatched" aria-label="rewatched">↻</span>{/if}
						</span>
					</a>

					<a href={m.link} class="title" rel="noopener"><h3>{m.title}</h3></a>
					<p class="meta">{m.year}{m.year ? ' · ' : ''}{watched(m.watchedOn)}</p>
					{#if m.rating != null && m.rating <= 1}
						<span class="avoid">Avoid</span>
					{/if}
				</li>
			{/each}
		</ul>

		{#if failed}
			<p class="text-sm">The latest films are on <a href="https://letterboxd.com/oxomoto/">Letterboxd</a>.</p>
		{/if}
	</section>
</main>

<style>
	ul.now li {
		list-style-type: circle;
		list-style-position: inside;
		padding-bottom: 0.25rem;
	}

	/* two posters a row on phones, three from tablets up */
	.films {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 2rem 1.25rem;
		width: 100%;
		padding-bottom: 3rem;
	}
	@media (min-width: 640px) {
		.films {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	.film {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.poster-link {
		position: relative;
		display: block;
		border-radius: 0.375rem;
		overflow: hidden;
		box-shadow: 0 10px 24px -12px rgb(0 0 0 / 0.45);
		transition: transform 0.25s ease, box-shadow 0.25s ease;
	}
	@media (hover: hover) {
		.poster-link:hover {
			transform: translateY(-3px);
			box-shadow: 0 16px 32px -14px rgb(0 0 0 / 0.55);
		}
	}
	.poster {
		display: block;
		width: 100%;
		aspect-ratio: 2 / 3;
		object-fit: cover;
	}
	.skeleton {
		border-radius: 0.375rem;
		background: rgb(0 0 0 / 0.08);
		animation: pulse 1.4s ease-in-out infinite;
	}
	:global(.dark) .skeleton {
		background: rgb(255 255 255 / 0.08);
	}
	@keyframes pulse {
		50% {
			opacity: 0.5;
		}
	}

	/* score on the poster: white on a dark fade, the heart after the stars */
	.overlay {
		position: absolute;
		inset: auto 0 0 0;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 2.5rem 0.6rem 0.55rem;
		background: linear-gradient(to top, rgb(0 0 0 / 0.85) 30%, rgb(0 0 0 / 0));
		color: #fff;
		font-size: 0.8rem;
		line-height: 1;
	}
	.score {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
	.number {
		font-variant-numeric: tabular-nums;
	}
	.stars {
		letter-spacing: 0.05em;
	}
	.star.empty {
		opacity: 0.35;
	}
	/* a half star: white on the left half, faint on the right */
	.star.half {
		background: linear-gradient(90deg, #fff 50%, rgb(255 255 255 / 0.35) 50%);
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
	}
	.unrated {
		opacity: 0.75;
	}

	/* title, year and date: one small size */
	.title,
	.meta,
	.avoid {
		font-size: 0.8rem;
		line-height: 1.35;
	}
	.title {
		margin-top: 0.6rem;
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	/* no parenthesis slot before the title (site-wide link style) */
	.title::before,
	.title::after {
		display: none;
	}
	.title:hover {
		text-decoration: none;
	}
	.title h3 {
		font: inherit;
		font-weight: 600;
	}
	.meta {
		opacity: 0.7;
	}
	.avoid {
		align-self: flex-start;
		margin-top: 0.3rem;
		border: 1px solid currentColor;
		border-radius: 0.27rem;
		padding: 0.1em 0.5em;
	}
</style>
