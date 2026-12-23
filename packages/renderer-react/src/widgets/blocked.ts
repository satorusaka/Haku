import type { WidgetResource } from './model.ts'

/**
 * Why a control on a live tile can't act, in a few words for the tap notice. A loading input says nothing: its
 * skeleton is already the answer, and the control will be ready in a moment.
 */
export function blockedReason(resource: WidgetResource | undefined, action: string | undefined): string | undefined {
  if (!resource) return 'Not connected yet'
  if (resource.availability === 'loading') return undefined
  if (resource.availability === 'unavailable') return resource.label + ' is offline'
  if (resource.availability === 'stale') return resource.label + " isn't responding"
  if (action && !resource.actions.includes(action)) return 'View only · ask the Owner to allow this'
  return resource.label + " hasn't reported its state yet"
}
