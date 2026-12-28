import { useMemo, useRef, useState } from 'react'
import { Calendar03Icon, News01Icon, PuzzleIcon, SunCloud01Icon } from '@hugeicons/core-free-icons'
import { Choices, LookBar } from './choices'
import { Back, Footer, Icon, Nav, docs } from './frame'
import { faces, guides, subjects } from './extension-lists'
import { useExtensions, useWidgetsOf, type Extension } from './extensions'
import { Near, Thumb, Wall, isPage, sizeOf, titleOf, toFirst } from './gallery'
import { defaultLook, nameOf, sizesOf, useBox } from './haku'
import { ButtonLink, Search } from './ui'

const icons: Record<string, typeof SunCloud01Icon> = { 'open-meteo': SunCloud01Icon, 'calendar-links': Calendar03Icon, feeds: News01Icon }
const withoutNote = (e: Extension) => e.title.replace(' (unofficial)', '')
const listed = subjects.flatMap(([, slugs]) => slugs)

function Logo({ extension, size = 28 }: { extension: Extension; size?: number }) {
  return extension.logo ? <img src={extension.logo} width={size} height={size} alt="" /> : <span className="logo-icon" style={{ width: size, height: size }}><Icon icon={icons[extension.slug] ?? PuzzleIcon} size={size * 0.72} /></span>
}
/** An extension's widgets, the one that stands for it first, at a size two rows high where they have one. */
function stripOf(slug: string, keys: string[]) {
  const all = keys.map(nameOf).filter(w => !isPage(w)),
    face = all.includes(faces[slug]!) ? faces[slug]! : all[0]
  return all.sort((a, b) => Number(b === face) - Number(a === face)).map(w => {
    const two = sizesOf(w).filter(([, rows]) => rows === 2),
      size = two.find(([cols]) => cols === 4) ?? two[0]
    return { w, size: size ? ([size[0], size[1]] as [number, number]) : sizeOf(w) }
  })
}
function Shots({ extension, height }: { extension: Extension; height: number }) {
  const keys = useWidgetsOf(extension)
  const items = useMemo(() => (keys ? stripOf(extension.slug, keys) : []), [extension.slug, keys])
  if (keys === null) return <p className="ext-none">No previews yet</p>
  return (
    <div className="ext-shots">
      {items.map(({ w, size }) => (
        <Thumb key={w} w={w} id={'row.' + w} size={size} look={defaultLook} width={((size[0] * 80 - 8) / (size[1] * 80 - 8)) * height} live={false} />
      ))}
    </div>
  )
}
function Strip({ extension }: { extension: Extension }) {
  const [ref, width] = useBox<HTMLDivElement>()
  const height = width > 560 ? 168 : 132
  return (
    <div className="ext-strip" ref={ref}>
      {width > 0 && <div inert><Near height={height}><Shots extension={extension} height={height} /></Near></div>}
    </div>
  )
}
function Row({ extension: e }: { extension: Extension }) {
  const own = e.widgets
  return (
    <li className="ext-row">
      <div className="ext-about">
        <Logo extension={e} size={48} />
        <div>
          <h3><a href={'/extensions/' + e.slug}>{withoutNote(e)}</a></h3>
          <p>{e.description}</p>
        </div>
        <span className="ext-facts">{[e.group, own ? own + (own === 1 ? ' widget' : ' widgets') : 'For Haku’s own widgets', e.version].join(' · ')}</span>
      </div>
      <Strip extension={e} />
    </li>
  )
}
const steps = [
  ['Start', 'npx haku-sdk init haku-air-quality', 'Begin with a working example.'],
  ['Try it', 'npx haku dev --server https://your-haku', 'Every save shows up on your own display.'],
  ['Share it', 'npx haku build', 'Publish it on GitHub, then list it in the Community catalog.'],
] as const
type Source = 'all' | 'Built in' | 'Official' | 'Community'
export function ExtensionsPage() {
  const [find, setFind] = useState(''), [source, setSource] = useState<Source>('all'), finder = useRef<HTMLDivElement>(null)
  const asked = find.trim().toLowerCase()
  const extensions = useExtensions()
  const shown = (e: Extension, subject: string) =>
    (source === 'all' || e.group === source) && (!asked || `${e.title} ${e.description} ${subject}`.toLowerCase().includes(asked))
  const arranged: [string, Extension[]][] = [
    ...subjects.map(([name, slugs]): [string, Extension[]] => [name, slugs.flatMap(slug => extensions.find(e => e.slug === slug) ?? [])]),
    ['More', extensions.filter(e => !listed.includes(e.slug))],
  ]
  const groups = arranged.map(([name, all]) => ({ name, items: all.filter(e => shown(e, name)) })).filter(group => group.items.length)
  return (
    <>
      <Nav />
      <main className="page w" id="top">
        <header className="page-head"><h1>Extensions</h1><ButtonLink variant="outline" size="lg" href="#own">Write your own</ButtonLink></header>
        <div className="finder" ref={finder}>
          <Search label="Search extensions" value={find} onChange={value => { setFind(value); toFirst(finder.current) }} />
        </div>
        <div className="sources">
          <Choices label="Source" value={source} options={[['all', 'All'], ['Built in', 'Built in'], ['Official', 'Official'], ['Community', 'Community']]} onChange={setSource} />
        </div>
        {groups.map(({ name, items }) => (
          <section className="group" key={name} id={name.toLowerCase().replaceAll(' ', '-')}>
            <h2>{name} <span>{items.length}</span></h2>
            <ul className="ext-rows">{items.map(e => <Row key={e.slug} extension={e} />)}</ul>
          </section>
        ))}
        {!groups.length && <p className="nothing">{asked ? `No extensions match “${find}”.` : 'Nothing here yet.'}</p>}
        <section className="own" id="own">
          <div className="own-head">
            <div>
              <h2>Write your own</h2>
              <p>Widgets and integrations in TypeScript, from your own GitHub repository.</p>
            </div>
            <div className="x-acts">
              <ButtonLink variant="jade" size="lg" href={docs + '/docs/extend/make-an-extension'}>Read the guide</ButtonLink>
              <ButtonLink variant="outline" size="lg" href="/#own">See the code</ButtonLink>
            </div>
          </div>
          <ol>
            {steps.map(([name, command, text]) => (
              <li key={name}>
                <h3>{name}</h3>
                <p>{text}</p>
                <code>{command}</code>
              </li>
            ))}
          </ol>
        </section>
      </main>
      <Footer />
    </>
  )
}

/** `from` is what the page came with. The catalog can have a newer release by now. */
export function ExtensionPage({ from }: { from: Extension }) {
  const e = useExtensions([from]).find(({ slug }) => slug === from.slug) ?? from
  const [look, setLook] = useState(defaultLook)
  const keys = useWidgetsOf(e)
  const items = useMemo(() => (keys ?? []).map(nameOf).filter(w => !isPage(w)).map(w => ({ w, name: titleOf(w), href: keys!.includes('haku.' + w) ? '/widgets/' + w : undefined })), [keys])
  return (
    <>
      <Nav />
      <main className="page w" id="top">
        <Back href="/extensions">Extensions</Back>
        <header className="ext-head">
          <Logo extension={e} size={56} />
          <div><h1>{e.title}</h1><p>{e.description}</p></div>
          <div className="x-acts">{listed.includes(e.slug) && <ButtonLink variant="jade" href={docs + '/docs/use/integrations/' + (guides[e.slug] ?? e.slug)}>Setup guide</ButtonLink>}<ButtonLink variant="outline" href={'https://github.com/' + e.repository}>GitHub</ButtonLink></div>
        </header>
        {keys !== null && <LookBar look={look} setLook={setLook} />}
        {keys === null ? <p className="nothing">Its widgets can’t be shown here yet.</p> : <Wall key={keys ? e.version : 'loading'} items={items} look={look} id={'x.' + e.slug} />}
        <dl className="x-facts">
          <div><dt>From</dt><dd>{e.group === 'Built in' ? 'Built in to Haku' : e.group === 'Official' ? 'Official catalog' : 'Community catalog' + (e.author ? ', made and supported by ' + e.author : '')}</dd></div>
          <div><dt>Version</dt><dd>{e.version}</dd></div>
          <div><dt>Needs</dt><dd>Haku {e.haku} or later</dd></div>
          {e.needs.length > 0 && <div><dt>You enter</dt><dd>{e.needs.join(', ')}</dd></div>}
          {e.reaches.length > 0 && <div className="wide"><dt>Can reach</dt><dd>{e.reaches.map(([host, why]) => <p key={host + why}><strong>{host}</strong> {why}</p>)}</dd></div>}
        </dl>
      </main>
      <Footer />
    </>
  )
}
