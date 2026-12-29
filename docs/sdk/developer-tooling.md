# Developer tooling and reference components

See the [widget SDK](widgets/README.md) for how widgets are written.

[`haku-sdk`](../../apps/docs/content/extend/make-an-extension.md) is one package with everything an extension's author needs, and nothing from a Haku checkout.

| Command | What it does |
| --- | --- |
| `haku init` | [Starts a new extension](../../apps/docs/content/extend/make-an-extension.md#1-start-the-project) from a small one that works, with your name and repository in it |
| `haku check` | Builds in memory and runs the server's own release check, with the line of your source each widget problem comes from |
| `haku build` | Writes `haku-extension.json` and `release/`, digests included |
| `haku preview` | Draws every widget at every size with Haku's renderer in dark, light and tinted, with every Material Symbols icon, and follows edits. A complication shows its text and other forms |
| `haku dev` | Runs the module in the sandbox against its real service |
| `haku dev --server` | Sends each save to [your own Haku](../../apps/docs/content/extend/make-an-extension.md#7-try-it-on-your-own-haku), so your displays follow it |
| `haku pack` | Writes one `.haku` file to [try on your own Haku](../../apps/docs/content/extend/make-an-extension.md#7-try-it-on-your-own-haku) before publishing |
| `haku verify` | Checks the committed files match the source, the release is valid, the module starts and every widget fits, with the line of your source each problem comes from |

`haku dev --server <address>` builds in a process of its own after each save and sends the newest build, one at a time. It keeps its access in `computers.json` in `~/.config/haku` (`%APPDATA%\haku` on Windows, or `HAKU_CONFIG_DIR`), readable only by you. It needs HTTPS and trusts the certificates your system trusts, plus any in `NODE_EXTRA_CA_CERTS`.

`haku-sdk/testing` runs a module in the same sandbox inside a test, with made-up answers and a clock the test sets.

## How it is packed

The SDK lives in `packages/sdk`. The sandbox, request checker and release check are `packages/extension-host`, which the server runs too, so the tools and a Haku server can't disagree. `node packages/sdk/scripts/pack.mjs` compiles both, with the contracts and the browser pages, into one package. CI installs that package in an empty folder and follows the getting started guide with it (`packages/sdk/scripts/try-package.mjs`).

## Release it

A stable `haku-sdk` comes out with the Haku it needs, never before. Its version is separate from Haku's.

| What you do | What goes to npm |
| --- | --- |
| Run [Release haku-sdk](../../.github/workflows/release-sdk.yml) on main, or `gh workflow run release-sdk.yml` | A preview, such as `0.8.0-next.12` |
| [Release a Haku candidate](../deployment/releasing.md), such as `v0.3.0-rc.1` | A preview |
| Release a stable Haku, such as `v0.3.0` | The stable version, after Haku is out |
| Push a tag `haku-sdk-v<version>` on main or a release branch | The stable version, if it works with the newest released Haku |

- **Previews** have npm's `next` tag, so only `npm install --save-dev haku-sdk@next` picks them. The number is the workflow's run number. After a stable release, `next` stays on the last preview until there is a new one.
- **On its own**, a stable SDK is only for fixes. The workflow refuses it when `packages/contracts/src` or `packages/extension-host/src` differ from the newest released Haku, because that is what a server reads of an extension. Publish a preview until the next Haku release.
- **An extension that needs a newer Haku** waits for it. Until then, try it from a `.haku` file.

The first pull request that changes the SDK after a release raises `version` in `packages/sdk/package.json` and starts a `## <version>` section at the top of [its changelog](../../packages/sdk/CHANGELOG.md), which becomes the GitHub release. List only what an extension author notices, under Breaking changes, What’s new and Fixes. `git log haku-sdk-v<last version>.. -- packages docs/sdk` finds the candidates, and Haku’s own changes go in the root [CHANGELOG.md](../../CHANGELOG.md). Before the release, rebuild each extension in `extensions` with `npm run haku -- build extensions/<name>`.

After a stable release, put its guide online: add the tag to `apps/docs/versions.json` in a pull request ([how](../../apps/docs/README.md#versions)).

## Reference components

| Reference component | What it exercises |
| --- | --- |
| Home Assistant light control | Compact placements, resource binding, toggle and brightness actions, unavailable and pending states |
| Calendar | Bounded collections, dates, empty states, long text, and refresh |
| Jellyfin media player | Artwork and layering, progress, playback controls, Ambient and Interactive variants |
| Full Page clock face | Time updates, named slots, complication matching, readability, and aspect ratios |

Use these as design probes before committing to a public schema or catalog. They are examples for validating the SDK, with release scope still open.
