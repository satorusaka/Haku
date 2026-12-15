// Calendar range reports for the v3 lab (HAK-238, doc 25). Made-up events that follow the day pattern and title lengths
// of the Calendar Round 3 board (Sat 12 Dec 2026, Asia/Singapore) without any private text. Every report is checked with
// the contract before it is served, so a fixture that would need guessing fails at startup.
import { checkCalendarRange } from '@haku/contracts/v3'

const sg = 'Asia/Singapore'
// Slots follow the renderer's categorical tones: Home orange, Family blue, Work red, holidays green, Friends violet.
const calendars = [{ name: 'Home' }, { name: 'Family' }, { name: 'Work' }, { name: 'Public holidays', holiday: true }, { name: 'Friends' }]
// The lab's report spans every month view a widget can show from the dev clock, including the previous and next month.
const wide = { start: '2026-10-25', end: '2027-03-14' }

let serial = 0
function at(date, time, zone = sg) {
  const offset = zone === sg ? '+08:00' : zone
  return `${date}T${time}:00${offset}`
}
const timed = (title, date, start, end, calendarIndex, location = null, endDate = date) =>
  ({ id: `e${++serial}`, title, start: at(date, start), end: at(endDate, end), allDay: false, location, calendarIndex })
const allDay = (title, start, end, calendarIndex, location = null) =>
  ({ id: `e${++serial}`, title, start, end, allDay: true, location, calendarIndex })

const round3Events = () => [
  timed('Company dinner', '2026-12-03', '19:00', '22:00', 2),
  timed('Brunch', '2026-12-06', '10:30', '12:00', 4),
  timed('Ops 1', '2026-12-07', '08:00', '17:00', 2),
  timed('Standup', '2026-12-07', '10:00', '10:15', 1),
  allDay('Field Course A', '2026-12-08', '2026-12-12', 1),
  timed('Dentist', '2026-12-09', '15:00', '16:00', 4),
  timed('Gym', '2026-12-10', '07:00', '08:00', 0),
  timed('Dinner', '2026-12-10', '19:30', '21:00', 2),
  timed('Haircut', '2026-12-12', '08:00', '09:00', 0),
  timed('New Event', '2026-12-13', '09:00', '10:00', 0),
  timed('New Event 1', '2026-12-13', '09:00', '23:59', 0),
  timed('Standup', '2026-12-14', '10:00', '10:15', 1),
  timed('Appointment for Mei Lin Ko', '2026-12-22', '09:00', '09:30', 1, 'Riverside Eye Specialist Clinic - Block B Lvl 3'),
  timed('Ops 2', '2026-12-23', '12:00', '13:00', 2),
  allDay('Christmas Day', '2026-12-25', '2026-12-26', 3),
  allDay("Auntie's 61st Birthday", '2026-12-25', '2026-12-26', 1),
  timed('Badminton', '2026-12-28', '19:00', '21:00', 2, 'Kallang Sports Hall 2'),
  allDay("New Year's Day", '2027-01-01', '2027-01-02', 3),
  timed('Swim', '2027-01-05', '07:00', '08:00', 0),
  timed('Planning', '2027-01-12', '14:00', '15:00', 2),
  allDay('Course B', '2027-01-14', '2027-01-15', 1),
  timed('Book club', '2027-01-20', '20:00', '21:30', 0),
]

export function rangeFixture(id, label, fields, { availability = 'ready' } = {}) {
  const raw = {
    zone: sg, range: wide, coverage: [wide], truncated: false, maxItems: 80, asOf: '2026-12-12T02:09:30Z',
    calendars, events: [], ...fields,
  }
  if (availability === 'unavailable') return { id, label, capability: 'calendar.range.v1', availability, report: null, actions: [], complete: false }
  const { report: checked, issues } = checkCalendarRange({ ...raw, events: raw.events.map(event => ({ id: `e${++serial}`, calendarIndex: 0, ...event })) })
  if (issues.length) throw new Error(`${id} calendar fixture: ${JSON.stringify(issues)}`)
  return { id, label, capability: 'calendar.range.v1', availability, report: checked, actions: [], complete: true }
}

export function calendarFixtures() {
  serial = 0
  const round3 = round3Events()
  return [
    rangeFixture('round3', 'Calendar Round 3', { events: round3 }),
    rangeFixture('long-title', 'Calendar long title', { events: [
      timed('Planning workshop with the neighbourhood arts and community group', '2026-12-22', '09:00', '09:30', 1,
        'Community centre at the far end, west entrance'),
      timed('Design review', '2026-12-24', '11:00', '12:00', 0),
      timed('Lunch', '2026-12-26', '12:00', '13:00', 2),
      timed('Badminton', '2026-12-28', '19:00', '21:00', 2),
    ] }),
    rangeFixture('empty', 'Empty calendar', { events: [] }),
    // Known only up to Sat 19 Dec: days after are unknown, never empty.
    rangeFixture('partial', 'Incomplete coverage', { coverage: [{ start: wide.start, end: '2026-12-20' }],
      events: round3.filter(event => event.start < '2026-12-20') }),
    // The provider hit its cap: remainders are unknown even inside coverage.
    rangeFixture('truncated', 'Truncated calendar', { truncated: true, maxItems: 12, events: round3.slice(0, 12) }),
    rangeFixture('stale-events', 'Stale events', { events: round3 }, { availability: 'stale' }),
    // A busy month for lanes and "+N": overlapping multi-day spans across week edges (doc 14) and a crowded day.
    rangeFixture('busy', 'Busy month', { events: [
      allDay('Conference', '2026-12-08', '2026-12-12', 2),
      allDay('Visitors', '2026-12-09', '2026-12-11', 1),
      allDay('Road trip', '2026-12-11', '2026-12-14', 0),
      ...['Breakfast', 'Standup', 'Review', 'Lunch', 'Call', 'Gym', 'Dinner'].map((title, i) =>
        timed(title, '2026-12-16', String(7 + 2 * i).padStart(2, '0') + ':00', String(8 + 2 * i).padStart(2, '0') + ':00', i % 3)),
      allDay('Holiday week', '2026-12-28', '2027-01-04', 1),
      allDay("New Year's Day", '2027-01-01', '2027-01-02', 3),
    ] }),
    // The worst case at the cap: 80 events in December, three a day plus a few long spans.
    rangeFixture('dense', 'Dense month', { events: [
      ...Array.from({ length: 74 }, (_, i) => timed(`Slot ${i + 1}`, `2026-12-${String(1 + Math.floor(i / 3) % 31).padStart(2, '0')}`,
        String(8 + 3 * (i % 3)).padStart(2, '0') + ':00', String(9 + 3 * (i % 3)).padStart(2, '0') + ':00', [0, 1, 2, 4][i % 4])),
      ...Array.from({ length: 6 }, (_, i) => allDay(`Span ${i + 1}`, `2026-12-${String(1 + 5 * i).padStart(2, '0')}`, `2026-12-${String(4 + 5 * i).padStart(2, '0')}`, [0, 1, 2, 4][i % 4])),
    ] }),
  ]
}
