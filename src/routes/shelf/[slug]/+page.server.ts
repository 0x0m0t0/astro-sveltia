import type { EntryGenerator, PageServerLoad } from './$types'
import { error } from '@sveltejs/kit'
import { loadShelf, tsekadoUrl } from '#lib/server/tsekado.ts'

// One static page per public book at /shelf/<title-slug>/. The same data is
// what the listing preloads to open a book in place (shallow routing).
export const entries: EntryGenerator = async () => (await loadShelf()).map((b) => ({ slug: b.slug }))

export const load: PageServerLoad = async ({ params }) => {
	const book = (await loadShelf()).find((b) => b.slug === params.slug)
	if (!book) throw error(404, 'Book not found')
	return { book, tsekadoUrl }
}
