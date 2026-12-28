<div align="center">

<img src="apps/docs/public/favicon.svg" alt="" width="88" height="88">

# Haku

**Self-hosted smart displays**

Home Assistant, Immich, Jellyfin, your calendars and more on any touchscreen with a browser.

[![Release](https://img.shields.io/github/v/release/satorusaka/Haku?filter=v*&label=release&color=008668)](https://github.com/satorusaka/Haku/releases/latest)
[![Build](https://img.shields.io/github/actions/workflow/status/satorusaka/Haku/edge.yml?branch=main&label=build)](https://github.com/satorusaka/Haku/actions/workflows/edge.yml)
[![haku-sdk on npm](https://img.shields.io/npm/v/haku-sdk?label=haku-sdk&color=008668)](https://www.npmjs.com/package/haku-sdk)
[![MIT License](https://img.shields.io/badge/license-MIT-008668)](LICENSE)

[Documentation](https://docs.hakudisplay.dev) · [Install](#install) · [Integrations](#integrations) · [Changelog](CHANGELOG.md)

<img src=".github/readme/kitchen.webp" alt="A tablet on a kitchen wall showing a clock, the weather, a calendar, a shopping list, lights and the music that is playing" width="100%">

</div>

## Features

- **Widgets for the whole home:** lights, climate, media, calendars, to-do lists, weather, sensors, charts and clocks. Tap and drag them on the display.
- **Studio:** arrange pages in the browser and publish them to your displays.
- **Full pages:** a clock, the weather, your photos or the music that is playing, on the whole screen.
- **Activities:** show a cover when music starts, or turn to another page when something happens.
- **Your look:** light and dark, glass or solid, any colour, with photos or moving backgrounds.
- **Extensions:** install more services from Studio, or write your own.

## Screenshots

<picture>
  <source media="(prefers-color-scheme: light)" srcset="apps/docs/content/use/pictures/editor-light.webp">
  <img src="apps/docs/content/use/pictures/editor-dark.webp" alt="The editor in Studio, with a page of widgets" width="100%">
</picture>

| Widgets | Full page |
| --- | --- |
| <img src="apps/docs/content/use/pictures/display-widgets-dark.webp" alt="A display with climate, an analog clock, blinds, a calendar, a temperature chart, a lamp and a to-do list"> | <img src="apps/docs/content/use/pictures/display-clock-dark.webp" alt="A clock on the whole screen, over a photo of Mount Fuji"> |

## Install

You need Docker with Docker Compose 2.8 or newer, on amd64 or arm64.

1. Download `compose.yaml` into an empty folder.

   ```sh
   curl -fLO https://github.com/satorusaka/Haku/releases/latest/download/compose.yaml
   ```

2. Optional, but strongly recommended: [set up HTTPS](apps/docs/content/use/reverse-proxy.md). Download the example settings, then edit `.env`: remove the `#` before `HAKU_ORIGIN` and set it to your HTTPS address.

   ```sh
   curl -fL -o .env https://github.com/satorusaka/Haku/releases/latest/download/example.env
   ```

3. Start Haku.

   ```sh
   docker compose up -d --wait
   ```

4. Open the setup link from the logs.

   ```sh
   docker compose logs haku
   ```

Then copy `secrets/encryption/key` somewhere safe, away from the server.

Haku also works over plain HTTP, on your home network only. We don’t recommend opening Haku to the internet, even with HTTPS.

[Install](apps/docs/content/use/install.md) · [Update](apps/docs/content/use/update.md) · [Back up and restore](apps/docs/content/use/back-up.md)

## Integrations

- **Built in:** [Home Assistant](apps/docs/content/use/integrations/home-assistant.md), [Weather](apps/docs/content/use/integrations/weather.md), [Calendar](apps/docs/content/use/integrations/calendar.md), [Immich](apps/docs/content/use/integrations/immich.md), [Feeds](apps/docs/content/use/integrations/feeds.md), [Todoist](apps/docs/content/use/integrations/todoist.md)
- **Official extensions:** [AdGuard Home](apps/docs/content/use/integrations/adguard-home.md), [AniList](apps/docs/content/use/integrations/anilist.md), [Arcane](apps/docs/content/use/integrations/arcane.md), [Beszel](apps/docs/content/use/integrations/beszel.md), [Emby](apps/docs/content/use/integrations/emby.md), [Jellyfin](apps/docs/content/use/integrations/jellyfin.md), [Music Assistant](apps/docs/content/use/integrations/music-assistant.md), [Plex](apps/docs/content/use/integrations/plex.md), [qui](apps/docs/content/use/integrations/qui.md), [Seerr](apps/docs/content/use/integrations/seerr.md), [Synology](apps/docs/content/use/integrations/synology.md), [Uptime Kuma](apps/docs/content/use/integrations/uptime-kuma.md)
- **[Community extensions](apps/docs/content/use/extensions.md):** made by other people. You turn them on in Studio.

## Write your own extension

Extensions are written in TypeScript, and Haku runs them in a sandbox.

```sh
npx haku-sdk init my-extension
```

[Make an extension](apps/docs/content/extend/make-an-extension.md) goes from there to a published one.

## Help and contributing

Ask a question or report a problem in [GitHub issues](https://github.com/satorusaka/Haku/issues). Report a security problem [privately](SECURITY.md). To work on Haku itself, see [Contributing](CONTRIBUTING.md).

## License

[MIT](LICENSE). Some parts, such as photos, have [their own terms](THIRD_PARTY_NOTICES.md). The names and logos of other products belong to their owners.
