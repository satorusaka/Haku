# Haku documentation site

The documentation for people who run Haku and people who build extensions. It is a static site made with [Fumadocs](https://www.fumadocs.dev). Pages for people who work on Haku stay in [docs](../../docs/index.md).

## Write a page

Pages are Markdown files in [content](content). `use` is the guide to running Haku, and `extend` is the guide to building extensions.

- Start each page with a `title` and a `description`, and use no `#` heading in the text.
- Add the page to `meta.json` in its folder, which sets the order of the sidebar.
- Link to files, such as `[Update](update.md)` or `[the changelog](../../../../CHANGELOG.md)`, so links work on GitHub too. The site turns them into pages, or into links to GitHub for files outside `content`.
- Give a page one home. When it moves here from `docs`, delete it there.

[Make an extension](content/extend/make-an-extension.md) is also a test: CI compares its code blocks with what `haku init` makes.

## Run it

The site has its own `package.json` and lock file, apart from the rest of the repository, so Haku's Docker image doesn't include it.

```sh
cd apps/docs
npm install
npm run dev
```

`npm run build` writes the site to `build/client`, and fails on a link that leads nowhere. `npm run preview` serves that folder as Cloudflare does.

## Change the look

The site looks like Studio: its colours, Geist, thin lines from edge to edge, and Jade only on the main button. [app.css](app/app.css) gives Fumadocs a copy of Studio's colours, so change them there too when [Studio's](../studio-web/src/styles.css) change.

## Host it

The site is at [haku-docs.satorusaka.com](https://haku-docs.satorusaka.com).

[wrangler.jsonc](wrangler.jsonc) sets the site up as static files on Cloudflare Workers. In Cloudflare, import this repository as a Worker named `haku-docs`, with these build settings:

| Setting | Value |
| --- | --- |
| Root directory | `apps/docs` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Preview command | `npx wrangler preview` |

The address is a custom domain, under **Settings › Domains & Routes** of the Worker. Studio's About page and the READMEs link to it.

Each push to main then updates the site, and each pull request gets a comment with its own preview.
