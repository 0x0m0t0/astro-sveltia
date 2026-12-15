/**
 * The site is static; its two live features go through the Edge Script in
 * edge/api.ts, called from the browser:
 * - GET  `${API}letterboxd`: the latest films for /now
 * - POST `${API}contact`: the contact form
 */
export const API = 'https://oxomoto-letterboxd-vgrc9.bunny.run/'

export interface Movie {
	title: string
	year?: string
	link?: string
	poster?: string
	/** 0.5–5 in half steps, when the film was rated */
	rating?: number
	stars?: string
	liked: boolean
	rewatch: boolean
	watchedOn: string
}

export interface ContactMessage {
	name: string
	email: string
	message: string
	/** hidden field; people leave it empty, bots fill it in */
	website?: string
}
