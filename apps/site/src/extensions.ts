// The extensions the site knows: the build's, then what the catalogs have now.
import { useEffect, useState } from 'react'
import type { Extension } from './extension-entry'
import data from './generated/extensions.json'
import site from './generated/site.json'
import { addWidgets, type WidgetData } from './haku'

export type { Extension }
export const built = data as unknown as Extension[]
export function useExtensions(first = built) {
  const [list, setList] = useState(first)
  useEffect(() => {
    fetch('/catalog/index.json')
      .then(response => (response.ok ? response.json() : undefined))
      .then(now => now && setList(now))
      // The build's list stays.
      .catch(() => undefined)
  }, [])
  return list
}

const parts = (version: string) => version.split(/[.-]/).slice(0, 3).map(Number)
/** Whether the renderer in this build is new enough to draw its widgets. */
export function drawable({ haku }: Extension) {
  const needs = parts(haku),
    has = parts(site.version)
  const differs = [0, 1, 2].find(index => needs[index] !== has[index])
  return differs === undefined || needs[differs]! < has[differs]!
}
const loading = new Map<string, Promise<string[]>>()
/** Loads an extension's widgets and says which there are, or undefined until then and null if they can't be shown. */
export function useWidgetsOf(extension: Extension): string[] | null | undefined {
  const address = `/catalog/${extension.slug}.json?v=${extension.commit?.slice(0, 7) ?? extension.version}`
  const [found, setFound] = useState<{ address: string; keys: string[] | null }>()
  useEffect(() => {
    let left = false
    const load = async () => {
      if (!drawable(extension)) throw new Error('Needs a newer Haku')
      const response = await fetch(address)
      if (!response.ok) throw new Error(address + ': ' + response.status)
      const data = (await response.json()) as WidgetData
      addWidgets(data)
      return Object.entries(data.widgets)
        .filter(([, widget]) => widget.kind === 'widget')
        .map(([key]) => key)
    }
    if (!loading.has(address)) loading.set(address, load())
    loading.get(address)!.then(
      keys => left || setFound({ address, keys }),
      () => left || setFound({ address, keys: null }),
    )
    return () => {
      left = true
    }
  }, [address])
  // While a newer release loads, the older one stays.
  return found?.keys
}
