export function createAuthLimits() {
  const attempts = new Map<string, { count: number; expiresAt: number }>()
  let running = 0

  function allow(key: string, limit: number) {
    const now = Date.now()
    const current = attempts.get(key)
    if (current && current.expiresAt > now) {
      if (current.count >= limit) return false
      current.count++
      return true
    }
    if (attempts.size >= 1024) {
      for (const [name, entry] of attempts) if (entry.expiresAt <= now) attempts.delete(name)
      if (attempts.size >= 1024) return false
    }
    attempts.set(key, { count: 1, expiresAt: now + 60000 })
    return true
  }

  /** True while key has used up its limit this minute, without counting another attempt. */
  function exhausted(key: string, limit: number) {
    const current = attempts.get(key)
    return Boolean(current && current.expiresAt > Date.now() && current.count >= limit)
  }

  function reserve() {
    if (running >= 4) return null
    running++
    return () => { running-- }
  }

  return { allow, exhausted, reserve }
}
