# Plan: Auto arrange unplaced widgets

Status: implemented. Approved by Jimmy, 11 Dec 2026, with the recommended answers (own page, other pages, new pages; current orientation; menu only).

Jimmy's ask: right-click the editor canvas, pick **Auto arrange**, and every unplaced widget moves onto a page. If the pages don't have room, Studio adds pages and puts the rest there.

## How it works today (main at ee6c19c)

- An unplaced widget still belongs to a page (`page.widgets`); it just has no placement in that orientation. Unplaced is **per orientation**: a widget can be placed in Portrait and unplaced in Landscape. Its spot on the canvas is draft-only `parking` state (ADR-019).
- The empty-canvas right-click menu is `canvasMenu` in `apps/studio-web/src/features/editor/workspace.tsx` (Add widget, Add page, Paste), with the canvas's zoom items after it.
- Placement rules are pure functions in `placement.ts`: `firstFree`, `moveWidgets`, `insertWidget`. Widgets **never shrink to fit**. Each page can have its own grid via page zoom (`pageProfile`).
- Limits: 32 pages, 100 widgets per display. "Add page" names new pages "Page N".
- The canvas bar shows an "N unplaced" badge for the current orientation.

## What Auto arrange does

1. **Menu item.** "Auto arrange" in the canvas menu after Paste, with a separator before it. It's disabled when nothing is unplaced in the current orientation, and hidden in read-only views. The label says how many: "Auto arrange 5 widgets".
2. **Scope: the orientation you're looking at.** It places the widgets that the "N unplaced" badge counts. The other orientation's layout isn't changed (see the rule in step 4).
3. **Placed widgets stay where they are.** Auto arrange only fills free space. It never moves or resizes a widget that is already placed.
4. **Where each widget goes, in this order:**
   1. Its own page, in the first free spot (top left first, as Add widget does).
   2. Other existing pages, in page order, starting with the page after its own.
   3. New pages, added at the end.

   A widget that is **placed in the other orientation** only tries its own page. Moving it to another page would take it off its page in the other orientation too, so if its own page has no room it stays unplaced and the summary says so.
5. **Size.** Each widget keeps the size it shows at in Unplaced (`unplacedSize`: the size it was parked with, else its default). It's never shrunk.
6. **Packing order.** Largest footprint first, then page order, so big widgets don't end up stranded after small ones fill the gaps. Widgets on the same page keep their relative order within a size.
7. **New pages.** Named like Add page ("Page 4", "Page 5", skipping names in use), at the display's own zoom, with an empty layout in every orientation the display uses. A new page is filled before the next is added. On a new page, a widget moved there also gets a spot in the other orientation (`moveWidgets` already does this), so the new page is complete in both.
8. **When it can't place everything.** A widget too big for an empty page at the display's zoom, or the 32-page limit, leaves the rest unplaced. Nothing is lost.
9. **One undo step.** The whole arrange is one commit, so Cmd+Z puts every widget back in Unplaced and removes the new pages.
10. **Result toast.** "Placed 7 widgets · added 2 pages", or a warning: "Placed 5 of 7 widgets. 2 don't fit on a page at this zoom." Then the canvas fits to show the pages that changed (reuse `revealPage` for the first new page).

## Build

**Pure function** in `placement.ts` (or a new `arrange.ts` beside it):

```ts
arrangeUnplaced(draft, orientation, sizeOf, newPageName): {
  draft: EditorDraft; placed: number; addedPages: string[]; left: { id: string; reason: "tooBig" | "pageLimit" | "ownPageFull" }[]
}
```

It collects unplaced widgets for the orientation, sorts them, and for each one tries candidate pages with `firstFree` against a running copy of each page's placements (as `moveToPage` does), adding a page with `addPage` when every candidate is full. It ends with a single `moveWidgets` call so parking, the other orientation and page membership follow the existing rules. Same-page placements go through the same call (`moveWidgets` handles both).

**Workspace.** A `canvasMenu` entry that calls it with `unplacedSize` from the catalog, `commit`s the result and shows the toast.

**Tests** (`placement.spec.ts` or `arrange.spec.ts`):
- fills its own page first, then later pages, then a new page
- never moves placed widgets, never shrinks
- adds as many pages as needed, named Page N without clashes
- a widget placed in the other orientation stays on its own page
- a page with its own zoom uses its own grid
- stops at 32 pages and reports what's left
- too-big widgets are reported, not dropped
- the result passes `placementIssue` and is one undo step

**Playwright check** on the editor fixture: right-click, Auto arrange, screenshot before and after, light and dark.

About a day. One PR. No contract, server or ADR change: it only produces placements the editor could already make by hand. I'd add one line to ADR-021's list of editor rules.

## Doesn't overlap

The multi-resource widgets work touches bindings, the inspector's resource picker and the calendar widget. This touches only the canvas menu and placement rules.

## Questions for Jimmy (recommended answers in bold)

1. **Where should widgets go?** **Own page, then other pages, then new pages** (above). Alternative: skip other existing pages and go straight to new pages, so existing pages are only touched for their own widgets.
2. **Both orientations at once?** **No, the one on screen**, matching the badge. Alternative: arrange Landscape and Portrait in one go.
3. **Also a button by the "N unplaced" badge?** **Menu only for now, as asked.** Alternative: the badge also becomes a button that runs Auto arrange, since that's where people notice unplaced widgets.
