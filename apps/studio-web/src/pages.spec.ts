import { expect, it } from "vitest"
import { pageAt, studioPages } from "./pages"

it("finds the page behind an address", () => {
  expect(pageAt("/displays/add")?.id).toBe("displays")
  expect(pageAt("/displays/0f8e2c1a")?.id).toBe("display")
  expect(pageAt("/integrations/new")?.id).toBe("add-integration")
  expect(pageAt("/integrations/abc/replace")?.id).toBe("replace-integration")
  expect(pageAt("/extensions/updates")?.id).toBe("updates")
  expect(pageAt("/extensions/kai-lab/haku-extras")?.id).toBe("extension")
})

it("leaves the editor and unknown addresses outside the shell", () => {
  expect(pageAt("/displays/0f8e2c1a/editor")).toBeUndefined()
  expect(pageAt("/nowhere")).toBeUndefined()
})

it("keeps page ids unique", () => {
  expect(new Set(studioPages.map(page => page.id)).size).toBe(studioPages.length)
})
