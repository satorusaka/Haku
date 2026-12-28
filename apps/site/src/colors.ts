export const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
/** The colour `t` of the way from `a` to `b`. */
export const mix = (a: string, b: string, t: number) => {
  const x = rgb(a),
    y = rgb(b)
  return (
    '#' +
    x
      .map((v, i) =>
        Math.round(v + (y[i]! - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}
