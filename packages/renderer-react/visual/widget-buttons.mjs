// HAK-602. The default buttons in a real browser: the second tap, busy and disabled, then boards of the set and of the
// built-in widgets that use it. BUTTON_SHOTS=dir saves the boards; without it only the checks run.
import { chromium } from 'playwright'
import { build } from 'vite'
import { button, frame, input, modify, stack, text, widget } from '../../sdk/src/widgets/index.ts'
import { iconCatalog } from '../../../apps/studio-web/icon-catalog.plugin.ts'
import { validateManifest } from '../../contracts/src/widgets/index.ts'
import blind from '../../../examples/widgets/blind.ts'
import coverWidget from '../../../examples/widgets/cover.ts'
import garage from '../../../examples/widgets/garage.ts'

const cover = input('cover', 'cover.position.v1')
const palette = { good: { light: '#1f9d55', dark: '#4cd97b' }, warn: { light: '#b86e00', dark: '#f5b83d' } }
const make = (key, footprint, root) => {
  const manifest = widget('visual.' + key, '1.0.0', 'Buttons', [cover], { [footprint]: root }, {}, palette)
  const issues = validateManifest(manifest)
  if (issues.length) throw new Error(JSON.stringify(issues))
  return [manifest, footprint]
}
const press = (label, glyph, options = {}) => button(undefined, cover.action('stop'), { label, shape: 'pill', ...(glyph ? { icon: glyph } : {}), ...options })
const across = (gap, ...children) => stack({ axis: 'horizontal', align: 'center', gap }, ...children)
const cell = (width, child) => modify(stack({ axis: 'horizontal', align: 'center', justify: 'start', fill: true }, child), frame({ width }))
const rows = (gap, ...children) => stack({ axis: 'vertical', align: 'stretch', gap, fill: true }, ...children)
const looks = [['Update all', 'download', 'accent'], ['Restart', 'restart_alt', 'regular'], ['Details', 'info', 'quiet'], ['Stop', 'stop', 'danger']]
const moving = [{ field: cover.field('state'), equals: 'opening' }]
const set = make('set', '8x3', rows(8, ...looks.map(([label, glyph, look]) => across(0,
  cell(130, press(label, glyph, { look })), cell(112, press(label, undefined, { look })), cell(114, press(label, glyph, { look, size: 'small' })),
  cell(98, press(label, undefined, { look, size: 'small' })), cell(60, press(label, glyph, { look, shape: 'round' })), cell(44, press(label, glyph, { look, shape: 'round', size: 'small' }))))))
const states = make('states', '8x3', rows(16, ...looks.map(([label, glyph, look]) => across(0,
  cell(140, press(label, glyph, { look })), cell(140, press(label, glyph, { look, busy: moving })), cell(140, press(label, undefined, { look, busy: moving })), cell(140, press(label, glyph, { look, disabled: moving }))))))
const colours = make('colours', '4x1', across(8, press('Start', 'play_arrow', { look: 'accent', color: 'good' }), press('Snooze', 'snooze', { look: 'accent', color: 'warn' }), press('Skip')))
const trio = make('trio', '4x1', across(8, press('Open', 'arrow_upward', { look: 'accent' }), press('Pause', 'pause'), press('Stop', 'stop', { look: 'danger' })))
const actions = make('actions', '4x2', rows(20, across(20,
  button(undefined, cover.action('stop'), { label: 'Stop', shape: 'round', look: 'danger', icon: 'stop', filled: true, confirm: true }),
  button(undefined, cover.action('open'), { label: 'Open', shape: 'pill', look: 'accent', icon: 'arrow_upward' }),
  button(undefined, cover.action('close'), { label: 'Close', shape: 'pill', busy: moving }),
  button(undefined, cover.action('close'), { label: 'Later', shape: 'pill', disabled: moving })), text('Nothing here', 'label')))

const report = (state, position, deviceClass) => ({ cover: { id: 'cover', label: 'Cover', capability: 'cover.position.v1', availability: 'ready', complete: true, minIntervalMs: 0, actions: ['open', 'close', 'stop', 'setPosition'],
  policies: Object.fromEntries(['open', 'close', 'stop', 'setPosition'].map(name => [name, [{ send: 'release', feedback: 'confirmed' }]])),
  report: { state, position, since: null, deviceClass, supports: { open: true, close: true, stop: true, position: position !== null } } } })
const tile = ([manifest, footprint], caption, { state = 'opening', position = 40, deviceClass = 'blind', settings = {}, env = {}, backdrop } = {}) => {
  const [columns, high] = footprint.split('x').map(Number)
  return { caption, manifest, footprint, settings, backdrop, resources: report(state, position, deviceClass),
    env: { width: columns * 80 - 8, height: high * 80 - 8, zoom: 100, pitch: 80, now: Date.now(), timeZone: 'Asia/Singapore', locale: 'en-GB', surface: 'solid', active: true, keyColor: '#28c697', ...env } }
}
const glass = { backdrop: 'linear-gradient(120deg,#d98f5c,#7a4f8f 55%,#2c5f8a)', env: { surface: 'glass' } }
const boards = {
  set: [[tile(set, 'Every look and size')], [tile(states, 'Ready, busy, busy without an icon, disabled')],
    [tile(trio, 'Key colour'), tile(colours, 'Palette colours')], [tile(trio, 'Tinted', { env: { tinted: true } }), tile(trio, 'Glass', glass)]],
  builtins: [
    [tile([coverWidget, '4x1'], 'Cover', { state: 'open', position: 60, settings: { label: 'Patio awning' } }), tile([coverWidget, '4x1'], 'Cover, opening', { settings: { label: 'Patio awning' } })],
    [tile([garage, '4x1'], 'Garage door', { state: 'closed', position: null, settings: { label: 'Garage' } }), tile([garage, '4x1'], 'Garage door, open', { state: 'open', position: null, settings: { label: 'Garage' } })],
    [tile([garage, '4x1'], 'Garage door, opening', { position: 40, settings: { label: 'Garage' } }), tile([garage, '2x2'], 'Garage door, opening', { position: 40, settings: { label: 'Garage' } }), tile([garage, '2x2'], 'No position reported', { position: null, settings: { label: 'Garage' } })],
    [tile([coverWidget, '2x2'], 'Cover', { state: 'open', position: 60, settings: { label: 'Patio awning' } }), tile([coverWidget, '2x2'], 'Cover, opening', { settings: { label: 'Patio awning' } }),
      tile([blind, '2x2'], 'Blind', { state: 'open', position: 60, settings: { label: 'Living room blind' } }), tile([blind, '2x2'], 'Blind, opening', { settings: { label: 'Living room blind' } })],
  ],
}

const result = await build({ configFile: false, envFile: false, logLevel: 'error', plugins: [iconCatalog()], define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry: 'packages/renderer-react/visual/widget-buttons-entry.mjs', name: 'Buttons', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const css = files.find(file => file.fileName.endsWith('.css')).source, js = files.find(file => file.type === 'chunk').code
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const failures = []
const check = (ok, what) => { if (!ok) failures.push(what) }
async function open(theme, board) {
  const page = await browser.newPage({ viewport: { width: 760, height: 900 }, deviceScaleFactor: 2 })
  page.on('pageerror', error => failures.push(String(error)))
  await page.setContent('<!doctype html><html><head></head><body></body></html>')
  await page.addStyleTag({ content: css + 'html,body{margin:0;background:#101113;color:#9a9ba1;font:12px system-ui}html[data-theme=light],html[data-theme=light] body{background:#e8e8eb;color:#55565c}main{padding:24px;display:inline-block}section{display:flex;gap:20px;margin-bottom:22px;align-items:flex-start}figure{margin:0}figcaption{margin-top:8px}' })
  await page.addScriptTag({ content: js })
  const rows = board.map(row => row.map(item => ({ ...item, env: { ...item.env, theme } })))
  await page.evaluate(([json, theme]) => window.mount(json, theme), [JSON.stringify({ rows }), theme])
  await page.waitForTimeout(500)
  return page
}
try {
  const page = await open('dark', [[tile(actions, 'Second tap')]])
  const stop = page.getByRole('button', { name: 'Stop' }), notice = page.locator('.hw-notice')
  const sent = () => page.evaluate(() => window.intents.splice(0))
  // Two taps in one go, however slow the machine is.
  await stop.evaluate(node => { node.click(); node.click() })
  check((await sent()).length === 0, 'neither a first tap nor a double tap sends anything')
  check(await stop.getAttribute('data-confirming') === 'true' && await notice.innerText() === 'Tap again to stop', 'the first tap lights the button and says so')
  const [box, note] = [await stop.boundingBox(), await notice.boundingBox()]
  check(note.y >= box.y + box.height && note.y < box.y + box.height + 16, 'the note sits under the button')
  await page.waitForTimeout(300)
  if (process.env.BUTTON_SHOTS) await page.screenshot({ path: process.env.BUTTON_SHOTS + '/second-tap.png', clip: { x: 0, y: 0, width: 370, height: 240 } })
  await page.waitForTimeout(400)
  await stop.click()
  check((await sent()).join() === 'stop', 'the second tap sends the command')
  check(await notice.count() === 0 && await stop.getAttribute('data-confirming') === null, 'and the note goes')
  check(await stop.getAttribute('aria-busy') === 'true', 'the button is busy while the command is on its way')
  await page.waitForTimeout(700)
  check(await stop.getAttribute('aria-busy') === 'false', 'and ready again after it')
  await stop.click()
  await page.getByText('Nothing here').click()
  check(await stop.getAttribute('data-confirming') === null && await notice.count() === 0, 'a tap elsewhere puts it back')
  await stop.click()
  await page.waitForTimeout(4200)
  check(await stop.getAttribute('data-confirming') === null && await notice.count() === 0, 'so does waiting 4 s')
  await stop.focus()
  await page.keyboard.down('Enter')
  for (let i = 0; i < 12; i++) { await page.waitForTimeout(50); await page.keyboard.down('Enter') }
  await page.keyboard.up('Enter')
  check((await sent()).length === 0, 'holding Enter does not confirm')
  await page.getByRole('button', { name: 'Open' }).click()
  check((await sent()).join() === 'open', 'a button without confirm acts at once')
  await page.getByRole('button', { name: 'Close' }).click({ force: true })
  await page.getByRole('button', { name: 'Later' }).click({ force: true })
  check((await sent()).length === 0, 'busy and disabled buttons send nothing')
  await page.close()
  for (const theme of ['dark', 'light']) for (const [name, board] of Object.entries(boards)) {
    const page = await open(theme, board)
    // Small buttons keep the 44 px target: a tap 7 px outside the drawn button still lands on it.
    if (name === 'set') check(await page.evaluate(() => [...document.querySelectorAll('.hw-control[data-size=small]')].every(node => {
      const at = getComputedStyle(node, '::before')
      return parseFloat(at.height) >= 44 && parseFloat(at.width) >= 44
    })), 'small buttons keep a 44 px target')
    if (process.env.BUTTON_SHOTS) await page.locator('main').screenshot({ path: `${process.env.BUTTON_SHOTS}/${name}-${theme}.png` })
    await page.close()
  }
} finally { await browser.close() }
if (failures.length) { console.error(failures.join('\n')); process.exit(1) }
console.log('default buttons hold')
