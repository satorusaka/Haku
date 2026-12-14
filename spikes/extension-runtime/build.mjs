import { build } from 'esbuild'
for (const name of ['sgbus', 'beszel', 'hostile']) {
  await build({ entryPoints: [`modules/${name}/runtime.mjs`], bundle: true, format: 'iife', globalName: '__module', target: 'es2020', outfile: `dist/${name}.js`, logLevel: 'warning' })
}
// Throwaway self-signed certificates for the fixture servers.
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
for (const name of ['', 'other-']) if (!existsSync(`fixtures/${name}cert.pem`))
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `fixtures/${name}key.pem`, '-out', `fixtures/${name}cert.pem`, '-days', '30', '-subj', '/CN=beszel.local'], { stdio: 'ignore' })
