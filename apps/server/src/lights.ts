import type { CommandOutcome, ReportedLight, Resource } from '@haku/contracts'
import type { Connection } from './db.ts'


export interface Lights {
  resources(db?: Connection): Promise<Resource[]>
  report(resourceId: string): ReportedLight
  setPower(resourceId: string, isOn: boolean): Promise<CommandOutcome>
}

export const unavailable: ReportedLight = { availability: 'unavailable', report: null }

export function fixtureLights(changed: () => void): Lights {
  const sources = new Map([
    ['fixture-light', { label: 'Fixture light', isOn: false, receivedAt: '2026-11-19T04:00:00.000Z' }],
    ['fixture-light-2', { label: 'Second fixture light', isOn: false, receivedAt: '2026-11-19T04:00:00.000Z' }],
  ])
  return {
    async resources() {
      return [...sources].map(([id, { label }]) => ({ id, label, capability: 'light.v1' }))
    },
    report(id) {
      const state = sources.get(id)
      if (!state) return unavailable
      return { availability: 'ready', report: { isOn: state.isOn, receivedAt: state.receivedAt } }
    },
    async setPower(id, isOn) {
      const state = sources.get(id)
      if (!state) return 'failed'
      state.isOn = isOn
      state.receivedAt = new Date().toISOString()
      changed()
      return 'confirmed'
    },
  }
}
