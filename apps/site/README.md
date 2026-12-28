# Haku website

The website at [hakudisplay.dev](https://hakudisplay.dev): the home page, a page for every widget and extension, and the changelog, as static pages. The widgets on them are Haku's own, drawn by the shared renderer on sample data, and its buttons, switches and sliders are Studio's.

```sh
npm run dev:site      # from the root of the repository, at http://127.0.0.1:5178
npm run build --workspace @haku/site
```

The build puts each page's text into its HTML file, so it can be read and indexed without JavaScript. The browser then draws the pages with widgets again.

## Where things are

| File | What it has |
| --- | --- |
| [hero.tsx](src/hero.tsx) | The display at the top, and its pages |
| [frame.tsx](src/frame.tsx) | The navigation, the menu on phones and the footer of every page |
| [sections.tsx](src/sections.tsx) | Most sections of the home page, with their text |
| [features.tsx](src/features.tsx) | The Features tiles |
| [studio.tsx](src/studio.tsx) | The animated picture of Studio |
| [haku.tsx](src/haku.tsx) | Draws widgets and pages, and their sample data |
| [widgets-page.tsx](src/widgets-page.tsx) | The Widgets page, and the page of each widget |
| [extensions-page.tsx](src/extensions-page.tsx) | The Extensions page, and the page of each extension |
| [extension-lists.ts](src/extension-lists.ts) | How the Extensions page groups them, and which widget each shows first |
| [worker/index.ts](worker/index.ts) | Keeps the extensions up to date between builds |
| [changelog-page.tsx](src/changelog-page.tsx) | The changelog, made from the repository's [CHANGELOG.md](../../CHANGELOG.md), and its RSS feed |
| [provider.ts](src/provider.ts) | Changes the sample data when a widget is used, as an integration would |

## Add a page

A page is an HTML file beside [index.html](index.html), with its title, description and share picture. Name it in [vite.config.ts](vite.config.ts), and in `pages` in [prerender.tsx](src/prerender.tsx). The build puts it in the sitemap.

Every widget and extension gets a page by itself, made from [widget.html](widget.html) or [extension.html](extension.html). A new widget goes under More on the Widgets page until it is in `kinds` in [widgets-page.tsx](src/widgets-page.tsx).

## Pictures for shared links

Chats and social media show a page's title, its description and a picture from [public/share](public/share): one for the home page, one for widgets and one for extensions. They are drawn in [share-main.tsx](src/share-main.tsx). To change them, start `npm run dev:site`, look at `/share.html?cover=home`, then save all three:

```sh
npm run share --workspace @haku/site
```

Telegram and others keep the first picture they get for a link. To have Telegram read a page again, send its address to [@WebpageBot](https://t.me/WebpageBot).

## Show another widget on the home page

Name it in the source: `'lamp'` is `haku.lamp`, and `'~plex.recent'` is `satorusaka.plex.recent`. `npm run data`, which every build runs, collects the named widgets and their icons into `src/generated`.

## Extensions

The Extensions page shows the extensions that come with Haku and everything in the [official](https://github.com/satorusaka/haku-extension-catalog) and [community](https://github.com/satorusaka/haku-community-catalog) catalogs.

A new release, a new extension or a blocked one shows on the site within about an hour, without a build. The [Worker](worker/index.ts) reads both catalogs from GitHub once an hour, and keeps the result for all visitors. For an extension that changed since the build, it reads the release the catalog names and checks its files against their digests. While GitHub is down, the site shows what it had.

Everything else comes from the copy of the catalogs in [src/catalog](src/catalog), so the build needs no network. Save them again now and then, and when the home page needs something newer:

```sh
npm run save-catalog --workspace @haku/site
```

A new extension goes under More on the page until it is in `subjects` in [extension-lists.ts](src/extension-lists.ts). The site shows no previews for one that needs a newer Haku than the site's own.

`npm run dev:site` shows the saved copy. To try the Worker, build the site and run `npx wrangler@4.177.0 dev` in this folder.

## Before a release

The page shows Haku's version in [sections.tsx](src/sections.tsx). Change it with each release.

Add the version and its day to [releases.json](src/releases.json). Until then, the changelog shows it as coming next and the feed leaves it out.

## Host it

[wrangler.jsonc](wrangler.jsonc) sets the site up on Cloudflare Workers, like the [documentation site](../docs/README.md#host-it): static files, and the Worker for the addresses of extensions. In Cloudflare, import this repository as a Worker named `haku-site`, with these build settings:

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
