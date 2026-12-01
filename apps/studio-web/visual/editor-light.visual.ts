import { expect, test } from "@playwright/test"

test("React Light has reference geometry and isolated simulated controls", async ({ page, context }) => {
  const reference = await context.newPage()
  await reference.setViewportSize({ width: 800, height: 480 })
  await reference.goto("http://127.0.0.1:5177/display/fixture")
  // The Display Runtime fixture and Studio's preview share one renderer and must agree on geometry.
  const runtime = reference.getByRole("article", { name: "Kitchen light" })
  await expect(runtime).toBeVisible()
  const original = (await runtime.boundingBox())!

  await page.goto("__editor/light")
  const light = page.getByRole("article", { name: "Kitchen light" })
  // The 2x2 Light is a brightness slider; a tap toggles power (ADR-032, HAK-99).
  const power = light.getByRole("slider")
  await expect(power).toBeVisible()
  const actual = (await light.boundingBox())!
  expect(Math.abs(actual.width - original.width)).toBeLessThan(0.05)
  expect(Math.abs(actual.height - original.height)).toBeLessThan(0.05)
  await power.click()
  await expect(light).toHaveAttribute("data-level", "true")
  await expect(power).toHaveAttribute("aria-valuenow", "60")
  const color = await light.evaluate(el => getComputedStyle(el).backgroundColor)
  await page.getByRole("button", { name: "Switch Studio theme" }).click()
  await expect(page.locator("body")).toHaveAttribute("data-theme", "light")
  await expect(light).toHaveCSS("background-color", color)
  await page.getByRole("button", { name: "Stale" }).click()
  await expect(light.getByText("Stale", { exact: true })).toBeVisible()
  await expect(power).toHaveAttribute("aria-disabled", "true")
  await page.getByRole("button", { name: "Unavailable", exact: true }).click()
  await expect(light.getByText("No data", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Unavailable", exact: true }).click()
  await page.getByRole("button", { name: "Stale" }).click()
  await page.getByRole("button", { name: "Read-only" }).click()
  // Read-only surface controls carry no tag; the slider becomes a level meter (ADR-032).
  await expect(light).toHaveAttribute("data-state", "readonly")
  await expect(power).toHaveCount(0)
  await expect(light.getByRole("meter")).toHaveAttribute("aria-valuenow", "60")
  await page.screenshot({ path: test.info().outputPath("light-preview.png"), scale: "css" })
})
