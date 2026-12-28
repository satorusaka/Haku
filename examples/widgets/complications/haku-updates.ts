import { concat, defineComplication, fmt, input } from 'haku-sdk/widgets'

// How many updates wait, for Haku and its extensions.
const updates = input('updates', 'haku.updates.v1')
const count = updates.field('count')
const waiting = [{ field: count, above: 0 }]

export default defineComplication({
  key: 'haku.updates-reading', release: '1.0.0', title: 'Updates', shape: 'inline', inputs: [updates],
  content: {
    icon: 'update', text: fmt.when(waiting, count, 'None'), label: 'Updates',
    spoken: fmt.when(waiting, concat(count, fmt.when([{ field: count, equals: 1 }], ' update', ' updates'), ' waiting'), 'No updates waiting'), short: 'Updates',
  },
  preview: { reports: { updates: { version: '0.3.0', latest: '0.3.0', haku: false, fresh: true, count: 2, checked: null, headline: '2 updates', note: '', items: [] } } },
})
