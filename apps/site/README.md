# Haku website

The website at [hakudisplay.dev](https://hakudisplay.dev): the home page and the changelog, as static pages. The widgets on the home page are Haku's own, drawn by the shared renderer on sample data, and its buttons, switches and sliders are Studio's.

```sh
npm run dev:site      # from the root of the repository, at http://127.0.0.1:5178
npm run build --workspace @haku/site
```

The build puts each page's text into its HTML file, so it can be read and indexed without JavaScript. The browser then draws the home page again with its widgets.

## Where things are

| File | What it has |
| --- | --- |
| [hero.tsx](src/hero.tsx) | The display at the top, and its pages |
| [frame.tsx](src/frame.tsx) | The navigation, the menu on phones and the footer of every page |
| [sections.tsx](src/sections.tsx) | Most sections of the home page, with their text |
| [features.tsx](src/features.tsx) | The Features tiles |
| [studio.tsx](src/studio.tsx) | The animated picture of Studio |
| [haku.tsx](src/haku.tsx) | Draws widgets and pages, and their sample data |
| [changelog-page.tsx](src/changelog-page.tsx) | The changelog, made from the repository's [CHANGELOG.md](../../CHANGELOG.md), and its RSS feed |
| [provider.ts](src/provider.ts) | Changes the sample data when a widget is used, as an integration would |

## Add a page

A page is an HTML file beside [index.html](index.html), with its title and description. Name it in [vite.config.ts](vite.config.ts), in `pages` in [prerender.tsx](src/prerender.tsx), and in the [sitemap](public/sitemap.xml).

## Show another widget

Name it in the source: `'lamp'` is `haku.lamp`, and `'~plex.recent'` is `satorusaka.plex.recent`. `npm run data`, which every build runs, collects the named widgets and their icons into `src/generated`.

Widgets of the official extensions are saved in [extension-widgets.json](src/extension-widgets.json), so the build needs no other repository. After changing which ones the page shows, or to take a new release of an extension, save them again with the checkouts of all the extensions:

```sh
node scripts/save-extension-widgets.ts ../../../haku-plex ../../../haku-beszel …
```

## Before a release

The page shows Haku's version in [sections.tsx](src/sections.tsx). Change it with each release.

Add the version and its day to [releases.json](src/releases.json). Until then, the changelog shows it as coming next and the feed leaves it out.

## Host it

[wrangler.jsonc](wrangler.jsonc) sets the site up as static files on Cloudflare Workers, like the [documentation site](../docs/README.md#host-it). In Cloudflare, import this repository as a Worker named `haku`, with these build settings:

| Setting | Value |
| --- | --- |
| Root directory | `apps/site` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler@4.177.0 deploy` |
| Preview command | `npx wrangler@4.177.0 preview` |

Set the production branch to `site`, and turn on builds for the other branches. Add `hakudisplay.dev` as a custom domain under **Settings › Domains & Routes** of the Worker.

## Put it online

hakudisplay.dev is built from the `site` branch, so it shows only what people can install. Don't commit to `site`: it follows main.

- **A Haku release** moves `site` to its tag. Candidates don't.
- **Between releases**, for a typo or new text, run [Release site](https://github.com/satorusaka/Haku/actions/workflows/release-site.yml) on main. It puts everything on main online, so check main's preview first.

Each push to main updates main's own preview, which keeps its address. Each pull request gets a comment with its own.
