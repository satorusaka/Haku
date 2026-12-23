# ADR-042 · One public widget contract for SDK v3

**Status** · Accepted by the project owner on 14 December 2026 (proposed 13 December for [HAK-185](https://linear.app/haku-displays/issue/HAK-185)). Applies to widget format 3 only. Format 2 and the accepted ADRs listed below stay in force for existing installations until a separately reviewed cutover.

**Numbering** · On 23 December 2026 widget versions restarted at 1 before the first release ([HAK-577](https://linear.app/haku-displays/issue/HAK-577)). What this record calls widget format 3 and SDK v3 is now widget format 1 and `haku-sdk/widgets`; nothing else in it changed.

## Context

The [audit](https://linear.app/haku-displays/issue/HAK-170) found package fields that survived validation without delivering the intended behaviour. For example, priority did not drive fitting and a chart could accept a calendar list. [Nine of 25 built-ins](https://linear.app/haku-displays/issue/HAK-180) reached special control or presentation paths. Reproducing those widgets independently requires separating capabilities, trusted interaction and visual composition.

## Decision

Adopt the [v3 UI contract and conformance vectors](../sdk/widgets/README.md). Authors deliver declarative data through one public grammar. Both clients use one validated plan and trusted renderer. The server owns binding resolution, publication and grants. Providers can constrain delivery and feedback. Authors can supply visual content for every semantic control without controlling its command channel.

Build in an isolated environment. The v3 reader rejects other formats. Existing installations and their data remain intact. Independently authored Readout, Light and Up Next packages establish the public path before the full primitive set is expanded.

### Effect on existing decisions

| Record | Scope of change |
| --- | --- |
| [031](ADR-031-widget-sdk-and-style-system.md) | Supersede v2 package and primitive definitions and its fixed font policy for v3. Retain data-only authoring, capability binding, explicit footprints, trust and cost controls. |
| [012](ADR-012-mvp-display-contract.md), [016](ADR-016-v1-extensions.md) | Amend revision support checks and widget artifact validation. Preserve atomic recovery and executable adapter isolation. |
| [023](ADR-023-display-clock-nodes.md), [030](ADR-030-display-settings.md) | Amend widget time access and saver artifact compatibility. Host time and settings remain authoritative. No M1 Full Page work. |
| [032](ADR-032-surface-controls-and-widget-finish.md), [033](ADR-033-generic-controls-and-basic-widgets.md), [038](ADR-038-inline-sliders-groove-and-bar.md) | Express appearances as compositions. Replace capability-name dispatch with registered action policy. Retain control feedback, gesture safeguards and the scaled layout touch amendment. Light is an authoring proof, independent of built-in catalog policy. |
| [035](ADR-035-declared-settings.md) | Amend wire references while retaining declared types, defaults and validation of instance overrides. |
| [025](ADR-025-server-wide-resources.md), [027](ADR-027-display-appearance.md), [028](ADR-028-display-zoom.md) | Preserve server authority, appearance modes and grid zoom. Resolve author palette roles within these modes. |
| [036](ADR-036-device-parts-and-option-icons.md), [037](ADR-037-split-icon-system.md), [039](ADR-039-more-drawer-system-drawn-rows.md) | Preserve device parts, icon boundaries and host-drawn system drawers. |
| [040](ADR-040-household-formats.md) | Remains proposed. Hosts supply resolved format values without requiring a household storage decision. |

## Alternatives and consequences

An additive v2 reader would preserve old packages at the cost of supporting conflicting behaviours across validation and two clients. The owner chose a clean redesign with no external migration requirement. Renderer extensions per widget would accelerate individual proofs while making those results inaccessible through ordinary authoring.

The clean break requires reauthoring packages and fixtures. It also requires a shared source of measurement evidence for known targets. Pending reliable evidence, affected targets remain preview-only. Historical SQL, v2 documentation and deployment configuration stay intact. The affected decision statuses below link to this record. Release and installation changes require separate review.
