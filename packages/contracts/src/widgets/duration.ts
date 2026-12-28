/**
 * A wait or a length in the display's language, from whole minutes: "1 hr 5 mins", from a day on "2 days". `largest`
 * keeps only the biggest unit, such as "1 hr".
 */
export function formatDuration(minutes: number, locale: string, style: 'words' | 'largest' = 'words'): string {
  const part = (amount: number, unit: 'day' | 'hour' | 'minute') =>
    new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: unit === 'day' ? 'long' : 'short' }).format(amount)
  const hours = Math.floor(minutes / 60)
  if (minutes >= 1440) return part(Math.floor(minutes / 1440), 'day')
  if (style === 'largest') return hours ? part(hours, 'hour') : part(minutes, 'minute')
  return [...(hours ? [part(hours, 'hour')] : []), ...(minutes % 60 || !hours ? [part(minutes % 60, 'minute')] : [])].join(' ')
}
