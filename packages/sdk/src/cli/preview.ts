// `haku preview`: a local page that draws every widget and complication with Haku's renderer and follows edits. Each edit loads the
// extension in a new process, so nothing is left over from the version before.
import { fork } from 'node:child_process'
import { createServer } from 'node:http'
import type { ServerResponse } from 'node:http'
import type { WidgetPackage, WidgetRegistry } from '@haku/contracts/widgets'
import { iconDrawings, pageAssets } from '../pages.ts'
import { watchSources } from './watch.ts'

export type PreviewState = {
  widgets: WidgetPackage[]; capabilities: WidgetRegistry; problems: string[]
  /** The extension's own icons, by their full names. */
  icons?: Record<string, { regular: string[]; fill: string[] }>
  /** Where the extension's own images are, as a display's snapshot says. */
  images?: Record<string, { src: string; dark?: string; aspect: number }>
  /** The image files by digest, in base64. The preview serves them and never sends them to the page. */
  imageFiles?: Record<string, string>
}

function describe(root: string, registry?: string) {
  return new Promise<PreviewState>(resolve => {
    let state: PreviewState | undefined
    const child = fork(process.argv[1]!, ['describe', root, ...(registry ? [registry] : [])], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] })
    child.on('message', message => { state = message as PreviewState })
    child.on('exit', () => resolve(state ?? { widgets: [], capabilities: {}, problems: ['The extension could not be loaded.'] }))
  })
}

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Haku widget preview</title>
<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/page.css">
<style>body{margin:0;background:#18191b}</style></head><body><div id="app"></div><script src="/page.js"></script></body></html>`

const forPage = ({ imageFiles: _, ...state }: PreviewState) => state

export async function preview(root: string, port: number, out: (line: string) => void, registry?: string) {
  const [page, icons] = await Promise.all([pageAssets('preview'), iconDrawings()])
  let state = await describe(root, registry)
  const open = new Set<ServerResponse>()
  const files: Record<string, [type: string, body: string]> = {
    '/': ['text/html; charset=utf-8', html], '/page.js': ['text/javascript; charset=utf-8', page.js], '/page.css': ['text/css; charset=utf-8', page.css],
  }
  const server = createServer((request, response) => {
    // Loopback only, by name too, so another site can't read the page through a name that points here.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(request.headers.host ?? '')) return void response.writeHead(403).end()
    if (request.url === '/updates') {
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
      response.write(`data: ${JSON.stringify(forPage(state))}\n\n`)
      open.add(response)
      response.on('close', () => open.delete(response))
      return
    }
    const image = /^\/api\/v1\/runtime\/extension-images\/([0-9a-f]{64})(?:\?|$)/.exec(request.url ?? '')
    if (image) {
      const file = state.imageFiles?.[image[1]!]
      if (!file) return void response.writeHead(404).end()
      const bytes = Buffer.from(file, 'base64')
      const type = bytes.subarray(0, 4).toString('latin1') === 'RIFF' ? 'image/webp' : 'image/png'
      return void response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(bytes)
    }
    if (request.url === '/icons.json') {
      return void response.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip', 'cache-control': 'no-store' }).end(icons)
    }
    const file = files[request.url ?? '']
    if (!file) return void response.writeHead(404).end()
    response.writeHead(200, { 'content-type': file[0], 'cache-control': 'no-store' }).end(file[1])
  })
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve))
  const address = server.address()
  out(`Preview at http://127.0.0.1:${typeof address === 'object' && address ? address.port : port}`)
  for (const problem of state.problems) out(`✗ ${problem}`)

  let running = Promise.resolve()
  const unwatch = watchSources(root, () => {
    running = running.then(async () => {
      const next = await describe(root, registry)
      // While an edit is broken, keep drawing the last widgets that worked, under the problem.
      state = next.widgets.length || !next.problems.length ? next : { ...state, problems: next.problems }
      for (const response of open) response.write(`data: ${JSON.stringify(forPage(state))}\n\n`)
      for (const problem of next.problems) out(`✗ ${problem}`)
    })
  })
  return { server, async close() { unwatch(); for (const response of open) response.end(); await new Promise(resolve => server.close(resolve)) } }
}
