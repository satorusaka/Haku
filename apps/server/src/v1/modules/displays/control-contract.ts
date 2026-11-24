import type { V1WidgetNode, V1WidgetPackage } from '@haku/contracts'

export const powerControl = { capability: 'light.power.v1', action: 'setPower' } as const

export function declaresPowerControl(manifest: V1WidgetPackage, inputKey: string) {
  if (manifest.inputs[inputKey] !== powerControl.capability) return false
  function hasControl(node: V1WidgetNode): boolean {
    if (node.type === 'stack') return node.children.some(hasControl)
    return node.type === 'powerControl' && node.input === inputKey && node.action === powerControl.action
  }
  return hasControl(manifest.root)
}
