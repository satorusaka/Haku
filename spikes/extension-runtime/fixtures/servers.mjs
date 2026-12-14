// Fixture servers for the spike: a fake LTA DataMall with realistic dataset sizes, and a fake Beszel hub
// (PocketBase API) with a self-signed certificate.
import { readFileSync } from 'node:fs'
import https from 'node:https'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const tls = name => ({ key: readFileSync(`${here}/${name === 'other' ? 'other-key' : 'key'}.pem`), cert: readFileSync(`${here}/${name === 'other' ? 'other-cert' : 'cert'}.pem`) })

// Deterministic pseudo-random numbers, so every run sees the same data.
function random(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 } }

export function ltaData() {
  const rand = random(42)
  const stops = Array.from({ length: 5100 }, (_, i) => ({
    BusStopCode: String(10000 + i * 17).padStart(5, '0'), RoadName: `Road ${i % 400}`, Description: `Opp Blk ${100 + (i % 900)}`,
    Latitude: 1.24 + rand() * 0.22, Longitude: 103.62 + rand() * 0.38,
  }))
  const services = []
  for (let n = 1; n <= 350; n++) for (const direction of [1, 2]) services.push({
    ServiceNo: String(n), Operator: 'SBST', Direction: direction, Category: 'TRUNK',
    OriginCode: stops[(n * 31) % stops.length].BusStopCode, DestinationCode: stops[(n * 57) % stops.length].BusStopCode,
    AM_Peak_Freq: '08-12', AM_Offpeak_Freq: '10-14', PM_Peak_Freq: '08-12', PM_Offpeak_Freq: '10-15', LoopDesc: '',
  })
  const routes = []
  for (let i = 0; i < 26000; i++) {
    const service = services[i % services.length]
    routes.push({
      ServiceNo: service.ServiceNo, Operator: 'SBST', Direction: service.Direction, StopSequence: i % 60,
      BusStopCode: stops[Math.floor(rand() * stops.length)].BusStopCode, Distance: (i % 60) * 0.6,
      WD_FirstBus: '0530', WD_LastBus: '2350', SAT_FirstBus: '0530', SAT_LastBus: '2350', SUN_FirstBus: '0600', SUN_LastBus: '2350',
    })
  }
  return { stops, services, routes }
}

function arrival(code, servicesAtStop) {
  const now = Date.now()
  const iso = ms => new Date(ms).toISOString().replace('Z', '+00:00')
  return {
    'odata.metadata': 'https://datamall2.mytransport.sg/ltaodataservice/v3/BusArrival', BusStopCode: code,
    Services: servicesAtStop.slice(0, 12).map((no, i) => ({
      ServiceNo: no, Operator: 'SBST',
      NextBus: { OriginCode: '10009', DestinationCode: '10026', EstimatedArrival: iso(now + (i + 1) * 90_000), Monitored: 1, Latitude: '1.3', Longitude: '103.8', VisitNumber: '1', Load: 'SEA', Feature: 'WAB', Type: 'DD' },
      NextBus2: { OriginCode: '10009', DestinationCode: '10026', EstimatedArrival: iso(now + (i + 9) * 90_000), Monitored: 0, Latitude: '0', Longitude: '0', VisitNumber: '1', Load: 'SDA', Feature: 'WAB', Type: 'SD' },
      NextBus3: { OriginCode: '', DestinationCode: '', EstimatedArrival: '', Monitored: 0, Latitude: '', Longitude: '', VisitNumber: '', Load: '', Feature: '', Type: '' },
    })),
  }
}

export function startLta({ accountKey }) {
  const data = ltaData()
  const atStop = new Map()
  for (const row of data.routes) atStop.set(row.BusStopCode, [...new Set([...(atStop.get(row.BusStopCode) ?? []), row.ServiceNo])])
  const seen = []
  const server = https.createServer(tls('main'), (req, res) => {
    const url = new URL(req.url, 'https://datamall2.mytransport.sg')
    seen.push({ path: url.pathname, key: req.headers.accountkey })
    if (req.headers.accountkey !== accountKey) { res.writeHead(401).end('{"fault":"bad key"}'); return }
    const page = name => { const skip = Number(url.searchParams.get('$skip') ?? 0); return { value: data[name].slice(skip, skip + 500) } }
    let body
    if (url.pathname.endsWith('/BusStops')) body = page('stops')
    else if (url.pathname.endsWith('/BusRoutes')) body = page('routes')
    else if (url.pathname.endsWith('/BusServices')) body = page('services')
    else if (url.pathname.endsWith('/v3/BusArrival')) body = arrival(url.searchParams.get('BusStopCode'), atStop.get(url.searchParams.get('BusStopCode')) ?? [])
    else { res.writeHead(404).end(); return }
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  })
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ port: server.address().port, data, seen, close: () => server.close() })))
}

export function startBeszel({ email, password, cert = 'main' }) {
  const token = 'pb-token-' + Math.random().toString(36).slice(2)
  const systems = ['nas', 'proxmox', 'pi'].map((name, i) => ({
    id: `sys${i}`, name, status: 'up', host: `10.0.0.${10 + i}`,
    info: { cpu: 12.5 + i * 7, mp: 41.2 + i * 3, dp: 63.0 - i * 9, b: 1.2 + i, t: 48 + i, u: 86400 * (i + 3), v: '0.12.0' },
  }))
  const server = https.createServer(tls(cert), (req, res) => {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => {
      if (req.method === 'POST' && req.url === '/api/collections/users/auth-with-password') {
        const { identity, password: given } = JSON.parse(body || '{}')
        if (identity !== email || given !== password) { res.writeHead(400).end('{"message":"Failed to authenticate."}'); return }
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ token, record: { email } }))
        return
      }
      if (req.url.startsWith('/api/collections/systems/records')) {
        if (req.headers.authorization !== token) { res.writeHead(401).end('{}'); return }
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ page: 1, perPage: 500, totalItems: systems.length, items: systems }))
        return
      }
      if (req.url === '/redirect') { res.writeHead(302, { location: 'https://evil.example/steal' }).end(); return }
      res.writeHead(404).end()
    })
  })
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ port: server.address().port, systems, close: () => server.close() })))
}
