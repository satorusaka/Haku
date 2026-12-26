import { z } from 'zod'
import { historyCaps, historyKinds, historyResolutions, historyWindows } from './widgets/history.ts'
import { runtimePhotosSchema } from './photos.ts'
import { isCriticalKind, runtimeEventsSchema, displayEventKinds } from './widgets/events.ts'

// What a runtime module may do (ADR-041, HAK-204). Shared by the extension manifest's `runtime` block and the server's
// development registry, so both check the same rules.

export const runtimeHostSchema = z.string().min(1).max(253)
  .regex(/^(?=.*[a-z])[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/)
export const runtimeSettingKeySchema = z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/)
export const runtimeProtocols = ['http', 'https', 'ws', 'wss', 'mqtt', 'mqtts', 'tcp', 'udp'] as const
const purpose = z.string().min(1).max(200)

/** An MQTT topic filter: `+` fills one whole level, `#` only the last. */
export function validTopicFilter(filter: string) {
  const levels = filter.split('/')
  return levels.every((level, index) => level === '#' ? index === levels.length - 1 : level === '+' || !/[+#]/.test(level))
}

export const runtimeNetworkSchema = z.array(z.strictObject({ host: runtimeHostSchema, purpose })).max(32)
export const runtimeLocalSchema = z.array(z.strictObject({
  /** The setting where the Owner types the device's address. */
  setting: runtimeSettingKeySchema,
  protocols: z.array(z.enum(runtimeProtocols)).min(1),
  /** Ports the module may use on the device besides the one the Owner typed, such as 3493 for NUT or 161 for SNMP. */
  ports: z.array(z.int().min(1).max(65_535)).max(8).default([]),
  /** MQTT topic filters the module may subscribe and publish to. */
  topics: z.array(z.string().min(1).max(256).regex(/^[^\u0000]+$/)).max(32).default([]),
  purpose,
})).max(8)
/** The settings whose links the module may read: any address the Owner enters there (HAK-554). */
export const runtimeAddressesSchema = z.array(z.strictObject({ setting: runtimeSettingKeySchema, purpose })).max(4)
/** Pictures the module reports from any public website, for a service that doesn't say where its pictures are (HAK-614). */
export const runtimePicturesSchema = z.strictObject({ purpose })
export const runtimeRefreshSecondsSchema = z.int().min(15).max(86_400)
export const runtimeStorageBytesSchema = z.int().min(0).max(16 * 1024 * 1024)
/**
 * Bounded history the module can fetch from its provider (HAK-211, Widget Framework doc 16): one offer per report kind,
 * with the windows, resolutions and most items it can serve. Haku negotiates a widget's request against these and
 * checks every report the module returns.
 */
export const runtimeHistorySchema = z.array(z.strictObject({
  kind: z.enum(historyKinds),
  windows: z.array(z.enum(historyWindows)).min(1).max(historyWindows.length),
  resolutions: z.array(z.enum(historyResolutions)).min(1).max(historyResolutions.length),
  maxItems: z.int().min(1).max(Math.max(...Object.values(historyCaps))),
})).max(historyKinds.length).refine(offers => new Set(offers.map(offer => offer.kind)).size === offers.length, 'Offer each history kind once.')
  .refine(offers => offers.every(offer => offer.maxItems <= historyCaps[offer.kind]), 'Keep maxItems within the kind\'s cap.')

/** An https URL on a plain host name: no port, credentials or fragment. */
const oauthWebUrl = (value: string) => {
  const url = URL.parse(value)
  return url?.protocol === 'https:' && !url.port && !url.username && !url.password && !url.hash && runtimeHostSchema.safeParse(url.hostname).success
}
/** A path on the address the Owner typed: no other host, query, or step up. */
const oauthPath = (value: string) => /^(?:\/[A-Za-z0-9_~-][A-Za-z0-9_.~-]*)+$/.test(value)
const oauthUrls = ['authorizeUrl', 'deviceUrl', 'tokenUrl', 'revokeUrl'] as const
/** In place of a client ID setting: Haku's own address, for a service that knows apps by theirs (IndieAuth). */
export const runtimeOAuthHakuAddress = 'haku:address'
/** Authorize parameters Haku sets itself. */
export const runtimeOAuthReservedParams = ['response_type', 'client_id', 'redirect_uri', 'scope', 'state', 'code_challenge', 'code_challenge_method'] as const
/**
 * OAuth 2 sign-in (HAK-212, HAK-510): Haku signs the Owner in, keeps the refresh token, and puts a current access token
 * in place of `ctx.secret('oauth')` on requests to `sendTo` hosts. The module never sees either token. The client ID
 * and secret are settings, because each household registers its own app with the provider.
 *
 * `flow` picks how the Owner signs in: `code` sends them to the provider's page and back (authorization code with
 * PKCE, needs `authorizeUrl`); `device` shows a short code they enter on the provider's site from any device (RFC 8628,
 * needs `deviceUrl`), for providers that can't send them back to a local address; `module` shows a code too, for a service
 * with steps of its own (HAK-703), which the module's `signIn` handlers write. There the module sees the token once, as it
 * hands it over, and the URLs, scopes and client settings don't apply.
 *
 * A service the Owner runs, such as Home Assistant, has no address the extension could know (HAK-565): `address` names
 * the `local` setting where they type it, and every URL is a path on it.
 */
export const runtimeOAuthSchema = z.strictObject({
  /** Who the Owner signs in with, as Studio names it: "Spotify". */
  provider: z.string().min(1).max(40),
  flow: z.enum(['code', 'device', 'module']).default('code'),
  /** The `local` setting with the service's address, for one the Owner runs. The URLs below are then paths on it. */
  address: runtimeSettingKeySchema.optional(),
  authorizeUrl: z.string().max(500).optional(),
  /** The device authorization endpoint, for the device flow. Haku calls it, so its host must be a declared host. */
  deviceUrl: z.string().max(500).optional(),
  /** Haku itself calls this, so its host must be a declared `network` host. */
  tokenUrl: z.string().max(500).optional(),
  /** Where Haku ends a sign-in it no longer keeps (RFC 7009), so it doesn't stay on the Owner's account. */
  revokeUrl: z.string().max(500).optional(),
  scopes: z.array(z.string().min(1).max(200).regex(/^[\x21\x23-\x5B\x5D-\x7E]+$/)).max(32).default([]),
  /** The non-secret setting with the client ID, or `haku:address` for Haku's own address. */
  clientId: z.union([runtimeSettingKeySchema, z.literal(runtimeOAuthHakuAddress)]).optional(),
  /** The secret setting with the client secret, for providers that need one. Haku sends it only to the token URL. */
  clientSecret: runtimeSettingKeySchema.optional(),
  /** How the client authenticates at the token URL: HTTP Basic, or in the form body. */
  clientAuth: z.enum(['basic', 'body']).default('basic'),
  /** Extra authorize parameters, such as Google's access_type=offline. */
  authorizeParams: z.record(z.string().regex(/^[a-z][a-z_]{0,39}$/), z.string().max(200)).default({})
    .refine(params => Object.keys(params).length <= 8 && !Object.keys(params).some(key => (runtimeOAuthReservedParams as readonly string[]).includes(key)),
      'At most 8, and none Haku sets itself.'),
  /** Declared `network` hosts, and devices as `local:<setting>`, that may receive the access token. */
  sendTo: z.array(z.union([runtimeHostSchema, z.templateLiteral(['local:', runtimeSettingKeySchema])])).min(1).max(8),
  purpose,
}).superRefine((oauth, context) => {
  for (const key of oauthUrls) {
    const value = oauth[key]
    if (value === undefined || (oauth.address ? oauthPath(value) : oauthWebUrl(value))) continue
    context.addIssue({ code: 'custom', path: [key], message: oauth.address ? 'With address, use a path on it, such as /auth/token.' : 'Use an https URL on a host name, without a port.' })
  }
  if (oauth.clientId === runtimeOAuthHakuAddress && oauth.clientSecret) context.addIssue({ code: 'custom', path: ['clientSecret'], message: 'Haku’s address is a public client ID, so it has no client secret.' })
  if (oauth.flow === 'module') {
    for (const key of [...oauthUrls, 'address', 'clientId', 'clientSecret'] as const) {
      if (oauth[key] !== undefined) context.addIssue({ code: 'custom', path: [key], message: 'With flow module, the module’s signIn handlers do this.' })
    }
    if (oauth.scopes.length) context.addIssue({ code: 'custom', path: ['scopes'], message: 'With flow module, the module’s signIn handlers do this.' })
    return
  }
  for (const key of ['tokenUrl', 'clientId'] as const) {
    if (oauth[key] === undefined) context.addIssue({ code: 'custom', path: [key], message: `The ${oauth.flow} flow needs ${key}.` })
  }
}).refine(oauth => oauth.flow === 'module' || (oauth.flow === 'code' ? Boolean(oauth.authorizeUrl) && !oauth.deviceUrl : Boolean(oauth.deviceUrl) && !oauth.authorizeUrl),
  'The code flow needs authorizeUrl, and the device flow needs deviceUrl, not both.')
export type RuntimeOAuth = z.infer<typeof runtimeOAuthSchema>

/**
 * Where the Owner signs in, as Studio names it: the authorize page's host, or the token host for the device flow.
 * Undefined for a sign-in at an address they type, and for one the module's own steps make.
 */
export function runtimeOAuthHost(oauth: Pick<RuntimeOAuth, 'address' | 'flow' | 'authorizeUrl' | 'deviceUrl' | 'tokenUrl' | 'provider'>) {
  if (oauth.address || oauth.flow === 'module') return undefined
  return URL.parse(oauth.authorizeUrl ?? oauth.deviceUrl ?? oauth.tokenUrl ?? '')?.hostname ?? oauth.provider
}

/** The checks both shapes share for sign-in: hosts are declared, and the client settings exist and are the right kind. */
export function runtimeOAuthIssues(oauth: RuntimeOAuth | undefined, network: { host: string }[], local: z.infer<typeof runtimeLocalSchema>, settings: { key: string; secret?: boolean; sendTo?: string[] }[]) {
  const issues: Issue[] = []
  const hosts = new Set(network.map(entry => entry.host))
  if (settings.some(setting => setting.key === 'oauth')) issues.push({ path: ['oauth'], message: 'The oauth key is reserved for the sign-in token; rename the setting.' })
  if (!oauth) return issues
  if (oauth.address) {
    const device = local.find(entry => entry.setting === oauth.address)
    if (!device) issues.push({ path: ['oauth', 'address'], message: `Declare ${oauth.address} in local.` })
    else if (!device.protocols.some(protocol => protocol === 'http' || protocol === 'https')) issues.push({ path: ['oauth', 'address'], message: `Allow http or https for ${oauth.address}: the sign-in uses them.` })
  } else {
    for (const [key, use] of [['tokenUrl', 'for tokens'], ['deviceUrl', 'for the sign-in code'], ['revokeUrl', 'to end the sign-in']] as const) {
      const at = oauth[key]
      const host = at === undefined ? undefined : URL.parse(at)?.hostname ?? ''
      if (host !== undefined && !hosts.has(host)) issues.push({ path: ['oauth', key], message: `Declare ${host} in network: Haku calls it ${use}.` })
    }
  }
  const destinations = new Set([...hosts, ...local.map(device => `local:${device.setting}`)])
  oauth.sendTo.forEach((destination, index) => {
    if (!destinations.has(destination)) issues.push({ path: ['oauth', 'sendTo', index], message: `${destination} is not a declared host or device.` })
  })
  const byKey = new Map(settings.map(setting => [setting.key, setting]))
  const clientId = oauth.clientId === undefined ? undefined : byKey.get(oauth.clientId)
  if (oauth.clientId !== undefined && oauth.clientId !== runtimeOAuthHakuAddress && (!clientId || clientId.secret)) issues.push({ path: ['oauth', 'clientId'], message: `Declare ${oauth.clientId} as a setting that isn't secret.` })
  if (oauth.clientSecret) {
    const secret = byKey.get(oauth.clientSecret)
    if (!secret?.secret) issues.push({ path: ['oauth', 'clientSecret'], message: `Declare ${oauth.clientSecret} as a secret setting.` })
    else if (secret.sendTo?.length) issues.push({ path: ['oauth', 'clientSecret'], message: 'Haku sends the client secret only to the token URL, so give it no sendTo.' })
  }
  return issues
}

type Issue = { path: (string | number)[]; message: string }
/** The checks both shapes share: MQTT topics, and secrets sent only to declared destinations. */
export function runtimeIssues(
  network: { host: string }[], local: z.infer<typeof runtimeLocalSchema>, sendTo: [key: string, destinations: string[], path: (string | number)[]][],
) {
  const issues: Issue[] = []
  local.forEach((device, index) => {
    const mqtt = device.protocols.some(protocol => protocol === 'mqtt' || protocol === 'mqtts')
    if (device.topics.length && !mqtt) issues.push({ path: ['local', index, 'topics'], message: 'Only an mqtt device has topics.' })
    if (mqtt && !device.topics.length) issues.push({ path: ['local', index, 'topics'], message: 'An mqtt device declares its topics.' })
    device.topics.forEach((topic, at) => {
      if (!validTopicFilter(topic)) issues.push({ path: ['local', index, 'topics', at], message: `${topic} is not a valid topic filter.` })
    })
  })
  const destinations = new Set([...network.map(entry => entry.host), ...local.map(device => `local:${device.setting}`)])
  for (const [, list, path] of sendTo) {
    for (const destination of list) {
      if (!destinations.has(destination)) issues.push({ path, message: `${destination} is not a declared host or device.` })
    }
  }
  return issues
}

export const runtimeLiveSchema = z.union([z.boolean(), z.literal('used')])

/**
 * The manifest's `runtime` block: the extension ships a module that Haku runs in its sandbox. Settings come from
 * `connection.settings`; `sendTo` names where each secret setting may go, and `location` asks for the household location.
 */
export const v1ExtensionRuntimeSchema = z.strictObject({
  module: z.strictObject({
    path: z.string().max(180).regex(/^(?:[a-z0-9][a-z0-9_-]*\/)*[a-z0-9][a-z0-9_.-]*\.m?js$/),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  refreshSeconds: runtimeRefreshSecondsSchema.default(30),
  /**
   * Values arrive over the module's connections (HAK-562): fresh while those are up, with no timed refresh. With `used`,
   * Haku tells the module's `follow` handler which resources are in use, and keeps no values of the others (HAK-564).
   */
  live: runtimeLiveSchema.optional(),
  network: runtimeNetworkSchema.default([]),
  local: runtimeLocalSchema.default([]),
  addresses: runtimeAddressesSchema.default([]),
  location: z.strictObject({ precision: z.enum(['coarse', 'precise']), purpose }).optional(),
  sendTo: z.record(runtimeSettingKeySchema, z.array(z.string().min(1).max(253)).max(8)).default({}),
  storageBytes: runtimeStorageBytesSchema.default(1024 * 1024),
  /**
   * The format of what the module keeps in storage. A rollback between two releases that declare the same one keeps
   * the current data; otherwise it restores what the older release had before the update (HAK-513).
   */
  storageVersion: z.int().min(1).max(1_000_000).optional(),
  actions: z.boolean().default(false),
  oauth: runtimeOAuthSchema.optional(),
  history: runtimeHistorySchema.default([]),
  /** Whether the module answers `calendar`, for the dates a calendar widget shows (HAK-553). */
  calendar: z.boolean().optional(),
  /** Host event kinds the module may raise with `ctx.events` (Extension Runtime doc 11, HAK-264). */
  events: runtimeEventsSchema.default([]),
  /** Photos the module offers for backgrounds and Photos widgets (HAK-542). */
  photos: runtimePhotosSchema.optional(),
  /** Whether the pictures it reports may be on any public website, and why (HAK-614). */
  pictures: runtimePicturesSchema.optional(),
})
export type V1ExtensionRuntime = z.infer<typeof v1ExtensionRuntimeSchema>

/** Whether two sign-ins are with the same service, so the Owner's approval of one covers the other's pages. */
export const sameOAuthProvider = (a: RuntimeOAuth, b: RuntimeOAuth) => (a.flow === 'module') === (b.flow === 'module') && a.address === b.address && oauthUrls.every(key => a[key] === b[key])

/** One permission a release adds over the one installed (HAK-213), worded for the Owner. */
export type V1RuntimeWidening = { kind: 'code' | 'host' | 'device' | 'location' | 'secret' | 'actions' | 'storage' | 'signin' | 'events'; text: string }

/**
 * What a new release's runtime may do that the installed one may not. Empty means the update keeps or narrows
 * permissions, so it applies without asking; anything here needs the Owner's "Update and allow" first (ADR-041).
 * A different module alone doesn't widen anything: the sandbox and the declared permissions are what bound it.
 */
export function runtimeWidening(
  before: V1ExtensionRuntime | undefined, after: V1ExtensionRuntime | undefined, labels: Record<string, string> = {},
): V1RuntimeWidening[] {
  const named = (key: string) => labels[key] ?? key
  if (!after) return []
  if (!before) return [{ kind: 'code', text: 'Runs code on your Haku server' }]
  const out: V1RuntimeWidening[] = []
  const hosts = new Set(before.network.map(entry => entry.host))
  for (const entry of after.network) if (!hosts.has(entry.host)) out.push({ kind: 'host', text: `Connects to ${entry.host}` })
  for (const device of after.local) {
    const old = before.local.find(item => item.setting === device.setting)
    const protocols = device.protocols.filter(protocol => !old?.protocols.includes(protocol))
    const ports = device.ports.filter(port => !old?.ports.includes(port))
    const topics = device.topics.filter(topic => !old?.topics.includes(topic))
    if (!old) out.push({ kind: 'device', text: `Connects to a device on your network (${device.protocols.join(', ')})` })
    else {
      if (protocols.length) out.push({ kind: 'device', text: `Uses ${protocols.join(', ')} with your ${named(device.setting)} device` })
      if (ports.length) out.push({ kind: 'device', text: `Uses port${ports.length === 1 ? '' : 's'} ${ports.join(', ')} on your ${named(device.setting)} device` })
      if (topics.length) out.push({ kind: 'device', text: `Uses MQTT topic${topics.length === 1 ? '' : 's'} ${topics.join(', ')}` })
    }
  }
  for (const { setting } of after.addresses) {
    if (!before.addresses.some(entry => entry.setting === setting)) out.push({ kind: 'host', text: `Connects to the addresses you enter in ${named(setting)}` })
  }
  if (after.pictures && !before.pictures) out.push({ kind: 'host', text: 'Shows pictures from any website' })
  const rank = { none: 0, coarse: 1, precise: 2 } as const
  if (rank[after.location?.precision ?? 'none'] > rank[before.location?.precision ?? 'none']) {
    out.push({ kind: 'location', text: after.location!.precision === 'precise' ? 'Uses the household’s exact location' : 'Uses the household’s approximate location' })
  }
  for (const [key, destinations] of Object.entries(after.sendTo)) {
    const added = destinations.filter(destination => !(before.sendTo[key] ?? []).includes(destination))
    if (added.length) out.push({ kind: 'secret', text: `Sends your ${named(key)} to ${added.map(item => item.startsWith('local:') ? `your ${named(item.slice(6))} device` : item).join(', ')}` })
  }
  if (after.oauth) {
    const oauth = after.oauth
    const host = runtimeOAuthHost(oauth) ?? (oauth.address && `your ${named(oauth.address)}`)
    if (!before.oauth) out.push({ kind: 'signin', text: `Signs in to your ${oauth.provider} account${oauth.address ? ` at ${host}` : host ? ` (${host})` : ''}` })
    else {
      const scopes = after.oauth.scopes.filter(scope => !before.oauth!.scopes.includes(scope))
      if (scopes.length) out.push({ kind: 'signin', text: `Asks ${after.oauth.provider} for more access: ${scopes.join(', ')}` })
      const sendTo = after.oauth.sendTo.filter(item => !before.oauth!.sendTo.includes(item))
      if (sendTo.length) out.push({ kind: 'signin', text: `Uses your ${after.oauth.provider} sign-in with ${sendTo.map(item => item.startsWith('local:') ? `your ${named(item.slice(6))} device` : item).join(', ')}` })
      if (!sameOAuthProvider(before.oauth, oauth)) {
        out.push({ kind: 'signin', text: host ? `Signs in to ${oauth.provider} at ${host}` : `Signs in to ${oauth.provider} with steps of its own` })
      }
    }
  }
  if (after.actions && !before.actions) out.push({ kind: 'actions', text: 'Responds when someone uses its widgets’ controls, such as play or a switch' })
  const raised = new Set(before.events.map(item => item.kind))
  for (const item of after.events) {
    if (raised.has(item.kind)) continue
    const title = displayEventKinds[item.kind as keyof typeof displayEventKinds].title
    out.push({ kind: 'events', text: isCriticalKind(item.kind) ? `Can interrupt every display for alarms (${title})` : `Can show ${title} on your displays` })
  }
  if (after.storageBytes > before.storageBytes) out.push({ kind: 'storage', text: `Stores up to ${Math.ceil(after.storageBytes / 1024)} KB` })
  return out
}
