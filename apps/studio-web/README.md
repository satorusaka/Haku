# @haku/studio-web

The production Haku Studio, built with React, TypeScript, Vite, Tailwind v4 and the Base UI variant of shadcn/ui ([ADR-017](../../docs/decisions/ADR-017-production-frontend.md)). It runs alongside the Vue reference Studio in `apps/studio` until cutover (HAK-85).

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev:studio-web` (repo root) | Runs Vite on `127.0.0.1:5174`. `/api` and `/health` are proxied to `HAKU_DEV_SERVER` (default `https://127.0.0.1:8443`). |
| `npm run test -w @haku/studio-web` | Runs the Vitest unit tests (`*.spec.ts(x)`), including the colour lint guard. |
| `npm run test:visual -w @haku/studio-web` | Runs the Playwright screenshot checks at 1440 and 390 in dark and light, against a production build with the kit enabled. Uses the installed Google Chrome, or `HAKU_CHROMIUM`. |
| `npm run ui:add -w @haku/studio-web -- <names>` | Adds shadcn/ui components through the pinned CLI and repoints their `cn` import to `@/lib/utils` (see below). |

`/__kit` shows the tokens and the themed primitives. It's available in dev, or in a build with `VITE_HAKU_KIT=1`.

## Rules

- **Semantic tokens only.** Colours come from `@haku/tokens` (generated from Sketch; refresh them with `npm run tokens:sync`). `vitest/semantic-colors.spec.ts` fails on hex values, colour functions, raw palette classes and arbitrary colour values.
- **Keep shadcn's behaviour.** Restyle the components in `src/components/ui`, but don't change their behaviour. Use `focus-ring`, or `focus-ring-inset` inside clipped containers, instead of shadcn's `ring-*` focus classes.
- **Theme.** Dark is the default. Light is `data-theme="light"` on `<html>`, never on a nested element: the shadcn role variables resolve at `:root`.
- **Studio only.** shadcn/ui and Recharts stay in this app. Never import them from `packages/renderer` or the display.

## The shadcn `cn` import

The `base-nova` registry currently emits `import { cn } from "cn"` and declares an npm dependency called `cn`. `npm run ui:add` repoints the import to `@/lib/utils` and removes that dependency, so Studio never installs a third-party `cn` package.
