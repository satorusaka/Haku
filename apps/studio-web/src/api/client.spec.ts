import { afterEach, expect, it, vi } from "vitest"
import type { V1RuntimeSnapshot } from "@haku/contracts"
import { studioApi } from "./client"

afterEach(() => vi.unstubAllGlobals())

const displayId = "00000000-0000-4000-8000-000000000001"
const revisionId = "00000000-0000-4000-8000-000000000002"
const configuration = { formatVersion: 1, defaultOrientation: "landscape", profiles: {}, pages: [], pageOrder: [], homePageId: null }
const live = { revisionId, projectionVersion: 0, configuration, navigation: null, widgets: [] }

function answer(snapshot: unknown) {
  const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify({ displayId, snapshot }), { headers: { "content-type": "application/json" } }))
  vi.stubGlobal("fetch", fetch)
  return fetch
}

it("reads a display's live values without the widget packages it already has", async () => {
  const known = { ...live, definitions: [{ definitionId: "haku.light" }] } as unknown as V1RuntimeSnapshot
  const fetch = answer(live)
  const { snapshot } = await studioApi.ownerDisplayLive(displayId, known)
  expect(fetch.mock.calls[0]![0]).toBe(`/api/v1/owner/displays/${displayId}/live?known=${revisionId}`)
  expect(snapshot!.definitions).toBe(known.definitions)
})

it("takes the packages the server sends for another revision", async () => {
  const known = { ...live, revisionId: displayId, definitions: [{ definitionId: "haku.light" }] } as unknown as V1RuntimeSnapshot
  answer({ ...live, definitions: [] })
  expect((await studioApi.ownerDisplayLive(displayId, known)).snapshot!.definitions).toEqual([])
})
