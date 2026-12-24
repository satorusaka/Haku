// What a runtime module finds beside JavaScript itself (HAK-625): the globals of
// packages/extension-host/src/sandbox-globals.js, and nothing else a browser or Node has. A module's tsconfig.json asks
// for it with "types": ["haku-sdk/sandbox"], and leaves out the DOM library.

type HeadersInit = Headers | [string, string][] | Record<string, string>
interface Headers {
  append(name: string, value: string): void
  delete(name: string): void
  get(name: string): string | null
  has(name: string): boolean
  set(name: string, value: string): void
  forEach(callback: (value: string, name: string, headers: Headers) => void, thisArg?: unknown): void
  keys(): IterableIterator<string>
  values(): IterableIterator<string>
  entries(): IterableIterator<[string, string]>
  [Symbol.iterator](): IterableIterator<[string, string]>
}
declare var Headers: { prototype: Headers; new(init?: HeadersInit): Headers }

/** Text, a form or bytes. Streams, `Blob` and `FormData` can't be sent. */
type BodyInit = string | URLSearchParams | ArrayBuffer | ArrayBufferView
interface Body {
  readonly bodyUsed: boolean
  text(): Promise<string>
  json(): Promise<any>
  arrayBuffer(): Promise<ArrayBuffer>
  bytes(): Promise<Uint8Array<ArrayBuffer>>
}
interface RequestInit {
  method?: string
  headers?: HeadersInit
  body?: BodyInit | null
  signal?: AbortSignal | null
}
interface Request extends Body {
  readonly url: string
  readonly method: string
  readonly headers: Headers
  readonly signal: AbortSignal
  clone(): Request
}
declare var Request: { prototype: Request; new(input: string | URL | Request, init?: RequestInit): Request }
interface ResponseInit { status?: number; statusText?: string; headers?: HeadersInit }
interface Response extends Body {
  readonly ok: boolean
  readonly status: number
  readonly statusText: string
  readonly headers: Headers
  readonly url: string
  clone(): Response
}
declare var Response: { prototype: Response; new(body?: string | null, init?: ResponseInit): Response; json(data: unknown, init?: ResponseInit): Response }
/** The same requests as `ctx.fetch`, under the same rules. */
declare function fetch(input: string | URL | Request, init?: RequestInit): Promise<Response>

interface URLSearchParams {
  readonly size: number
  append(name: string, value: string): void
  delete(name: string, value?: string): void
  get(name: string): string | null
  getAll(name: string): string[]
  has(name: string, value?: string): boolean
  set(name: string, value: string): void
  sort(): void
  forEach(callback: (value: string, name: string, params: URLSearchParams) => void, thisArg?: unknown): void
  keys(): IterableIterator<string>
  values(): IterableIterator<string>
  entries(): IterableIterator<[string, string]>
  [Symbol.iterator](): IterableIterator<[string, string]>
  toString(): string
}
declare var URLSearchParams: { prototype: URLSearchParams; new(init?: string | URLSearchParams | Iterable<[string, string]> | string[][] | Record<string, string>): URLSearchParams }
interface URL {
  href: string
  readonly origin: string
  protocol: string
  username: string
  password: string
  host: string
  hostname: string
  port: string
  pathname: string
  search: string
  readonly searchParams: URLSearchParams
  hash: string
  toString(): string
  toJSON(): string
}
declare var URL: { prototype: URL; new(url: string | URL, base?: string | URL): URL; canParse(url: string | URL, base?: string | URL): boolean; parse(url: string | URL, base?: string | URL): URL | null }

interface AbortSignal {
  readonly aborted: boolean
  readonly reason: any
  onabort: ((event: { type: 'abort'; target: AbortSignal }) => void) | null
  throwIfAborted(): void
  addEventListener(type: 'abort', listener: (event: { type: 'abort'; target: AbortSignal }) => void): void
  removeEventListener(type: 'abort', listener: (event: { type: 'abort'; target: AbortSignal }) => void): void
}
declare var AbortSignal: { prototype: AbortSignal; abort(reason?: unknown): AbortSignal; timeout(milliseconds: number): AbortSignal; any(signals: Iterable<AbortSignal>): AbortSignal }
interface AbortController { readonly signal: AbortSignal; abort(reason?: unknown): void }
declare var AbortController: { prototype: AbortController; new(): AbortController }
interface DOMException extends Error {}
declare var DOMException: { prototype: DOMException; new(message?: string, name?: string): DOMException }

/** A timer ends with the call that set it. There is no `setInterval`: Haku decides when the module runs. */
declare function setTimeout(callback: (...args: any[]) => void, milliseconds?: number, ...args: any[]): number
declare function clearTimeout(timer: number | undefined): void
declare function queueMicrotask(callback: () => void): void
declare function structuredClone<Value>(value: Value): Value

interface TextEncoder { readonly encoding: 'utf-8'; encode(text?: string): Uint8Array<ArrayBuffer> }
declare var TextEncoder: { prototype: TextEncoder; new(): TextEncoder }
interface TextDecoder { readonly encoding: 'utf-8'; decode(bytes?: ArrayBuffer | ArrayBufferView): string }
declare var TextDecoder: { prototype: TextDecoder; new(label?: 'utf-8' | 'utf8'): TextDecoder }
declare function atob(text: string): string
declare function btoa(text: string): string

type HashName = 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512'
interface CryptoKey { readonly type: 'secret'; readonly extractable: false; readonly algorithm: { name: 'HMAC'; hash: { name: string } }; readonly usages: string[] }
declare var crypto: {
  randomUUID(): `${string}-${string}-${string}-${string}-${string}`
  getRandomValues<Values extends ArrayBufferView>(array: Values): Values
  readonly subtle: {
    digest(algorithm: HashName | { name: HashName }, data: ArrayBuffer | ArrayBufferView): Promise<ArrayBuffer>
    importKey(format: 'raw', key: ArrayBuffer | ArrayBufferView, algorithm: { name: 'HMAC'; hash: HashName | { name: HashName } }, extractable: boolean, usages: ('sign' | 'verify')[]): Promise<CryptoKey>
    sign(algorithm: 'HMAC' | { name: 'HMAC' }, key: CryptoKey, data: ArrayBuffer | ArrayBufferView): Promise<ArrayBuffer>
    verify(algorithm: 'HMAC' | { name: 'HMAC' }, key: CryptoKey, signature: ArrayBuffer | ArrayBufferView, data: ArrayBuffer | ArrayBufferView): Promise<boolean>
  }
}

/** Writes to the extension's log, as `ctx.log` does. */
declare var console: Record<'debug' | 'log' | 'info' | 'warn' | 'error', (...values: unknown[]) => void>
