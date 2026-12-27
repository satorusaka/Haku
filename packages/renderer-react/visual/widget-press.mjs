// HAK-783. Presses in a real browser: what moves and what only shades under a held pointer, on the built-in widgets, at
// each motion level, that it all comes back, and that no text can be selected. PRESS_SHOTS=dir saves the held tiles.
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { build } from 'vite'
import { previewData, standardRegistry } from '../../contracts/src/widgets/index.ts'
import { iconCatalog } from '../../../apps/studio-web/icon-catalog.plugin.ts'

const builtins = JSON.parse(readFileSync('apps/server/src/v1/modules/widgets/builtins.json', 'utf8'))
const policies = ['confirmed', 'optimistic'].flatMap(feedback => ['release', 'continuous'].map(send => ({ send, feedback })))
const tile = (key, footprint, env, change = {}) => {
  const manifest = builtins.find(item => item.key === key), data = previewData(manifest, footprint, standardRegistry)
  const resources = Object.fromEntries(Object.entries(manifest.inputs).map(([alias, input]) => {
    const report = { ...data.reports[alias], ...change }, actions = Object.keys(standardRegistry[input.capability].actions ?? {})
    return [alias, { id: alias, label: manifest.title, capability: input.capability, availability: 'ready', complete: true, minIntervalMs: 0, report, actions,
      policies: Object.fromEntries(actions.map(name => [name, policies])), ...(report.entries ? { entryActions: Object.fromEntries(report.entries.map(({ entry }) => [entry.key, actions])) } : {}) }]
  }))
  const [columns, high] = footprint.split('x').map(Number)
  return { caption: key, manifest, footprint, settings: data.settings, resources,
    env: { width: columns * 80 - 8, height: high * 80 - 8, zoom: 100, pitch: 80, now: data.now, timeZone: data.timeZone, locale: 'en-GB', surface: 'solid', active: true, keyColor: '#54d8f4', ...env } }
}
/** Each control to hold, and what it should do at full motion: the tile's scale, its content's scale and opacity. */
const cases = [
  ['Button', 'haku.button', '2x2', {}, '.hw-control', { tile: .97, content: 1, opacity: 1, shade: 1 }],
  ['Button pill', 'haku.button', '2x1', {}, '.hw-control', { tile: .97, shadow: .97, content: 1, opacity: 1, shade: 1 }],
  ['Switch', 'haku.switch', '2x2', {}, '.hw-control', { tile: .97, content: 1, opacity: 1, shade: 1 }],
  ['Icon switch', 'haku.icon-switch', '1x1', {}, '.hw-control', { tile: .97, shadow: .97, content: 1, opacity: 1, shade: 1 }],
  ['Garage door', 'haku.garage', '2x2', { state: 'closed' }, '.hw-control', { tile: .97, content: 1, opacity: 1, shade: 1 }],
  ['Slider', 'haku.slider', '4x1', {}, '.hw-control', { tile: 1, content: 1, opacity: 1, shade: 1 }],
  ['Play', 'haku.media', '4x2', {}, '[aria-label="Pause"]', { tile: 1, content: .92, opacity: .75 }],
  ['Cover button', 'haku.cover', '4x1', {}, '[aria-label="Open"]', { tile: 1, button: .98, content: 1, opacity: 1 }],
  ['To-do row', 'haku.to-do', '4x2', {}, '.hw-entry .hw-control', { tile: 1, content: 1, opacity: .6 }],
]
const result = await build({ configFile: false, envFile: false, logLevel: 'error', plugins: [iconCatalog()], define: { 'process.env.NODE_ENV': '"production"' },
  build: { write: false, lib: { entry: 'packages/renderer-react/visual/widget-buttons-entry.mjs', name: 'Press', formats: ['iife'] } } })
const files = [result].flat().flatMap(item => item.output)
const css = files.find(file => file.fileName.endsWith('.css')).source, js = files.find(file => file.type === 'chunk').code
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const failures = []
const near = (value, wanted, what) => { if (Math.abs(value - wanted) > .001) failures.push(`${what}: ${value}, not ${wanted}`) }
const read = control => control.evaluate(node => {
  const scaleOf = element => new DOMMatrix(getComputedStyle(element).transform).a
  const hw = node.closest('.hw'), shadow = hw.previousElementSibling, tileScale = element => Number(getComputedStyle(element).scale.replace('none', '1'))
  return { tile: tileScale(hw), shadow: shadow?.matches('.hw-capsule-shadow') ? tileScale(shadow) : undefined, button: scaleOf(node),
    content: scaleOf(node.lastElementChild), opacity: Number(getComputedStyle(node.lastElementChild).opacity), shade: Number(getComputedStyle(node, '::before').opacity) }
})
try {
  await Promise.all([['full', 'dark', {}], ['full', 'light', {}], ['reduced', 'dark', { reducedMotion: true }], ['off', 'dark', { lowPower: true }]].map(async ([level, theme, env]) => {
    const page = await browser.newPage({ viewport: { width: 760, height: 1100 }, deviceScaleFactor: 2 })
    page.on('pageerror', error => failures.push(String(error)))
    await page.setContent('<!doctype html><html><head></head><body></body></html>')
    await page.addStyleTag({ content: css + 'body{margin:0;background:#0b0c0e;color:#999}html[data-theme=light] body{background:#e6e6e8}main{padding:24px;display:grid;grid-template-columns:repeat(2,312px);gap:20px}section{display:contents}figure{margin:0}figcaption{user-select:none}' })
    await page.addScriptTag({ content: js })
    const board = on => JSON.stringify({ rows: [cases.map(([, key, footprint, change]) => tile(key, footprint, { theme, ...env }, key.endsWith('switch') ? { isOn: on } : change))] })
    await page.evaluate(([json, theme]) => window.mount(json, theme), [board(true), theme])
    await page.waitForTimeout(500)
    // Widget text can't be selected, by select all or by a drag across a name.
    const selected = () => page.evaluate(() => { const text = getSelection().toString().trim(); getSelection().removeAllRanges(); return text })
    const named = await page.locator('figure').nth(2).locator('.hw-text').first().boundingBox()
    await page.keyboard.press('Control+A')
    const all = await selected()
    await page.mouse.move(named.x + 1, named.y + named.height / 2)
    await page.mouse.down()
    await page.mouse.move(named.x + named.width, named.y + named.height / 2, { steps: 5 })
    await page.mouse.move(1, 1)
    await page.mouse.up()
    const dragged = await selected()
    if (all || dragged) failures.push(`${level} ${theme}: text can be selected: ${all || dragged}`)
    await page.waitForTimeout(250)
    for (const [index, [name, , , , selector, wanted]] of cases.entries()) {
      const at = `${level} ${theme}, ${name}`, control = page.locator('figure').nth(index).locator(selector).first()
      const rest = await read(control), box = await control.boundingBox()
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.down()
      await page.waitForTimeout(200)
      const held = await read(control)
      if (process.env.PRESS_SHOTS) await page.locator('figure').nth(index).screenshot({ path: `${process.env.PRESS_SHOTS}/${level}-${theme}-${name.replaceAll(' ', '-')}.png` })
      for (const [part, value] of Object.entries(wanted)) near(held[part], level === 'full' || ['opacity', 'shade'].includes(part) ? value : 1, `${at}, held ${part}`)
      // Let go off the control, so nothing is sent and the tile keeps its state.
      // First within the tile, which also calls off its long press.
      await page.mouse.move(box.x + box.width / 2 + 10, box.y + box.height / 2)
      await page.mouse.move(1, 1)
      await page.mouse.up()
      await page.waitForTimeout(350)
      const back = await read(control)
      for (const part of Object.keys(rest)) if (rest[part] !== undefined) near(back[part], rest[part], `${at}, ${part} after`)
    }
    // On and off: the surface and its glow glide, no step so big that it reads as a jump, and the ink turns within the way.
    const lit = page.locator('figure').nth(2).locator('.hw')
    for (const way of ['off', 'on']) {
      const steps = await lit.evaluate(async (hw, [json, theme]) => {
        void window.mount(json, theme)
        const moving = () => hw.getAnimations().filter(animation => animation.transitionProperty)
        for (let frame = 0; frame < 6 && !moving().length; frame++) await new Promise(requestAnimationFrame)
        const animations = moving()
        const chip = [...document.querySelectorAll('.hw-disc[data-lit]')].some(disc => disc.getAnimations().some(animation => animation.transitionProperty === 'background-color'))
        for (const animation of animations) animation.pause()
        const sample = () => { const { satin, shadow } = { satin: getComputedStyle(hw).getPropertyValue('--hw-satin-top'), shadow: getComputedStyle(hw).boxShadow }
          const canvas = document.createElement('canvas').getContext('2d'); canvas.fillStyle = satin; canvas.fillRect(0, 0, 1, 1)
          return { green: canvas.getImageData(0, 0, 1, 1).data[1], shadow } }
        const samples = []
        for (let time = 0; time <= 340; time += 1000 / 60) { for (const animation of animations) animation.currentTime = time; samples.push(sample()) }
        // The ink has turned by 160 ms: whatever still has a colour of its own to change would trail behind it.
        await new Promise(requestAnimationFrame)
        const trailing = hw.getAnimations({ subtree: true }).filter(animation => animation.transitionProperty === 'color').length
        for (const animation of animations) animation.finish()
        return { chip, trailing, names: animations.map(animation => animation.transitionProperty), samples }
      }, [board(way === 'on'), theme])
      if (level === 'off') { if (steps.names.length) failures.push(`Low power, ${way}: still moves ${steps.names}`); continue }
      if (!steps.chip) failures.push(`${level} ${theme}, ${way}: the chip jumps`)
      if (steps.trailing) failures.push(`${level} ${theme}, ${way}: ${steps.trailing} inks trail behind the tile's`)
      const greens = steps.samples.map(sample => sample.green), whole = Math.abs(greens.at(-1) - greens[0])
      const largest = Math.max(...greens.slice(1).map((green, index) => Math.abs(green - greens[index])))
      if (!(whole > 0 && largest / whole < .2)) failures.push(`${level} ${theme}, ${way}: a frame takes ${largest} of ${whole}`)
      if (level === 'full' && new Set(steps.samples.map(sample => sample.shadow)).size < 10) failures.push(`${level} ${theme}, ${way}: the glow jumps`)
      await page.waitForTimeout(250)
    }
    await page.close()
  }))
} finally { await browser.close() }
if (failures.length) { console.error(failures.join('\n')); process.exit(1) }
console.log('presses hold')
