import { llms, loader } from 'fumadocs-core/source'
import { defineDocs } from 'fumadocs-mdx/macro'
import { docsRoute, markdownUrl } from './site.ts'

const docs = defineDocs({
  dir: 'content',
  docs: { postprocess: { includeProcessedMarkdown: true } },
})

export const docsClient = docs.client()

export const source = loader(docs.toFumadocsSource(), { baseUrl: docsRoute })

export const docsLlms = llms(source, {
  renderPage: async page => `# ${page.data.title} (${page.url})\n\n${await page.data.getText('processed')}`,
  renderUrl: item => item.url.endsWith('.md') ? markdownUrl(item.url.slice(0, -3)) : item.url,
})
