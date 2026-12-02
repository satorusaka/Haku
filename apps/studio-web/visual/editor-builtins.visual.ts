import { expect, test } from "@playwright/test"

test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })

test("Clock and Text come from the picker, follow the display clock, and take their settings", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The editor fixture is reviewed at desktop width.")
  await page.clock.setFixedTime(new Date("2026-11-21T09:41:00+08:00"))
  await page.goto("__editor")
  await page.getByRole("button", { name: "Add widget", exact: true }).click()
  const picker = page.getByRole("dialog", { name: "Add widgets" })
  await picker.getByRole("button", { name: /^Time & date/ }).click()
  // Every size of Clock shows, each following the display clock.
  await expect(picker.getByRole("region", { name: "Time & date" }).locator("time.hd2-value").first()).toHaveText("09:41")
  await picker.getByRole("button", { name: /^All widgets/ }).click()
  await picker.getByRole("checkbox", { name: /^Clock / }).first().click()
  await picker.getByRole("checkbox", { name: /^Text / }).first().click()
  await expect(picker).toHaveScreenshot("E1-picker-builtins.png", { scale: "css" })
  await picker.getByRole("button", { name: "Add 2 widgets" }).click()

  const clock = page.locator(".react-flow__node-widget").filter({ has: page.locator("time.hd2-value") }).first()
  await expect(clock.locator("time.hd2-value")).toHaveText("09:41")
  await expect(clock).toContainText("Saturday 21 Nov")
  await clock.click()
  const inspector = page.getByRole("complementary", { name: "Widget inspector" })
  await inspector.getByRole("button", { name: "12-hour" }).click()
  await expect(clock.locator("time.hd2-value")).toHaveText(/^9:41\s*am$/i)

  const note = page.locator(".react-flow__node-widget").filter({ hasText: "Note" }).first()
  await note.click()
  await inspector.getByRole("textbox", { name: "Title" }).fill("Bins tonight")
  await inspector.getByRole("textbox", { name: "Title" }).blur()
  await inspector.getByRole("textbox", { name: "Body" }).fill("Green bin out by 8 pm.")
  await inspector.getByRole("textbox", { name: "Body" }).blur()
  await expect(page.locator(".react-flow__node-widget").filter({ hasText: "Bins tonight" })).toContainText("Green bin out by 8 pm.")
  await expect(page).toHaveScreenshot("E3-clock-and-text.png", { scale: "css" })
})
