# xray-website

The landing and documentation site for [@hueest/xray](../../packages/xray), built with Astro and Starlight using "The Reading Room" radiograph theme in `src/styles/theme.css`.

```sh
pnpm --filter xray-website dev       # dev server
pnpm --filter xray-website build     # production build
pnpm --filter xray-website typecheck # astro check
```

The theme follows the system preference with no toggle: dark is the backlit film, and light is its negative. See [`DESIGN.md`](../../DESIGN.md) for the visual system.

## Shared images

The `/social/` endpoint uses [Takumi](https://takumi.kane.tw/) and the site's fonts to render a [social preview](../../DESIGN.md#social-previews) for the homepage and each documentation page. Preview a card in dev at `/social/xray.jpg` or `/social/guides/placement.jpg`. Use `dist/social/xray.jpg` from the build for the repository's **Settings → Social preview**.

The [npm README](../../packages/xray/README.md) loads the compact wordmark from `https://xray-js.dev/wordmark.svg`.

## Deploy

The site is a static Astro build served by Cloudflare Workers Static Assets (`wrangler.jsonc` sets `assets.directory` to `./dist` with no Worker script).

```sh
pnpm --filter xray-website build     # writes apps/website/dist/
cd apps/website
wrangler deploy                      # reads wrangler.jsonc; requires `wrangler login`
```

`wrangler deploy` publishes to the `xray-website` Workers project using the account authenticated through `wrangler login` or `CLOUDFLARE_API_TOKEN`.

### Custom domain (`xray-js.dev`)

After creating the Workers project, attach `xray-js.dev` once in the Cloudflare dashboard (or with a zone-scoped API token):

1. Add `xray-js.dev` as a custom domain on the `xray-website` Worker (Workers & Pages -> `xray-website` -> Settings -> Domains & Routes -> Add -> Custom Domain). Cloudflare provisions DNS and TLS automatically when the zone is on the same account.
2. Confirm `astro.config.mjs` keeps `site: 'https://xray-js.dev'`.
3. Wait a few minutes for certificate issuance before verifying the domain.

### Post-deploy checklist

- [ ] `https://xray-js.dev/` loads with the hero rendered and no console errors.
- [ ] A guide page renders (for example, `https://xray-js.dev/guides/responsive-views/`).
- [ ] A TypeDoc reference page renders (for example, `https://xray-js.dev/reference/api/xray/`) with linked types resolving.
- [ ] `https://xray-js.dev/llms.txt` returns 200.
- [ ] `pnpx skills add xray-js.dev` installs `SKILL.md` and its `references/`.
- [ ] `https://xray-js.dev/sitemap-index.xml` returns 200.
- [ ] Outbound links to [GitHub](https://github.com/hueest/xray) and [npm](https://www.npmjs.com/package/@hueest/xray) return 200.
- [ ] Search works (Pagefind index built during `astro build`).
- [ ] Dark and light themes follow the system preference with no toggle.
