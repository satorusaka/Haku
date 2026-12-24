import { glob } from 'node:fs/promises'
import type { Config } from '@react-router/dev/config'
import { createGetUrl, getSlugs } from 'fumadocs-core/source'
import { docsRoute, markdownUrl } from './app/site.ts'

const getUrl = createGetUrl(docsRoute)

export default {
  // Every page is drawn at build time. Nothing runs on a server afterwards.
  ssr: true,
  // The default asks the server for routes while you browse, which a static host can't answer.
  routeDiscovery: { mode: 'initial' },
  async prerender() {
    const paths = ['/', '/404', '/search.json', '/llms.txt', '/llms-full.txt', '/docs/use/llms-full.txt', '/docs/extend/llms-full.txt']
    for await (const file of glob('**/*.md', { cwd: 'content' })) {
      const url = getUrl(getSlugs(file))
      paths.push(url, markdownUrl(url))
    }
    return paths
  },
} satisfies Config
