import { defineCapability } from 'haku-sdk/extension'

const text = (maxLength: number, more: { nullable?: true; format?: 'picture' } = {}) => ({ type: 'string' as const, maxLength, ...more })
const story = {
  title: text(160), source: text(80),
  /** When the feed says it was published, or null when it doesn't. */
  at: text(32, { nullable: true }),
  image: text(500, { nullable: true, format: 'picture' }),
}

/** One feed, or all of them together: the newest story, and the newest 20. */
export const headlines = defineCapability({
  name: 'haku.feeds.headlines.v1',
  report: {
    type: 'object', required: ['name', 'title', 'source', 'at', 'image', 'summary', 'items'],
    properties: {
      name: text(80), ...story, summary: text(240),
      items: { type: 'array', maxItems: 20, items: { type: 'object', required: ['title', 'source', 'at', 'image'], properties: story } },
    },
  },
  actions: {},
})
