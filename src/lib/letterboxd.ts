/**
 * The /now page's films come live from the Edge Script in edge/letterboxd.ts,
 * read in the browser (the page itself is static). Point this at the script's
 * address; on oxomoto.co that will be its custom domain.
 */
export const LETTERBOXD_API = 'https://oxomoto-letterboxd-vgrc9.bunny.run/'

export interface Movie {
	title: string
	year?: string
	link?: string
	poster?: string
	stars?: string
	watchedOn: string
}
