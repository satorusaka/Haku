import type { z } from 'zod'

export type FieldIssue = { path: string; code: string; message: string }
export function fieldIssues(error: z.ZodError): FieldIssue[] {
  return error.issues.map(({ path, code, message }) => ({
    path: path.map((segment) => '/' + String(segment).replaceAll('~', '~0').replaceAll('/', '~1')).join(''), code, message,
  }))
}
