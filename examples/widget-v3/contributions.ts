import { band, chart, input, plot, steps, widget } from '@haku/sdk/v3'

// A year of daily counts as a contribution grid (doc 17, plot 5), the second consumer of band scales. Weeks run left to
// right from a Sunday; zero days are painted, absent days are not; bins use inclusive lower edges.
const git = input('git', 'demo.contributions.v1')

export default widget('examples.contributions', '1.0.0', 'Contributions', [git], {
  '4x2': chart({
    sources: { d: git.field('days') }, summary: 'sum',
    scales: { x: band('weekIndex', 53), y: band('weekday', 7), color: steps('count', [1, 4, 8, 12], ['track', 'levelFaint', 'level', 'levelStrong', 'accent']) },
  }, plot.rect('d', { x: 'weekIndex', y: 'weekday', color: 'count' })),
})
