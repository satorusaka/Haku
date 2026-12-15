import { expect, test } from "@playwright/test"

for (const theme of ["dark", "light"] as const) {
  test(`Display icon states are legible at 800 × 480 in ${theme}`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-1440", "Fixed reference panel")
    await page.setViewportSize({ width: 800, height: 480 })
    const board = page.locator("[data-board]")
    const tile = (name: string) => board.locator(`[data-tile="${name}"]`)
    const glyph = (name: string) => tile(name).locator(".hd2-icon path").first()

    await page.goto(`http://127.0.0.1:5177/display/fixture?iconReview&theme=solid-${theme}`)
    await expect(tile("wifi").getByRole("switch")).toHaveAttribute("aria-checked", "true")
    await expect(tile("wifi").locator(".hd2-switch-mark")).toHaveCount(0)
    const wifi = await glyph("wifi").getAttribute("d")
    await expect(tile("lightbulb").locator(".hd2-switch-mark")).toHaveCount(0)
    // Weather glyphs are filled (ADR-033 weather widgets amendment); the large one is the same glyph at 48 px.
    await expect(tile("Weather").locator("[data-weight='fill']").first()).toBeVisible()
    await expect(tile("Large weather").locator("[data-weight='fill']")).toHaveCSS("width", "48px")
    const on = await Promise.all(["lightbulb", "Front door", "Bedroom blinds"].map(name => glyph(name).getAttribute("d")))
    const largeCloud = await glyph("Large weather").getAttribute("d")
    expect(largeCloud).toEqual(await glyph("Weather").getAttribute("d"))

    await board.screenshot({ path: info.outputPath(`display-${theme}-on.png`), animations: "disabled" })
    await board.evaluate(element => { element.style.filter = "grayscale(1)" })
    await board.screenshot({ path: info.outputPath(`display-${theme}-on-grey.png`), animations: "disabled" })

    await page.goto(`http://127.0.0.1:5177/display/fixture?iconReview&off&theme=solid-${theme}`)
    await expect(tile("wifi").getByRole("switch")).toHaveAttribute("aria-checked", "false")
    await expect(glyph("wifi")).toHaveAttribute("d", wifi!)
    await expect(tile("wifi").locator(".hd2-switch-mark")).toHaveCount(0)
    for (const [index, name] of ["lightbulb", "Front door", "Bedroom blinds"].entries()) {
      await expect(glyph(name)).not.toHaveAttribute("d", on[index]!)
    }
    await board.screenshot({ path: info.outputPath(`display-${theme}-off.png`), animations: "disabled" })
    await board.evaluate(element => { element.style.filter = "grayscale(1)" })
    await board.screenshot({ path: info.outputPath(`display-${theme}-off-grey.png`), animations: "disabled" })
  })
}

for (const theme of ["dark", "light"] as const) {
  test(`Studio controls and Material preview in ${theme}`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-1440", "Review the selected editor and pair dialog on desktop")
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    const capture = (name: string) => page.screenshot({ path: info.outputPath(`studio-${theme}-${name}.png`), animations: "disabled" })
    await page.goto("__shell/displays")
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Displays" })).toHaveAttribute("aria-current", "page")
    await capture("displays")
    await page.getByRole("button", { name: "New display" }).click()
    const form = page.getByRole("dialog", { name: "New display" })
    await form.getByRole("textbox", { name: "Display name" }).fill("Desk clock")
    await form.getByRole("button", { name: "Create display" }).click()
    await expect(page.getByRole("dialog", { name: "Pair Desk clock" })).toBeVisible()
    await capture("pair")

    await page.goto("__editor/icons")
    await page.locator(".editor-widget", { has: page.getByRole("article", { name: "Bedroom fan" }) }).first().click()
    await capture("editor")
    await page.getByRole("button", { name: /^Icons/ }).click()
    const boost = page.getByRole("combobox", { name: "Icons Boost" })
    await boost.click()
    await page.getByRole("combobox", { name: "Search icons" }).fill("bolt")
    const option = page.getByRole("option", { name: "Flash" })
    const outline = await option.locator("svg path").getAttribute("d")
    await capture("icon-picker")
    await option.click()
    await expect(page.getByRole("radio", { name: "Boost" }).locator("svg path")).toHaveAttribute("d", outline!)

    await page.goto("__kit?iconReview")
    const pan = page.getByRole("button", { name: "Pan", exact: true })
    await pan.click()
    await expect(pan).toHaveAttribute("aria-pressed", "true")
    await capture("selected-tool")
  })
}
