import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'

/** A thermometer that answers GET /temperature with `{ "temperature": <°C> }`. Set `state.status` to simulate an outage. */
export function createTemperatureFixture({ token } = {}) {
  const state = { status: 200, temperature: 21.5 }
  const server = createServer((request, response) => {
    if (request.method !== 'GET' || request.url !== '/temperature') return response.writeHead(404).end()
    if (token && request.headers.authorization !== 'Bearer ' + token) return response.writeHead(401).end()
    if (state.status !== 200) return response.writeHead(state.status).end()
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ temperature: state.temperature }))
  })
  return { server, state }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.env.HAKU_TEMPERATURE_HOST ?? '127.0.0.1'
  const port = Number(process.env.HAKU_TEMPERATURE_PORT ?? 8781)
  const { server } = createTemperatureFixture({ token: process.env.HAKU_TEMPERATURE_TOKEN })
  server.listen(port, host, () => console.log('Temperature fixture listening on port ' + server.address().port))
}
