/** Pictures of shaders for pages that stand still (HAK-700), and whose turn it is to draw one. */

type Asker = { key: string; listener: () => void }

/**
 * Pages that show the same shader share one picture of it, drawn once by the first page that asks. Pages draw one at a
 * time, so however many pages and shaders there are, their pictures take one WebGL canvas: a browser allows only so
 * many, and drops the oldest.
 */
export function createStills(limit = 24) {
  const pictures = new Map<string, string>()
  let waiting: Asker[] = []

  const change = (next: Asker[], tell: Iterable<Asker>) => {
    const was = waiting[0]
    waiting = next
    const heard = new Set(tell)
    if (waiting[0] && waiting[0] !== was) heard.add(waiting[0])
    for (const asker of heard) asker.listener()
  }

  return {
    picture: (key: string) => pictures.get(key),
    /** Ask for a picture. `listener` runs when it is there, and when it is the asker's turn to draw it. */
    ask(key: string, listener: () => void) {
      const asker = { key, listener }
      if (!pictures.has(key)) waiting.push(asker)
      return {
        draws: () => waiting[0] === asker,
        release: () => { if (waiting.includes(asker)) change(waiting.filter(item => item !== asker), []) },
      }
    },
    /** The picture of `key`, or undefined when it couldn't be drawn; then those pages go without. */
    drawn(key: string, picture: string | undefined) {
      if (picture !== undefined) {
        pictures.delete(key)
        pictures.set(key, picture)
        if (pictures.size > limit) pictures.delete(pictures.keys().next().value!)
      }
      change(waiting.filter(item => item.key !== key), waiting.filter(item => item.key === key))
    },
  }
}
