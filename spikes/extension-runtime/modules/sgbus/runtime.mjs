// The SG bus arrivals adapter as a runtime module. board.mjs is unchanged from haku-sg-bus-arrivals (e997ef2);
// this file replaces lta.mjs and server.mjs: no sockets, no protocol, no timers.
import { nearestStops, stopLabel, boardReport } from './board.mjs'

const base = 'https://datamall2.mytransport.sg/ltaodataservice'
const capability = 'satorusaka.sgbus.arrivals.v1'
const nearby = 20
const day = 24 * 60 * 60 * 1000
let held = null // { at, place, nearby: [{ stop, metres }], routes, services, names }

async function get(ctx, path) {
  const response = await ctx.fetch(`${base}/${path}`, { headers: { AccountKey: ctx.secret('accountKey'), accept: 'application/json' } })
  if (!response.ok) throw new Error(`LTA DataMall answered ${response.status}`)
  return response.json()
}

/** Every row of a paged dataset, 4 pages at a time, keeping only rows `keep` accepts so the heap stays small. */
async function all(ctx, dataset, keep = () => true) {
  const rows = []
  for (let page = 0; page < 200; page += 4) {
    const pages = await Promise.all([0, 1, 2, 3].map(offset => get(ctx, `${dataset}?$skip=${(page + offset) * 500}`).then(body => body.value ?? [])))
    for (const rowsOnPage of pages) for (const row of rowsOnPage) if (keep(row)) rows.push(row)
    if (pages.some(rowsOnPage => rowsOnPage.length < 500)) return rows
  }
  return rows
}

async function timetable(ctx) {
  const place = ctx.household
  if (!place) throw new Error('Set the household location in Studio')
  const samePlace = value => value && value.place.latitude === place.latitude && value.place.longitude === place.longitude
  if (held && samePlace(held) && ctx.now() - held.at < day) return held
  const saved = await ctx.store.get('timetable')
  if (saved && samePlace(saved) && ctx.now() - saved.at < day) return (held = saved)
  const stops = await all(ctx, 'BusStops')
  const near = nearestStops(stops, place, nearby)
  const codes = new Set(near.map(({ stop }) => stop.BusStopCode))
  const names = {}
  for (const stop of stops) names[stop.BusStopCode] = stop.Description
  const routes = await all(ctx, 'BusRoutes', row => codes.has(row.BusStopCode))
  const services = await all(ctx, 'BusServices')
  held = { at: ctx.now(), place, nearby: near, routes, services, names }
  await ctx.store.set('timetable', held)
  return held
}

export async function catalog(ctx) {
  const { nearby: near } = await timetable(ctx)
  return near.map(({ stop, metres }, order) => ({ key: stop.BusStopCode, label: stopLabel(stop, metres), capabilities: [capability], order }))
}

export async function refresh(ctx, keys) {
  const data = await timetable(ctx)
  const services = new Map(data.services.map(row => [`${row.ServiceNo}:${row.Direction}`, row]))
  const names = new Map(Object.entries(data.names))
  const out = []
  for (let start = 0; start < keys.length; start += 4) {
    out.push(...await Promise.all(keys.slice(start, start + 4).map(async key => {
      const entry = data.nearby.find(({ stop }) => stop.BusStopCode === key)
      if (!entry) return { key, capability, availability: 'unavailable', value: null }
      try {
        const arrival = await get(ctx, `v3/BusArrival?BusStopCode=${encodeURIComponent(key)}`)
        return { key, capability, availability: 'ready', value: boardReport({ stop: entry.stop, arrival, routes: data.routes, services, names, now: new Date(ctx.now()) }) }
      } catch (error) {
        ctx.log('warn', `Stop ${key}: ${error.message}`)
        return { key, capability, availability: 'unavailable', value: null }
      }
    })))
  }
  return out
}
