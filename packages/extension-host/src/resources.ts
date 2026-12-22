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
  return {
    /** Before calling `catalog`: what the module upserts from here on is part of the list. */
    begin() { pages = new Map() },
    /** After `catalog`: its pages, then the resources it returned. Those are not checked yet. */
    finish(value: unknown): { key: string; label?: unknown; capabilities?: unknown }[] {
      const listed = pages ?? new Map()
      pages = undefined
      if (value == null && listed.size) return [...listed.values()]
      if (!Array.isArray(value)) throw new CatalogError('catalog must return a list.')
      if (!listed.size) return value
      for (const resource of value) listed.delete(resource?.key)
      return [...listed.values(), ...value]
    },
    /** Takes a change from the module. All of it applies, or none of it and the answer says why. */
    change({ upsert = [], retire = [] }: ResourceChange): string | undefined {
      for (const resource of upsert) {
        const problem = unusable(resource)
          ?? (resource as ProviderResource).capabilities.map(name => options.capability?.(name)).find(found => found !== undefined)
        if (problem) return problem
      }
      const resources = upsert.map(resource => providerResourceSchema.parse(resource))
      const keys = new Set(resources.map(({ key }) => key))
      const others = pages ? [...pages.keys()].filter(key => !keys.has(key)).length : options.others(keys)
      if (others + keys.size > providerMaxResources) return `A connection lists at most ${providerMaxResources.toLocaleString('en')} resources.`
      if (!pages) options.onChange({ upsert: resources, retire })
      else {
        for (const resource of resources) pages.set(resource.key, resource)
        for (const key of retire) pages.delete(key)
      }
      return undefined
    },
  }
}
