// Build preset for runtime modules (ADR-041, HAK-217). A runtime module is one bundled script that Haku runs in its
// sandbox. Pass these options to esbuild's `build`:
//
//   import { build } from 'esbuild'
//   import { runtimeModuleBuildOptions } from '@haku/sdk/runtime'
//   await build(runtimeModuleBuildOptions('src/runtime.ts', 'release/runtime.js'))
//
// The entry exports `catalog`, `refresh` and optionally `invoke`. The sandbox has web-standard globals (fetch, URL,
// Headers, TextEncoder, crypto.subtle digest and HMAC, AbortController, bounded setTimeout) but no Node APIs, so the
// preset refuses `node:` imports and Node built-ins with a message instead of a bundle that fails at run time.

/** Node built-in modules that don't exist in the sandbox. */
export const sandboxUnavailableModules = [
  'assert', 'async_hooks', 'buffer', 'child_process', 'cluster', 'crypto', 'dgram', 'diagnostics_channel', 'dns', 'domain',
  'events', 'fs', 'fs/promises', 'http', 'http2', 'https', 'inspector', 'module', 'net', 'os', 'path', 'perf_hooks',
  'process', 'querystring', 'readline', 'repl', 'stream', 'string_decoder', 'sys', 'timers', 'tls', 'trace_events', 'tty',
  'url', 'util', 'v8', 'vm', 'wasi', 'worker_threads', 'zlib',
] as const

type OnResolveResult = { errors?: { text: string; detail?: string }[] }
type PluginBuild = { onResolve(options: { filter: RegExp }, callback: (args: { path: string; importer: string }) => OnResolveResult | undefined): void }
type Plugin = { name: string; setup(build: PluginBuild): void }

const builtins = new RegExp(`^(node:.*|${sandboxUnavailableModules.map(name => name.replace('/', '\\/')).join('|')})(\\/.*)?$`)

/** An esbuild plugin that stops the build at the first Node-only import, naming the file that asked for it. */
export function refuseNodeBuiltins(): Plugin {
  return {
    name: 'haku-runtime-refuse-node-builtins',
    setup(build) {
      build.onResolve({ filter: builtins }, args => ({
        errors: [{
          text: `"${args.path}" is a Node API, which runtime modules can't use.`,
          detail: `Imported by ${args.importer || 'the entry point'}. Use ctx or the web-standard globals (fetch, URL, crypto.subtle) instead.`,
        }],
      }))
    },
  }
}

/** esbuild options that bundle a runtime module the way Haku loads it. */
export function runtimeModuleBuildOptions(entryPoint: string, outfile: string) {
  return {
    entryPoints: [entryPoint],
    outfile,
    bundle: true,
    format: 'iife' as const,
    globalName: '__module',
    platform: 'neutral' as const,
    // QuickJS supports ES2023; esbuild lowers anything newer.
    target: 'es2023',
    mainFields: ['browser', 'module', 'main'],
    conditions: ['worker', 'browser', 'import', 'default'],
    minify: false,
    legalComments: 'inline' as const,
    plugins: [refuseNodeBuiltins()],
    logLevel: 'warning' as const,
  }
}
