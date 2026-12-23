/** Compares two versions by semantic version precedence: negative when `left` is newer, so it sorts newest first. */
export function compareVersions(left: string, right: string) {
  const parse = (version: string) => {
    const [core = '', pre] = version.split(/-(.*)/s)
    return { parts: core.split('.').map(Number), pre: pre?.split('.') }
  }
  const a = parse(left)
  const b = parse(right)
  for (let index = 0; index < 3; index++) {
    const difference = (b.parts[index] ?? 0) - (a.parts[index] ?? 0)
    if (difference) return difference
  }
  // A prerelease sorts below its release; identifiers compare one by one, numbers below names (semver 11.4).
  if (!a.pre || !b.pre) return a.pre ? 1 : b.pre ? -1 : 0
  for (let index = 0; index < Math.max(a.pre.length, b.pre.length); index++) {
    const x = a.pre[index]
    const y = b.pre[index]
    if (x === y) continue
    if (x === undefined) return 1
    if (y === undefined) return -1
    const xNumber = /^\d+$/.test(x)
    const yNumber = /^\d+$/.test(y)
    if (xNumber && yNumber) return Number(y) - Number(x)
    if (xNumber !== yNumber) return xNumber ? 1 : -1
    return x < y ? 1 : -1
  }
  return 0
}

/** Whether `version` is newer than `than`. */
export const isNewerVersion = (version: string, than: string) => compareVersions(version, than) < 0
