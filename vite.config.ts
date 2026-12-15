import adapter from '@sveltejs/adapter-static'
import { sveltekit } from '@sveltejs/kit/vite'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// A fully static site (every page is prerendered, see +layout.ts), deployed to
// bunny.net with `bunny sites deploy build`. 404.html is what bunny serves for
// unknown paths. The /now films and the contact form go through the Edge Script
// in edge/.
export default defineConfig({
	plugins: [
		sveltekit({
			preprocess: vitePreprocess(),
			adapter: adapter({ pages: 'build', assets: 'build', fallback: '404.html' }),
			files: {
				assets: 'public'
			}
		}),
		tailwindcss()
	]
})
