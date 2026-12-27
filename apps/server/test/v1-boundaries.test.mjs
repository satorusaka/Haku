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
const isTransportFile = filename => transports.has(relative(integrations, filename))
const homeAssistantSource = resolve(source, '../../../extensions/home-assistant/src') + '/'
// The contracts are pure: calendar ranges and history requests (HAK-327, HAK-328). So is history shaping (node:crypto
// and contracts only), used by extension runtimes.
const transportPackages = new Set(['@haku/contracts', '@haku/contracts/widgets', '@haku/extension-host/history', 'ws', 'zod'])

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
      assert.ok(destination.startsWith(v1 + '/'), message)
      assert.ok(![resolve(v1, 'app.ts'), resolve(v1, 'main.ts')].includes(destination), message)
      if (isTransport) assert.ok(isTransportFile(destination), message)
    }
  }
})

test('the Home Assistant extension runs in the sandbox: its code imports only the SDK and icon tables', async () => {
  for (const file of (await readdir(homeAssistantSource)).filter(name => name.endsWith('.ts'))) {
    const code = await readFile(homeAssistantSource + file, 'utf8')
    for (const [, types, specifier] of code.matchAll(/^import (type )?[^;]*? from '([^']+)'/gm)) {
      assert.ok(types || /^\.\/[a-z-]+\.ts$/.test(specifier) || ['haku-sdk/runtime', '@haku/contracts/mdi-icons', '@haku/contracts/climate-option-icons'].includes(specifier), `${file} depends on ${specifier}`)
    }
  }
})

test('Studio and the display use no browser feature that plain HTTP lacks without a way out (ADR-043)', async () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  // The PIN has its own hash, copying falls back to a selection, and the other two are development pages.
  const handled = new Set(['apps/display/src/pin.ts', 'apps/studio-web/src/components/haku/copy-field.tsx', 'apps/display/src/settings-fixture.tsx', 'packages/browser/src/widget-lab.ts'])
  for (const folder of ['apps/studio-web/src', 'apps/display/src', 'packages/browser/src', 'packages/renderer-react/src']) {
    for (const file of (await readdir(resolve(root, folder), { recursive: true })).filter(name => /\.tsx?$/.test(name) && !name.includes('.spec.'))) {
      const path = folder + '/' + file
      const code = await readFile(resolve(root, path), 'utf8')
      if (!handled.has(path)) assert.doesNotMatch(code, /crypto\s*\.\s*(randomUUID|subtle)|navigator\s*\.\s*clipboard/, path + ': use newId() from @haku/browser or copyText()')
    }
  }
})
