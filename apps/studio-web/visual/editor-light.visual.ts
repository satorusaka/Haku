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
  const power = light.getByRole("switch")
  await expect(power).toBeVisible()
  const actual = (await light.boundingBox())!
  expect(Math.abs(actual.width - original.width)).toBeLessThan(0.05)
  expect(Math.abs(actual.height - original.height)).toBeLessThan(0.05)
  await power.click()
  await expect(power).toBeChecked()
  const color = await light.evaluate(el => getComputedStyle(el).backgroundColor)
  await page.getByRole("button", { name: "Switch Studio theme" }).click()
  await expect(page.locator("body")).toHaveAttribute("data-theme", "light")
  await expect(light).toHaveCSS("background-color", color)
  await page.getByRole("button", { name: "Stale" }).click()
  await expect(light.getByText("Stale", { exact: true })).toBeVisible()
  await expect(power).toBeDisabled()
  await page.getByRole("button", { name: "Unavailable", exact: true }).click()
  await expect(light.getByText("No data", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Unavailable", exact: true }).click()
  await page.getByRole("button", { name: "Stale" }).click()
  await page.getByRole("button", { name: "Read-only" }).click()
  await expect(light.getByText("Read-only", { exact: true })).toBeVisible()
  await expect(power).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath("light-preview.png"), scale: "css" })
})
