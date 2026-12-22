import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import ts from 'typescript'

const source = fileURLToPath(new URL('../src/', import.meta.url))
const v1 = resolve(source, 'v1')
const modules = resolve(v1, 'modules')
const integrations = resolve(modules, 'integrations')
const transports = new Set(['provider-ingress.ts', 'endpoint-policy.ts', 'bounded-http.ts', 'external-session.ts',
  // The provider event model every session reports in (HAK-509): types and a pure envelope strip.
  'provider-events.ts'])
// Home Assistant's own code (HAK-507): its session, sign-in and pure mapping. It stays as independent as a sandboxed
// module, so it can move into an extension (HAK-524) without untangling Haku's storage first.
const homeAssistant = 'providers/home-assistant/'
const isTransportFile = filename => {
  const file = relative(integrations, filename)
  return transports.has(file) || file.startsWith(homeAssistant)
}
const sharedChannel = resolve(source, 'platform/home-assistant-socket.ts')
// Pure history shaping (node:crypto and contracts only), shared by extension runtimes and Home Assistant history (HAK-328).
const sharedHistory = resolve(integrations, 'runtime/history.ts')
// The v3 contracts are pure: calendar ranges and history requests (HAK-327, HAK-328).
const transportPackages = new Set(['@haku/contracts', '@haku/contracts/v3', 'ws', 'zod'])

test('v1 domain modules stay below composition and provider transports stay independent of application storage', async () => {
  const files = await readdir(modules, { recursive: true })
  for (const file of files.filter(name => name.endsWith('.ts'))) {
    const filename = resolve(modules, file)
    const code = await readFile(filename, 'utf8')
    const imports = ts.preProcessFile(code, true).importedFiles.map(dependency => dependency.fileName)
    const isTransport = isTransportFile(filename)
    for (const specifier of imports) {
      const message = file + ' depends on ' + specifier
      if (!specifier.startsWith('.')) {
        if (isTransport) assert.ok(specifier.startsWith('node:') || transportPackages.has(specifier), message)
        continue
      }
      const destination = resolve(dirname(filename), specifier)
      if (destination === sharedChannel && file === `integrations/${homeAssistant}session.ts`) continue
      if (destination === sharedHistory && isTransport) continue
      assert.ok(destination.startsWith(v1 + '/'), message)
      assert.ok(![resolve(v1, 'app.ts'), resolve(v1, 'main.ts')].includes(destination), message)
      // Only the lifecycle, which runs every provider's session, reaches into a provider's own code.
      if (!isTransport && file !== 'integrations/lifecycle.ts') assert.ok(!relative(integrations, destination).startsWith(homeAssistant), message)
      if (isTransport) assert.ok(isTransportFile(destination), message)
    }
  }
})
