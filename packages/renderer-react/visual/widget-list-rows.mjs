// HAK-616. Buttons on a list's rows and paged lists in a real browser: which row a tap is for, state that follows its row,
// turning pages and how they slide, and arrows below the rows or in a header. LIST_SHOTS=dir saves the boards; without it only the checks run.
import { chromium } from 'playwright'
import { build } from 'vite'
import { button, fitList, frame, icon, input, level, modify, pager, paint, stack, text, value, widget } from '../../sdk/src/widgets/index.ts'
import { iconCatalog } from '../../../apps/studio-web/icon-catalog.plugin.ts'
import { standardRegistry, validateManifest } from '../../contracts/src/widgets/index.ts'

const string = { type: 'string', maxLength: 64 }
const fields = { id: string, name: string, from: string, to: string, updating: { type: 'boolean' } }
const registry = { ...standardRegistry, 'demo.updates.v1': {
  report: { type: 'object', required: ['total', 'items'], properties: { total: { type: 'integer' }, items: { type: 'array', maxItems: 40, items: { type: 'object', required: Object.keys(fields), properties: fields } } } },
  actions: { update: { args: { type: 'object', required: ['container'], properties: { container: string } } }, updateAll: { args: { type: 'object', required: [], properties: {} } } } } }
const updates = input('updates', 'demo.updates.v1')
const across = (gap, ...children) => stack({ axis: 'horizontal', align: 'center', gap }, ...children)
const between = (...children) => stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 8 }, ...children)
const column = (gap, ...children) => stack({ axis: 'vertical', align: 'stretch', justify: 'start', gap, fill: true }, ...children)
const mono = content => text(content, 'body', { family: 'mono', size: 11, lines: 1 })
const row = options => item => modify(between(
  modify(stack({ axis: 'vertical', align: 'start', gap: 2 }, text(item.name, 'body', { size: 13, weight: 'medium', lines: 1 }),
    across(4, level(mono(item.from), 'tertiary'), level(icon('arrow_forward', 'to', 11), 'tertiary'), paint(mono(item.to), 'good'))), frame({ width: 'fill' })),
  button(undefined, updates.action('update'), { label: 'Update', shape: 'pill', size: 'small', icon: 'download', args: { container: item.id }, busy: [{ field: item.updating, equals: true }], ...options })), frame({ width: 'fill', height: 40 }))
const list = (options = {}, rowOptions = {}) => fitList(updates.field('items'), { limit: 40, key: item => item.id, overflow: 'page', row: row(rowOptions), empty: text('Everything is up to date', 'label'), ...options })
const all = options => button(undefined, updates.action('updateAll'), { label: 'Update all', shape: 'pill', look: 'accent', icon: 'download', ...options })
const count = stack({ axis: 'horizontal', align: 'baseline', gap: 6 }, value(updates.field('total'), { typography: { size: 28, weight: 'light' } }), text('updates', 'body', { size: 16, weight: 'medium' }))
const title = across(6, level(icon('deployed_code_update', undefined, 16), 'secondary'), level(text('Updates', 'body', { size: 13 }), 'secondary'))
const make = (footprint, root) => {
  const manifest = widget('visual.rows', '1.0.0', 'Rows', [updates], { [footprint]: root }, {}, { good: { light: '#1f9d55', dark: '#4cd97b' } })
  const issues = validateManifest(manifest, registry)
  if (issues.length) throw new Error(JSON.stringify(issues))
  return [manifest, footprint]
}
const big = make('4x4', column(8, between(count, all()), list()))
const small = make('4x2', column(4, between(title, pager()), list()))
const confirming = make('4x4', column(8, between(count, all()), list({}, { confirm: true })))
const bare = make('4x2', column(4, between(title, pager({ count: false })), list()))

const names = [['jellyfin', 'Jellyfin', '10.11.4', '10.11.5'], ['immich', 'Immich', '3.2.0', '3.3.1'], ['postgres', 'Postgres', '16.11', '17.7'], ['vaultwarden', 'Vaultwarden', '1.35.0', '1.35.1'],
  ['paperless', 'Paperless', '2.20.1', '2.20.3'], ['kuma', 'Uptime Kuma', '2.0.2', '2.1.0']]
const items = names.map(([id, name, from, to]) => ({ id, name, from, to, updating: false }))
const tile = ([manifest, footprint], caption, shown = items, env = {}) => {
  const [columns, high] = footprint.split('x').map(Number), actions = ['update', 'updateAll']
  return { caption, manifest, footprint, registry, settings: {},
    resources: { updates: { id: 'updates', label: 'Updates', capability: 'demo.updates.v1', availability: 'ready', complete: true, minIntervalMs: 0, actions,
      policies: Object.fromEntries(actions.map(name => [name, [{ send: 'release', feedback: 'confirmed' }]])), report: { total: shown.length, items: shown } } },
    env: { width: columns * 80 - 8, height: high * 80 - 8, zoom: 100, pitch: 80, now: Date.now(), timeZone: 'Asia/Singapore', locale: 'en-GB', surface: 'solid', active: true, keyColor: '#28c697', ...env } }
}

const result = await build({ configFile: false, envFile: false, logLevel: 'error', plugins: [iconCatalog()], define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry: 'packages/renderer-react/visual/widget-list-rows-entry.mjs', name: 'ListRows', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const css = files.find(file => file.fileName.endsWith('.css')).source, js = files.find(file => file.type === 'chunk').code
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const failures = []
const check = (ok, what) => { if (!ok) failures.push(what) }
const same = (got, wanted, what) => check(JSON.stringify(got) === JSON.stringify(wanted), `${what}: got ${JSON.stringify(got)}`)
async function open(theme = 'dark') {
  const page = await browser.newPage({ viewport: { width: 1060, height: 720 }, deviceScaleFactor: 2 })
  page.on('pageerror', error => failures.push(String(error)))
  await page.clock.install()
  // Time only moves by runFor, however long a check takes.
  await page.clock.pauseAt(Date.now() + 1000)
  await page.setContent('<!doctype html><html><head></head><body></body></html>')
  await page.addStyleTag({ content: css + 'html,body{margin:0;background:#101113;color:#9a9ba1;font:12px system-ui}html[data-theme=light],html[data-theme=light] body{background:#e8e8eb;color:#55565c}main{padding:24px;display:inline-block}section{display:flex;gap:20px;margin-bottom:22px;align-items:flex-start}figure{margin:0}figcaption{margin-top:8px}' })
  await page.addScriptTag({ content: js })
  const draw = async board => {
    await page.evaluate(([json, theme]) => window.draw(json, theme), [JSON.stringify(board.map(row => row.map(item => ({ ...item, env: { ...item.env, theme } })))), theme])
    await page.clock.runFor(500)
  }
  const sent = () => page.evaluate(() => window.intents.splice(0))
  const shown = () => page.locator('.hw-entry:not([hidden], [data-leaving])').evaluateAll(rows => rows.map(row => row.querySelector('p, span')?.textContent))
  const rowOf = name => page.locator('.hw-entry', { hasText: name }).getByRole('button')
  const arrow = name => page.getByRole('button', { name })
  return { page, draw, sent, shown, rowOf, arrow, label: () => page.locator('.hw-pager-count').innerText() }
}
try {
  {
    const { page, draw, sent, shown, rowOf, arrow, label } = await open()
    await draw([[tile(big, '')]])
    same(await shown(), ['Jellyfin', 'Immich', 'Postgres', 'Vaultwarden'], 'whole rows fill the first page')
    same(await label(), '1–4 of 6', 'the count says which rows show')
    // Two rows in one go: both commands leave, each for its own row, and only those rows turn busy.
    await page.evaluate(() => { for (const at of [0, 2]) document.querySelectorAll('.hw-entry button')[at].click() })
    same(await sent(), ['jellyfin/jellyfin', 'postgres/postgres'], 'each button sends its own row')
    same(await page.locator('.hw-entry button').evaluateAll(all => all.map(button => button.getAttribute('aria-busy') === 'true')), [true, false, true, false, false, false], 'only the tapped rows are busy')
    // A new report puts another container first while they are busy.
    await page.evaluate(() => { document.querySelectorAll('.hw-entry button')[1].click() })
    await page.evaluate(([json]) => window.draw(json, 'dark'), [JSON.stringify([[tile(big, '', [{ ...items[5], id: 'adguard', name: 'AdGuard' }, ...items])]])])
    same([await rowOf('Immich').getAttribute('aria-busy'), await rowOf('AdGuard').getAttribute('aria-busy')], ['true', 'false'], 'busy stays with its row when the list changes')
    await page.clock.runFor(500)
    await draw([[tile(big, '')]])
    check(await arrow('Previous page').getAttribute('aria-disabled') === 'true', 'the first page has no previous')
    await arrow('Next page').click()
    same([await shown(), await label()], [['Paperless', 'Uptime Kuma'], '5–6 of 6'], 'Next shows the rest')
    check(await arrow('Next page').getAttribute('aria-disabled') === 'true', 'the last page has no next')
    await sent()
    await rowOf('Paperless').click()
    same(await sent(), ['paperless/paperless'], 'rows on later pages send their own')
    await page.clock.runFor(40_000)
    await page.locator('.hw').click({ position: { x: 20, y: 300 } })
    await page.clock.runFor(40_000)
    same(await label(), '5–6 of 6', 'a touch keeps the page')
    await page.clock.runFor(25_000)
    same(await label(), '1–4 of 6', 'a minute without one goes back to the first page')
    const long = [...items, ...items.slice(0, 4).map(item => ({ ...item, id: item.id + '-2', name: item.name + ' 2' }))]
    await draw([[tile(big, '', long)]])
    await arrow('Next page').click(); await arrow('Next page').click()
    same(await label(), '9–10 of 10', 'long lists have more pages')
    await draw([[tile(big, '')]])
    same(await label(), '5–6 of 6', 'a page past the new end becomes the last one')
    await draw([[tile(big, '', items.slice(0, 5))]])
    same([(await shown()).length, await arrow('Next page').count()], [5, 0], 'no arrows when every row fits without them')
    await draw([[tile(big, '')]])
    same(await label(), '1–4 of 6', 'they return with the rows')
    await draw([[tile(big, '', [])]])
    check(await page.getByText('Everything is up to date').isVisible(), 'an empty list says so')
    const reach = await page.evaluate(async json => {
      await window.draw(json, 'dark')
      const [left, right] = [...document.querySelectorAll('.hw-pager button')].map(node => ({ box: node.getBoundingClientRect(), target: getComputedStyle(node, '::before') }))
      return { apart: right.box.x - left.box.x, size: Math.min(parseFloat(left.target.width), parseFloat(left.target.height)) }
    }, JSON.stringify([[tile(big, '')]]))
    check(reach.apart >= 44 && reach.size >= 44, 'arrows keep 44 px targets that do not overlap: ' + JSON.stringify(reach))
    await page.close()
  }
  {
    const { page, draw, sent, rowOf } = await open()
    await draw([[tile(confirming, '')]])
    await rowOf('Immich').click()
    check(await page.locator('.hw-notice').innerText() === 'Tap again to update', 'a row button can ask for a second tap')
    await page.clock.runFor(300)
    if (process.env.LIST_SHOTS) await page.locator('main').screenshot({ path: `${process.env.LIST_SHOTS}/second-tap.png` })
    await draw([[tile(confirming, '', [items[2], items[0], items[1], ...items.slice(3)])]])
    same([await rowOf('Immich').getAttribute('data-confirming'), await rowOf('Jellyfin').getAttribute('data-confirming')], ['true', null], 'the second tap stays with its row when the list changes')
    await page.clock.runFor(200)
    await rowOf('Immich').click()
    same(await sent(), ['immich/immich'], 'and sends that row')
    await page.close()
  }
  {
    const { page, draw, shown, arrow, label } = await open()
    await draw([[tile(small, '')]])
    same([await shown(), await label(), await page.locator('.hw-pager').count()], [['Jellyfin', 'Immich'], '1–2 of 6', 1], 'a placed pager leaves the height to the rows')
    await arrow('Next page').click(); await arrow('Next page').click()
    same([await shown(), await label()], [['Paperless', 'Uptime Kuma'], '5–6 of 6'], 'and turns them')
    await draw([[tile(small, '', items.slice(0, 2))]])
    check(await page.locator('.hw-pager').count() === 0, 'it goes when every row fits')
    await page.close()
  }
  {
    // HAK-674: the old page slides out as the new one slides in, side by side.
    const { page, draw, shown, arrow } = await open()
    // Where each page's rows are 60 ms into a turn, from the list's left edge.
    const midway = () => page.evaluate(() => {
      for (const animation of document.getAnimations()) { animation.pause(); animation.currentTime = 60 }
      const list = document.querySelector('.hw-list').getBoundingClientRect()
      const at = selector => [...document.querySelectorAll(selector)].map(row => row.getBoundingClientRect()).map(box => ({ left: Math.round(box.left - list.left), right: Math.round(box.right - list.left), top: Math.round(box.top - list.top) }))
      return { width: Math.round(list.width), out: at('.hw-entry[data-leaving]'), into: at('.hw-entry:not([hidden], [data-leaving])') }
    })
    const settled = async what => {
      await page.clock.runFor(450)
      check(await page.locator('[data-leaving], [data-turning]').count() === 0, what + ' leaves nothing behind')
    }
    await draw([[tile(big, '')]])
    const tops = await page.locator('.hw-entry:not([hidden])').evaluateAll(rows => rows.map(row => Math.round(row.getBoundingClientRect().top - row.parentElement.getBoundingClientRect().top)))
    await arrow('Next page').click()
    const next = await midway()
    check(next.out.length === 4 && next.into.length === 2 && next.out.every(row => row.left < 0 && row.right <= next.into[0].left) && next.into.every(row => row.left > 0), 'Next slides both pages to the left, apart: ' + JSON.stringify(next))
    same(next.out.map(row => row.top), tops, 'leaving rows keep their height on the tile')
    await settled('Next')
    await arrow('Previous page').click()
    const back = await midway()
    check(back.out.length === 2 && back.out.every(row => row.left > 0) && back.into.every(row => row.right <= back.out[0].left), 'Previous slides them to the right: ' + JSON.stringify(back))
    await settled('Previous')
    // Taps faster than a turn: the pages carry on from where they are, past the one between, to the last one asked for.
    await draw([[tile(small, '')]])
    const tap = name => arrow(name).evaluate(button => button.click())
    const places = () => page.locator('.hw-entry:not([hidden])').evaluateAll(rows => Object.fromEntries(rows.map(row => [row.dataset.onPage, Math.round(row.getBoundingClientRect().left - row.parentElement.getBoundingClientRect().left)])))
    await tap('Next page')
    await midway()
    const before = await places()
    await tap('Next page')
    await page.evaluate(() => { for (const animation of document.getAnimations()) { animation.pause(); animation.currentTime = 0 } })
    const after = await places()
    check(['0', '1'].every(on => Math.abs(before[on] - after[on]) <= 1) && after['2'] > after['1'], 'a second tap goes on from where the pages are: ' + JSON.stringify([before, after]))
    await midway()
    const middle = await places()
    check(['0', '1', '2'].every(on => middle[on] < after[on]), 'and every page keeps moving the same way: ' + JSON.stringify(middle))
    same(await shown(), ['Paperless', 'Uptime Kuma'], 'to the last page asked for')
    await tap('Previous page')
    await page.evaluate(() => { for (const animation of document.getAnimations()) { animation.pause(); animation.currentTime = 0 } })
    const turned = await places()
    check(['1', '2'].every(on => Math.abs(middle[on] - turned[on]) <= 1), 'a tap back turns round from there: ' + JSON.stringify([middle, turned]))
    await settled('a run of quick taps')
    same([await shown(), await places()], [['Postgres', 'Vaultwarden'], { 1: 0 }], 'and the page rests in place')
    await draw([[tile(big, '', items, { reducedMotion: true })]])
    await arrow('Previous page').click()
    const faded = await midway()
    check(faded.out.length === 0 && faded.into.every(row => row.left === 0) && await page.locator('.hw-entry:not([hidden])').first().evaluate(row => +getComputedStyle(row).opacity < 1), 'reduced motion only fades')
    await page.clock.runFor(450)
    await draw([[tile(big, '', items, { lowPower: true })]])
    await arrow('Next page').click()
    check(await page.locator('.hw-entry:not([hidden])').evaluateAll(rows => rows.length === 2 && rows.every(row => getComputedStyle(row).opacity === '1' && getComputedStyle(row).transform === 'none')), 'low power turns at once')
    await page.close()
  }
  for (const theme of ['dark', 'light']) {
    const { page, draw, arrow } = await open(theme)
    const working = items.map((item, index) => ({ ...item, updating: index === 0 }))
    await draw([[tile(big, 'Big: count and arrows below', working), tile(big, 'Next page', working), tile(big, 'All rows fit', working.slice(0, 3))],
      [tile(small, 'Small: arrows in the header', working), tile(bare, 'Without the count', working), tile(small, 'Both rows fit', working.slice(0, 2))]])
    await arrow('Next page').nth(1).click()
    await page.clock.runFor(1000)
    check(await page.locator('.hw-list[data-overflow=true]').count() === 0, 'nothing is cut off')
    if (process.env.LIST_SHOTS) await page.locator('main').screenshot({ path: `${process.env.LIST_SHOTS}/lists-${theme}.png` })
    await page.close()
  }
} finally { await browser.close() }
if (failures.length) { console.error(failures.join('\n')); process.exit(1) }
console.log('row buttons and paged lists hold')
