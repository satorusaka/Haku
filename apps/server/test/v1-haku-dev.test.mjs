// `haku dev --server` (HAK-620) against a real server over HTTPS: a code, the first build, then a save after a save.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { createServer } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { options, server } from '../test-support/unpublished-extensions.mjs'

const repository = fileURLToPath(new URL('../../..', import.meta.url))
let hasOpenssl = true
try { execFileSync('openssl', ['version'], { stdio: 'ignore' }) } catch { hasOpenssl = false }
const live = { ...options, skip: options.skip || (hasOpenssl ? false : 'Needs openssl') }

const module = body => `import { defineRuntimeModule } from 'haku-sdk/runtime'
export const { catalog, refresh } = defineRuntimeModule({
  catalog: () => [{ key: 'dust', label: 'Dust', capabilities: ['sensor.number.v1'] }],
  refresh: (ctx, keys) => { ${body} },
})
`
const reports = value => module(`return keys.map(key => ({ key, capability: 'sensor.number.v1', value: ${value} }))`)

async function setup(t) {
  const folder = await mkdtemp(join(tmpdir(), 'haku-dev-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const [key, cert] = [join(folder, 'key.pem'), join(folder, 'cert.pem')]
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' })
  // Stands in for the reverse proxy in front of Haku.
  let port, down = false
  const proxy = createServer({ key: await readFile(key), cert: await readFile(cert) }, (incoming, outgoing) => {
    if (down) return void outgoing.writeHead(502).end('Bad gateway')
    incoming.pipe(request({ port, host: '127.0.0.1', path: incoming.url, method: incoming.method, headers: incoming.headers }, answer => {
      outgoing.writeHead(answer.statusCode, answer.headers)
      answer.pipe(outgoing)
    }).on('error', () => outgoing.writeHead(502).end()))
  })
  await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve))
  t.after(() => { proxy.closeAllConnections(); proxy.close() })
  const address = `https://127.0.0.1:${proxy.address().port}`
  const haku = await server(t, { at: address })
  await haku.app.listen({ port: 0, host: '127.0.0.1' })
  port = haku.app.server.address().port

  const root = join(folder, 'extension'), settings = join(folder, 'settings')
  await mkdir(join(root, 'node_modules'), { recursive: true })
  for (const name of ['package.json', 'src']) await cp(join(repository, 'examples/air-quality', name), join(root, name), { recursive: true })
  const config = await readFile(join(repository, 'examples/air-quality/haku.config.ts'), 'utf8')
  await writeFile(join(root, 'haku.config.ts'), config.replace(/\n    \/\/ Coarse[^]*?\n    location:.*/, ''))
  await writeFile(join(root, 'src/module.ts'), reports('{ value: 12 }'))
  await symlink(join(repository, 'packages/sdk'), join(root, 'node_modules/haku-sdk'))
  function dev(env = { NODE_EXTRA_CA_CERTS: cert }) {
    const child = spawn(process.execPath, [join(repository, 'packages/sdk/src/cli/main.ts'), 'dev', '--server', address, root], { env: { ...process.env, HAKU_CONFIG_DIR: settings, ...env } })
    t.after(() => child.kill('SIGKILL'))
    let text = '', from = 0
    for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { text += data })
    return {
      closed: new Promise(resolve => child.on('close', code => resolve(code))), text: () => text, stop: () => child.kill('SIGINT'),
      /** Waits for a line after the last one waited for. */
      async says(pattern) {
        for (let tick = 0; tick < 600; tick++) {
          const found = text.slice(from).match(pattern)
          if (found) { from += found.index + found[0].length; return found }
          await sleep(25)
        }
        assert.fail(`${pattern} was not printed after:\n${text.slice(0, from)}\n--- since:\n${text.slice(from)}`)
      },
    }
  }
  const edit = async (name, from, to) => writeFile(join(root, name), (await readFile(join(root, name), 'utf8')).replace(from, to))
  const allow = async () => {
    const [{ id }] = (await haku.call('GET', '/extensions/computers')).items
    const { manifestDigest } = await haku.call('GET', `/extensions/computers/${id}/build`)
    return haku.call('POST', `/extensions/computers/${id}/build`, { manifestDigest }, 201)
  }
  return { ...haku, dev, edit, allow, root, settings, outage: value => { down = value } }
}

test('haku dev follows saves on a server, and starts again without a code', live, async t => {
  const { allow, call, dev, developer, edit, list, outage, root, settings } = await setup(t)
  const first = dev()
  await first.says(/Developer mode is off\. Turn it on in Studio/)
  await developer()
  const [, a, b] = await first.says(/Your code is (\w{3})-(\w{3})/)
  await call('POST', '/extensions/computers/approve', { code: a + b }, 204)
  await first.says(/Air quality is live on https:/)
  await first.says(/The first build waits for you\. Allow it in Studio:\n    .*air-quality-api\.open-meteo\.com|The first build waits for you/)
  const { extension } = await allow()
  await first.says(/✓ Installed/)
  await first.says(/It has no connection yet/)
  assert.equal((await stat(join(settings, 'computers.json'))).mode & 0o777, 0o600)
  await call('POST', '/integrations', { name: 'Air', kind: 'extension', endpoint: 'haku-runtime://demo.air-quality', extensionId: extension.id }, 201)
  await first.says(/Air is working/)

  await edit('src/widget.ts', "caption('Air quality')", "caption('Dust')")
  await first.says(/✓ Installed in \d+ ms/)
  assert.equal((await call('GET', '/widgets?limit=1000')).items.length, 1)
  // Reports it got wrong and what the module logs, with reasons.
  await writeFile(join(root, 'src/module.ts'), module(`ctx.log('info', 'Read the sensor'); return keys.map(key => ({ key, capability: 'sensor.number.v1', value: { value: 'high' } }))`))
  await first.says(/✓ Installed/)
  await first.says(/log info: Read the sensor/)
  await first.says(/log error: Report refused: sensor\.number\.v1 for dust at value: /)

  // A save that doesn't build sends nothing.
  const { manifestDigest } = (await list())[0]
  await writeFile(join(root, 'src/module.ts'), 'export const {')
  await first.says(/✗ src\/module\.ts:1:/)
  assert.equal((await list())[0].manifestDigest, manifestDigest)
  // One made while the server is away arrives when it is back.
  outage(true)
  await first.says(/doesn't answer\. Trying again/)
  await writeFile(join(root, 'src/module.ts'), reports('{ value: 13 }'))
  outage(false)
  await first.says(/Connected again/)
  await first.says(/✓ Installed/)
  // New access waits, and a save that takes it back doesn't.
  await edit('haku.config.ts', "purpose: 'Air quality' }]", "purpose: 'Air quality' }, { host: 'api.example.com', purpose: 'More' }]")
  await first.says(/This build waits for new access\. Allow it in Studio:\n    Connects to api\.example\.com/)
  await edit('haku.config.ts', ", { host: 'api.example.com', purpose: 'More' }", '')
  await first.says(/✓ Installed/)

  first.stop()
  assert.equal(await first.closed, 0)
  assert.match(first.text(), /Stopped\. The last build stays on your displays\.\n$/)
  const [computer] = (await call('GET', '/extensions/computers')).items
  assert.equal(computer.live, false)

  const second = dev()
  await second.says(/is live on/)
  assert.doesNotMatch(second.text(), /code/)
  await second.says(/Air is working/)
  await call('DELETE', `/extensions/computers/${computer.id}`, undefined, 204)
  await second.says(/This computer was removed in Studio/)
  assert.equal(await second.closed, 1)
  assert.deepEqual(JSON.parse(await readFile(join(settings, 'computers.json'), 'utf8')), {})
})

test('haku dev stops at a certificate this computer doesn’t trust', live, async t => {
  const { dev } = await setup(t)
  const run = dev({})
  await run.says(/This computer doesn't trust the certificate of https:/)
  assert.equal(await run.closed, 1)
})
