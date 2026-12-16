// Synthetic reports only. There is deliberately no provider transport in this process.
import { standardRegistry } from '@haku/contracts/v3'
import { nextSun } from '../../src/v1/modules/displays/solar.ts'
import { historyFixtures } from './history-fixtures.mjs'
import { calendarFixtures, rangeFixture } from './calendar-fixtures.mjs'

export const clock = '2026-12-12T02:09:30Z'
export const zone = 'Asia/Singapore'
// The lab household sits in central Singapore. `$sun` is the next sunrise and sunset after the fixture clock.
export const household = { latitude: 1.2903, longitude: 103.852 }
export const sun = nextSun(household.latitude, household.longitude, zone, new Date(clock))
export const registry = {
  ...standardRegistry,
  'demo.capacity.v1': standardRegistry['climate.control.v1'],
  'demo.dimmer.v1': standardRegistry['light.power.v1'],
  'demo.tasks.v1': standardRegistry['calendar.events.v1'],
  // A year of daily counts, as a provider would project it onto a Sunday-first grid (doc 17, plot 5).
  'demo.contributions.v1': { actions: {}, report: { type: 'object', required: ['days'], properties: { days: { type: 'array', maxItems: 371, items: {
    type: 'object', required: ['date', 'weekIndex', 'weekday', 'count'], properties: {
      date: { type: 'string', maxLength: 10 }, weekIndex: { type: 'integer', minimum: 0, maximum: 52 },
      weekday: { type: 'integer', minimum: 0, maximum: 6 }, count: { type: 'integer', minimum: 0, maximum: 999 },
    },
  } } } } },
}

const policies = ['continuous', 'release'].flatMap(send =>
  ['confirmed', 'optimistic'].map(feedback => ({ send, feedback })))

function sensor(id, label, report, availability = 'ready') {
  return { id, label, capability: 'sensor.number.v1', availability, report, actions: [] }
}
function dimmer(id, label, capability, report, writable = true) {
  const level = report.level !== undefined && writable
  return {
    id, label, capability, availability: 'ready', report,
    actions: !writable ? [] : level ? ['setLevel', 'setPower'] : ['setPower'],
    policies: level ? { setLevel: policies } : {}, minIntervalMs: 150,
  }
}
function media(id, label, overrides = {}, canSeek = true) {
  return {
    id,label,capability:'media.playback.v1',availability:'ready',complete:true,
    report:{
      state:'playing',isOn:true,title:'Night Drive',artist:'Analog Coast',artwork:null,
      duration:248,position:100,positionAt:'2026-12-12T02:08:30Z',shuffle:false,repeat:'off',repeatModes:['off','all','one'],
      supports:{play:true,pause:true,next:true,previous:true,setVolume:false,shuffle:true,repeat:true,seek:canSeek},
      ...overrides,
    },
    actions:['play','pause','previous','next','setShuffle','setRepeat',...(canSeek?['seek']:[])],
    simulatedEffects:{
      play:{state:'playing'},pause:{state:'paused'},next:{title:'Coastlines',position:0},previous:{title:'Night Drive',position:0},
    },
    minIntervalMs:150,
  }
}

function agenda(id, label, events, complete = true, capability = 'calendar.events.v1', availability = 'ready') {
  return { id, label, capability, availability, report: { events }, actions: [], complete }
}

const events = ['Design review', 'Lunch', '街の図書館でワークショップ', 'Piano lesson'].map((title, i) => ({
  title, start: '2026-12-12T' + (11 + i) + ':00:00+08:00', end: '2026-12-12T' + (12 + i) + ':00:00+08:00',
  calendarIndex: i % 2, location: i % 2 ? 'Orchard' : 'Meeting room', calendar: i % 2 ? "Personal" : "Team", allDay: false,
}))
const days = events.map((item, i) => ({
  ...item, start: item.start.replace('-12T', '-' + (12 + i) + 'T'), end: item.end.replace('-12T', '-' + (12 + i) + 'T'),
}))
// weather.forecast.v1 at the fixture clock (10:09 local): a warm morning with afternoon storms, as Singapore often has.
const hourAt = hours => new Date(Date.parse('2026-12-12T03:00:00Z') + hours * 3_600_000).toISOString().replace('.000Z', '+00:00')
const dayAt = days => new Date(Date.parse('2026-12-12T04:00:00Z') + days * 86_400_000).toISOString().replace('.000Z', '+00:00')
function forecast(id, label, overrides = {}) {
  const hourly = [
    ['partly-cloudy', 28, 10], ['partly-cloudy', 29, 10], ['cloudy', 30, 20], ['cloudy', 31, 30], ['lightning-rainy', 30, 70], ['pouring', 27, 90],
    ['rainy', 26, 60], ['cloudy', 26, 30], ['cloudy', 26, 20], ['clear-night', 25, 10], ['clear-night', 25, 10], ['clear-night', 25, 10],
  ].map(([condition, temperature, precipitation], i) => ({ time: hourAt(i), condition, temperature, precipitation }))
  const daily = [
    ['lightning-rainy', 31, 25, 80], ['rainy', 30, 25, 70], ['partly-cloudy', 32, 26, 30], ['sunny', 33, 26, 10], ['cloudy', 31, 25, 40],
    ['rainy', 30, 24, 60], ['partly-cloudy', 31, 25, 20],
  ].map(([condition, high, low, precipitation], i) => ({ time: dayAt(i), condition, high, low, precipitation }))
  return { id, label, capability: 'weather.forecast.v1', availability: 'ready', actions: [], report: {
    location: 'Singapore', condition: 'partly-cloudy', temperature: 28, unit: '°C', high: 31, low: 25, humidity: 78,
    rainAt: hourly[4].time, hourly, daily, ...overrides,
  } }
}
// HAK-264: the lab home's Spaces and displays. A display reacts to events about resources in its own Space; resources
// not listed here are in the Living room.
export const spaces = { living: 'Living room', kitchen: 'Kitchen', hall: 'Hall' }
export const resourceSpaces = { 'media-art': 'kitchen', 'smoke-hall': 'hall' }
export const labDisplays = [{ id: 'living', title: 'Living room display', space: 'living' }, { id: 'kitchen', title: 'Kitchen display', space: 'kitchen' }]
export const spaceOf = id => resourceSpaces[id] ?? 'living'

export const fixtures = [
  // Cover reports stay authoritative while commands are pending. The moving
  // fixture acknowledges a position command by changing state only.
  ...[
    ['blind', 'Blind', {state:'open',position:30,since:'2026-12-14T08:00:00+08:00',deviceClass:'blind',supports:{open:true,close:true,stop:true,position:true}}, ['setPosition','open','close','stop'], {setPosition:{position:30,state:'opening'},stop:{state:'open'}}],
    ['blind-confirmed', 'Blind confirmed', {state:'open',position:30,since:'2026-12-14T08:00:00+08:00',deviceClass:'blind',supports:{open:true,close:true,stop:true,position:true}}, ['setPosition','open','close','stop'], {setPosition:{state:'open'},stop:{state:'open'}}],
    ['blind-reference', 'Blind reference', {state:'open',position:60,since:null,deviceClass:'blind',supports:{open:true,close:true,stop:true,position:true}}, ['setPosition','open','close','stop'], {}],
    ['blind-missing', 'Blind position unavailable', {state:'open',position:null,since:null,deviceClass:'blind',supports:{open:true,close:true,stop:true,position:true}}, ['setPosition','open','close','stop'], {}],
    ['blind-zero', 'Blind closed', {state:'closed',position:0,since:null,deviceClass:'blind',supports:{open:true,close:true,stop:true,position:true}}, ['setPosition','open','close','stop'], {}],
    ['blind-full', 'Blind fully open', {state:'open',position:100,since:null,deviceClass:'blind',supports:{open:true,close:true,stop:true,position:true}}, ['setPosition','open','close','stop'], {}],
    // Cover and Garage door (HAK-310): a door with no position, opened and left open, and one on its way up.
    ['garage', 'Garage', {state:'closed',position:null,since:null,deviceClass:'garage',supports:{open:true,close:true,stop:true,position:false}}, ['open','close','stop'], {open:{state:'opening'},close:{state:'closing'},stop:{state:'open',since:'2026-12-12T10:05:00+08:00'}}],
    ['garage-open', 'Garage left open', {state:'open',position:null,since:'2026-12-12T09:57:30+08:00',deviceClass:'garage',supports:{open:true,close:true,stop:true,position:false}}, ['open','close','stop'], {close:{state:'closing'}}],
    ['gate-opening', 'Driveway gate', {state:'opening',position:40,since:null,deviceClass:'gate',supports:{open:true,close:true,stop:true,position:true}}, ['open','close','stop','setPosition'], {stop:{state:'open'}}],
    ['blind-no-stop', 'Blind stop grant absent', {state:'opening',position:30,since:null,deviceClass:'blind',supports:{open:true,close:true,stop:true,position:true}}, ['setPosition','open','close'], {}],
  ].map(([id,label,report,actions,simulatedEffects])=>({
    id,label,capability:'cover.position.v1',availability:'ready',report,actions,
    policies:{setPosition:policies},simulatedEffects,minIntervalMs:150,
  })),
  sensor('temp', 'Room temperature', { value: 22.8, digits: 1, unit: '°C' }),
  sensor('zero', 'Freezing', { value: 0, unit: '°C' }),
  // Daily goals (activity rings): one short of, one past and one at its default goal.
  sensor('steps', 'Steps today', { value: 6240, digits: 0, unit: 'steps' }),
  sensor('active', 'Active minutes', { value: 41, digits: 0, unit: 'min' }),
  sensor('water', 'Water', { value: 3, digits: 0, unit: 'glasses' }),
  sensor('negative', 'Freezer', { value: -18.3, unit: '°C' }),
  // Last heard 18 minutes ago, so the tile can say "Stale, updated …" to screen readers (doc 27).
  { ...sensor('stale', 'Stale temperature', { value: 20.5, unit: '°C' }, 'stale'), asOf: new Date(Date.now() - 18 * 60_000).toISOString() },
  sensor('missing', 'Disconnected sensor', null, 'unavailable'),
  sensor('no-unit', 'Count', { value: 12 }),
  // Status (HAK-309): a door that is active (lit), one that is not, and a state with no on or off, which reads as words.
  ...[['front-door', 'Front door', { state: 'on', label: 'Open', active: true, deviceClass: 'door' }],
    ['back-door', 'Back door', { state: 'off', label: 'Closed', active: false, deviceClass: 'door' }],
    ['water-heater', 'Water heater', { state: 'eco', label: 'Eco', active: null }]]
    .map(([id, label, report]) => ({ id, label, capability: 'sensor.state.v1', availability: 'ready', report, actions: [] })),
  ...[
    ['climate','Living room','°C',22,16,30,0.5],
    ['climate-reference','Climate reference','°C',24,16,30,0.5],
    ['limit','At maximum','°F',86,60,86,1],
    ['unset','Missing target','°C',null,16,30,0.5],
    ['capacity','Storage limit','GB',50,10,100,5],
  ].map(([id,label,unit,target,min,max,step])=>({
    id,label,capability:id==='capacity'?'demo.capacity.v1':'climate.control.v1',availability:'ready',
    report:{isOn:true,unit,target,min,max,step,current:id==='capacity'?32:id==='climate-reference'?33.5:21,
      mode:id==='climate-reference'?'cool':'auto',modes:['cool','auto','heat','fan_only'],
      ...(id==='climate-reference' || id==='climate' ? {fanMode:'auto',fanModes:['auto','low','high']} : {})},
    actions:['setTarget','setMode','setPower','setFanMode'],policies:{setTarget:policies},minIntervalMs:150,
  })),
  // A fan's speeds as control.mode.v1 (HAK-294): seven options, so Mode's 4×1 shows five and the drawer the rest.
  // The device names two of them and draws one with an icon (ADR-036).
  { id:'fan-speed',label:'Fan speed',capability:'control.mode.v1',availability:'ready',
    report:{mode:'low',modes:['off','low','medium','high','turbo','auto','sleep'],labels:{turbo:'Boost'},icons:{off:'power_settings_new',sleep:'bedtime',auto:'mode_fan'}},
    actions:['setMode'] },
  media('media','Media playing'),
  media('media-art','Media artwork',{artwork:'demo.cover'}),
  media('media-delayed','Media delayed timing',{position:null,duration:null,positionAt:null}),
  media('media-no-seek','Media without seek',{},false),
  // HAK-264: the first safety kind's resource. A smoke alarm reaches every display, whatever its Space.
  { id: 'smoke-hall', label: 'Hall smoke alarm', capability: 'sensor.state.v1', availability: 'ready', actions: [],
    report: { state: 'clear', label: 'Clear', active: false, deviceClass: 'smoke' } },
  dimmer('power', 'Power only', 'light.power.v1', { isOn: false }),
  // Switches (HAK-291): a single plug, and a group with two of its four lights on, which reads half lit.
  { id: 'plug', label: 'Coffee machine', capability: 'control.power.v1', availability: 'ready', report: { isOn: false }, actions: ['setPower'] },
  { id: 'downstairs', label: 'Downstairs', capability: 'control.power.v1', availability: 'ready', actions: ['setPower', 'setMemberPower'],
    report: { isOn: true, members: { on: 2, total: 4, items: [
      { key: 'hall', label: 'Hall', isOn: true }, { key: 'kitchen', label: 'Kitchen', isOn: true },
      { key: 'dining', label: 'Dining', isOn: false }, { key: 'stairs', label: 'Stairs', isOn: false },
    ] } } },
  // A warm-white lamp at 3,000 K with effects (light.control.v1).
  { id: 'lamp', label: 'Reading lamp', capability: 'light.control.v1', availability: 'ready',
    actions: ['setPower', 'setLevel', 'setWarmth', 'setEffect'], policies: { setLevel: policies }, minIntervalMs: 150,
    report: { isOn: true, level: 64, warmth: { kelvin: 3000, min: 2202, max: 6535 }, effect: 'None', effects: ['None', 'Candle', 'Party'],
      supports: { level: true, warmth: true, effect: true } } },
  // Fans (HAK-311): a three-speed fan on its Sleep preset that oscillates and turns both ways, and one that is off.
  { id: 'bedroom-fan', label: 'Bedroom fan', capability: 'fan.control.v1', availability: 'ready',
    actions: ['setPower', 'setSpeed', 'setPreset', 'setOscillating', 'setDirection'], policies: { setSpeed: policies }, minIntervalMs: 150,
    report: { isOn: true, speed: 67, speedStep: 33.33, preset: 'Sleep', presets: ['Sleep', 'Natural'], oscillating: true, direction: 'forward',
      directions: ['forward', 'reverse'], supports: { speed: true, preset: true, oscillate: true, direction: true } } },
  { id: 'study-fan', label: 'Study fan', capability: 'fan.control.v1', availability: 'ready', actions: ['setPower', 'setSpeed'],
    policies: { setSpeed: policies }, minIntervalMs: 150,
    report: { isOn: false, speed: 0, speedStep: 25, supports: { speed: true, preset: false, oscillate: false, direction: false } } },
  // Slider and Warmth (HAK-292): a fan whose 0-100 speed also switches it, and a light's warmth on its own range.
  { id: 'fan-level', label: 'Ceiling fan', capability: 'control.level.v1', availability: 'ready', actions: ['setLevel', 'setPower'],
    policies: { setLevel: policies }, minIntervalMs: 150, report: { level: 64, isOn: true } },
  { id: 'warmth', label: 'Living room', capability: 'light.warmth.v1', availability: 'ready', actions: ['setWarmth'],
    policies: { setWarmth: policies }, minIntervalMs: 150, report: { isOn: true, kelvin: 3000, min: 2202, max: 6535 } },
  // Stepper and Button (HAK-293): a settable number with its own range and step, and a scene to run.
  { id: 'humidity', label: 'Target humidity', capability: 'control.number.v1', availability: 'ready', actions: ['setValue'],
    minIntervalMs: 150, report: { value: 45, min: 0, max: 100, step: 5, unit: '%' } },
  { id: 'scene', label: 'Movie night', capability: 'control.press.v1', availability: 'ready', actions: ['press'], report: {} },
  dimmer('light', 'Desk light', 'light.power.v1', { isOn: true, level: 64 }),
  dimmer('locked', 'Read only', 'light.power.v1', { isOn: true, level: 64 }, false),
  dimmer('dimmer', 'Panel brightness', 'demo.dimmer.v1', { isOn: true, level: 64 }),
  // Calendar views read calendar.range.v1 (doc 25). The Round 3, long title, empty, incomplete and stale fixtures are
  // in calendar-fixtures.mjs; these keep the older list proofs on the same contract.
  rangeFixture('events', 'One day', { events: events.map(({ calendar, ...event }) => event) }),
  rangeFixture('days', 'Four days', { events: days.map(({ calendar, ...event }) => event) }),
  rangeFixture('missing-events', 'Unavailable schedule', { events: [] }, { availability: 'unavailable' }),
  rangeFixture('overnight', 'Midnight and all day', { events: [
    { title: 'Late shift', start: '2026-12-12T22:00:00+08:00', end: '2026-12-13T00:00:00+08:00', allDay: false },
    { title: 'Holiday', start: '2026-12-13', end: '2026-12-14', allDay: true },
  ] }),
  agenda('tasks', 'Tasks', days.map((item, i) => ({
    ...item, title: ['Submit invoices', 'Send proposal', 'Review translations', 'Collect supplies'][i],
  })), true, 'demo.tasks.v1'),
  forecast('weather', 'Weather at home'),
  forecast('weather-sparse', 'Weather, no forecast', { location: null, humidity: null, rainAt: null, hourly: [], daily: [] }),
  ...historyFixtures(clock),
  ...calendarFixtures(),
].map(resource => ({ policies: {}, complete: true, ...resource }))
