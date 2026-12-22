import type { APIRequestContext } from "@playwright/test"

/** What a connection to Home Assistant is made of here: the provider this server offers for it (HAK-573). */
export async function homeAssistant(request: APIRequestContext, origin: string) {
  const { items } = await (await request.get(`${origin}/api/v1/integration-providers`)).json() as { items: { title: string; kind: string; extensionId: string | null }[] }
  const { kind, extensionId } = items.find(item => item.title === "Home Assistant")!
  return { kind, extensionId }
}
