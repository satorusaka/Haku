import { reportText } from './state.ts'
import type { HomeAssistantState, ServiceCall } from './state.ts'

const seconds = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 604800 ? value : null
const isoTime = (value: unknown) => typeof value === 'string' && value.length <= 64 && Number.isFinite(Date.parse(value))
  ? new Date(value).toISOString() : null

// Home Assistant media_player supported_features bits.
const mediaFeatures = { pause: 1, seek: 2, setVolume: 4, previous: 16, next: 32, play: 16384 } as const
// Home Assistant's TURN_ON (128) and TURN_OFF (256): Haku offers power only when the player has both.
const mediaPowerBits = 128 | 256

// SELECT_SOURCE, SHUFFLE_SET and REPEAT_SET.
const mediaSourceBit = 2048
const mediaShuffleBit = 32768
const mediaRepeatBit = 262144
const repeatModes = ['off', 'all', 'one'] as const
/** The most inputs a report lists. */
export const maximumMediaSources = 16

function mediaFeatureSet(value: HomeAssistantState) {
  const features = value.attributes.supported_features
  const bits = typeof features === 'number' && Number.isSafeInteger(features) && features >= 0 ? features : 0
  return {
    ...Object.fromEntries(Object.entries(mediaFeatures).map(([action, bit]) => [action, (bits & bit) !== 0])) as Record<keyof typeof mediaFeatures, boolean>,
    setPower: (bits & mediaPowerBits) === mediaPowerBits,
    shuffle: (bits & mediaShuffleBit) !== 0,
    repeat: (bits & mediaRepeatBit) !== 0,
    source: (bits & mediaSourceBit) !== 0 && mediaSources(value).length > 0,
  }
}

/** The inputs a player lists (source_list), as text that fits a report, at most 16. */
export function mediaSources(value: HomeAssistantState) {
  const listed = Array.isArray(value.attributes.source_list) ? value.attributes.source_list : []
  const sources: string[] = []
  for (const item of listed) {
    if (typeof item !== 'string' || !item.trim() || item.length > 120 || /[\p{Cc}\p{Cs}]/u.test(item) || sources.includes(item)) continue
    sources.push(item)
    if (sources.length === maximumMediaSources) break
  }
  return sources
}

/**
 * Shuffle, repeat and source for a media player (media.playback.v1 setShuffle, setRepeat and setSource) as Home
 * Assistant services, or undefined when the player doesn't take the action or the arguments don't fit. A source must
 * be one the player lists.
 */
export function mediaOptionService(action: string, args: Record<string, unknown>, value: HomeAssistantState) {
  const keys = Object.keys(args)
  const supports = mediaFeatureSet(value)
  if (action === 'setShuffle') {
    return supports.shuffle && keys.length === 1 && typeof args.shuffle === 'boolean'
      ? { domain: 'media_player', service: 'shuffle_set', service_data: { shuffle: args.shuffle } } : undefined
  }
  if (action === 'setRepeat') {
    return supports.repeat && keys.length === 1 && repeatModes.includes(args.repeat as typeof repeatModes[number])
      ? { domain: 'media_player', service: 'repeat_set', service_data: { repeat: args.repeat } } : undefined
  }
  if (action === 'setSource') {
    return supports.source && keys.length === 1 && typeof args.source === 'string' && mediaSources(value).includes(args.source)
      ? { domain: 'media_player', service: 'select_source', service_data: { source: args.source } } : undefined
  }
  return undefined
}

export function mediaState(value: HomeAssistantState) {
  return value.state === 'playing' || value.state === 'buffering' ? 'playing' : value.state === 'paused' ? 'paused' : 'idle'
}


/** A Home Assistant media player as media.playback.v1. An idle player reports no track. `picture` names its cover art. */
export function mediaReport(value: HomeAssistantState, picture: (value: HomeAssistantState) => string | null = () => null) {
  const { attributes } = value
  const state = mediaState(value)
  const volume = attributes.volume_level
  const track = state !== 'idle'
  const positionAt = track ? isoTime(attributes.media_position_updated_at) : null
  const position = positionAt ? seconds(attributes.media_position) : null
  return {
    state,
    isOn: value.state !== 'off' && value.state !== 'standby',
    title: track ? reportText(attributes.media_title, 256) : null,
    artist: track ? reportText(attributes.media_artist, 256) : null,
    album: track ? reportText(attributes.media_album_name, 256) : null,
    source: reportText(attributes.source, 120),
    sources: mediaSources(value),
    app: reportText(attributes.app_name, 120),
    shuffle: typeof attributes.shuffle === 'boolean' ? attributes.shuffle : null,
    repeat: repeatModes.includes(attributes.repeat as typeof repeatModes[number]) ? attributes.repeat as typeof repeatModes[number] : null,
    repeatModes: mediaFeatureSet(value).repeat ? [...repeatModes] : [],
    artwork: track ? picture(value) : null,
    duration: track ? seconds(attributes.media_duration) : null,
    position,
    positionAt: position === null ? null : positionAt,
    volume: typeof volume === 'number' && volume >= 0 && volume <= 1 ? Math.round(volume * 100) : null,
    supports: mediaFeatureSet(value),
  }
}

/** The Home Assistant service for a media action, or undefined when the player doesn't offer it. */
export function mediaService(action: string, args: Record<string, unknown>, value: HomeAssistantState): ServiceCall | undefined {
  const single = Object.keys(args).length === 1
  if (action === 'setPower') {
    return mediaFeatureSet(value).setPower && typeof args.isOn === 'boolean' && single
      ? { domain: 'media_player', service: args.isOn ? 'turn_on' : 'turn_off' } : undefined
  }
  if (action === 'setShuffle' || action === 'setRepeat' || action === 'setSource') return mediaOptionService(action, args, value)
  if (!Object.hasOwn(mediaFeatures, action) || !mediaFeatureSet(value)[action as keyof typeof mediaFeatures]) return undefined
  if (action === 'setVolume') {
    const { volume } = args
    return typeof volume === 'number' && Number.isInteger(volume) && volume >= 0 && volume <= 100 && single
      ? { domain: 'media_player', service: 'volume_set', service_data: { volume_level: volume / 100 } } : undefined
  }
  if (action === 'seek') {
    const { position } = args
    return typeof position === 'number' && Number.isFinite(position) && position >= 0 && position <= 604800 && single
      ? { domain: 'media_player', service: 'media_seek', service_data: { seek_position: position } } : undefined
  }
  const services: Record<string, string> = { play: 'media_play', pause: 'media_pause', next: 'media_next_track', previous: 'media_previous_track' }
  return Object.keys(args).length === 0 ? { domain: 'media_player', service: services[action]! } : undefined
}
