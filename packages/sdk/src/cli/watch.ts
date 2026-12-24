import { watch } from 'node:fs'
import { dirname } from 'node:path'

/** Calls `changed` shortly after an edit to a file the extension may be made from. `built` also follows release/. */
export function watchSources(root: string, changed: () => void, built = false) {
  let timer: NodeJS.Timeout | undefined
  const skipped = built ? /(^|[\\/])(node_modules|\.git)[\\/]/ : /(^|[\\/])(node_modules|release|\.git)[\\/]/
  const watcher = watch(/\.\w+$/.test(root) ? dirname(root) : root, { recursive: true }, (_event, name) => {
    if (!name || !/\.(m?[jt]s|json|png)$/.test(name) || skipped.test(name)) return
    clearTimeout(timer)
    timer = setTimeout(changed, 100)
  })
  return () => { clearTimeout(timer); watcher.close() }
}
