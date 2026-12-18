import { v1PublicationIssues } from "@haku/contracts"
import { expect, it } from "vitest"
import { isFullPageWidget, placementSizes, presentedInput } from "./catalog"
import { addCoverPage, addFullPage, removePage } from "./model"
import { findPlacement, insertWidget, removeWidgets, unplacedWidgets } from "./placement"
import { editorSample, sampleCatalog } from "./sample"

const clock = [...sampleCatalog.values()].find(entry => entry.key === "haku.now-playing")!
const widget = { id: "00000000-0000-4000-8000-0000000004a0", definitionId: clock.id, bindings: {}, settings: {} }

it("adds a Full Page widget as a page of its own that publishes", () => {
  expect(isFullPageWidget(clock)).toBe(true)
  expect(placementSizes(clock)).toEqual([{ cols: 0, rows: 0 }])
  const draft = editorSample()
  const configuration = addFullPage(draft.configuration, "clock", "Clock", widget)
  const page = configuration.pages.find(item => item.id === "clock")!
  expect(page.fullPage).toEqual({ instanceId: widget.id })
  expect(findPlacement(page, "landscape", widget.id)).toEqual({ instanceId: widget.id, col: 0, row: 0, cols: 0, rows: 0 })
  expect(unplacedWidgets(page, "landscape")).toEqual([])
  expect(v1PublicationIssues(configuration, true)).toEqual([])
})

it("keeps other widgets off a Full Page page and deletes it with its widget", () => {
  const draft = editorSample()
  const withPage = { ...draft, configuration: addFullPage(draft.configuration, "clock", "Clock", widget) }
  const other = { ...widget, id: "00000000-0000-4000-8000-0000000004a1" }
  expect(insertWidget(withPage, "clock", other, [{ cols: 2, rows: 2 }])).toBe(withPage)
  // The page and its widget are one thing: removing the widget deletes the page.
  const without = removeWidgets(withPage, [widget.id]).configuration
  expect(without.pages.some(item => item.id === "clock")).toBe(false)
  expect(without.pageOrder).not.toContain("clock")
  // Except the display's last page, which stays as an empty grid page.
  const alone = { ...withPage, configuration: { ...withPage.configuration, pages: withPage.configuration.pages.filter(item => item.id === "clock"),
    pageOrder: ["clock"], homePageId: "clock" } }
  const emptied = removeWidgets(alone, [widget.id]).configuration.pages.find(item => item.id === "clock")!
  expect(emptied.fullPage).toBeUndefined()
  expect(emptied.widgets).toEqual([])
  // Removing the page takes its widget with it rather than moving it to another page.
  const removed = removePage(withPage, "clock")
  expect(removed.configuration.pages.some(page => page.widgets.some(item => item.id === widget.id))).toBe(false)
})

it("adds a cover page outside the page order, one per event kind, with its player filled by the event", () => {
  const nowPlaying = [...sampleCatalog.values()].find(entry => entry.key === "haku.now-playing")!
  const cover = (id: string) => ({ id, definitionId: nowPlaying.id, bindings: {}, settings: {} })
  const draft = editorSample()
  const once = addCoverPage(draft.configuration, "cover-a", "media.playing", cover("00000000-0000-4000-8000-0000000004b0"))
  const twice = addCoverPage(once, "cover-b", "media.playing", cover("00000000-0000-4000-8000-0000000004b1"))
  expect(twice.pageOrder).toEqual(draft.configuration.pageOrder)
  expect(twice.homePageId).toBe(draft.configuration.homePageId)
  const covers = twice.pages.filter(page => page.cover)
  expect(covers.map(page => page.id)).toEqual(["cover-b"])
  expect(presentedInput(covers[0], covers[0]!.widgets[0]!, nowPlaying)).toBe("player")
  expect(v1PublicationIssues(twice)).toEqual([])
  expect(removePage({ configuration: twice, parking: [] }, "cover-b").configuration.pages.some(page => page.cover)).toBe(false)
})
