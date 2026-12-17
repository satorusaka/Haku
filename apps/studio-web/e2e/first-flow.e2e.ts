import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test"
import jsQR from "jsqr"
import { randomUUID } from "node:crypto"
import type { V1Configuration } from "@haku/contracts"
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
  // Studio lands on Overview (or Get started before the first publication); most flows continue from Displays.
  await expect(page.getByRole("heading", { name: /^(Overview|Welcome to Haku)$/, level: 1 })).toBeVisible()
  await page.goto("displays")
  await expect(page.getByRole("heading", { name: "Displays", level: 1 })).toBeVisible()
}

async function openOwnerStudio(page: Page) {
  const session = env("HAKU_E2E_OWNER_SESSION")
  if (!session) return signIn(page)

  // The disposable rehearsal already created a session during bootstrap.
  await page.context().addCookies([{ name: "haku_session", value: session, url: origin, secure: true, httpOnly: true }])
  await page.goto("displays")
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

/** A display added in Studio has no screen size until it's calibrated; give its draft the 7-inch size, as the editor would. */
async function giveScreen(page: Page, displayApi: string) {
  const draft = await (await page.request.get(`${displayApi}/draft`)).json()
  const configuration = draft.configuration
  configuration.profiles.landscape ??= { cols: 10, rows: 6, widthCssPx: 800, heightCssPx: 480, paddingCssPx: 12, gapCssPx: 8, zoom: 100 }
  configuration.defaultOrientation = "landscape"
  for (const item of configuration.pages) item.layouts.landscape ??= { type: "grid", placements: [] }
  const saved = await page.request.put(`${displayApi}/draft`, { headers: { Origin: origin }, data: { expectedVersion: draft.version, configuration } })
  expect(saved.status()).toBe(200)
  return (await saved.json()).version as number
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
  await expect(page.getByRole("heading", { name: /^(Overview|Welcome to Haku)$/, level: 1 })).toBeVisible()
  await page.getByRole("link", { name: "Haku, go to Overview" }).click()
  await expect(page).toHaveURL(/\/studio\/overview$/)
  await page.goto("displays")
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
  const actions = page.getByRole("button", { name: "Actions for Hallway clock" })
  await expect(actions).toHaveClass(/\bborder-input\b/)
  await actions.press("Enter")
  const viewDetails = page.getByRole("menuitem", { name: "View display details", exact: true })
  const pairDisplay = page.getByRole("menuitem", { name: "Pair display", exact: true })
  await expect(viewDetails.locator(":scope > span + svg")).toBeVisible()
  await expect(pairDisplay.locator(":scope > svg:first-child")).toBeVisible()
  await capture(page, info, "display-row-actions")
  await pairDisplay.press("Enter")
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

test("Owner revokes and re-pairs a published display without changing its publication", async ({ page, browser }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openOwnerStudio(page)
  const name = "Revocation rehearsal"
  const pair = await createDisplay(page, name)
  const link = new URL(await pair.getByRole("textbox", { name: "Pairing link" }).inputValue())
  const launchUrl = new URL(link.pathname, origin).href
  const displayId = link.pathname.split("/").at(-1)!
  const displayApi = `${origin}/api/v1/displays/${displayId}`
  const expectedVersion = await giveScreen(page, displayApi)
  const publication = await page.request.post(`${displayApi}/publications`, {
    headers: { Origin: origin }, data: { expectedVersion, expectedRevisionId: null },
  })
  expect(publication.status()).toBe(201)
  const { id: revisionId } = await publication.json()

  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure })
  try {
    const kioskPage = await kiosk.newPage()
    await confirmPairing(kioskPage, link.href)
    const sessionUrl = `${origin}/api/v1/runtime/session`
    expect(await (await kiosk.request.get(sessionUrl)).json()).toMatchObject({ activeRevisionId: revisionId })
    await pair.getByRole("button", { name: "View display details" }).click({ timeout: 15_000 })
    const [pairingId] = await activePairings(page, displayId)
    expect(pairingId).toBeDefined()
    const revokeUrl = `${displayApi}/pairings/${pairingId}`
    const requests: string[] = []
    page.on("request", request => {
      if (request.url() === revokeUrl && request.method() === "DELETE") requests.push(request.url())
    })

    if (editor.username) {
      const editorContext = await browser.newContext({ baseURL: new URL("/studio/", origin).href, ignoreHTTPSErrors: insecure })
      try {
        const editorPage = await editorContext.newPage()
        await signIn(editorPage, editor)
        await editorPage.getByRole("link", { name, exact: true }).click()
        await expect(editorPage.getByRole("heading", { name, exact: true })).toBeVisible()
        await expect(editorPage.getByRole("button", { name: "Revoke pairing" })).toHaveCount(0)
        expect((await editorPage.request.delete(revokeUrl, { headers: { Origin: origin } })).status()).toBe(403)
      } finally {
        await editorContext.close()
      }
    }

    const revoke = page.getByRole("button", { name: "Revoke pairing" })
    const confirmation = page.getByRole("alertdialog", { name: "Revoke this browser pairing?" })
    const cancel = confirmation.getByRole("button", { name: "Cancel" })
    const confirm = confirmation.getByRole("button", { name: "Revoke browser" })
    await revoke.press("Enter")
    await expect(cancel).toBeFocused()
    await page.keyboard.press("Escape")
    await expect(revoke).toBeFocused()
    await revoke.click()
    await cancel.click()
    await expect(revoke).toBeFocused()
    expect(requests).toHaveLength(0)
    expect((await kiosk.request.get(sessionUrl)).status()).toBe(200)

    let releaseFailure!: () => void
    const failure = new Promise<void>(resolve => { releaseFailure = resolve })
    await page.route(revokeUrl, async route => {
      await failure
      await route.fulfill({ status: 503 })
    }, { times: 1 })
    await revoke.click()
    await expect(confirmation).toHaveCSS("opacity", "1")
    await capture(page, info, "F6-revoke-confirmation-dark-phone")
    try {
      await confirm.click()
      await expect(confirm).toBeDisabled()
      await expect(cancel).toBeDisabled()
      await page.keyboard.press("Escape")
      await expect(confirmation).toBeVisible()
    } finally {
      releaseFailure()
    }
    await expect(confirmation.getByRole("alert")).toHaveText("Haku couldn’t revoke the pairing. Try again.")
    await expect(confirm).toBeEnabled()
    expect(await activePairings(page, displayId)).toEqual([pairingId])
    await capture(page, info, "F6-revoke-retry-dark-phone")

    const response = page.waitForResponse(result => result.url() === revokeUrl && result.request().method() === "DELETE")
    await confirm.click()
    expect((await response).status()).toBe(204)
    await expect(confirmation).toBeHidden()
    const pairAgain = page.getByRole("button", { name: "Pair display", exact: true })
    await expect(pairAgain).toBeFocused()
    await expect(page.getByRole("status").filter({ hasText: /^Unpaired$/ })).toBeVisible()
    await expect(page.getByRole("textbox", { name: "Launch URL" })).toHaveValue(launchUrl)
    await expect(revoke).toHaveCount(0)
    expect(requests).toHaveLength(2)
    expect(await activePairings(page, displayId)).toEqual([])
    expect(await (await page.request.get(displayApi)).json()).toMatchObject({ id: displayId, activeRevisionId: revisionId })
    await capture(page, info, "N3-revoked-dark-phone")

    const previousSession = await kiosk.request.get(sessionUrl)
    expect(previousSession.status()).toBe(410)
    expect((await previousSession.json()).code).toBe("PAIRING_REVOKED")
    await expect(kioskPage.getByText("This pairing has ended. Ask the owner for a fresh link.")).toBeVisible()

    await pairAgain.click()
    const freshLink = new URL(await pair.getByRole("textbox", { name: "Pairing link" }).inputValue())
    expect(freshLink.pathname).toBe(link.pathname)
    expect(freshLink.hash).not.toBe(link.hash)
    // The reference runtime reads the link fragment on page load.
    await kioskPage.goto("about:blank")
    await confirmPairing(kioskPage, freshLink.href)
    await expect(pair.getByText(`${name} is paired.`)).toBeVisible({ timeout: 15_000 })
    expect(await (await kiosk.request.get(sessionUrl)).json()).toMatchObject({ displayId, activeRevisionId: revisionId })
  } finally {
    await kiosk.close()
  }
})

test("revocation still targets the reviewed pairing after a different browser pairs", async ({ page, browser }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => localStorage.setItem("haku.studio.theme", "light"))
  await openOwnerStudio(page)
  const name = "Pairing change rehearsal"
  const pair = await createDisplay(page, name)
  const firstUrl = await pair.getByRole("textbox", { name: "Pairing link" }).inputValue()
  const displayId = new URL(firstUrl).pathname.split("/").at(-1)!
  const pairingApi = `${origin}/api/v1/displays/${displayId}/pairings`
  const firstBrowser = await pairInSeparateBrowser(browser, firstUrl)
  try {
    await pair.getByRole("button", { name: "View display details" }).click({ timeout: 15_000 })
    const [firstId] = await activePairings(page, displayId)
    await page.getByRole("button", { name: "Revoke pairing" }).click()
    const confirmation = page.getByRole("alertdialog", { name: "Revoke this browser pairing?" })
    await expect(confirmation).toHaveCSS("opacity", "1")
    await capture(page, info, "F6-revoke-confirmation-light-desktop")

    const link = await page.request.post(`${origin}/api/v1/displays/${displayId}/pairing-links`, { headers: { Origin: origin } })
    expect(link.status()).toBe(201)
    const nextBrowser = await pairInSeparateBrowser(browser, (await link.json()).pairingUrl)
    try {
      const [nextId] = await activePairings(page, displayId)
      expect(nextId).toBeDefined()
      expect(nextId).not.toBe(firstId)
      // Make the pairing query stale so returning to the Studio tab refetches it with the dialog still open.
      await page.clock.setFixedTime(Date.now() + 20_000)
      const refresh = page.waitForResponse(result => result.url() === pairingApi && result.request().method() === "GET", { timeout: 10_000 })
      await page.bringToFront()
      await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")))
      const { items } = await (await refresh).json()
      expect(items).toContainEqual(expect.objectContaining({ id: nextId, revokedAt: null }))

      const revoke = page.waitForResponse(result => result.url() === `${pairingApi}/${firstId}` && result.request().method() === "DELETE")
      await confirmation.getByRole("button", { name: "Revoke browser" }).click()
      expect((await revoke).status()).toBe(204)
      await expect(confirmation).toBeHidden()
      await expect(page.getByRole("button", { name: "Pair replacement" })).toBeFocused()
      expect(await activePairings(page, displayId)).toEqual([nextId])
      expect((await nextBrowser.request.get(`${origin}/api/v1/runtime/session`)).status()).toBe(200)
    } finally {
      await nextBrowser.close()
    }
  } finally {
    await firstBrowser.close()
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

test("Owner manages a display while Editors can inspect its pages and publication history", async ({ page, browser }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openOwnerStudio(page)
  const original = "Display management rehearsal"
  const renamed = "Kitchen panel"
  const pair = await createDisplay(page, original)
  const pairingUrl = await pair.getByRole("textbox", { name: "Pairing link" }).inputValue()
  const launch = new URL(pairingUrl)
  launch.hash = ""
  const id = launch.pathname.split("/").at(-1)!
  const api = `${origin}/api/v1/displays/${id}`
  const headers = { Origin: origin }
  const initial = await (await page.request.get(api + "/draft")).json() as { version: number; configuration: V1Configuration }
  const { configuration } = initial
  const home = configuration.pages[0]
  if (!home) throw new Error("A new display must have an initial Home page.")
  home.layouts.portrait = { type: "grid", placements: [] }
  configuration.profiles.portrait = { widthCssPx: 480, heightCssPx: 800, cols: 6, rows: 10, paddingCssPx: 12, gapCssPx: 8 }
  const lights = { ...structuredClone(home), id: randomUUID(), name: "Lights" }
  const climate = { ...structuredClone(home), id: randomUUID(), name: "Climate" }
  configuration.pages.push(lights, climate)
  configuration.pageOrder = [lights.id, home.id, climate.id]
  const initialSave = await page.request.put(api + "/draft", { headers, data: { expectedVersion: initial.version, configuration } })
  expect(initialSave.status()).toBe(200)
  const { version: publishedVersion } = await initialSave.json()
  const first = await page.request.post(api + "/publications", { headers, data: { expectedVersion: publishedVersion, expectedRevisionId: null } })
  expect(first.status()).toBe(201)
  const { id: firstRevision } = await first.json()

  const catalog = await page.request.get(origin + "/api/v1/widgets")
  const { items: definitions } = await catalog.json()
  const definitionId = definitions.find((item: { key: string }) => item.key === "haku.light").id
  const thermostat = { id: randomUUID(), definitionId, settings: { label: "Thermostat" }, bindings: {} }
  climate.widgets = [thermostat, { ...thermostat, id: randomUUID(), settings: { label: "Fan" } }]
  climate.layouts.portrait = { type: "grid", placements: [{ instanceId: thermostat.id, col: 0, row: 0, cols: 2, rows: 2 }] }
  const morning = { ...structuredClone(home), id: randomUUID(), name: "Morning schedule" }
  delete morning.layouts.portrait
  configuration.pages.push(morning)
  configuration.pageOrder = [lights.id, home.id, climate.id, morning.id]
  const saved = await page.request.put(api + "/draft", { headers, data: { expectedVersion: publishedVersion, configuration } })
  expect(saved.status()).toBe(200)
  const kiosk = await pairInSeparateBrowser(browser, pairingUrl)
  try {
    await pair.getByRole("button", { name: "View display details" }).click({ timeout: 15_000 })
    const displayActions = page.getByRole("button", { name: "Display actions" })
    await displayActions.press("Enter")
    const renameAction = page.getByRole("menuitem", { name: "Rename display" })
    await expect(renameAction).toBeVisible()
    await capture(page, info, "display-actions-desktop")
    await renameAction.press("Enter")
    const rename = page.getByRole("dialog", { name: "Rename display" })
    await rename.getByLabel("Display name").fill(renamed)
    await rename.getByRole("button", { name: "Save name" }).click()
    await expect(rename).toBeHidden()
    await expect(displayActions).toBeFocused()
    await expect(page.getByRole("heading", { name: renamed, level: 1 })).toBeVisible()
    await expect(page.getByRole("textbox", { name: "Launch URL" })).toHaveValue(launch.href)
    const session = await kiosk.request.get(`${origin}/api/v1/runtime/session`)
    expect((await session.json()).activeRevisionId).toBe(firstRevision)

    const pages = page.getByRole("tab", { name: "Pages · 3", exact: true })
    await pages.click()
    const table = page.getByRole("table", { name: "Display pages" })
    const names = table.getByRole("rowheader")
    await expect(names).toHaveText([/01.*Lights/, /02.*Home/, /03.*Climate/])
    await expect(table.getByRole("row").nth(2).getByRole("cell").getByText("Home", { exact: true })).toBeVisible()
    await expect(table.getByRole("columnheader", { name: "Portrait layout" })).toBeVisible()
    await expect(table.getByRole("row").filter({ hasText: "Climate" })).toContainText("Published")
    await capture(page, info, "X1-display-published-pages")
    await page.getByRole("button", { name: "Draft", exact: true }).press("Space")
    await expect(page.getByRole("tab", { name: "Pages · 4", exact: true })).toHaveAttribute("aria-selected", "true")
    await expect(names).toHaveText([/01.*Lights/, /02.*Home/, /03.*Climate/, /04.*Morning schedule/])
    const edited = table.getByRole("row").filter({ hasText: "Climate" })
    await expect(edited).toContainText("Edited")
    await expect(edited).toContainText("1 placed · 1 unplaced")
    await expect(edited).toContainText("2 widgets")
    const added = table.getByRole("row").filter({ hasText: "Morning schedule" })
    await expect(added).toContainText("New")
    await expect(added).toContainText("No layout")
    await capture(page, info, "X1-display-draft-pages")
    await page.getByRole("tab", { name: "Publication history" }).click()
    await expect(page.getByRole("list", { name: "Published revisions" })).toContainText("Active")
    await page.getByRole("button", { name: /View pages from revision/ }).click()
    await expect(page.getByRole("list", { name: "Display pages" })).toContainText("Home")
    await capture(page, info, "display-publication-history")

    if (editor.username) {
      const context = await browser.newContext({ baseURL: new URL("/studio/", origin).href, ignoreHTTPSErrors: insecure })
      try {
        const editorPage = await context.newPage()
        await signIn(editorPage, editor)
        await editorPage.setViewportSize({ width: 390, height: 844 })
        await editorPage.evaluate(() => localStorage.setItem("haku.studio.theme", "light"))
        await editorPage.goto(`displays/${id}?tab=pages`)
        const phonePages = editorPage.getByRole("list", { name: "Display pages" })
        await expect(phonePages.getByRole("listitem")).toHaveCount(3)
        await editorPage.getByRole("button", { name: "Draft", exact: true }).click()
        await expect(phonePages.getByRole("listitem")).toHaveCount(4)
        await expect(phonePages).toContainText("1 placed · 1 unplaced")
        await capture(editorPage, info, "X1-display-draft-pages-phone")
        await editorPage.getByRole("tab", { name: "Publication history" }).click()
        await expect(editorPage.getByRole("list", { name: "Published revisions" })).toBeVisible()
        await expect(editorPage.getByRole("button", { name: "Display actions" })).toHaveCount(0)
        await expect(editorPage.getByRole("link", { name: "Open display" })).toBeVisible()
        expect((await editorPage.request.delete(api, { headers })).status()).toBe(403)
      } finally {
        await context.close()
      }
    }

    await page.setViewportSize({ width: 390, height: 844 })
    await displayActions.click()
    await page.getByRole("menuitem", { name: "Retire display" }).click()
    const retire = page.getByRole("dialog", { name: `Retire ${renamed}?` })
    await expect(retire).toHaveCSS("opacity", "1")
    await capture(page, info, "retire-display-phone")
    const cancelRetire = retire.getByRole("button", { name: "Cancel" })
    await expect(cancelRetire).toBeFocused()
    await cancelRetire.click()
    await expect(retire).toBeHidden()
    await expect(displayActions).toBeFocused()
    expect((await kiosk.request.get(`${origin}/api/v1/runtime/session`)).status()).toBe(200)
    await displayActions.click()
    await page.getByRole("menuitem", { name: "Retire display" }).click()
    await retire.getByRole("button", { name: "Retire display" }).click()
    await expect(page.getByRole("heading", { name: "Displays", level: 1 })).toBeVisible()
    await expect(page.getByRole("link", { name: renamed })).toHaveCount(0)
    expect((await page.request.get(api)).status()).toBe(404)
    expect((await kiosk.request.get(`${origin}/api/v1/runtime/session`)).status()).toBe(410)
  } finally {
    await kiosk.close()
  }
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
  await expect(page).toHaveURL(`${origin}/studio/account?oidc=linked`)
  await expect(page.getByRole("heading", { name: "Account settings", level: 1 })).toBeVisible()
  await expect(page.getByText("OpenID Connect linked.", { exact: true })).toBeVisible()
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
    await expect(tab).toHaveURL(`${origin}/studio/overview`)
    await expect(tab.getByRole("heading", { name: /^(Overview|Welcome to Haku)$/, level: 1 })).toBeVisible()
    const signedIn = await tab.request.get(`${origin}/api/v1/auth/state`)
    expect((await signedIn.json()).account).toMatchObject({ role: "owner", username: owner.username, oidcLinked: true })
    await capture(tab, info, "OIDC-return-to-react-studio")
  } finally {
    await guest.close()
  }
})

test("Owner tests and adds an integration, inspects resources, and reviews device control before enabling it", async ({ page }, info) => {
  const endpoint = env("HAKU_E2E_HOME_ASSISTANT_ORIGIN")
  const credential = env("HAKU_E2E_HOME_ASSISTANT_TOKEN")
  test.skip(!endpoint || !credential, "The disposable provider needs a private IPv4 interface.")
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page)
  await page.getByRole("link", { name: "Integrations" }).click()
  await expect(page.getByRole("heading", { name: "No integrations yet" })).toBeVisible()
  await page.getByRole("link", { name: "Add integration" }).click()
  await page.getByRole("button", { name: "Add Home Assistant" }).click()

  const setup = page.getByRole("dialog", { name: "Connect Home Assistant" })
  await expect(setup).toBeVisible()
  await capture(page, info, "I3-home-assistant-setup")
  const name = "Rehearsal connection"
  await setup.getByLabel("Name", { exact: true }).fill(name)
  await setup.getByLabel("Base URL").fill(endpoint)
  await setup.getByLabel("Long-lived access token").fill("incorrect-fixture-token")
  await setup.getByRole("button", { name: "Test connection" }).click()
  await expect(setup.getByText("The provider rejected the token.", { exact: false })).toBeVisible()
  const api = `${origin}/api/v1`
  const list = await page.request.get(`${api}/integrations`)
  expect(list.ok()).toBe(true)
  expect((await list.json()).items).toHaveLength(0)

  await setup.getByLabel("Long-lived access token").fill(credential)
  await setup.getByRole("button", { name: "Test connection" }).click()
  await expect(setup.getByText("Connection is ready.")).toBeVisible()
  // ADR-025: device control starts on. This rehearsal turns it off to review the published controls later.
  const deviceControl = setup.getByRole("switch", { name: "Allow device control" })
  await expect(deviceControl).toBeChecked()
  await expect(setup.getByText("Anyone using a paired display can operate the controls", { exact: false })).toBeVisible()
  await capture(page, info, "I3-device-control-default")
  await deviceControl.click()
  await expect(deviceControl).not.toBeChecked()
  await expect(setup.getByText("Connection is ready.")).toBeVisible()
  const createResponse = page.waitForResponse(response => response.url() === `${api}/integrations` && response.request().method() === "POST")
  await setup.getByRole("button", { name: "Add integration", exact: true }).click()
  const created = await createResponse
  expect(created.status()).toBe(201)
  const { id, allowDeviceControl } = await created.json()
  expect(allowDeviceControl).toBe(false)
  const success = page.getByRole("dialog", { name: "Integration added" })
  const close = success.getByRole("button", { name: "Close", exact: true })
  await expect(success.getByText(`${name} is available in Integrations.`)).toBeVisible()
  await expect(close).toBeFocused()
  await expect(success.getByRole("textbox")).toHaveCount(0)
  await capture(page, info, "integration-added-desktop")
  await close.click()
  await expect(success).toBeHidden()
  const addProvider = page.getByRole("button", { name: "Add Home Assistant" })
  await expect(addProvider).toBeFocused()
  await expect(page.getByRole("heading", { name: "Add integration", level: 1 })).toBeVisible()
  const navigation = page.getByRole("navigation", { name: "Main" })
  await expect(navigation.getByRole("link", { name: "Integrations", exact: true })).toHaveAccessibleDescription("1")
  await addProvider.click()
  await expect(setup.getByLabel("Name", { exact: true })).toHaveValue("")
  await setup.getByRole("button", { name: "Cancel" }).click()
  await expect(setup).toBeHidden()
  await navigation.getByRole("link", { name: "Integrations", exact: true }).click()
  await page.getByRole("link", { name, exact: true }).click()
  await expect(page.getByRole("heading", { name, level: 1 })).toBeFocused()

  // Prepare a publication through Server v1. The UI under test is integration management.
  const send = async (method: string, path: string, status: number, data?: unknown) => {
    const response = await page.request.fetch(api + path, { method, headers: { Origin: origin }, data })
    expect(response.status(), `${method} ${path}`).toBe(status)
    return status === 204 ? undefined : response.json()
  }
  const provider = `/integrations/${id}`
  await expect.poll(async () => (await send("GET", provider, 200)).status).toBe("ready")
  const { items: resources } = await send("GET", provider + "/resources", 200)
  const resource = resources.find((item: { label: string }) => item.label === "Fixture front light")
  expect(resource).toBeDefined()
  const { items: spaces } = await send("GET", "/spaces", 200)
  const home = spaces.find((space: { name: string }) => space.name === "Home")
  expect(home).toBeDefined()
  const { items: widgets } = await send("GET", "/widgets", 200)
  const light = widgets.find((widget: { key: string }) => widget.key === "haku.light")
  const display = await send("POST", `/spaces/${home.id}/displays`, 201, { name: "Control rehearsal" })
  const displayPath = `/displays/${display.id}`
  const draft = await send("GET", displayPath + "/draft", 200)
  const instanceId = "f0b04bea-2013-4eaf-9ff8-561a5d4dce11"
  const homePage = draft.configuration.pages[0]
  homePage.widgets = [{ id: instanceId, definitionId: light.id, settings: { label: "Front light" }, bindings: { light: resource.id } }]
  homePage.layouts.landscape.placements = [{ instanceId, row: 0, col: 0, rows: 2, cols: 2 }]
  const saved = await send("PUT", displayPath + "/draft", 200, { expectedVersion: draft.version, configuration: draft.configuration })
  const revision = await send("POST", displayPath + "/publications", 201, { expectedVersion: saved.version, expectedRevisionId: null })

  await page.getByRole("tab", { name: "Resources" }).click()
  await page.getByRole("button", { name: "Refresh resources" }).click()
  const row = page.getByRole("row").filter({ hasText: "Fixture front light" })
  await expect(row).toContainText("1 widget")
  await expect(row).toContainText("Ready")
  await expect(page.getByText("Editors can use every enabled resource on displays in their Spaces.", { exact: false })).toBeVisible()
  await capture(page, info, "I7-integration-resources")
  // Disabling a resource names the published widgets it affects, then marks it disabled for every Space.
  const resourceSwitch = row.getByRole("switch", { name: "Enable Fixture front light" })
  await resourceSwitch.click()
  const disableResource = page.getByRole("dialog", { name: "Disable Fixture front light?" })
  await expect(disableResource.getByText("1 widget on published displays uses this resource.", { exact: false })).toBeVisible()
  await capture(page, info, "I7b-disable-resource")
  await disableResource.getByRole("button", { name: "Cancel" }).click()
  await expect(resourceSwitch).toBeFocused()
  await expect(resourceSwitch).toBeChecked()
  await resourceSwitch.click()
  await disableResource.getByRole("button", { name: "Disable resource" }).click()
  await expect(disableResource).toBeHidden()
  await expect(row).toContainText("Disabled")
  expect((await send("GET", provider + "/resources", 200)).items
    .find((item: { id: string }) => item.id === resource.id).enabled).toBe(false)
  const { items: available } = await send("GET", `/spaces/${home.id}/resources`, 200)
  expect(available.some((item: { id: string }) => item.id === resource.id)).toBe(false)
  await capture(page, info, "I7c-resource-disabled")
  await row.getByRole("switch", { name: "Enable Fixture front light" }).click()
  await expect(row).toContainText("Ready")
  expect((await send("GET", displayPath, 200)).activeRevisionId).toBe(revision.id)
  await page.getByRole("link", { name: "Integrations" }).first().click()
  await expect(page.getByRole("row").filter({ hasText: name })).toContainText("Read-only")
  await capture(page, info, "I1-live-integrations")

  await page.setViewportSize({ width: 390, height: 844 })
  const connection = page.getByRole("button", { name: `View ${name}` })
  await connection.click()
  const sheet = page.getByRole("dialog", { name, exact: true })
  await expect(sheet.getByText("Off", { exact: true })).toBeVisible()
  await capture(page, info, "N6-integration-detail-sheet")
  await page.keyboard.press("Escape")
  await expect(connection).toBeFocused()
  await connection.click()
  await sheet.getByRole("button", { name: "Reconnect" }).click()
  await expect(sheet.getByText("Reconnect requested.")).toBeVisible()
  await sheet.getByRole("button", { name: "Open details" }).click()
  await expect(page.getByRole("heading", { name, level: 1 })).toBeFocused()
  const integrationActions = page.getByRole("button", { name: "Integration actions" })
  await integrationActions.click()
  const reconnect = page.getByRole("menuitem", { name: "Reconnect" })
  await expect(reconnect).toBeVisible()
  await capture(page, info, "integration-actions-phone")
  await reconnect.click()
  await expect(page.getByText("Reconnect requested.", { exact: false })).toBeVisible()
  await expect(integrationActions).toBeFocused()

  // Home Assistant's device control sits on its Settings tab (HAK-390).
  await page.getByRole("tab", { name: "Settings" }).click()
  await page.getByRole("button", { name: "Review device controls" }).click()
  const policy = page.getByRole("dialog", { name: `Allow device control for ${name}?` })
  await expect(policy.getByText("Control rehearsal", { exact: false })).toBeVisible()
  await expect(policy.getByText("Fixture front light")).toBeVisible()
  await capture(page, info, "N4-review-device-control")
  await policy.getByRole("button", { name: "Cancel" }).click()
  expect((await send("GET", provider, 200)).allowDeviceControl).toBe(false)
  await page.getByRole("button", { name: "Review device controls" }).click()
  await policy.getByRole("button", { name: "Allow device control", exact: true }).click()
  await expect(page.getByRole("button", { name: "Turn off device control" })).toBeVisible()
  expect((await send("GET", provider, 200)).allowDeviceControl).toBe(true)
  expect((await send("GET", displayPath, 200)).activeRevisionId).toBe(revision.id)

  await page.getByRole("button", { name: "Turn off device control" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Turn off device control" }).click()
  await expect(page.getByRole("button", { name: "Review device controls" })).toBeVisible()
  expect((await send("GET", provider, 200)).allowDeviceControl).toBe(false)

  await page.getByRole("tab", { name: "Overview" }).click()
  const overview = page.getByRole("tabpanel", { name: "Overview" })
  await overview.getByRole("button", { name: "Disable connection" }).click()
  const disable = page.getByRole("dialog", { name: `Disable connection for ${name}?` })
  await disable.getByRole("button", { name: "Cancel" }).click()
  expect((await send("GET", provider, 200)).enabled).toBe(true)
  await expect(disable).toBeHidden()
  await overview.getByRole("button", { name: "Disable connection" }).click()
  await disable.getByRole("button", { name: "Disable connection" }).click()
  await expect(disable).toBeHidden()
  await expect(overview.getByRole("button", { name: "Enable connection" })).toBeVisible()
  expect((await send("GET", provider, 200)).enabled).toBe(false)
  // A disabled connection keeps its catalog, but its resources leave every Space's picker until it is enabled.
  const availableIds = async () => (await send("GET", `/spaces/${home.id}/resources`, 200)).items.map((item: { id: string }) => item.id)
  expect(await availableIds()).not.toContain(resource.id)
  await overview.getByRole("button", { name: "Enable connection" }).click()
  const enable = page.getByRole("dialog", { name: `Enable connection for ${name}?` })
  await enable.getByRole("button", { name: "Enable connection" }).click()
  await expect(enable).toBeHidden()
  await expect(overview.getByRole("button", { name: "Disable connection" })).toBeVisible()
  expect(await availableIds()).toContain(resource.id)

  await overview.getByRole("button", { name: "Rotate token" }).click()
  const rotate = page.getByRole("dialog", { name: `Rotate token for ${name}?` })
  await rotate.getByLabel("New token").fill("incorrect-fixture-token")
  await rotate.getByRole("button", { name: "Rotate token" }).click()
  await expect(rotate.getByRole("alert")).toBeVisible()
  await rotate.getByLabel("New token").fill(credential)
  await rotate.getByRole("button", { name: "Rotate token" }).click()
  await expect(rotate).toBeHidden()
  await expect(page.getByText("Token rotated.")).toBeVisible()
  await expect.poll(async () => (await send("GET", provider, 200)).status).toBe("ready")
  expect((await send("GET", displayPath, 200)).activeRevisionId).toBe(revision.id)

  await overview.getByRole("button", { name: "Retire connection" }).click()
  const retire = page.getByRole("dialog", { name: `Retire connection for ${name}?` })
  await expect(retire.getByRole("link", { name: "Control rehearsal" })).toBeVisible()
  await expect(retire.getByRole("button", { name: "Retire connection" })).toBeDisabled()
  await expect(retire).toHaveCSS("opacity", "1")
  await capture(page, info, "I9-retirement-blocked-phone")
  await retire.getByRole("button", { name: "Cancel" }).click()
  await expect(retire).toBeHidden()
  homePage.widgets = []
  homePage.layouts.landscape.placements = []
  const unbound = await send("PUT", displayPath + "/draft", 200, { expectedVersion: saved.version, configuration: draft.configuration })
  await send("POST", displayPath + "/publications", 201, { expectedVersion: unbound.version, expectedRevisionId: revision.id })
  await overview.getByRole("button", { name: "Retire connection" }).click()
  await retire.getByLabel("Connection name").fill(name)
  await retire.getByRole("button", { name: "Retire connection" }).click()
  await expect(page.getByRole("heading", { name: "No integrations yet" })).toBeVisible()
  await send("GET", provider, 404)
  expect((await send("GET", `/spaces/${home.id}/resources`, 200)).items.filter((item: { integrationId: string }) => item.integrationId === id))
    .toHaveLength(0)
})

test("Owner manages Spaces, resources are server-wide and Editors see only their Spaces", async ({ page, browser }, info) => {
  await openOwnerStudio(page)
  const api = `${origin}/api/v1`
  await page.getByRole("link", { name: "Spaces", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Spaces", level: 1 })).toBeVisible()
  const spacesTable = page.getByRole("table", { name: "Spaces" })
  const homeRow = spacesTable.getByRole("row").filter({ has: page.getByRole("link", { name: "Home", exact: true }) })
  await expect(homeRow.getByText("Default Space", { exact: true })).toBeVisible()
  await expect(homeRow.getByRole("cell", { name: "kai, mika", exact: true })).toBeVisible()
  await expect(homeRow.getByRole("cell", { name: /^[1-9]\d* displays?$/ })).toBeVisible()
  await capture(page, info, "H5-live-spaces")
  await page.getByRole("button", { name: "New Space" }).click()
  const create = page.getByRole("dialog", { name: "New Space" })
  await create.getByRole("button", { name: "Create Space" }).click()
  await expect(create.getByText("Enter a valid Space name.")).toBeVisible()
  await create.getByLabel("Space name").fill("Sharing rehearsal")
  await create.getByRole("button", { name: "Create Space" }).click()
  await expect(page.getByRole("heading", { name: "Sharing rehearsal", level: 1 })).toBeFocused()
  const spaceId = new URL(page.url()).pathname.split("/").at(-1)!
  const resourceUrl = `${api}/spaces/${spaceId}/resources`

  const spaceActions = page.getByRole("button", { name: "Space actions" })
  await spaceActions.press("Enter")
  const renameAction = page.getByRole("menuitem", { name: "Rename Space" })
  await expect(renameAction).toBeVisible()
  await capture(page, info, "space-actions-desktop")
  await renameAction.press("Enter")
  const rename = page.getByRole("dialog", { name: "Rename Space" })
  await rename.getByLabel("Space name").fill("Studio workshop")
  await rename.getByRole("button", { name: "Save name" }).click()
  await expect(rename).toBeHidden()
  await expect(spaceActions).toBeFocused()
  await expect(page.getByRole("heading", { name: "Studio workshop", level: 1 })).toBeVisible()

  const addDisplay = page.getByRole("button", { name: "New display" })
  await addDisplay.click()
  const newDisplay = page.getByRole("dialog", { name: "New display" })
  await expect(newDisplay.getByRole("combobox", { name: "Space" })).toHaveCount(0)
  await newDisplay.getByLabel("Display name").fill("Workshop blocker")
  const registered = page.waitForResponse(response =>
    response.url() === `${api}/spaces/${spaceId}/displays` && response.request().method() === "POST")
  await newDisplay.getByRole("button", { name: "Create display" }).click()
  const registration = await registered
  expect(registration.status()).toBe(201)
  const { id: blockerId } = await registration.json()
  const pairing = page.getByRole("dialog", { name: "Pair Workshop blocker" })
  await expect(pairing).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(pairing).toBeHidden()
  await expect(addDisplay).toBeFocused()
  const displayRoster = page.getByRole("table", { name: "Displays", exact: true })
  await expect(displayRoster.getByRole("link", { name: "Workshop blocker" })).toBeVisible()
  await expect(displayRoster.getByRole("cell", { name: "800 × 480 · 10 × 6" })).toBeVisible()
  await expect(page.getByRole("tab", { name: "Displays · 1", exact: true })).toBeVisible()
  await capture(page, info, "S1-live-space-displays")
  await page.getByRole("searchbox", { name: "Search displays" }).fill("unrelated")
  await expect(page.getByRole("heading", { name: "No displays match your search" })).toBeVisible()
  await page.getByRole("button", { name: "Clear search" }).click()
  await expect(displayRoster.getByRole("link", { name: "Workshop blocker" })).toBeVisible()

  const endpoint = env("HAKU_E2E_HOME_ASSISTANT_ORIGIN")
  const credential = env("HAKU_E2E_HOME_ASSISTANT_TOKEN")
  if (endpoint && credential) {
    const response = await page.request.post(`${api}/integrations`, { headers: { Origin: origin },
      data: { name: "Server-wide provider", kind: "home-assistant", endpoint, credential } })
    expect(response.status()).toBe(201)
    const { id, allowDeviceControl } = await response.json()
    // ADR-025: a new writable connection allows device control, and its resources reach every Space without sharing.
    expect(allowDeviceControl).toBe(true)
    await expect.poll(async () => (await (await page.request.get(`${api}/integrations/${id}/resources`)).json()).items.length).toBe(2)
    const fromProvider = async () => ((await (await page.request.get(resourceUrl)).json()).items as { integrationId: string; label: string }[])
      .filter(item => item.integrationId === id).map(item => item.label).sort()
    expect(await fromProvider()).toEqual(["Fixture desk light", "Fixture front light"])
    await expect(page.getByRole("tab", { name: /Shared resources/ })).toHaveCount(0)
  }

  if (editor.username) {
    const editorContext = await browser.newContext({ baseURL: new URL("/studio/", origin).href, ignoreHTTPSErrors: insecure })
    try {
      const editorPage = await editorContext.newPage()
      await signIn(editorPage, editor)
      await editorPage.goto("spaces")
      await expect(editorPage.getByRole("link", { name: "Home", exact: true })).toBeVisible()
      await expect(editorPage.getByRole("link", { name: "Studio workshop" })).toHaveCount(0)
      await expect(editorPage.getByRole("button", { name: "New Space" })).toHaveCount(0)
      const editorSpaces = editorPage.getByRole("table", { name: "Spaces" })
      await expect(editorSpaces.getByRole("columnheader", { name: "Members" })).toHaveCount(0)
      await expect(editorSpaces.getByRole("button", { name: "Actions for Home" })).toHaveCount(0)
      await editorPage.getByRole("link", { name: "Home", exact: true }).click()
      await expect(editorPage.getByRole("heading", { name: "Home", level: 1 })).toBeVisible()
      await expect(editorPage.getByRole("button", { name: "Space actions" })).toHaveCount(0)
      await expect(editorPage.getByRole("button", { name: "New display" })).toHaveCount(0)
      await expect(editorPage.getByRole("tab", { name: "Members" })).toHaveCount(0)
      const editorSpaceUrl = new URL(editorPage.url())
      editorSpaceUrl.searchParams.set("tab", "members")
      await editorPage.goto(editorSpaceUrl.href)
      await expect(editorPage.getByRole("tabpanel", { name: "Displays" })).toBeVisible()
      await expect(editorPage.getByRole("tab", { name: /Shared resources/ })).toHaveCount(0)
      await editorPage.goto(`spaces/${spaceId}`)
      await expect(editorPage.getByRole("heading", { name: "Space unavailable" })).toBeVisible()
      expect((await editorPage.request.get(resourceUrl)).status()).toBe(404)
    } finally {
      await editorContext.close()
    }
  }

  await page.goto("spaces")
  const rowActions = page.getByRole("button", { name: "Actions for Studio workshop" })
  const archive = page.getByRole("dialog", { name: "Archive Studio workshop?" })
  await rowActions.click()
  await page.getByRole("menuitem", { name: "Archive Space" }).click()
  await archive.getByRole("button", { name: "Archive Space" }).click()
  const blocked = page.getByRole("dialog", { name: "Studio workshop still has displays" })
  const openBlocker = blocked.getByRole("button", { name: "Open Workshop blocker" })
  await expect(openBlocker).toBeVisible()
  await capture(page, info, "H6-archive-blocked")
  await openBlocker.click()
  await expect(page.getByRole("heading", { name: "Workshop blocker", level: 1 })).toBeVisible()
  expect((await page.request.delete(`${api}/displays/${blockerId}`, { headers: { Origin: origin } })).status()).toBe(204)
  await page.goto("spaces")
  await rowActions.click()
  await page.getByRole("menuitem", { name: "Archive Space" }).click()
  await archive.getByRole("button", { name: "Archive Space" }).click()
  await expect(page.getByRole("heading", { name: "Spaces", level: 1 })).toBeFocused()
  await expect(page.getByRole("link", { name: "Studio workshop" })).toHaveCount(0)
  await page.getByRole("link", { name: "Home", exact: true }).click()
  await spaceActions.click()
  await page.getByRole("menuitem", { name: "Archive Space" }).click()
  const protectedSpace = page.getByRole("dialog", { name: "Archive Home?" })
  await protectedSpace.getByRole("button", { name: "Archive Space" }).click()
  await expect(protectedSpace.getByRole("alert")).toContainText("default Space must stay active")
})

test("Editor navigation and Server v1 keep integrations Owner-only", async ({ page }) => {
  test.skip(!editor.username, "Set the Editor credentials.")
  await signIn(page, editor)
  await expect(page.getByRole("link", { name: "Integrations" })).toHaveCount(0)
  const requests: string[] = []
  page.on("request", request => {
    if (request.url().includes("/api/v1/integrations")) requests.push(request.url())
  })
  await page.goto("integrations")
  await expect(page).toHaveURL(/\/studio\/overview$/)
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible()
  expect(requests).toHaveLength(0)
  expect((await page.request.get(`${origin}/api/v1/integrations`)).status()).toBe(403)
})

test("Owner invites, manages Space access, and re-enables a disabled Editor", async ({ page, browser }, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (value: string) => sessionStorage.setItem("copiedInvitationLink", value) },
    })
  })
  await openOwnerStudio(page)
  const api = `${origin}/api/v1`
  const createdSpace = await page.request.post(`${api}/spaces`, { headers: { Origin: origin }, data: { name: "People workshop" } })
  expect(createdSpace.status()).toBe(201)
  const { id: spaceId } = await createdSpace.json()
  await page.getByRole("link", { name: "People", exact: true }).click()
  await expect(page.getByRole("heading", { name: "People", level: 1 })).toBeVisible()
  const invite = page.getByRole("button", { name: "Invite Editor" })

  async function issueInvitation() {
    await invite.click()
    const form = page.getByRole("dialog", { name: "Invite an Editor" })
    const picker = form.getByRole("combobox", { name: "Spaces", exact: true })
    await picker.click()
    await page.getByRole("option", { name: "Home", exact: true }).click()
    await page.keyboard.press("Escape")
    await expect(picker).toContainText("Home")
    await expect(form).toHaveCSS("opacity", "1")
    await capture(page, info, "H2-invite-editor")
    await form.getByRole("button", { name: "Create invitation" }).click()
    const ready = page.getByRole("dialog", { name: "Invitation ready" })
    const field = ready.getByRole("textbox", { name: "Invitation link" })
    const link = await field.inputValue()
    const url = new URL(link)
    expect(url.origin).toBe(origin)
    expect(url.pathname).toBe("/studio/join")
    expect(url.search).toBe("")
    expect(new URLSearchParams(url.hash.slice(1)).get("invite")).toMatch(/^[A-Za-z0-9_-]{43}$/)
    await ready.getByRole("button", { name: "Copy invitation link" }).click()
    await expect(ready.getByRole("status")).toHaveText("Invitation link copied.")
    expect(await page.evaluate(() => sessionStorage.getItem("copiedInvitationLink"))).toBe(link)
    return { ready, field, url }
  }

  const first = await issueInvitation()
  await first.ready.getByRole("button", { name: "Done" }).click()
  await page.reload()
  const roster = page.getByRole("table", { name: "People" })
  const pending = roster.getByRole("row").filter({ hasText: "Pending invitation" })
  await expect(pending).toHaveCount(1)
  await expect(pending.getByRole("cell", { name: "Home", exact: true })).toBeVisible()
  await expect(pending.getByText("Invited", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Copy invitation link" })).toHaveCount(0)
  await capture(page, info, "people-table-with-pending-invite-desktop")
  await pending.getByRole("button", { name: "Actions for invitation to Home" }).click()
  await page.getByRole("menuitem", { name: "Revoke invitation" }).click()
  const revoke = page.getByRole("dialog", { name: "Revoke this invitation?" })
  await revoke.getByRole("button", { name: "Revoke invitation" }).click()
  await expect(pending).toHaveCount(0)
  await expect(page.getByRole("status").filter({ hasText: "Invitation revoked." })).toBeVisible()

  const second = await issueInvitation()
  await page.screenshot({ path: info.outputPath("invitation-link-desktop.png"), animations: "disabled", scale: "css",
    mask: [second.field], maskColor: "#777" })
  await second.ready.getByRole("button", { name: "Done" }).click()
  await expect(second.ready).toBeHidden()
  await page.goto(second.url.href)
  await expect(page.getByRole("heading", { name: "You’re already signed in" })).toBeVisible()
  await expect(page.getByText(/where you’re signed out of Studio/)).toBeVisible()
  await page.getByRole("link", { name: "Back to Spaces" }).click()
  await expect(page.getByRole("heading", { name: "Spaces", level: 1 })).toBeVisible()

  const guest = await browser.newContext({ baseURL: new URL("/studio/", origin).href, ignoreHTTPSErrors: insecure })
  const username = "InvitedEditor"
  const password = "disposable-invitation-password"
  try {
    const editorPage = await guest.newPage()
    await editorPage.goto("sign-in")
    await expect(editorPage.getByRole("heading", { name: "Sign in to Haku" })).toBeVisible()
    await expect(editorPage.getByRole("link", { name: "Join with an invitation" })).toHaveCount(0)
    await editorPage.goto("join")
    const code = editorPage.getByLabel("Invitation code")
    const confirmation = editorPage.getByLabel("Confirm password")
    const submit = editorPage.getByRole("button", { name: "Join Studio" })
    await expect(code).toHaveValue("")
    await code.fill("invalid")
    await submit.click()
    await expect(code).toBeFocused()
    await expect(editorPage.getByText("Enter the invitation code from the Owner.")).toBeVisible()
    // Legacy codes can still be entered directly without a link.
    await code.fill(new URLSearchParams(first.url.hash.slice(1)).get("invite")!)
    await editorPage.getByLabel("Username").fill(username)
    await editorPage.getByLabel("Password", { exact: true }).fill(password)
    await confirmation.fill(password)
    await submit.click()
    await expect(editorPage.getByRole("alert")).toContainText("invitation is invalid or expired")
    await expect(code).toHaveAttribute("aria-invalid", "true")
    await expect(code).toBeFocused()

    await editorPage.goto(second.url.href)
    await expect(code).toHaveValue(new URLSearchParams(second.url.hash.slice(1)).get("invite")!)
    await expect(editorPage.getByRole("alert")).toHaveCount(0)
    await editorPage.setViewportSize({ width: 390, height: 844 })
    await expect(confirmation).toHaveAttribute("type", "password")
    await editorPage.screenshot({ path: info.outputPath("join-with-invitation-phone.png"), animations: "disabled", scale: "css",
      mask: [code], maskColor: "#777" })
    await editorPage.getByLabel("Username").fill(username)
    await editorPage.getByLabel("Password", { exact: true }).fill(password)
    await confirmation.fill(`${password}!`)
    const redemptions: unknown[] = []
    editorPage.on("request", request => {
      if (request.method() === "POST" && request.url() === `${api}/auth/invitations/redeem`) {
        redemptions.push(request.postDataJSON())
      }
    })
    await submit.click()
    await expect(editorPage.getByText("Passwords must match.")).toBeVisible()
    await expect(confirmation).toBeFocused()
    expect(redemptions).toHaveLength(0)
    await confirmation.fill(password)
    await submit.click()
    await expect(editorPage).toHaveURL(/\/studio\/spaces$/)
    expect(redemptions).toHaveLength(1)
    expect(redemptions[0]).toEqual({ code: new URLSearchParams(second.url.hash.slice(1)).get("invite"), username, password })
    await editorPage.setViewportSize({ width: 1440, height: 900 })
    await expect(editorPage.getByRole("heading", { name: "Spaces", level: 1 })).toBeVisible()
    await expect(editorPage.getByRole("link", { name: "Home", exact: true })).toBeVisible()
    await expect(editorPage.getByRole("link", { name: "People workshop" })).toHaveCount(0)
    await expect(editorPage.getByRole("link", { name: "People", exact: true })).toHaveCount(0)
    await editorPage.goto("people")
    await expect(editorPage).toHaveURL(/\/studio\/overview$/)
    expect((await editorPage.request.get(`${api}/accounts`)).status()).toBe(403)
    const headers = { Origin: origin }
    const { account: invitedAccount } = await (await editorPage.request.get(`${api}/auth/state`)).json()
    const enableUrl = `${api}/accounts/${invitedAccount.id}/enable`
    expect((await editorPage.request.post(enableUrl, { headers })).status()).toBe(403)
    const { account: ownerAccount } = await (await page.request.get(`${api}/auth/state`)).json()
    const enableOwner = await page.request.post(`${api}/accounts/${ownerAccount.id}/enable`, { headers })
    expect(enableOwner.status()).toBe(409)
    expect((await enableOwner.json()).code).toBe("OWNER_PROTECTED")

    await page.goto("people")
    await expect(page.getByRole("table", { name: "People" }).getByText(username, { exact: true })).toBeVisible()
    await capture(page, info, "H1-live-people")
    await page.goto(`spaces/${spaceId}?tab=members`)
    await page.getByRole("button", { name: "Add member" }).click()
    const add = page.getByRole("dialog", { name: "Add a member to People workshop" })
    await add.getByRole("combobox", { name: "Editor" }).click()
    await page.getByRole("option", { name: username }).click()
    await capture(page, info, "S7-add-member")
    await add.getByRole("button", { name: "Add member" }).click()
    await expect(add).toBeHidden()
    const memberRoster = page.getByRole("table", { name: "Space members" })
    await expect(memberRoster.getByRole("row").filter({ hasText: username })).toContainText("Editor")
    await expect(page.getByRole("tab", { name: "Members · 2" })).toBeVisible()
    await capture(page, info, "S2-live-space-members")
    await editorPage.goto("spaces")
    await expect(editorPage.getByRole("link", { name: "People workshop" })).toBeVisible()

    await page.getByRole("button", { name: `Actions for ${username}` }).click()
    await page.getByRole("menuitem", { name: "Remove member" }).click()
    const remove = page.getByRole("dialog", { name: `Remove ${username}?` })
    await remove.getByRole("button", { name: "Remove member" }).click()
    await expect(remove).toBeHidden()
    await expect(memberRoster).not.toContainText(username)
    await editorPage.reload()
    await expect(editorPage.getByRole("link", { name: "Home", exact: true })).toBeVisible()
    await expect(editorPage.getByRole("link", { name: "People workshop" })).toHaveCount(0)

    await page.goto("people")
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole("button", { name: `Actions for ${username}` }).click()
    await page.getByRole("menuitem", { name: "Disable Editor" }).click()
    const disable = page.getByRole("dialog", { name: `Disable ${username}?` })
    await expect(disable).toHaveCSS("opacity", "1")
    await capture(page, info, "H4-disable-editor-phone")
    await disable.getByRole("button", { name: "Disable Editor", exact: true }).click()
    await expect(disable).toBeHidden()
    const disabledRow = page.getByRole("list", { name: "People" }).getByRole("listitem").filter({ hasText: username })
    await expect(disabledRow.getByText("Disabled", { exact: true })).toBeVisible()
    await expect(disabledRow.getByText("Home", { exact: true })).toBeVisible()
    await capture(page, info, "people-roster-phone")
    expect((await editorPage.request.get(`${api}/spaces`)).status()).toBe(401)

    const actions = page.getByRole("button", { name: `Actions for ${username}` })
    await actions.click()
    const enableAction = page.getByRole("menuitem", { name: "Re-enable account" })
    await expect(enableAction).toBeVisible()
    await capture(page, info, "disabled-editor-actions-phone")
    await enableAction.click()
    const enable = page.getByRole("dialog", { name: `Re-enable ${username}?` })
    await expect(enable).toHaveCSS("opacity", "1")
    await expect(enable.getByRole("button", { name: "Cancel" })).toBeFocused()
    await capture(page, info, "reenable-editor-phone")
    await enable.getByRole("button", { name: "Re-enable account" }).click()
    await expect(enable).toBeHidden()
    const row = page.getByRole("list", { name: "People" }).getByRole("listitem").filter({ hasText: username })
    await expect(row.getByText("Active", { exact: true })).toBeVisible()
    await expect(page.getByRole("status").filter({ hasText: `${username} was re-enabled.` })).toBeVisible()
    expect((await editorPage.request.get(`${api}/spaces`)).status()).toBe(401)
    expect((await page.request.post(enableUrl, { headers })).status()).toBe(204)
    await signIn(editorPage, { username, password })
    await editorPage.goto("spaces")
    await expect(editorPage.getByRole("link", { name: "Home", exact: true })).toBeVisible()
    await expect(editorPage.getByRole("link", { name: "People workshop" })).toHaveCount(0)

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.getByRole("link", { name: "Activity", exact: true }).click()
    const audit = page.getByRole("list", { name: "Audit events" }).getByRole("listitem").filter({ hasText: "Editor re-enabled" })
    await expect(audit.first()).toBeVisible()
    const { items } = await (await page.request.get(`${api}/owner/audit?limit=50`)).json()
    expect(items.filter((entry: { action: string; targetIds: string[] }) =>
      entry.action === "account.enable" && entry.targetIds.includes(invitedAccount.id))).toHaveLength(1)
    await capture(page, info, "reenable-editor-activity-desktop")
  } finally {
    await guest.close()
  }
})

test("Account Settings revokes browser sessions and manages password and OpenID Connect", async ({ page, browser }, info) => {
  await openOwnerStudio(page)
  const api = `${origin}/api/v1`
  const headers = { Origin: origin }
  const { items: spaces } = await (await page.request.get(api + "/spaces")).json()
  const home = spaces.find((space: { name: string }) => space.name === "Home")
  const issued = await page.request.post(api + "/invitations", { headers, data: { spaceIds: [home.id] } })
  expect(issued.status()).toBe(201)
  const { code } = await issued.json()
  const credentials = { username: "AccountSettingsEditor", password: "disposable-first-password" }
  const newPassword = "disposable-second-password"
  const contextOptions = { baseURL: new URL("/studio/", origin).href, ignoreHTTPSErrors: insecure }
  const local = await browser.newContext(contextOptions)
  const remote = await browser.newContext(contextOptions)
  try {
    const accountPage = await local.newPage()
    const otherPage = await remote.newPage()
    const redeemed = await accountPage.request.post(api + "/auth/invitations/redeem", { headers, data: { code, ...credentials } })
    expect(redeemed.status()).toBe(201)
    await signIn(otherPage, credentials)
    await accountPage.goto("displays")
    await accountPage.getByRole("button", { name: "Studio preferences" }).click()
    await accountPage.getByRole("menuitem", { name: "Account settings" }).click()
    await expect(accountPage.getByRole("heading", { name: "Account settings", level: 1 })).toBeVisible()
    const list = accountPage.getByRole("list", { name: "Browser sessions" })
    await expect(list.getByRole("listitem")).toHaveCount(2)
    await capture(accountPage, info, "H10-browser-sessions")

    await list.getByRole("button", { name: /^Revoke session/ }).click()
    const revoke = accountPage.getByRole("dialog", { name: "Revoke this browser session?" })
    await revoke.getByRole("button", { name: "Revoke session" }).click()
    await expect(revoke).toBeHidden()
    await expect(list.getByRole("listitem")).toHaveCount(1)
    expect((await otherPage.request.get(api + "/auth/sessions")).status()).toBe(401)
    expect((await accountPage.request.get(api + "/auth/sessions")).status()).toBe(200)

    await signIn(otherPage, credentials)
    await accountPage.setViewportSize({ width: 390, height: 844 })
    const changePassword = accountPage.getByRole("button", { name: "Change password…", exact: true })
    await expect(changePassword).toBeVisible()
    await expect(changePassword.locator("svg")).toHaveCount(0)
    const currentSession = list.getByRole("listitem").filter({ hasText: "This browser" })
    await capture(accountPage, info, "account-actions-phone")
    await expect.poll(() => currentSession.evaluate(row => {
      const description = row.firstElementChild?.getBoundingClientRect()
      const action = row.querySelector("button")?.getBoundingClientRect()
      return Boolean(description && action && description.bottom <= action.top)
    })).toBe(true)
    await changePassword.click()
    const change = accountPage.getByRole("dialog", { name: "Change password" })
    await expect(change).toHaveCSS("opacity", "1")
    await capture(accountPage, info, "H11-change-password-phone")
    await change.getByLabel("Current password").fill("incorrect-current-password")
    await change.getByLabel("New password", { exact: true }).fill(newPassword)
    await change.getByLabel("Confirm new password").fill(newPassword)
    await change.getByRole("button", { name: "Change password", exact: true }).click()
    await expect(change.getByRole("alert")).toContainText("current password is incorrect")
    await change.getByLabel("Current password").fill(credentials.password)
    await change.getByRole("button", { name: "Change password", exact: true }).click()
    await expect(accountPage.getByRole("heading", { name: "Sign in to Haku" })).toBeVisible()
    await expect(accountPage.getByText("Password changed. Sign in with your new password.")).toBeVisible()
    expect((await otherPage.request.get(api + "/auth/sessions")).status()).toBe(401)
    await accountPage.getByLabel("Username").fill(credentials.username)
    await accountPage.getByLabel("Password", { exact: true }).fill(newPassword)
    await accountPage.getByRole("button", { name: "Sign in", exact: true }).click()
    await expect(accountPage.getByRole("heading", { name: "Account settings", level: 1 })).toBeVisible()

    if (issuer) {
      await accountPage.getByRole("button", { name: "Link…", exact: true }).click()
      const link = accountPage.getByRole("dialog", { name: "Link OpenID Connect" })
      await link.getByLabel("Current password").fill(newPassword)
      await link.getByRole("button", { name: "Continue to provider" }).click()
      await expect(accountPage).toHaveURL(url => url.origin === issuer)
      await accountPage.locator('input[name="login"]').fill("rehearsal-account-settings")
      await accountPage.locator('input[name="password"]').fill("disposable-idp-password")
      await accountPage.getByRole("button", { name: "Sign-in", exact: true }).click()
      await accountPage.getByRole("button", { name: "Continue", exact: true }).click()
      await expect(accountPage.getByText("OpenID Connect linked.", { exact: true })).toBeVisible()
      const unlinkAction = accountPage.getByRole("button", { name: "Unlink…", exact: true })
      await expect(unlinkAction).toBeVisible()
      expect(await unlinkAction.evaluate(button => {
        const column = button.closest("dd")
        return Boolean(column && button.getBoundingClientRect().right <= column.getBoundingClientRect().right + 1)
      })).toBe(true)
      await capture(accountPage, info, "account-oidc-linked-phone")

      await unlinkAction.click()
      const unlink = accountPage.getByRole("dialog", { name: "Unlink OpenID Connect" })
      await unlink.getByLabel("Current password").fill(newPassword)
      await unlink.getByRole("button", { name: "Unlink OpenID Connect" }).click()
      await expect(accountPage.getByText("OpenID Connect unlinked. Sign in with your local password.")).toBeVisible()
      expect((await accountPage.request.get(api + "/auth/sessions")).status()).toBe(401)
      await accountPage.getByLabel("Username").fill(credentials.username)
      await accountPage.getByLabel("Password", { exact: true }).fill(newPassword)
      await accountPage.getByRole("button", { name: "Sign in", exact: true }).click()
      await expect(accountPage.getByRole("button", { name: "Link…", exact: true })).toBeVisible()
    }

    await accountPage.getByRole("button", { name: "Sign out this session" }).click()
    await accountPage.getByRole("dialog", { name: "Sign out this browser?" }).getByRole("button", { name: "Sign out", exact: true }).click()
    await expect(accountPage.getByRole("heading", { name: "Sign in to Haku" })).toBeVisible()
    expect((await accountPage.request.get(api + "/auth/sessions")).status()).toBe(401)
  } finally {
    await local.close()
    await remote.close()
  }
})

test("Owner can inspect diagnostics and page through activity while Editors are denied", async ({ page, browser }, info) => {
  await openOwnerStudio(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const api = `${origin}/api/v1`
  const headers = { Origin: origin }
  const { items: spaces } = await (await page.request.get(api + "/spaces")).json()
  const home = spaces.find((space: { name: string }) => space.name === "Home")
  const display = await page.request.post(`${api}/spaces/${home.id}/displays`, { headers, data: { name: "Operations rehearsal" } })
  expect(display.status()).toBe(201)
  const { id: displayId } = await display.json()
  for (let index = 1; index <= 22; index++) {
    const renamed = await page.request.patch(`${api}/displays/${displayId}`, { headers, data: { name: `Operations rehearsal ${index}` } })
    expect(renamed.ok()).toBe(true)
  }
  const endpoint = env("HAKU_E2E_HOME_ASSISTANT_ORIGIN")
  const credential = env("HAKU_E2E_HOME_ASSISTANT_TOKEN")
  let { items: integrations } = await (await page.request.get(api + "/integrations")).json()
  if (!integrations.length && endpoint && credential) {
    const response = await page.request.post(api + "/integrations", { headers,
      data: { name: "Diagnostics provider", kind: "home-assistant", endpoint, credential } })
    expect(response.status()).toBe(201)
    integrations = [await response.json()]
  }

  await page.getByRole("link", { name: "Diagnostics", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Diagnostics", level: 1 })).toBeVisible()
  const report = await (await page.request.get(api + "/owner/diagnostics")).json()
  await expect(page.getByText(report.serverVersion, { exact: true })).toBeVisible()
  await expect(page.getByText("Active display connections", { exact: true })).toBeVisible()
  if (integrations.length) await expect(page.getByRole("list", { name: "Integration health" })
    .getByRole("link", { name: integrations[0].name, exact: true })).toBeVisible()
  await capture(page, info, "owner-diagnostics-desktop")

  await page.getByRole("link", { name: "Activity", exact: true }).click()
  const events = page.getByRole("list", { name: "Audit events" }).getByRole("listitem")
  await expect(events).toHaveCount(20)
  const { items } = await (await page.request.get(api + "/owner/audit?limit=20")).json()
  const rename = items.find((entry: { action: string }) => entry.action === "display.rename")
  expect(rename.targetIds).toEqual([displayId])
  const row = events.filter({ hasText: "Display renamed" }).first()
  await row.locator("summary").click()
  await expect(row.getByText(rename.requestId, { exact: true })).toBeVisible()
  await expect(row.getByText(displayId, { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await capture(page, info, "owner-activity-phone")
  await page.getByRole("button", { name: "Load older activity" }).click()
  await expect.poll(() => events.count()).toBeGreaterThan(20)
  await page.getByRole("button", { name: "Refresh activity" }).click()
  await expect(events).toHaveCount(20)

  if (editor.username) {
    const context = await browser.newContext({ baseURL: new URL("/studio/", origin).href, ignoreHTTPSErrors: insecure })
    try {
      const editorPage = await context.newPage()
      await signIn(editorPage, editor)
      for (const name of ["Diagnostics", "Activity"]) {
        await expect(editorPage.getByRole("link", { name, exact: true })).toHaveCount(0)
        await editorPage.goto(name.toLowerCase())
        await expect(editorPage).toHaveURL(/\/studio\/overview$/)
      }
      for (const endpoint of ["/owner/diagnostics", "/owner/audit"]) {
        expect((await editorPage.request.get(api + endpoint)).status()).toBe(403)
      }
    } finally {
      await context.close()
    }
  }
})

test("Studio saves editor drafts and parking, rejects stale writes, and generates missing layouts", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openOwnerStudio(page)
  const headers = { Origin: origin }
  const spaces = await (await page.request.get(`${origin}/api/v1/spaces`)).json()
  const home = spaces.items.find((item: { name: string }) => item.name === "Home")
  const registered = await page.request.post(`${origin}/api/v1/spaces/${home.id}/displays`, {
    headers, data: { name: "Draft editor panel" },
  })
  expect(registered.status()).toBe(201)
  const { id } = await registered.json()
  const draftUrl = `${origin}/api/v1/displays/${id}/draft`
  const launch = `displays/${id}?tab=pages`
  async function saveFromMenu() {
    await page.getByRole("button", { name: "More editor actions" }).click()
    await page.getByRole("menuitem", { name: "Save draft", exact: true }).click()
  }
  await page.goto(launch)
  await page.getByRole("link", { name: "Open editor" }).click()
  await expect(page.getByRole("heading", { name: "Draft editor panel", level: 1 })).toBeVisible()
  await page.getByRole("button", { name: "Add widget", exact: true }).click()
  await page.getByRole("dialog", { name: "Add widgets" }).getByRole("checkbox", { name: /^Light / }).first().click()
  await page.getByRole("dialog", { name: "Add widgets" }).getByRole("button", { name: "Add widget", exact: true }).click()
  await page.locator(".react-flow__node-widget").last().click({ button: "right" })
  await page.getByRole("menuitem", { name: "Unplace", exact: true }).click()
  await expect(page.getByText("1 unplaced", { exact: true })).toBeVisible()
  await expect(page.locator(".editor-parked-outline")).toBeVisible()
  await page.getByRole("button", { name: "Zoom out", exact: true }).click()
  await expect(page.locator(".editor-parked-label")).toBeInViewport({ ratio: 1 })
  await capture(page, info, "editor-parked-widget")
  await page.getByRole("button", { name: /^Review & publish/ }).click()
  const review = page.getByRole("dialog", { name: "Review and publish Draft editor panel" })
  await expect(review.getByText("Place or remove every unplaced widget in each enabled orientation before publishing.")).toBeVisible()
  await expect(review.getByText("0 allowed · 0 read-only · 1 unbound")).toBeVisible()
  await expect(review.getByRole("button", { name: "Publish", exact: true })).toBeDisabled()
  await capture(page, info, "review-unplaced")
  await review.getByRole("button", { name: "Cancel", exact: true }).click()
  await saveFromMenu()
  await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible()
  const saved = await (await page.request.get(draftUrl)).json() as {
    version: number; configuration: V1Configuration; parking: { instanceId: string; orientation: string }[]
  }
  const initialPage = saved.configuration.pages[0]!
  expect(saved.parking).toMatchObject([{ instanceId: initialPage.widgets[0]!.id, orientation: "landscape" }])
  expect(initialPage.layouts.landscape?.placements).toEqual([])
  await page.reload()
  await expect(page.getByText("1 unplaced", { exact: true })).toBeVisible()
  await expect(page.locator(".editor-parked-outline")).toHaveCount(1)

  // Copy the page to another display in the same Space; the copy lands in that display's saved draft.
  await page.locator(".react-flow__node-page").first().click({ button: "right", position: { x: 120, y: 140 } })
  await page.getByRole("menuitem", { name: "Copy to display…" }).click()
  const copyDialog = page.getByRole("dialog", { name: "Copy page" })
  await copyDialog.getByRole("combobox", { name: "Display" }).click()
  const option = page.getByRole("option").first()
  const targetName = (await option.textContent())!.trim()
  await option.click()
  await copyDialog.getByRole("button", { name: "Copy page", exact: true }).click()
  await expect(copyDialog).toHaveCount(0)
  await expect(page.getByText("Page copied", { exact: true })).toBeVisible()
  const homeDisplays = await (await page.request.get(`${origin}/api/v1/spaces/${home.id}/displays`)).json()
  const target = homeDisplays.items.find((item: { name: string }) => item.name === targetName)
  const targetDraft = await (await page.request.get(`${origin}/api/v1/displays/${target.id}/draft`)).json()
  expect(targetDraft.configuration.pages.some((item: { name: string }) => item.name.endsWith(" (copy)"))).toBe(true)

  // Add page adds the page at once and focuses its name on the canvas.
  await page.getByRole("button", { name: "Add page" }).click()
  const newName = page.locator('input[aria-label="Page name"]:focus')
  await expect(newName).toHaveCount(1)
  await newName.fill("Discard this page")
  await newName.press("Enter")
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Displays, back to Pages", exact: true }).click()
  await expect(page.getByRole("dialog", { name: "Leave the editor?" })).toBeVisible()
  await page.getByRole("button", { name: "Keep editing" }).click()

  const landscape = saved.configuration.profiles.landscape!
  saved.configuration.profiles.portrait = { ...landscape, widthCssPx: 480, heightCssPx: 800, cols: 6, rows: 10 }
  const otherSave = await page.request.put(draftUrl, { headers, data: { expectedVersion: saved.version, configuration: saved.configuration } })
  expect(otherSave.status()).toBe(200)
  const concurrent = await otherSave.json()
  expect(concurrent.parking).toEqual(saved.parking)
  const rejected = await page.request.post(`${origin}/api/v1/displays/${id}/publications`, {
    headers, data: { expectedVersion: concurrent.version, expectedRevisionId: null },
  })
  expect(rejected.status()).toBe(422)
  expect((await rejected.json()).issues).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: "MISSING_LAYOUT", path: "/configuration/pages/0/layouts/portrait" }),
  ]))
  await saveFromMenu()
  await expect(page.getByText("A newer draft is available. Your changes are still here.")).toBeVisible()
  await capture(page, info, "draft-conflict-desktop")
  await page.getByRole("button", { name: "Reload draft" }).click()
  await page.getByRole("button", { name: "Reload and discard" }).click()
  await expect(page.getByRole("button", { name: "Discard this page" })).toHaveCount(0)
  await page.getByRole("button", { name: "Generate missing layouts" }).click()
  await page.getByRole("button", { name: "Portrait", exact: true }).click()
  await expect(page.getByRole("button", { name: "Portrait", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByText("1 unplaced", { exact: true })).toHaveCount(0)
  await saveFromMenu()
  await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible()
  const generated = await (await page.request.get(draftUrl)).json()
  expect(generated.configuration.pages[0].layouts.portrait.placements).toEqual([
    { instanceId: initialPage.widgets[0]!.id, col: 0, row: 0, cols: 2, rows: 2 },
  ])
  expect(generated.parking).toEqual(saved.parking)
  await capture(page, info, "draft-portrait-desktop")
})

test("an assigned Editor publishes a Light to the paired reference display", async ({ page, browser }, info) => {
  const endpoint = env("HAKU_E2E_HOME_ASSISTANT_ORIGIN")
  const credential = env("HAKU_E2E_HOME_ASSISTANT_TOKEN")
  test.skip(!endpoint || !credential || !editor.username, "The disposable provider and an assigned Editor are required.")
  await openOwnerStudio(page)
  const headers = { Origin: origin }
  async function ownerCall(method: string, path: string, status: number, data?: unknown) {
    const response = await page.request.fetch(`${origin}/api/v1${path}`, { method, headers, data })
    expect(response.status(), `${method} ${path}`).toBe(status)
    return status === 204 ? undefined : response.json()
  }

  const { items: spaces } = await ownerCall("GET", "/spaces", 200)
  const home = spaces.find((space: { name: string }) => space.name === "Home")
  const { id: integrationId } = await ownerCall("POST", "/integrations", 201,
    { name: "Editor publication fixture", kind: "home-assistant", endpoint, credential, allowDeviceControl: false })
  const provider = `/integrations/${integrationId}`
  await expect.poll(async () => (await ownerCall("GET", provider, 200)).status).toBe("ready")
  const { items } = await ownerCall("GET", provider + "/resources", 200)
  const resource = items.find((item: { label: string }) => item.label === "Fixture desk light")
  const enablement = `${provider}/resources/${resource.id}/enabled`
  const { id } = await ownerCall("POST", `/spaces/${home.id}/displays`, 201, { name: "Kitchen light panel" })
  const displayPath = `/displays/${id}`
  const original: { version: number; configuration: V1Configuration } = await ownerCall("GET", displayPath + "/draft", 200)
  original.configuration.profiles.portrait = { ...original.configuration.profiles.landscape!, widthCssPx: 480, heightCssPx: 800, cols: 6, rows: 10 }
  for (const page of original.configuration.pages) page.layouts.portrait = { type: "grid", placements: [] }
  const updated = await ownerCall("PUT", displayPath + "/draft", 200, { expectedVersion: original.version, configuration: original.configuration })
  const baseline = await ownerCall("POST", displayPath + "/publications", 201, { expectedVersion: updated.version, expectedRevisionId: null })
  const { pairingUrl } = await ownerCall("POST", displayPath + "/pairing-links", 201)
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: insecure, viewport: { width: 800, height: 480 } })
  const author = await browser.newContext({ baseURL: new URL("/studio/", origin).href, ignoreHTTPSErrors: insecure, viewport: { width: 1440, height: 900 } })
  try {
    const displayPage = await kiosk.newPage()
    await confirmPairing(displayPage, pairingUrl)
    await expect.poll(async () => (await (await kiosk.request.get(`${origin}/api/v1/runtime/session`)).json()).activeRevisionId).toBe(baseline.id)
    const studio = await author.newPage()
    await signIn(studio, editor)
    await studio.goto(`displays/${id}?tab=pages`)
    await expect(studio.getByRole("button", { name: "Display actions" })).toHaveCount(0)
    await studio.getByRole("link", { name: "Open editor" }).click()
    const reviewToggle = studio.getByRole("button", { name: /^Review & publish/ })
    await expect(studio.getByText("No unpublished changes", { exact: false })).toBeVisible()
    await expect(reviewToggle).toBeDisabled()
    await studio.getByRole("button", { name: "Add page" }).click()
    const newName = studio.locator('input[aria-label="Page name"]:focus')
    await expect(newName).toHaveCount(1)
    await newName.fill("Lights")
    await newName.press("Enter")
    await studio.getByRole("button", { name: "Add widget to Lights" }).click()
    await studio.getByRole("dialog", { name: "Add widgets" }).getByRole("checkbox", { name: /^Light / }).first().click()
    await studio.getByRole("dialog", { name: "Add widgets" }).getByRole("button", { name: "Add widget", exact: true }).click()
    const review = studio.getByRole("dialog", { name: "Review and publish Kitchen light panel" })
    await reviewToggle.click()
    await expect(review.getByRole("button", { name: "Publish", exact: true })).toBeDisabled()
    await review.getByRole("button", { name: /Choose a light/ }).click()
    const inspector = studio.getByRole("complementary", { name: "Widget inspector" })
    await inspector.getByRole("combobox", { name: "Resource" }).click()
    // Resources are server-wide, so earlier fixtures with the same lights appear under their own integration.
    await studio.getByRole("group", { name: "Editor publication fixture" }).getByRole("option", { name: "Fixture desk light" }).click()
    await inspector.getByRole("textbox", { name: "Widget label" }).fill("Desk light")
    await inspector.getByRole("heading", { name: "Light", exact: true }).click()
    await expect(studio.getByRole("button", { name: "Studio preferences" })).toBeVisible()
    await capture(studio, info, "editor-bind-desktop")
    await studio.setViewportSize({ width: 1024, height: 768 })
    await expect(reviewToggle).toBeInViewport()
    const tabletInspector = await inspector.boundingBox()
    const tabletCanvas = await studio.getByRole("region", { name: "Editor workspace", exact: true }).boundingBox()
    expect(tabletInspector).toMatchObject({ x: 724, y: 56, width: 300 })
    expect(tabletCanvas).toMatchObject({ x: 0, y: 56, width: 724 })
    await capture(studio, info, "editor-bind-tablet")
    await studio.locator(".react-flow__node-widget .editor-widget[data-selected=true]").click({ button: "right" })
    await studio.getByRole("menuitem", { name: "Unplace", exact: true }).click()
    const tabletActions = studio.getByRole("group", { name: "Editor actions" })
    await expect(tabletActions.getByText("1 unplaced", { exact: true })).toBeVisible()
    const orientationBounds = await studio.getByRole("group", { name: "Orientation", exact: true }).boundingBox()
    const actionsBounds = await tabletActions.boundingBox()
    expect(orientationBounds?.y).toBe(80)
    expect(actionsBounds?.y).toBe(80)
    expect(actionsBounds?.height).toBe(32)
    await studio.getByRole("button", { name: "Undo", exact: true }).click()
    await studio.setViewportSize({ width: 1440, height: 900 })
    await reviewToggle.click()
    await expect(review.getByText("0 allowed · 1 read-only · 0 unbound")).toBeVisible()
    await expect(review.getByText("Desk light added to Lights")).toBeVisible()
    await capture(studio, info, "review-and-publish")

    // Disable the resource after Studio has reviewed the draft, so the authoritative check rejects the new binding.
    await ownerCall("PUT", enablement, 200, { enabled: false })
    await review.getByRole("button", { name: "Publish", exact: true }).click()
    await expect(review.getByText("Choose an active, enabled resource.")).toBeVisible()
    expect((await ownerCall("GET", displayPath, 200)).activeRevisionId).toBe(baseline.id)
    await ownerCall("PUT", enablement, 200, { enabled: true })
    await review.getByRole("button", { name: "Cancel", exact: true }).click()
    await reviewToggle.click()
    await review.getByRole("button", { name: "Publish", exact: true }).click()
    await expect(review).toHaveCount(0)
    const active = await ownerCall("GET", displayPath, 200)
    expect(active.activeRevisionId).not.toBe(baseline.id)
    await expect(studio.locator("time")).toHaveAttribute("datetime", active.publishedAt)
    await expect(studio.getByText("No unpublished changes", { exact: false })).toBeVisible()
    await expect(reviewToggle).toBeDisabled()
    await capture(studio, info, "published-no-changes")
    await studio.getByRole("button", { name: "Live", exact: true }).click()
    await expect(studio.locator(".editor-grid-guides")).toHaveCount(0)
    await expect(reviewToggle).toHaveCount(0)
    await capture(studio, info, "editor-live-view")
    await studio.getByRole("button", { name: "Draft", exact: true }).click()

    await studio.locator(".react-flow__node-widget .editor-widget[data-selected=true]").click({ button: "right" })
    await studio.getByRole("menuitem", { name: "Move to page" }).click()
    await studio.getByRole("menu", { name: "Move to page" }).getByRole("menuitem", { name: "Home", exact: true }).click()
    await reviewToggle.click()
    await expect(review.getByText("Desk light moved to Home")).toBeVisible()
    await capture(studio, info, "review-named-move")
    await review.getByRole("button", { name: "Cancel", exact: true }).click()
    await studio.getByRole("button", { name: "Undo" }).click()
    await expect(reviewToggle).toBeDisabled()

    const editorUrl = studio.url()
    await author.grantPermissions(["clipboard-read", "clipboard-write"], { origin })
    await studio.setViewportSize({ width: 390, height: 844 })
    await studio.getByRole("tab", { name: "Lights" }).click()
    await expect(studio.getByRole("tabpanel", { name: "Lights", exact: true }).getByText("Desk light")).toBeVisible()
    await expect(studio.getByRole("button", { name: "Save draft", exact: true })).toHaveCount(0)
    await capture(studio, info, "editor-preview-phone")
    await studio.getByRole("button", { name: "Copy editor link" }).click()
    await expect(studio.getByText("Editor link copied.")).toBeVisible()
    expect(await studio.evaluate(() => navigator.clipboard.readText())).toBe(editorUrl)
    await studio.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new DOMException("Clipboard denied", "NotAllowedError"))
    })
    await studio.getByRole("button", { name: "Copy editor link" }).click()
    const link = studio.getByRole("textbox", { name: "Editor link", exact: true })
    await expect(link).toBeFocused()
    await expect(link).toHaveValue(editorUrl)
    expect(await link.evaluate((input: HTMLInputElement) => [input.selectionStart, input.selectionEnd])).toEqual([0, editorUrl.length])

    await expect(displayPage.getByRole("button", { name: "Next", exact: true })).toBeEnabled()
    await displayPage.keyboard.press("ArrowRight")
    const control = displayPage.getByRole("switch", { name: "Desk light power" })
    // A read-only light is a readout with no switch.
    const expectReadOnly = async () => {
      await expect(control).toHaveCount(0)
      await expect(displayPage.getByRole("article", { name: "Desk light" }).getByText("Read-only", { exact: true })).toBeVisible()
    }
    await expectReadOnly()
    await capture(displayPage, info, "reference-display-read-only")

    await ownerCall("PUT", provider + "/write-policy", 200, { allowDeviceControl: true })
    await expect(control).toBeEnabled()
    const first = await control.getAttribute("aria-checked")
    await control.click()
    await expect.poll(async () => {
      const snapshot = await kiosk.request.get(`${origin}/api/v1/runtime/snapshot?revisionId=${active.activeRevisionId}`)
      return String((await snapshot.json()).widgets[0]?.inputs.light.value?.isOn)
    }).toBe(first === "true" ? "false" : "true")
    await ownerCall("PUT", provider + "/write-policy", 200, { allowDeviceControl: false })
    await expectReadOnly()
    expect((await ownerCall("GET", displayPath, 200)).activeRevisionId).toBe(active.activeRevisionId)
    await studio.setViewportSize({ width: 1440, height: 900 })
    await studio.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Displays, back to Pages", exact: true }).click()
    await expect(studio).toHaveURL(`/studio/displays/${id}?tab=pages`)
    await studio.getByRole("tab", { name: "Publication history" }).click()
    await expect(studio.getByRole("list", { name: "Published revisions" }).getByRole("listitem")).toHaveCount(2)
  } finally {
    await author.close()
    await kiosk.close()
  }
})
