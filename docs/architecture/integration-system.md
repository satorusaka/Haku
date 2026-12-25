# Integration system

**Preferred direction.** An integration adapter normalizes data from an external service, receives events, and executes authorized actions. Each installation can configure multiple instances of the same adapter. An instance exposes resources such as individual lights, with typed capabilities for state fields, events, and supported actions.

For example, a light capability might expose an on/off state, optional brightness, availability, and typed toggle or set-brightness actions. A component instance binds to a configured light resource. The server resolves the binding and supplies normalized values. The presentation does not depend on a provider-specific API response or handle provider credentials.

An extension can offer photos for backgrounds independently of its widgets, such as the albums of an Immich server ([Photos](../sdk/runtime-modules.md#photos)). Integrations generally live at installation scope. Optional Spaces can help group or select resources and do not require exclusive integration ownership.

## First MVP integration

[ADR-009](../decisions/ADR-009-mvp-display-lifecycle.md) selects Home Assistant for live status and control of one real light. A Studio user binds a widget instance to a light resource from that installation. Haku consumes Home Assistant state so it can reflect changes made outside Haku. The server keeps provider credentials and authorizes the action using the [instance and resource grant](../sdk/actions-and-permissions.md).

A proposed first adapter uses Home Assistant's entity updates for initial and changing state, and explicit on or off actions for commands. The widget keeps Home Assistant's reported state separate from its requested state and command progress. The display follows the [MVP command feedback rules](../sdk/actions-and-permissions.md#mvp-command-feedback). The [Home Assistant WebSocket API](https://contributors.home-assistant.io/core/internals/websocket-api/) and [light action reference](https://www.home-assistant.io/integrations/light/#list-of-actions) describe the provider side. Credential setup, resource IDs, and state freshness rules still need design. The Home Assistant connection is separate from the [display connection](display-system.md#display-connection) even if both use WebSockets.

For the MVP, the proposed approach is to run the trusted Home Assistant adapter as a module inside the Haku process. Fastify handles browser traffic. Haku's application code checks permissions and calls the adapter through the integration contract. A later community adapter host can use the same contract across an isolation boundary. The host and packaging design remain open.

## Providers (current, P-HAK-19)

Each connection names its **provider kind**. Every connection the Owner makes is an `extension`: a sandboxed runtime module at `haku-runtime://<module>` ([ADR-041](../decisions/ADR-041-sandboxed-extension-code.md)), from an extension that ships with Haku, such as Home Assistant (`extensions/home-assistant`), or one the Owner installed. `apps/server/src/v1/modules/integrations/providers.ts` describes each kind once: where it runs, its address and sign-in, its capabilities and settings, what it serves (artwork, history, calendar ranges) and command spacing. Code outside the providers reads that description instead of checking a provider's name.

The other kind, `haku`, is Haku reporting on itself (HAK-607). The server makes one such connection when it starts. It runs in the server and serves `haku.status.v1`, `haku.integrations.v1`, `haku.displays.v1` and `haku.updates.v1`, one resource each, for the built-in Haku status, Integrations, Displays and Updates widgets. It goes through the same lifecycle and catalog as any provider, but the Integrations page, Overview, the connection limit and the integration API leave it out (`managedIntegrationSql`). It reads only while a published widget or Studio uses its resources. Like every resource ([ADR-025](../decisions/ADR-025-server-wide-resources.md)), its reports are server-wide: an Editor who can edit any Space can show the names of all integrations and displays, though never their addresses or credentials. A connection counts as down once it has been out of `ready` for a minute, timed from `integrations.not_ready_since`.

Every provider session reports in one event model (`provider-events.ts`): ready, catalog, resource changes, observations, baseline complete and command results, plus how the session ended. The lifecycle, catalog and observations read the same events whichever kind produced them.

### Hardware and services without an API

A new integration is an extension with a [runtime module](../sdk/runtime-modules.md). When something can't be reached over the network as it is, such as a USB sensor or a program with no API, run a small agent next to it that serves HTTP, WebSocket or MQTT on a LAN address, and read that agent from the module. The agent can be in any language and holds no Haku credential. The [sample temperature extension](../../examples/sample-temperature/README.md) has both halves. This replaced external WebSocket adapters, which Haku dialled over their own protocol until HAK-522 (21 December 2026).

Weather and Immich come with Haku, from `extensions/`. Immich offers photos (albums, people, tags, favourites, On this day and the whole library) through an API key that can read but not change them. It also has two widgets with the key's own account in numbers, Photo library and Photos by month (HAK-605). Those need `asset.statistics` on the key, and show storage with `server.storage` and the account's name with `user.read`. A key without them still works for photos.

Feeds comes with Haku too (HAK-615): up to 20 RSS or Atom links, each a resource, plus All feeds. It reads each feed about every 15 minutes, a few at a time, and asks only for changes when the site supports that. Its pictures may be on any website (`runtime.pictures`, HAK-614).

Jellyfin, calendar providers, Beszel, and Singapore transit data remain integration candidates.

See [actions and permissions](../sdk/actions-and-permissions.md), [backgrounds](visual-system.md), and [extension packaging](../sdk/extension-packaging.md).
