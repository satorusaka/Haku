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
const transports = new Set(['adapter-ingress.ts', 'adapter-socket.ts', 'bounded-http.ts', 'external-session.ts', 'home-assistant-session.ts',
  // Home Assistant's own sign-in: its token endpoint, under the same address policy as the WebSocket.
  'home-assistant-oauth.ts',
  // The provider event model every session reports in (HAK-509): types and a pure envelope strip.
  'provider-events.ts',
  // Pure Home Assistant mapping shared by the session and its tests.
  'home-assistant-controls.ts', 'home-assistant-covers.ts', 'home-assistant-fans.ts', 'home-assistant-history.ts', 'home-assistant-lights.ts', 'home-assistant-parts.ts', 'home-assistant-sensors.ts'])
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
    const isTransport = dirname(filename) === integrations && transports.has(relative(integrations, filename))
    for (const specifier of imports) {
      const message = file + ' depends on ' + specifier
      if (!specifier.startsWith('.')) {
        if (isTransport) assert.ok(specifier.startsWith('node:') || transportPackages.has(specifier), message)
        continue
      }
      const destination = resolve(dirname(filename), specifier)
      if (destination === sharedChannel && file === 'integrations/home-assistant-session.ts') continue
      if (destination === sharedHistory && isTransport) continue
      assert.ok(destination.startsWith(v1 + '/'), message)
      assert.ok(![resolve(v1, 'app.ts'), resolve(v1, 'main.ts')].includes(destination), message)
      if (isTransport) assert.ok(dirname(destination) === integrations && transports.has(relative(integrations, destination)), message)
    }
  }
})
