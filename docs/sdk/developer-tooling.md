# Developer tooling and reference components

See the [widget SDK](widgets/README.md) for how widgets are written.

[`haku-sdk`](../../apps/docs/content/extend/make-an-extension.md) is one package with everything an extension's author needs, and nothing from a Haku checkout.

| Command | What it does |
| --- | --- |
| `haku init` | [Starts a new extension](../../apps/docs/content/extend/make-an-extension.md#1-start-the-project) from a small one that works, with your name and repository in it |
| `haku check` | Builds in memory and runs the server's own release check, with the line of your source each widget problem comes from |
| `haku build` | Writes `haku-extension.json` and `release/`, digests included |
| `haku preview` | Draws every widget at every size with Haku's renderer in dark, light and tinted, with every Material Symbols icon, and follows edits |
| `haku dev` | Runs the module in the sandbox against its real service |
| `haku dev --server` | Sends each save to [your own Haku](../../apps/docs/content/extend/make-an-extension.md#7-try-it-on-your-own-haku), so your displays follow it |
| `haku pack` | Writes one `.haku` file to [try on your own Haku](../../apps/docs/content/extend/make-an-extension.md#7-try-it-on-your-own-haku) before publishing |
| `haku verify` | Checks the committed files match the source, the release is valid, the module starts and every widget fits, with the line of your source each problem comes from |

`haku dev --server <address>` builds in a process of its own after each save and sends the newest build, one at a time. It keeps its access in `computers.json` in `~/.config/haku` (`%APPDATA%\haku` on Windows, or `HAKU_CONFIG_DIR`), readable only by you. It needs HTTPS and trusts the certificates your system trusts, plus any in `NODE_EXTRA_CA_CERTS`.

`haku-sdk/testing` runs a module in the same sandbox inside a test, with made-up answers and a clock the test sets.

## How it is packed

The SDK lives in `packages/sdk`. The sandbox, request checker and release check are `packages/extension-host`, which the server runs too, so the tools and a Haku server can't disagree. `node packages/sdk/scripts/pack.mjs` compiles both, with the contracts and the browser pages, into one package. CI installs that package in an empty folder and follows the getting started guide with it (`packages/sdk/scripts/try-package.mjs`).

To release it, raise `version` in `packages/sdk/package.json`, write a `## <version>` section at the top of [its changelog](../../packages/sdk/CHANGELOG.md), rebuild each extension in `extensions` with `npm run haku -- build extensions/<name>`, and push a tag `haku-sdk-v<version>` on main. The [workflow](../../.github/workflows/release-sdk.yml) publishes the package to npm and that section as the GitHub release. Then put its guide online: add the tag to `apps/docs/versions.json` in a pull request ([how](../../apps/docs/README.md#versions)). List only what an extension author notices, under Breaking changes, What’s new and Fixes; `git log haku-sdk-v<last version>.. -- packages docs/sdk` finds the candidates, and Haku’s own changes go in the root [CHANGELOG.md](../../CHANGELOG.md). The SDK’s version is separate from Haku’s.

## Reference components

| Reference component | What it exercises |
| --- | --- |
| Home Assistant light control | Compact placements, resource binding, toggle and brightness actions, unavailable and pending states |
| Calendar | Bounded collections, dates, empty states, long text, and refresh |
| Jellyfin media player | Artwork and layering, progress, playback controls, Ambient and Interactive variants |
| Full Page clock face | Time updates, named slots, complication matching, readability, and aspect ratios |

Use these as design probes before committing to a public schema or catalog. They are examples for validating the SDK, with release scope still open.
