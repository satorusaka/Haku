# Full Page composition

**Status:** Proposed. Sketch proposals of Full Page faces, Composed and Split are on Haku DS page "10 Proposal · Layout families" and Haku Flows page 06; open questions are in the [design direction](direction.md#open-questions).

Full Page is a proposed layout family. A **Page** is the navigable screen. A **Full Page layout** hosts a **Full Page component**, which can propose named complication slots. Use curated zones that retain contrast, scale, and legibility.

| Pattern | Typical composition |
| --- | --- |
| Editorial | Large centered clock or value, small context line, and a lower complication row |
| Gallery | Full-bleed media with quiet metadata and optional corner slots |
| Focus | Strong central subject, such as album art, with a supporting column or strip |
| Symmetric | Analog face or weather glyph framed by left and right slots |
| Bottom dock | Primary content above a restrained row of complications |
| Split narrative | A hero region and supporting detail with explicit responsibilities |

A slot proposal specifies a stable name, compatible semantic content, available space, line limit, and any safe area or contrast requirement. Example names include `top-inline`, `bottom-left`, and `bottom-right`. Studio can expose compatible choices through an overlay on the shared preview. Slot types, schema, and editing details remain open.

Assign ownership for primary imagery so the page background and the component composition can work together. For photo content, test crop on small and large displays, difficult light and dark images, and subjects near overlay regions. Use a scrim or local backing to protect readability. A static neutral treatment can substitute for unsupported blur or expensive motion.

Use an editorial clock with date and optional weather, agenda, or temperature complications as the first Full Page reference. It is a concept for testing the visual language. The [MVP development slice](../proposals/mvp-data-and-message-contracts.md#6-first-development-slice-and-acceptance-checks) begins with Grid and the light widget.
