# Integration system

**Preferred direction.** An integration adapter normalizes data from an external service, receives events, and executes authorized actions. Each installation can configure multiple instances of the same adapter. An instance exposes resources such as individual lights, with typed capabilities for state fields, events, and supported actions.

For example, a light capability might expose an on/off state, optional brightness, availability, and typed toggle or set-brightness actions. A component instance binds to a configured light resource. The server resolves the binding and supplies normalized values. The presentation does not depend on a provider-specific API response or handle provider credentials.

Adapters can also make background providers available independently of widgets. For example, an Immich adapter could expose album data and a slideshow provider for separate uses. Integrations generally live at installation scope. Optional Spaces can help group or select resources and do not require exclusive integration ownership.

Home Assistant, Jellyfin, Immich, weather and calendar providers, Beszel, and Singapore transit data are illustrative candidates. The first release list is open, along with the capability taxonomy, credential storage, resource IDs, polling and subscriptions, cache behavior, and Space binding defaults.

See [actions and permissions](../sdk/actions-and-permissions.md), [backgrounds](visual-system.md), and [extension packaging](../sdk/extension-packaging.md).
