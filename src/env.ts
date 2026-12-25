import { defineEnvVars } from '@sveltejs/kit/env'

// Environment variables, imported from $app/env/private. The site is fully
// prerendered, so these are only read at build time (locally from .env, in CI
// from repository secrets) and never reach the browser.
const optional = (value: string | undefined) => value ?? ''

export const variables = defineEnvVars({
	PUBLIC_SHELF_API: {
		public: true,
		schema: optional,
		description: 'Edge Script base URL for the /shelf wishlist. Empty: the site\'s script (API in src/lib/api.ts). Set to http://localhost:8080/ to test a local `deno run -A edge/dist/api.js`.'
	},
	TSEKADO_URL: {
		schema: optional,
		description: 'Origin of the live tsekado instance /shelf is built from.'
	},
	TSEKADO_API_KEY: {
		schema: optional,
		description: 'tsekado API key (tsk_…) of a viewer account. Unset: /shelf builds empty.'
	}
})
