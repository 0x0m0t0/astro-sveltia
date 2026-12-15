import adapter from '@sveltejs/adapter-static'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'

// A fully static site (every page is prerendered, see +layout.ts), deployed to
// bunny.net with `bunny sites deploy build`. 404.html is what bunny serves for
// unknown paths. The /now films come live from the Edge Script in edge/.
const config = {
	preprocess: vitePreprocess(),
	kit: {
		adapter: adapter({ pages: 'build', assets: 'build', fallback: '404.html' }),
		files: {
			assets: 'public'
		}
	}
}

export default config
