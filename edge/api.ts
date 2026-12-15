/**
 * Edge Script (bunny.net) for the two live parts of the static site:
 *
 *   GET  /letterboxd  latest films from the public Letterboxd RSS feed
 *                     (GET / answers the same, for older builds)
 *   POST /contact     the contact form, sent as one plain-text email via eusend
 *
 * Letterboxd is asked at most once an hour per edge instance. Only the
 * site's own pages may call it (CORS).
 *
 * Environment (bunny scripts env): EUSEND_API_KEY (secret); optional
 * CONTACT_FROM (default "oxomoto.co <contact@farniente.eu>") and CONTACT_TO
 * (default studio@farniente.eu). Without EUSEND_API_KEY the form answers 503.
 *
 * Build: `pnpm edge:build` → edge/dist/api.js; deploy: `pnpm edge:deploy`.
 */
import * as BunnySDK from '@bunny.net/edgescript-sdk'
import { XMLParser } from 'fast-xml-parser'
import type { ContactMessage, Movie } from '../src/lib/api.ts'

const FEED = 'https://letterboxd.com/oxomoto/rss/'
const LIMIT = 6
const FEED_CACHE_MS = 60 * 60 * 1000

const ALLOWED_ORIGINS = [
	'https://oxomoto.co',
	'https://www.oxomoto.co',
	'http://localhost:5173',
	'http://localhost:4173'
]
// the bunny.net test address of the static site (sites-oxomoto-….b-cdn.net)
const ALLOWED_PATTERN = /^https:\/\/sites-oxomoto-[a-z0-9-]+\.b-cdn\.net$/

const env = (key: string): string => {
	const g = globalThis as {
		process?: { env?: Record<string, string | undefined> }
		Deno?: { env?: { get(k: string): string | undefined } }
	}
	return g.process?.env?.[key] ?? g.Deno?.env?.get(key) ?? ''
}

// ---------- Letterboxd ----------

type FeedItem = {
	title?: string
	link?: string
	description?: string
	'letterboxd:filmTitle'?: string | number
	'letterboxd:filmYear'?: number
	'letterboxd:memberRating'?: number
	'letterboxd:memberLike'?: string
	'letterboxd:rewatch'?: string
	'letterboxd:watchedDate'?: string
}

const posterRegex = /<img[^>]*src="([^"]*)"[^>]*>/
const toStars = (rating: number) => '★'.repeat(Math.floor(rating)) + (rating % 1 ? '½' : '')

// isArray: a feed with one entry would otherwise parse as an object
// htmlEntities: decode &#039; etc. in film titles
const parser = new XMLParser({ isArray: (name) => name === 'item', htmlEntities: true })

let cached: { at: number; movies: Movie[] } | null = null

async function latestMovies(): Promise<Movie[]> {
	if (cached && Date.now() - cached.at < FEED_CACHE_MS) return cached.movies

	const res = await fetch(FEED, { headers: { 'User-Agent': 'oxomoto.co' } })
	if (!res.ok) throw new Error(`Letterboxd feed returned ${res.status}`)

	const items: FeedItem[] = parser.parse(await res.text())?.rss?.channel?.item ?? []
	const movies = items
		.filter((item) => item['letterboxd:watchedDate'])
		.slice(0, LIMIT)
		.map((item): Movie => {
			const rating = item['letterboxd:memberRating']
			return {
				title: String(item['letterboxd:filmTitle'] ?? item.title ?? ''),
				year: item['letterboxd:filmYear'] ? String(item['letterboxd:filmYear']) : undefined,
				// the feed links the diary entry (/oxomoto/film/…); link the film page instead
				link: item.link?.replace('/oxomoto/', '/'),
				poster: item.description?.match(posterRegex)?.[1],
				rating: rating ?? undefined,
				stars: rating != null ? toStars(rating) : undefined,
				liked: item['letterboxd:memberLike'] === 'Yes',
				rewatch: item['letterboxd:rewatch'] === 'Yes',
				watchedOn: item['letterboxd:watchedDate']!
			}
		})

	cached = { at: Date.now(), movies }
	return movies
}

// ---------- contact form ----------

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** one line, no control characters: these go into a subject line */
const line = (v: unknown, max: number) =>
	String(v ?? '')
		.replace(/[\u0000-\u001f\u007f]+/g, ' ')
		.trim()
		.slice(0, max)

// Limits, per edge instance and 10-minute window:
// - 5 messages per visitor, keyed on X-Real-IP only (never X-Forwarded-For,
//   which a client can append to). A client that spoofs it still hits:
// - 30 messages in total, whoever claims to send them, so the inbox can't
//   be flooded however the per-visitor key is gamed.
// The per-visitor map is swept of expired entries and capped in size.
const WINDOW_MS = 10 * 60 * 1000
const MAX_PER_VISITOR = 5
const MAX_TOTAL = 30
const MAX_TRACKED = 2000
const recent = new Map<string, number[]>()
let total: number[] = []

function tooMany(visitor: string): boolean {
	const now = Date.now()
	const fresh = (ts: number[]) => ts.filter((t) => now - t < WINDOW_MS)

	total = fresh(total)
	if (total.length >= MAX_TOTAL) return true

	if (recent.size >= MAX_TRACKED) {
		for (const [k, ts] of recent) if (!fresh(ts).length) recent.delete(k)
		// still full: forget the oldest entries (Map keeps insertion order)
		for (const k of recent.keys()) {
			if (recent.size < MAX_TRACKED) break
			recent.delete(k)
		}
	}

	const hits = fresh(recent.get(visitor) ?? [])
	if (hits.length >= MAX_PER_VISITOR) return true
	hits.push(now)
	recent.delete(visitor) // re-insert so the map stays ordered by last use
	recent.set(visitor, hits)
	total.push(now)
	return false
}

async function contact(request: Request): Promise<{ status: number; body: Record<string, unknown> }> {
	let input: ContactMessage
	try {
		input = await request.json()
	} catch {
		return { status: 400, body: { error: 'Expected a JSON body.' } }
	}
	// bots fill in the hidden field; tell them it worked
	if (line(input.website, 200)) return { status: 200, body: { ok: true } }

	const name = line(input.name, 200)
	const email = line(input.email, 320).toLowerCase()
	const message = String(input.message ?? '').trim().slice(0, 5000)
	if (!name || !EMAIL.test(email) || message.length < 2) {
		return { status: 400, body: { error: 'Please fill in your name, a valid email and a message.' } }
	}

	const visitor = (request.headers.get('x-real-ip') ?? 'unknown').slice(0, 64)
	if (tooMany(visitor)) return { status: 429, body: { error: 'Too many messages; please try again later.' } }

	const key = env('EUSEND_API_KEY')
	if (!key) return { status: 503, body: { error: 'The contact form is not set up yet.' } }

	const res = await fetch('https://api.eusend.dev/emails', {
		method: 'POST',
		headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
		body: JSON.stringify({
			from: env('CONTACT_FROM') || 'oxomoto.co <contact@farniente.eu>',
			to: env('CONTACT_TO') || 'studio@farniente.eu',
			reply_to: email,
			subject: `oxomoto.co: message from ${name}`,
			text: `${name} <${email}>\n\n${message}\n\n— sent from the contact form on oxomoto.co; reply to answer.`
		})
	})
	if (res.ok) return { status: 200, body: { ok: true } }
	console.error('eusend', res.status, (await res.text()).slice(0, 300))
	return { status: 502, body: { error: 'Your message could not be sent. Please try again later.' } }
}

// ---------- routing ----------

function cors(origin: string | null): Record<string, string> {
	if (!origin || !(ALLOWED_ORIGINS.includes(origin) || ALLOWED_PATTERN.test(origin))) return {}
	return {
		'access-control-allow-origin': origin,
		'access-control-allow-methods': 'GET, POST, OPTIONS',
		'access-control-allow-headers': 'content-type',
		vary: 'origin'
	}
}

BunnySDK.net.http.serve(async (request: Request) => {
	const headers = cors(request.headers.get('origin'))
	const { pathname } = new URL(request.url)

	if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })

	if (request.method === 'POST' && pathname === '/contact') {
		// only the site's own pages may send
		if (!headers['access-control-allow-origin']) return new Response('forbidden', { status: 403 })
		const { status, body } = await contact(request)
		return Response.json(body, { status, headers })
	}

	if (request.method === 'GET' && (pathname === '/letterboxd' || pathname === '/')) {
		try {
			const movies = await latestMovies()
			return Response.json({ movies }, { headers: { ...headers, 'cache-control': 'public, max-age=3600' } })
		} catch (error) {
			console.error('Failed to fetch the Letterboxd feed:', error)
			// an old list beats none
			if (cached) return Response.json({ movies: cached.movies, stale: true }, { headers })
			return Response.json({ movies: [], error: 'letterboxd unavailable' }, { status: 502, headers })
		}
	}

	return new Response('not found', { status: 404, headers })
})
