# oxomoto.co

Portfolio of Louis Desmet: SvelteKit 3 (Svelte 5, Tailwind 4), built as a fully
static site and hosted on bunny.net (EU).

## Content

Plain JSON in `src/content/` — projects (`projects/*.json`), the about page
(`about/about.json`) and the now page (`now/now.json`). Edit, commit, deploy.

## Develop

```bash
pnpm install
pnpm dev          # http://localhost:5173
pnpm check
pnpm build        # → build/ (every page prerendered)
```

Imports use `#lib/…` (`imports` in `package.json`).

## Hosting (bunny.net)

- **Site:** static (`@sveltejs/adapter-static`), pages built as folders so
  `/now` and `/now/` both work. Deploys run on every push to `main`
  (`.github/workflows/bunny-sites.yml`, needs the `BUNNYNET_API_KEY` repo secret).
  By hand: `pnpm build && bunny sites deploy build --site oxomoto`.
  Domains `oxomoto.co` and `www.oxomoto.co` are on the site's pull zone, with
  DNS on bunny DNS.
- **Edge Script** (`edge/api.ts`, script `oxomoto-letterboxd`, linked in
  `.bunny/`): the live parts, called from the browser at `API`
  (`src/lib/api.ts`):
  - `GET /letterboxd`: the latest films from the public Letterboxd RSS
    (cached an hour), shown on /now;
  - `POST /contact`: the contact form, sent as a plain-text email through
    eusend. Script env: `EUSEND_API_KEY` (secret), optional `CONTACT_FROM`,
    `CONTACT_TO`.
  - `GET /wishlist`, `POST /wishlist/share`: the tsekado wishlist on /shelf,
    for a signed-in editor or a 30-day share link (`/shelf/wishlist/?s=…`).
    Script env: `TSEKADO_URL`, `TSEKADO_API_KEY` (viewer key, secret),
    `SHARE_SECRET` (secret, long and random; rotating it revokes every share
    link). Test locally with `pnpm edge:build && deno run -A edge/dist/api.js`
    (port 8080) and `PUBLIC_SHELF_API=http://localhost:8080/` for the site.
  - `GET /shelf`: the public shelf, live from tsekado (fresh for a minute
    per edge instance, the last good copy kept when tsekado fails).
- **Shelf** (`/shelf`): hybrid. Prerendered from tsekado on each deploy (the
  build needs `TSEKADO_URL` and `TSEKADO_API_KEY`, repo secrets in CI), then
  in the browser the listing and book pages swap in the live list from
  `GET /shelf` (`src/lib/shelfLive.svelte.ts`), so edits in tsekado show
  without a redeploy. A book added since the deploy has no built page: bunny
  serves 404.html and `src/routes/+error.svelte` shows it from the live list.

  Deploy: `pnpm edge:deploy`.
