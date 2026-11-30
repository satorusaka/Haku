// Compile-time checks for defineCapability, run by the root typecheck: each @ts-expect-error line must fail to compile.
import { defineCapability, defineWidget, VStack } from '../src/index.ts'

const contributions = defineCapability({
  name: 'example.contributions.calendar.v1',
  report: { type: 'object', properties: { total: { type: 'integer', minimum: 0 }, login: { type: 'string', maxLength: 39 } }, required: ['total'] },
  actions: {
    refresh: { args: { type: 'object', properties: {} } },
    setRange: { args: { type: 'object', properties: { weeks: { type: 'integer', minimum: 1, maximum: 53 } }, required: ['weeks'] } },
    setPrivate: { args: { type: 'object', properties: { hidden: { type: 'boolean' } }, required: ['hidden'] } },
    setTheme: { args: { type: 'object', properties: { theme: { type: 'string', maxLength: 8, enum: ['green', 'halloween'] } } } },
  },
})
const contrib = contributions.input('contrib')

export const widget = defineWidget({
  key: 'example.contributions.calendar', release: '1.0.0', title: 'Contributions', inputs: { contrib: contributions },
  layouts: {
    '2x2': VStack([
      contrib.Button('refresh', { label: 'Refresh' }),
      contrib.Button('setRange', { args: { weeks: 12 } }),
      contrib.Button('setTheme', { args: { theme: 'halloween' } }),
      contrib.Button('setTheme'),
      contrib.Button('setRange', { args: { weeks: contrib.bind('total') } }),
      contrib.Toggle('setPrivate', contrib.bind('total')),
      contrib.Stepper('setRange', contrib.bind('total'), { min: 1, max: 53 }),
      // @ts-expect-error: the capability has no such action.
      contrib.Button('explode'),
      // @ts-expect-error: setRange needs its weeks argument.
      contrib.Button('setRange'),
      // @ts-expect-error: weeks is a number.
      contrib.Button('setRange', { args: { weeks: 'twelve' } }),
      // @ts-expect-error: setRange takes no argument days.
      contrib.Button('setRange', { args: { weeks: 4, days: 3 } }),
      // @ts-expect-error: theme is one of the listed values.
      contrib.Button('setTheme', { args: { theme: 'blue' } }),
      // @ts-expect-error: a toggle sends true or false, and setRange takes a number.
      contrib.Toggle('setRange', contrib.bind('total')),
      // @ts-expect-error: a stepper sends a number, and refresh takes none.
      contrib.Stepper('refresh', contrib.bind('total'), { min: 0, max: 1 }),
      // @ts-expect-error: the report has no field streak.
      contrib.Button('setRange', { args: { weeks: contrib.bind('streak') } }),
    ]),
  },
})
