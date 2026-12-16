import { chromium } from 'playwright'
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const out = '/mnt/project-files/screenshots/v3-studio'
for (const theme of ['dark', 'light']) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: theme })
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto('http://127.0.0.1:5391/studio/__editor')
  await page.waitForTimeout(2500)
  await page.screenshot({ path: `${out}/canvas-${theme}.png` })
  const add = page.getByRole('button', { name: /Add widget/i }).first()
  if (await add.count()) {
    await add.click(); await page.waitForTimeout(2000)
    await page.screenshot({ path: `${out}/picker-${theme}.png` })
  }
  console.log(theme, errors.slice(0, 8))
  await page.close()
}
await browser.close()
