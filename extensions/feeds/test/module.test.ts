import assert from 'node:assert/strict'
import test from 'node:test'
import { startModule } from 'haku-sdk/testing'
import { feedLink, plain, readFeed } from '../src/feed.ts'

const now = '2026-12-24T01:00:00Z'
const feeds = [
  { id: 'harbour', label: 'Harbour Times', url: 'https://harbour.example.com/rss' },
  { id: 'bytes', label: 'Bytes Weekly', url: 'https://bytes.example.com/atom.xml' },
]
const rss = (...items: string[]) => `<?xml version="1.0"?><rss version="2.0"><channel><title>Harbour &amp; Coast</title>${items.map(item => `<item>${item}</item>`).join('')}</channel></rss>`
const atom = (...entries: string[]) => `<feed xmlns="http://www.w3.org/2005/Atom"><title type="text">Bytes</title>${entries.map(entry => `<entry>${entry}</entry>`).join('')}</feed>`
const ferry = `<title><![CDATA[Night ferry returns &#8211; quietly]]></title><pubDate>Thu, 24 Dec 2026 08:00:00 +0800</pubDate>
  <description>&lt;p&gt;The first crossing left at &lt;b&gt;11 PM&lt;/b&gt;, with every cabin booked.&lt;/p&gt;</description>
  <media:thumbnail url="https://cdn.example.net/small.jpg" width="60"/><media:content url="https://cdn.example.net/ferry.jpg?w=640&amp;q=80" type="image/jpeg" width="640"/>`
const boards = '<title type="html">Small dashboards</title><updated>2026-12-23T20:00:00Z</updated><content type="html">&lt;img src="http://img.example.org/a.png"&gt;</content>'
type Answer = (request: { url: URL; headers: Record<string, string> }) => Response
const both: Answer = ({ url }) => new Response(url.host.startsWith('harbour') ? rss(ferry) : atom(boards))
const start = (respond: Answer, settings: object = { feeds }) => startModule({ now, settings: settings as never, respond })
type Report = { name: string; title: string; summary: string; image: string | null; items: { title: string; source: string; at: string | null; image: string | null }[] }
const story = (item: string) => readFeed(rss(item), Date.parse(now))!.stories[0]

test('offers all feeds together, then each by its name', async () => {
  await using module = await start(both)
  assert.deepEqual((await module.catalog()).map(({ key, label }) => [key, label]), [['all', 'All feeds'], ['harbour', 'Harbour Times'], ['bytes', 'Bytes Weekly']])
})

test('reports the newest stories, with their pictures', async () => {
  await using module = await start(both)
  await module.catalog()
  const [all, harbour, bytes] = (await module.refresh()).map(({ value }) => value as Report)
  const first = { title: 'Night ferry returns – quietly', source: 'Harbour Times', at: '2026-12-24T00:00:00.000Z', image: 'https://cdn.example.net/ferry.jpg?w=640&q=80' }
  const second = { title: 'Small dashboards', source: 'Bytes Weekly', at: '2026-12-23T20:00:00.000Z', image: 'https://img.example.org/a.png' }
  assert.deepEqual(all, { name: 'All feeds', ...first, summary: 'The first crossing left at 11 PM, with every cabin booked.', items: [first, second] })
  assert.deepEqual(harbour!.items, [first])
  assert.equal(bytes!.name, 'Bytes Weekly')
})

test('asks each feed every 15 minutes, and only for what changed', async () => {
  const asked: (string | undefined)[] = []
  await using module = await start(({ headers }) => {
    asked.push(headers['if-none-match'])
    return headers['if-none-match'] ? new Response(null, { status: 304 }) : new Response(rss(ferry), { headers: { etag: '"one"' } })
  }, { feeds: feeds.slice(0, 1) })
  await module.catalog()
  await module.refresh()
  module.advance(5 * 60_000)
  await module.refresh()
  assert.deepEqual(asked, [undefined])
  module.advance(10 * 60_000)
  assert.equal(((await module.refresh())[0]!.value as Report).items.length, 1)
  assert.deepEqual(asked, [undefined, '"one"'])
})

test('a feed that stops answering keeps its stories for a while, and leaves the others fresh', async () => {
  let down = false
  await using module = await start(request => down && request.url.host.startsWith('bytes') ? new Response('', { status: 503 }) : both(request))
  await module.catalog()
  down = true
  module.advance(60 * 60_000)
  assert.deepEqual((await module.refresh()).map(({ key }) => key), ['all', 'harbour', 'bytes'])
  assert.match(module.logs.map(({ message }) => message).join(), /Bytes Weekly: its link answered 503/)
  module.advance(3 * 60 * 60_000)
  const reports = await module.refresh()
  assert.deepEqual(reports.map(({ key }) => key), ['all', 'harbour'])
  assert.equal((reports[0]!.value as Report).items.length, 1)
  await using never = await start(() => new Response('', { status: 404 }))
  await never.catalog()
  await assert.rejects(never.refresh(), /Harbour Times: its link answered 404/)
})

test('20 long feeds stay within a refresh’s time and size', async () => {
  const text = 'Ein sehr langer Satz über die Dinge des Lebens. '.repeat(6)
  const long = (host: string) => rss(...Array.from({ length: 300 }, (_, index) => `<title>${host} ${index} ${text}</title><pubDate>Thu, 24 Dec 2026 00:00:00 GMT</pubDate>
    <description><![CDATA[<p>${text}</p>]]></description><content:encoded><![CDATA[${`<p>${text}</p>`.repeat(8)}]]></content:encoded><enclosure type="image/jpeg" url="https://cdn.example.net/${'a'.repeat(400)}/${index}.jpg"/>`))
  await using module = await start(({ url }) => new Response(long(url.host)), { feeds: Array.from({ length: 20 }, (_, index) => ({ id: `feed${index}`, label: `Feed ${index}`, url: `https://news${index}.example.com/rss` })) })
  assert.equal((await module.catalog()).length, 21)
  for (const minutes of [0, 15, 5, 5, 5]) {
    module.advance(minutes * 60_000)
    assert.equal((await module.refresh()).length, 21)
  }
})

test('a story shown in two feeds appears once in all feeds', async () => {
  await using module = await start(() => new Response(rss(ferry)))
  await module.catalog()
  assert.equal(((await module.refresh())[0]!.value as Report).items.length, 1)
})

test('reads titles and words as people see them', () => {
  assert.equal(plain('<p>One</p><script>bad()</script><p>two&nbsp;&amp;&nbsp;three <i>four</i>.</p><img src="x', 99), 'One two & three four.')
  assert.equal(plain('Seventeen words that go on and on', 20), 'Seventeen words…')
  assert.equal(story('<title>1 &lt; 2 &#x1F600;</title>')!.title, '1 < 2 😀')
  assert.equal(story('<title/><description>A short post with no title of its own</description>')!.title, 'A short post with no title of its own')
  assert.equal(story('<title>Ferry</title><description>Ferry</description>')!.summary, '')
  assert.equal(story('<title>Soon</title><pubDate>Fri, 25 Dec 2026 00:00:00 GMT</pubDate>')!.at, new Date(now).toISOString())
  assert.equal(story('<title>Undated</title><pubDate>yesterday</pubDate>')!.at, null)
})

test('takes only pictures worth showing', () => {
  const image = (item: string) => story(`<title>A</title>${item}`)!.image
  assert.equal(image('<enclosure url="https://a.example/talk.mp3" type="audio/mpeg"/>'), null)
  assert.equal(image('<media:thumbnail url="https://a.example/me.jpg" width="48"/>'), null)
  assert.equal(image('<description><![CDATA[<img src="https://t.example/p.gif" width="1" height="1"><img src=\'//a.example/b.jpg\'>]]></description>'), 'https://a.example/b.jpg')
  assert.equal(image('<description><![CDATA[<img src="/b.jpg"><img src="data:image/png;base64,AA"><img src="https://a.example/logo.svg">]]></description>'), null)
})

test('names a pasted link, or says what is wrong with it', async () => {
  const check = async (answer: Response) => {
    await using module = await start(() => answer)
    return await module.check('feeds', 'harbour')
  }
  assert.deepEqual(await check(new Response(rss(ferry))), { label: 'Harbour & Coast', detail: '1 story' })
  assert.deepEqual(await check(new Response(atom())), { label: 'Bytes', detail: 'no stories yet' })
  await assert.rejects(check(new Response('<!doctype html><title>News</title>')), /This isn’t a feed\./)
  await assert.rejects(check(new Response('<html><link rel="alternate" type="application/rss+xml" href="/rss">')), /Its feed is at harbour\.example\.com\/rss/)
  await assert.rejects(check(new Response('', { status: 404 })), /It answered 404\./)
  await assert.rejects(check(new Response(`<rss>${' '.repeat(3 * 1024 * 1024)}`)), /too large/)
  assert.equal(feedLink('<link rel="stylesheet" href="a.css">', 'a.example'), null)
  assert.equal(feedLink('<link type="application/atom+xml" href="https://feeds.example.org/a?x=1&amp;y=2">', 'a.example'), 'feeds.example.org/a?x=1&y=2')
})
