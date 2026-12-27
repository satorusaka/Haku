import { expect, test } from "@playwright/test"

// A status notice and an event's pill share the top of the display: they stack, and never cover each other.

for (const zoom of [100, 200]) {
  test(`a status notice keeps clear of the event pill at ${zoom}%`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-1440", "The display fixture sets its own sizes.")
    await page.setViewportSize({ width: 832, height: 804 })
    await page.goto(`http://127.0.0.1:5177/display/fixture?covers&notice&zoom=${zoom}`)
    const pill = page.getByRole("button", { name: "Doorbell, Front door. Open" })
    const notice = page.getByRole("status")
    await expect(pill).toBeVisible()
    await expect(notice).toBeVisible()
    const box = async (item: typeof pill) => (await item.boundingBox())!
    const [above, below] = [await box(pill), await box(notice)]
    expect(below.y).toBeGreaterThan(above.y + above.height)
    // Both stay centred on the screen.
    for (const item of [above, below]) expect(Math.abs(item.x + item.width / 2 - 416)).toBeLessThan(1)

    // Under an open cover the notice stays hidden, and with nothing above it, it has the top to itself.
    await pill.click()
    await expect(page.getByRole("dialog", { name: "Doorbell" })).toBeVisible()
    expect(await notice.evaluate(element => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return element.contains(document.elementFromPoint(x + width / 2, y + height / 2))
    })).toBe(false)
    expect((await box(notice)).y).toBeLessThan(above.y + above.height)
  })
}
