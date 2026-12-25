// Admin mode for /shelf: edit links, the wishlist and wishlist share links.
//
// The site is static, so tsekado itself does the authentication: the browser
// signs in against its API (CORS allows any origin for bearer calls) and only
// accounts that may edit the catalogue (staff, admin) are accepted.
//
// Two things are kept:
// - a display flag in localStorage (name + role), which only shows the edit
//   links. It is cosmetic on purpose: those links lead to tsekado's own
//   login, so faking it reveals nothing.
// - the tsekado session token, in sessionStorage: this tab only, gone when it
//   closes, ended in tsekado on log out. The Edge Script checks it with
//   tsekado before it hands out the wishlist or a share link.
import { PUBLIC_SHELF_API } from '$app/env/public'
import { API } from '#lib/api.ts'
import type { ShelfBook } from '#lib/tsekado-map.ts'

const FLAG = 'shelf-admin'
const TOKEN = 'shelf-admin-session'
const EDITORS = ['admin', 'staff']

/** The Edge Script that serves the wishlist (overridable for local testing). */
export const shelfApi = (PUBLIC_SHELF_API || API).replace(/\/?$/, '/')

type Admin = { name: string; role: string }

const read = <T>(store: Storage | undefined, key: string): T | null => {
	try {
		return JSON.parse(store?.getItem(key) ?? 'null')
	} catch {
		return null
	}
}

export class AuthError extends Error {}

class ShelfAdmin {
	current = $state<Admin | null>(null)
	/** Set when something needs a fresh sign-in (e.g. the wishlist in a new tab). */
	loginRequested = $state(false)
	/** Counts successful sign-ins, so views can reload once after one (and only then). */
	signins = $state(0)
	#base = ''

	/** Call from onMount: storage only exists in the browser. */
	restore(base: string) {
		this.#base = base.replace(/\/+$/, '')
		this.current = read<Admin>(localStorage, FLAG)
	}

	get token(): string | null {
		return typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(TOKEN)
	}

	async login(base: string, email: string, password: string): Promise<void> {
		this.#base = base.replace(/\/+$/, '')
		const res = await fetch(`${this.#base}/api/v1/auth/login`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ email, password })
		})
		const body = await res.json().catch(() => null)
		if (!res.ok) {
			throw new Error(
				res.status === 429
					? 'Too many attempts. Try again in 15 minutes.'
					: res.status === 422 || res.status === 401
						? 'Wrong email or password.'
						: (body?.message ?? `Sign-in failed (${res.status}).`)
			)
		}
		if (!EDITORS.includes(body?.role)) {
			// not an editor: end the session we just opened and keep nothing
			this.#endSession(body?.token)
			throw new Error('This account cannot edit the catalogue.')
		}
		sessionStorage.setItem(TOKEN, body.token)
		this.current = { name: body.firstName || body.name || email, role: body.role }
		localStorage.setItem(FLAG, JSON.stringify(this.current))
		this.loginRequested = false
		this.signins++
	}

	logout() {
		this.#endSession(this.token)
		sessionStorage.removeItem(TOKEN)
		localStorage.removeItem(FLAG)
		this.current = null
	}

	#endSession(token: string | null | undefined) {
		if (!token || !this.#base) return
		fetch(`${this.#base}/api/v1/auth/logout`, {
			method: 'POST',
			headers: { authorization: `Bearer ${token}` },
			keepalive: true
		}).catch(() => {})
	}

	/** Authorised call to the Edge Script; a refused session asks for a new sign-in. */
	async #edge<T>(path: string, init: RequestInit = {}): Promise<T> {
		const token = this.token
		if (!token) {
			this.loginRequested = true
			throw new AuthError('Sign in to see the wishlist.')
		}
		// An Edge Script without the wishlist routes (not deployed yet) answers
		// 404, or fails CORS for the Authorization header: say so plainly.
		const unreachable = 'The wishlist service is not reachable: the Edge Script with /wishlist is not deployed yet.'
		let res: Response
		try {
			res = await fetch(`${shelfApi}${path}`, {
				...init,
				headers: { ...init.headers, authorization: `Bearer ${token}` }
			})
		} catch {
			throw new Error(unreachable)
		}
		if (res.status === 404) throw new Error(unreachable)
		const body = await res.json().catch(() => null)
		if (res.status === 401) {
			// expired or ended elsewhere: forget it and ask again
			sessionStorage.removeItem(TOKEN)
			this.loginRequested = true
			throw new AuthError('Your session has ended. Sign in again.')
		}
		if (!res.ok) throw new Error(body?.error ?? `The wishlist is unavailable (${res.status}).`)
		return body as T
	}

	wishlist(): Promise<{ books: ShelfBook[] }> {
		return this.#edge('wishlist')
	}

	/** A link anyone can open for 30 days: /shelf/wishlist/?s=<signed token>. */
	async shareLink(): Promise<{ url: string; expiresAt: number }> {
		const { token, expiresAt } = await this.#edge<{ token: string; expiresAt: number }>('wishlist/share', {
			method: 'POST'
		})
		return { url: `${location.origin}/shelf/wishlist/?s=${encodeURIComponent(token)}`, expiresAt }
	}
}

export const shelfAdmin = new ShelfAdmin()

/** The tsekado page where an item is edited. */
export const editUrl = (base: string, id: string) => `${base.replace(/\/+$/, '')}/items/${id}`

/** "24 January 2027" */
export const formatDay = (unixSeconds: number) =>
	new Date(unixSeconds * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
