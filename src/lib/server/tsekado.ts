// BUILD-TIME access to the live tsekado instance. /shelf is prerendered from
// it like every other page, so the API key stays on the build machine and the
// shelf refreshes on each deploy. The mapping (what is public, slugs, image
// URLs) lives in $lib/tsekado-map, shared with the Edge Script.
import { TSEKADO_URL, TSEKADO_API_KEY } from '$app/env/private'
import { dev } from '$app/env'
import { tsekadoClient, type ShelfBook } from '#lib/tsekado-map.ts'

export { toCard } from '#lib/tsekado-map.ts'
export type { ShelfBook, ShelfCard, ItemType } from '#lib/tsekado-map.ts'

export const isTsekadoConfigured = Boolean(TSEKADO_URL && TSEKADO_API_KEY)
const client = isTsekadoConfigured ? tsekadoClient(TSEKADO_URL, TSEKADO_API_KEY) : null

/** The instance's address is public anyway (covers load from it); admin edit links use it. */
export const tsekadoUrl = client?.base ?? ''

/**
 * Every public book and periodical, in full. A build fetches once and shares
 * it with every page; the dev server refetches after a minute, so edits in
 * tsekado (a new tag, a new photo) show up without restarting it.
 */
let shelf: { at: number; books: Promise<ShelfBook[]> } | null = null
const DEV_TTL_MS = 60_000

export function loadShelf(): Promise<ShelfBook[]> {
	if (!client) return Promise.resolve([])
	if (!shelf || (dev && Date.now() - shelf.at > DEV_TTL_MS)) {
		const books = client.shelf()
		// a failed fetch is not cached: the next request tries again
		books.catch(() => (shelf = null))
		shelf = { at: Date.now(), books }
	}
	return shelf.books
}
