# ADR-009 · MVP display setup, publication, and control

**Status:** Accepted. Amended on 18 December 2026: device-first pairing replaces per-display launch URLs and pairing links.

## Context

The MVP should prove that an owner can configure a dedicated browser display and use it for both live information and real device control. A paired display should remain useful through a disruption.

## Decision

- **First integration.** Use Home Assistant for live status and control of one real light.
- **Launch and pairing.** ~~Each display has a permanent launch URL. Studio adds a one-time pairing code to that URL and can present it as a QR code.~~ **Amended 18 December 2026** (HAK-404, [plan](https://linear.app/haku-displays/document/01-add-a-display-from-its-screen-and-the-studio-notification-tray-plan-fcb74a5eb3b4)): every kiosk opens the same address, `/display`, set once as its auto-start URL. A browser that isn't paired shows a short code and a QR code. The Owner adds it in Studio by that code, as a new display or onto an existing one, and only the browser that asked can collect the pairing. The pairing cookie, not the address, says which display a browser is. A replacement browser opens `/display` and is added onto the existing display, which ends the old pairing.
- **Publication.** Studio publishes the display's pages, page order, and Home selection together as one update.
- **Offline recovery.** A previously paired browser can reopen and navigate its last published pages while Haku is offline, including after a browser restart.
- **Light permission.** The owner explicitly enables control for a specific widget instance on a specific display and for that instance's bound light. Binding the instance to a different light requires a new grant.

## Alternatives and consequences

A read-only dashboard would verify presentation and live data but leave the device action path untested. Separate page publications would complicate changes that modify navigation and Home together. An offline screen would discard otherwise usable pages during an outage. Display-wide or implicit control permissions would allow more than the owner selected.

A complete publish operation needs to validate navigation and layouts together. Offline recovery requires the display to retain enough of its app and last published configuration to start again without the server. Device commands still pass through server authorization against the instance's current binding.

[ADR-012](ADR-012-mvp-display-contract.md) records revision sync, cached values, command feedback, and revocation. [ADR-013](ADR-013-mvp-widget-format-and-identity.md) records pairing lifetime and owner sign-in.

See the [display system](../architecture/display-system.md), [integration system](../architecture/integration-system.md), [security model](../architecture/security-model.md), and [action contract](../sdk/actions-and-permissions.md).
