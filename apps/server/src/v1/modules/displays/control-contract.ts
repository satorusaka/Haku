import type { V2WidgetNode, V2WidgetPackage } from '@haku/contracts'

export const powerControl = { capability: 'light.power.v1', action: 'setPower' } as const

/** Every node in a layout, including repeat templates and variants. */
function nodes(node: V2WidgetNode): V2WidgetNode[] {
  const children = 'children' in node ? node.children : node.type === 'repeat' ? [node.template] : node.type === 'gridRepeat' ? [node.cell] : []
  return [node, ...children.flatMap(nodes)]
}

/** Whether any layout of the package has a control that sends setPower to this light input. */
export function declaresPowerControl(manifest: V2WidgetPackage, inputKey: string) {
  if (manifest.inputs[inputKey]?.capability !== powerControl.capability) return false
  return manifest.layouts.some(layout => [layout.root, layout.ambient, layout.interactive].some(root => root && nodes(root).some(node =>
    'input' in node && 'action' in node && node.input === inputKey && node.action === powerControl.action)))
}
