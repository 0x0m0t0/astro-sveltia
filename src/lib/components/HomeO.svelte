<script lang="ts">
	// The little "O" that stands in for the site nav on full-screen pages.
	let { class: className = '' }: { class?: string } = $props()
</script>

<a href="/" class="home-o hover-soft {className}" aria-label="oxomoto — home" title="oxomoto">
	<span aria-hidden="true">O</span>
</a>

<style>
	.home-o {
		display: inline-grid;
		place-items: center;
		flex: none;
		width: 2rem;
		height: 2rem;
		border: 1px solid currentColor;
		border-radius: 999px;
		font-size: 0.9rem;
		line-height: 1;
	}
	/* a glyph link, not a text link: no site-wide parens */
	.home-o::before,
	.home-o::after {
		display: none !important;
	}
</style>
