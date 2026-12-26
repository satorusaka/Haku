import { createFromSource } from 'fumadocs-core/search/server'
import { sourceOf } from '../source.ts'
import { editions, searchIndex } from '../versions.ts'

const indexes = new Map(editions.map(edition => [searchIndex(edition), createFromSource(sourceOf(edition), { language: 'english' })]))

/** A whole index. The browser downloads it on the first search and looks through it there. */
export const loader = ({ params }: { params: { edition?: string } }) => indexes.get(`/search/${params.edition}`)?.staticGET() ?? new Response(null, { status: 404 })
