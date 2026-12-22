# ADR-013 · MVP widget format and identity

**Status:** Accepted

## Context

The first light widget needs a small presentation vocabulary that Studio preview and the display can share. Studio needs an owner identity for publishing and granting control. The browser display needs its own durable pairing so ordinary restarts do not interrupt use.

## Decision

- Built-in widgets compose a small set of Haku primitives in a versioned declarative format. The first light widget needs a label, a reported state indicator, and an on/off control. The instance binds the definition to a light.
- A paired browser stays paired across restarts until the owner revokes or replaces it. Replacement preserves the logical display and its published configuration.
- A fresh installation creates its first local owner through a one-time setup code from the server console, typed or carried by the logged setup link.
- The MVP also supports OpenID Connect. The local owner can explicitly link an external identity to the same Haku account. Local sign-in remains available independently of the provider.

## Consequences

A small composition model lets additional widgets reuse the first primitives. The exact schema, renderer limits, and broader SDK remain implementation and design work. Haku keeps the display record separate from the browser session so the owner can replace the browser without losing its pages. Both owner sign-in methods result in the same Haku permissions.

See the [presentation specification](../sdk/presentation.md#built-in-mvp-widgets), [display setup](../architecture/display-system.md#mvp-setup-and-publication), and [security model](../architecture/security-model.md#mvp-owner-setup-and-sign-in).
