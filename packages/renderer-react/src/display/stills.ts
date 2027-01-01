/** Pictures of shaders and filtered images (HAK-700, HAK-838), and whose turn it is to draw one. */

type Asker = { key: string; listener: () => void }

/**
 * Pages that show the same shader share one picture of it, drawn once by the first page that asks. Pages draw one at a
 * time, so however many pages and shaders there are, their pictures take one WebGL canvas: a browser allows only so
 * many, and drops the oldest. `forget` runs with each picture that is no longer kept.
 */
export function createStills(limit = 24, forget: (picture: string) => void = () => undefined) {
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
        /** Still to be drawn. Once false without a picture, it couldn't be. */
        waits: () => waiting.includes(asker),
        release: () => { if (waiting.includes(asker)) change(waiting.filter(item => item !== asker), []) },
      }
    },
    /** The picture of `key`, or undefined when it couldn't be drawn; then those pages go without. */
    drawn(key: string, picture: string | undefined) {
      if (picture !== undefined) {
        const last = pictures.get(key)
        if (last !== undefined && last !== picture) forget(last)
        pictures.delete(key)
        pictures.set(key, picture)
        if (pictures.size > limit) {
          const [oldest, dropped] = pictures.entries().next().value!
          pictures.delete(oldest)
          forget(dropped)
        }
      }
      change(waiting.filter(item => item.key !== key), waiting.filter(item => item.key === key))
    },
  }
}

export type Stills = ReturnType<typeof createStills>
