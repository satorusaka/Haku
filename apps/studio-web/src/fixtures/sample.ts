// Shared sample cast from direction.md: workspace "Home lab", Kai (Owner) and Mika (Editor),
// Spaces Home, Kitchen and Studio flat, and four displays. All sample data is invented.

export const sampleSpaces = [
  { id: "5b0c6a8e-1f2d-4c3b-9a7e-000000000001", name: "Home", archived: false },
  { id: "5b0c6a8e-1f2d-4c3b-9a7e-000000000002", name: "Kitchen", archived: false },
  { id: "5b0c6a8e-1f2d-4c3b-9a7e-000000000003", name: "Studio flat", archived: false },
]

const [home, kitchen, studioFlat] = sampleSpaces as [typeof sampleSpaces[number], typeof sampleSpaces[number], typeof sampleSpaces[number]]

export type SampleDisplay = {
  id: string
  spaceId: string
  name: string
  activeRevisionId: string | null
  lastSeenAt: string | null
  archived: boolean
}

/** Relative to a fixed "now" so screenshots stay stable. */
export const sampleNow = new Date("2026-11-24T14:22:00Z")
const ago = (minutes: number) => new Date(sampleNow.getTime() - minutes * 60_000).toISOString()

export const sampleDisplays: SampleDisplay[] = [
  { id: "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e10", spaceId: kitchen.id, name: "Kitchen panel", activeRevisionId: "9a1f4c2e-5b6d-4e7f-8a9b-0c1d2e3f4a19", lastSeenAt: ago(0), archived: false },
  { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c07", spaceId: home.id, name: "Hallway clock", activeRevisionId: "9a1f4c2e-5b6d-4e7f-8a9b-0c1d2e3f4a07", lastSeenAt: ago(180), archived: false },
  { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d03", spaceId: home.id, name: "Bedroom", activeRevisionId: "9a1f4c2e-5b6d-4e7f-8a9b-0c1d2e3f4a03", lastSeenAt: ago(60 * 26), archived: false },
  { id: "3c4d5e6f-7a8b-4c9d-0e1f-2a3b4c5d6e02", spaceId: studioFlat.id, name: "Office portrait", activeRevisionId: null, lastSeenAt: null, archived: false },
]

export const spaceName = (spaceId: string) => sampleSpaces.find(space => space.id === spaceId)?.name ?? "Unknown Space"
