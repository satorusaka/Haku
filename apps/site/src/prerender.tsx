// The pages as HTML, for the first paint, search engines and readers without JavaScript. Widgets need a measured box, so
// their places are empty until the page runs.
import { renderToStaticMarkup, renderToString } from 'react-dom/server'
import { ChangelogPage, Notes, releases } from './changelog-page'
import { NotFoundPage } from './not-found-page'
import { Site } from './site'

export const pages: Record<string, () => string> = {
  index: () => renderToString(<Site />),
  changelog: () => renderToString(<ChangelogPage />),
  '404': () => renderToString(<NotFoundPage />),
}

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
/** The versions that are out, for feed readers. */
export const feed = () => `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>Haku releases</title>
<link>https://hakudisplay.dev/changelog</link>
<description>What’s new in each version of Haku.</description>
<language>en</language>
<atom:link href="https://hakudisplay.dev/changelog.xml" rel="self" type="application/rss+xml" />
${releases
  .filter((release) => release.date)
  .map(
    (release) => `<item>
<title>Haku ${release.version}</title>
<link>https://hakudisplay.dev/changelog#v${release.version}</link>
<guid>https://hakudisplay.dev/changelog#v${release.version}</guid>
<pubDate>${new Date(release.date!).toUTCString()}</pubDate>
<description>${escape(renderToStaticMarkup(<Notes release={release} folds={false} />))}</description>
</item>`,
  )
  .join('\n')}
</channel>
</rss>
`
