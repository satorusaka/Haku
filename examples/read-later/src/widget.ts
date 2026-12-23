import { caption, input, preview, stack, value, widget } from 'haku-sdk/widgets'

const unread = input('unread', 'sensor.number.v1')

const base = widget('demo.read-later.unread', '1.0.0', 'Read later', [unread], {
  '2x2': stack({ axis: 'vertical', align: 'start', gap: 2 },
    caption('Read later'),
    value(unread.field('value'), { scale: 'l', digits: 0, fallback: '—' }),
  ),
})

export default preview(base, { reports: { unread: { value: 12, unit: 'articles', digits: 0 } } })
