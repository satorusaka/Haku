import { build } from 'vite'
import fs from 'node:fs'
import { iconCatalog } from '../../../../apps/studio-web/icon-catalog.plugin.ts'
const keys = ['haku.slider','haku.lamp','haku.warmth','haku.fan']
const all = JSON.parse(fs.readFileSync('apps/server/src/v1/modules/widgets/builtins.json')).filter(m => keys.includes(m.key))
const words = new Set((JSON.stringify(all)+fs.readFileSync('packages/renderer-react/visual/slider-mock/entry.jsx','utf8')+fs.readdirSync('packages/renderer-react/src/widgets').filter(f=>/tsx?$/.test(f)).map(f=>fs.readFileSync('packages/renderer-react/src/widgets/'+f,'utf8')).join('')).match(/[a-z][a-z0-9_-]+/g))
const trim = {name:'trim',transform(code,id){ if(!id.includes('haku-icon-catalog')) return; const c = JSON.parse(JSON.parse(code.slice(code.indexOf('(')+1, code.lastIndexOf(')')))); c.icons = Array.isArray(c.icons) ? c.icons.filter(i=>words.has(i.name??i[0])) : Object.fromEntries(Object.entries(c.icons).filter(([k])=>words.has(k))); return 'export default '+JSON.stringify({icons:c.icons,categories:[]}) }}
const id = 'virtual:press-manifests'
const r = await build({ configFile:false, envFile:false, logLevel:'error', define:{'process.env.NODE_ENV':'"production"'},
  plugins:[iconCatalog(),trim,{name:'m',enforce:'pre',resolveId:x=>x===id?'\0m':undefined,load:x=>x==='\0m'?'export default '+JSON.stringify(all):undefined}],
  build:{write:false,cssMinify:false,lib:{entry:'packages/renderer-react/visual/slider-mock/entry.jsx',name:'Sliders',formats:['iife']}} })
const files=[r].flat().flatMap(x=>x.output), out=process.argv[2]; fs.mkdirSync(out,{recursive:true})
fs.writeFileSync(out+'/sliders.js',files.find(f=>f.type==='chunk').code)
fs.writeFileSync(out+'/sliders.css',files.find(f=>f.fileName.endsWith('.css')).source.replace(/@font-face\s*{[^}]*}/g,b=>/Google Sans Flex|Fraunces/.test(b)&&!/italic/.test(b)&&/U\+0000-00FF/i.test(b)?b:''))
fs.writeFileSync(out+'/index.html',`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Slider widget options</title>
<meta name="claude:search" content="Side by side comparison of slider widgets for a smart display. Today's sliders sit beside four redesigns, each at its lowest, middle and highest level. Every tile can be dragged, with level, light and glass buttons at the top.">
<link rel="stylesheet" href="sliders.css"></head><body><div id="root"></div><script src="sliders.js"></script></body></html>`)
for (const f of files) console.log(f.fileName, (f.code||f.source).length)
