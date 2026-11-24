import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const output = process.env.HAKU_STUDIO_SCREENSHOTS ?? await mkdtemp(join(tmpdir(), 'haku-studio-'))
await mkdir(output, { recursive: true })
const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const executablePath = process.env.HAKU_CHROMIUM ?? (existsSync(macChrome) ? macChrome : undefined)
const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })

async function assertDefaultBorder(locator, side) {
  const { color, expected, width } = await locator.evaluate((element, side) => {
    const probe = document.createElement('span')
    probe.style.color = 'var(--haku-border-default)'
    element.append(probe)
    const expected = getComputedStyle(probe).color
    probe.remove()
    const style = getComputedStyle(element)
    return {
      color: style.getPropertyValue(`border-${side}-color`),
      expected,
      width: style.getPropertyValue(`border-${side}-width`),
    }
  }, side)
  assert.equal(color, expected)
  assert.equal(width, '1px')
}

let browser
try {
  await server.listen()
  const origin = server.resolvedUrls.local[0]
  browser = await chromium.launch({ executablePath })
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    for (const theme of ['dark', 'light']) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
      try {
        await page.goto(new URL('__kit', origin).href)
        await page.getByRole('heading', { name: 'Studio kit' }).waitFor()
        if (theme === 'light') await page.getByRole('button', { name: 'Use light theme' }).click()
        assert.equal(await page.locator('html').getAttribute('data-theme'), theme)
        await page.evaluate(() => document.fonts.ready)
        assert.equal(await page.evaluate(() => document.fonts.check('14px Geist')), true)
        assert.equal(await page.evaluate(() => document.fonts.check('13px "Geist Mono"')), true)
        assert.equal(await page.getByText('Each display belongs to one Space.', { exact: true }).evaluate(element => getComputedStyle(element).fontWeight), '500')
        await page.screenshot({ path: join(output, `kit-${width}-${theme}.png`), fullPage: true })
        const trigger = page.getByRole('button', { name: 'Open dialog' })
        await trigger.click()
        const dialog = page.getByRole('dialog', { name: 'Studio theme' })
        await dialog.waitFor()
        const color = await dialog.evaluate(element => getComputedStyle(element).backgroundColor)
        assert.equal(color, theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(30, 31, 34)')
        await page.screenshot({ path: join(output, `kit-dialog-${width}-${theme}.png`), animations: 'disabled' })
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'hidden' })
        await trigger.evaluate(element => {
          if (document.activeElement !== element) throw new Error('Dialog did not return focus to its trigger.')
        })
        const select = page.getByRole('combobox', { name: 'Select', exact: true })
        await select.evaluate(element => element.scrollIntoView({ block: 'center' }))
        await select.focus()
        await page.keyboard.press('Space')
        const options = page.locator('[data-slot="select-content"]')
        await options.waitFor()
        const anchor = await select.boundingBox()
        const popup = await options.boundingBox()
        const item = await page.getByRole('option', { name: 'Home' }).boundingBox()
        assert.ok(Math.abs(popup.x - anchor.x) <= 1, 'Select popup starts at the trigger edge')
        assert.ok(Math.abs(popup.width - anchor.width) <= 1, 'Select popup matches the trigger width')
        assert.ok(popup.y > anchor.y + anchor.height, 'Select popup clears the trigger below it')
        assert.ok(item.x - popup.x >= 4 && item.y - popup.y >= 4, 'Select items are inset from the popup edges')
        await page.screenshot({ path: join(output, `kit-select-${width}-${theme}.png`), animations: 'disabled' })
        await page.keyboard.press('ArrowDown')
        await page.keyboard.press('Enter')
        await select.getByText('Kitchen', { exact: true }).waitFor()
        await options.waitFor({ state: 'hidden' })
        assert.equal(await select.evaluate(element => document.activeElement === element), true)
        await select.click()
        await options.waitFor()
        await page.keyboard.press('Escape')
        await options.waitFor({ state: 'hidden' })

        await page.getByRole('button', { name: 'Open alert dialog' }).click()
        const alert = page.getByRole('alertdialog', { name: 'Remove Desk clock?' })
        await alert.waitFor()
        await assertDefaultBorder(alert.locator('[data-slot="alert-dialog-footer"]'), 'top')
        await page.screenshot({ path: join(output, `kit-alert-dialog-${width}-${theme}.png`), animations: 'disabled' })
        await alert.getByRole('button', { name: 'Cancel' }).click()
        await alert.waitFor({ state: 'hidden' })
        await page.getByRole('button', { name: 'Open sheet' }).click()
        const sheet = page.getByRole('dialog', { name: 'Display details' })
        await sheet.waitFor()
        await page.locator('[data-slot="sheet-content"]:not([data-starting-style])').waitFor()
        await assertDefaultBorder(sheet, 'left')
        await page.screenshot({ path: join(output, `kit-sheet-${width}-${theme}.png`), animations: 'disabled' })
        await page.keyboard.press('Escape')
        await sheet.waitFor({ state: 'hidden' })

        assert.equal(await page.getByRole('checkbox', { name: 'Mixed' }).getAttribute('aria-checked'), 'mixed')
        await page.getByRole('button', { name: 'Show secret' }).click()
        assert.equal(await page.getByLabel('Secret input').getAttribute('type'), 'text')
        const compositeLink = page.getByRole('textbox', { name: 'Pairing link' })
        await compositeLink.waitFor()
        assert.match(await compositeLink.inputValue(), /#pair=fixture-only$/)
        await page.getByRole('button', { name: 'Copy pairing link' }).click()
        await page.getByText(/Pairing link copied|Copy the selected pairing link manually/).waitFor()
        await page.getByRole('button', { name: 'Actions for Desk clock' }).click()
        await page.getByRole('menuitem', { name: 'View display details' }).waitFor()
      } finally {
        await page.close()
      }
    }
  }
  for (const [width, height] of [[1440, 900], [768, 900], [390, 844]]) {
    for (const theme of ['dark', 'light']) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
      try {
        await page.addInitScript(theme => localStorage.setItem('haku.studio.theme', theme), theme)
        await page.goto(new URL('__kit/shell', origin).href)
        await page.getByRole('heading', { name: 'Displays' }).waitFor()
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: join(output, `shell-${width}-${theme}.png`), animations: 'disabled' })
        if (width < 768) {
          const trigger = page.getByRole('button', { name: 'Open navigation' })
          await trigger.click()
          await page.getByRole('navigation', { name: 'Studio navigation' }).waitFor()
          await page.screenshot({ path: join(output, `shell-drawer-${width}-${theme}.png`), animations: 'disabled' })
          await page.keyboard.press('Escape')
          await page.getByRole('dialog').waitFor({ state: 'hidden' })
          assert.equal(await trigger.evaluate(element => element === document.activeElement), true)
        }
        await page.getByRole('link', { name: 'Editor view' }).click()
        await page.getByRole('button', { name: 'New display. Ask the Owner.' }).focus()
        assert.equal(await page.getByRole('button', { name: 'New display. Ask the Owner.' }).getAttribute('aria-disabled'), 'true')
        assert.equal(await page.getByText('Integrations', { exact: true }).count(), 0)
        await page.screenshot({ path: join(output, `shell-editor-role-${width}-${theme}.png`), animations: 'disabled' })
        await page.getByRole('link', { name: 'Editor top bar' }).click()
        await page.getByRole('heading', { name: 'Kitchen panel' }).waitFor()
        assert.equal(await page.getByRole('navigation', { name: 'Studio navigation' }).count(), 0)
        await page.screenshot({ path: join(output, `shell-editor-layout-${width}-${theme}.png`), animations: 'disabled' })
      } finally {
        await page.close()
      }
    }
  }
  for (const [width, height] of [[1440, 900], [768, 900], [390, 844]]) {
    for (const theme of ['dark', 'light']) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
      try {
        await page.addInitScript(theme => localStorage.setItem('haku.studio.theme', theme), theme)
        await page.goto(new URL('__kit/templates', origin).href)
        await page.getByRole('link', { name: 'Kitchen panel' }).waitFor()
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: join(output, `table-${width}-${theme}.png`), animations: 'disabled' })
        const trigger = page.getByRole('button', { name: 'New display' })
        await trigger.click()
        const dialog = page.getByRole('dialog', { name: 'New display' })
        await dialog.waitFor()
        const bounds = await dialog.boundingBox()
        if (width < 768) assert.ok(Math.abs(bounds.y + bounds.height - height) < 2)
        await page.screenshot({ path: join(output, `template-dialog-${width}-${theme}.png`), animations: 'disabled' })
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'hidden' })
        assert.equal(await trigger.evaluate(element => element === document.activeElement), true)
        await page.getByRole('textbox', { name: 'Search displays' }).fill('xyz')
        await page.getByRole('heading', { name: 'No matching displays' }).waitFor()
        await page.getByRole('button', { name: 'Clear search' }).click()
        await page.getByRole('link', { name: 'Kitchen panel' }).click()
        await page.getByRole('heading', { name: 'Kitchen panel' }).waitFor()
        await page.screenshot({ path: join(output, `detail-${width}-${theme}.png`), animations: 'disabled' })
        await page.getByRole('tab', { name: 'Pages' }).click()
        await page.getByRole('tabpanel', { name: 'Pages' }).waitFor()
        await page.goto(new URL('__kit/templates?state=loading', origin).href)
        await page.getByRole('status').filter({ hasText: 'Loading displays' }).waitFor({ state: 'attached' })
        await page.goto(new URL('__kit/templates?state=empty', origin).href)
        await page.getByRole('heading', { name: 'No displays yet' }).waitFor()
      } finally {
        await page.close()
      }
    }
  }
  console.log(`Studio screenshots: ${output}`)
} finally {
  await browser?.close()
  await server.close()
}
