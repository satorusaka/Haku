import type { Plugin } from 'vite'
import { readIconCatalog } from '@haku/renderer-react/icon-catalog'

const id = 'virtual:haku-icon-catalog'

/** The full Material Symbols Rounded catalog as a lazily loaded module for the icon picker (HAK-299, ADR-037). */
export function iconCatalog(): Plugin {
  return {
    name: 'haku-icon-catalog',
    resolveId: source => source === id ? '\0' + id : undefined,
    load(resolved) {
      if (resolved !== '\0' + id) return
      const { icons, categories } = readIconCatalog()
      // JSON.parse of a string literal parses faster than the same object as JavaScript.
      return `export default JSON.parse(${JSON.stringify(JSON.stringify({ icons, categories }))})`
    },
  }
}
