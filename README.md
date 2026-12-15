<h1 align="center">Astro portfolio with Sveltia CMS</h1>

<p align="center">
  Astro with <a href="https://github.com/sveltia/sveltia-cms">Sveltia</a>, a flat file git-based CMS.

</p>

<br>


## TODO

- Clean up and add documentation to README
- Optimize images

## Hosting (bunny.net)

- **Site:** fully static (`@sveltejs/adapter-static`, every page prerendered,
  built as folders so `/now` and `/now/` both work). Deploy with
  `pnpm build && bunny sites deploy build --site oxomoto`
  (test address: https://sites-oxomoto-lco53l.b-cdn.net).
- **Films on /now:** loaded live in the browser from the Edge Script in
  `edge/letterboxd.ts`, which reads the public Letterboxd RSS (no token) and
  keeps it for an hour. Its address is `LETTERBOXD_API` in `src/lib/letterboxd.ts`.
  Deploy with `pnpm edge:deploy` (script `oxomoto-letterboxd`, linked in `.bunny/`).
- This replaces the Cloudflare Pages project and the separate letterboxd-api Worker.
