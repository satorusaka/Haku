# ADR-019 · Display-level orientation

**Status** · Accepted on 23 November 2026. Partly supersedes [ADR-003](ADR-003-orientation-variants.md): which orientations exist becomes a display setting instead of a per-page choice.

## Context

[ADR-003](ADR-003-orientation-variants.md) keeps one orientation by default and lets the user enable a second layout variant on an individual page. A display that rotates or runs in portrait then shows some pages in their own portrait layout and others scaled from landscape. Owners and Editors have to track the setting page by page, and the display cannot guarantee a fitted layout for every page.

The display profile already records orientation and the grid for each orientation, and every page already stores placements per orientation against shared instance IDs. The data shape does not have to change.

## Decision

- **Orientations are a display setting.** The display profile lists the orientations the display supports: landscape only, portrait only, or both. The profile keeps one calibrated grid per enabled orientation.
- **Every page has a layout for every enabled orientation.** Pages no longer enable a variant on their own.
- **Enabling a second orientation generates draft layouts.** Studio generates a starting layout for each page from its existing one, keeping instances, settings, and bindings shared. Widgets that do not fit go to the work board. Generated layouts are drafts, like any other edit; one added by calibrating the display goes live at once ([ADR-028](ADR-028-display-zoom.md#calibration-goes-live)).
- **Unplaced widgets don't block publishing** (amended 27 December 2026, HAK-730). Every page still needs a layout for each enabled orientation, but a widget may be missing from it. A widget placed in no enabled orientation is on the work board: it stays in the draft and publishing leaves it out. A widget placed in only one of two orientations shows only in that one, and the publish review says so.
- **The editor switches the whole canvas.** A Landscape / Portrait control above the canvas shows all pages in the selected orientation. It replaces the per-page variant switch.
- **Unplaced widgets float on the canvas.** While editing, an unplaced widget can be parked anywhere on the canvas outside the page frames. Its canvas position is draft-only editor state and never reaches the display.
- **The display uses the layout that matches its viewport.** Without automatic reflow, as before.
- **Turning an orientation off keeps its layouts in the draft history** but removes them from the next published revision.

## Alternatives and consequences

Keeping per-page variants (ADR-003) gives the most control but leaves rotating displays with a mix of fitted and scaled pages. Automatic reflow was already ruled out because it changes arrangements. Requiring a layout for every page in every enabled orientation removes the scaled-fallback case and the per-page setting, at the cost of placing widgets for each orientation before the first portrait publication.

Server v1 publication validation must check each page against the display's enabled orientations rather than only the layouts a page happens to have. The page and profile shapes in the [MVP contracts](../proposals/mvp-data-and-message-contracts.md) and the v1 OpenAPI remain compatible. The draft needs a place to keep editor-only canvas positions for unplaced widgets. The [display system](../architecture/display-system.md) reflects this decision. Update the Studio editor and the Server v1 validation together at implementation.
