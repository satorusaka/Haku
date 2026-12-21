// Suggests which resource of one connection stands in for another's (HAK-518). Pure: names, kinds and capabilities in,
// one suggestion per resource out. The Owner always sees and can change every suggestion before anything is replaced.

export type MatchSource = { id: string; key: string; label: string; deviceClass: string | null; needs: readonly string[] }
export type MatchCandidate = { id: string; key: string; label: string; deviceClass: string | null; capabilities: readonly string[] }
/** Why the Owner should look at a suggestion: a different name, another kind of sensor, or several with that name. */
export type MatchDoubt = 'name' | 'kind' | 'several'
export type Match = { resourceId: string; doubt: MatchDoubt | null }

const words = (label: string) => label.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** Two words that say the same thing: equal, or one shortens the other, such as temp and temperature. */
const sameWord = (a: string, b: string) => a === b ||
  (Math.min(a.length, b.length) >= 3 && !/\d/.test(a + b) && (a.startsWith(b) || b.startsWith(a)))

/** How much two names share, from 0 to 1. */
export function likeness(first: string, second: string) {
  const a = words(first)
  const b = [...words(second)]
  if (!a.length || !b.length) return 0
  const total = a.length + b.length
  let shared = 0
  for (const word of a) {
    const found = b.findIndex(other => sameWord(word, other))
    if (found >= 0) { shared++; b.splice(found, 1) }
  }
  return 2 * shared / total
}

/** Names must share more than half their words, so "Bedroom lamp" doesn't become "Kitchen lamp". */
const leastLikeness = 0.6

/**
 * At most one suggestion for each source, and each candidate for one source only, best matches first. A candidate must
 * have every capability the source's widgets use. `sameProvider` connections name resources by the same scheme, so an
 * equal key counts as much as an equal name.
 */
export function matchResources(sources: readonly MatchSource[], candidates: readonly MatchCandidate[], sameProvider: boolean) {
  const pairs: { source: string; candidate: string; score: number; doubt: MatchDoubt | null }[] = []
  for (const source of sources) {
    const able = candidates.filter(candidate => source.needs.every(capability => candidate.capabilities.includes(capability)))
    const name = words(source.label).join(' ')
    const twins = able.filter(candidate => words(candidate.label).join(' ') === name && candidate.deviceClass === source.deviceClass).length
    for (const candidate of able) {
      const equal = name !== '' && words(candidate.label).join(' ') === name
      const sameKey = sameProvider && candidate.key === source.key
      const like = equal ? 1 : likeness(source.label, candidate.label)
      if (!equal && !sameKey && like <= leastLikeness) continue
      const otherKind = candidate.deviceClass !== source.deviceClass
      const doubt = sameKey && (equal || !otherKind) ? null : otherKind ? 'kind' : !equal ? 'name' : twins > 1 ? 'several' : null
      pairs.push({ source: source.id, candidate: candidate.id, score: like + (sameKey ? 2 : 0) - (otherKind ? 0.3 : 0), doubt })
    }
  }
  // The sort is stable, so equal scores keep the lists' own order.
  pairs.sort((a, b) => b.score - a.score)
  const matches = new Map<string, Match>()
  const taken = new Set<string>()
  for (const pair of pairs) {
    if (matches.has(pair.source) || taken.has(pair.candidate)) continue
    matches.set(pair.source, { resourceId: pair.candidate, doubt: pair.doubt })
    taken.add(pair.candidate)
  }
  return matches
}
