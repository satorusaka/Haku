// The lab's history fixtures with their clock, for visual proofs outside the server.
import { clock } from './fixtures.mjs'
import { historyFixtures } from './history-fixtures.mjs'
export { clock }
export const fixtures = historyFixtures(clock)
