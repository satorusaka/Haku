// Builds the trial page into a folder: node dev/todo/build.mjs <out> <photo>
import { build } from 'vite'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
const [out, photo] = process.argv.slice(2)
await build({ configFile: false, envFile: false, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' }, base: './',
  build: { outDir: out, emptyOutDir: true, assetsInlineLimit: 0, rolldownOptions: { input: 'dev/todo/page.jsx', external: [/img\/hills/], output: { entryFileNames: 'page.js', assetFileNames: '[name][extname]' } } } })
mkdirSync(out + '/img', { recursive: true })
copyFileSync(photo, out + '/img/hills.jpg')
writeFileSync(out + '/index.html', '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Haku to-do widgets, made with the SDK</title><meta name="claude:search" content="A live try-out of three to-do list widget designs for a smart display: a handwritten list where ticking a task draws a line through it, shopping pills that fill and close up, and a full-screen page over a mountain photo. Tap tasks to tick them off; switch between dark and light, full and reduced motion."><link rel="stylesheet" href="page.css"></head><body><div id="root"></div><script type="module" src="page.js"></script></body></html>\n')
