// Draws the pictures that links to the site show in chats and on social media, and saves them to public/share.
// Start `npm run dev` first.
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const folder = new URL('../public/share/', import.meta.url)
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch()
await Promise.all(
  ['home', 'widgets', 'extensions'].map(async cover => {
    // Without motion, a long song title stays at its start.
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' })
    await page.goto('http://127.0.0.1:5178/share.html?cover=' + cover, { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(3000)
    await page.screenshot({ path: fileURLToPath(new URL(cover + '.jpg', folder)), type: 'jpeg', quality: 90 })
  }),
)
await browser.close()
