// The resources a module lists (HAK-561): pages it adds with `ctx.resources.upsert` while `catalog` runs, the list
// `catalog` returns, and single changes afterwards. The server, `haku dev` and the testing kit share it.
import { providerMaxResources, providerResourceSchema } from '@haku/contracts'
import type { ProviderResource } from '@haku/contracts'
import type { ResourceChange } from './host.ts'

export class CatalogError extends Error {}

const unusable = (resource: unknown) => {
  const parsed = providerResourceSchema.safeParse(resource)
  if (parsed.success) return undefined
  const key = (resource as { key?: unknown } | null)?.key
  return `${typeof key === 'string' ? `Resource ${key.slice(0, 64)}` : 'A resource'}: ${parsed.error.issues.map(issue => `${issue.path.join('.')} ${issue.message}`.trim()).join('; ')}`
}

/** `known` says how many resources there are besides `keys`. `onChange` hears a checked change after `catalog` finished. */
export function createResourceList(options: {
  /** Why a capability can't be listed, if it can't. */
  capability?: (name: string) => string | undefined
  others: (keys: ReadonlySet<string>) => number
  onChange: (change: { upsert: ProviderResource[]; retire: string[] }) => void
}) {
  /** The pages so far, while `catalog` runs. */
  let pages: Map<string, ProviderResource> | undefined
  /** The keys of resources to read on a timer beside live values. That is between the module and Haku, not part of the resource. */
  let timed = new Set<string>()
  let timedPages = timed
  function untimed(resource: unknown, into: Set<string>) {
    if (typeof resource !== 'object' || resource === null) return resource
    const { timed: isTimed, ...rest } = resource as { key?: unknown; timed?: unknown }
    if (isTimed === true) into.add(String(rest.key))
    else into.delete(String(rest.key))
    return rest
  }
  return {
    /** Whether `catalog` is running. */
    get listing() { return pages !== undefined },
    get timed(): ReadonlySet<string> { return timed },
    /** Before calling `catalog`: what the module upserts from here on is part of the list. */
    begin() {
      pages = new Map()
      timedPages = new Set()
    },
    /** After `catalog` failed: the list stays as it was. */
    abandon() { pages = undefined },
    /** After `catalog`: its pages, then the resources it returned. Those are not checked yet. */
    finish(value: unknown): { key: string; label?: unknown; capabilities?: unknown }[] {
      const listed = pages ?? new Map()
      const kept = timedPages
      pages = undefined
      if (value == null && listed.size) {
        timed = kept
        return [...listed.values()]
      }
      if (!Array.isArray(value)) throw new CatalogError('catalog must return a list.')
      const last = value.map(resource => untimed(resource, kept)) as { key: string }[]
      timed = kept
      if (!listed.size) return last
      for (const resource of last) listed.delete(resource?.key)
      return [...listed.values(), ...last]
    },
    /** Takes a change from the module. All of it applies, or none of it and the answer says why. */
    change({ upsert: given = [], retire = [] }: ResourceChange): string | undefined {
      const into = pages ? timedPages : timed
      const marked = new Set<string>()
      const upsert = given.map(resource => untimed(resource, marked))
      for (const resource of upsert) {
        const problem = unusable(resource)
          ?? (resource as ProviderResource).capabilities.map(name => options.capability?.(name)).find(found => found !== undefined)
        if (problem) return problem
      }
      const resources = upsert.map(resource => providerResourceSchema.parse(resource))
      const keys = new Set(resources.map(({ key }) => key))
      const others = pages ? [...pages.keys()].filter(key => !keys.has(key)).length : options.others(keys)
      if (others + keys.size > providerMaxResources) return `A connection lists at most ${providerMaxResources.toLocaleString('en')} resources.`
      for (const key of [...keys, ...retire]) into.delete(key)
      for (const key of marked) into.add(key)
      if (!pages) options.onChange({ upsert: resources, retire })
      else {
        for (const resource of resources) pages.set(resource.key, resource)
        for (const key of retire) pages.delete(key)
      }
      return undefined
    },
  }
}
