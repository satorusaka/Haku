// Draws the pictures on the documentation's home page from the website's: the display at the top and its background,
// in both themes, and the logos of services. Start `npm run dev` first.
import { mkdirSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import sharp from 'sharp'

const pictures = new URL('../../docs/public/home/', import.meta.url)
const logos = new URL('../public/logos/', import.meta.url)
const save = (name: string) => fileURLToPath(new URL(name + '.webp', pictures))
mkdirSync(new URL('logos/', pictures), { recursive: true })

const browser = await chromium.launch()
// Without motion, a long song title stays at its start.
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2, reducedMotion: 'reduce' })
await page.goto('http://127.0.0.1:5178/')
await page.evaluate(() => document.fonts.ready)
await page.addStyleTag({ content: '.nav { visibility: hidden } .stage .screen { border-radius: 0; clip-path: none }' })
const screen = page.locator('.stage .screen')
const widgets = page.locator('.stage .hd-grid')
const show = (shown: boolean) => widgets.evaluateAll((all, shown) => all.forEach(one => ((one as HTMLElement).style.visibility = shown ? '' : 'hidden')), shown)

for (const theme of ['dark', 'light']) {
  if (theme === 'light') await page.getByRole('button', { name: 'Light', exact: true }).first().click()
  await page.waitForTimeout(6000)
  await sharp(await screen.screenshot()).resize(1600).webp({ quality: 86 }).toFile(save('display-' + theme))
  await show(false)
  await sharp(await screen.screenshot()).resize(640, 400, { fit: 'fill' }).blur(6).webp({ quality: 80 }).toFile(save('light-' + theme))
  await show(true)
}
await browser.close()

// The home page doesn't show these two.
for (const file of readdirSync(logos).filter(name => !['kuma.png', 'sgbus.png'].includes(name))) {
  await sharp(fileURLToPath(new URL(file, logos))).resize(96).webp({ quality: 90 }).toFile(save('logos/' + file.replace('.png', '')))
}
