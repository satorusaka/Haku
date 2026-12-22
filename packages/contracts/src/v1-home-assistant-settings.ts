import { readChoices } from './v1-extensions.ts'
import type { V1ExtensionConnectionSetting } from './v1-extensions.ts'

type Declared = Omit<V1ExtensionConnectionSetting, 'secret' | 'required' | 'maxLength' | 'type'>
  & Partial<Pick<V1ExtensionConnectionSetting, 'required' | 'type'>>
const setting = (value: Declared): V1ExtensionConnectionSetting => ({ type: 'text', secret: false, required: false, maxLength: 256, ...value })

/** The kinds of entity the Owner can switch off on a Home Assistant connection, with the domains each covers (HAK-390). */
export const homeAssistantKinds = [
  { key: 'kindLights', icon: 'lightbulb', label: 'Lights', domains: ['light'] },
  { key: 'kindSwitches', icon: 'toggle_on', label: 'Switches and controls', domains: [
    'switch', 'input_boolean', 'group', 'button', 'input_button', 'scene', 'script', 'number', 'input_number', 'select', 'input_select',
  ] },
  { key: 'kindFans', icon: 'mode_fan', label: 'Fans', domains: ['fan'] },
  { key: 'kindClimate', icon: 'thermostat', label: 'Climate', domains: ['climate'] },
  { key: 'kindCovers', icon: 'blinds', label: 'Covers', domains: ['cover'] },
  { key: 'kindMedia', icon: 'speaker', label: 'Media players', domains: ['media_player'] },
  { key: 'kindSensors', icon: 'sensors', label: 'Sensors', domains: ['sensor', 'binary_sensor'] },
  { key: 'kindCalendars', icon: 'calendar_month', label: 'Calendars', domains: ['calendar'] },
  { key: 'kindWeather', icon: 'partly_cloudy_day', label: 'Weather', domains: ['weather'] },
] as const

/**
 * The built-in Home Assistant connection's settings (HAK-390), declared like an extension's `connection.settings` so Studio
 * draws the same Settings tab. Address and sign-in stay on the Overview; device control is its own write policy.
 */
export const homeAssistantSettings: V1ExtensionConnectionSetting[] = [
  setting({
    key: 'bringIn', icon: 'filter_alt', label: 'Bring in', type: 'choice', section: 'What Haku brings in', default: 'everything',
    options: [{ value: 'everything', label: 'Everything' }, { value: 'areas', label: 'Chosen areas' }, { value: 'labels', label: 'Chosen labels' }],
  }),
  setting({ key: 'areas', label: 'Areas', type: 'choices', section: 'What Haku brings in', maxItems: 50, placeholder: 'Add an area', visibleWhen: { key: 'bringIn', equals: 'areas' } }),
  setting({ key: 'labels', label: 'Labels', type: 'choices', section: 'What Haku brings in', maxItems: 50, placeholder: 'Add a label', visibleWhen: { key: 'bringIn', equals: 'labels' } }),
  ...homeAssistantKinds.map(kind => setting({ key: kind.key, icon: kind.icon, label: kind.label, type: 'toggle', section: 'Kinds', default: true })),
  setting({ key: 'include', label: 'Also bring in', type: 'choices', section: 'Entities', maxItems: 50, placeholder: 'Add an entity' }),
  setting({ key: 'exclude', label: 'Leave out', type: 'choices', section: 'Entities', maxItems: 50, placeholder: 'Leave out an entity' }),
  setting({ key: 'hidden', icon: 'visibility_off', label: 'Hidden sensors', type: 'toggle', section: 'Entities', default: false }),
  setting({ key: 'diagnostic', icon: 'build', label: 'Diagnostic and config sensors', type: 'toggle', section: 'Entities', default: false }),
  setting({
    key: 'names', icon: 'label', label: 'Names', type: 'choice', section: 'Names', default: 'name',
    options: [{ value: 'name', label: 'Entity name' }, { value: 'area', label: 'Area · name' }],
  }),
  setting({
    key: 'calendarDays', icon: 'event_upcoming', label: 'Read ahead', type: 'choice', section: 'Calendars', default: '7',
    options: [{ value: '7', label: '1 week' }, { value: '14', label: '2 weeks' }, { value: '31', label: '1 month' }, { value: '92', label: '3 months' }],
  }),
]

/** A Home Assistant connection's settings, read with defaults for anything unset or unreadable. */
export type HomeAssistantSettingValues = {
  bringIn: 'everything' | 'areas' | 'labels'
  areas: string[]
  labels: string[]
  kinds: Record<(typeof homeAssistantKinds)[number]['key'], boolean>
  include: string[]
  exclude: string[]
  hidden: boolean
  diagnostic: boolean
  names: 'name' | 'area'
  calendarDays: number
}

export function readHomeAssistantSettings(values: Record<string, string> | undefined): HomeAssistantSettingValues {
  const get = (key: string) => values?.[key]
  const list = (key: string) => (readChoices(get(key) ?? '[]') ?? []).map(item => item.value)
  const bringIn = get('bringIn')
  const days = Number(get('calendarDays'))
  return {
    bringIn: bringIn === 'areas' || bringIn === 'labels' ? bringIn : 'everything',
    areas: list('areas'),
    labels: list('labels'),
    kinds: Object.fromEntries(homeAssistantKinds.map(kind => [kind.key, get(kind.key) !== 'false'])) as HomeAssistantSettingValues['kinds'],
    include: list('include'),
    exclude: list('exclude'),
    hidden: get('hidden') === 'true',
    diagnostic: get('diagnostic') === 'true',
    names: get('names') === 'area' ? 'area' : 'name',
    calendarDays: [7, 14, 31, 92].includes(days) ? days : 7,
  }
}

/** The kind setting an entity falls under, by its domain, or undefined for a domain Haku doesn't list. */
export function homeAssistantKindOf(entityId: string) {
  const domain = entityId.slice(0, entityId.indexOf('.'))
  return homeAssistantKinds.find(kind => (kind.domains as readonly string[]).includes(domain))?.key
}
