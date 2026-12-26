import { glob } from 'node:fs/promises'
import type { Config } from '@react-router/dev/config'
import { markdownUrl } from './app/site.ts'
import { allVersions, editions, searchIndex } from './app/versions.ts'
import { folderOf, pageUrl } from './scripts/versions.ts'

export default {
  // Every page is drawn at build time. Nothing runs on a server afterwards.
  ssr: true,
  // The default asks the server for routes while you browse, which a static host can't answer.
  routeDiscovery: { mode: 'initial' },
  async prerender() {
    const paths = ['/', '/404', ...editions.map(searchIndex), '/llms.txt', '/llms-full.txt', '/docs/use/llms-full.txt', '/docs/extend/llms-full.txt']
    for (const version of allVersions) {
      for await (const file of glob('**/*.md', { cwd: folderOf(version) })) {
        const url = pageUrl(version, file)
        paths.push(url, markdownUrl(url))
      }
    }
    return paths
  },
} satisfies Config
