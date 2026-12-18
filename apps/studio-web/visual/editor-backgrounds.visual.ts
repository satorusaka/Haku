import { expect, test } from "@playwright/test"

// The shader picker shows still pictures of the real shaders, recoloured toward the chosen colours.
test("the shader picker shows a picture of each shader", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The editor fixture is reviewed at desktop width.")
  await page.goto("__editor")
  await expect(page.getByRole("heading", { name: "Kitchen panel", level: 1 })).toBeVisible()
  await page.getByRole("region", { name: "Home", exact: true }).click({ position: { x: 5, y: 5 } })
  const inspector = page.getByRole("complementary", { name: "Page inspector" })
  await inspector.getByRole("combobox", { name: "Background" }).click()
  await page.getByRole("option", { name: "Shader" }).click()
  const shaders = inspector.getByRole("radiogroup", { name: "Shader", exact: true })
  await expect(shaders.getByRole("radio")).toHaveCount(4)
  await expect(shaders).toHaveScreenshot("shader-pictures.png", { scale: "css" })
})
