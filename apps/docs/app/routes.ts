import { index, route, type RouteConfig } from '@react-router/dev/routes'

export default [
  index('routes/home.tsx'),
  route('docs/:guide/llms-full.txt', 'routes/llms.ts', { id: 'llms-guide' }),
  route('docs/*', 'routes/docs.tsx'),
  route('search/:edition', 'routes/search.ts'),
  route('llms.txt', 'routes/llms.ts', { id: 'llms' }),
  route('llms-full.txt', 'routes/llms.ts', { id: 'llms-full' }),
  route('llms.mdx/*', 'routes/markdown.ts'),
  route('*', 'routes/not-found.tsx'),
] satisfies RouteConfig
