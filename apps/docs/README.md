# Haku documentation site

The documentation for people who run Haku and people who build extensions. It is a static site made with [Fumadocs](https://www.fumadocs.dev). Pages for people who work on Haku stay in [docs](../../docs/index.md).

## Write a page

Pages are Markdown files in [content](content). `use` is the guide to running Haku, and `extend` is the guide to building extensions.

- Start each page with a `title` and a `description`, and use no `#` heading in the text.
- Add the page to `meta.json` in its folder, which sets the order of the sidebar.
- Link to files, such as `[Update](update.md)` or `[the changelog](../../../../CHANGELOG.md)`, so links work on GitHub too. The site turns them into pages, or into links to GitHub for files outside `content`.
- Put a page's pictures in `pictures` beside it, in both themes: `editor-light.webp` and `editor-dark.webp`, at twice their size. Name the dark one, as in `![The editor](pictures/editor-dark.webp)`, on a line of its own. The site shows the one that fits the theme, and the build fails when one is missing.
- The widgets on the pages in `use/integrations` are drawn from their own preview data. `node packages/sdk/scripts/docs/draw-integrations.mjs` draws them again, with the checkouts of the extensions beside this repository.
- Give a page one home. When it moves here from `docs`, delete it there.

[Make an extension](content/extend/make-an-extension.md) is also a test: CI compares its code blocks with what `haku init` makes.

## Versions

The site has each release that [versions.json](versions.json) lists, newest first, and **Next**, which is main. The newest release has the plain address, such as `/docs/extend`. The others have their name in it, such as `/docs/extend/next`. A guide without a release has main at the plain address.

| Guide | Follows |
| --- | --- |
| `use` | Haku's tags, such as `v0.2.0` |
| `extend` | `haku-sdk`'s tags, such as `haku-sdk-v0.6.0` |

The build takes the pages of a release, and the pictures of its examples, from its tag. So a change here is in Next at once, and in the default pages with the next release.

After a release, change `versions.json` in a pull request. Merging it puts the version online.

- **Minor release:** add it at the top, as in `{ "version": "0.2", "tag": "v0.2.0" }`.
- **Patch release:** change the `tag` of its version.
- **Candidate:** leave it out.

## Run it

The site has its own `package.json` and lock file, apart from the rest of the repository, so Haku's Docker image doesn't include it.

```sh
cd apps/docs
npm install
npm run dev
```

`npm run dev` and `npm run build` first get the release tags that aren't in your clone. `npm run build` writes the site to `build/client`, and fails on a link that leads nowhere. `npm run preview` serves that folder as Cloudflare does.

## Change the look

The site looks like Studio: its colours, Geist, thin lines from edge to edge, and Jade only on the main button. [app.css](app/app.css) gives Fumadocs a copy of Studio's colours, so change them there too when [Studio's](../studio-web/src/styles.css) change.

## The home page

[home.tsx](app/routes/home.tsx) isn't part of a guide, so it always comes from main, and a change is online once it merges. Its links open the newest release, and the build fails when that release doesn't have the page. Add a new integration to its list after the release that has its guide.

Its pictures and logos come from the [website](../site/README.md). To draw them again, start `npm run dev:site`, then:

```sh
npm run docs-home --workspace @haku/site
```

## Host it

The site is at [docs.hakudisplay.dev](https://docs.hakudisplay.dev).

[wrangler.jsonc](wrangler.jsonc) sets the site up as static files on Cloudflare Workers. In Cloudflare, import this repository as a Worker named `haku-docs`, with these build settings:

| Setting | Value |
| --- | --- |
| Root directory | `apps/docs` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Preview command | `npx wrangler preview` |

The address is a custom domain, under **Settings › Domains & Routes** of the Worker. Studio's About page and the READMEs link to it.

Each push to main then updates the site, and each pull request gets a comment with its own preview.
