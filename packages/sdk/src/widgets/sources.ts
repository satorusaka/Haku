// Opt-in at local CLI build only. No source location is serialized into a package.
const locations = new WeakMap<object, string>()
let enabled = false
// This folder's own frames are the SDK's, not the author's.
const here = new URL('.', (import.meta as ImportMeta & { url: string }).url).href
export function captureSources() { enabled = true }
export function record<T extends object>(object: T): T {
  if (enabled) {
    const caller = new Error().stack?.split('\n').find(line => line.includes('file:') && !line.includes(here))
    if (caller) locations.set(object, caller.trim())
  }
  return object
}
export function sourceMap(root: object) {
  const pointers: Record<string, string> = {}
  function visit(object: object, path: string) {
    const source = locations.get(object)
    if (source) pointers[path] = source
    for (const [key, child] of Object.entries(object)) {
      if (child && typeof child === 'object') visit(child, path + '/' + key.replaceAll('~','~0').replaceAll('/','~1'))
    }
  }
  visit(root, '')
  return pointers
}
