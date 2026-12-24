// `Intl` and the locale methods of Date, Number, BigInt and String for a module (HAK-626). QuickJS has no `Intl`, and
// its own locale methods ignore what they are given, so the sandbox process answers with Node's. It loads this file, so
// it stands alone.

type Service = { [method: string]: (...args: never[]) => unknown }
type Make = (locales: string[], options: object | undefined, zone: string) => Service
const zoned = (options: object | undefined, zone: string): Intl.DateTimeFormatOptions => ({ ...options, timeZone: (options as Intl.DateTimeFormatOptions)?.timeZone ?? zone })
/** The methods a module may use, and no others. */
const services: Record<string, { methods: string[]; make: Make }> = {
  DateTimeFormat: { methods: ['format', 'formatToParts', 'formatRange', 'formatRangeToParts', 'resolvedOptions'],
    make: (locales, options, zone) => new Intl.DateTimeFormat(locales, zoned(options, zone)) as unknown as Service },
  NumberFormat: { methods: ['format', 'formatToParts', 'formatRange', 'formatRangeToParts', 'resolvedOptions'], make: (locales, options) => new Intl.NumberFormat(locales, options) as unknown as Service },
  Collator: { methods: ['resolvedOptions'], make: (locales, options) => new Intl.Collator(locales, options) as unknown as Service },
  PluralRules: { methods: ['select', 'selectRange', 'resolvedOptions'], make: (locales, options) => new Intl.PluralRules(locales, options) as unknown as Service },
  RelativeTimeFormat: { methods: ['format', 'formatToParts', 'resolvedOptions'], make: (locales, options) => new Intl.RelativeTimeFormat(locales, options) as unknown as Service },
  ListFormat: { methods: ['format', 'formatToParts', 'resolvedOptions'], make: (locales, options) => new Intl.ListFormat(locales, options) as unknown as Service },
  DisplayNames: { methods: ['of', 'resolvedOptions'], make: (locales, options) => new Intl.DisplayNames(locales, options as Intl.DisplayNamesOptions) as unknown as Service },
  Segmenter: { methods: ['segment', 'resolvedOptions'], make: (locales, options) => {
    const segmenter = new Intl.Segmenter(locales, options)
    return { segment: (text: string) => [...segmenter.segment(text)], resolvedOptions: () => segmenter.resolvedOptions() }
  } },
  Locale: { methods: ['read', 'maximize', 'minimize'], make: ([tag], options) => {
    const locale = new Intl.Locale(tag!, options)
    const { baseName, language, script, region, calendar, collation, hourCycle, caseFirst, numeric, numberingSystem } = locale
    return { read: () => ({ tag: locale.toString(), baseName, language, script, region, calendar, collation, hourCycle, caseFirst, numeric, numberingSystem }),
      maximize: () => locale.maximize().toString(), minimize: () => locale.minimize().toString() }
  } },
  Date: { methods: ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'], make: (locales, options, zone) => {
    const given = zoned(options, zone)
    return { toLocaleString: (at: number) => new Date(at).toLocaleString(locales, given), toLocaleDateString: (at: number) => new Date(at).toLocaleDateString(locales, given),
      toLocaleTimeString: (at: number) => new Date(at).toLocaleTimeString(locales, given) }
  } },
  String: { methods: ['toLocaleUpperCase', 'toLocaleLowerCase'], make: locales => ({
    toLocaleUpperCase: (text: string) => text.toLocaleUpperCase(locales), toLocaleLowerCase: (text: string) => text.toLocaleLowerCase(locales),
  }) },
  Intl: { methods: ['getCanonicalLocales', 'supportedValuesOf', 'supportedLocalesOf'], make: (locales, options) => ({
    getCanonicalLocales: () => Intl.getCanonicalLocales(locales), supportedValuesOf: (key: Parameters<typeof Intl.supportedValuesOf>[0]) => Intl.supportedValuesOf(key),
    supportedLocalesOf: () => Intl.DateTimeFormat.supportedLocalesOf(locales, options),
  }) },
}

/** Making one is slow and comparing with one is not, so the last few stay. */
const made = new Map<string, Service>()
const keptMax = 32
const requestMax = 256 * 1024

/** An argument as text: a number or a date in milliseconds, a bigint, a list of text, or text. */
type Argument = ['n' | 'b' | 's', string] | ['l', string[]]
const readArgument = ([kind, value]: Argument) => kind === 'n' ? Number(value) : kind === 'b' ? BigInt(value) : value

/**
 * Answers `{ service, locales, options, zone, method, args }`. Without a locale it uses American English, whatever the
 * server's own is. Never throws.
 */
export function localeAnswer(request: string): string {
  try {
    if (request.length > requestMax) throw new RangeError('The text is too long.')
    const { service, locales, options, zone, method, args } = JSON.parse(request) as
      { service: string; locales: string[]; options?: object; zone: string; method?: string; args: Argument[] }
    const known = Object.hasOwn(services, service) ? services[service]! : undefined
    if (!known || (method !== undefined && !known.methods.includes(method))) throw new TypeError(`Intl.${service} has no ${method}.`)
    const key = JSON.stringify([service, locales, options, zone])
    let instance = made.get(key)
    if (instance) made.delete(key)
    else instance = known.make(locales.length || service === 'Intl' ? locales : ['en-US'], options, zone)
    made.set(key, instance)
    if (made.size > keptMax) made.delete(made.keys().next().value!)
    return JSON.stringify({ value: method === undefined ? null : instance[method]!(...args.map(readArgument) as never[]) })
  } catch (error) {
    return JSON.stringify({ error: error instanceof Error ? error.message.slice(0, 300) : 'Failed', type: error instanceof TypeError })
  }
}

const collators: { request: string; collator: Intl.Collator }[] = []
const collatorsMax = 256
/**
 * The number of an order to compare in, from `[locales, options]` as JSON, or what is wrong with it. A sort compares
 * thousands of times, so it passes a number instead of the whole question.
 */
export function collatorFor(request: string): number | string {
  const found = collators.findIndex(entry => entry.request === request)
  if (found >= 0) return found
  if (collators.length >= collatorsMax) return 'Too many different ways to compare text.'
  try {
    const [locales, options] = JSON.parse(request) as [string[], object | null]
    return collators.push({ request, collator: new Intl.Collator(locales.length ? locales : ['en-US'], options ?? undefined) }) - 1
  } catch (error) { return error instanceof Error ? error.message.slice(0, 300) : 'Failed' }
}
export const compareText = (order: number, text: string, against: string) => collators[order]?.collator.compare(text, against) ?? 0
