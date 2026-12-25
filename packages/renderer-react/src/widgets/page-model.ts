// How a paged list splits into pages (HAK-616), apart from React so it can be tested.

/** Each page's first row: as many whole rows as fit `room`, at least one. */
export function pageStarts(heights: number[], room: number): number[] {
  const starts = [0]
  let used = 0
  heights.forEach((height, index) => {
    if (index > starts.at(-1)! && used + height > room + 0.5) { starts.push(index); used = 0 }
    used += height
  })
  return starts
}

/** The pages of a list `room` tall, whose own pager takes `pager` of it once the rows need more than one. */
export function listPages(heights: number[], room: number, pager: number): number[] {
  const whole = pageStarts(heights, room)
  return whole.length === 1 ? whole : pageStarts(heights, room - pager)
}

/** "1–4 of 6"; a lone row is "5 of 6". `more`: the list goes on past what it can show. */
export function pageLabel(from: number, to: number, total: number, more: boolean, locale: string) {
  const range = from === to ? String(from) : `${from}–${to}`, all = total + (more ? '+' : '')
  return locale.startsWith('ja') ? `${all}件中 ${range}` : `${range} of ${all}`
}

/** The page a row is on. */
export const pageOf = (starts: number[], row: number) => starts.filter(start => start <= row).length - 1

/** The first and last page seen while a list slides from position `at`, a page or part of the way to the next, to page `to`. */
export const passedPages = (at: number, to: number) => [Math.floor(Math.min(at, to)), Math.ceil(Math.max(at, to))] as const

/**
 * How `page` moves while a list slides from position `at` to page `to`: `shift` is its place in list widths, 0 in view.
 * It is solid in view and gone one width away, so a page the list slides past is seen on its way.
 */
export function slideFrames(page: number, at: number, to: number) {
  const passing = [-1, 0, 1].map(shift => (page - shift - at) / (to - at)).filter(offset => offset > 0 && offset < 1)
  return [0, ...passing.sort((a, b) => a - b), 1].map(offset => {
    const shift = page - (at + (to - at) * offset)
    return { offset, shift, opacity: Math.max(0, 1 - Math.abs(shift)) }
  })
}
