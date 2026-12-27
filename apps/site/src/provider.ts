// The sample household's devices and services. Each control on a widget lands here instead of on a server: the report
// changes the way the real integration would change it, straight away or a moment later (a garage door takes its time).
import { songs } from './haku'

type Report = Record<string, any>
type Intent = { input: string; action: string; args: Record<string, any>; entry?: string; row?: string }
/** Changes the report now, and again `ms` later through `later`. */
type Context = { report: Report; now: number; intent: Intent; later: (ms: number, change: (report: Report) => void) => void }

const iso = (ms: number) => new Date(ms).toISOString()
/** Where a report keeps its rows: on itself, in each entry, or in `all` when a widget shows several entries as one list. */
const lists = (report: Report): Report[] => [report, ...(report.entries ?? []), ...(report.all ? [report.all] : [])]
const items = (report: Report): Report[] => lists(report).flatMap(list => list.items ?? [])
/** Moves a count on every list the item belongs to. */
function count(report: Report, item: Report, field: string, by: number) {
  for (const list of lists(report))
    if (typeof list[field] === 'number' && (list.items?.includes(item) || (item.entry && list.entry?.key === item.entry.key)))
      list[field] = Math.max(0, list[field] + by)
}
function drop(report: Report, id: unknown) {
  for (const item of items(report))
    if (item.id === id) {
      count(report, item, 'count', -1)
      for (const list of lists(report)) if (list.items) list.items = list.items.filter((other: Report) => other !== item)
    }
}

export const playhead = (report: Report, now: number) => ({
  positionAt: iso(now),
  position:
    report.state === 'playing' && report.positionAt
      ? Math.min(report.duration ?? 1e9, report.position + (now - Date.parse(report.positionAt)) / 1000)
      : report.position,
})

function player({ report, now, intent: { action, args } }: Context) {
  if (action === 'play' || action === 'pause')
    Object.assign(report, playhead(report, now), { state: action === 'play' ? 'playing' : 'paused' })
  else if (action === 'seek') Object.assign(report, { position: args.position, positionAt: iso(now) })
  else if (action === 'setPower') Object.assign(report, playhead(report, now), { isOn: args.isOn, state: args.isOn ? 'paused' : 'off' })
  else if (action === 'next' || action === 'previous') {
    const at = Math.max(
        0,
        songs.findIndex(song => song.title === report.title),
      ),
      to = report.shuffle ? at + 2 : action === 'next' ? at + 1 : at + songs.length - 1
    Object.assign(report, songs[to % songs.length], { state: 'playing', position: 0, positionAt: iso(now) })
  } else Object.assign(report, args)
}

/** A blind or a door moves there step by step, and `stop` holds it where it is. */
function cover({ report, intent: { action, args }, later }: Context) {
  const move = (report.move = (report.move ?? 0) + 1)
  if (action === 'stop') {
    report.state = report.position > 0 ? 'open' : 'closed'
    return
  }
  const to = action === 'open' ? 100 : action === 'close' ? 0 : args.position,
    from = report.position ?? 0
  if (action === 'setPosition') {
    Object.assign(report, { position: to, state: to > 0 ? 'open' : 'closed' })
    return
  }
  if (to === from) return
  report.state = to > from ? 'opening' : 'closing'
  const steps = 16
  for (let step = 1; step <= steps; step++)
    later(step * 190, next => {
      if (next.move !== move) return
      next.position = Math.round(from + ((to - from) * step) / steps)
      if (step === steps) next.state = to > 0 ? 'open' : 'closed'
    })
}

function tasks({ report, intent: { args } }: Context) {
  for (const item of items(report))
    if (item.id === args.item && item.done !== args.done) {
      item.done = args.done
      count(report, item, 'open', args.done ? -1 : 1)
    }
}

function protection({ report, now, intent: { action, args } }: Context) {
  if (action === 'resume') {
    Object.assign(report, { state: 'on', until: null, gone: 0, span: 0, readAt: iso(now) })
    return
  }
  const running = report.state === 'paused' ? Date.parse(report.until) : now,
    until = running + args.minutes * 60_000
  const span = (report.state === 'paused' ? report.span : 0) + args.minutes * 60
  Object.assign(report, { state: 'paused', until: iso(until), readAt: iso(now), span, gone: span - (until - now) / 1000 })
}

function updates({ report, intent: { args }, later }: Context) {
  for (const item of items(report)) if (item.id === args.container) item.updating = true
  later(2600, next => drop(next, args.container))
}

function downloads({ report, intent: { action, args }, later }: Context) {
  for (const item of items(report)) if (item.id === args.id) item.busy = true
  later(600, next => {
    for (const item of items(next))
      if (item.id === args.id) {
        if (action === 'pause') {
          Object.assign(item, {
            was: { state: item.state, left: item.left, note: item.note },
            busy: false,
            paused: true,
            state: 'idle',
            left: 'Paused',
          })
          count(next, item, 'active', -1)
        } else {
          Object.assign(item, item.was ?? { state: 'down', left: '6 min' }, { busy: false, paused: false })
          count(next, item, 'active', 1)
        }
      }
  })
}

const requests = ({ report, intent: { args } }: Context) => drop(report, args.id)
function trending({ report, intent: { args } }: Context) {
  const asked = { state: 'pending', note: 'Requested' }
  for (const item of [...items(report), ...lists(report).flatMap(list => list.offer ?? [])])
    if (item.id === args.id) Object.assign(item, asked)
}

/** Lights, fans, air conditioning, switches: the asked-for value is the new value, and setting a level turns it on. */
function device({ report, intent: { action, args, entry } }: Context) {
  const target = entry && Array.isArray(report.entries) ? (report.entries.find((e: Report) => e.entry?.key === entry) ?? report) : report
  if (action === 'setWarmth' && target.warmth) {
    target.warmth = { ...target.warmth, kelvin: args.kelvin }
    return
  }
  if (action === 'setMemberPower' && Array.isArray(target.members)) {
    for (const member of target.members) if (member.id === args.member) member.isOn = args.isOn
    target.isOn = target.members.some((member: Report) => member.isOn)
    return
  }
  Object.assign(target, args)
  if ('level' in args) target.isOn = args.level !== 0
  if ('speed' in args) target.isOn = args.speed !== 0
  if ('mode' in args) target.isOn = args.mode !== 'off'
}

const services: [RegExp, (context: Context) => void][] = [
  [/^media\.playback/, player],
  [/^cover\.position/, cover],
  [/^tasks\.list/, tasks],
  [/adguard-home\.protection/, protection],
  [/arcane\.updates/, updates],
  [/qui\.downloads/, downloads],
  [/seerr\.pending/, requests],
  [/seerr\.trending/, trending],
]
export const act = (capability: string, context: Context) => (services.find(([name]) => name.test(capability))?.[1] ?? device)(context)
