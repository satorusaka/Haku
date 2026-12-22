import { createHmac, timingSafeEqual } from 'node:crypto'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'
import { V1Problem } from './problem.ts'

export const namedEntity = z.strictObject({ name: z.string().trim().min(1).max(120).refine(value => !/\p{Cc}/u.test(value)) })
const pageQuery = (largest: number) => z.strictObject({
  cursor: z.string().max(128).optional(),
  limit: z.coerce.number().int().min(1).max(largest).default(50),
})
const cursorFormat = /^([a-f0-9-]{36})\.([A-Za-z0-9_-]{43})$/

export function validate<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data)
  if (!result.success) throw new V1Problem(400, 'INVALID_INPUT', 'Bad Request')
  return result.data
}

export function createPaging(cursorKey: Buffer) {
  function cursorMac(scope: string, id: string) {
    return createHmac('sha256', cursorKey).update(`${scope}:${id}`).digest()
  }

  /** `largest` is the longest page a list gives. */
  function readPage(scope: string, request: FastifyRequest, input: unknown = request.query, largest = 100) {
    const query = validate(pageQuery(largest), input)
    let after: string | null = null
    if (query.cursor) {
      const cursor = cursorFormat.exec(query.cursor)
      if (!cursor || !z.uuid().safeParse(cursor[1]).success
        || !timingSafeEqual(cursorMac(scope, cursor[1]), Buffer.from(cursor[2], 'base64url'))) {
        throw new V1Problem(400, 'INVALID_CURSOR', 'Bad Request')
      }
      after = cursor[1]
    }
    return { scope, after, count: query.limit + 1 }
  }

  function pageOf<T extends { id: string }>(page: ReturnType<typeof readPage>, rows: T[]) {
    const items = rows.slice(0, page.count - 1)
    const last = rows.length === page.count ? items.at(-1) : undefined
    return {
      items,
      nextCursor: last ? last.id + '.' + cursorMac(page.scope, last.id).toString('base64url') : null,
    }
  }

  return { readPage, pageOf }
}
