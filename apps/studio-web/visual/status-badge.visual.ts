import { expect, test } from "@playwright/test"

for (const theme of ["dark", "light"] as const) {
  test(`status badges in ${theme}`, async ({ page }) => {
    await page.addInitScript(theme => localStorage.setItem("haku.studio.theme", theme), theme)
    await page.goto("__kit?badges")
    await expect(page.getByRole("region", { name: "Badges" })).toHaveScreenshot(`badges-${theme}.png`)
  })
}

test("a badge drops its detail, then shortens, and says the rest in a tooltip", async ({ page, isMobile }) => {
  await page.goto("__kit?badges")
  const column = (width: number) => page.getByTestId(`narrow-${width}`)
  const badge = (width: number) => column(width).locator("[data-slot=status-badge]")
  // The badge is drawn anew when it gains or loses its tooltip, so it can be missing for a moment.
  const width = async (of: number) => (await badge(of).boundingBox())?.width ?? 0
  await expect(async () => {
    // Whole, then without its detail and closed up around the label, then cut at the column's edge.
    expect(await width(190)).toBeGreaterThan(130)
    expect(await width(130)).toBeLessThan(90)
    expect(await width(64)).toBeLessThanOrEqual(64)
  }).toPass()

  // It grows back when there is room again.
  await column(130).evaluate(node => { node.style.width = "300px" })
  await expect.poll(() => width(130)).toBe(await width(190))

  if (isMobile) return
  await badge(190).hover()
  await badge(64).hover()
  await expect(page.getByRole("tooltip")).toHaveText("Offline since 14:05")
})
