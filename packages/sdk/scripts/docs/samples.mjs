// Made-up data for the pictures of the guide's widgets, by example. The code on a page stays about its subject.
import { calendarRange, energyToday, forecast, fullDay, indoor, moment, nowPlaying, tasks } from '../../../../examples/widgets/samples.ts'

const player = { ...nowPlaying, title: 'La mer', artist: 'Claude Debussy', artwork: 'demo.picture.1' }
const number = (value, unit, digits = 0) => ({ value, unit, digits })
const entry = (index, name, color, report) => ({ ...report, entry: { key: `sample-${index}`, name, color, index, availability: 'ready' } })
const shifted = (metric, by) => {
  const report = indoor()
  return { ...report, metric, samples: report.samples.map(({ at, value }) => ({ at, value: value === null ? null : Math.round((value + by) * 10) / 10 })) }
}
const sample = reports => ({ ...moment, reports })

export const samples = {
  sensor: sample({ sensor: number(58, '%') }),
  stack: sample({ washer: number(34, 'min') }),
  grid: sample({ weather: forecast() }),
  modifiers: sample({ door: { state: 'off', label: 'Front door closed', active: false } }),
  alternatives: sample({ player }),
  tiles: sample({ lamp: { isOn: true, level: 80 } }),
  text: sample({ player }),
  values: sample({ power: number(1240.6, 'W', 1), weather: forecast() }),
  icons: sample({ lamp: { isOn: true } }),
  picture: sample({ player }),
  'fit-list': sample({ calendar: { events: tasks } }),
  'now-next': sample({ calendar: calendarRange(fullDay) }),
  timeline: sample({ calendar: calendarRange(fullDay) }),
  'page-list': sample({ updates: { items: [
    { id: 'a', name: 'Immich', updating: false }, { id: 'b', name: 'Paperless', updating: true }, { id: 'c', name: 'Home Assistant', updating: false },
    { id: 'd', name: 'Jellyfin', updating: false }, { id: 'e', name: 'Uptime Kuma', updating: false },
  ] } }),
  'tick-list': sample({ tasks: { items: [
    { id: 'a', title: 'Water the plants', done: false }, { id: 'b', title: 'Book the dentist', done: true }, { id: 'c', title: 'Return the library books', done: false }, { id: 'd', title: 'Ring Mei', done: false },
  ] } }),
  'wrap-list': sample({ tasks: { items: ['Oat milk', 'Eggs', 'Spring onions', 'Rice', 'Dish soap', 'Coffee beans'].map((title, index) => ({ id: String(index), title, done: false })) } }),
  pen: sample({ door: { isOn: true } }),
  'repeat-list': sample({ weather: forecast() }),
  columns: sample({ weather: forecast() }),
  entries: sample({ lights: { entries: [
    entry(0, 'Kitchen', 'amber', { isOn: true }), entry(1, 'Hall', 'blue', { isOn: false }), entry(2, 'Porch', 'red', { isOn: false }), entry(3, 'Study', 'green', { isOn: true }),
  ] } }),
  buttons: sample({ server: {} }),
  toggle: sample({ plug: { isOn: true } }),
  sliders: sample({ lamp: { level: 64, isOn: true } }),
  stepper: sample({ unit: { isOn: true, mode: 'cool', modes: ['off', 'cool', 'heat', 'dry', 'fan_only'], action: 'cooling', current: 26, target: 24, unit: '°C', min: 16, max: 30, step: 0.5 } }),
  drawer: sample({ fan: { isOn: true, speed: 60, preset: 'Sleep', presets: ['Sleep', 'Breeze'], supports: { speed: true, preset: true, oscillate: false, direction: false } } }),
  line: sample({ room: indoor() }),
  bars: sample({ meter: energyToday() }),
  compare: sample({ rooms: { entries: [entry(0, 'Living room', 'amber', indoor()), entry(1, 'Bedroom', 'blue', shifted('bedroom', -2.1)), entry(2, 'Study', 'green', shifted('study', 1.6))] } }),
  categories: sample({ batteries: { entries: [
    ['Door', 82], ['Hall', 46], ['Remote', 14], ['Lock', 67], ['Leak', 93],
  ].map(([name, value], index) => entry(index, name, 'amber', number(value, '%'))) } }),
  gauges: sample({ sensor: number(58, '%') }),
  scene: sample({}),
  'scene-dots': sample({}),
  'scene-data': sample({ tank: number(68, '%') }),
  'scene-gradient': sample({ battery: number(72, '%') }),
  clock: sample({}),
  weather: sample({ weather: forecast() }),
  calendar: sample({ calendar: calendarRange() }),
  settings: sample({ sensor: number(-18.4, '°C', 1) }),
  photos: sample({}),
  'full-page': sample({}),
  cover: sample({ player }),
}

/** Capabilities of the made-up extensions the guide shows. */
export const capabilities = [
  { name: 'demo.updates.v1', report: { type: 'object', properties: { items: { type: 'array', maxItems: 40, items: { type: 'object', properties: {
    id: { type: 'string', maxLength: 64 }, name: { type: 'string', maxLength: 64 }, updating: { type: 'boolean' } }, required: ['id', 'name', 'updating'] } } }, required: ['items'] },
  actions: { update: { args: { type: 'object', properties: { id: { type: 'string', maxLength: 64 } }, required: ['id'] } } } },
  { name: 'demo.tasks.v1', report: { type: 'object', properties: { items: { type: 'array', maxItems: 40, items: { type: 'object', properties: {
    id: { type: 'string', maxLength: 64 }, title: { type: 'string', maxLength: 200 }, done: { type: 'boolean' } }, required: ['id', 'title', 'done'] } } }, required: ['items'] },
  actions: { setDone: { args: { type: 'object', properties: { id: { type: 'string', maxLength: 64 }, done: { type: 'boolean' } }, required: ['id', 'done'] } } } },
  { name: 'demo.server.v1', report: { type: 'object', properties: {}, required: [] },
    actions: Object.fromEntries(['start', 'pause', 'stop', 'restart', 'logs'].map(name => [name, { args: { type: 'object', properties: {}, required: [] } }])) },
]
