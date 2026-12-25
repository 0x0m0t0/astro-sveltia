/**
 * Edge Script (bunny.net) for the live parts of the static site:
 *
 *   GET  /letterboxd      latest films from the public Letterboxd RSS feed
 *                         (GET / answers the same, for older builds)
 *   POST /contact         the contact form, sent as one plain-text email via eusend
 *   GET  /wishlist        the tsekado wishlist, for a signed-in editor
 *                         (Authorization: Bearer <tsekado session token>) or
 *                         anyone holding a share link (?s=<token>)
 *   POST /wishlist/share  a share link valid for 30 days (editors only)
 *   GET  /shelf           the public shelf, live from tsekado: what the static
 *                         /shelf (built at deploy) swaps in once it loads
 *
 * Letterboxd is asked at most once an hour per edge instance. Only the
 * site's own pages may call it (CORS).
 *
 * Environment (bunny scripts env): EUSEND_API_KEY (secret); optional
 * CONTACT_FROM (default "oxomoto.co <contact@farniente.eu>") and CONTACT_TO
 * (default studio@farniente.eu). Without EUSEND_API_KEY the form answers 503.
 * The wishlist needs TSEKADO_URL, TSEKADO_API_KEY (a viewer key, secret) and
 * SHARE_SECRET (secret; long and random). Rotating SHARE_SECRET revokes every
 * share link at once. Without them /wishlist answers 503.
 *
 * Build: `pnpm edge:build` → edge/dist/api.js; deploy: `pnpm edge:deploy`.
 */
import * as BunnySDK from '@bunny.net/edgescript-sdk'
import { XMLParser } from 'fast-xml-parser'
import type { ContactMessage, Movie } from '../src/lib/api.ts'
import { tsekadoClient, type ShelfBook } from '../src/lib/tsekado-map.ts'

const FEED = 'https://letterboxd.com/oxomoto/rss/'
const LIMIT = 6
const FEED_CACHE_MS = 60 * 60 * 1000

const ALLOWED_ORIGINS = [
	'https://oxomoto.co',
	'https://www.oxomoto.co',
	'http://localhost:5173',
	'http://localhost:4173'
]
// the bunny.net test address of the static site (sites-oxomoto-….b-cdn.net),
// and any local dev or preview port
const ALLOWED_PATTERN = /^(https:\/\/sites-oxomoto-[a-z0-9-]+\.b-cdn\.net|http:\/\/localhost:\d+)$/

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

// ---------- wishlist ----------

const SHARE_DAYS = 30
const EDITORS = ['admin', 'staff']
const utf8 = new TextEncoder()

const b64url = (bytes: Uint8Array) =>
	btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const fromB64url = (s: string) =>
	Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) =>
		c.charCodeAt(0)
	)

const wishlistConfigured = () => Boolean(env('TSEKADO_URL') && env('TSEKADO_API_KEY') && env('SHARE_SECRET'))

function hmacKey(): Promise<CryptoKey> {
	return crypto.subtle.importKey('raw', utf8.encode(env('SHARE_SECRET')), { name: 'HMAC', hash: 'SHA-256' }, false, [
		'sign',
		'verify'
	])
}

/**
 * A share token is `<payload>.<signature>`: the payload says what it opens
 * and until when (Unix seconds), the HMAC makes it unforgeable. Nothing is
 * stored, so a link cannot be revoked on its own; rotating SHARE_SECRET
 * revokes them all.
 */
async function signShare(): Promise<{ token: string; expiresAt: number }> {
	const expiresAt = Math.floor(Date.now() / 1000) + SHARE_DAYS * 86400
	const payload = b64url(utf8.encode(JSON.stringify({ v: 1, scope: 'wishlist', exp: expiresAt })))
	const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(), utf8.encode(payload)))
	return { token: `${payload}.${b64url(sig)}`, expiresAt }
}

async function checkShare(token: string): Promise<{ ok: true; expiresAt: number } | { ok: false; expired: boolean }> {
	try {
		const [payload, sig] = token.split('.')
		if (!payload || !sig) return { ok: false, expired: false }
		const valid = await crypto.subtle.verify('HMAC', await hmacKey(), fromB64url(sig), utf8.encode(payload))
		if (!valid) return { ok: false, expired: false }
		const data = JSON.parse(new TextDecoder().decode(fromB64url(payload)))
		if (data.scope !== 'wishlist' || typeof data.exp !== 'number') return { ok: false, expired: false }
		if (data.exp * 1000 < Date.now()) return { ok: false, expired: true }
		return { ok: true, expiresAt: data.exp }
	} catch {
		return { ok: false, expired: false }
	}
}

// Is this tsekado session (from the admin sign-in on /shelf) an editor's?
// tsekado itself answers; the verdict is remembered for a few minutes per
// session, keyed on a hash so raw tokens are not kept around.
const EDITOR_TTL_MS = 5 * 60 * 1000
const editors = new Map<string, { at: number; ok: boolean }>()

async function isEditor(request: Request): Promise<boolean> {
	const token = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
	// Only a real sign-in counts. tsekado reports an API key's *owner* role on
	// /auth/me, not the key's capped one, so a viewer key (tsk_…) of an admin
	// would otherwise pass for an editor.
	if (!token || token.startsWith('tsk_')) return false
	const hash = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(token))))
	const known = editors.get(hash)
	if (known && Date.now() - known.at < EDITOR_TTL_MS) return known.ok

	const res = await fetch(`${env('TSEKADO_URL').replace(/\/+$/, '')}/api/v1/auth/me`, {
		headers: { authorization: `Bearer ${token}`, accept: 'application/json' }
	})
	const user = res.ok ? await res.json().catch(() => null) : null
	const ok = EDITORS.includes(user?.role)
	if (editors.size > 500) editors.clear()
	editors.set(hash, { at: Date.now(), ok })
	return ok
}

// The wishlist itself, read with the script's own viewer key and cached for a
// minute per edge instance.
const WISHLIST_TTL_MS = 60 * 1000
let wishlistCache: { at: number; books: ShelfBook[] } | null = null

async function wishlist(): Promise<ShelfBook[]> {
	if (wishlistCache && Date.now() - wishlistCache.at < WISHLIST_TTL_MS) return wishlistCache.books
	const books = await tsekadoClient(env('TSEKADO_URL'), env('TSEKADO_API_KEY')).wishlist()
	wishlistCache = { at: Date.now(), books }
	return books
}

// ---------- the public shelf, live ----------

// The same list the build prerenders, read with the viewer key. Fresh for a
// minute per edge instance; after that the old copy is answered at once while
// a new one is read in the background, and kept when tsekado fails.
const SHELF_FRESH_MS = 60 * 1000
let shelfCache: { at: number; books: ShelfBook[] } | null = null
let shelfReading: Promise<ShelfBook[]> | null = null

function readShelf(): Promise<ShelfBook[]> {
	shelfReading ??= tsekadoClient(env('TSEKADO_URL'), env('TSEKADO_API_KEY'))
		.shelf()
		.then((books) => {
			shelfCache = { at: Date.now(), books }
			return books
		})
		.finally(() => (shelfReading = null))
	return shelfReading
}

async function shelfRoute(headers: Record<string, string>): Promise<Response> {
	if (!env('TSEKADO_URL') || !env('TSEKADO_API_KEY')) {
		return Response.json({ error: 'The shelf is not set up yet.' }, { status: 503, headers })
	}
	const ok = (books: ShelfBook[], stale = false) =>
		Response.json(
			{ books, stale },
			{ headers: { ...headers, 'cache-control': 'public, max-age=30, stale-while-revalidate=300' } }
		)
	if (shelfCache) {
		if (Date.now() - shelfCache.at > SHELF_FRESH_MS) readShelf().catch((e) => console.error('Shelf refresh failed:', e))
		return ok(shelfCache.books)
	}
	try {
		return ok(await readShelf())
	} catch (error) {
		console.error('Failed to read the shelf:', error)
		return Response.json({ error: 'The shelf is unavailable right now.' }, { status: 502, headers })
	}
}

async function wishlistRoute(request: Request, headers: Record<string, string>): Promise<Response> {
	const noStore = { ...headers, 'cache-control': 'private, no-store' }
	if (!wishlistConfigured()) return Response.json({ error: 'The wishlist is not set up yet.' }, { status: 503, headers: noStore })

	const { pathname, searchParams } = new URL(request.url)

	if (request.method === 'POST' && pathname === '/wishlist/share') {
		if (!headers['access-control-allow-origin']) return new Response('forbidden', { status: 403 })
		if (!(await isEditor(request))) return Response.json({ error: 'Sign in as an editor.' }, { status: 401, headers: noStore })
		return Response.json(await signShare(), { headers: noStore })
	}

	if (request.method === 'GET' && pathname === '/wishlist') {
		const share = searchParams.get('s')
		let expiresAt: number | null = null
		if (share) {
			const check = await checkShare(share)
			if (!check.ok) {
				return Response.json(
					{ error: check.expired ? 'This link has expired.' : 'This link is not valid.', expired: check.expired },
					{ status: check.expired ? 410 : 403, headers: noStore }
				)
			}
			expiresAt = check.expiresAt
		} else if (!(await isEditor(request))) {
			return Response.json({ error: 'Sign in as an editor.' }, { status: 401, headers: noStore })
		}
		try {
			return Response.json({ books: await wishlist(), expiresAt }, { headers: noStore })
		} catch (error) {
			console.error('Failed to read the wishlist:', error)
			return Response.json({ error: 'The wishlist is unavailable right now.' }, { status: 502, headers: noStore })
		}
	}

	return new Response('not found', { status: 404, headers })
}

// ---------- routing ----------

function cors(origin: string | null): Record<string, string> {
	if (!origin || !(ALLOWED_ORIGINS.includes(origin) || ALLOWED_PATTERN.test(origin))) return {}
	return {
		'access-control-allow-origin': origin,
		'access-control-allow-methods': 'GET, POST, OPTIONS',
		'access-control-allow-headers': 'content-type, authorization',
		vary: 'origin'
	}
}

BunnySDK.net.http.serve(async (request: Request) => {
	const headers = cors(request.headers.get('origin'))
	const { pathname } = new URL(request.url)

	if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })

	if (pathname === '/wishlist' || pathname === '/wishlist/share') return wishlistRoute(request, headers)

	if (request.method === 'GET' && pathname === '/shelf') return shelfRoute(headers)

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
