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
  `.bunny/`): the two live parts, called from the browser at `API`
  (`src/lib/api.ts`):
  - `GET /letterboxd`: the latest films from the public Letterboxd RSS
    (cached an hour), shown on /now;
  - `POST /contact`: the contact form, sent as a plain-text email through
    eusend. Script env: `EUSEND_API_KEY` (secret), optional `CONTACT_FROM`,
    `CONTACT_TO`.

  Deploy: `pnpm edge:deploy`.
