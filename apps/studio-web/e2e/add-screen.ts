import { expect, type Page } from "@playwright/test"

/**
 * Every kiosk opens /display (HAK-406): the new screen shows a code, the Owner adds it onto the display by that code,
 * and the screen collects its pairing. owner is a page signed in as the Owner.
 */
export async function addScreen(owner: Page, screen: Page, displayId: string, origin: string) {
  await screen.goto(origin + "/display")
  const code = screen.locator(".pairing-code")
  await expect(code).toBeVisible()
  const shown = (await code.getAttribute("aria-label"))!.replace(/^Code /, "").replaceAll(" ", "")
  const claimed = screen.waitForResponse(response => response.url().endsWith("/api/v1/display-requests/current/claim"))
  const approved = await owner.request.post(`${origin}/api/v1/display-requests/approve`, {
    headers: { Origin: origin }, data: { code: shown, target: { kind: "existing", displayId } },
  })
  expect(approved.status()).toBe(200)
  expect((await claimed).status()).toBe(201)
}
