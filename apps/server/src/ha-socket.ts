import { WebSocket } from 'ws'

export class HaRejected extends Error {
  readonly code: string | undefined

  constructor(message: string, code?: string) {
    super(message)
    this.code = code
  }
}

type Pending = { timer: NodeJS.Timeout; settle: (error: Error | null, result?: unknown) => void }

function previewSocket(endpoint: string) {
  const url = new URL('api/websocket', endpoint)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return new WebSocket(url, { handshakeTimeout: 5000, maxPayload: 8 * 1024 * 1024, followRedirects: false })
}

export class HaSocket {
  private readonly socket: WebSocket
  private readonly pending = new Map<number, Pending>()
  private readonly pulse: NodeJS.Timeout
  private lastPong = Date.now()
  private sequence = 0
  readonly authenticated: Promise<void>
  onEvent: (event: unknown) => void = () => {}
  onClosed: () => void = () => {}

  constructor(endpoint: string | WebSocket, token: string) {
    const socket = typeof endpoint === 'string' ? previewSocket(endpoint) : endpoint
    this.socket = socket
    this.authenticated = new Promise((resolve, reject) => {
      let authSent = false
      let authenticated = false
      const timer = setTimeout(() => {
        reject(new Error('Home Assistant authentication timed out'))
        socket.terminate()
      }, 5000)
      socket.once('close', () => {
        clearTimeout(timer)
        reject(new Error('Home Assistant disconnected'))
      })
      socket.on('message', (data, binary) => {
        if (binary) return
        let frame: { type?: string; id?: number; success?: boolean; result?: unknown; event?: unknown; error?: { code?: unknown } }
        try { frame = JSON.parse(data.toString()) } catch { return }
        if (!frame || typeof frame !== 'object') return
        if (!authenticated) {
          if (frame.type === 'auth_required' && !authSent) {
            authSent = true
            socket.send(JSON.stringify({ type: 'auth', access_token: token }))
          } else if (frame.type === 'auth_ok' && authSent) {
            authenticated = true
            clearTimeout(timer)
            resolve()
          } else if (frame.type === 'auth_invalid') {
            clearTimeout(timer)
            reject(new HaRejected('Home Assistant rejected the token'))
            socket.terminate()
          }
          return
        }
        if (frame.type === 'event') this.onEvent(frame.event)
        if (frame.type === 'result' && typeof frame.id === 'number') {
          const entry = this.pending.get(frame.id)
          const code = frame.error?.code
          entry?.settle(frame.success === true ? null : new HaRejected('Home Assistant rejected the request',
            typeof code === 'string' && code.length <= 40 ? code : undefined), frame.result)
        }
      })
    })
    socket.on('error', () => socket.terminate())
    socket.on('pong', () => { this.lastPong = Date.now() })
    socket.on('close', () => {
      clearInterval(this.pulse)
      for (const pending of this.pending.values()) pending.settle(new Error('Home Assistant disconnected'))
      this.onClosed()
    })
    this.pulse = setInterval(() => {
      if (Date.now() - this.lastPong > 35000) socket.terminate()
      else if (socket.readyState === WebSocket.OPEN) socket.ping()
    }, 15000)
    this.pulse.unref()
  }

  request(body: { type: string; [key: string]: unknown }, timeout = 4000): Promise<unknown> {
    if (this.socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Home Assistant disconnected'))
    const id = ++this.sequence
    return new Promise((resolve, reject) => {
      const settle = (error: Error | null, result?: unknown) => {
        const entry = this.pending.get(id)
        if (!entry) return
        clearTimeout(entry.timer)
        this.pending.delete(id)
        if (error) reject(error)
        else resolve(result)
      }
      const timer = setTimeout(() => settle(new Error('Home Assistant request timed out')), timeout)
      this.pending.set(id, { settle, timer })
      this.socket.send(JSON.stringify({ id, ...body }), (error) => { if (error) settle(error) })
    })
  }

  get open() { return this.socket.readyState === WebSocket.OPEN }
  close() { this.socket.terminate() }
}
