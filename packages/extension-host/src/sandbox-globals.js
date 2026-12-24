// Web-standard globals for runtime modules (HAK-217). Runs inside the sandbox after the prelude, before the module.
// Everything here is plain JavaScript over `ctx` and a few synchronous host helpers, so it opens no new way out:
// `fetch` goes through the same request checker as `ctx.fetch`.
'use strict';
(() => {
  const helpers = globalThis.__helpers; delete globalThis.__helpers;
  const ctx = globalThis.__ctx; delete globalThis.__ctx;
  const define = (name, value) => Object.defineProperty(globalThis, name, { value, writable: true, configurable: true, enumerable: false });

  // --- Text ---------------------------------------------------------------------------------------------------------
  class TextEncoder {
    get encoding() { return 'utf-8' }
    encode(input = '') {
      const text = String(input), out = [];
      for (let i = 0; i < text.length; i++) {
        let code = text.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
          const next = text.charCodeAt(i + 1);
          if (next >= 0xdc00 && next <= 0xdfff) { code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00); i++ }
          else code = 0xfffd;
        } else if (code >= 0xd800 && code <= 0xdfff) code = 0xfffd;
        if (code < 0x80) out.push(code);
        else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 63));
        else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
        else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
      }
      return new Uint8Array(out);
    }
  }
  const bytesOf = input => input instanceof Uint8Array ? input : ArrayBuffer.isView(input)
    ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : new Uint8Array(input ?? 0);
  class TextDecoder {
    constructor(label = 'utf-8') {
      if (!/^utf-?8$/i.test(String(label))) throw new RangeError('Only utf-8 is supported');
    }
    get encoding() { return 'utf-8' }
    decode(input) {
      const bytes = bytesOf(input);
      let out = '';
      for (let i = 0; i < bytes.length;) {
        const b = bytes[i];
        let code = 0xfffd, size = 1;
        if (b < 0x80) code = b;
        else if (b >= 0xc2 && b < 0xe0 && (bytes[i + 1] & 0xc0) === 0x80) { code = ((b & 31) << 6) | (bytes[i + 1] & 63); size = 2 }
        else if (b >= 0xe0 && b < 0xf0 && (bytes[i + 1] & 0xc0) === 0x80 && (bytes[i + 2] & 0xc0) === 0x80) {
          code = ((b & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63); size = 3;
          if (code < 0x800 || (code >= 0xd800 && code <= 0xdfff)) code = 0xfffd;
        } else if (b >= 0xf0 && b < 0xf5 && (bytes[i + 1] & 0xc0) === 0x80 && (bytes[i + 2] & 0xc0) === 0x80 && (bytes[i + 3] & 0xc0) === 0x80) {
          code = ((b & 7) << 18) | ((bytes[i + 1] & 63) << 12) | ((bytes[i + 2] & 63) << 6) | (bytes[i + 3] & 63); size = 4;
          if (code < 0x10000 || code > 0x10ffff) code = 0xfffd;
        }
        out += String.fromCodePoint(code);
        i += size;
      }
      return out.charCodeAt(0) === 0xfeff ? out.slice(1) : out;
    }
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function btoa(input) {
    const text = String(input);
    let out = '';
    for (let i = 0; i < text.length; i += 3) {
      const a = text.charCodeAt(i), b = text.charCodeAt(i + 1), c = text.charCodeAt(i + 2);
      if (a > 255 || b > 255 || c > 255) throw new Error('btoa: character outside Latin-1');
      const n = (a << 16) | ((b || 0) << 8) | (c || 0);
      out += alphabet[n >> 18] + alphabet[(n >> 12) & 63] + (i + 1 < text.length ? alphabet[(n >> 6) & 63] : '=') + (i + 2 < text.length ? alphabet[n & 63] : '=');
    }
    return out;
  }
  function atob(input) {
    const text = String(input).replace(/[\t\n\f\r ]/g, '').replace(/={1,2}$/, '');
    if (/[^A-Za-z0-9+/]/.test(text) || text.length % 4 === 1) throw new Error('atob: invalid base64');
    let out = '', bits = 0, value = 0;
    for (const char of text) {
      value = (value << 6) | alphabet.indexOf(char); bits += 6;
      if (bits >= 8) { bits -= 8; out += String.fromCharCode((value >> bits) & 255) }
    }
    return out;
  }

  // --- URL ----------------------------------------------------------------------------------------------------------
  const encodeForm = value => encodeURIComponent(value).replace(/%20/g, '+').replace(/[!'()~]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  const decodeForm = value => { try { return decodeURIComponent(value.replace(/\+/g, ' ')) } catch { return value } };
  class URLSearchParams {
    #list = [];
    #owner = null;
    constructor(init = '') {
      if (typeof init === 'string') this.#parse(init);
      else if (init instanceof URLSearchParams) this.#list = init.#list.map(pair => [...pair]);
      else if (init && typeof init[Symbol.iterator] === 'function') for (const [k, v] of init) this.#list.push([String(k), String(v)]);
      else if (init && typeof init === 'object') for (const k of Object.keys(init)) this.#list.push([k, String(init[k])]);
    }
    #parse(text) {
      this.#list = [];
      for (const part of String(text).replace(/^\?/, '').split('&')) {
        if (!part) continue;
        const at = part.indexOf('=');
        this.#list.push(at < 0 ? [decodeForm(part), ''] : [decodeForm(part.slice(0, at)), decodeForm(part.slice(at + 1))]);
      }
    }
    #update() { if (this.#owner) this.#owner._setSearch(this.toString()) }
    static _attach(params, owner, search) { params.#parse(search); params.#owner = owner }
    static _reparse(params, search) { params.#parse(search) }
    get size() { return this.#list.length }
    append(k, v) { this.#list.push([String(k), String(v)]); this.#update() }
    delete(k, v) { this.#list = this.#list.filter(([a, b]) => a !== String(k) || (v !== undefined && b !== String(v))); this.#update() }
    get(k) { return this.#list.find(([a]) => a === String(k))?.[1] ?? null }
    getAll(k) { return this.#list.filter(([a]) => a === String(k)).map(([, b]) => b) }
    has(k, v) { return this.#list.some(([a, b]) => a === String(k) && (v === undefined || b === String(v))) }
    set(k, v) {
      const at = this.#list.findIndex(([a]) => a === String(k));
      if (at < 0) this.#list.push([String(k), String(v)]);
      else { this.#list[at][1] = String(v); this.#list = this.#list.filter(([a], i) => a !== String(k) || i === at) }
      this.#update();
    }
    sort() { this.#list.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)); this.#update() }
    forEach(fn, self) { for (const [k, v] of this.#list) fn.call(self, v, k, this) }
    keys() { return this.#list.map(([k]) => k)[Symbol.iterator]() }
    values() { return this.#list.map(([, v]) => v)[Symbol.iterator]() }
    entries() { return this.#list.map(pair => [...pair])[Symbol.iterator]() }
    [Symbol.iterator]() { return this.entries() }
    toString() { return this.#list.map(([k, v]) => encodeForm(k) + '=' + encodeForm(v)).join('&') }
  }
  class URL {
    #parts;
    #params = new URLSearchParams();
    constructor(input, base) {
      this.#load(helpers.parseUrl(String(input), base === undefined ? '' : String(base), base !== undefined));
      URLSearchParams._attach(this.#params, this, this.#parts.search);
    }
    #load(raw) {
      const parsed = JSON.parse(raw);
      if (parsed.error) throw new TypeError(parsed.error);
      this.#parts = parsed;
    }
    #set(name, value) {
      this.#load(helpers.setUrl(this.#parts.href, name, String(value)));
      if (name === 'search' || name === 'href') URLSearchParams._reparse(this.#params, this.#parts.search);
    }
    static canParse(input, base) { try { new URL(input, base); return true } catch { return false } }
    static parse(input, base) { try { return new URL(input, base) } catch { return null } }
    _setSearch(search) { this.#load(helpers.setUrl(this.#parts.href, 'search', search)) }
    get searchParams() { return this.#params }
    get origin() { return this.#parts.origin }
    get href() { return this.#parts.href } set href(v) { this.#set('href', v) }
    get protocol() { return this.#parts.protocol } set protocol(v) { this.#set('protocol', v) }
    get username() { return this.#parts.username } set username(v) { this.#set('username', v) }
    get password() { return this.#parts.password } set password(v) { this.#set('password', v) }
    get host() { return this.#parts.host } set host(v) { this.#set('host', v) }
    get hostname() { return this.#parts.hostname } set hostname(v) { this.#set('hostname', v) }
    get port() { return this.#parts.port } set port(v) { this.#set('port', v) }
    get pathname() { return this.#parts.pathname } set pathname(v) { this.#set('pathname', v) }
    get search() { return this.#parts.search } set search(v) { this.#set('search', v) }
    get hash() { return this.#parts.hash } set hash(v) { this.#set('hash', v) }
    toString() { return this.#parts.href }
    toJSON() { return this.#parts.href }
  }

  // --- Headers, Request, Response -----------------------------------------------------------------------------------
  const headerName = name => {
    const lower = String(name).toLowerCase();
    if (!/^[!#$%&'*+.^_`|~0-9a-z-]+$/.test(lower)) throw new TypeError('Invalid header name: ' + name);
    return lower;
  };
  class Headers {
    #map = new Map();
    constructor(init) {
      if (init instanceof Headers) for (const [k, v] of init) this.append(k, v);
      else if (Array.isArray(init)) for (const [k, v] of init) this.append(k, v);
      else if (init && typeof init === 'object') for (const k of Object.keys(init)) this.append(k, init[k]);
    }
    append(k, v) { const n = headerName(k); const old = this.#map.get(n); this.#map.set(n, old === undefined ? String(v).trim() : old + ', ' + String(v).trim()) }
    delete(k) { this.#map.delete(headerName(k)) }
    get(k) { return this.#map.get(headerName(k)) ?? null }
    getSetCookie() { return [] }
    has(k) { return this.#map.has(headerName(k)) }
    set(k, v) { this.#map.set(headerName(k), String(v).trim()) }
    forEach(fn, self) { for (const [k, v] of this) fn.call(self, v, k, this) }
    keys() { return [...this.#map.keys()].sort()[Symbol.iterator]() }
    values() { return [...this].map(([, v]) => v)[Symbol.iterator]() }
    entries() { return [...this.#map.keys()].sort().map(k => [k, this.#map.get(k)])[Symbol.iterator]() }
    [Symbol.iterator]() { return this.entries() }
  }
  async function bodyText(body) {
    if (body == null) return null;
    if (typeof body === 'string') return body;
    if (body instanceof URLSearchParams) return body.toString();
    if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return new TextDecoder().decode(body);
    throw new TypeError('Runtime modules can send text, JSON, URLSearchParams or bytes as a body');
  }
  const bodyType = body => typeof body === 'string' ? 'text/plain;charset=UTF-8'
    : body instanceof URLSearchParams ? 'application/x-www-form-urlencoded;charset=UTF-8' : null;
  class Body {
    #text; #used = false;
    _init(text) { this.#text = text }
    get bodyUsed() { return this.#used }
    // Libraries check for a body before reading it; streaming it isn't supported.
    get body() { return this.#text == null ? null : Object.freeze({ locked: false, getReader() { throw new TypeError('Streams are not available in runtime modules') } }) }
    async text() {
      if (this.#used) throw new TypeError('Body has already been read');
      this.#used = true;
      return this.#text ?? '';
    }
    async json() { return JSON.parse(await this.text()) }
    async arrayBuffer() { return new TextEncoder().encode(await this.text()).buffer }
    async bytes() { return new TextEncoder().encode(await this.text()) }
    async blob() { throw new TypeError('Blob is not available in runtime modules') }
    async formData() { throw new TypeError('FormData is not available in runtime modules') }
    _peek() { return this.#text }
  }
  class Request extends Body {
    constructor(input, init = {}) {
      super();
      const from = input instanceof Request ? input : null;
      this.url = from ? from.url : new URL(String(input)).href;
      this.method = String(init.method ?? from?.method ?? 'GET').toUpperCase();
      this.headers = new Headers(init.headers ?? from?.headers);
      this.signal = init.signal ?? from?.signal ?? new AbortController().signal;
      this.redirect = init.redirect ?? from?.redirect ?? 'manual';
      this.credentials = 'omit'; this.mode = 'cors'; this.cache = 'no-store';
      this._body = init.body !== undefined ? init.body : from?._body;
      if (this._body != null && (this.method === 'GET' || this.method === 'HEAD')) throw new TypeError('A GET or HEAD request has no body');
      const type = bodyType(this._body);
      if (type && !this.headers.has('content-type')) this.headers.set('content-type', type);
    }
    async text() { return (await bodyText(this._body)) ?? '' }
    clone() { return new Request(this) }
  }
  class Response extends Body {
    constructor(body = null, init = {}) {
      super();
      this.status = init.status ?? 200;
      this.statusText = init.statusText ?? '';
      this.headers = new Headers(init.headers);
      this.url = init.url ?? '';
      this.redirected = false;
      this.type = 'default';
      this._init(typeof body === 'string' ? body : body == null ? null : String(body));
    }
    get ok() { return this.status >= 200 && this.status < 300 }
    clone() { return new Response(this._peek(), { status: this.status, statusText: this.statusText, headers: this.headers, url: this.url }) }
    static json(data, init = {}) {
      const headers = new Headers(init.headers);
      if (!headers.has('content-type')) headers.set('content-type', 'application/json');
      return new Response(JSON.stringify(data), { ...init, headers });
    }
    static error() { return new Response(null, { status: 0 }) }
    static redirect(url, status = 302) { return new Response(null, { status, headers: { location: String(url) } }) }
  }

  // --- Abort and timers ---------------------------------------------------------------------------------------------
  class AbortSignal {
    #aborted = false; #reason; #listeners = [];
    onabort = null;
    get aborted() { return this.#aborted }
    get reason() { return this.#reason }
    throwIfAborted() { if (this.#aborted) throw this.#reason }
    addEventListener(type, fn) { if (type === 'abort') this.#listeners.push(fn) }
    removeEventListener(type, fn) { this.#listeners = this.#listeners.filter(item => item !== fn) }
    _abort(reason) {
      if (this.#aborted) return;
      this.#aborted = true;
      this.#reason = reason ?? new DOMException('This operation was aborted', 'AbortError');
      const event = { type: 'abort', target: this };
      for (const fn of [...this.#listeners]) fn.call(this, event);
      this.onabort?.call(this, event);
    }
    static abort(reason) { const c = new AbortController(); c.abort(reason); return c.signal }
    static timeout(ms) { const c = new AbortController(); setTimeout(() => c.abort(new DOMException('The operation timed out', 'TimeoutError')), ms); return c.signal }
    static any(signals) {
      const c = new AbortController();
      for (const s of signals) { if (s.aborted) { c.abort(s.reason); break } s.addEventListener('abort', () => c.abort(s.reason)) }
      return c.signal;
    }
  }
  class AbortController {
    #signal = new AbortSignal();
    get signal() { return this.#signal }
    abort(reason) { this.#signal._abort(reason) }
  }
  class DOMException extends Error {
    constructor(message = '', name = 'Error') { super(message); this.name = name }
  }
  // A timer lives only as long as the call that set it: Haku drops it when the call ends.
  let nextTimer = 1;
  const timers = new Map();
  function setTimeout(fn, ms = 0, ...args) {
    const id = nextTimer++;
    timers.set(id, true);
    helpers.sleep(Math.max(0, Number(ms) || 0)).then(() => {
      if (!timers.delete(id)) return;
      if (typeof fn === 'function') fn(...args);
    });
    return id;
  }
  const clearTimeout = id => { timers.delete(id) };
  const queueMicrotask = fn => { Promise.resolve().then(fn) };

  // Present so libraries can check `instanceof`; sending them as a body is refused.
  class Blob {
    #text;
    constructor(parts = [], options = {}) { this.#text = parts.map(part => typeof part === 'string' ? part : new TextDecoder().decode(part)).join(''); this.type = String(options.type ?? '') }
    get size() { return new TextEncoder().encode(this.#text).length }
    async text() { return this.#text }
    async arrayBuffer() { return new TextEncoder().encode(this.#text).buffer }
  }
  class FormData {
    #list = [];
    append(k, v) { this.#list.push([String(k), v]) }
    get(k) { return this.#list.find(([a]) => a === String(k))?.[1] ?? null }
    getAll(k) { return this.#list.filter(([a]) => a === String(k)).map(([, b]) => b) }
    has(k) { return this.#list.some(([a]) => a === String(k)) }
    set(k, v) { this.delete(k); this.append(k, v) }
    delete(k) { this.#list = this.#list.filter(([a]) => a !== String(k)) }
    entries() { return this.#list.map(pair => [...pair])[Symbol.iterator]() }
    [Symbol.iterator]() { return this.entries() }
  }
  class ReadableStream { constructor() { throw new TypeError('Streams are not available in runtime modules') } }

  // --- fetch --------------------------------------------------------------------------------------------------------
  async function fetch(input, init = {}) {
    const request = new Request(input, init);
    request.signal.throwIfAborted();
    const headers = {};
    for (const [k, v] of request.headers) headers[k] = v;
    const body = await bodyText(request._body);
    const pending = ctx.fetch(request.url, { method: request.method, headers, body });
    const answer = await new Promise((resolve, reject) => {
      request.signal.addEventListener('abort', () => reject(request.signal.reason));
      pending.then(resolve, error => reject(new TypeError('fetch failed: ' + error.message)));
    });
    const response = new Response(await answer.text(), { status: answer.status, headers: answer.headers, url: request.url });
    return response;
  }

  // --- crypto -------------------------------------------------------------------------------------------------------
  const hashName = algorithm => {
    const name = String(typeof algorithm === 'object' ? algorithm.name : algorithm).toUpperCase();
    if (!['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'].includes(name)) throw new DOMException('Unsupported algorithm: ' + name, 'NotSupportedError');
    return name;
  };
  const toList = data => Array.from(bytesOf(typeof data === 'string' ? new TextEncoder().encode(data) : data));
  const subtle = Object.freeze({
    async digest(algorithm, data) { return new Uint8Array(JSON.parse(helpers.digest(hashName(algorithm), JSON.stringify(toList(data))))).buffer },
    async importKey(format, keyData, algorithm, extractable, usages) {
      if (format !== 'raw' || String(algorithm?.name).toUpperCase() !== 'HMAC') throw new DOMException('Only raw HMAC keys are supported', 'NotSupportedError');
      return Object.freeze({ type: 'secret', algorithm: { name: 'HMAC', hash: { name: hashName(algorithm.hash) } }, usages: [...usages], extractable: false, _raw: toList(keyData) });
    },
    async sign(algorithm, key, data) {
      if (String(algorithm?.name ?? algorithm).toUpperCase() !== 'HMAC' || !key?._raw) throw new DOMException('Only HMAC signing is supported', 'NotSupportedError');
      return new Uint8Array(JSON.parse(helpers.hmac(key.algorithm.hash.name, JSON.stringify(key._raw), JSON.stringify(toList(data))))).buffer;
    },
    async verify(algorithm, key, signature, data) {
      const expected = new Uint8Array(await this.sign(algorithm, key, data)), given = bytesOf(signature);
      return expected.length === given.length && expected.every((b, i) => b === given[i]);
    },
  });
  const crypto = Object.freeze({
    subtle,
    randomUUID: () => helpers.randomUUID(),
    getRandomValues(array) {
      if (!ArrayBuffer.isView(array) || array.byteLength > 65536) throw new TypeError('getRandomValues takes a typed array of at most 65536 bytes');
      const bytes = JSON.parse(helpers.randomBytes(array.byteLength));
      new Uint8Array(array.buffer, array.byteOffset, array.byteLength).set(bytes);
      return array;
    },
  });

  // --- structuredClone ----------------------------------------------------------------------------------------------
  function structuredClone(value, seen = new Map()) {
    if (value === null || typeof value !== 'object') {
      if (typeof value === 'function' || typeof value === 'symbol') throw new DOMException('Value could not be cloned', 'DataCloneError');
      return value;
    }
    if (seen.has(value)) return seen.get(value);
    let out;
    if (value instanceof Date) out = new Date(value.getTime());
    else if (value instanceof RegExp) out = new RegExp(value.source, value.flags);
    else if (ArrayBuffer.isView(value)) out = new value.constructor(value);
    else if (value instanceof ArrayBuffer) out = value.slice(0);
    else if (value instanceof Map) { out = new Map(); seen.set(value, out); for (const [k, v] of value) out.set(structuredClone(k, seen), structuredClone(v, seen)); return out }
    else if (value instanceof Set) { out = new Set(); seen.set(value, out); for (const v of value) out.add(structuredClone(v, seen)); return out }
    else if (Array.isArray(value)) { out = []; seen.set(value, out); value.forEach((v, i) => { out[i] = structuredClone(v, seen) }); return out }
    else { out = {}; seen.set(value, out); for (const k of Object.keys(value)) out[k] = structuredClone(value[k], seen); return out }
    seen.set(value, out);
    return out;
  }

  // --- console ------------------------------------------------------------------------------------------------------
  function shown(value) {
    if (typeof value === 'string') return value;
    if (value instanceof Error) return value.name + ': ' + value.message;
    if (value === null || typeof value !== 'object') return typeof value === 'function' ? '[function]' : String(value);
    const over = [];
    try {
      return JSON.stringify(value, function (key, item) {
        if (typeof item === 'bigint') return item + 'n';
        if (item instanceof Error) return shown(item);
        if (item instanceof Map || item instanceof Set) return [...item];
        if (item === null || typeof item !== 'object') return item;
        while (over.length && over.at(-1) !== this) over.pop();
        if (over.includes(item)) return '[circular]';
        over.push(item);
        return item;
      }) ?? '[object]';
    } catch { return '[object]' }
  }
  const console = Object.fromEntries([['debug', 'debug'], ['log', 'info'], ['info', 'info'], ['warn', 'warn'], ['error', 'error']]
    .map(([name, level]) => [name, (...values) => ctx.log(level, values.map(shown).join(' '))]));

  // --- Intl ---------------------------------------------------------------------------------------------------------
  // The engine has no Intl, and its locale methods ignore the locale and options. The runner answers both (locale.ts).
  const zoneNow = () => (callData && callData.timeZone) || 'UTC';
  const localesOf = locales => locales === undefined ? [] : typeof locales === 'string' || locales instanceof Locale ? [String(locales)] : Array.from(locales, String);
  const argument = value => value instanceof Date ? ['n', String(value.getTime())] : typeof value === 'number' ? ['n', String(value)]
    : typeof value === 'bigint' ? ['b', String(value)] : value && typeof value === 'object' && value[Symbol.iterator] ? ['l', Array.from(value, String)] : ['s', String(value)];
  function askLocale(service, locales, options, method, ...args) {
    const r = JSON.parse(helpers.locale(JSON.stringify({ service, locales, options, zone: zoneNow(), method, args: args.map(argument) })));
    if (r.error !== undefined) throw new (r.type ? TypeError : RangeError)(r.error);
    return r.value;
  }
  class Locale {
    #read;
    constructor(tag, options) { this.#read = askLocale('Locale', [String(tag)], options, 'read') }
    get baseName() { return this.#read.baseName }
    get language() { return this.#read.language }
    get script() { return this.#read.script }
    get region() { return this.#read.region }
    get calendar() { return this.#read.calendar }
    get collation() { return this.#read.collation }
    get hourCycle() { return this.#read.hourCycle }
    get caseFirst() { return this.#read.caseFirst }
    get numeric() { return this.#read.numeric }
    get numberingSystem() { return this.#read.numberingSystem }
    maximize() { return new Locale(askLocale('Locale', [String(this)], undefined, 'maximize')) }
    minimize() { return new Locale(askLocale('Locale', [String(this)], undefined, 'minimize')) }
    toString() { return this.#read.tag }
  }
  const orders = new WeakMap();
  function orderOf(tags, options) {
    const order = helpers.collator(JSON.stringify([tags, options]));
    if (typeof order === 'string') throw new RangeError(order);
    return order;
  }
  /** `bound` are read as a function that works on its own, as in `names.sort(collator.compare)`. */
  function intlService(name, bound, methods) {
    const asks = new WeakMap();
    const Service = { [name]: function (locales, options) {
      if (!new.target) return new Service(locales, options);
      const tags = localesOf(locales), kept = options === undefined ? undefined : { ...options };
      askLocale(name, tags, kept);
      if (name === 'Collator') orders.set(this, orderOf(tags, kept));
      asks.set(this, (method, args) => askLocale(name, tags, kept, method, ...args));
    } }[name];
    // A date format without a date gives the time now, on the module's own clock.
    const given = args => name === 'DateTimeFormat' && args[0] === undefined ? [Date.now()] : args;
    const add = (key, about) => Object.defineProperty(Service.prototype, key, { configurable: true, ...about });
    for (const method of bound) add(method, { get() { return (...args) => asks.get(this)(method, given(args)) } });
    for (const method of methods) add(method, { writable: true, value(...args) { return asks.get(this)(method, given(args)) } });
    add('resolvedOptions', { writable: true, value() { return asks.get(this)('resolvedOptions', []) } });
    add(Symbol.toStringTag, { value: 'Intl.' + name });
    Service.supportedLocalesOf = (locales, options) => askLocale('Intl', localesOf(locales), options, 'supportedLocalesOf');
    return Service;
  }
  const parts = ['formatToParts', 'formatRange', 'formatRangeToParts'];
  const Segmenter = intlService('Segmenter', [], ['segment']);
  const { segment } = Segmenter.prototype;
  Segmenter.prototype.segment = function (text) {
    const list = segment.call(this, String(text));
    return { [Symbol.iterator]: () => list[Symbol.iterator](), containing: (at = 0) => list.find(({ index, segment }) => at >= index && at < index + segment.length) };
  };
  const Collator = intlService('Collator', [], []);
  Object.defineProperty(Collator.prototype, 'compare', { configurable: true, get() { const order = orders.get(this); return (a, b) => helpers.compare(order, String(a), String(b)) } });
  const Intl = {
    DateTimeFormat: intlService('DateTimeFormat', ['format'], parts), NumberFormat: intlService('NumberFormat', ['format'], parts),
    Collator, PluralRules: intlService('PluralRules', [], ['select', 'selectRange']),
    RelativeTimeFormat: intlService('RelativeTimeFormat', [], ['format', 'formatToParts']), ListFormat: intlService('ListFormat', [], ['format', 'formatToParts']),
    DisplayNames: intlService('DisplayNames', [], ['of']), Segmenter, Locale,
    getCanonicalLocales: locales => askLocale('Intl', localesOf(locales), undefined, 'getCanonicalLocales'),
    supportedValuesOf: key => askLocale('Intl', [], undefined, 'supportedValuesOf', String(key)),
  };
  const method = (on, name, value) => Object.defineProperty(on.prototype, name, { value, writable: true, configurable: true, enumerable: false });
  for (const name of ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString']) {
    method(Date, name, function (locales, options) { return askLocale('Date', localesOf(locales), options, name, this) });
  }
  for (const Type of [Number, BigInt]) method(Type, 'toLocaleString', function (locales, options) { return askLocale('NumberFormat', localesOf(locales), options, 'format', this.valueOf()) });
  for (const name of ['toLocaleUpperCase', 'toLocaleLowerCase']) {
    const plain = String.prototype[name];
    method(String, name, function (locales) { return locales === undefined ? plain.call(this) : askLocale('String', localesOf(locales), undefined, name, String(this)) });
  }
  // `localeCompare` is given its locale and options again for every comparison of a sort, so the last order is kept.
  const compared = ['numeric', 'sensitivity', 'caseFirst', 'ignorePunctuation', 'usage', 'collation', 'localeMatcher'];
  let last;
  function orderFor(locales, options = {}) {
    if (!last || locales !== last.locales || compared.some(key => options[key] !== last.options[key])) {
      last = { locales: typeof locales === 'object' ? NaN : locales, options: { ...options }, order: orderOf(localesOf(locales), options) };
    }
    return last.order;
  }
  // Asking the runner costs more than comparing here, and a sort compares thousands of times. For two times, or two texts
  // of plain letters, digits, spaces and hyphens, the engine's own order gives the English one.
  const looksLikeTime = text => text[10] === 'T' && text[4] === '-' && text[7] === '-' && text[13] === ':';
  const plainText = /^[A-Za-z0-9 -]*$/;
  const engineCompare = String.prototype.localeCompare;
  method(String, 'localeCompare', function (other, locales, options) {
    const text = String(this), against = String(other);
    if (text === against) return 0;
    if (locales === undefined && options === undefined) {
      if (text.length === against.length && looksLikeTime(text) && looksLikeTime(against)) return engineCompare.call(text, against);
      if (plainText.test(text + against)) return engineCompare.call(text.toLowerCase(), against.toLowerCase()) || -engineCompare.call(text, against);
    }
    return helpers.compare(orderFor(locales, options), text, against);
  });

  const globals = { console, Intl, TextEncoder, TextDecoder, atob, btoa, URL, URLSearchParams, Headers, Request, Response, fetch, AbortController, AbortSignal,
    DOMException, Blob, FormData, ReadableStream, setTimeout, clearTimeout, queueMicrotask, crypto, structuredClone };
  for (const [name, value] of Object.entries(globals)) define(name, value);
  define('self', globalThis);
})();
