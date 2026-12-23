import { defineCapability } from 'haku-sdk/extension'

const text = (maxLength: number) => ({ type: 'string' as const, maxLength })
const count = { type: 'number' as const, minimum: 0, nullable: true }
/** Six months, since a widget names a list's items one by one and only the first ten. */
const halfYear = {
  type: 'array' as const, maxItems: 6,
  items: { type: 'object' as const, required: ['label', 'count', 'share'], properties: { label: text(4), count: { type: 'number' as const, minimum: 0 }, share: { type: 'number' as const, minimum: 0, maximum: 1 } } },
}

/** What the account behind the key has in Immich. */
export const library = defineCapability({
  name: 'haku.immich.library.v1',
  report: {
    type: 'object',
    required: ['needs', 'owner', 'photos', 'videos', 'albums', 'people', 'month', 'year', 'early', 'late', 'free', 'freeUnit', 'usedShare'],
    properties: {
      /** The permission to turn on for the key before Immich counts photos. The counts are null until then. */
      needs: { ...text(40), nullable: true },
      owner: { ...text(80), nullable: true },
      photos: count, videos: count, albums: count, people: count,
      /** Photos taken this month and this year. */
      month: count, year: count,
      /** The last twelve months by when the photos were taken, this month last. `share` is against the busiest one. */
      early: halfYear, late: halfYear,
      /** The disk Immich keeps its photos on, or null when the key can't see it. */
      free: count, freeUnit: { ...text(2), nullable: true }, usedShare: { type: 'number', minimum: 0, maximum: 100, nullable: true },
    },
  },
  actions: {},
})
