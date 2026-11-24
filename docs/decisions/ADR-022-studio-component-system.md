# ADR-022 · Studio component system

**Status:** Accepted by the project owner on 25 November 2026. Implementation follows review and merge of the transition documentation.

## Context

[ADR-017](ADR-017-production-frontend.md) selected the production React stack and prescribed Sketch-derived styling for Studio's generic components. The owner approved adopting Coss UI and concentrating Haku's design work on Studio workflows and the bespoke Display Runtime. Existing frontend work separates reusable application behavior from styling across a stack of Studio PRs and an Extensions PR.

## Decision

- Adopt [Coss UI](https://coss.com/ui) and its Base UI primitives for Studio. Copy components from the official registry as needed into one Studio collection. Keep upstream typography, neutral colours, surfaces, borders, radii, shadows, and interactive and semantic states by default. Compose product-specific patterns with those components. Use a small development gallery for the variants and states Haku actually uses.
- Keep the Haku shell and its exact deep-black dark token, the flush, square main canvas, edge-to-edge tables where applicable, compact status badges, and the display editor and authentication compositions. Use a dedicated Jade primary CTA variant. Keep the generic Coss primary, focus, selection and semantic roles independent of Jade. The [design direction](../design/direction.md#studio) defines the exceptions.
- Use Haku DS for retained Haku patterns and Haku Flows for layout, hierarchy, interactions and states. Generic Studio controls in Sketch serve as wireframes. Display Kit, Haku Theme and Haku Key continue to specify the bespoke Display Runtime and widget design.
- Scope the Studio theme and CSS to Studio UI. Keep Coss out of the Display Runtime and shared React widget renderer, including widgets previewed in Studio. Display Runtime may use Base UI directly for behavior where appropriate. The shared renderer owns widget presentation and consumes the same Display tokens in previews, fixtures and the kiosk.
- Keep React, TypeScript, Vite, Tailwind CSS, existing workspaces, Server v1 contracts and authorization, widget definitions, pairing and publication as specified by [ADR-017](ADR-017-production-frontend.md) and the accepted architecture. The editor canvas remains governed by [ADR-021](ADR-021-editor-canvas.md).

## Delivery and consequences

After this documentation merges, reconcile the open Studio and Extensions work before integrating it. Preserve working API calls, routes, layouts, tests and application behavior. Then establish the Coss foundation and have the owner approve the Integrations list, Display detail, Display editor and Authentication screens in both themes. Use the approved screens as the visual baseline for wider Studio rollout. The [handoff](../design/handoff/README.md#transition-sequence) describes the sequence and [visual validation](../design/validation.md#studio-visual-approval) defines the gate.

Display Runtime and the renderer can progress independently. ADR-017's existing functional, browser and physical kiosk release gates continue to apply. The [owner hold on pending sign-in and pairing checks](https://linear.app/haku-displays/issue/HAK-92/verify-pending-studio-sign-in-and-pairing-cases-against-server-v1) remains in effect until the owner lifts it.

Continuing to restyle generic controls from Sketch would keep two component libraries in sync. Using a common styled library across both clients would couple kiosk presentation to the admin app. Coss gives Studio a maintained starting point while Haku owns its adopted source and its product-specific design.
