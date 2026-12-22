import { readFileSync } from 'node:fs'

/** This package's version. The compiled package has the same package.json one folder up. */
export const sdkVersion = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version
