export type DisplayFixture = {
  id: string
  name: string
  space: string
  profile: { size: string; orientation: "Landscape" | "Portrait" } | null
  pages: number
  published: string | null
  lastSeen: string
  online: boolean
  paired: boolean
}

const pairingCode = "7Q4M-NV2K-81XD-QF6T"

export const displaySpaces = ["Home", "Kitchen", "Studio flat"] as const

export const sampleDisplays: DisplayFixture[] = [
  { id: "kitchen-panel", name: "Kitchen panel", space: "Kitchen", profile: { size: "800 × 480", orientation: "Landscape" }, pages: 4, published: "r019", lastSeen: "Just now", online: true, paired: true },
  { id: "hallway-clock", name: "Hallway clock", space: "Home", profile: { size: "480 × 800", orientation: "Portrait" }, pages: 2, published: "r007", lastSeen: "3 h ago", online: false, paired: true },
  { id: "bedroom", name: "Bedroom", space: "Home", profile: { size: "800 × 480", orientation: "Landscape" }, pages: 1, published: "r003", lastSeen: "1 day ago", online: false, paired: true },
  { id: "office-portrait", name: "Office portrait", space: "Studio flat", profile: { size: "480 × 800", orientation: "Portrait" }, pages: 1, published: "r002", lastSeen: "2 days ago", online: false, paired: true },
]

export function newFixtureDisplay(name: string, space: string, sequence: number): DisplayFixture {
  // The first created display uses the pairing fixture ID from the composites review.
  const suffix = (0x3f1c2b9d6e10 + sequence).toString(16)
  return {
    id: `0f8e2c1a-7d4b-4e55-9a77-${suffix}`,
    name,
    space,
    profile: null,
    pages: 0,
    published: null,
    lastSeen: "Never",
    online: false,
    paired: false,
  }
}

export function fixtureLaunchUrl(display: DisplayFixture) {
  return `https://haku.example/display/${display.id}`
}

export function fixturePairingUrl(display: DisplayFixture) {
  return `${fixtureLaunchUrl(display)}#pair=${pairingCode}`
}
