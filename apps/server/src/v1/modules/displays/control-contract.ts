import type { V1WidgetNode, V1WidgetPackage } from '@haku/contracts'

export const powerControl = { capability: 'light.power.v1', action: 'setPower', contract: 'light.power.v1/setPower@1' } as const

export function declaresPowerControl(manifest: V1WidgetPackage, inputKey: string) {
  if (manifest.inputs[inputKey] !== powerControl.capability) return false
  function hasControl(node: V1WidgetNode): boolean {
    if (node.type === 'stack') return node.children.some(hasControl)
    return node.type === 'powerControl' && node.input === inputKey && node.action === powerControl.action
  }
  return hasControl(manifest.root)
}

export type ControlTarget = {
  instanceId: string
  inputKey: string
  resourceId: string
  capability: string
  action: string
}

export type ControlReference = {
  instance_id: string
  input_key: string
  resource_id: string
  capability: string
  action: string
  action_contract: string
}
