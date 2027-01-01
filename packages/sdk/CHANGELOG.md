# haku-sdk changelog

## 0.9.0

Widgets that use these need Haku 0.4.0.

### What’s new

- **A layout for chosen sizes:** list the sizes a layout is for, such as `'4x2, 6x3, 8x3'`, and people can place the widget only at those. The layout is stored once, and `haku verify` checks each size.
- **More ways to fill in settings:** new setting types `date`, `dateRange`, `time`, `timeRange`, `duration` and `color`. A `choice` can take several (`multiple`) or search your service (`search`), a `number` can be a `slider`, and a text can have several lines (`multiline`).
- **Small forms in settings:** `fields` on a `choices` setting asks for more than one thing before it searches, such as a flight number and a date, and `ctx.fieldError` shows what is wrong at one of them. `forms` offers several ways as tabs, `find: 'auto'` looks things up without a button, and a field can have a `search` of its own. Matches can show a journey between two ends, what to `try` instead and what to add `next`. The new `list` type holds things people describe themselves, such as bins with a day and a colour.
- **Dots on a grid:** `dots` draws rows of text as evenly spaced dots or squares, in up to nine colours, for maps, pixel art and heat maps. The text can come from data.
- **Lists that sort themselves:** `sorted: true` on a `choices` setting keeps it in the order of its values, such as by date. A search result can have a short `code` to show instead of its value.
- **Charts that know the time:** `plot.now` draws an upright line at now. On a line, `nowDot` puts a dot at now and `past: 'faint'` quiets what came before.
- **Charts that draw themselves in:** a chart with `reveal` now waits for its own readings and until it is on screen, so nobody misses it. Its `endDot` and `nowDot` come in at the end of the sweep.
- **Room in a chart:** `fit('°', { room: { top: 18, bottom: 34 } })` keeps space above and below the values, such as for a row of hours over an area.
- **Chart labels with a unit:** `plot.label('day', 'max', 'temperature', 'primary', { unit: '°', digits: 0 })`.
- **The whole of today’s weather:** `weather.forecast.v1` has an optional `today`, every hour from midnight to midnight.
- **Items past the tenth:** a field can name any item of a list up to number 99, such as `weather.field('today.12.time')`.

## 0.8.0

Widgets that use these need Haku 0.3.0.

### What’s new

- **Complications in an extension:** list them as `complications` in `haku.config.ts`, and people can put them on their Full Pages. `haku preview` shows them too.
- **Complications that say more:** an icon from data with `iconWhen`, `weatherCondition` or an icon setting, words by condition with `fmt.when`, the time left with `fmt.until`, a time elsewhere with `zone`, and the name of a choice with `fmt.option`. `pick` finds the first item of a list that meets your conditions, such as the next event. An input can take several resources, a long text is cut to fit instead of refused, and `preview` holds sample data.
- **To-do lists:** report `tasks.list.v1`, and Haku’s own to-do widgets show your service’s tasks and tick them off. Your widgets can read it too.
- **Task lists on a calendar server:** `tasks: true` in a guide’s `account` lets the Owner pick task lists on a CalDAV server, such as Nextcloud. `ctx.readTasks` reads one as a `tasks.list.v1` report, and `ctx.setTaskDone` ticks its tasks.
- **Due by a day:** a condition with `days` holds for what is over or due in the next few days, such as `{ field: item.due, days: 1 }` for by today. `clock.today` tells what is overdue.
- **Lists to tick off:** a row of a `fitList` with a `key` can hold a `toggle`, whose `args` read the row. `linger` keeps a ticked row for a few seconds, so a wrong tap can be taken back.
- **Rows that move:** when a row of a `fitList` with a `key` comes or goes, the others close up around it.
- **Longer choices:** `choiceSetting` takes up to 64 options, up from 12.
- **Rows that wrap:** `flow: 'wrap'` sets rows one after the other, such as chips.
- **Strokes that draw themselves:** `trim` draws part of a line, an arc or a path, and `pen` draws it at the pace of a pen when that part changes.
- **Drawing over things:** `over` draws a scene over a whole node, or over each line of its text, such as a line through the words.
- **Room beside a picture:** `frame({ maxWidth: '50%' })` is the most of its stack’s width a node takes. A picture with a ratio keeps it.
- **Drawings that follow a yes or no:** a `glide` moves between the two numbers of a `select` on a yes-or-no field.

## 0.7.0

### What’s new

- **A Test button that knows your service:** export `identify` to say what answers at an `address` setting, such as “Jellyfin 10.11.6”. Haku tells the Owner when it is something else.
- **Settings that reach your module:** name a widget’s settings on its input, such as `input('books', 'demo.books.v1', { settings: ['sort'] })`, and export `report` to answer for that widget. Filters and sorting then cover lists too long for one report. Needs Haku 0.3.0.
- **More room:** a release holds up to 24 widgets and 24 capabilities, up from 8, and a text setting up to 4,096 characters, up from 512.
- **Optional keys:** the setting in `apiKey` may have `required: false`, for an extension that also works without a key.
- **Quicker taps:** `ctx.resources.reload()` in `invoke` lists and reads at once. Elsewhere it still runs at most every 10 seconds.

## 0.6.0

### Breaking changes

- `flow: 'plex'` is gone from `oauth`. Use `flow: 'module'` and write Plex’s steps in the module.
- A list row no longer has `phase`. Compare its times with `clock.now`, and find what comes next with `mark`.
- `remainderNoun`, `remainderBy`, `remainderTinted` and `remainderSize` are gone from `fitList`. Draw the line yourself with `remainder`.
- The value formats `minutes`, `until` and `elapsed` are now `format: 'duration'`, with `direction` and `style`.
- `dayTimeline` is gone. Use `timeline`, and draw all-day events with a `repeatList`.

### What’s new

- **Your own code sign-in:** for a service with its own way to sign in by code, such as Plex or Jellyfin, set `flow: 'module'` and export `signIn`. Haku shows the code and keeps the token.
- **Lasting tokens:** a sign-in may come without a refresh token. It lasts until the service refuses it, so `flow: 'device'` now works with GitHub OAuth apps.
- **Times in conditions:** `after` and `before` compare a time with another, such as `{ field: item.due, before: clock.now }`.
- **The first row that matches:** `mark` on a `fitList` finds one row, such as the next event, and `row.marked` lets it look different.
- **Your own “2 more” line:** `remainder` on a `fitList` draws the line for the rows that don’t fit, from ordinary parts.
- **One of each:** `distinct` on a `repeatList` keeps the first item for each value of a field.
- **Lengths of time:** `format: 'duration'` also writes a number of seconds as “2 hrs 21 mins”.
- **A timeline for any list:** `timeline` draws items with a start and an end against the hours, for today or for some time around now. The widget draws the items and the hour labels.
- **Smaller additions:** `repeatList` takes a `filter`, and a `remainder` for the items past its `limit`.

## 0.5.0

### What’s new

- **Sign in to Plex:** set `flow: 'plex'` in `oauth`, and the Owner signs in with a short code.
- **Angular gradients:** scenes and charts take `type: 'angular'` paints. A scene gradient’s points and angles can follow a value.
- **Day timeline:** `dayTimeline` draws today’s events against the hours, with a line for now.
- **Now and next in lists:** with `end` and `sortBy`, each row of a `fitList` knows whether it is on now, next or later, as `phase`.
- **Smaller additions:** the `until` value format writes the time left in words, and `remainderSize` sizes the “2 more” line. A row or column with only empty complication slots is left out.

### Fixes

- A secret with `&`, `%`, `"` or `\` now arrives as typed in form and JSON request bodies.

## 0.4.0

### What’s new

- **Several resources as one:** `combine` on a `multiple` input gives totals, the highest or first value, and one sorted list of everyone’s items. A button on a row acts on that row’s resource.
- **Default resource:** mark a resource with `default: true` in `catalog`, and new widgets start with it.
- **The guide in the package:** the guide and the reference are in `node_modules/haku-sdk/docs`, and `haku init` adds an `AGENTS.md` that points to them.
- **Changed capabilities:** a release may change a capability’s shape under the same name. Haku 0.1 refuses such a release.
- **Page turns:** the pages of a paged list slide.

### Fixes

- A module’s request no longer loses its answer when two answers arrive together.

## 0.3.0

### What’s new

- **Live updates:** `haku dev --server <address>` sends each save to your own Haku, and your displays follow it.
- **Sandbox types:** `haku-sdk/sandbox` tells TypeScript what a module can use, so `DOMParser` is an error in your editor. `haku init` sets it up.
- **Dates and sorting in any language:** modules have `Intl`, `toLocaleDateString` and `localeCompare`, and `console` writes to the extension’s log.
- **Pictures from any website:** declare `pictures` in `runtime` when you can’t list the hosts, as for news feeds.
- **Large messages:** open a connection with `skipLarge: true` to leave out messages over 256 KiB instead of losing the connection.
- **Clearer checks:** `haku verify` lists each element that doesn’t fit once, with its line in your source. `haku preview` draws every Material Symbols icon.

### Fixes

- Pictures in `columns` and long rows in a list fit without a `frame`.
- A module can start more than four requests at once. The rest wait their turn.
- A scrolling list shows newly pinned rows at once.

## 0.2.2

### Breaking changes

- A `button` with a `shape` takes `look` instead of `emphasis`.

### What’s new

- **Start an extension:** `npx haku-sdk init` writes a small one that works.
- **Try it before you publish:** `haku pack` writes a `.haku` file to install on your own Haku.
- **Default buttons:** buttons with a `shape` have four looks, a small size, busy and disabled states, and an optional second tap.
- **Buttons on list rows:** a button in a `fitList` row can read its row.
- **Paged lists:** `overflow: 'page'` shows a list a page at a time, and `pager()` places the arrows.
- **Pictures:** mark a capability’s field with `format: 'picture'`, and a widget can draw it.
- **Oldest Haku:** `haku: '0.2.0'` names the oldest Haku your extension works on, and the build checks it.

## 0.2.1

### What’s new

- **Your own icon:** `iconFile` in `haku.config.ts` takes a 512×512 PNG. Haku 0.1 can’t install a release that uses it.

## 0.2.0

The first version on npm: `npm install --save-dev haku-sdk`.

### Breaking changes

- Widgets import from `haku-sdk/widgets` instead of `haku-sdk/v3`, and the widget format starts again at 1. Build your extension again.

### What’s new

- **API keys:** `apiKey` links to where the Owner creates a key, and `ctx.keyRejected` says why one doesn’t work.
- **Sign in at the Owner’s own server:** `oauth.address` names the setting with its address, and `ctx.oauth.renew()` renews a refused token.
- **Private links and calendars:** an `addresses` setting holds links such as private calendars, and `ctx.readCalendar` reads calendar files and CalDAV calendars.
- **Photos:** an extension can offer photos for backgrounds and Photos widgets with `browse`, `search` and `resolve`.
- **Long lists:** a connection lists up to 10,000 resources, and `ctx.resources` changes them one at a time.
- **Live values:** they stay fresh while the connection is up, and `live: 'used'` follows only the resources in use.
- **Time zones:** `ctx.time` gives the date and midnight in any zone.

## 0.1.0

### What’s new

- The first version, as a file on GitHub.
