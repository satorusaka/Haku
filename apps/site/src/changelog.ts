export type Release = {
  version: string
  /** The day it came out, as in 2026-12-26, or null while it is still being made. */
  date: string | null
  intro: string[]
  sections: { title: string; items: string[] }[]
}

export type Inline = { kind: 'text' | 'strong' | 'code'; text: string } | { kind: 'link'; text: string; href: string }

/** One line of the changelog's Markdown: bold, code and links. */
export function inline(line: string): Inline[] {
  const parts: Inline[] = []
  let end = 0
  for (const match of line.matchAll(/\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\((https:[^)\s]+)\)/g)) {
    if (match.index > end) parts.push({ kind: 'text', text: line.slice(end, match.index) })
    if (match[1]) parts.push({ kind: 'strong', text: match[1] })
    else if (match[2]) parts.push({ kind: 'code', text: match[2] })
    else parts.push({ kind: 'link', text: match[3]!, href: match[4]! })
    end = match.index + match[0].length
  }
  if (end < line.length) parts.push({ kind: 'text', text: line.slice(end) })
  return parts
}

const order = ['What’s new', 'Migration steps', 'New or changed settings', 'Fixes']
/** The sections with what's new first. The file starts with what someone updating needs. */
export const inOrder = (sections: Release['sections']) =>
  [...sections].sort((a, b) => (order.indexOf(a.title) + 1 || 99) - (order.indexOf(b.title) + 1 || 99))

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
export const dayOf = (date: string) => day.format(new Date(date))
