// Synthetic reports only. There is deliberately no provider transport in this process.
import { standardRegistry } from '@haku/contracts/v3'
import { historyFixtures } from './history-fixtures.mjs'
import { calendarFixtures } from './calendar-fixtures.mjs'

export const clock = '2026-12-12T02:09:30Z'
export const zone = 'Asia/Singapore'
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
      duration:248,position:100,positionAt:'2026-12-12T02:08:30Z',shuffle:false,repeat:'off',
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
function fixtureEvent(title,day,start,end,calendarIndex,location=null,allDay=false) {
  const date = '2026-12-'+String(day).padStart(2,'0')
  const endDate = '2026-12-'+String(day+1).padStart(2,'0')
  return {
    title, start:allDay ? date : date+'T'+start+':00+08:00',
    end:allDay ? endDate : date+'T'+end+':00+08:00',
    calendarIndex, location, allDay,
  }
}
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
  sensor('stale', 'Stale temperature', { value: 20.5, unit: '°C' }, 'stale'),
  sensor('missing', 'Disconnected sensor', null, 'unavailable'),
  sensor('no-unit', 'Count', { value: 12 }),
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
  media('media','Media playing'),
  media('media-art','Media artwork',{artwork:'demo.cover'}),
  media('media-delayed','Media delayed timing',{position:null,duration:null,positionAt:null}),
  media('media-no-seek','Media without seek',{},false),
  dimmer('power', 'Power only', 'light.power.v1', { isOn: false }),
  dimmer('light', 'Desk light', 'light.power.v1', { isOn: true, level: 64 }),
  dimmer('locked', 'Read only', 'light.power.v1', { isOn: true, level: 64 }, false),
  dimmer('dimmer', 'Panel brightness', 'demo.dimmer.v1', { isOn: true, level: 64 }),
  agenda('round3', 'Calendar Round 3', [
    fixtureEvent('New event',13,'09:00','10:00',0),
    fixtureEvent('New event 1',13,'09:00','23:59',0),
    fixtureEvent('Planning workshop',22,'09:00','09:30',1,'Community centre, west entrance'),
    fixtureEvent('Project review',23,'12:00','13:00',2),
    fixtureEvent('Christmas Day',25,'00:00','00:00',3,null,true),
    fixtureEvent('Family holiday',25,'00:00','00:00',1,null,true),
    fixtureEvent('Badminton',28,'19:00','21:00',2,'Sports hall'),
  ]),
  agenda('long-title', 'Calendar long title', [
    fixtureEvent('Planning workshop with the neighbourhood arts and community group',22,'09:00','09:30',1,
      'Community centre at the far end of the courtyard, west entrance'),
    fixtureEvent('Design review',24,'11:00','12:00',0),
    fixtureEvent('Lunch',26,'12:00','13:00',3),
    fixtureEvent('Badminton',28,'19:00','21:00',2),
  ]),
  agenda('events', 'One day', events),
  agenda('days', 'Four days', days),
  agenda('missing-events', 'Unavailable schedule', [], false, 'calendar.events.v1', 'unavailable'),
  agenda('empty', 'Empty calendar', []),
  agenda('partial', 'Incomplete coverage', events, false),
  agenda('stale-events', 'Stale events', events, false, 'calendar.events.v1', 'stale'),
  agenda('overnight', 'Midnight and all day', [
    { title: 'Late shift', start: '2026-12-12T22:00:00+08:00', end: '2026-12-13T00:00:00+08:00', allDay: false },
    { title: 'Holiday', start: '2026-12-13T00:00:00+08:00', end: '2026-12-14T00:00:00+08:00', allDay: true },
  ]),
  agenda('tasks', 'Tasks', days.map((item, i) => ({
    ...item, title: ['Submit invoices', 'Send proposal', 'Review translations', 'Collect supplies'][i],
  })), true, 'demo.tasks.v1'),
  ...historyFixtures(clock),
  ...calendarFixtures(),
].map(resource => ({ policies: {}, complete: true, ...resource }))
