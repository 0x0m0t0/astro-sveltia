/**
 * Edge Script (bunny.net) serving the latest films from the Letterboxd RSS
 * feed as JSON, for the /now page. It replaces the separate letterboxd-api
 * Worker: the feed is public, so there is no token.
 *
 * - Letterboxd is asked at most once an hour per edge instance (in-memory
 *   cache), and browsers may keep the answer for an hour.
 * - Only pages on the allowed origins may read it (CORS).
 *
 * Build: `pnpm edge:build` → edge/dist/letterboxd.js; deploy: see README.
 */
import * as BunnySDK from '@bunny.net/edgescript-sdk'
import { XMLParser } from 'fast-xml-parser'

const FEED = 'https://letterboxd.com/oxomoto/rss/'
const LIMIT = 6
const CACHE_MS = 60 * 60 * 1000

const ALLOWED_ORIGINS = [
	'https://oxomoto.co',
	'https://www.oxomoto.co',
	'http://localhost:5173',
	'http://localhost:4173'
]
// the bunny.net test address of the static site (sites-oxomoto-….b-cdn.net)
const ALLOWED_PATTERN = /^https:\/\/sites-oxomoto-[a-z0-9-]+\.b-cdn\.net$/

export interface Movie {
	title: string
	year?: string
	link?: string
	poster?: string
	stars?: string
	watchedOn: string
}

type FeedItem = {
	title?: string
	link?: string
	description?: string
	'letterboxd:filmTitle'?: string | number
	'letterboxd:filmYear'?: number
	'letterboxd:memberRating'?: number
	'letterboxd:watchedDate'?: string
}

const posterRegex = /<img[^>]*src="([^"]*)"[^>]*>/
const toStars = (rating: number) => '★'.repeat(Math.floor(rating)) + (rating % 1 ? '½' : '')

// isArray: a feed with one entry would otherwise parse as an object
// htmlEntities: decode &#039; etc. in film titles
const parser = new XMLParser({ isArray: (name) => name === 'item', htmlEntities: true })

let cached: { at: number; movies: Movie[] } | null = null

async function latestMovies(): Promise<Movie[]> {
	if (cached && Date.now() - cached.at < CACHE_MS) return cached.movies

	const res = await fetch(FEED, { headers: { 'User-Agent': 'oxomoto.co' } })
	if (!res.ok) throw new Error(`Letterboxd feed returned ${res.status}`)

	const items: FeedItem[] = parser.parse(await res.text())?.rss?.channel?.item ?? []
	const movies = items
		.filter((item) => item['letterboxd:watchedDate'])
		.slice(0, LIMIT)
		.map((item) => {
			const rating = item['letterboxd:memberRating']
			return {
				title: String(item['letterboxd:filmTitle'] ?? item.title ?? ''),
				year: item['letterboxd:filmYear'] ? String(item['letterboxd:filmYear']) : undefined,
				// the feed links the diary entry (/oxomoto/film/…); link the film page instead
				link: item.link?.replace('/oxomoto/', '/'),
				poster: item.description?.match(posterRegex)?.[1],
				stars: rating != null ? toStars(rating) : undefined,
				watchedOn: item['letterboxd:watchedDate']!
			}
		})

	cached = { at: Date.now(), movies }
	return movies
}

function corsHeaders(origin: string | null): Record<string, string> {
	if (!origin || !(ALLOWED_ORIGINS.includes(origin) || ALLOWED_PATTERN.test(origin))) return {}
	return { 'access-control-allow-origin': origin, vary: 'origin' }
}

BunnySDK.net.http.serve(async (request: Request) => {
	const cors = corsHeaders(request.headers.get('origin'))

	if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
	if (request.method !== 'GET') return new Response('method not allowed', { status: 405, headers: cors })

	try {
		const movies = await latestMovies()
		return Response.json(
			{ movies },
			{ headers: { ...cors, 'cache-control': 'public, max-age=3600' } }
		)
	} catch (error) {
		console.error('Failed to fetch the Letterboxd feed:', error)
		// an old list beats none
		if (cached) return Response.json({ movies: cached.movies, stale: true }, { headers: cors })
		return Response.json({ movies: [], error: 'letterboxd unavailable' }, { status: 502, headers: cors })
	}
})
