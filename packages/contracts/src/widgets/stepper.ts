import type { WidgetNode, WidgetRef } from './types.ts'
type Stepper = Extract<WidgetNode,{type:'stepper'}>

// Shared by trusted input handling and server-side argument validation.
export function stepDomain(node:Stepper, report:Record<string,unknown> | null) {
  function field(ref:WidgetRef | number) {
    if (typeof ref === 'number') return ref
    const [alias,key,...rest] = ref.ref.split('.')
    return (alias === node.action.input || alias === '$item') && key && !rest.length && report && Object.hasOwn(report,key) ? report[key] : undefined
  }
  const domain = node.domain
  if ('choices' in domain) {
    const values = field(domain.choices)
    if (!Array.isArray(values) || !values.length || !values.every(x=>typeof x==='string') || new Set(values).size!==values.length) return
    return { index:(n:unknown)=>typeof n==='string' ? values.indexOf(n) : -1, at:(i:number):string|undefined=>values[i] }
  }
  const min = field(domain.min), max = field(domain.max), step = field(domain.step)
  if (typeof min!=='number'||typeof max!=='number'||typeof step!=='number'||!(max>min && step>0)) return
  const count = (max-min)/step
  if (!Number.isSafeInteger(Math.round(count)) || Math.abs(count-Math.round(count))>1e-8) return
  return {
    index(n:unknown) {
      if (typeof n !== 'number' || n < min || n > max) return -1
      const i = (n-min)/step
      return Math.abs(i-Math.round(i))<1e-8 ? Math.round(i) : -1
    },
    at:(i:number) => i>=0 && i<=Math.round(count) ? Number((min+i*step).toPrecision(14)) : undefined,
  }
}
