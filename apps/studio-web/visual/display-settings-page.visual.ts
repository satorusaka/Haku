import { expect, test } from "@playwright/test"

// The display's own Settings page (ADR-029, ADR-030): one column of cards with a section list from 960 px wide, and
// Unpair behind a confirmation.

const sizes = [
  { name: "wide", width: 1133, height: 488 },
  { name: "tablet", width: 1280, height: 800 },
  { name: "portrait", width: 800, height: 1280 },
  { name: "phone", width: 390, height: 844 },
] as const

for (const size of sizes) {
  test(`display settings page, ${size.name}`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-1440", "The display fixture sets its own sizes.")
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.goto("http://127.0.0.1:5177/display/fixture?settings")
    const settings = page.getByRole("region", { name: "Display settings" })
    await expect(settings.getByRole("heading", { name: "Settings", exact: true })).toBeVisible()
    for (const name of ["Appearance", "Background", "Screen", "Behaviour", "Security", "About"]) {
      await expect(settings.getByRole("region", { name, exact: true })).toBeAttached()
    }
    const sectionList = settings.getByRole("navigation", { name: "Settings sections" })
    if (size.width >= 960) await expect(sectionList).toBeVisible()
    else await expect(sectionList).toBeHidden()
    // Nothing runs off the side of the screen.
    expect(await settings.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
    await expect(page).toHaveScreenshot(`display-settings-page-${size.name}.png`, { scale: "css" })
  })
}

test("the section list jumps to a section, and Unpair asks first", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The display fixture sets its own sizes.")
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto("http://127.0.0.1:5177/display/fixture?settings")
  const settings = page.getByRole("region", { name: "Display settings" })
  await settings.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: "About" }).click()
  await expect(settings.getByRole("button", { name: "Unpair…" })).toBeInViewport()
  await expect(settings.getByRole("button", { name: "About" })).toHaveAttribute("aria-current", "true")
  await settings.getByRole("button", { name: "Unpair…" }).click()
  const dialog = page.getByRole("alertdialog", { name: "Unpair Hallway clock?" })
  await expect(dialog).toBeVisible()
  await expect(page).toHaveScreenshot("display-settings-page-unpair.png", { scale: "css" })
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toHaveCount(0)
})

test("the Return to Home list uses the page's font", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The display fixture sets its own sizes.")
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto("http://127.0.0.1:5177/display/fixture?settings")
  await page.getByRole("combobox", { name: "Return to Home" }).click()
  const option = page.getByRole("option", { name: "After 5 minutes" })
  await expect(option).toBeVisible()
  expect(await option.evaluate(element => getComputedStyle(element).fontFamily)).toContain("Geist")
})

test("choosing Image on the display points to Studio", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The display fixture sets its own sizes.")
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto("http://127.0.0.1:5177/display/fixture?settings")
  const background = page.getByRole("region", { name: "Background", exact: true })
  await background.getByRole("combobox", { name: "Background" }).click()
  await page.getByRole("option", { name: "Image" }).click()
  await expect(background.getByText("Upload or pick an image in Studio")).toBeVisible()
  // The shader stays until an image is set in Studio.
  await expect(background.getByRole("radiogroup", { name: "Shader" })).toHaveCount(0)
  await expect(background).toHaveScreenshot("display-settings-page-image.png", { scale: "css" })
})

test("a slider drags its thumb instead of turning the page", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The display fixture sets its own sizes.")
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto("http://127.0.0.1:5177/display/fixture?settings&paged")
  const speed = page.getByRole("region", { name: "Background", exact: true }).getByRole("slider")
  await speed.scrollIntoViewIfNeeded()
  const before = await speed.getAttribute("aria-valuenow")
  const box = (await page.getByRole("region", { name: "Background", exact: true }).locator('[data-slot="slider-thumb"]').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  for (let step = 1; step <= 10; step++) await page.mouse.move(box.x + box.width / 2 + step * 15, box.y + box.height / 2)
  await page.mouse.up()
  await expect(speed).not.toHaveAttribute("aria-valuenow", before ?? "")
  await expect(page.locator("body")).not.toHaveAttribute("data-paged", /.*/)
})
