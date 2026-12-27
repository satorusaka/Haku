# Haku website

The home page at [hakudisplay.dev](https://hakudisplay.dev). It is one static page. The widgets on it are Haku's own, drawn by the shared renderer on sample data, and its buttons, switches and sliders are Studio's.

```sh
npm run dev:site      # from the root of the repository, at http://127.0.0.1:5178
npm run build --workspace @haku/site
```

The build puts the page's text into `index.html`, so it can be read and indexed without JavaScript. The browser then draws the page again with its widgets.

## Where things are

| File | What it has |
| --- | --- |
| [hero.tsx](src/hero.tsx) | The display at the top, and its pages |
| [sections.tsx](src/sections.tsx) | The navigation and most sections, with their text |
| [features.tsx](src/features.tsx) | The Features tiles |
| [studio.tsx](src/studio.tsx) | The animated picture of Studio |
| [haku.tsx](src/haku.tsx) | Draws widgets and pages, and their sample data |
| [provider.ts](src/provider.ts) | Changes the sample data when a widget is used, as an integration would |

## Show another widget

Name it in the source: `'lamp'` is `haku.lamp`, and `'~plex.recent'` is `satorusaka.plex.recent`. `npm run data`, which every build runs, collects the named widgets and their icons into `src/generated`.

Widgets of the official extensions are saved in [extension-widgets.json](src/extension-widgets.json), so the build needs no other repository. After changing which ones the page shows, or to take a new release of an extension, save them again with the checkouts of all the extensions:

```sh
node scripts/save-extension-widgets.ts ../../../haku-plex ../../../haku-beszel …
```

## Before a release

The page shows Haku's version in [sections.tsx](src/sections.tsx). Change it with each release.

## Host it

[wrangler.jsonc](wrangler.jsonc) sets the site up as static files on Cloudflare Workers, like the [documentation site](../docs/README.md#host-it). In Cloudflare, import this repository as a Worker named `haku-site`, with these build settings:

| Setting | Value |
| --- | --- |
| Root directory | `apps/site` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler@4.177.0 deploy` |
| Preview command | `npx wrangler@4.177.0 preview` |

Add `hakudisplay.dev` as a custom domain under **Settings › Domains & Routes** of the Worker. Each push to main then updates the site, and each pull request gets a comment with its own preview.
