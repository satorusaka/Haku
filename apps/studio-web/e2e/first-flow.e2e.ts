import { expect, test, type Browser, type Page } from "@playwright/test"

const env = (name: string) => process.env[name] ?? ""
const owner = { username: env("HAKU_E2E_OWNER_USERNAME"), password: env("HAKU_E2E_OWNER_PASSWORD") }
const editor = { username: env("HAKU_E2E_EDITOR_USERNAME"), password: env("HAKU_E2E_EDITOR_PASSWORD") }

test.skip(!process.env.HAKU_E2E_ORIGIN || !owner.username, "Set HAKU_E2E_ORIGIN and the Owner credentials to run the rehearsal.")

async function signIn(page: Page, account: { username: string; password: string }) {
  await page.goto("sign-in")
  await page.getByLabel("Username").fill(account.username)
  await page.getByLabel("Password", { exact: true }).fill(account.password)
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page.getByRole("heading", { name: "Displays", level: 1 })).toBeVisible()
}

/** A separate browser profile opens the link and confirms pairing on the display runtime. */
async function redeem(browser: Browser, pairingUrl: string) {
  const kiosk = await browser.newContext({ ignoreHTTPSErrors: process.env.HAKU_E2E_INSECURE_TLS === "1" })
  const page = await kiosk.newPage()
  await page.goto(pairingUrl)
  const confirm = page.getByRole("button", { name: "Confirm pairing" })
  await confirm.waitFor({ timeout: 15_000 }).catch(async error => {
    console.log("Display runtime showed:", (await page.locator("body").innerText()).slice(0, 400))
    throw error
  })
  await confirm.click()
  await expect(page.getByRole("button", { name: "Confirm pairing" })).toHaveCount(0, { timeout: 15_000 })
  return kiosk
}

async function activePairings(page: Page, displayId: string) {
  const response = await page.request.get(new URL(`/api/v1/displays/${displayId}/pairings`, process.env.HAKU_E2E_ORIGIN).href)
  expect(response.ok()).toBe(true)
  const { items } = (await response.json()) as { items: Array<{ id: string; revokedAt: string | null }> }
  return items.filter(p => p.revokedAt === null).map(p => p.id)
}

test("Owner signs in locally, creates a display, pairs it and opens Overview", async ({ page, browser }) => {
  await signIn(page, owner)
  const name = `Rehearsal ${Date.now()}`
  await page.getByRole("button", { name: "New display" }).click()
  const create = page.getByRole("dialog", { name: "New display" })
  await create.getByLabel("Display name").fill(name)
  const space = create.getByRole("combobox", { name: "Space" })
  if (await space.count()) {
    await space.click()
    await page.getByRole("option").first().click()
  }
  await create.getByRole("button", { name: "Create display" }).click()

  const pair = page.getByRole("dialog", { name: `Pair ${name}` })
  const pairingUrl = await page.getByRole("textbox", { name: "Pairing link" }).inputValue()
  expect(new URL(pairingUrl).pathname).toMatch(/^\/display\/[0-9a-f-]{36}$/)
  const kiosk = await redeem(browser, pairingUrl)
  await expect(pair.getByText(`${name} is paired.`)).toBeVisible({ timeout: 15_000 })
  await pair.getByRole("button", { name: "View display details" }).click()
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible()
  await expect(page.getByText("Paired since")).toBeVisible()
  await kiosk.close()
})

test("replacement keeps the current pairing until the new link is redeemed", async ({ page, browser }) => {
  await signIn(page, owner)
  await page.getByRole("link", { name: /Rehearsal/ }).first().click()
  const displayId = new URL(page.url()).pathname.split("/").at(-1)!
  const before = await activePairings(page, displayId)
  expect(before).toHaveLength(1)

  await page.getByRole("button", { name: "Pair replacement" }).click()
  const pairingUrl = await page.getByRole("textbox", { name: "Pairing link" }).inputValue()
  expect(await activePairings(page, displayId)).toEqual(before)

  const kiosk = await redeem(browser, pairingUrl)
  await expect(page.getByRole("dialog").getByText(/is paired\./)).toBeVisible({ timeout: 15_000 })
  const after = await activePairings(page, displayId)
  expect(after).toHaveLength(1)
  expect(after[0]).not.toBe(before[0])
  await kiosk.close()
})

test("Editors see only their Spaces and can't create or pair", async ({ page }) => {
  test.skip(!editor.username, "Set the Editor credentials to check Space isolation.")
  await signIn(page, editor)
  // The rehearsal seeds Hallway clock in the Editor's Space and Office portrait in a Space they aren't in.
  await expect(page.getByRole("link", { name: "Hallway clock" })).toBeVisible()
  await expect(page.getByText("Office portrait")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "New display" })).toHaveAttribute("aria-disabled", "true")
  await page.getByRole("button", { name: "Actions for Hallway clock" }).click()
  await expect(page.getByRole("menuitem", { name: /Pair display/ })).toHaveAttribute("aria-disabled", "true")
  await page.keyboard.press("Escape")
  await page.getByRole("link", { name: "Hallway clock" }).click()
  await expect(page.getByRole("heading", { name: "Status" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Pairing" })).toHaveCount(0)
})

test("OpenID Connect hands off to the configured issuer", async ({ page }) => {
  test.skip(!process.env.HAKU_E2E_OIDC_ISSUER, "Set HAKU_E2E_OIDC_ISSUER when OIDC is configured.")
  await page.goto("sign-in")
  await page.getByRole("button", { name: "Continue with OpenID Connect" }).click()
  await expect(page).toHaveURL(new RegExp(`^${process.env.HAKU_E2E_OIDC_ISSUER!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`))
})
