# ADR-018 · Integration-level write permission for published widgets

**Status** · Superseded by [ADR-025](ADR-025-server-wide-resources.md) on 28 November 2026. Accepted on 23 November 2026. Implementation is tracked in [HAK-86](https://linear.app/haku-displays/issue/HAK-86/authorize-published-widget-controls-at-the-integration-level).

## Context

[ADR-015](ADR-015-v1-household-authority.md) and the v1 security model require the Owner to approve an exact control for each published display, widget input, resource, action, and Space share. Editors can publish layouts in assigned Spaces, but adding, copying, or rebinding a control widget creates another Owner approval step.

## Decision

The Owner sets **Allow device control** on each configured integration connection. The setting starts off. Turning it on permits Haku-supported write actions on resources that the Owner shares with a Space. Share configuration remains Owner-only. Editors can bind shared resources and publish controls in assigned Spaces. The Owner manages integrations, pairings, and installed widget packages.

Publishing a valid control widget enables its supported action automatically on a paired display when the integration permits writes and the resource has fresh eligible state. The same rule applies to copies and rebinds. A read-only connection can still supply state to a published widget. Studio shows why the control is disabled. Changing the integration setting refreshes eligibility for current publications without requiring a republish.

The server derives availability and resolves the target from the active published revision. Check the current pairing, revision, binding, Space share, integration policy and provider generation, typed action capability, and eligible state at command acceptance and before dispatch. Disabling writes or removing a share blocks any command that has yet to dispatch. Keep provider-reported state authoritative and keep controls disabled when offline or waiting for fresh state.

## Consequences and rollout

Any Editor assigned to a Space can expose a supported action for a shared resource from a write-enabled connection. Anyone using that paired display can operate a published control. Studio explains this when the Owner enables writes or shares a resource. Integration-level permission replaces exact widget control grants for v1.

Upgrade existing connections with writes off. Before enabling them, show the Owner which already-published controls would become eligible. A previous widget approval never becomes an integration-wide permission automatically. Restored installations also begin with writes off.

Ship the v1 policy, forward migration, API and runtime contracts, reference clients, audit and recovery changes together. Update the server security and realtime specifications, OpenAPI, SDK action documentation, and operations guide at implementation. Verify Editor publication, copy and rebind, Space isolation, read-only behavior, changes without republishing, and revocation with queued commands. The production Studio and Display Runtime exercise the same policy in [HAK-84](https://linear.app/haku-displays/issue/HAK-84/deliver-the-first-studio-to-display-flow).
