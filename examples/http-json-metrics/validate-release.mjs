import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { z } from 'zod'
import { v1ExtensionCatalogSchema, v1ExtensionManifestSchema, v1JsonConnectorSchema, v2WidgetPackageSchema } from '@haku/contracts'
import { manifestMaxBytes, validateExtensionRelease } from '../../apps/server/src/v1/modules/extensions/release.ts'

const [input, option] = process.argv.slice(2)
const schemas = { catalog: v1ExtensionCatalogSchema, manifest: v1ExtensionManifestSchema, connector: v1JsonConnectorSchema, widget: v2WidgetPackageSchema }
if (input === '--schema' && Object.hasOwn(schemas, option)) {
  console.log(JSON.stringify(z.toJSONSchema(schemas[option], { io: 'input' }), null, 2))
} else if (input === '--catalog' && option) {
  const bytes = await readFile(option)
  if (bytes.length > manifestMaxBytes) throw new Error('The catalog exceeds 32 KiB.')
  const catalog = v1ExtensionCatalogSchema.parse(JSON.parse(bytes))
  console.log('Validated catalog with ' + catalog.repositories.length + ' repositories.')
} else if (input && !input.startsWith('--')) {
  const file = resolve(input)
  const bytes = await readFile(file)
  if (bytes.length > manifestMaxBytes) throw new Error('The manifest exceeds 32 KiB.')
  const { repository, version } = v1ExtensionManifestSchema.parse(JSON.parse(bytes))
  const release = await validateExtensionRelease(bytes, repository, version, path => readFile(resolve(dirname(file), path)))
  console.log('Validated ' + release.manifest.id + ' ' + version + ' (' + release.manifestDigest + ').')
} else {
  console.error('Supply a haku-extension.json path, --catalog <path>, or --schema <catalog|manifest|connector|widget>.')
  process.exitCode = 1
}
