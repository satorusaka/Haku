import { expect, test } from "@playwright/test"
import { mockStudio, studioPaths } from "./mock-studio"

// HAK-728: the editor opens on the whole Home page, wherever it is in the page order, and its placeholders already show it there.
for (const [name, widthCssPx, heightCssPx] of [["wide", 1920, 1080], ["tall", 800, 1280], ["small", 480, 320]] as const) {
  test(`the editor opens with Home fitted on a ${name} screen`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-1440", "The canvas needs a desktop window.")
    await mockStudio(page)
    const displayId = studioPaths.display.split("/")[1]!
    const pages = ["Weather", "Photos", "Home", "Lights"].map((title, index) => ({ id: `page-${index}`, name: title, background: null, widgets: [],
      layouts: { landscape: { type: "grid", placements: [] } } }))
    await page.route(`**/api/v1/displays/${displayId}/draft`, route => route.fulfill({ json: { version: 1, activeRevisionId: null, configuration: {
      formatVersion: 1, defaultOrientation: "landscape", pages, pageOrder: pages.map(item => item.id), homePageId: "page-2",
      profiles: { landscape: { cols: 10, rows: 6, widthCssPx, heightCssPx, paddingCssPx: 12, gapCssPx: 8 } },
    } } }))
    await page.route("**/api/v1/spaces/*/resources*", route => route.fulfill({ json: { items: [], nextCursor: null } }))
    let letWidgetsThrough = () => {}
    const widgets = new Promise<void>(resolve => { letWidgetsThrough = resolve })
    await page.route(/\/api\/v1\/widgets(\?|$)/, async route => { await widgets; await route.fallback() })
    await page.goto(`displays/${displayId}/editor`)

    const placeholder = page.locator("main[aria-busy=true] .display-bezel").nth(2)
    await expect(placeholder).toBeVisible()
    await page.waitForTimeout(400)
    const before = (await placeholder.boundingBox())!
    await page.screenshot({ path: info.outputPath("editor-opening-loading.png"), animations: "disabled" })
    letWidgetsThrough()

    const home = page.locator('[data-id="page:page-2"] .display-bezel')
    await expect(home).toBeVisible()
    const canvas = (await page.locator("[data-editor-canvas]").boundingBox())!
    const controls = (await page.locator("[data-editor-chrome]").boundingBox())!
    const tools = (await page.getByRole("toolbar", { name: "Canvas tools" }).boundingBox())!
    const box = (await home.boundingBox())!
    expect(box.x + box.width / 2).toBeCloseTo(canvas.x + canvas.width / 2, 0)
    expect(box.x).toBeGreaterThan(canvas.x)
    expect(box.y).toBeGreaterThan(controls.y + controls.height)
    expect(box.y + box.height).toBeLessThan(tools.y)
    const zoom = page.getByRole("button", { name: "Zoom to 100%" })
    if (name === "small") await expect(zoom).toHaveText("100%")
    else await expect(zoom).not.toHaveText("100%")
    for (const side of ["x", "y", "width", "height"] as const) expect(Math.abs(box[side] - before[side]), side).toBeLessThan(1.5)
    await page.screenshot({ path: info.outputPath("editor-opening.png"), animations: "disabled" })
  })
}
