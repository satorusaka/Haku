import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test"
import jsQR from "jsqr"
import { PNG } from "pngjs"

const env = (name: string) => process.env[name] ?? ""
const origin = env("HAKU_E2E_ORIGIN")
const issuer = env("HAKU_E2E_OIDC_ISSUER")
const owner = { username: env("HAKU_E2E_OWNER_USERNAME"), password: env("HAKU_E2E_OWNER_PASSWORD") }
const editor = { username: env("HAKU_E2E_EDITOR_USERNAME"), password: env("HAKU_E2E_EDITOR_PASSWORD") }
const insecure = env("HAKU_E2E_INSECURE_TLS") === "1"

test.skip(!origin || !owner.username, "Set HAKU_E2E_ORIGIN and the Owner credentials, or use the disposable rehearsal.")

async function capture(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: info.outputPath(name + ".png"), animations: "disabled", scale: "css" })
}

async function signIn(page: Page, account = owner) {
  await page.goto("sign-in")
  await page.getByLabel("Username").fill(account.username)
  await page.getByLabel("Password", { exact: true }).fill(account.password)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Displays", level: 1 })).toBeVisible()
}

async function openCreate(page: Page, name: string) {
  await page.getByRole("button", { name: "New display" }).click()
  const create = page.getByRole("dialog", { name: "New display" })
  await create.getByLabel("Display name").fill(name)
  const space = create.getByRole("combobox", { name: "Space" })
  if (await space.isVisible()) {
    await space.click()
    await page.getByRole("option", { name: "Home", exact: true }).click()
  }
  return create
}

async function createDisplay(page: Page, name: string) {
  await (await openCreate(page, name)).getByRole("button", { name: "Create display" }).click()
  return page.getByRole("dialog", { name: `Pair ${name}` })
}

async function confirmPairing(kioskPage: Page, pairingUrl: string, status = 201) {
  await kioskPage.goto(pairingUrl)
  const confirmation = kioskPage.getByRole("button", { name: "Confirm pairing" })
  const result = kioskPage.waitForResponse(response =>
    response.url().endsWith("/api/v1/pairings/redeem") && response.request().method() === "POST",
  )
  await confirmation.click()
  const response = await result
  expect(response.status()).toBe(status)
  return response
}

async function pairInSeparateBrowser(browser: Browser, pairingUrl: string) {
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure })
  await confirmPairing(await kiosk.newPage(), pairingUrl)
  return kiosk
}

async function activePairings(page: Page, displayId: string) {
  const response = await page.request.get(`${origin}/api/v1/displays/${displayId}/pairings`)
  expect(response.ok()).toBe(true)
  const { items } = (await response.json()) as { items: Array<{ id: string; revokedAt: string | null }> }
  return items.filter(pairing => pairing.revokedAt === null).map(pairing => pairing.id)
}

test("local sign-in through Overview, including exact QR and stopped polling", async ({ page, browser }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("sign-in")
  await expect(page.getByRole("heading", { name: "Sign in to Haku" })).toBeVisible()
  await capture(page, info, "O2-sign-in-dark-desktop")
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page.getByText("Enter your Haku username.")).toBeVisible()
  await expect(page.getByLabel("Username")).toBeFocused()
  await page.getByLabel("Username").fill(owner.username)
  const password = page.getByLabel("Password", { exact: true })
  await password.fill("incorrect")
  await page.getByRole("button", { name: "Show password" }).click()
  await expect(password).toHaveAttribute("type", "text")
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page.getByText("That username and password don’t match. Check them and try again.")).toBeVisible()
  await expect(password).toHaveValue("")
  await expect(password).toHaveAttribute("type", "password")
  await expect(password).toBeFocused()
  await password.fill(owner.password)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Displays", level: 1 })).toBeVisible()
  await expect(page.getByRole("link", { name: "Hallway clock" })).toBeVisible()
  await capture(page, info, "F1-displays-dark-desktop")
  const create = await openCreate(page, "Desk clock")
  await capture(page, info, "F2-new-display-dark-desktop")
  const linkRequests: string[] = []
  page.on("request", request => {
    if (request.method() === "POST" && request.url().endsWith("/pairing-links")) linkRequests.push(request.url())
  })
  await create.getByRole("button", { name: "Create display" }).click()
  const pair = page.getByRole("dialog", { name: "Pair Desk clock" })
  const pairingUrl = await pair.getByRole("textbox", { name: "Pairing link" }).inputValue()
  expect(linkRequests).toHaveLength(1)
  const qr = pair.getByRole("img", { name: "QR code for the pairing link" })
  const png = PNG.sync.read(await qr.screenshot({ animations: "disabled", scale: "css" }))
  expect(jsQR(new Uint8ClampedArray(png.data), png.width, png.height, { inversionAttempts: "dontInvert" })?.data).toBe(pairingUrl)
  await capture(page, info, "F3-pair-display-dark-desktop")
  const kiosk = await pairInSeparateBrowser(browser, pairingUrl)
  try {
    await expect(pair.getByText("Desk clock is paired.")).toBeVisible({ timeout: 15_000 })
    await expect(page.waitForRequest(request => request.url().endsWith("/pairings"), { timeout: 3_500 })).rejects.toThrow(/Timeout/)
    await pair.getByRole("button", { name: "View display details" }).click()
    await expect(page.getByRole("heading", { name: "Desk clock", level: 1 })).toBeVisible()
    await expect(page.getByText("Paired since")).toBeVisible()
    await capture(page, info, "F4-display-overview-dark-desktop")
  } finally {
    await kiosk.close()
  }
})

test("pairing from a fleet row opens Overview, and replacement preserves the previous browser until redemption", async ({ page, browser }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page)
  await page.getByRole("button", { name: "Actions for Hallway clock" }).click()
  await page.getByRole("menuitem", { name: "Pair display", exact: true }).click()
  const pair = page.getByRole("dialog", { name: "Pair Hallway clock" })
  const firstUrl = await pair.getByRole("textbox", { name: "Pairing link" }).inputValue()
  const oldBrowser = await pairInSeparateBrowser(browser, firstUrl)
  try {
    await expect(pair.getByText("Hallway clock is paired.")).toBeVisible({ timeout: 15_000 })
    await capture(page, info, "F3-paired-from-row-dark-desktop")
    await pair.getByRole("button", { name: "View display details" }).click({ timeout: 15_000 })
    await expect(page.getByRole("heading", { name: "Hallway clock", level: 1 })).toBeFocused()
    const displayId = new URL(firstUrl).pathname.split("/").at(-1)!
    const before = await activePairings(page, displayId)
    expect(before).toHaveLength(1)
    await page.getByRole("button", { name: "Pair replacement" }).click()
    const replacement = page.getByRole("dialog", { name: "Pair a replacement for Hallway clock" })
    const newUrl = await replacement.getByRole("textbox", { name: "Pairing link" }).inputValue()
    expect(await activePairings(page, displayId)).toEqual(before)
    expect((await oldBrowser.request.get(`${origin}/api/v1/runtime/session`)).ok()).toBe(true)

    const newBrowser = await pairInSeparateBrowser(browser, newUrl)
    try {
      await expect(replacement.getByText("Hallway clock is paired.")).toBeVisible({ timeout: 15_000 })
      const after = await activePairings(page, displayId)
      expect(after).toHaveLength(1)
      expect(after[0]).not.toBe(before[0])
      expect((await oldBrowser.request.get(`${origin}/api/v1/runtime/session`)).status()).toBe(410)
    } finally {
      await newBrowser.close()
    }
  } finally {
    await oldBrowser.close()
  }
})

test("Editors only see their Spaces and have no pairing access", async ({ page }, info) => {
  test.skip(!editor.username, "Set the Editor credentials to check Space isolation.")
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page, editor)
  await expect(page.getByRole("link", { name: "Hallway clock" })).toBeVisible()
  await expect(page.getByText("Office portrait")).toHaveCount(0)
  const create = page.getByRole("button", { name: "New display" })
  await expect(create).toBeDisabled()
  await expect(create).toHaveAccessibleDescription("Only the Owner can create displays.")
  await expect(page.getByText("Only the Owner can create displays.")).toBeVisible()
  await page.getByRole("button", { name: "Actions for Hallway clock" }).click()
  const pair = page.getByRole("menuitem", { name: /Pair display/ })
  await expect(pair).toBeDisabled()
  await expect(pair).toContainText("Owner only")
  await capture(page, info, "N1-editor-permissions-dark-phone")
  await page.keyboard.press("Escape")
  await page.getByRole("link", { name: "Hallway clock" }).click()
  await expect(page.getByRole("heading", { name: "Status" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Pairing" })).toHaveCount(0)
  await page.context().clearCookies({ name: "haku_session" })
  await page.goto("displays")
  await expect(page.getByRole("heading", { name: "Sign in to Haku" })).toBeVisible()
})

test("HAK-92: a real link expires and a reissued link pairs the same display", async ({ page, browser }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => localStorage.setItem("haku.studio.theme", "light"))
  await signIn(page)
  const pair = await createDisplay(page, "Expiry rehearsal")
  const oldUrl = await pair.getByRole("textbox", { name: "Pairing link" }).inputValue()
  await expect(pair.getByText("This pairing link expired.")).toBeVisible({ timeout: 15_000 })
  await capture(page, info, "N5-expired-light-phone")
  const expiredKiosk = await browser.newContext({ ignoreHTTPSErrors: insecure })
  try {
    const response = await confirmPairing(await expiredKiosk.newPage(), oldUrl, 403)
    expect((await response.json()).code).toBe("INVALID_PAIRING_LINK")
  } finally {
    await expiredKiosk.close()
  }
  await pair.getByRole("button", { name: "Create a new link" }).click()
  const newUrl = await pair.getByRole("textbox", { name: "Pairing link" }).inputValue()
  expect(new URL(newUrl).pathname).toBe(new URL(oldUrl).pathname)
  expect(new URL(newUrl).hash).not.toBe(new URL(oldUrl).hash)
  await capture(page, info, "N5-reissued-light-phone")
  const kiosk = await pairInSeparateBrowser(browser, newUrl)
  try {
    await expect(pair.getByText("Expiry rehearsal is paired.")).toBeVisible({ timeout: 15_000 })
    await pair.getByRole("button", { name: "View display details" }).click()
    await expect(page.getByText("Paired since")).toBeVisible()
    await capture(page, info, "N3-paired-light-phone")
  } finally {
    await kiosk.close()
  }
})

test("HAK-92: retry after link-request failure retains one real display", async ({ page }, info) => {
  await signIn(page)
  let failedUrl = ""
  await page.route("**/pairing-links", async route => {
    failedUrl = route.request().url()
    await route.fulfill({ status: 503, contentType: "application/problem+json", body: JSON.stringify({
      title: "Service Unavailable", status: 503, code: "PAIRING_LINK_REHEARSAL_FAILURE",
    }) })
  }, { times: 1 })
  const name = "Link retry rehearsal"
  const pair = await createDisplay(page, name)
  await expect(pair.getByText("Haku couldn’t create a pairing link. Try again.")).toBeVisible()
  await expect(pair.getByText(`${name} is saved.`, { exact: false })).toBeVisible()
  await capture(page, info, "F3-link-request-error")

  const displayId = new URL(failedUrl).pathname.split("/").at(-2)!
  const display = await page.request.get(`${origin}/api/v1/displays/${displayId}`)
  expect(display.ok()).toBe(true)
  const { spaceId } = await display.json()
  const retry = page.waitForResponse(response => response.url() === failedUrl && response.request().method() === "POST")
  await pair.getByRole("button", { name: "Try again" }).click()
  expect((await retry).status()).toBe(201)
  const url = await pair.getByRole("textbox", { name: "Pairing link" }).inputValue()
  expect(new URL(url).pathname).toBe(`/display/${displayId}`)
  const list = await page.request.get(`${origin}/api/v1/spaces/${spaceId}/displays`)
  expect(list.ok()).toBe(true)
  expect((await list.json()).items.filter((item: { name: string }) => item.name === name)).toHaveLength(1)
})

test("HAK-92: a browser completes OIDC hand-off, consent and Server v1 callback", async ({ page, browser }, info) => {
  test.skip(!issuer, "Configure the disposable OIDC provider.")
  async function completeProvider(tab: Page) {
    await expect(tab).toHaveURL(url => url.origin === issuer)
    await tab.locator('input[name="login"]').fill("rehearsal-owner")
    await tab.locator('input[name="password"]').fill("rehearsal-idp-password")
    await tab.getByRole("button", { name: "Sign-in", exact: true }).click()
    const consent = tab.getByRole("button", { name: "Continue", exact: true })
    await consent.click()
  }

  await signIn(page)
  const linked = await page.request.post(`${origin}/api/v1/auth/oidc/start`, {
    headers: { Origin: origin }, data: { intent: "link", password: owner.password },
  })
  expect(linked.ok()).toBe(true)
  await page.goto((await linked.json()).redirectUrl)
  await completeProvider(page)
  await expect(page.getByRole("heading", { name: "Displays", level: 1 })).toBeVisible()
  const state = await page.request.get(`${origin}/api/v1/auth/state`)
  expect((await state.json()).account.oidcLinked).toBe(true)

  const guest = await browser.newContext({ ignoreHTTPSErrors: insecure })
  try {
    const tab = await guest.newPage()
    await tab.goto(`${origin}/studio/sign-in`)
    await tab.getByRole("button", { name: "Continue with OpenID Connect" }).click()
    const callback = tab.waitForResponse(response => new URL(response.url()).pathname === "/api/v1/auth/oidc/callback")
    await completeProvider(tab)
    expect((await callback).status()).toBe(303)
    await expect(tab).toHaveURL(`${origin}/studio/displays`)
    await expect(tab.getByRole("heading", { name: "Displays", level: 1 })).toBeVisible()
    const signedIn = await tab.request.get(`${origin}/api/v1/auth/state`)
    expect((await signedIn.json()).account).toMatchObject({ role: "owner", username: owner.username, oidcLinked: true })
    await capture(tab, info, "OIDC-return-to-react-studio")
  } finally {
    await guest.close()
  }
})
