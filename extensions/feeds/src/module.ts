import { defineRuntimeModule, type RuntimeContext, type RuntimeSettingAddress } from 'haku-sdk/runtime'
import { headlines } from './capability.ts'
import { feedLink, readFeed, type Story } from './feed.ts'

type Settings = { feeds: readonly RuntimeSettingAddress[] | null }
type Context = RuntimeContext<Settings>
type Kept = { stories: Story[]; etag?: string; modified?: string; size: number; readAt: number; triedAt: number; problem?: string }

const capability = headlines.name
const minute = 60_000
/** Haku lets a module make 4 requests at once; one stays free for naming a link the Owner pastes. */
const together = 3
/** The most feeds read in one refresh. A refresh has 250 ms of processor time, and a long feed takes up to 40. */
const perRefresh = 5
/** And the most text, in characters: feeds longer than usual wait their turn over more refreshes. */
const textPerRefresh = 600_000
/** How often one feed is asked for news. */
const every = 14 * minute
/** How long a feed that stopped answering keeps showing what it last had. */
const lasts = 3 * 60 * minute
/** The most one refresh may answer with is 256 KiB. */
const mostText = 240_000

/** What each feed last had, by its id. It starts empty with the module, which Haku starts again when a link changes. */
const kept = new Map<string, Kept>()

async function read(ctx: Context, id: string) {
  const before = kept.get(id)
  try {
    const headers: Record<string, string> = { accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5' }
    if (before?.etag) headers['if-none-match'] = before.etag
    if (before?.modified) headers['if-modified-since'] = before.modified
    const answer = await ctx.fetch(ctx.address('feeds', id), { headers })
    const now = ctx.now()
    if (answer.status === 304 && before) { kept.set(id, { ...before, readAt: now, triedAt: now, problem: undefined }); return }
    if (!answer.ok) throw new Error(`its link answered ${answer.status}.`)
    const text = await answer.text()
    const feed = readFeed(text, now)
    if (!feed) throw new Error('its link isn’t a feed any more.')
    kept.set(id, { stories: feed.stories, size: text.length, etag: answer.headers.etag, modified: answer.headers['last-modified'], readAt: now, triedAt: now })
  } catch (error) {
    kept.set(id, { stories: [], size: 0, readAt: -Infinity, ...before, triedAt: ctx.now(), problem: (error as Error).message })
  }
}

/** Asks the feeds that are due, those that waited longest first. */
async function readDue(ctx: Context, ids: string[], most = Infinity, mostRead = Infinity) {
  const started = ctx.now()
  let size = 0
  const triedAt = (id: string) => kept.get(id)?.triedAt ?? -Infinity
  const due = ids.filter(id => started - triedAt(id) >= every).sort((a, b) => triedAt(a) - triedAt(b)).slice(0, most)
  await Promise.all(Array.from({ length: together }, async () => {
    // A call has 15 seconds and a slow feed may take 10, so a late one waits for the next refresh.
    for (let id = due.shift(); id !== undefined && ctx.now() - started < 4000 && size < mostRead; id = due.shift()) {
      size += kept.get(id)?.size ?? 0
      await read(ctx, id)
    }
  }))
}

type Named = Story & { source: string }
const newest = (a: Story, b: Story) => (b.at ?? '').localeCompare(a.at ?? '')

function report(name: string, stories: Named[], most: number) {
  const [first] = stories
  const item = ({ title, source, at, image }: Named) => ({ title, source, at, image })
  return {
    name, summary: first?.summary ?? '', ...first ? item(first) : { title: 'No stories yet', source: name, at: null, image: null },
    items: stories.slice(0, most).map(item),
  }
}

export const { catalog, refresh, check } = defineRuntimeModule<Settings>({
  async catalog(ctx) {
    const feeds = ctx.settings.feeds ?? []
    for (const id of kept.keys()) if (!feeds.some(feed => feed.id === id)) kept.delete(id)
    // Listing has more processor time than a refresh, so every feed is read here once.
    await readDue(ctx, feeds.map(({ id }) => id))
    if (!feeds.length) return []
    return [{ key: 'all', label: 'All feeds' }, ...feeds.map(({ id, label }) => ({ key: id, label }))]
      .map((resource, order) => ({ ...resource, order, icon: 'rss_feed', capabilities: [capability] }))
  },

  async refresh(ctx, keys) {
    const feeds = ctx.settings.feeds ?? []
    const wanted = keys.includes('all') ? feeds : feeds.filter(({ id }) => keys.includes(id))
    await readDue(ctx, wanted.map(({ id }) => id), perRefresh, textPerRefresh)
    const have = new Map<string, Named[]>()
    const problems: string[] = []
    for (const { id, label } of wanted) {
      const feed = kept.get(id)
      if (!feed) continue
      if (feed.problem) problems.push(`${label}: ${feed.problem}`)
      if (ctx.now() - feed.readAt < lasts) have.set(id, feed.stories.map(story => ({ ...story, source: label })).sort(newest))
    }
    // One feed's trouble leaves the others fresh.
    if (!have.size && problems[0]) throw new Error(problems[0])
    for (const problem of problems) ctx.log('warn', problem)

    const seen = new Set<string>()
    const all = [...have.values()].flat().sort(newest).filter(({ title }) => !seen.has(title) && seen.add(title))
    for (let most = 20; ; most -= 5) {
      const reports = keys.flatMap(key => {
        const stories = key === 'all' ? have.size ? all : undefined : have.get(key)
        return stories ? [{ key, capability, value: report(key === 'all' ? 'All feeds' : stories[0]?.source ?? feeds.find(({ id }) => id === key)!.label, stories, most) }] : []
      })
      if (most === 5 || JSON.stringify(reports).length < mostText) return reports
    }
  },

  async check(ctx, { id }) {
    let text: string
    try {
      const answer = await ctx.fetch(ctx.address('feeds', id))
      if (!answer.ok) throw new Error(`This link doesn’t work. It answered ${answer.status}.`)
      text = await answer.text()
    } catch (error) {
      throw /over \d+ bytes/.test((error as Error).message) ? new Error('This feed is too large. Haku reads up to 2 MB.') : error
    }
    const feed = readFeed(text, ctx.now())
    if (!feed) {
      const link = feedLink(text, ctx.settings.feeds?.find(feed => feed.id === id)?.host ?? '')
      throw new Error(link ? `This is a web page. Its feed is at ${link}` : 'This isn’t a feed. Look for a link called RSS on the site.')
    }
    const count = text.match(/<(?:item|entry)[\s>]/g)?.length ?? 0
    return { label: feed.name || null, detail: count ? `${count} ${count === 1 ? 'story' : 'stories'}` : 'no stories yet' }
  },
})
