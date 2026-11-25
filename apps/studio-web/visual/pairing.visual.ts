import { expect, test, type Locator, type Page } from "@playwright/test"
import { PNG } from "pngjs"
import jsQR from "jsqr"

const pairingUrl = "https://haku.example/display/0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e10#pair=7Q4M-NV2K-81XD-QF6T"

async function expectFieldHighlight(control: Locator) {
  await expect(control).toHaveCSS("border-radius", "10px")
  const highlight = await control.evaluate(element => {
    const style = getComputedStyle(element, "::before")
    return { radius: style.borderRadius, shadow: style.boxShadow }
  })
  expect(highlight.radius).toBe("9px")
  expect(highlight.shadow).not.toBe("none")
}

async function openCreation(page: Page) {
  await page.getByRole("button", { name: "New display" }).click()
  const form = page.getByRole("dialog", { name: "New display" })
  await expect(form.getByRole("button", { name: "Create display" })).toBeDisabled()
  await form.getByRole("textbox", { name: "Display name" }).fill("Desk clock")
  return form
}

for (const theme of ["dark", "light"] as const) {
  test(`create and pair a display offline in ${theme}`, async ({ page, context }, info) => {
    await page.addInitScript(value => localStorage.setItem("haku.studio.theme", value), theme)
    await page.goto("__shell/displays")
    const phone = info.project.name === "phone-390"
    const form = await openCreation(page)
    const nameField = form.locator('[data-slot="input-control"]')
    await form.getByRole("heading", { name: "New display" }).click()
    await expectFieldHighlight(nameField)
    await expect(page).toHaveScreenshot(`F2-${theme}.png`, { scale: "css" })

    await context.setOffline(true)
    await form.getByRole("button", { name: "Create display" }).click()
    const pairing = page.getByRole("dialog", { name: "Pair Desk clock" })
    await expect(pairing).toHaveAttribute("data-slot", phone ? "drawer-popup" : "dialog-popup")
    await expect(pairing).toHaveCSS("width", phone ? "390px" : "600px")
    if (phone) await expect(pairing).toHaveCSS("height", "600px")
    const field = pairing.getByRole("textbox", { name: "Pairing link" })
    await expect(field).toHaveValue(pairingUrl)
    const qr = pairing.getByRole("img", { name: "QR code for the pairing link" })
    const png = PNG.sync.read(await qr.screenshot({ animations: "disabled", scale: "css" }))
    const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height, { inversionAttempts: "dontInvert" })
    expect(decoded?.data).toBe(pairingUrl)
    await expect(page).toHaveScreenshot(`${phone ? "N5" : "F3"}-${theme}.png`, { scale: "css" })

    await expectFieldHighlight(pairing.locator('[data-slot="input-group"]'))
    await page.keyboard.press("Escape")
    await expect(pairing).toBeHidden()
    await expect(page.getByRole("button", { name: "New display" })).toBeFocused()
    await expect(page.getByRole("button", { name: "Actions for Desk clock" })).toBeVisible()
  })
}

test("creation and pairing keep their contents during dismissal", async ({ page }, info) => {
  const phone = info.project.name === "phone-390"
  const slot = phone ? "drawer" : "dialog"
  const popup = `[data-slot="${slot}-popup"]`
  const closing = page.locator(`${popup}[data-ending-style]`)
  await page.goto("__shell/displays")
  await page.addStyleTag({ content: `${popup}[data-ending-style] { transition-duration: 1s !important; }` })
  const form = await openCreation(page)
  await expect(form).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(closing.locator(`[data-slot="${slot}-title"]`)).toHaveText("New display")
  await expect(closing.locator(`[data-slot="${slot}-description"]`)).toHaveText("Name the screen. You can pair a browser next.")
  await expect(closing.locator("input")).toHaveValue("Desk clock")
  await expect(page.locator(popup)).toHaveCount(0)
  await expect(page.getByRole("button", { name: "New display" })).toBeFocused()

  await (await openCreation(page)).getByRole("button", { name: "Create display" }).click()
  const pairing = page.getByRole("dialog", { name: "Pair Desk clock" })
  await expect(pairing).toBeVisible()
  await pairing.getByRole("button", { name: "Done" }).click()
  await expect(closing.locator(`[data-slot="${slot}-title"]`)).toHaveText("Pair Desk clock")
  await expect(closing.locator("input")).toHaveValue(pairingUrl)
  await expect(closing.locator("svg[role=img]")).toHaveCount(1)
  await expect(page.locator(popup)).toHaveCount(0)
  await expect(page.getByRole("button", { name: "New display" })).toBeFocused()
})

test("the pairing field copies, falls back to selection, and restores row focus", async ({ page }, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (value: string) => sessionStorage.setItem("copied", value) },
    })
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async ({ url }: ShareData) => sessionStorage.setItem("shared", url ?? ""),
    })
  })
  await page.goto("__shell/displays?empty=1")
  await expect(page.getByRole("heading", { name: "No displays yet" })).toBeVisible()
  await (await openCreation(page)).getByRole("button", { name: "Create display" }).click()
  const pairing = page.getByRole("dialog", { name: "Pair Desk clock" })
  const field = pairing.getByRole("textbox", { name: "Pairing link" })
  await pairing.getByRole("button", { name: "Copy pairing link" }).click()
  await expect(pairing.getByText("Pairing link copied.")).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem("copied"))).toBe(pairingUrl)

  if (info.project.name === "phone-390") {
    await pairing.getByRole("button", { name: "Share link" }).click()
    expect(await page.evaluate(() => sessionStorage.getItem("shared"))).toBe(pairingUrl)
  } else {
    await expect(pairing.getByRole("link", { name: "Open pairing link" })).toHaveAttribute("href", pairingUrl)
  }

  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined })
    document.execCommand = command => {
      const input = document.activeElement as HTMLInputElement
      sessionStorage.setItem("fallback", [command, input.value, input.selectionStart, input.selectionEnd].join("|"))
      return sessionStorage.getItem("fallback-denied") === null
    }
  })
  await pairing.getByRole("button", { name: "Copy pairing link" }).click()
  await expect(field).toBeFocused()
  expect(await page.evaluate(() => sessionStorage.getItem("fallback"))).toBe(`copy|${pairingUrl}|0|${pairingUrl.length}`)
  await page.evaluate(() => sessionStorage.setItem("fallback-denied", "true"))
  await pairing.getByRole("button", { name: "Copy pairing link" }).click()
  await expect(pairing.getByText("Pairing link selected. Press ⌘C or Ctrl+C to copy it.")).toBeVisible()
  await expect(field).toBeFocused()

  await pairing.getByRole("button", { name: "Done" }).click()
  await expect(page.getByRole("button", { name: "New display" })).toBeFocused()
  const actions = page.getByRole("button", { name: "Actions for Desk clock" })
  await actions.click()
  await page.getByRole("menuitem", { name: "Pair display" }).click()
  await expect(field).toHaveValue(pairingUrl)
  await page.keyboard.press("Escape")
  await expect(pairing).toBeHidden()
  await expect(actions).toBeFocused()
})

test("the full pairing title fits with a long display name", async ({ page }) => {
  const displayName = `Home office ${"W".repeat(108)}`
  await page.goto("__shell/displays")
  const form = await openCreation(page)
  await form.getByRole("textbox", { name: "Display name" }).fill(displayName)
  await form.getByRole("button", { name: "Create display" }).click()

  const title = `Pair ${displayName}`
  const pairing = page.getByRole("dialog", { name: title, exact: true })
  const heading = pairing.getByRole("heading", { name: title, exact: true })
  await expect(heading).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const layout = await heading.evaluate(element => {
    const range = document.createRange()
    range.selectNodeContents(element.firstElementChild ?? element)
    const lines = [...range.getClientRects()]
    const { left, right, top, bottom } = element.getBoundingClientRect()
    return {
      lineCount: lines.length,
      fits: lines.every(line => line.left >= left && line.right <= right && line.top >= top && line.bottom <= bottom),
      overlaps: lines.some((line, index) => index > 0 && lines[index - 1]!.bottom > line.top),
    }
  })
  expect(layout.lineCount).toBeGreaterThan(1)
  expect(layout.fits).toBe(true)
  expect(layout.overlaps).toBe(false)
  const qr = pairing.getByRole("img", { name: "QR code for the pairing link" })
  await qr.scrollIntoViewIfNeeded()
  await expect(qr).toBeInViewport({ ratio: 1 })
  await expect(pairing.getByRole("button", { name: "Done" })).toBeInViewport()
})
