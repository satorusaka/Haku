import { createFromSource } from 'fumadocs-core/search/server'
import { source } from '../source.ts'

const search = createFromSource(source, { language: 'english' })

/** The whole index. The browser downloads it on the first search and looks through it there. */
export const loader = () => search.staticGET()
