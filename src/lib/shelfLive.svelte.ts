// The live shelf. /shelf and every book page are built at deploy time; in the
// browser they swap in what the Edge Script (GET /shelf) reads from tsekado
// now, so edits (a new photo, a new book) show without a redeploy. Read once
// per visit and shared by the listing, the pane and the book pages. Until it
// arrives, or when it cannot be had, the built data stays on screen.
import { shelfApi } from '#lib/shelfAdmin.svelte.ts'
import type { ShelfBook } from '#lib/tsekado-map.ts'

class LiveShelf {
	/** null until the live list has loaded (it may never: then the build stands). */
	books = $state<ShelfBook[] | null>(null)
	/** Set once the attempt is over, loaded or not. */
	settled = $state(false)
	#loading: Promise<void> | null = null

	/** Starts the one read per visit; safe to call from every page. */
	load(): Promise<void> {
		this.#loading ??= (async () => {
			try {
				const res = await fetch(`${shelfApi}shelf`, { headers: { accept: 'application/json' } })
				const body = res.ok ? await res.json() : null
				if (Array.isArray(body?.books)) this.books = body.books
			} catch {
				/* offline, or the script is down: the built shelf stays */
			} finally {
				this.settled = true
			}
		})()
		return this.#loading
	}

	bySlug(slug: string): ShelfBook | undefined {
		return this.books?.find((b) => b.slug === slug)
	}
	byId(id: string): ShelfBook | undefined {
		return this.books?.find((b) => b.id === id)
	}
}

export const liveShelf = new LiveShelf()
