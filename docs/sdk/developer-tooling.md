# Developer tooling and reference components

See the [proposed v3 UI contract](v3/README.md) for the isolated SDK redesign.

**Implemented in part.** [`@haku/sdk`](getting-started.md) has builders and a `haku-widget` command that checks, previews and builds version 2 packages. The preview renders every layout in every display style with the production renderer.

**Proposed.** A fuller Component Playground should use the production renderer to preview supported footprints and slots, orientations, light and dark themes, surface styles, touch target sizes, translations, long text, missing data, and loading, stale, unavailable, or failed states.

Useful checks cover schema and primitive compatibility, bindings and expressions, slots and footprints, action contracts, render limits, and compatibility across schema versions. First-party samples should run through the same validators as community packages. Some should be tested as independently installable artifacts using only public exports.

| Reference component | What it exercises |
| --- | --- |
| Home Assistant light control | Compact placements, resource binding, toggle and brightness actions, unavailable and pending states |
| Calendar | Bounded collections, dates, empty states, long text, and refresh |
| Jellyfin media player | Artwork and layering, progress, playback controls, Ambient and Interactive variants |
| Full Page clock face | Time updates, named slots, complication matching, readability, and aspect ratios |

Use these as design probes before committing to a public schema or catalog. They are examples for validating the SDK, with release scope still open.
