// Commands for a choice or a single switch (HAK-290, HAK-294): one stream per control, under the policy the device allows.
import { useLayoutEffect, useRef, useState } from 'react'
import type { WidgetAction, WidgetPolicy, WidgetScalar } from '@haku/contracts/widgets'
import type { WidgetIntent, WidgetResource } from './model.ts'
import { IntentStream, resolvePolicy, settleMs } from './stream.ts'
import { useHold } from './held.ts'

export type CommandContext = { resources: Record<string, WidgetResource>; onIntent?: (intent: WidgetIntent) => Promise<void> }

/**
 * Commands for a control the shared Control can't draw (a choice, one switch of a drawer's toggles row): one stream per row, the
 * policy the device allows, the asked-for value held until the device reports it, and a rejection mark.
 */
export function useCommand(context: CommandContext, action: WidgetAction, requested: WidgetPolicy | undefined, reported: unknown, field?: string) {
  const resource = context.resources[action.input]
  const policy = resolvePolicy(requested, resource?.policies?.[action.name])
  const ready = !!(resource?.availability === 'ready' && context.onIntent && policy && resource.actions.includes(action.name))
  const [target, setTarget] = useState<WidgetScalar>()
  const [error, setError] = useState(false)
  const sink = useRef(context.onIntent)
  const stream = useRef<IntentStream | undefined>(undefined)
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useLayoutEffect(() => { sink.current = context.onIntent }, [context.onIntent])
  useLayoutEffect(() => {
    const queue = new IntentStream(async request => {
      clearTimeout(settle.current)
      await sink.current!(request)
      // Taken but never reported as asked (the device chose otherwise): stop holding the asked-for value.
      settle.current = setTimeout(() => setTarget(undefined), settleMs)
    }, () => { setTarget(undefined); setError(true) }, Math.max(0, resource?.minIntervalMs ?? 500))
    stream.current = queue
    return () => { queue.dispose(); clearTimeout(settle.current) }
  }, [resource?.minIntervalMs])
  useLayoutEffect(() => {
    if (target !== undefined && reported === target) { setTarget(undefined); clearTimeout(settle.current) }
  }, [reported, target])
  const optimistic = policy?.feedback === 'optimistic' && target !== undefined
  // Optimistic, the tile reads the asked-for value at `field` too (its state line, its glyphs).
  useHold(field, optimistic ? target : undefined)
  return {
    ready,
    pending: target !== undefined,
    /** The value asked for and not yet reported. A dragged thumb rests here, whatever the feedback policy. */
    requested: target,
    error,
    // Optimistic feedback shows the asked-for value at once; confirmed waits for the device.
    shown: optimistic ? target : reported,
    send(args: Record<string, WidgetScalar>, value: WidgetScalar) {
      if (!ready) return
      setError(false)
      setTarget(value)
      stream.current?.queue({ input: action.input, action: action.name, args })
    },
  }
}
