// HAK-616. Buttons on a list's rows and paged lists in a real browser: which row a tap is for, state that follows its row,
// turning pages and how they slide, arrows below the rows or in a header, and rows that are ticked off, close up and wrap (HAK-735). LIST_SHOTS=dir saves the boards; without it only the checks run.
import { chromium } from 'playwright'
import { build } from 'vite'
import { background, button, fitList, frame, icon, input, level, line, modify, over, padding, pager, paint, pen, rect, scene, sceneSize, select, stack, text, toggle, value, widget } from '../../sdk/src/widgets/index.ts'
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
const song = item => modify(button(undefined, updates.action('update'), { label: 'Play', plain: true, args: { container: item.id }, style: () => modify(text(item.name, 'body', { size: 13, lines: 1 }), frame({ width: 'fill' })) }), frame({ width: 'fill', height: 40 }))
const songs = make('4x4', column(8, between(count, all()), list({ row: song })))
const bare = make('4x2', column(4, between(title, pager({ count: false })), list()))

const task = { id: string, title: string, done: { type: 'boolean' } }
registry['demo.tasks.v1'] = { report: { type: 'object', required: ['items'], properties: { items: { type: 'array', maxItems: 40, items: { type: 'object', required: Object.keys(task), properties: task } } } },
  actions: { setDone: { args: { type: 'object', required: ['item', 'done'], properties: { item: string, done: { type: 'boolean' } } } } } }
const tasks = input('tasks', 'demo.tasks.v1')
const crossedOut = on => over(scene('fill', [pen(line(0, 10, sceneSize.width, 10, 1, 'accent', { trim: [0, select(on, 1, 0)] }))], { equivalent: 'Crossed out' }), { each: 'line' })
const tick = item => stack({ axis: 'vertical', align: 'stretch' }, toggle(item.done, tasks.action('setDone'), { label: 'Done', arg: 'done', args: { item: item.id }, plain: true, policy: { send: 'release', feedback: 'optimistic' },
  style: state => modify(stack({ axis: 'horizontal', align: 'center', gap: 8 }, icon('circle', undefined, 20, state.value), modify(text(item.title, 'name', { lines: 2 }), crossedOut(state.value))), padding({ horizontal: 0, vertical: 8 })) }))
const makeTasks = (footprint, root) => { const manifest = widget('visual.tasks', '1.0.0', 'Tasks', [tasks], { [footprint]: root }), issues = validateManifest(manifest, registry); if (issues.length) throw new Error(JSON.stringify(issues)); return [manifest, footprint] }
const todo = makeTasks('4x4', fitList(tasks.field('items'), { limit: 40, key: item => item.id, filter: item => [{ field: item.done, equals: false }], linger: 2, empty: text('All done', 'label'), row: tick }))
const chips = makeTasks('4x2', fitList(tasks.field('items'), { limit: 40, key: item => item.id, flow: 'wrap', gap: 8, row: item => modify(text(item.title, 'name', { size: 14, lines: 1 }), padding({ horizontal: 14, vertical: 8 }), background('accentWash')) }))
// A row that is a padded column, with a bar across it.
const bars = make('4x4', fitList(updates.field('items'), { limit: 40, row: item => modify(stack({ axis: 'vertical', align: 'stretch', gap: 6 }, between(text(item.name, 'body', { size: 13, lines: 1 }), mono(item.to)),
  modify(scene('fill', [rect(0, 0, sceneSize.width, 8, 'accent', 4)], { equivalent: 'Bar' }), frame({ width: 'fill', height: 8 }))), padding({ horizontal: 0, vertical: 7 })) }))
const jobs = ['Water the plants', 'Return the library books and pay what is still owed on them', 'Ring Mei', 'Buy stamps'].map((title, i) => ({ id: 'abcd'[i], title, done: false }))
const shopping = ['Oat milk', 'Eggs', 'Spring onions', 'Rice', 'Dish soap', 'Coffee beans', 'Tomatoes', 'Yoghurt', 'Bread', 'Olive oil', 'Lemons', 'Butter'].map((title, i) => ({ id: String(i), title, done: false }))
const taskTile = (made, items, env) => { const drawn = tile(made, '', [], env), policies = { setDone: [{ send: 'release', feedback: 'optimistic' }] }
  return { ...drawn, resources: { tasks: { ...drawn.resources.updates, id: 'tasks', label: 'Tasks', capability: 'demo.tasks.v1', actions: ['setDone'], policies, report: { items } } } } }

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
  {
    // HAK-752: a row that is a glyph button and joined the list later fades in once, not each time its page turns up.
    const { page, draw, arrow, shown } = await open()
    const appearing = () => page.locator('.hw-entry .hw-control > *').evaluateAll(all => all.flatMap(node => node.getAnimations().map(animation => animation.animationName)).filter(name => name === 'hw-glyph-in').length)
    await draw([[tile(songs, '', items.slice(0, 3))]])
    await page.clock.runFor(1000)
    await page.evaluate(json => window.draw(json, 'dark'), JSON.stringify([[tile(songs, '', items, { theme: 'dark' })]]))
    check(await appearing() > 0, 'a button that joins a drawn tile fades in')
    await page.clock.runFor(1000)
    for (const name of ['Next page', 'Previous page', 'Next page']) {
      await arrow(name).click()
      same(await appearing(), 0, name + ' only slides its rows')
      await page.clock.runFor(1000)
    }
    same(await shown(), ['Paperless', 'Uptime Kuma'], 'and the last page is there')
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
  for (const motion of ['full', 'reduced', 'off']) {
    const { page, draw, sent } = await open()
    const env = motion === 'reduced' ? { reducedMotion: true } : motion === 'off' ? { lowPower: true } : {}
    const report = async (done = [], run = 0) => {
      await page.evaluate(json => window.draw(json, 'dark'), JSON.stringify([[taskTile(todo, jobs.map(job => ({ ...job, done: done.includes(job.id) })), { ...env, theme: 'dark' })]]))
      await page.clock.runFor(run)
    }
    const ids = () => page.locator('.hw-entry:not([data-leaving])').evaluateAll(rows => rows.map(row => row.querySelector('.hw-text').textContent.split(' ')[0]))
    // What is moving or fading right now, by the first word of its row.
    const moving = () => page.locator('.hw-entry').evaluateAll(rows => rows.flatMap(row => row.getAnimations().map(animation =>
      row.querySelector('.hw-text').textContent.split(' ')[0] + (row.hasAttribute('data-leaving') ? ' leaves' : animation.effect.getKeyframes().some(frame => frame.transform && frame.transform !== 'none') ? ' moves' : ' fades'))).sort())
    await draw([[taskTile(todo, jobs, env)]])
    same(await moving(), [], motion + ': the first draw is still')
    const lines = await page.locator('.hw-entry', { hasText: 'Return' }).locator('[data-over]').count()
    check(lines === 2, `${motion}: a drawing over each of two lines, got ${lines}`)
    await page.getByRole('switch').nth(1).click()
    same(await sent(), ['b:true/b'], motion + ': a tick says which row')
    await report(['b'], 1000)
    same(await ids(), ['Water', 'Return', 'Ring', 'Buy'], motion + ': a ticked row stays a moment')
    same(await page.getByRole('switch').nth(1).getAttribute('aria-checked'), 'true', motion + ': and shows its tick')
    await report([], 4000)
    same(await ids(), ['Water', 'Return', 'Ring', 'Buy'], motion + ': taken back, it stays')
    await report(['b'], 1900)
    same(await ids(), ['Water', 'Return', 'Ring', 'Buy'], motion + ': ticked again, it has its time again')
    await page.clock.runFor(200)
    same(await ids(), ['Water', 'Ring', 'Buy'], motion + ': then it leaves')
    same(await moving(), { full: ['Buy moves', 'Return leaves', 'Ring moves'], reduced: ['Buy fades', 'Buy leaves', 'Return leaves', 'Ring fades', 'Ring leaves'], off: [] }[motion], motion + ': how the rows close up')
    same(await page.locator('[data-leaving]').evaluateAll(rows => rows.every(row => row.inert && !row.id)), true, motion + ': leaving rows take no taps')
    await page.waitForFunction(() => !document.querySelector('[data-leaving]') && !document.querySelector('.hw-entry')?.getAnimations().length, undefined, { polling: 50, timeout: 5000 })
    await report(jobs.map(job => job.id), 2100)
    check(await page.getByText('All done').isVisible(), motion + ': an empty list says so')
    await page.close()
  }
  {
    const { page, draw } = await open()
    await draw([[taskTile(chips, shopping)]])
    const box = await page.locator('.hw-list').boundingBox()
    const rows = await page.locator('.hw-entry:not([hidden])').evaluateAll(rows => rows.map(row => row.getBoundingClientRect().toJSON()))
    const more = page.locator('.hw-footer'), foot = await more.boundingBox()
    check(new Set(rows.map(row => row.y)).size > 1 && rows.length < shopping.length, 'chips take several lines and leave out what does not fit')
    same(await more.innerText(), `${shopping.length - rows.length} more`, 'and say how many')
    check([...rows, foot].every(row => row.x >= box.x && row.x + row.width <= box.x + box.width + 1 && row.y + row.height <= box.y + box.height + 1), 'nothing leaves the list')
    if (process.env.LIST_SHOTS) await page.locator('main').screenshot({ path: `${process.env.LIST_SHOTS}/chips.png` })
    // A font that loads after the first draw makes the chips wider and moves some to another line, without a redraw.
    const few = shopping.slice(0, 5), spots = () => page.locator('.hw-entry').evaluateAll(rows => rows.map(row => [row.offsetLeft, row.offsetTop].join()))
    await draw([[taskTile(chips, few)]])
    const first = await spots()
    await page.addStyleTag({ content: '.hw-entry .hw-text { letter-spacing: 2px }' })
    await page.waitForTimeout(100)
    check((await spots()).join() !== first.join(), 'wider chips move')
    await page.evaluate(json => window.draw(json, 'dark'), JSON.stringify([[taskTile(chips, few.map((item, index) => ({ ...item, done: index === 1 })), { theme: 'dark' })]]))
    same(await page.locator('.hw-entry').evaluateAll(rows => rows.flatMap(row => row.getAnimations().flatMap(animation => animation.effect.getKeyframes().flatMap(frame => frame.transform ?? [])))), [], 'a redraw after that starts from where the chips are')
    await page.close()
  }
  {
    // HAK-806: such a row is as wide as the list at every zoom, and its bar reaches both ends.
    const { page, draw } = await open()
    for (const zoom of [1, 1.85]) {
      await draw([[tile(bars, '', items, { width: 312 * zoom, height: 312 * zoom, zoom: 100 * zoom, pitch: 80 * zoom })]])
      const short = await page.locator('.hw-entry:not([hidden])').evaluateAll(rows => rows.map(row => Math.round(row.getBoundingClientRect().width - row.querySelector('.hw-scene').getBoundingClientRect().width)))
      check(short.length > 0 && short.every(gap => gap === 0), `bars reach across their rows at ${zoom * 100}%: short by ${short}`)
    }
    await page.close()
  }
} finally { await browser.close() }
if (failures.length) { console.error(failures.join('\n')); process.exit(1) }
console.log('row buttons and paged lists hold')
