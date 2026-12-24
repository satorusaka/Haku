/**
 * Lets at most `limit` things run at once. The rest wait for their turn, in order. One that has waited `maxWaitMs` never
 * runs: whoever asked has given up by then.
 */
export function createTurns(limit: number, maxWaitMs = Infinity) {
  let running = 0
  const waiting: { since: number; start: () => void; refuse: (error: Error) => void }[] = []
  function done() {
    running--
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      if (performance.now() - next.since < maxWaitMs) {
        running++
        next.start()
        return
      }
      next.refuse(new Error('The request waited too long for its turn.'))
    }
  }
  return {
    async run<Result>(task: () => Promise<Result>): Promise<Result> {
      if (running < limit) running++
      else await new Promise<void>((start, refuse) => waiting.push({ since: performance.now(), start, refuse }))
      try { return await task() } finally { done() }
    },
    /** Refuses everything still waiting. */
    clear() {
      for (const { refuse } of waiting.splice(0)) refuse(new Error('The extension stopped.'))
    },
  }
}
