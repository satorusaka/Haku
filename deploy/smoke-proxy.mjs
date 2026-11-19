import { readFileSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import { createServer } from 'node:tls'

const [workspace] = process.argv.slice(2)
const localAddress = '127.0.0.1'
const server = createServer({
  cert: readFileSync(join(workspace, 'tls.crt')),
  key: readFileSync(join(workspace, 'tls.key')),
}, (client) => {
  const port = Number(readFileSync(join(workspace, 'upstream-port'), 'utf8'))
  if (!port) {
    client.destroy()
    return
  }
  const upstream = connect(port, localAddress)
  client.on('error', () => upstream.destroy())
  client.on('close', () => upstream.destroy())
  upstream.on('error', () => client.destroy())
  client.pipe(upstream).pipe(client)
})

server.listen(0, localAddress, () => {
  writeFileSync(join(workspace, 'tls-port'), String(server.address().port))
})
