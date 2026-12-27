import { ArrowDown01Icon, RssIcon } from '@hugeicons/core-free-icons'
import { dayOf, inOrder, inline, type Release } from './changelog'
import { Footer, Icon, Nav } from './frame'
import data from './generated/changelog.json'

export const releases = data as Release[]

function Line({ text }: { text: string }) {
  return inline(text).map((part, index) =>
    part.kind === 'strong' ? (
      <strong key={index}>{part.text}</strong>
    ) : part.kind === 'code' ? (
      <code key={index}>{part.text}</code>
    ) : part.kind === 'link' ? (
      <a key={index} href={part.href}>
        {part.text}
      </a>
    ) : (
      part.text
    ),
  )
}
function Items({ items }: { items: string[] }) {
  return (
    <ul>
      {items.map((item) => (
        <li key={item}>
          <Line text={item} />
        </li>
      ))}
    </ul>
  )
}
/** A version's notes. In the feed, nothing folds away. */
export function Notes({ release, folds = true }: { release: Release; folds?: boolean }) {
  return (
    <>
      {release.intro.map((text) => (
        <p key={text}>
          <Line text={text} />
        </p>
      ))}
      {inOrder(release.sections).map(({ title, items }) =>
        folds && title === 'Fixes' ? (
          <details key={title}>
            <summary>
              <h3>
                {title} <span>{items.length}</span>
              </h3>
              <Icon icon={ArrowDown01Icon} />
            </summary>
            <Items items={items} />
          </details>
        ) : (
          <section key={title}>
            <h3>{title}</h3>
            <Items items={items} />
          </section>
        ),
      )}
    </>
  )
}

export function ChangelogPage() {
  return (
    <>
      <Nav />
      <main className="page w" id="top">
        <header className="page-head">
          <h1>Changelog</h1>
          <a className="feed" href="/changelog.xml">
            <Icon icon={RssIcon} />
            RSS
          </a>
        </header>
        {releases.map((release) => (
          <article key={release.version} className="release" id={`v${release.version}`} aria-labelledby={`h${release.version}`}>
            <div className="release-head">
              <h2 id={`h${release.version}`}>
                <a href={`#v${release.version}`}>{release.version}</a>
              </h2>
              {release.date ? <time dateTime={release.date}>{dayOf(release.date)}</time> : <span className="soon">Coming next</span>}
            </div>
            <div className="notes">
              <Notes release={release} />
            </div>
          </article>
        ))}
      </main>
      <Footer />
    </>
  )
}
