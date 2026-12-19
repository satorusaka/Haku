// Copy just the author's package into a new directory with only the public SDK linked.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { buildExamples } from './build-examples.mjs'

const source = resolve('examples/widget-v3')
const fresh = mkdtempSync(join(tmpdir(),'haku-consumer-'))
const bin = resolve('packages/sdk/src/v3/cli.ts')
mkdirSync(join(fresh,'node_modules/@haku'),{recursive:true})
symlinkSync(resolve('packages/sdk'),join(fresh,'node_modules/@haku/sdk'),'dir')
for (const f of readdirSync(source).filter(name=>/\.ts$|^(tsconfig|package)\.json$/.test(name))) {
  if (f.endsWith('.ts')) {
    for (const [,spec] of readFileSync(join(source,f),'utf8').matchAll(/from\s+['"]([^'"]+)['"]/g))
      assert.ok(spec==='@haku/sdk/v3' || /^\.\/[\w-]+\.ts$/.test(spec),spec)
  }
  copyFileSync(join(source,f),join(fresh,f))
}
execFileSync(resolve('node_modules/.bin/tsc'),['-p',fresh],{cwd:fresh,stdio:'inherit'})
buildExamples()
for(const name of ['readout','light','calendar','climate','capacity','switch','icon-switch','lamp','slider','warmth','stepper','button','segmented-control','media','dimmer','tasks','watch','blind','activity','trend','compare','energy','door','contributions','glance','month','two-months','up-next-month','three-days','week','sunset','date','weather-big-temp','weather-words','weather-week-board','now-playing']) {
  const out = name+'.json'
  execFileSync(process.execPath,[bin,'build',name+'.ts','--registry',join(source,'dist/registry.json'),'--out',out],{cwd:fresh})
  assert.deepEqual(readFileSync(join(source,'dist',out)),readFileSync(join(fresh,out)),name)
}
console.log('Public-consumer artifacts match the workspace builds.')
