// Reads RSS and Atom. The sandbox has no XML parser, and one that reads a whole feed would take most of a refresh, so
// this finds the few parts it needs in the first stories and leaves the rest of the file alone.
export type Story = { title: string; summary: string; at: string | null; image: string | null }

const named: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…',
  eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', ouml: 'ö', auml: 'ä', uuml: 'ü', szlig: 'ß', pound: '£', euro: '€', copy: '©', reg: '®', trade: '™', middot: '·', bull: '•',
}
function decode(text: string) {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w{2,8});/gi, (whole, name: string) => {
    if (name[0] !== '#') return named[name] ?? whole
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1))
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ''
  })
}

/** What an element holds, as the HTML or text it stands for. The first of `names` that isn't empty. */
function inside(xml: string, ...names: string[]) {
  for (const name of names) {
    const open = new RegExp(`<${name}(?:\\s[^>]*)?>`).exec(xml)
    if (!open || open[0].endsWith('/>')) continue
    const start = open.index + open[0].length
    const end = xml.indexOf(`</${name}>`, start)
    if (end < 0) continue
    // A whole article may be in there. Its first words and picture are all that is needed.
    const held = xml.slice(start, Math.min(end, start + 12_000))
    const data = /^\s*<!\[CDATA\[([\s\S]*?)(?:\]\]>|$)/.exec(held)
    const text = data ? data[1]! : decode(held)
    if (text.trim()) return text
  }
  return ''
}

/** HTML as one line of plain text, cut at a word. */
export function plain(html: string, most: number) {
  const text = decode(html.slice(0, 6000).replace(/<(script|style)[\s\S]*?(?:<\/\1>|$)/gi, ' ').replace(/<\/?[a-z!][^>]*(?:>|$)/gi, ' '))
    .replace(/[\s\p{Cc}]+/gu, ' ').replace(/ ([.,;:!?])/g, '$1').trim()
  if (text.length <= most) return text
  const cut = text.slice(0, most - 1)
  const word = cut.lastIndexOf(' ')
  // Never half of a surrogate pair, such as an emoji.
  return (word > most * 0.6 ? cut.slice(0, word) : cut.replace(/[\ud800-\udbff]$/, '')).replace(/[\s.,;:–—-]+$/, '') + '…'
}

const attribute = (element: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(element)?.slice(1).find(value => value !== undefined)
/** An address Haku can show a picture from. Most sites that still write http answer on https too. */
function address(value: string | undefined) {
  const url = decode(value ?? '').trim().replace(/^http:/i, 'https:').replace(/^\/\//, 'https://')
  return /^https:\/\/[^\s"'<>]+$/i.test(url) && url.length <= 500 && !/\.svg(?:\?|$)/i.test(url) ? url : null
}
/** The widest picture the story names, or the first one in its text. Tracking dots and small avatars don't count. */
function picture(story: string, words: string) {
  let best: string | null = null
  let widest = -1
  for (const [element] of story.matchAll(/<(?:media:content|media:thumbnail|enclosure|itunes:image)\s[^>]*>/g)) {
    const type = attribute(element, 'type') ?? attribute(element, 'medium') ?? 'image'
    const width = Number(attribute(element, 'width') ?? 0) || 0
    if (!type.startsWith('image') || (width && width < 100) || width <= widest) continue
    const url = address(attribute(element, 'url') ?? attribute(element, 'href'))
    if (url) [best, widest] = [url, width]
  }
  if (best) return best
  const html = words + inside(story, 'content:encoded')
  for (const [element] of html.matchAll(/<img\s[^>]*>/gi)) {
    const [width, height] = ['width', 'height'].map(name => parseInt(attribute(element, name) ?? '', 10))
    const url = address(attribute(element, 'src'))
    if (url && !(width! < 100) && !(height! < 60)) return url
  }
  return null
}

function published(story: string, now: number) {
  const at = Date.parse(inside(story, 'pubDate', 'published', 'updated', 'dc:date').trim())
  return Number.isNaN(at) ? null : new Date(Math.min(at, now)).toISOString()
}

/** The feed's name and its first stories, in the order it lists them. A page that isn't a feed has none. */
export function readFeed(xml: string, now: number, most = 20): { name: string; stories: Story[] } | null {
  const start = xml.search(/<(?:rss|feed|rdf:RDF)[\s>]/i)
  if (start < 0 || start > 5000) return null
  const kind = /<(item|entry)[\s>]/.exec(xml)
  const open = new RegExp(`<${kind?.[1]}[\\s>]`, 'g')
  const close = `</${kind?.[1]}>`
  const stories: Story[] = []
  open.lastIndex = kind?.index ?? 0
  for (let at = kind && open.exec(xml); at && stories.length < most; at = open.exec(xml)) {
    const end = xml.indexOf(close, at.index)
    if (end < 0) break
    open.lastIndex = end
    const story = xml.slice(at.index, end)
    const html = inside(story, 'description', 'summary', 'content:encoded', 'content', 'media:description')
    const words = plain(html, 240).replace(/\s*The post .{0,200} appeared first on .{0,80}$/, '')
    // Short posts, such as Mastodon's, have no title.
    const title = plain(inside(story, 'title', 'media:title'), 160) || plain(html, 160)
    if (!title) continue
    const repeats = words.length < 20 || title.startsWith(words.slice(0, 60)) || words.startsWith(title)
    stories.push({ title, summary: repeats ? '' : words, at: published(story, now), image: picture(story, html) })
  }
  return { name: plain(inside(xml.slice(start, kind?.index ?? start + 5000), 'title'), 80), stories }
}

/** Where a web page on `host` says its feed is, for someone who pasted the page. */
export function feedLink(html: string, host: string) {
  for (const [element] of html.slice(0, 100_000).matchAll(/<link\s[^>]*>/gi)) {
    if (!/application\/(?:rss|atom)\+xml/i.test(element)) continue
    const link = decode(attribute(element, 'href') ?? '').slice(0, 200)
    // Without https://, which Haku adds: it hides the address the Owner pasted wherever it is repeated.
    if (link) return /^(?:https?:)?\/\//.test(link) ? link.replace(/^(?:https?:)?\/\//, '') : `${host}/${link.replace(/^\//, '')}`
  }
  return null
}
