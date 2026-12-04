/** Minimum touch target, in CSS pixels at every display zoom (ADR-032). */
export const targetFloor = 44

export function targetFits(width: number, height: number) {
  return width >= targetFloor && height >= targetFloor
}

/** Fit for equal-height rows of equal-width targets, with each row filling the given box. */
export function targetRowsFit(width: number, height: number, rows: readonly number[]) {
  return rows.length === 0 || targetFits(width / Math.max(...rows), height / rows.length)
}
