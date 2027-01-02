# Changelog

## 0.4.0

### New or changed settings

- `HAKU_OIDC_ONLY` is new and optional: `true` turns off passwords, so Studio signs in with your OpenID Connect provider only.

### Migration steps

- Replace `compose.yaml` with the one from this release. With it, Haku backs up the database before changing it. Going back to 0.3 needs that backup.
- If `.env` has a `HAKU_IMAGE` line, set it to `ghcr.io/satorusaka/haku:0.4`.

### What’s new

- **New weather widgets:** they all share one heading and even edges. **Today** is new: the whole day’s temperature as a curve, with the high, the low and a line at now. Weather is now called **Now**, and Daily forecast no longer comes three rows tall.
- **Image filters:** an image or Photos background can have a **Filter**: Paper, Fluted glass, Halftone, Dither or CMYK print. Halftone and Dither can also use the key colour.
- **Lines that draw in:** the lines of Sensor graph and Compare draw themselves from left to right when they first come on screen.
- **Clearer sliders:** a light, fan or slider’s level is now a raised, lit piece of the tile. Its marker stays visible at the lowest and highest level, and stands tall as you drag. The warmth slider marks its level with a dot in the selected colour.
- **Sizes that look right:** the widgets that came in a range of sizes, such as Year and Stacked clock, no longer offer the awkward ones. One on a display at a size that went shrinks to the largest that fits in its place, so check your pages after the update.
- **Starter pages:** guided setup fills larger screens with more widgets instead of stretching a few.
- **Text on backgrounds:** Full Pages and widgets with their background off now show white text with a soft shadow on images and animated backgrounds, and a light one is dimmed a little behind it. Light solid colours keep dark text. The white outline around dark text is gone.
- **Problem reports:** **Report a problem** on About opens GitHub's form with your Haku version, server details and browser filled in.
- **Easier extension settings:** extensions can ask for dates, times, colours and more with a proper picker, and add to a list through a small form. Connecting one asks only for what fits your choices.
- **Calendars page:** switch each calendar on or off, choose the one for public holidays and add a calendar, all in **Settings › Calendars**. New calendars always start on.
- **Retire a connection in use:** its resources and the widgets that need them leave your displays with it. Studio lists them first.
- **Single sign-on only:** with `HAKU_OIDC_ONLY=true`, Studio goes straight to your provider and Haku refuses passwords. It takes effect once the Owner has linked OpenID Connect in **Account settings**.
- **Backups before updates:** Haku saves the database before an update changes it, and keeps the last three. If it can’t, it doesn’t update. From now on you update by changing the version in `.env`, and replace `compose.yaml` only when these notes say so.
- **Less memory:** Haku itself uses about 120 MB less. Studio now counts only each integration’s own memory, so those numbers drop to about a third.
- **Single sign-on:** Studio opens the page you asked for after you sign in, instead of always the Overview.

### Fixes

- **GitHub account:** stays connected instead of signing out after some hours. If you connected one before this version, reconnect it once.
- **Update all:** when GitHub’s limit is reached, the window says so once and links to **Connect GitHub**.
- **Sensor graph:** the line is no longer cut flat at its highest and lowest points, and with **Fixed scale** on it stays above the tile’s edge.
- **Letters:** the tails of g, p and y are drawn whole in every widget, including Big date’s “Aug”.
- **Searching in an integration’s settings:** when an extension needs more from you, such as a date, Studio shows what it asks for instead of `SETTING_SEARCH_FAILED`.

## 0.3.2

### Fixes

- **First page in setup:** the preview no longer blinks or stays empty while your home’s values change.
- **Location:** Studio no longer offers to find your location over plain HTTP, where browsers don’t allow it. Enter the coordinates instead.

## 0.3.0

### New or changed settings

- `HAKU_ORIGIN` is optional. Without it, Haku runs over plain HTTP on your home network. With it, nothing changes.
- `HAKU_BIND_ADDRESS` is still `127.0.0.1` when you leave it out and `HAKU_ORIGIN` is set. Without `HAKU_ORIGIN`, it is every address of the server.
- `HAKU_LOG_LEVEL` is new and optional: `error`, `warn`, `info` (the default) or `debug`. Successful requests are only logged with `debug`.
- `HAKU_COMMUNITY_CATALOG` is new and optional: another community catalog, or `off` for none.

### Migration steps

- Back up first. This version changes the database, so going back to 0.2 needs the backup.
- Replace `compose.yaml` with the one from this release. The earlier file stays on 0.2. The new one needs Docker Compose 2.8 or later.
- After the update, Full Pages look smaller at the same zoom on an iPad or a larger screen. Set the page’s Zoom to 125% on an iPad or 200% on a 1080p screen for about the size they had at 100%.
- Once, clear the saved files for Haku’s address in each browser you use Studio in. Otherwise it can keep opening the Studio of the earlier version.

### What’s new

- **To-do lists:** three new widgets show your Home Assistant lists and tick them off: a day’s tasks crossed out by hand, a shopping list, and a Full Page. Apple Reminders can come in through the Home Assistant app. Lists on Nextcloud and other CalDAV servers come in through Calendar, and to tick them on a Calendar you connected before, turn on **Allow from displays** in its settings.
- **Todoist:** connect it with your API token, without Home Assistant. Each project is a list, and ticking a repeating task moves it to its next date.
- **More complications:** 24 more small readings for Full Pages, such as the next event, to-dos left, the chance of rain, the time in another city, a sensor, how many lights are on and what is playing. Immich adds your photos and free storage. Pages now make room for long ones.
- **Complication picker:** tap a place on a Full Page to fill it. Pick from everything your home can show, with its value now, by search or by integration. Previews of a display’s pages show complications too.
- **Install without HTTPS:** download one file, start Haku, and open the setup link. Haku then answers only on your home network, and Studio says what waits for HTTPS. You can add an HTTPS address at any time and keep your pages.
- **Community extensions:** turn them on in **Discover** to browse extensions other people make and support. They are off until you do. If one turns out to be harmful, Haku stops it and tells you why.
- **New screen size:** calibrating a display refits its pages and shows them at once, without publishing. Pages rearrange to keep as many widgets as they can, and the Overview says when some need a place.
- **Screen size changed:** tap this notice on a display to calibrate it, after the settings PIN if you have one.
- **Work board:** widgets without a place on a page no longer block publishing. They stay beside the pages in the editor, and the display doesn’t show them. A second layout now starts from the first one instead of empty.
- **Discover as a table:** a third view beside rows and grid, with one line for each extension.
- **Discover:** Install now opens right there in every view, so you can keep browsing. Clicking anywhere beside an extension’s widgets opens its page.
- **Test an address:** Test now checks that the service itself answers, such as Home Assistant or Immich, and says what is wrong when it doesn’t. Other extensions do this once they are updated.
- **Gutters:** set the space between widgets in **Display settings**, or on the display, from 4 to 24 px. It shows at once and no widget moves.
- **Duet clock:** a 4×2 size, with the two dials side by side.
- **Button and switch presses:** calmer. The whole tile dips slightly under your finger, and nothing shrinks inside it or bounces back. Turning something on or off fades smoothly instead of jumping.
- **More drawer:** its switches and segments now follow your finger when you drag them on a touchscreen.
- **Extension updates:** **Update all** updates every extension at once. Updates that ask for more access or change a display are left for you.
- **Collapsed sidebar:** Integrations and Extensions open a menu of their pages.
- **Logs:** download the last 7 days from **About**, or one integration’s from its page. They now say why something failed.
- **Widget previews:** photos of Japan stand in for your pictures when you browse widgets that show some, such as Photos and news.
- **Photos widget:** turn on **Widget label** to show the widget’s label on the photo.
- **For extension developers:** a widget can pass its settings to its extension, for a list that is filtered or sorted as the widget asks. An extension can have 24 widgets, a longer secret, such as a long access token, and an API key that can be left out. What a tap changes in a list now shows at once, instead of up to 10 seconds later. Rows of a list can be ticked off, and drawings can draw themselves. An extension can bring complications for Full Pages.

### Fixes

- **Updates:** browsers open the new Studio and display pages after an update, instead of keeping the earlier ones for up to a year.
- **Updates:** a display left on the earlier version after an update now reloads by itself. What it shows without a connection is updated too.
- **Server:** uses less memory for each connected extension, and less CPU while integrations report to your displays.
- **Extensions:** an integration that receives a lot, such as Uptime Kuma, no longer runs out of memory after a while. One that does fail this way starts over at once instead of after a minute.
- **Extensions:** a busy server no longer cuts an extension’s work short, which could blank a long to-do list.
- **Extension updates:** the Updates page and its release notes open right away instead of waiting for GitHub.
- **Reduced motion:** gauges, rings and other drawings fade to their new value instead of jumping.
- **Day dial:** AM and PM are no longer cut short beside the time.
- **Stacked clock and Year:** the tops of round digits such as 0 and 8 are no longer cut off.
- **Widget names:** the tails of letters such as g and p are no longer cut off.
- **Numbers:** a changing number no longer sits a little too high until it settles, such as on clocks and large readings.
- **Integrations:** when a service can’t be reached, its page now says why, such as a service that gets too many requests.
- **Displays:** long titles and lists that scroll by themselves now start from the beginning when you change to their page, instead of part of the way through.
- **Loading placeholders:** the grey bars no longer show “…” where the text would be cut off.
- **Lists:** bars, such as a NAS volume’s storage, now reach across the tile on a zoomed display.
- **Lists with pages:** rows you can tap, such as songs, no longer grow a little while the page turns.
- **Displays:** a display whose widgets use many extensions no longer gets stuck on “Reload this page to update the Haku client.” after you publish.
- **Displays:** a display that can’t read its pages tries again by itself, so it recovers after your next publish or a Haku update without a reload.
- **Displays:** a notice such as “Screen size changed” now sits below an event such as “Media playing” instead of behind it.
- **Displays:** backgrounds, Full Pages and covers fill the whole screen, even when its size differs from the calibrated one.
- **Studio on a phone:** the page of a display with many pages takes much less memory with the Glass surface. Safari could run out of it and give up on the page.
- **Studio on a phone:** a display’s Pages keep to the width of the screen, and Full Pages show there instead of “Can’t be shown at this size”.
- **Studio on a phone:** rows of tabs and filters scroll sideways only.
- **Editor:** Size, Zoom and Layouts are no longer cut off in the side panel of a display with two layouts.
- **Editor:** always opens with the latest draft, such as the new size after you calibrate the display.
- **Editor:** a widget glides to its new size when you let go of its corner or pick another size, instead of jumping.
- **Editor:** opens with the whole Home page in view, instead of the first page at 100%.
- **Editor:** Escape no longer clears the resource of a widget.
- **Editor:** the sizes of a widget no longer run into each other in the side panel, and a Full Page lists its complications in order.
- **Activity:** a screen that asks to be added, a calibrated screen and a changed calendar colour have a readable name.
- **Editor:** a widget with nothing to choose from yet links to the page that sets up its integration.
- **Integrations:** on the Settings tab, a section with one setting no longer leaves an empty strip under it, and an empty list no longer has a stray line.
- **Now playing:** the artwork takes at most half the width beside the song’s name, so a squarer screen no longer breaks the name into pieces.
- **Now playing:** the artwork shows when it opens on a display that has no Media widget for that player.
- **Full Pages:** a complication that shows live data, such as the outside temperature, shows it on the display instead of “—”.
- **Full Pages:** a higher zoom always makes a Full Page bigger. On some screens it used to make it smaller.

## 0.2.0

Extensions have a new look, and show what an update brings before you install it.

### New or changed settings

- `HAKU_EXTENSION_CATALOG` is Haku’s own catalog when you leave it out, so Discover has extensions from the start. Set it to `off` for no catalog.
- `HAKU_GITHUB_CLIENT_ID` is Haku’s own GitHub app when you leave it out, so **Connect GitHub** works without any setup. Set it to `off` to hide it.

### Migration steps

- Back up first. This version changes the database, so going back to 0.1 needs the backup.
- If you set `HAKU_HOME_ASSISTANT_EXTENSION=off`, remove it and start 0.1 once before you update. Home Assistant now connects only through its extension.
- Replace `compose.yaml` with the one from this release. The earlier file stays on 0.1.
- After the update, reload each display once with **Reload** on its page in Studio. From this version on, displays reload themselves after a Haku update.
- Some widgets from extensions made for 0.1 need a newer version of the extension. Where automatic updates are on, Haku installs a patch release right away, such as 2.8.1 over 2.8.0. A larger update waits for you under Extensions › Updates, and the notifications name the extension.

### What’s new

- **Release notes before you update:** an extension update shows what’s new in every version it brings, any new access it asks for, and any widget it would remove from a display. Such an update used to be refused. A display with many widgets can now hold four times as much, and an update that would still make one too big names it.
- **Discover:** browse extensions in a redesigned list or a grid, with their widgets shown before you install. A repository you add shows up first, and a refresh button checks for new releases.
- **Extension pages:** see an extension’s widgets, access, connections and earlier versions in one place. Connecting one links to its setup guide. Installed also shows memory use. Removing an extension now takes its widgets and connections with it. Extensions can have their own icon, and Home Assistant and Immich show their logos, but Haku 0.1 can’t install a release that includes one.
- **For extension developers:** start with `npx haku-sdk init`, then try your own extension from a file before you publish it, with `haku pack` and Developer mode under Extensions › Sources. `haku dev --server` sends each save to your own Haku, and your displays follow it. `haku-sdk` has ready-made buttons, also for each row of a list, and lists with pages. A widget can add up and join what several devices report. Drawings and charts can use angular gradients. A calendar widget can draw today against the hours, and a list knows which row is on now and which is next. Widgets can show pictures such as posters, and an extension can name the oldest Haku it works on. Pictures in columns and long rows in a list now fit without extra settings, a module can start more than four requests at once, and a module can format dates and sort names in any language. An extension can write its own sign-in with a code, for services such as Plex.
- **New widgets:** six analog clocks, Dress, Rail, Drift, Duet, Ceramic and Sweep. Agenda fills a page with today’s events, the days after and the month, with room for the outside temperature and sunset. Day timeline draws today against the hours, and Programme sets it like a printed programme. The clock, date, photo and weather pages now have places for complications too, except Weather 3. Feeds shows headlines from news sites and blogs by RSS, with pictures. Immich counts your photo library and shows the last year by month: turn on `asset.statistics`, `server.storage` and `user.read` for its key.
- **Integrations:** a new list puts connections with a problem first, with a button that fixes them. Adding one shows its widgets and what it asks for first, and each integration has its own page for its devices and settings. Parts of a Home Assistant device, such as one outlet of a power strip, now take the device’s area.
- **Haku status:** four new widgets show whether your integrations and displays are working, and what has an update. About shows the database version, and replaces the Diagnostics page together with Overview and Integrations.
- **Studio:** the top bar and sidebar stay put from page to page, sidebar sections slide open, and every page shows its own outline while it loads. Each page also names its browser tab. A new widget picks its resource by itself when only one fits, or when its extension names one to start with.
- **Numbers on widgets:** a number that changes quickly, by taps or a live sensor, now flips through each value instead of jumping. A widget that a display can’t show now says which one it is.

## 0.1.0

The first public release of Haku.

### What’s new

- **Displays:** pair a tablet, a wall panel or any browser by the code on its screen. It keeps showing its pages when the server is away.
- **Studio:** design pages by dragging widgets onto a grid, then publish them to a display. A guided setup takes you to a first page.
- **Widgets:** clocks, weather, calendars, charts, media players, photos, and controls for lights, climate, fans and covers.
- **Integrations:** Home Assistant, Open-Meteo weather, iCal and CalDAV calendars, and Immich photos.
- **Extensions:** add widgets and integrations from a GitHub repository, or write your own with `haku-sdk`.
- **Your own server:** one Docker Compose file for amd64 and arm64, with backup and restore built in.
