import type { PageServerLoad } from './$types'
import { loadShelf, toCard, isTsekadoConfigured, tsekadoUrl } from '#lib/server/tsekado.ts'

// Prerendered with the rest of the site from the live tsekado instance, so the
// shelf is as fresh as the last deploy. Filtering and sorting run in the
// browser over this list: a static page has no query string at build time.
export const load: PageServerLoad = async () => {
	const books = await loadShelf()
	return { books: books.map(toCard), configured: isTsekadoConfigured, tsekadoUrl }
}
