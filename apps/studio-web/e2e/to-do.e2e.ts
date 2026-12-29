import { expect, test } from "@playwright/test"
import type { V1Configuration } from "@haku/contracts"
import { addScreen } from "./add-screen.ts"
import { homeAssistant } from "./home-assistant"

const origin = process.env.HAKU_E2E_ORIGIN ?? ""
const session = process.env.HAKU_E2E_OWNER_SESSION
const endpoint = process.env.HAKU_E2E_LISTS_HOME_ASSISTANT_ORIGIN
const credential = process.env.HAKU_E2E_LISTS_HOME_ASSISTANT_TOKEN

test.skip(!origin || !session, "Use the disposable rehearsal.")

type Task = { summary: string; status: string }

test("tasks of two joined lists are ticked on the display, each in the list it came from", async ({ page, browser }, info) => {
  test.skip(!endpoint || !credential, "The disposable provider needs a private IPv4 interface.")
  await page.context().addCookies([{ name: "haku_session", value: session!, url: origin, secure: true, httpOnly: true }])
  async function send(method: string, path: string, status: number, data?: unknown) {
    const response = await page.request.fetch(`${origin}/api/v1${path}`, { method, headers: { Origin: origin }, data })
    expect(response.status(), `${method} ${path}: ${await response.text()}`).toBe(status)
    return response.json()
  }
  const finished = async (list: string) => ((await (await page.request.get(`${origin}/__rehearsal/lists`)).json())[list] as Task[])
    .filter(({ status }) => status === "completed").map(({ summary }) => summary)

  const { items: spaces } = await send("GET", "/spaces", 200)
  const space = spaces.find((item: { name: string }) => item.name === "Home")
  const { id: connection } = await send("POST", "/integrations", 201, { name: "Lists fixture", ...await homeAssistant(page.request, origin), endpoint, credential, allowDeviceControl: true })
  await expect.poll(async () => (await send("GET", `/integrations/${connection}`, 200)).status).toBe("ready")
  const { items: resources } = await send("GET", `/integrations/${connection}/resources`, 200)
  const list = (label: string) => resources.find((item: { label: string }) => item.label === label).id as string
  const { items: catalog } = await send("GET", "/widgets?limit=1000", 200)
  const widget = (key: string) => catalog.find((item: { key: string }) => item.key === key).id as string
  const { id } = await send("POST", `/spaces/${space.id}/displays`, 201, { name: "Kitchen lists", screen: { widthCssPx: 1280, heightCssPx: 800 } })
  const { version, configuration } = await send("GET", `/displays/${id}/draft`, 200) as { version: number; configuration: V1Configuration }
  const home = configuration.pages[0]!
  const toDo = crypto.randomUUID(), shopping = crypto.randomUUID()
  home.widgets.push(
    { id: toDo, definitionId: widget("haku.to-do"), settings: {}, bindings: { lists: [list("Fixture home"), list("Fixture work")] } },
    { id: shopping, definitionId: widget("haku.shopping"), settings: {}, bindings: { lists: [list("Fixture groceries")] } },
  )
  home.layouts.landscape!.placements.push({ instanceId: toDo, col: 0, row: 0, cols: 4, rows: 4 }, { instanceId: shopping, col: 4, row: 0, cols: 4, rows: 4 })
  const saved = await send("PUT", `/displays/${id}/draft`, 200, { expectedVersion: version, configuration })
  await send("POST", `/displays/${id}/publications`, 201, { expectedVersion: saved.version, expectedRevisionId: null })

  const kiosk = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 800 } })
  try {
    const display = await kiosk.newPage()
    await addScreen(page, display, id, origin)
    const tasks = display.getByRole("article").first()
    await expect(tasks).toContainText(/5\s*left/)
    // Tomorrow's task waits for tomorrow.
    await expect(tasks.getByText("Renew the library books")).toHaveCount(0)
    await display.screenshot({ path: info.outputPath("to-do.png") })

    // Two ticks right after each other, one in each list.
    await tasks.getByRole("switch").filter({ hasText: "Water the balcony plants" }).click()
    await tasks.getByRole("switch").filter({ hasText: "Call the dentist" }).click()
    await display.screenshot({ path: info.outputPath("to-do-ticked.png") })
    await expect.poll(() => finished("todo.home")).toEqual(["Water the balcony plants"])
    await expect.poll(() => finished("todo.work")).toEqual(["Call the dentist"])
    await expect(tasks).toContainText(/3\s*left/)
    await expect(tasks.getByText("Water the balcony plants")).toHaveCount(0)

    const pills = display.getByRole("article").nth(1)
    await pills.getByRole("switch").filter({ hasText: "Spinach" }).click()
    await expect.poll(() => finished("todo.groceries")).toEqual(["Spinach"])
    await expect(pills).toContainText(/5\s*left/)
    await display.screenshot({ path: info.outputPath("to-do-after.png") })
  } finally {
    await kiosk.close()
  }
})

test("a calendar server's to-do lists are chosen in Studio and ticked on the display", async ({ page, browser }, info) => {
  await page.context().addCookies([{ name: "haku_session", value: session!, url: origin, secure: true, httpOnly: true }])
  async function send(method: string, path: string, status: number, data?: unknown) {
    const response = await page.request.fetch(`${origin}/api/v1${path}`, { method, headers: { Origin: origin }, data })
    expect(response.status(), `${method} ${path}: ${await response.text()}`).toBe(status)
    return response.json()
  }
  const file = async (list: string, title: string) => ((await (await page.request.get(`${origin}/__rehearsal/task-files/${list}`)).json()) as string[]).find(text => text.includes(title))!

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("integrations/new")
  await page.getByRole("button", { name: /^(Connect|Add another) Calendar$/ }).click()
  const connect = page.getByRole("dialog", { name: "Connect Calendar" })
  await connect.getByRole("radio", { name: "Other" }).click()
  await connect.getByLabel("Calendar link or server address").fill("cloud.example.com")
  await expect(connect.getByText("Found a calendar server")).toBeVisible()
  await connect.getByLabel("Username").fill("alex@example.com")
  await connect.getByLabel("Password").fill("abcd-efgh-ijkl-mnop")
  await connect.getByRole("button", { name: "Sign in" }).click()
  await connect.getByRole("list", { name: "Calendars" }).getByRole("checkbox", { name: "Personal" }).click()
  const lists = connect.getByRole("list", { name: "To-do lists" })
  await lists.getByRole("checkbox", { name: "Personal" }).click()
  await lists.getByRole("checkbox", { name: "Groceries" }).click()
  await page.screenshot({ path: info.outputPath("choose.png") })
  const created = page.waitForResponse(response => response.url() === `${origin}/api/v1/integrations` && response.request().method() === "POST")
  await connect.getByRole("button", { name: "Connect", exact: true }).click()
  const { id: connection, allowDeviceControl } = await (await created).json()
  expect(allowDeviceControl).toBe(true)
  await expect.poll(async () => (await send("GET", `/integrations/${connection}`, 200)).status).toBe("ready")

  const { items: resources } = await send("GET", `/integrations/${connection}/resources`, 200) as { items: { id: string; label: string; capabilities: unknown[] }[] }
  const list = (label: string) => resources.find(item => item.label === label && JSON.stringify(item.capabilities).includes("tasks.list.v1"))!.id
  const { items: catalog } = await send("GET", "/widgets?limit=1000", 200)
  const widget = (key: string) => catalog.find((item: { key: string }) => item.key === key).id as string
  const { items: spaces } = await send("GET", "/spaces", 200)
  const { id } = await send("POST", `/spaces/${spaces.find((item: { name: string }) => item.name === "Home").id}/displays`, 201, { name: "Server lists", screen: { widthCssPx: 1280, heightCssPx: 800 } })
  const { version, configuration } = await send("GET", `/displays/${id}/draft`, 200) as { version: number; configuration: V1Configuration }
  const home = configuration.pages[0]!
  const toDo = crypto.randomUUID(), shopping = crypto.randomUUID()
  home.widgets.push(
    { id: toDo, definitionId: widget("haku.to-do"), settings: {}, bindings: { lists: [list("Personal")] } },
    { id: shopping, definitionId: widget("haku.shopping"), settings: {}, bindings: { lists: [list("Groceries")] } },
  )
  home.layouts.landscape!.placements.push({ instanceId: toDo, col: 0, row: 0, cols: 4, rows: 4 }, { instanceId: shopping, col: 4, row: 0, cols: 4, rows: 4 })
  const saved = await send("PUT", `/displays/${id}/draft`, 200, { expectedVersion: version, configuration })
  await send("POST", `/displays/${id}/publications`, 201, { expectedVersion: saved.version, expectedRevisionId: null })

  const kiosk = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })
  try {
    const display = await kiosk.newPage()
    await addScreen(page, display, id, origin)
    const tasks = display.getByRole("article").first()
    await expect(tasks).toContainText(/3\s*left/)
    await display.screenshot({ path: info.outputPath("server-lists.png") })
    await tasks.getByRole("switch").filter({ hasText: "Water the balcony plants" }).click()
    await tasks.getByRole("switch").filter({ hasText: "Call the dentist" }).click()
    await display.getByRole("article").nth(1).getByRole("switch").filter({ hasText: "Spinach" }).click()
    await expect.poll(() => file("personal", "Call the dentist")).toContain("STATUS:COMPLETED")
    await expect.poll(() => file("groceries", "Spinach")).toContain("STATUS:COMPLETED")
    // A repeating task goes on to next week instead.
    expect(await file("personal", "Water the balcony plants")).not.toContain("COMPLETED")
    await expect(tasks).toContainText(/1\s*left/)
    await display.waitForTimeout(1500)
    await display.screenshot({ path: info.outputPath("server-lists-ticked.png") })
  } finally {
    await kiosk.close()
  }

  await page.goto(`integrations/${connection}?tab=settings`)
  await expect(page.getByText("alex@example.com · 1 calendar and 2 lists")).toBeVisible()
  await page.screenshot({ path: info.outputPath("settings.png") })
})
