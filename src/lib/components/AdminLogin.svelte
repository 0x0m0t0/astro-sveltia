<script lang="ts">
	import { onMount, tick } from 'svelte'
	import { shelfAdmin } from '#lib/shelfAdmin.svelte.ts'

	let { tsekadoUrl }: { tsekadoUrl: string } = $props()

	let dialog = $state<HTMLDialogElement>()
	let emailInput = $state<HTMLInputElement>()
	let email = $state('')
	let password = $state('')
	let busy = $state(false)
	let error = $state('')

	onMount(() => shelfAdmin.restore(tsekadoUrl))

	// Something needs a (fresh) sign-in, e.g. the wishlist in a new tab.
	$effect(() => {
		if (shelfAdmin.loginRequested && dialog && !dialog.open) open()
	})

	async function open() {
		error = ''
		dialog?.showModal()
		await tick()
		emailInput?.focus()
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault()
		busy = true
		error = ''
		try {
			await shelfAdmin.login(tsekadoUrl, email.trim(), password)
			password = ''
			dialog?.close()
		} catch (err) {
			error = err instanceof Error ? err.message : 'Sign-in failed.'
		} finally {
			busy = false
		}
	}
</script>

{#if tsekadoUrl}
	{#if shelfAdmin.current}
		<span class="flex items-center gap-[2px] text-xs opacity-80">
			<span>{shelfAdmin.current.name}</span>
			<button type="button" class="has-parens cursor-pointer underline" onclick={() => shelfAdmin.logout()}>
				log out
			</button>
		</span>
	{:else}
		<button type="button" class="has-parens cursor-pointer text-xs opacity-60 hover:opacity-100" onclick={open}>
			admin
		</button>
	{/if}

	<dialog
		bind:this={dialog}
		onclose={() => (shelfAdmin.loginRequested = false)}
		class="bg-mauve text-darkSand dark:bg-dark dark:text-darkText m-auto w-80 border p-0 backdrop:bg-black/40"
		aria-labelledby="admin-title"
	>
		<form class="flex flex-col gap-[2px] p-[2px] text-sm" onsubmit={submit}>
			<h2 id="admin-title" class="text-base">Admin</h2>
			<p class="text-xs opacity-70">Sign in with your tsekado account for edit links, the wishlist and wishlist share links.</p>
			<label class="flex flex-col gap-[2px]">
				Email
				<input
					bind:this={emailInput}
					bind:value={email}
					type="email"
					autocomplete="username"
					required
					class="h-8 border bg-transparent px-[2px]"
				/>
			</label>
			<label class="flex flex-col gap-[2px]">
				Password
				<input
					bind:value={password}
					type="password"
					autocomplete="current-password"
					required
					class="h-8 border bg-transparent px-[2px]"
				/>
			</label>
			{#if error}<p class="text-tomato text-xs" role="alert">{error}</p>{/if}
			<div class="flex justify-end gap-[2px]">
				<button type="button" class="hover-soft cursor-pointer px-[2px] py-[2px]" onclick={() => dialog?.close()}>
					Cancel
				</button>
				<button type="submit" class="hover-soft cursor-pointer border px-[2px] py-[2px]" disabled={busy}>
					{busy ? 'Signing in…' : 'Sign in'}
				</button>
			</div>
		</form>
	</dialog>
{/if}
