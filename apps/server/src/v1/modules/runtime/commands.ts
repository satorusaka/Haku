import { providerInvocationSchema } from '@haku/contracts'
import type { V1CommandRequest } from '@haku/contracts'
import type { Pool } from 'pg'
import { V1Problem } from '../../problem.ts'
import { confirmationFor, dispatchConfirmationFor } from '../displays/control-contract.ts'
import type { createIntegrationLifecycle } from '../integrations/lifecycle.ts'
import type { CommandNotice } from './changes.ts'
import { createCommandStore, type CoverSource } from './command-store.ts'
import { readHouseholdUnits, sourceArgs } from './units.ts'

type Integrations = Pick<ReturnType<typeof createIntegrationLifecycle>, 'observations' | 'subscribe' | 'invoke' | 'markStale'>
const pollIntervalMs = 250
const pruneIntervalMs = 60000
const maxRunning = 4

export function createRuntimeCommands(pool: Pool, integrations: Integrations, reportFailure: (error: unknown) => void = () => {}, covers?: CoverSource) {
  const { observations } = integrations
  const store = createCommandStore(pool, ({ integrationId, generation, resourceId, capability }) =>
    Boolean(observations.readFresh(integrationId, generation, resourceId, capability)), covers)
  const life = new AbortController()
  const running = new Map<string, Promise<void>>()
  // A command waiting to see its effect, per device: a newer command for that device ends the wait (see awaitConfirmation).
  const waiting = new Map<string, () => void>()
  const listeners = new Set<(notice: CommandNotice) => void>()
  let ready = false
  let timer: NodeJS.Timeout | undefined
  let tick: Promise<void> | undefined
  let nextPrune = 0

  type Confirm = NonNullable<ReturnType<typeof confirmationFor>>
  type Target = { integrationId: string; generation: string; resourceId: string; capability: string }

  /** Waits for a fresh report, newer than the one seen before dispatch, that shows the command took effect. */
  function awaitConfirmation(
    { integrationId, generation, resourceId, capability }: Target, confirm: Confirm, args: Record<string, unknown>, afterVersion: number, expiresAt: Date,
  ): Promise<'confirmed' | 'different' | 'unknown'> {
    return new Promise(resolve => {
      function observed() {
        const current = observations.readFresh(integrationId, generation, resourceId, capability)
        return current && current.version > afterVersion && current.receivedAt <= expiresAt.getTime() ? current : undefined
      }
      function finish(outcome: 'confirmed' | 'different' | 'unknown') {
        if (waiting.get(resourceId) === yieldTo) waiting.delete(resourceId)
        unsubscribe()
        clearTimeout(timeout)
        life.signal.removeEventListener('abort', interrupt)
        resolve(outcome)
      }
      function interrupt() { finish('unknown') }
      // A newer command for this device (a Stop while a cover starts to move, the next level of a drag) doesn't wait for
      // this one's effect. The provider accepted this one, so it settles as an action with no confirmation does; the
      // device's reports still show what it did.
      function yieldTo() { finish('confirmed') }
      waiting.set(resourceId, yieldTo)
      function update() {
        const state = observed()
        if (Date.now() < expiresAt.getTime() && state && confirm(args, state.value)) finish('confirmed')
      }
      const unsubscribe = integrations.subscribe(id => { if (id === integrationId) update() })
      const timeout = setTimeout(() => {
        const state = observed()
        finish(state === undefined ? 'unknown' : confirm(args, state.value) ? 'confirmed' : 'different')
      }, Math.max(0, expiresAt.getTime() - Date.now()))
      if (life.signal.aborted) interrupt()
      else {
        life.signal.addEventListener('abort', interrupt, { once: true })
        update()
      }
    })
  }

  function notify(notice: CommandNotice | undefined) {
    if (notice) for (const listener of listeners) listener(notice)
  }

  async function run(command: Awaited<ReturnType<typeof store.queued>>[number]) {
    const claim = await store.claim(command)
    if (!claim) return
    if (claim.notice) { notify(claim.notice); return }
    const { target } = claim
    const { integrationId, generation, resourceId, resourceKey, capability } = target
    const { action } = command
    const snapshot = observations.readFresh(integrationId, generation, resourceId, capability)
    if (life.signal.aborted || !snapshot || Date.now() >= command.expiresAt.getTime()) {
      notify(await store.finish(command.id, 'canceled'))
      return
    }
    // A display sends a temperature in the household's Units; the device takes its own (ADR-040).
    const args = sourceArgs(capability, action, command.args, snapshot.value, await readHouseholdUnits(pool))
    const confirm = confirmationFor(capability, action)
    if (confirm?.(args, snapshot.value)) {
      notify(await store.finish(command.id, 'confirmed'))
      return
    }
    const invocation = providerInvocationSchema.safeParse({
      invocationId: command.id, key: resourceKey, capability, action, args, expiresAt: command.expiresAt.toISOString(),
    })
    // A capability carries only the actions it defines; anything else fails without dispatch.
    if (!invocation.success) {
      notify(await store.finish(command.id, 'failed'))
      return
    }
    const result = await integrations.invoke(integrationId, generation, invocation.data, life.signal)
    const outcome = result === 'declined' ? 'failed' : result === 'unavailable' ? 'canceled' : result === 'unknown' ? 'unknown'
      : confirm ? await awaitConfirmation(target, dispatchConfirmationFor(capability, action) ?? confirm, args, snapshot.version, command.expiresAt) : 'confirmed'
    if (outcome === 'unknown') integrations.markStale(integrationId, generation, resourceId, capability)
    notify(await store.finish(command.id, outcome))
  }

  async function sweep() {
    for (const notice of await store.expire()) notify(notice)
    if (performance.now() >= nextPrune) {
      await store.prune()
      nextPrune = performance.now() + pruneIntervalMs
    }
    if (running.size >= maxRunning || life.signal.aborted) return
    for (const command of await store.queued()) {
      if (life.signal.aborted || running.size >= maxRunning) break
      if (running.has(command.resourceId)) continue
      // The next command waiting for this device goes as soon as this one ends, not at the next poll.
      running.set(command.resourceId, run(command).catch(reportFailure).finally(() => { running.delete(command.resourceId); kick() }))
    }
  }

  function kick() {
    if (!ready || tick || life.signal.aborted) return
    clearTimeout(timer)
    tick = sweep().catch(reportFailure).finally(() => {
      tick = undefined
      if (!life.signal.aborted) {
        timer = setTimeout(kick, pollIntervalMs)
        timer.unref()
      }
    })
  }

  return {
    subscribe(listener: (notice: CommandNotice) => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    async start() {
      await store.expire(true)
      if (life.signal.aborted) return
      ready = true
      kick()
    },
    async close() {
      ready = false
      life.abort()
      clearTimeout(timer)
      await tick
      await Promise.all(running.values())
    },
    async submit(token: string | undefined, request: V1CommandRequest) {
      if (!ready) throw new V1Problem(503, 'UNAVAILABLE', 'Service Unavailable')
      const submitted = await store.submit(token, request)
      for (const notice of submitted.superseded) notify(notice)
      if (submitted.resourceId) waiting.get(submitted.resourceId)?.()
      kick()
      return submitted.command
    },
    get: store.get,
  }
}
