import { chromium } from 'playwright'
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark' })
await page.goto('http://127.0.0.1:5391/studio/__editor')
await page.waitForTimeout(2000)
await page.getByRole('button', { name: /Add widget/i }).first().click()
await page.waitForTimeout(1500)
for (const name of ['Time & date', 'Controls']) {
  await page.getByText(name, { exact: true }).first().click()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `/mnt/project-files/screenshots/v3-studio/picker-${name.startsWith('Time') ? 'time' : 'controls'}.png` })
}
await browser.close()
