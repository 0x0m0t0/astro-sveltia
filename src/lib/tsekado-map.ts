// Reading tsekado (the book inventory, ~/work/tsekado-new-item) and turning
// its items into the public shape the shelf shows. Pure: no environment, no
// framework. Used at build time (src/lib/server/tsekado.ts, the public shelf)
// and by the Edge Script (edge/api.ts, the wishlist), so both apply exactly
// the same whitelist.
//
// A raw tsekado item carries money fields, internal notes (OCR text
// included), shelf locations and who edited what. Only what toBook() copies
// leaves this module: no money or stock field at all.

/** What the shelf shows: books by default, periodicals on request. */
export const ITEM_TYPES = ['book', 'periodical'] as const
export type ItemType = (typeof ITEM_TYPES)[number]

/** Drafts, wishlist entries and archived items stay off the public shelf. */
export const PUBLIC_STATUSES = ['available', 'reserved', 'sold']

/** URL segments under /shelf/ that are pages of their own, never a book. */
const RESERVED_SLUGS = new Set(['wishlist'])

export type Filter = { field: string; op: string; value: unknown }

// tsekado writes "-" where its cataloguer left a field unknown.
const PLACEHOLDERS = new Set(['', '-', '--', 'n/a', 'unknown'])
const blank = (v: unknown) =>
	v === null || v === undefined || (typeof v === 'string' && PLACEHOLDERS.has(v.trim().toLowerCase()))
const text = (v: string | null | undefined) => (blank(v) ? '' : (v as string).trim())

// --- Raw API shapes (only the fields read here) ------------------------------

type RawItem = {
	id: string
	itemType: string
	title: string
	subtitle: string | null
	description: string | null
	condition: string
	status: string
	coverImagePath: string | null
	thumbnailPath: string | null
	createdAt: number
	originalTitle: string | null
	internationalTitle: string | null
	series: string | null
	seriesIndex: number | null
}

type RawDetail = RawItem & {
	details: {
		isbn13: string | null
		issn: string | null
		publisher: string | null
		publishedDate: string | null
		edition: string | null
		language: string | null
		pages: number | null
		format: string | null
		originalTitle: string | null
	} | null
	authors: { name: string; role: string | null }[]
	genres: { name: string }[]
	tags: string[]
	collections: { id: string; name: string }[]
	images: { filePath: string; caption: string | null; sortOrder: number }[]
}

// --- Public shapes -----------------------------------------------------------

export type ShelfBook = {
	id: string
	itemType: ItemType
	/** URL segment: /shelf/<slug>/. Unique within its list. */
	slug: string
	title: string
	subtitle: string
	author: string
	description: string
	cover: string
	thumbnail: string
	/** Cover first, then the gallery in tsekado's order. */
	images: { src: string; caption: string }[]
	/** Unix seconds; "new" sorts on it. */
	addedAt: number
	genres: string[]
	/** Every tag on the item is public once it is shown. */
	tags: string[]
	/** tsekado collections ("Manga") the item belongs to; public once it is shown. */
	collections: string[]
	/** Series name without the number ("MacGuffin"); '' when not in one. Filters the shelf. */
	series: string
	/** Place in the series, for ordering a series filter; null when unnumbered. */
	seriesIndex: number | null
	details: [label: string, value: string][]
}

const CONDITION: Record<string, string> = {
	new: 'New',
	fine: 'Fine',
	very_fine: 'Very fine',
	very_good: 'Very good',
	good: 'Good',
	fair: 'Fair',
	poor: 'Poor',
	as_described: 'As described'
}
const ROLE_ORDER = ['author', 'photographer', 'illustrator', 'editor', 'translator', 'foreword']

/** ASCII slug, or '' when too little of the text survives transliteration. */
function slugify(value: string | null | undefined): string {
	const slug = (value ?? '')
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/&/g, ' and ')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 80)
		.replace(/-+$/, '')
	// "風の谷のナウシカ 3" would leave just "3": not a name.
	return (slug.match(/[a-z]/g)?.length ?? 0) >= 3 ? slug : ''
}

/**
 * The name in the URL: the title, or for titles in a script that does not
 * transliterate (北斎漫画) the international or original title, then the
 * subtitle ("Hokusai manga"). The id is the last resort.
 */
function baseSlug(item: RawDetail): string {
	return (
		slugify(item.title) ||
		slugify(item.internationalTitle) ||
		slugify(item.originalTitle) ||
		slugify(item.subtitle) ||
		`item-${item.id.slice(0, 8)}`
	)
}

/** "MacGuffin No. 15", "Tools No. 6", or just the series name. */
function seriesLabel(item: RawItem): string {
	if (blank(item.series)) return ''
	const n = item.seriesIndex
	return n === null || n === undefined ? text(item.series) : `${text(item.series)} No. ${Number(n)}`
}

export function toBook(base: string, item: RawDetail): ShelfBook {
	const fileUrl = (path: string | null | undefined): string => {
		if (!path) return ''
		if (/^https?:\/\//i.test(path)) return path
		return `${base}/api/v1/files/${path.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')}`
	}
	const d = item.details
	const author = [...(item.authors ?? [])]
		.sort((a, b) => ROLE_ORDER.indexOf(a.role ?? 'author') - ROLE_ORDER.indexOf(b.role ?? 'author'))
		.map((a) => a.name)
		.join(', ')
	const cover = fileUrl(item.coverImagePath)
	const gallery = [...(item.images ?? [])]
		.sort((a, b) => a.sortOrder - b.sortOrder)
		.map((i) => ({ src: fileUrl(i.filePath), caption: text(i.caption) }))

	const details = (
		[
			['Author', author],
			['Series', seriesLabel(item)],
			['Publisher', d?.publisher],
			['Published', d?.publishedDate],
			['Edition', d?.edition],
			['Language', d?.language],
			['Pages', d?.pages],
			['Format', d?.format],
			['ISBN', d?.isbn13],
			['ISSN', d?.issn],
			['Original title', d?.originalTitle],
			['Condition', CONDITION[item.condition] ?? item.condition]
		] as [string, unknown][]
	)
		.filter(([, v]) => !blank(v))
		.map(([k, v]) => [k, String(v)] as [string, string])

	return {
		id: item.id,
		itemType: item.itemType === 'periodical' ? 'periodical' : 'book',
		slug: baseSlug(item),
		title: item.title,
		subtitle: text(item.subtitle),
		author,
		description: text(item.description),
		cover,
		thumbnail: fileUrl(item.thumbnailPath) || cover,
		images: [{ src: cover, caption: '' }, ...gallery].filter(
			(img, i, all) => img.src && all.findIndex((o) => o.src === img.src) === i
		),
		addedAt: item.createdAt,
		genres: (item.genres ?? []).map((g) => g.name),
		tags: (item.tags ?? []).filter((t) => !blank(t)),
		collections: (item.collections ?? []).map((c) => text(c.name)).filter(Boolean),
		series: text(item.series),
		seriesIndex: blank(item.series) || item.seriesIndex == null ? null : Number(item.seriesIndex),
		details
	}
}

/**
 * Two copies of one title share a name: the later-catalogued one gets a short
 * id suffix. Oldest first, so an existing URL never changes when a second copy
 * arrives. Reserved segments (/shelf/wishlist/) are never handed to a book.
 */
function uniqueSlugs(books: ShelfBook[]): ShelfBook[] {
	const taken = new Set(RESERVED_SLUGS)
	for (const b of [...books].sort((a, b) => a.addedAt - b.addedAt)) {
		if (taken.has(b.slug)) b.slug = `${b.slug}-${b.id.slice(-6)}`
		taken.add(b.slug)
	}
	return books
}

// --- Reading -----------------------------------------------------------------

/** A small read-only client for one tsekado instance and one API key. */
export function tsekadoClient(url: string, key: string) {
	const base = url.replace(/\/+$/, '')

	async function api<T>(path: string, query: Record<string, string> = {}): Promise<T> {
		const u = new URL(`${base}/api/v1${path}`)
		for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v)
		// tsekado answers 503 now and then: a build (one deploy) should not fail
		// on a blip, so 5xx and network errors are retried, waiting 1, 2, 4, 8 s.
		for (let attempt = 0; ; attempt++) {
			let res: Response | null = null
			let failure: unknown = null
			try {
				res = await fetch(u, {
					headers: { authorization: `Bearer ${key}`, accept: 'application/json' },
					signal: AbortSignal.timeout(15000)
				})
			} catch (e) {
				failure = e
			}
			if (res?.ok) return res.json() as Promise<T>
			const retryable = !res || res.status >= 500
			if (!retryable || attempt >= 4) {
				if (res) throw new Error(`tsekado answered ${res.status} on ${path}`)
				throw failure
			}
			await res?.body?.cancel()
			await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt))
		}
	}

	/**
	 * Every item matching `filters`, in full and in the public shape. The list
	 * endpoint pages by 50 and carries no authors or images, so it only gives
	 * the ids; each item's detail is then read in small batches and checked
	 * against `accept` again (the filters run on tsekado's side).
	 */
	async function items(filters: Filter[], accept: (item: RawItem) => boolean): Promise<ShelfBook[]> {
		const ids: string[] = []
		for (let page = 1; ; page++) {
			const res = await api<{ items: RawItem[]; total: number }>('/items', {
				page: String(page),
				sort: 'created_at',
				dir: 'desc',
				match: 'all',
				filters: JSON.stringify(filters)
			})
			ids.push(...res.items.map((i) => i.id))
			if (res.items.length === 0 || ids.length >= res.total) break
		}
		const books: ShelfBook[] = []
		for (let i = 0; i < ids.length; i += 8) {
			const batch = await Promise.all(ids.slice(i, i + 8).map((id) => api<RawDetail>(`/items/${id}`)))
			books.push(...batch.filter(accept).map((item) => toBook(base, item)))
		}
		return uniqueSlugs(books)
	}

	const isShown = (item: RawItem) => (ITEM_TYPES as readonly string[]).includes(item.itemType)

	return {
		base,
		/** The public shelf: books and periodicals on the shelf (not drafts, not wishlist). */
		shelf: () =>
			items(
				[
					{ field: 'item_type', op: 'in', value: [...ITEM_TYPES] },
					{ field: 'status', op: 'in', value: PUBLIC_STATUSES }
				],
				(item) => isShown(item) && PUBLIC_STATUSES.includes(item.status)
			),
		/** The wishlist: wanted, not owned. Never public on its own. */
		wishlist: () =>
			items([{ field: 'status', op: 'eq', value: 'wishlist' }], (item) => item.status === 'wishlist')
	}
}

// --- Listing shape -----------------------------------------------------------

/** The listing needs the card fields plus the columns of the table view. */
export function toCard(b: ShelfBook) {
	const detail = (label: string) => b.details.find(([k]) => k === label)?.[1] ?? ''
	return {
		id: b.id,
		itemType: b.itemType,
		slug: b.slug,
		title: b.title,
		subtitle: b.subtitle,
		author: b.author,
		thumbnail: b.thumbnail,
		addedAt: b.addedAt,
		publisher: detail('Publisher'),
		// "2010", "2010-03-01", "March 2010": the year is what sorts and fits a column.
		year: detail('Published').match(/\d{4}/)?.[0] ?? '',
		condition: detail('Condition'),
		genres: b.genres,
		tags: b.tags,
		collections: b.collections,
		series: b.series,
		seriesIndex: b.seriesIndex
	}
}
export type ShelfCard = ReturnType<typeof toCard>
