import { z } from 'zod'

const footprintSchema = z.strictObject({ cols: z.int().positive(), rows: z.int().positive() })
const orientationSchema = z.enum(['landscape', 'portrait'])
export const gridProfileSchema = footprintSchema.extend({
  cols: z.int().min(2).max(40),
  rows: z.int().min(2).max(40),
  widthCssPx: z.int().positive().max(4096),
  heightCssPx: z.int().positive().max(4096),
  paddingCssPx: z.int().nonnegative(),
  gapCssPx: z.int().nonnegative(),
}).refine((profile) => (
  profile.widthCssPx > 2 * profile.paddingCssPx + (profile.cols - 1) * profile.gapCssPx
  && profile.heightCssPx > 2 * profile.paddingCssPx + (profile.rows - 1) * profile.gapCssPx
), 'Grid padding and gaps must leave room for cells.')

export type Orientation = z.infer<typeof orientationSchema>
export type GridProfile = z.infer<typeof gridProfileSchema>
export type Placement = { instanceId: string; col: number; row: number; cols: number; rows: number }

export function overlaps(a: Placement, b: Placement): boolean {
  return a.col < b.col + b.cols && b.col < a.col + a.cols
    && a.row < b.row + b.rows && b.row < a.row + a.rows
}
