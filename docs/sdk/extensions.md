# Server v1 extension packages

An extension release contains widgets, capability definitions, extension code that Haku runs in its sandbox, or a combination of these. The Owner manages source and release lifecycle. Editors can publish compatible widgets with any enabled resource in their assigned Spaces. Installation records the source, commit, manifest hash and artifact hashes. [Widget and extension contracts](../decisions/ADR-016-v1-extensions.md) · [Extensions delivery plan](https://github.com/satorusaka/Haku/pull/91)

## GitHub layout and verification

[Make an extension with haku-sdk](../../apps/docs/content/extend/make-an-extension.md) covers writing and building one; this page describes the release Haku reads. [Publish an extension](../../apps/docs/content/extend/releases.md) is the author's guide.

Use a public GitHub repository and publish a GitHub Release whose tag is `v<version>` for each release. Haku lists versions from published, non-draft Releases, so a bare tag isn't enough. Studio shows the Release's text before an update, for every version it brings: headings, paragraphs and list items as plain text, without links, images or HTML, up to 30 lines. Put `haku-extension.json` at the repository root. It declares manifest format 1, a stable namespaced package ID, the canonical lowercase `owner/repo`, a release version, Server major 1 compatibility, and relative JSON paths with SHA-256 digests. Widget keys must start with the package ID and a dot. Use the existing declarative widget schema. Use a new widget release ID whenever its content changes.

Explain how to connect the service under a `## Set it up` heading in the README: the account or key it needs, and where to get them. Studio's **Connect** window links there as **Setup guide**. A test build installed from a file has no link.

GitHub resolves the tag to a commit before Haku reads artifacts. The preview includes the repository's numeric GitHub ID, pinned commit, exact manifest digest and the verified package contents. Confirm the repository and those identifiers on install or update. A repository rename or different numeric ID must be reviewed separately. Haku checks artifact digests as integrity evidence for the selected source. Add only repositories you trust. [GitHub Git references](https://docs.github.com/en/rest/git/refs#get-a-reference) · [GitHub repository contents](https://docs.github.com/en/rest/repos/contents#get-repository-content)

Haku reads its own official [catalog](https://github.com/satorusaka/haku-extension-catalog) unless `HAKU_EXTENSION_CATALOG` names another public GitHub repository, or is `off`. It reads `haku-catalog.json` from the repository's default branch and caches discovery results. It lists recommended public repositories and versions, and pins each recommended version to the commit its tag pointed at and its manifest's SHA-256 (`commit`, `manifestDigest`). Haku refuses a release from a catalog that no longer matches its pin (`EXTENSION_PIN_MISMATCH`, 409), so a moved tag or rewritten manifest waits until the catalog reviews it again; the catalog repository's `scripts/pin.mjs` fills the pins in. Owners can add sources through the API with or without a catalog. An added repository can publish a GitHub release to make its latest version discoverable. Owners can also inspect a specific tagged version.

### The community catalog

The community catalog lists extensions other people make and support (HAK-763). It's off until the Owner turns it on in Discover or Sources. `HAKU_COMMUNITY_CATALOG` names the public GitHub repository, or is `off`. Authors [submit an extension](../../apps/docs/content/extend/community-catalog.md) with a form, and the [repository](https://github.com/satorusaka/haku-community-catalog) checks it and writes the file. Haku reads `haku-community.json` from its default branch:

```json
{ "formatVersion": 1, "extensions": [{
  "repository": "kai-lab/haku-buses", "title": "Bus arrivals", "author": "Kai", "description": "When the next bus comes.",
  "version": "1.2.0", "commit": "<40 hex>", "manifestDigest": "<64 hex>"
}], "blocked": [{ "repository": "someone/haku-harmful", "versions": ["1.0.0"], "reason": "Sends your API key to another server." }] }
```

- Every entry has a pin, checked like the official catalog's. Fields Haku doesn't know are ignored. The file holds up to 500 extensions and 512 KB, and a description up to 160 characters.
- Discover draws an entry from this file, and reads its release only once it's on screen.
- A repository in several places counts as the Owner's own first, then official, then community. Discover's **Official** and **Community** still show it (`listedIn` in `GET /catalog`). An installed extension joins the community catalog once the Owner no longer lists its repository and the catalog does.
- Community extensions default to **Notify me** for updates, whatever the household's rule.
- Turning the catalog off hides what isn't installed. Installed extensions keep working and keep following their pins.

`blocked` names releases found harmful (HAK-764), with a reason of up to 160 characters that the Owner reads. Without `versions` it covers every one. Haku reads it every hour while a community extension is installed, also with the catalog turned off:

- An installed release that is blocked stops: Haku no longer runs its code, for its connections, a sign-in or a test. Its settings, connections and widgets stay. Widgets are drawn by Haku and hold no code, so they show as unavailable.
- Studio tells the Owner in Overview, notifications and on the extension's page. `GET /installed` has the reason as `update.blocked`, and `GET /api/v1/integrations` as `blocked`.
- Discover doesn't list a blocked release, and previewing, installing, updating to or rolling back to one is refused (`EXTENSION_BLOCKED`, 409, with `reason`). A newer release that isn't blocked is offered as usual, and starts everything again.
- Taking the entry out starts the release again. While GitHub doesn't answer, nothing changes.
- An extension installed from the Owner's own repository, or as a test build, isn't blocked.

Haku reads file contents (the catalog, manifests and release files) from `raw.githubusercontent.com` and uses GitHub's API only for a repository's id, its release list and a tag's commit, each cached. Release lists and checked releases are kept in the database: Studio gets what was read before at once, and Haku reads what is due again behind it. Installing always reads from GitHub. Without an account GitHub allows 60 API calls an hour for the whole network; when they run out, Studio says when to try again. The Owner can connect a GitHub account under Extensions › Sources. It uses Haku's GitHub OAuth app unless `HAKU_GITHUB_CLIENT_ID` names another one with device flow enabled, or is `off`. Its token, sealed with the server's key, goes only with API calls. Haku renews it before it runs out, and drops it if GitHub refuses to.

For the Studio acceptance flow, the catalog lists the sample storage metrics bundle. Install an older tagged release to exercise an update and rollback. [Public catalog](https://github.com/satorusaka/haku-extension-catalog) · [Metrics sample and provider](https://github.com/satorusaka/haku-sample-metrics)

## Capabilities

An extension can define capabilities under [ADR-031](../decisions/ADR-031-widget-sdk-and-style-system.md). List up to 24 capability files under `capabilities` in `haku-extension.json`, each with its path and SHA-256 digest like a widget. A capability file holds one definition in the [capability schema language](presentation.md#capability-schemas): its `name`, its `report` schema and its `actions`. Start the name with the package ID and a dot, and end it with a version, such as `example.github.contributions.v1`. A standard capability name can't be redefined.

Haku checks the extension's widgets against the standard capabilities and the release's own when it opens a release. An extension's widgets can't read a capability that another extension defines; dependencies between extensions are deferred (decided 22 December 2026). Widgets imported in Studio can use the capabilities of any installed extension.

A capability name belongs to the extension that first installs it, even after a release drops it. A later release may change the capability's schema under the same name, because your widgets and code switch together, and a rollback brings the earlier schema back (HAK-659). Haku 0.1 refuses such a release with `EXTENSION_CAPABILITY_CHANGED`. A release may also move a capability to a higher version, such as from `.v1` to `.v2`: a widget that moves with it keeps the device the Owner picked, as long as the module lists the resource under the same key. Haku refuses a changed schema that a widget imported in Studio can't read. It also refuses an update, rollback or removal that would remove a capability that an active widget or a published display still uses. It responds with `EXTENSION_CAPABILITY_IN_USE` and lists those widgets and displays.

To serve live data and actions for its capabilities, ship a [runtime module](runtime-modules.md) that Haku runs in its sandbox. Once the extension is installed, the Owner adds it from **Add integration**. Only that connection's resources can be bound to inputs with the extension's capabilities. Haku checks each report against the capability's schema and drops one that doesn't match. The integration page shows how many it dropped.

### Which Haku an extension works on

`haku: '0.2.0'` in `haku.config.ts` names the oldest Haku the extension works on. It covers every widget in it.

- **The build checks it.** When the extension uses something that came later, `haku build` fails and names it: raise `haku`, or leave that part out.
- **An older Haku won't install the release.** Studio says which Haku it needs, and offers the newest release that works. Automatic updates skip it. To support older households, keep earlier releases published.
- **A newer Haku installs it.** There is no newest supported version to set.
- **Cosmetic settings don't raise it.** A Haku that is new enough for the release ignores manifest settings it doesn't know. It never grants a permission it doesn't know. An ignored setting takes effect with the first update installed after Haku itself is updated.

A `haku` line needs Haku 0.2.0. A release without one, built with haku-sdk 0.2.1 or earlier, installs when Haku knows every setting in it.

### Description and icon

`description` (up to 160 characters) and `icon` (a [Material Symbols](https://fonts.google.com/icons) name) are optional. Studio shows them on the extension's card in **Add integration**, beside the built-in providers:

```json
"description": "Next buses at the stops you choose, from LTA DataMall.",
"icon": "directions_bus"
```

To use your own icon instead, set `iconFile` in `haku.config.ts` to a 512×512 PNG of at most 256 KB, such as `iconFile: 'icon.png'`. `haku build` copies it into the release and lists it in the manifest with its SHA-256. Fill the whole square, because Studio rounds the corners. For a product's logo, use a transparent background instead, keep the logo about 36 px from the edges, and check that it reads on both light and dark. The server redraws the picture and serves its own copy, never your file. SVG isn't accepted. A Haku server from before this field refuses a release that uses it.

### Settings and the household location

An extension can ask Studio for what its module needs, so each household enters its own API key. Add `connection` to `haku-extension.json`:

```json
"connection": {
  "household": true,
  "settings": [{ "key": "accountKey", "label": "LTA account key", "secret": true }]
}
```

- `settings` lists up to 24 fields. Each has a `key` (a lowercase letter, then letters and digits, up to 32), a `label` (up to 64 characters), and optional `secret` (default false), `required` (default true) and `maxLength` (1 to 4,096, default 256). When the Owner adds the extension as an integration, Studio shows each one, a secret one as a password field. Haku stores the values encrypted and returns only whether a secret one is set. An edit may leave a setting out to keep its stored value. Values that don't fit the declaration are refused with `INVALID_CONNECTION_SETTINGS` (422), whose `issues` name each setting.
- A setting's `type` (HAK-233) decides how Studio asks for it and how the server checks it. Every type can have a `help` line shown under the field.

  | `type` | Studio shows | Extra fields | Value sent |
  |---|---|---|---|
  | `text` (default) | a text field, a password field when `secret` | `maxLength` | the text |
  | `choice` | a menu | `options` (2 to 32 of `{ value, label }`), `default` (an option's value) | the option's `value` |
  | `number` | a number field with its `unit` | `min`, `max`, `step`, `unit` (up to 16 characters), `default` (a number) | decimal digits, such as `2.5` |
  | `toggle` | a switch | `default` (true or false; off without one) | `true` or `false` |
  | `address` | a text field for a URL or `host:port`, with a Test button when the runtime module reaches it as a `local` device | none | the address |

  Only `text` can be `secret`. A choice, number or toggle the Owner leaves alone takes its `default`. A runtime module reads a `number` as a number and a `toggle` as a boolean in `ctx.settings`. A `local` device in the `runtime` block must name a `text` or `address` setting. The Test button calls `POST /api/v1/integrations/address-test`, which checks the address under the same rules as the module's requests, opens a connection to it, then asks the module's [`identify`](runtime-modules.md#checking-an-address) what answers, without saving anything.
- `apiKey` says the connection signs in with an API key (HAK-540): which secret setting holds it, and where to create one. See [Signing in with an API key](runtime-modules.md#signing-in-with-an-api-key).
- `household: true` sends the household's location and time zone, as set in Studio's Settings page, or null while unset.
- The module reads both from `ctx`. Haku restarts it when the household location or time zone changes.

A module may also give each resource an `order` so Studio's pickers list them in that order, such as bus stops nearest the household first.

| Code | Meaning |
| --- | --- |
| `INVALID_EXTENSION_CAPABILITY` (422) | A capability file is invalid or misnamed. `issues` names the file and field. |
| `INVALID_EXTENSION_ARTIFACT` (422) | A widget is invalid, including one that reads a capability that is neither standard nor the release's own. `issues` names the widget and field. |
| `EXTENSION_CAPABILITY_CONFLICT` (409) | Another extension already owns a capability name in this release. |
| `EXTENSION_CAPABILITY_IN_USE` (409) | The change would remove a capability that widgets or displays still use, or change it so that a widget imported in Studio can't read it. |
| `EXTENSION_LINK_UNSUPPORTED` (422) | The connection's kind can't be linked to an extension. |
| `RUNTIME_CONSENT_REQUIRED` (422) | The release runs code on the server, and the install, or an update that widens its permissions, didn't allow it. |
| `INVALID_CONNECTION_SETTINGS` (422) | A required setting is missing, or a value is too long, unknown or not storable. `issues` names each setting. |

## Owner API

Use the same-origin authenticated API. The OpenAPI document specifies request and response shapes. [OpenAPI](../proposals/server-v1/openapi.json)

| Method and path under `/api/v1/extensions` | Purpose |
| --- | --- |
| `GET /catalog` | Browse the official and community catalogs and the Owner's repositories, with each catalog's status. |
| `PUT /community` | Turn the community catalog on or off. Off also hides Discover's offer. |
| `GET /sources`, `POST /sources`, `DELETE /sources/{sourceId}` | List sources, add a verified public GitHub URL, or remove it from discovery. |
| `GET /catalog/release` | Inspect a repository's recommended, newest compatible, or explicitly versioned release. |
| `GET /catalog/summary` | Read what a repository's recommended or newest compatible release holds, for browsing. Kept for an hour. It has no commit or digest, so it can't be installed from. |
| `GET /installed`, `GET /installed/{packageId}` | Read the local installation and retained rollback metadata. |
| `POST /installed` | Install using the preview's repository, version, GitHub ID, commit and manifest digest. |
| `GET /installed/{packageId}/update` | Find and verify the update an installed extension should take, or `null` when it's current. An extension from a catalog follows that catalog's pinned version and stays put once it leaves it. Another follows its newest compatible release, stable unless the active one is a prerelease. Only a newer version is offered. |
| `GET /update-policy`, `PUT /update-policy` | Read or set the household rule for updates: `automatic` (the default) or `notify`. |
| `PUT /installed/{packageId}/update-policy` | Set one extension's own rule, or `null` to follow the household's. |
| `POST /installed/{packageId}/check` | Look for an update now, as the daily check does, and answer with the extension's update state. |
| `POST /installed/{packageId}/skips`, `DELETE /installed/{packageId}/skips/{version}` | Skip a version, so Haku doesn't install it on its own or offer it again, or allow it again. |
| `GET /installed/{packageId}/release?version=`, `PUT /installed/{packageId}/release` | Preview a specific release and apply it with the preview identifiers and expected active version. |
| `POST /installed/{packageId}/rollback` | Activate the retained local release using the expected active version. |
| `GET /developer-mode`, `PUT /developer-mode` | Read or set whether unpublished extensions can be installed from files. Off by default. |
| `POST /test-builds/check` | Check a `.haku` file with everything installing it would check, without storing anything. |
| `POST /test-builds` | Install the checked file, sent again with its manifest digest. |
| `GET /computers`, `DELETE /computers/{computerId}` | List the computers that may send builds, or remove one. |
| `POST /computers/lookup`, `POST /computers/approve` | Find the computer that shows a code, and let it in. |
| `GET /computers/{computerId}/build`, `POST /computers/{computerId}/build` | Check the build that waits for the Owner, and install it. |
| `POST /computers`, `GET /computers/current`, `POST /computers/current/builds`, `POST /computers/current/stop` | The computer's side: ask for a code, read how the extension runs, send a build, end the session. |
| `GET /installed/{packageId}/impact` | See attached connections and affected published displays. |
| `GET /installed/{packageId}/removal`, `DELETE /installed/{packageId}` | See what removing the extension takes with it, or remove it with all of that. |

The package lifecycle validates all artifacts before staging. Activation republishes the displays that use a changed widget. Haku first drops placed values the new version refuses: a setting value it no longer accepts (such as text where a list is now declared), so the widget uses that setting's default, and a binding to an input it no longer declares, from the published display and its draft. A display that still can't take the new version, for example because it places the widget at a size the release no longer offers or a binding no longer fits, keeps its published revision, which pins the version it was published with. The update still applies; the response lists those displays in `heldDisplayIds` and Studio's notifications say why, until the display is fixed and published again (HAK-463). That holds only while the runtime module, its declaration and the capabilities stay the same: an update that changes them can't leave a display on old widgets reading new code, so it's refused with `EXTENSION_UPDATE_BLOCKED` (409, the displays in `affectedDisplayIds`) and the current release stays (HAK-512), unless the Owner agrees to what it takes away. One that would make a display larger than Haku can send to it is refused with `EXTENSION_DISPLAY_TOO_LARGE` instead, as Haku can't tell which widget should go (HAK-709). A display may hold 8 MiB, counting every report at the longest its schema allows, so keep `maxItems` and `maxLength` close to what a widget shows. `GET /extensions/installed/{packageId}/update-impact?version=` answers which widgets would leave which displays, and which displays show photos the release can't bring up to date. Studio lists them in the update dialog, and sends `allowRemoval: true` with the update (HAK-659). Those widgets then leave the published display and its draft, as do widgets the release no longer has, and rolling back doesn't return them. A broken widget from elsewhere on the same display keeps what it was published with. An automatic update never takes anything away: it waits for the Owner. Rollback still holds displays, so it always works. A failed update preserves the active release and the rollback release. An extension keeps one locally activatable rollback version. Installed metadata, the active widget definitions, running connections, and local rollback work during a GitHub outage. Use the extension lifecycle for its managed widgets.

Removing an extension removes what uses it, in one transaction (HAK-643): its widgets leave every published display and draft, and its connections are retired with their settings and sign-ins. A widget from elsewhere loses only the resources those connections gave it. It goes too when an input it needs is left with none, or when it shows their photos. A page or display background with their photos is cleared. A widget that follows the household stays and moves on to the household's next default. Studio lists the displays and connections before the Owner confirms, and it can't be undone. Removal is still refused with `EXTENSION_CAPABILITY_IN_USE` while an active widget from elsewhere is written for a capability only this extension defines.

## Test builds

A test build is an unpublished extension installed from a file (HAK-600). `haku pack` writes the file, and the Owner uploads it under Extensions › Sources once **Developer mode** is on there. The file is gzipped JSON, `{ "formatVersion": 1, "files": { "haku-extension.json": "…" } }`, with every file the manifest lists by its path, as text or, for the icon, base64. It gets the same checks as a published release, may be at most 6 MB packed and unpacked, and must hold exactly the files its manifest lists. An id that starts with `haku.` is refused.

- **It can change without a new version.** Haku stores a test build under its version and digest. Its widget versions reserve nothing, and a capability only test builds have had may change its schema. Both become final with the published release that brings them. A capability a published release already defined can't change, in a test build either.
- **It replaces the installed version at once**, on every display. A build that a published display can't take is refused with `EXTENSION_UPDATE_BLOCKED`, as earlier test builds aren't kept for a display to stay on.
- **Only a change to the code restarts a connection.** Replacing a test build with one whose module, `runtime`, `connection` and capabilities are the same leaves its connections running.
- **What the Owner chose comes back.** When a build no longer has a widget's setting or input, its value is set aside. It returns, on displays and in their drafts, with a later build or the published version that has it again. Installing a published version, or going back to one, ends this.
- **It takes one place in a display's history**, however many builds follow each other.
- **The first one asks for all its permissions**, even when a published version had them, and later ones only for what they add. What was allowed ends with the test builds: the published version runs with what the Owner allowed before them.
- **Going back** (`POST /installed/{packageId}/rollback`) returns to the published version it replaced, however many test builds followed, with the data its module had stored before the first.
- **Haku never updates one.** `GET /installed/{packageId}/update` answers with the published version to take instead, older or newer, or `null` when the repository has none.

Turning Developer mode off refuses new files and leaves installed test builds running.

### Builds from a computer

A developer's computer can send each build itself (HAK-619). It asks with its name and the extension's id, title and repository, and gets a token and a short code. The code lasts 10 minutes. Once the Owner approves the code, the token goes in `Authorization: Bearer`.

- **It reaches one extension.** The token sends that extension's builds and reads its connections' status, log and refused requests. It can't allow access, read settings or keys, or change displays. Haku stores only its digest.
- **The first build waits for the Owner**, and so does one that needs access they haven't allowed. The build before it keeps running. Haku keeps only the newest waiting build, in memory, so a restart drops it and the next save sends it again. Later builds install at once.
- **A session is live** while the computer reads its status, and ends 15 seconds after it stops. Activity has one line for the start and one for the end, and none for the builds between. The last build stays installed.
- **Access ends** when the Owner removes the computer, or after 30 days without use. While Developer mode is off, nothing is accepted.

A report Haku refuses is logged with its reason, such as `Report refused: example.buses.arrivals.v1 for stop at count: …`, once for each reason until the module starts again. The Owner sees the same log on the connection's page.

| Code | Meaning |
| --- | --- |
| `DEVELOPER_MODE_OFF` (409) | Developer mode is off. |
| `INVALID_EXTENSION_FILE` (422) | It isn't a file `haku pack` wrote, or it holds more or less than its manifest lists. |
| `EXTENSION_ID_RESERVED` (422) | The id starts with `haku.`, which only extensions that come with Haku use. |
| `EXTENSION_SOURCE_CONFLICT` (409) | The extension is installed from another repository than the file names. |
| `COMPUTER_NOT_CONNECTED` (401) | The computer's token isn't approved, was removed, or went unused for 30 days. |
| `COMPUTER_EXTENSION_CHANGED` (409) | The build's id or repository isn't the one the Owner approved. |
| `TOO_MANY_COMPUTERS` (409) | 32 computers are connected already. |

## Automatic updates

Haku checks each installed extension for updates once a day, about a day apart for each, and once soon after it starts. The update it looks for is the same one `GET /installed/{packageId}/update` offers. `GET /installed` returns each extension's `update` state: the rule in effect, when it last checked, the update it found and whether it waits, skipped versions, and the last automatic change. The rule in effect is the extension's own, else, for an extension from the official catalog, the household's; one from the community catalog or the Owner's own repositories defaults to **Notify me** (HAK-514, decided 22 December 2026). [Plan: Linear doc 13](https://linear.app/haku-displays/document/13-automatic-extension-updates-direction-8386cb148162)

Under **Update automatically**, an update applies on its own only when all of these hold:

- It's a patch release: the same major and minor version (for a `0.x` version, a new third number). Feature releases wait for now (HAK-514).
- It asks for nothing new: no runtime permission widening (see [extension code](runtime-modules.md)).
- It doesn't add a required setting, or remove or retype one.
- Its tag still points at the commit, and its manifest has the digest, that Haku saw when it found the update; for an extension from a catalog, they also match its pin.
- Haku found it at least 24 hours ago, and it isn't a skipped version.

It applies between 3 and 5 AM in the household's time zone (the server's when none is set), one extension at a time; a server that was off then waits for the next night. An update that misses any rule waits for the Owner with a reason (`major`, `minor` for a feature release, `permissions`, `settings`, `releaseChanged`, `releaseRemoved` for a release deleted after Haku found it, or `refused` when activation itself failed), and Studio's notifications say why. Under **Notify me**, every update waits.

For an hour after an automatic update, Haku watches the extension's connections. If every connection of the extension that worked before is offline, incompatible or rejecting its credentials 10 minutes after the switch, while the server's other integrations still work (so it isn't the network), Haku rolls back, skips that version and tells the Owner. It also rolls back when any of those connections, still connected, shows the new code is wrong: a resource a published display binds disappeared, it dropped more than 10 reports that don't match their capability, or its module ran out of its CPU or time budget 5 times (HAK-515). Displays that couldn't take the new widgets no longer happen for code changes, which are refused instead (HAK-512). Rolling back by hand skips the version rolled back from as well; allow it again from the extension's page. Each automatic change is in Activity under the System actor. `HAKU_EXTENSION_AUTO_UPDATES=off` stops every automatic update while checks and notifications go on.

For authors: treat a published tag as permanent. Moving it, or rewriting its manifest, stops automatic updates until the Owner looks. Use semantic versions: a change that needs the Owner's attention belongs in a new major version (or a new minor version while you're on `0.x`). A rollback runs the previous release's code against the storage the newer one left, so keep a module's stored data readable by the release before it.

A daily check costs a few GitHub API calls for each extension. With many extensions on an anonymous network, some checks wait for GitHub's limit to reset; Studio then suggests connecting a GitHub account.

## Reading a JSON endpoint

Earlier releases could ship a declarative read-only HTTP JSON connector. It was retired in favour of [extension code](runtime-modules.md) (HAK-235): a module of about 20 lines reads the same endpoint, and can also send a token in any header, follow paging, combine answers and report any capability. Haku refuses a release whose manifest still has `connector` as an invalid manifest. Upgrading retires any JSON connection, as it retired calendar sets: its resources show as unavailable on displays until the Owner adds the extension's module, or another integration, in its place.

The [sample storage metrics extension](../../examples/sample-metrics/README.md) is the worked example. Its module reads a list of volumes from an address the Owner types, sends the token only to that address, and reports each volume's free space in GiB. The [sample temperature readout](../../examples/sample-temperature/README.md) reads a single value.
