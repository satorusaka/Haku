import { WebSocket } from 'ws'
import type { Pool } from 'pg'
import type { DisplayFrame, PublishedDisplay, WidgetState } from '@haku/contracts'
import type { Lights } from './lights.ts'

type StateFrame = Extract<DisplayFrame, { type: 'display.state' }>
type ResultFrame = Extract<DisplayFrame, { type: 'command.result' }>
type FramePayload<Frame extends DisplayFrame = DisplayFrame> = Frame extends Frame ? Omit<Frame, 'version' | 'seq'> : never

type Subscriber = { socket: WebSocket; displayId: string; pairingId: string; seq: number; queue: Promise<void> }

export function displayStream(pool: Pool, lights: Lights) {
  const clients = new Set<Subscriber>()

  function send(client: Subscriber, frame: FramePayload) {
    if (client.socket.readyState !== WebSocket.OPEN) return
    if (client.socket.bufferedAmount > 1024 * 1024) {
      client.socket.terminate()
      return
    }
    client.socket.send(JSON.stringify({ version: 1, seq: ++client.seq, ...frame }))
  }

  function enqueue(client: Subscriber, work: () => Promise<void>) {
    client.queue = client.queue.then(async () => {
      if (client.socket.readyState === WebSocket.OPEN) await work()
    }).catch(() => { client.socket.close(1011, 'State unavailable') })
  }

  async function pushState(client: Subscriber) {
    const { rows: [snapshot] } = await pool.query<{
      revoked_at: Date | null; document: PublishedDisplay | null; grants: string[]
    }>(`SELECT p.revoked_at,r.document,
      ARRAY(SELECT instance_id FROM haku_control_grant WHERE display_id=d.id) AS grants
      FROM haku_pairing p JOIN haku_display d ON d.id=p.display_id
      LEFT JOIN haku_revision r ON r.display_id=d.id AND r.id=d.active_revision_id WHERE p.id=$1`, [client.pairingId])
    if (!snapshot || snapshot.revoked_at) {
      send(client, { type: 'display.revoked', pairingId: client.pairingId })
      client.socket.close(1000, 'Pairing revoked')
      return
    }
    const document = snapshot.document
    const grants = new Set(snapshot.grants)
    const widgets: WidgetState[] = document?.config.pages.flatMap((page) => page.widgets.map((widget) => ({
      instanceId: widget.id, light: lights.report(widget.bindings.light), powerAllowed: grants.has(widget.id),
    }))) ?? []
    const state: FramePayload<StateFrame> = { type: 'display.state', revisionId: document?.revisionId ?? null, widgets }
    send(client, state)
  }

  const heartbeat = setInterval(() => {
    for (const client of clients) enqueue(client, async () => { send(client, { type: 'heartbeat' }) })
  }, 15000)
  heartbeat.unref()

  return {
    attach(socket: WebSocket, displayId: string, pairingId: string) {
      const client = { socket, displayId, pairingId, seq: 0, queue: Promise.resolve() }
      clients.add(client)
      socket.on('error', () => socket.terminate())
      socket.on('message', () => socket.close(1008, 'Read-only stream'))
      socket.on('close', () => {
        clients.delete(client)
        void pool.query('UPDATE haku_display SET last_seen_at=now() WHERE id=$1', [displayId]).catch(() => undefined)
      })
      enqueue(client, () => pushState(client))
    },
    refresh(displayId?: string) {
      for (const client of clients) if (!displayId || client.displayId === displayId) enqueue(client, () => pushState(client))
    },
    result(pairingId: string, result: FramePayload<ResultFrame>) {
      for (const client of clients) if (client.pairingId === pairingId) {
        enqueue(client, async () => {
          await pushState(client)
          send(client, result)
        })
      }
    },
    close() {
      clearInterval(heartbeat)
      for (const client of clients) client.socket.terminate()
    },
  }
}

export type DisplayStream = ReturnType<typeof displayStream>
