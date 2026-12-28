import { expect, test } from "@playwright/test"

test("add, bind, move and undo a Switch widget", async ({ page }, info) => {
  test.skip(info.project.name === "phone-390", "Editing starts at 1024 CSS pixels.")
  if (info.project.name === "tablet-768") await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto("__editor")
  await page.getByRole("button", { name: "Add widget", exact: true }).click()
  await page.getByRole("dialog", { name: "Add widgets" }).getByRole("checkbox", { name: /^Switch / }).first().click()
  await page.getByRole("dialog", { name: "Add widgets" }).getByRole("button", { name: "Add widget", exact: true }).click()
  const inspector = page.getByRole("complementary", { name: "Widget inspector" })
  await expect(inspector.getByRole("heading", { name: "Switch", exact: true })).toBeVisible()
  await inspector.getByRole("combobox", { name: "Resource" }).click()
  await expect(page.getByRole("option", { name: "Pendant" })).toBeVisible()
  await page.screenshot({ path: info.outputPath("resource-picker.png"), scale: "css", animations: "disabled" })
  await page.getByRole("option", { name: "Pendant" }).click()
  await expect(inspector.getByText("Read-only. The integration doesn’t allow control.")).toBeVisible()
  // The label still at its default follows the resource's name.
  await expect(inspector.getByRole("heading", { name: "Pendant", exact: true })).toBeVisible()
  await page.locator(".react-flow__node-widget .editor-widget[data-selected=true]").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Move to page" }).click()
  await page.getByRole("menu", { name: "Move to page" }).getByRole("menuitem", { name: "Lights" }).click()
  await expect(inspector.getByText(/^Lights ·/)).toBeVisible()
  await page.getByRole("button", { name: "Undo", exact: true }).click()
  await expect(inspector.getByText(/^Home ·/)).toBeVisible()
  await page.getByRole("button", { name: "Redo", exact: true }).click()
  await expect(inspector.getByText(/^Lights ·/)).toBeVisible()
  await expect(inspector.getByRole("combobox", { name: "Resource" })).toHaveValue("Pendant")
  await page.screenshot({ path: info.outputPath("widget-inspector.png"), scale: "css", animations: "disabled" })
})

test("the Add widgets picker keeps its footer in view on a short window and lists each extension", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "Editing starts at 1024 CSS pixels.")
  await page.setViewportSize({ width: 1280, height: 560 })
  await page.goto("__editor")
  await page.getByRole("button", { name: "Add widget", exact: true }).click()
  const picker = page.getByRole("dialog", { name: "Add widgets" })
  await picker.getByRole("checkbox", { name: /^Temperature / }).first().click()
  await expect(picker.getByRole("button", { name: "Add widget", exact: true })).toBeInViewport()
  const extension = picker.getByRole("navigation", { name: "Widget categories" }).getByRole("button", { name: /^Sample temperature readout/ })
  await expect(extension).toContainText("1")
  await extension.click()
  await expect(picker.getByRole("region", { name: "Sample temperature readout · Extension 1.1.0" })).toBeVisible()
  await expect(picker.getByRole("region")).toHaveCount(1)
})

test("the Add widgets sidebar groups widgets by connected integration, then built-in ones by kind", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "Editing starts at 1024 CSS pixels.")
  const integration = (id: string, title: string, icon: string, capabilities: string[], photos = false) => ({ id, title, icon, iconUrl: null, capabilities, photos, connections: [] })
  await page.route("**/api/v1/widget-integrations", route => route.fulfill({ json: { items: [
    integration("home", "Home Assistant", "home", ["calendar.range.v1", "climate.control.v1", "control.level.v1", "control.mode.v1", "control.number.v1",
      "control.power.v1", "control.press.v1", "cover.position.v1", "fan.control.v1", "history.delta.v1", "history.envelope.v1", "history.sample.v1",
      "history.state.v1", "light.control.v1", "light.power.v1", "light.warmth.v1", "media.playback.v1", "sensor.number.v1", "sensor.state.v1", "weather.forecast.v1"]),
    integration("immich", "Immich", "photo_library", [], true),
    integration("open-meteo", "Weather", "partly_cloudy_day", ["weather.forecast.v1"]),
  ] } }))
  await page.goto("__editor")
  await page.getByRole("button", { name: "Add widget", exact: true }).click()
  const picker = page.getByRole("dialog", { name: "Add widgets" })
  const integrations = picker.getByRole("group", { name: "Integrations" })
  await expect(integrations.getByRole("button")).toHaveCount(4)
  await page.screenshot({ path: info.outputPath("all.png"), animations: "disabled" })
  await integrations.getByRole("button", { name: /^Immich/ }).click()
  await expect(picker.getByRole("region")).toHaveCount(1)
  await expect(picker.getByRole("group", { name: "Photos" })).toBeVisible()
  await page.screenshot({ path: info.outputPath("immich.png"), animations: "disabled" })
  await integrations.getByRole("button", { name: /^Home Assistant/ }).click()
  await expect(picker.getByRole("region", { name: "Lights" })).toBeVisible()
  await page.screenshot({ path: info.outputPath("home-assistant.png"), animations: "disabled" })
})

test("a new widget starts with the only resource that matches, and asks when there are several (HAK-665)", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "Editing starts at 1024 CSS pixels.")
  await page.goto("__editor")
  const inspector = page.getByRole("complementary", { name: "Widget inspector" })
  const add = async (name: RegExp) => {
    await page.getByRole("toolbar", { name: "Canvas tools" }).getByRole("button", { name: "Add widget", exact: true }).click()
    const picker = page.getByRole("dialog", { name: "Add widgets" })
    await picker.getByRole("checkbox", { name }).first().click()
    await picker.getByRole("button", { name: "Add widget", exact: true }).click()
  }
  await add(/^Cover /)
  await expect(inspector.getByRole("combobox", { name: "Resource" })).toHaveValue("Garage door")
  await expect(inspector.getByRole("heading", { name: "Garage door", exact: true })).toBeVisible()
  await add(/^Switch /)
  await expect(inspector.getByRole("combobox", { name: "Resource" })).toHaveValue("")
})
