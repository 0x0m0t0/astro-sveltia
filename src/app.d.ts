import type { ShelfBook } from '#lib/tsekado-map.ts'

declare global {
	namespace App {
		interface PageState {
			/** A book opened over the shelf by shallow routing (/shelf/<slug>/). */
			book?: { book: ShelfBook; tsekadoUrl: string }
		}
	}
}

export {}
