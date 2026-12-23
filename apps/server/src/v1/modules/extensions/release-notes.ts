import type { V1ReleaseNote } from '@haku/contracts'

// The publisher writes these, so what's read, kept and shown of them is bounded.
const maxRead = 10_000
const maxNotes = 30
const maxLength = 400

/** One line of Markdown as plain text: a link keeps its words, and images, HTML and emphasis marks go. */
export function plainText(line: string) {
  return line
    .replace(/ by @\S+ in https?:\/\/\S+$/, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/[*`]|__|~~/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * A GitHub release's text as headings, paragraphs and list items in plain text, for Studio to show before an update.
 * Tables, rules and GitHub's changelog link are left out. Text cut for length ends in an ellipsis.
 */
export function releaseNotes(body: string): V1ReleaseNote[] {
  const notes: V1ReleaseNote[] = []
  let open: V1ReleaseNote | undefined
  const add = (kind: V1ReleaseNote['kind'], text: string) => { open = { kind, text }; notes.push(open) }
  for (const raw of body.slice(0, maxRead).replace(/<!--[\s\S]*?(?:-->|$)/g, '').split(/\r?\n/)) {
    const line = raw.trim().replace(/^(?:>\s?)+/, '')
    // A blank line, code fence, table row or rule ends the paragraph or item before it.
    if (!line || /^(?:```|~~~|\||[-*_=]{3,}$|\*\*Full Changelog\*\*)/.test(line)) { open = undefined; continue }
    const heading = /^#{1,6}\s+(.*?)\s*#*$/.exec(line)
    const item = /^(?:[-*+]|\d{1,3}[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/.exec(line)
    const text = plainText(heading?.[1] ?? item?.[1] ?? line)
    if (!text) continue
    if (heading) { add('heading', text); open = undefined }
    else if (item) add('item', text)
    else if (open) open.text += ' ' + text
    else add('text', text)
  }
  // A heading with nothing under it says nothing.
  const kept = notes.filter((note, index) => note.kind !== 'heading' || (notes[index + 1] && notes[index + 1].kind !== 'heading'))
  const cut = kept.length > maxNotes || body.length > maxRead
  return kept.slice(0, maxNotes).map((note, index, shown) => {
    const more = cut && index === shown.length - 1
    return note.text.length > maxLength || more ? { ...note, text: note.text.slice(0, maxLength).trimEnd() + '…' } : note
  })
}
