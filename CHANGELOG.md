# Changelog

## 0.2.0

Extensions have a new look, and show what an update brings before you install it.

### Migration steps

- Back up first. This version changes the database, so going back to 0.1 needs the backup.
- Replace `compose.yaml` with the one from this release. The earlier file stays on 0.1.

### What’s new

- **Release notes before you update:** an extension update shows what’s new in every version it brings, and any new access it asks for.
- **Discover:** browse extensions in a redesigned list or a grid, with their widgets shown before you install. A refresh button checks for new releases.
- **Extension pages:** see an extension’s widgets, access, connections and earlier versions in one place. Installed also shows memory use. Extensions can have their own icon, but Haku 0.1 can’t install a release that includes one.
- **For extension developers:** start with `npx haku-sdk init`, then try your own extension from a file before you publish it, with `haku pack` and Developer mode under Extensions › Sources. `haku-sdk` has ready-made buttons, also for each row of a list, and lists with pages. Widgets can show pictures such as posters, and an extension can name the oldest Haku it works on.
- **Immich widgets:** Photo library counts your photos, videos, albums and people, and Photos by month shows the last year. Turn on `asset.statistics`, `server.storage` and `user.read` for your Immich key to fill them in.
- **Haku status:** four new widgets show whether your integrations and displays are working, and what has an update. About shows the database version, and replaces the Diagnostics page together with Overview and Integrations.

## 0.1.0

The first public release of Haku.

### What’s new

- **Displays:** pair a tablet, a wall panel or any browser by the code on its screen. It keeps showing its pages when the server is away.
- **Studio:** design pages by dragging widgets onto a grid, then publish them to a display. A guided setup takes you to a first page.
- **Widgets:** clocks, weather, calendars, charts, media players, photos, and controls for lights, climate, fans and covers.
- **Integrations:** Home Assistant, Open-Meteo weather, iCal and CalDAV calendars, and Immich photos.
- **Extensions:** add widgets and integrations from a GitHub repository, or write your own with `haku-sdk`.
- **Your own server:** one Docker Compose file for amd64 and arm64, with backup and restore built in.
