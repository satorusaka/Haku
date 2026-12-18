# Studio inspector: list and icon settings refinement — plan

**Status:** Implemented. Kept as a record; don't execute it again.

> **For agentic workers:** use superpowers:executing-plans (or subagent-driven-development). Steps use `- [ ]` checkboxes.

**Goal:** Make the widget inspector's list settings (e.g. Climate *Modes*) and option-icon settings (*Fan icons*, *Mode icons*, *Swing … icons*) easier to scan and edit. This plan covers the three designs agreed in the thread on 6 Dec 2026:

- **E: list settings as two cards.** A *Shown* card holds the ordered items and a *Hidden* card holds the rest. Every row that can move has its drag handle on the left, and you can drag between the cards. The row's action is always on the right: **−** hides, **+** shows, and ⃠ marks an item the unit doesn't support. The checkbox, eye and up/down chevrons are all removed.
- **G: collapsible sections.** Every list-type setting gets a chevron header with a short summary. List settings start open. Icon settings start closed.
- **H: icon settings in a card,** with a compact, borderless picker that shows only the icon (or an empty slot) and ↕.
- **Also: readable fallback labels.** When the device reports no label, raw keys like `fan_only` show as "Fan only".

Mocks: `/mnt/project-files/mocks/modes-list-two-cards.png` (E), `/mnt/project-files/mocks/icon-sections.png` (G, H).

**Spec:** this changes behaviour fixed by ADR-035 §Studio ("`list` is an ordered checklist…") and ADR-036 §Studio ("An option without a label keeps its own name"). Task 0 amends both ADRs, and the owner accepts the amendments.

**Tech stack:** React 19, Base UI 1.9.0 (Collapsible, Combobox), dnd-kit core 6.3.1 / sortable 10.0.0, vitest, Playwright (`npm run test:visual -w @haku/studio-web`).

## Files

| File | Change |
|---|---|
| `docs/decisions/ADR-035-declared-settings.md` | Amend the Studio `list` bullet |
| `docs/decisions/ADR-036-device-parts-and-option-icons.md` | Amend the label fallback line |
| `apps/studio-web/src/components/ui/collapsible.tsx` | **New**: coss/Base UI Collapsible wrapper |
| `apps/studio-web/src/features/editor/settings/setting-section.tsx` | **New**: collapsible header (chevron, label, summary) |
| `apps/studio-web/src/features/editor/settings/list-setting.tsx` | Two-card rewrite |
| `apps/studio-web/src/features/editor/settings/option-icons.tsx` | Card layout, section summary |
| `apps/studio-web/src/features/editor/settings/setting-field.tsx` | `IconPicker` compact variant; `optionLabel` fallback |
| `apps/studio-web/src/features/editor/widget-inspector.tsx` | Keep open/closed state per setting |
| `*.spec.tsx` beside each, `visual/editor-list-settings.visual.ts`, `visual/editor-option-icons.visual.ts` | Tests |

## Global constraints

- Work on branch `claude/project-thread-3fcwbg`, based on `origin/main`. Open a PR only after Jimmy says to.
- Studio interface icons come from Hugeicons (`@hugeicons/core-free-icons` via `StudioIcon`). The mode icons are drawn with `HakuIcon` and don't change.
- The editor starts at 1024 CSS px. Follow the existing visual specs: skip `phone-390` and use 1024×768 on `tablet-768`.
- Refresh baselines only for screenshots this change alters: `option-icons-*` and any inspector shot that includes Settings. List them in the PR.
- Icon names in this plan (`MinusSignCircleIcon`, `AddCircleIcon`, `ArrowRight01Icon`) are unverified against the installed `@hugeicons/core-free-icons`; check before use.
- Every row keeps a 32 px hit area on narrow screens and 28 px on wider ones (`icon-sm`), so targets don't shrink.

## Task 0: ADR amendments (owner accepts)

- [ ] ADR-035 §Studio: replace the `list` bullet with this text. "`list` is drawn as two cards, Shown and Hidden. Shown holds the chosen items in order, each with a drag handle on the left (reorder by dragging, or with ↑/↓ on the focused handle) and a Hide button on the right. Hidden holds the rest in the device's order, each with a handle and a Show button. Items can be dragged between the cards. Once `max` items are shown, Show is disabled and a drop into Shown is refused. An item the unit does not offer has no handle and shows a ‘Not offered by this unit’ mark in place of the action. A ‘n of max’ count heads Shown."
- [ ] ADR-036 §Studio: replace "An option without a label keeps its own name" with "An option without a label shows its own name made readable (`fan_only` → ‘Fan only’); saved values stay keyed by the original name."
- [ ] Add an *Amended 2026-12-06* note to each ADR's status line.

## Task 1: Readable fallback labels

- [ ] In `setting-field.tsx`, add `optionLabel(labels: Map<string,string>, value: string)`. It returns the reported label when there is one. Otherwise it replaces `_` and `-` with spaces, lowercases the text and capitalises the first letter, and keeps tokens like `3d` → `3D`.
- [ ] Use it in `list-setting.tsx` (the `available` labels) and `option-icons.tsx` (the `label`).
- [ ] Tests: `fan_only` → "Fan only", `up_down_auto` → "Up down auto", `3d_auto` → "3D auto", and a reported label wins. Saved values still use the original keys (extend the existing "uses reported names… keeps saved … keyed by the original values" specs).

## Task 2: Collapsible section

- [ ] Add `components/ui/collapsible.tsx`. It wraps Base UI `Collapsible.Root/Trigger/Panel` in the coss style, with a 200 ms height transition that respects `prefers-reduced-motion`.
- [ ] Add `SettingSection({ labelId, label, summary, open, onOpenChange, children })`. The header is one button that spans the row (`aria-expanded`, `aria-controls`). It holds a chevron (`ArrowRight01Icon` rotating to down), the label in `fieldLabel` style, and the summary in mono secondary text, right-aligned. The panel keeps `role="group" aria-labelledby={labelId}`, so the existing group names still work.
- [ ] `widget-inspector.tsx` keeps a `Record<settingKey, boolean>` of open sections for the session. The defaults are `list` open and `optionIcons` closed. The state survives switching between widgets of the same type, and it isn't saved to the server.
- [ ] Summaries:
  - list: "n of max"
  - optionIcons: "k of n set" when there are picks, "Defaults" when there are none, and nothing while unbound or waiting
- [ ] Tests: the defaults, toggling, the summary text, and that the closed panel is out of the tab order.

## Task 3: List setting as two cards (E)

Data model: unchanged. The value is still the ordered array of shown items, or `null` to follow the device.

- [ ] **Layout.** The Shown card holds the ticked rows in order. The Hidden card is headed "Hidden" and holds the unticked rows in `available` order. Each card is `rounded-lg border bg-haku-surface divide-y` with 40 px rows. The "Following the device", "Follow the device" and "Waiting…/Choose a resource first" lines stay above the cards as they are.
- [ ] **Row anatomy.** From left to right: handle (`DragDropVerticalIcon`, a focusable button named "Reorder {label}"), item icon, label, then the trailing slot. The trailing slot is exactly one of:
  - Shown, offered: **−** button "Hide {label}" (Hugeicons `MinusSignCircleIcon`). Disabled with the tooltip "Keep at least {min}" at `min`.
  - Hidden, offered: **+** button "Show {label}" (`AddCircleIcon`). Disabled with the tooltip "Up to {max}. Hide one first." at `max`. The row stays draggable, but a drop into a full Shown card is refused (see below).
  - Not offered by this unit: ⃠ `NoteIcon` (as today) and no handle. If such an item is in Shown, its − is still available to hide it, placed before the ⃠.
  - No longer offered (unknown, saved): an `AlertCircleIcon` note plus a **Remove** button, as today, in Shown.
- [ ] **Hidden rows** use secondary text and the dimmed icon. Shown rows use primary text.
- [ ] **Drag between cards.** Use one `DndContext` with two `SortableContext`s (ids `shown`, `hidden`), and use `onDragOver` to move the active item across containers. On drop:
  - into Shown at index i: insert at i (refused, and snaps back, when at `max`)
  - into Hidden: remove from the value. The row lands at its `available` position, because Hidden has no order of its own.
  - within Shown: `arrayMove`, as today
  - The handle shows `cursor-not-allowed` over a full Shown card while dragging. Check this in the browser.
- [ ] **Empty states.** An empty Hidden card shows a dashed drop zone, "Drag here to hide". An empty Shown card (only possible when `default !== null`) shows "Nothing shown". Both stay valid drop targets.
- [ ] **Keyboard.** ↑/↓ on a focused Shown handle moves the row by one, using the `page-cards.tsx` pattern (`onKeyDown`, `preventDefault`). After **−** or **+**, focus goes to the same item's new action button in the other card. If that button is disabled, focus goes to its handle. Announce "{label} moved to position p of n.", "{label} hidden." or "{label} shown." through the existing `role="status"`.
- [ ] Update dnd-kit's `screenReaderInstructions` to "Press the up or down arrow key to move the item, or drag it. Use Hide and Show to move it between Shown and Hidden."
- [ ] Remove `Checkbox`, the chevron buttons and their focus juggling, and `ArrowUp01Icon`/`ArrowDown01Icon` imports.
- [ ] **Unit tests:** rewrite the chevron and checkbox specs in `list-setting.spec.tsx` as Hide/Show/arrow-key specs. Keep every behavioural spec (order, max, min, follow, unknown, offeredBy, from-input labels), changing only how each is driven.
- [ ] **Visual spec** (`editor-list-settings.visual.ts`): replace the `checkbox` and `chevron` helpers with `show`, `hide` and `handle` helpers. Add pointer drags Shown→Hidden, Hidden→Shown, a refused drop at max, and a focus check after −/+.

## Task 4: Icon settings in a card (H)

- [ ] Add a `variant: "field" | "compact"` prop to `IconPicker` (default `"field"`, so the single `icon` setting is unchanged). The compact variant uses a borderless trigger button (`ghost`, `h-7`). It shows the picked icon, or the dimmed default icon with "Default", or a 16 px dashed empty slot, followed by a ↕ glyph. Its accessible name is "{label} icon", and its description is "Default icon: …" as today. Clicking opens the same `ComboboxPopup`, with the search input moved into the popup's header. **Check first** that Base UI 1.9 Combobox supports an input inside the popup with an external trigger. If it doesn't, keep the input as the trigger but style it borderless with a fixed `w-24`.
- [ ] The clear action for a pick moves into the popup as the first item, "Use default". The inline × goes, because there's no room for it in the compact trigger.
- [ ] `option-icons.tsx`: the rows go into the same card style as Task 3, with the label on the left and the compact picker on the right, in 40 px rows.
- [ ] Tests: the existing option-icons specs drive the compact trigger. Add a spec for clearing with "Use default". Refresh the `option-icons-*` baselines.

## Task 5: Verify

- [ ] `npm run typecheck -w @haku/studio-web`, `npm test -w @haku/studio-web`, then `npm run test:visual -w @haku/studio-web -- --trace off` for `editor-list-settings`, `editor-option-icons` and `editor-inspector`.
- [ ] Take light and dark screenshots of the Climate inspector at 1440 and 1024 for the PR.
- [ ] Do a manual pass with VoiceOver or NVDA on the two-card list, if one is available. Otherwise review the axe tree in Playwright.

## Open questions for review

1. Should section open/closed state persist across reloads (localStorage), or only for the session? The plan says session only.
2. Should the "Hidden" header carry a count ("Hidden · 2")? The mock doesn't have one. It would be cheap to add.
3. The task list is the order to build in. Should Tasks 1 and 2 ship as their own PR first, since they're small and independent of E?
