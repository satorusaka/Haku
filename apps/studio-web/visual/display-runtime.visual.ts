import { expect, test } from "@playwright/test"

test("status tags keep their own word and tone, and keyboard focus rings the widget", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The Display Runtime fixture is calibrated for 800 × 480.")
  await page.setViewportSize({ width: 800, height: 480 })
  await page.goto("http://127.0.0.1:5177/display/fixture?tags")
  const tone = (name: string) => page.getByRole("article", { name }).locator(".hd-light-status")
  await expect(tone("Stale")).toHaveText("Stale")
  await expect(tone("Stale")).toHaveAttribute("data-tone", "warning")
  await expect(tone("Failed")).toHaveAttribute("data-tone", "danger")
  await expect(tone("Mismatch")).toHaveAttribute("data-tone", "warning")
  await expect(tone("No reply")).toHaveText("No reply")
  await page.keyboard.press("Tab")
  const light = page.getByRole("article", { name: "Kitchen light" })
  await expect(light.getByRole("switch")).toBeFocused()
  await expect(light).toHaveCSS("outline-style", "solid")
  await expect(light).toHaveCSS("outline-offset", "4px")
  await expect(page).toHaveScreenshot("R14-R20-status-tags-and-focus.png", { scale: "css" })
})
