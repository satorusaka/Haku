// The contributions example extension: one capability, defined in TypeScript, and a widget that uses it.
// Build the release files with `node examples/extension-contributions/build-release.mjs`.
import { Caption, defineCapability, defineWidget, format, GridRepeat, HStack, Icon, item, Label, ramp, scale, Shape, Spacer, Value, VStack } from '@haku/sdk'

/** A person's daily contributions for the last 53 weeks, oldest first, and an action that fetches them again. */
export const calendar = defineCapability({
  name: 'example.contributions.calendar.v1',
  report: {
    type: 'object',
    required: ['login', 'total', 'days'],
    properties: {
      login: { type: 'string', maxLength: 39 },
      total: { type: 'integer', minimum: 0 },
      days: {
        type: 'array', maxItems: 371,
        items: { type: 'object', required: ['date', 'count'], properties: { date: { type: 'string', maxLength: 10 }, count: { type: 'integer', minimum: 0 } } },
      },
    },
  },
  actions: {
    refresh: { args: { type: 'object', properties: {} } },
  },
})

const contrib = calendar.input('contrib')
const cell = Shape('roundedSquare', ramp('leaf', scale(item('count'), [0, 8], 5), 5))

export const widget = defineWidget({
  key: 'example.contributions.calendar', release: '1.0.0', title: 'Contributions',
  inputs: { contrib: calendar },
  palette: { leaf: { light: '#1a7f37', dark: '#3fb950' } },
  layouts: {
    '4x2': VStack([
      HStack([Icon('integration_instructions'), Label(contrib.bind('login')), Spacer(), contrib.Button('refresh', { icon: 'refresh' })]),
      GridRepeat('contrib.days', { limit: 371, flow: 'column', lines: 7, gap: 2, cell }),
      Caption(format.number(contrib.bind('total'), { unit: 'contributions' })),
    ]),
    '2x2': VStack([
      HStack([Icon('integration_instructions'), Label(contrib.bind('login'))]),
      Value(contrib.bind('total'), { accent: true, transition: 'numberRoll' }),
      Caption('contributions this year'),
      contrib.Button('refresh', { icon: 'refresh', label: 'Refresh' }),
    ]),
  },
  // The preview generates a report from the capability's schema when no sample is given here.
})

export default { calendar, widget }
