import { concat, defineComplication, fmt, iconWhen, input } from 'haku-sdk/widgets'

// Whether everything in Haku works.
const status = input('status', 'haku.status.v1')
const ok = [{ field: status.field('ok'), equals: true }]
const trouble = fmt.when([{ field: status.field('trouble'), above: 1 }], concat(status.field('trouble'), ' problems'), '1 problem')

export default defineComplication({
  key: 'haku.status-reading', release: '1.0.0', title: 'Haku status', shape: 'inline', inputs: [status],
  content: {
    icon: iconWhen(ok, 'check_circle', 'error'), text: fmt.when(ok, 'All good', trouble), label: 'Haku',
    spoken: concat('Haku: ', fmt.when(ok, 'all good', trouble)), short: 'Haku',
  },
  preview: { reports: { status: { ok: true, trouble: 0, headline: 'All good', detail: '', ready: 4, integrations: 4, online: 2, displays: 2, updates: 0, version: '0.3.0', items: [] } } },
})
