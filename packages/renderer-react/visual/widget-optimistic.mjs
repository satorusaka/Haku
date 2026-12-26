// HAK-376.
// Climate's optimistic controls against a slow unit: a tap shows at once, the report lands later, a refusal swings back.
// OPTIMISTIC_SHOTS=dir saves stills (and OPTIMISTIC_VIDEO=1 a video) for review.
import { chromium } from 'playwright'
import { build } from 'vite'
import { readFileSync } from 'node:fs'
const builtins = JSON.parse(readFileSync('apps/server/src/v1/modules/widgets/builtins.json', 'utf8'))
const manifest = builtins.find(item => item.key === 'haku.climate')
const all = ['continuous', 'release'].flatMap(send => ['confirmed', 'optimistic'].map(feedback => ({ send, feedback })))
const discrete = [{ send: 'release', feedback: 'confirmed' }, { send: 'release', feedback: 'optimistic' }]
const actions = ['setPower', 'setTarget', 'setMode', 'setFanMode', 'setSwing', 'setSwingHorizontal']
const resource = { id: 'aircon', label: 'Living Room Aircon', capability: 'climate.control.v1', availability: 'ready', complete: true, minIntervalMs: 500,
  report: { isOn: true, unit: '°C', target: 22.5, min: 16, max: 30, step: 0.5, current: 32.2, mode: 'fan_only', modes: ['off', 'auto', 'fan_only', 'cool', 'dry'],
    fanMode: 'medium', fanModes: ['auto', 'low', 'medium', 'high'], swing: 'off', swingModes: ['off', 'vertical'], swingHorizontal: 'off', swingHorizontalModes: ['off', 'horizontal'] },
  actions, policies: Object.fromEntries(actions.map(a => [a, a === 'setTarget' ? all : discrete])) }
const entry = 'packages/renderer-react/visual/widget-optimistic-entry.mjs'
const result = await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry, name: 'Optimistic', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const dir = process.env.OPTIMISTIC_SHOTS
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const failures = []
const check = (ok, what) => { if (!ok) failures.push(what) }
try {
  const context = await browser.newContext({ viewport: { width: 360, height: 360 }, deviceScaleFactor: 2,
    ...(dir && process.env.OPTIMISTIC_VIDEO ? { recordVideo: { dir, size: { width: 360, height: 360 } } } : {}) })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(String(error)))
  await page.setContent('<!doctype html><html><head></head><body></body></html>')
  await page.addStyleTag({ content: 'html,body{margin:0;background:#c98a80} main{padding:12px}' + files.find(x => x.fileName.endsWith('.css')).source })
  await page.addScriptTag({ content: files.find(x => x.type === 'chunk').code })
  await page.evaluate(json => window.mountTile(json), JSON.stringify({ manifest, footprint: '4x4', resources: { zone: resource }, settings: { label: 'Living Room Aircon' },
    env: { width: 336, height: 336, zoom: 100, now: Date.now(), timeZone: 'Asia/Singapore', locale: 'en-GB', theme: 'light', surface: 'glass', active: true, keyColor: '#c98a80' } }))
  await page.waitForTimeout(600)
  let shot = 0
  const snap = async name => { if (dir) await page.screenshot({ path: `${dir}/${String(++shot).padStart(2, '0')}-${name}.png` }) }
  const target = () => page.getByRole('group', { name: 'Target' }).locator('output').textContent()
  const fan = () => page.getByRole('group', { name: 'Fan mode' }).locator('output').innerText()
  const lit = () => page.locator('[data-action="setMode"][data-emphasis="muted"]').getAttribute('aria-label')
  const says = async word => (await page.locator('article').innerText()).split('\n').map(line => line.trim()).includes(word)
  const power = () => page.getByRole('switch', { name: 'Power' }).first().getAttribute('aria-checked')
  await snap('start')
  // Target: two taps show 23.5 at once and stay there until the unit reports.
  await page.getByRole('button', { name: 'Increase Target' }).click()
  await page.getByRole('button', { name: 'Increase Target' }).click()
  await page.waitForTimeout(120)
  check((await target()).includes('23.5'), `target shows 23.5 at once, got ${await target()}`)
  check(await page.locator('.hw-roll').count() > 0, 'and its digits are still flipping after the second tap (HAK-702)')
  await page.getByRole('button', { name: 'Increase Fan mode' }).click()
  await page.waitForTimeout(120)
  check((await fan()).includes('High'), `fan shows High at once, got ${await fan()}`)
  await page.getByRole('button', { name: 'Cool' }).click()
  await page.waitForTimeout(120)
  check(await lit() === 'Cool', `Cool chip lit at once, got ${await lit()}`)
  check(await says('Cooling') && !await says('Fan'), 'the state line reads Cooling at once')
  await snap('tapped')
  await page.waitForTimeout(1200)
  check((await target()).includes('23.5') && (await fan()).includes('High') && await lit() === 'Cool', 'values hold before the report')
  await snap('waiting')
  await page.waitForTimeout(3000)
  check((await target()).includes('23.5') && (await fan()).includes('High') && await lit() === 'Cool', 'values stay once reported')
  await snap('reported')
  // The More drawer's stepper flips its number the same way (HAK-702), without growing its row.
  await page.getByRole('button', { name: /More/ }).first().click()
  const drawer = page.getByRole('dialog'), number = drawer.locator('.hw-drawer-stepper-value')
  await drawer.waitFor()
  await page.waitForTimeout(500)
  const box = await number.boundingBox()
  for (let tap = 0; tap < 2; tap++) await drawer.getByRole('button', { name: 'Increase Target' }).click()
  const flipping = await number.evaluate(element => ({ digits: element.querySelectorAll('.hw-roll').length, text: element.textContent, moving: element.getAnimations({ subtree: true }).length, height: element.getBoundingClientRect().height }))
  check(flipping.digits > 0 && flipping.moving > 0 && flipping.text === '24.5°', `the drawer's number flips: ${JSON.stringify(flipping)}`)
  check(Math.abs(flipping.height - box.height) < 0.5, `the drawer's number keeps its height: ${box.height}, ${flipping.height}`)
  await snap('drawer-flip')
  await page.waitForTimeout(400)
  check(await number.evaluate(element => element.innerHTML) === '24.5°', "the drawer's number settles")
  await page.keyboard.press('Escape')
  await drawer.waitFor({ state: 'detached' })
  await page.waitForTimeout(4000)
  // A refusal swings back to the reported value.
  await page.evaluate(() => { window.device.fail = true })
  await page.getByRole('button', { name: 'Auto' }).click()
  await page.waitForTimeout(100)
  check(await lit() === 'Auto', `Auto lit at once, got ${await lit()}`)
  await snap('auto-tapped')
  await page.waitForTimeout(700)
  check(await lit() === 'Cool', `refused Auto swings back to Cool, got ${await lit()}`)
  check(!await says('Auto'), 'the state line leaves Auto after the refusal')
  await snap('auto-refused')
  await page.waitForTimeout(800)
  await page.getByRole('switch', { name: 'Power' }).first().click()
  await page.waitForTimeout(100)
  check(await power() === 'false', 'power shows off at once')
  check(await says('Off'), 'the state line reads Off at once')
  check(await page.locator('[data-action="setMode"][data-emphasis="muted"]').count() === 0, 'no mode chip is lit while off, as v2')
  await snap('power-off')
  await page.waitForTimeout(3200)
  const intents = await page.evaluate(() => window.intents.map(i => `${i.action} ${JSON.stringify(i.args)}`))
  console.log(intents.join('\n'))
  await context.close()
  if (errors.length) throw new Error(errors.join('\n'))
} finally { await browser.close() }
if (failures.length) { console.error(failures.join('\n')); process.exit(1) }
console.log('climate optimistic controls hold')
