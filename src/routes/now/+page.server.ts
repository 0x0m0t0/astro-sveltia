import type { PageServerLoad } from './$types'
import now from '../../content/now/now.json'

export type { Movie } from '#lib/api.ts'

// Prerendered with the rest of the site. The films are not part of it: the
// page loads them live in the browser from the site's Edge Script.
export const load: PageServerLoad = async () => {
	return { activities: now.activities }
}
