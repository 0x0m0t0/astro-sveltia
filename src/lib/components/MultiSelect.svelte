<script lang="ts">
	// A compact multi-select for the shelf's top bar: one button, a panel of
	// checkboxes. Native checkboxes keep keyboard and screen-reader behaviour
	// for free; the panel adds a search box once the list gets long.
	type Option = { value: string; count: number }

	let {
		label,
		options,
		selected = $bindable([])
	}: { label: string; options: Option[]; selected: string[] } = $props()

	const id = $props.id()
	let open = $state(false)
	let query = $state('')
	let root = $state<HTMLElement>()
	let button = $state<HTMLButtonElement>()

	const fold = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
	const shown = $derived(query ? options.filter((o) => fold(o.value).includes(fold(query))) : options)

	function toggle(value: string) {
		selected = selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]
	}

	function onWindowPointer(e: PointerEvent) {
		if (open && root && !root.contains(e.target as Node)) open = false
	}
	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && open) {
			open = false
			button?.focus()
		}
	}
</script>

<svelte:window onpointerdown={onWindowPointer} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="relative" bind:this={root} onkeydown={onKeydown}>
	<button
		bind:this={button}
		type="button"
		class={['trigger hover-soft', selected.length && 'active']}
		aria-expanded={open}
		aria-controls="{id}-panel"
		onclick={() => (open = !open)}
	>
		{label}{#if selected.length}<span class="badge">{selected.length}</span>{/if}
		<svg viewBox="0 0 10 6" width="9" height="6" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg>
	</button>

	{#if open}
		<div id="{id}-panel" class="panel bg-mauve dark:bg-dark" role="group" aria-label={label}>
			{#if options.length > 8}
				<input
					type="search"
					bind:value={query}
					placeholder="Filter {label.toLowerCase()}…"
					aria-label="Filter {label.toLowerCase()}"
					class="h-7 w-full border bg-transparent px-[2px]"
				/>
			{/if}
			<ul class="max-h-72 overflow-y-auto">
				{#each shown as o (o.value)}
					<li>
						<label class="option hover-soft">
							<input type="checkbox" checked={selected.includes(o.value)} onchange={() => toggle(o.value)} />
							<span class="flex-1 truncate">{o.value}</span>
							<span class="opacity-50">{o.count}</span>
						</label>
					</li>
				{:else}
					<li class="p-[2px] opacity-60">Nothing matches.</li>
				{/each}
			</ul>
			{#if selected.length}
				<button type="button" class="has-parens cursor-pointer self-start text-xs underline" onclick={() => (selected = [])}>
					clear {label.toLowerCase()}
				</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.trigger {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		height: 2rem;
		border: 1px solid currentColor;
		padding: 0 2px;
		cursor: pointer;
	}
	.trigger svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.3;
		transition: transform 0.2s ease;
	}
	.trigger[aria-expanded='true'] svg {
		transform: rotate(180deg);
	}
	.badge {
		display: inline-grid;
		place-items: center;
		min-width: 1.1rem;
		height: 1.1rem;
		border-radius: 999px;
		padding: 0 0.3rem;
		background: currentColor;
		font-size: 0.7rem;
	}
	/* the count reads in the page colour on the filled pill */
	.badge {
		color: var(--color-mauve);
	}
	:global(.dark) .badge {
		color: var(--color-dark);
	}
	.panel {
		position: absolute;
		top: calc(100% + 2px);
		left: 0;
		z-index: 30;
		display: flex;
		flex-direction: column;
		min-width: 13rem;
		max-width: 18rem;
		border: 1px solid currentColor;
		padding: 2px;
		gap: 2px;
		box-shadow: 0 16px 32px -14px rgb(0 0 0 / 0.35);
		transform-origin: top left;
		animation: pop 0.16s cubic-bezier(0.16, 1, 0.3, 1);
	}
	.option {
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 2px;
		cursor: pointer;
	}
	.option input {
		accent-color: currentColor;
	}
	@keyframes pop {
		from {
			opacity: 0;
			transform: translateY(-0.25rem) scale(0.98);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.panel {
			animation: none;
		}
		.trigger svg {
			transition: none;
		}
	}
</style>
