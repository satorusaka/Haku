// Isolated CSS contract check. Run with node packages/renderer-react/visual/widget-materials.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const styles = name => readFileSync(new URL('../src/widgets/' + name + '.css', import.meta.url),'utf8')
const browser = await chromium.launch({channel: 'chrome'})
try {
  const page = await browser.newPage({viewport:{width:600,height:400},deviceScaleFactor:1.25})
  await page.setContent('<article class="hw" style="--hw-unit:1px;--hw-color:#ffb450;width:152px;height:152px"><button class="hw-control" role="switch" aria-checked="false">Power</button></article>')
  const tile = page.locator('.hw')
  const control = tile.getByRole('switch')
  const sheet = styles('style').replace(/^@import.*$/gm,'')
  const material = styles('materials')
  const apply = css => page.addStyleTag({content:css+'\n'+sheet})
  const inspect = () => tile.evaluate(element => {
    const root = getComputedStyle(element)
    const rim = getComputedStyle(element,'::before')
    const button = getComputedStyle(element.querySelector('button'))
    return {
      radius: root.borderRadius, rimRadius:rim.borderRadius, shape:root.cornerShape,
      rimShape:rim.cornerShape, pointer:rim.pointerEvents, blur:root.backdropFilter,
      background:root.backgroundImage, edge:rim.backgroundImage, shadow:root.boxShadow,
      control:button.backgroundImage, outline:button.outlineStyle,
      height:element.offsetHeight,width:element.offsetWidth
    }
  })
  const set = values => tile.evaluate((el,attrs)=>Object.assign(el.dataset,attrs),values)
  const rounded = await apply(material.replace('@supports (corner-shape: squircle)','@supports (unknown-feature: unsupported)'))
  assert.equal((await inspect()).radius,'16px')
  await rounded.evaluate(el=>el.remove())
  await apply(material)
  const dark = await inspect()
  const squircle = await page.evaluate(()=>CSS.supports('corner-shape','squircle'))
  assert.equal(dark.radius,squircle ? '28px':'16px')
  assert.equal(dark.radius,dark.rimRadius)
  assert.equal(dark.shape,dark.rimShape)
  assert.equal(dark.pointer,'none')
  assert.match(dark.background,/linear-gradient/)
  assert.match(dark.edge,/linear-gradient/)
  assert.match(dark.shadow,/inset/)
  await set({theme:'light'})
  assert.notEqual((await inspect()).background,dark.background)
  await set({theme:'dark',tinted:true})
  assert.notEqual((await inspect()).background,dark.background)
  await set({tinted:false})
  assert.equal((await inspect()).background,dark.background)
  await set({shape:'capsule'})
  assert.equal((await inspect()).radius,'9999px')
  await control.evaluate(el=>el.setAttribute('aria-checked','true'))
  assert.match((await inspect()).control,/linear-gradient/)
  await page.keyboard.press('Tab')
  assert.equal((await inspect()).outline,'solid')
  await control.click({trial:true})
  await set({shape:'standard',theme:'light',surface:'glass'})
  assert.match((await inspect()).blur,/blur/)
  await set({quiet:true})
  const reduced = await inspect()
  assert.equal(reduced.blur,'none')
  assert.equal(reduced.radius,dark.radius)
  assert.deepEqual([reduced.width,reduced.height],[152,152])
  // A lit tile keeps its lit fill in Low power: the quiet glass scrim must not win over it, in either theme.
  for (const theme of ['dark','light']) {
    await set({theme,lit:'on',quiet:false})
    const lit = (await inspect()).background
    await set({quiet:true})
    assert.equal((await inspect()).background,lit,`${theme} glass lit tile keeps its fill in Low power`)
    await set({lit:'off'})
    const scrim = (await inspect()).background
    assert.notEqual(scrim,lit)
    await set({quiet:false})
    assert.notEqual((await inspect()).background,scrim,`${theme} glass tile takes the dense scrim in Low power`)
  }
  await tile.evaluate(el=>{ delete el.dataset.lit })
  await set({theme:'light',quiet:false})
  await page.emulateMedia({reducedMotion:'reduce'})
  assert.equal((await inspect()).blur,'none')
  await tile.evaluate(el=>el.style.setProperty('--hw-unit','0.75px'))
  assert.equal((await inspect()).radius,squircle ? '21px':'12px')
  console.log('materials · rounded fallback, corner scaling, rim, switch, tint, glass and reduced modes passed')
} finally {
  await browser.close()
}
