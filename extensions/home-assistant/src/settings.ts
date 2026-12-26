// The Owner's choices (HAK-390): what to bring in, names, and how far calendars read ahead. haku.config.ts declares them.
import type { RuntimeSettingChoice } from 'haku-sdk/runtime'
import { domainOf } from './state.ts'

/** The kinds the Owner can switch off, with the domains each covers. */
export const kinds = {
  kindLights: ['light'],
  kindSwitches: ['switch', 'input_boolean', 'group', 'button', 'input_button', 'scene', 'script', 'number', 'input_number', 'select', 'input_select'],
  kindFans: ['fan'],
  kindClimate: ['climate'],
  kindCovers: ['cover'],
  kindMedia: ['media_player'],
  kindSensors: ['sensor', 'binary_sensor'],
  kindCalendars: ['calendar'],
  kindTasks: ['todo'],
  kindWeather: ['weather'],
}
type Kind = keyof typeof kinds
type Choices = readonly RuntimeSettingChoice[] | null

export type Settings = {
  url: string
  bringIn: 'everything' | 'areas' | 'labels' | null
  areas: Choices
  labels: Choices
  include: Choices
  exclude: Choices
  hidden: boolean | null
  diagnostic: boolean | null
  names: 'name' | 'area' | null
  calendarDays: string | null
} & Record<Kind, boolean | null>

export const kindOf = (entity: string) => (Object.keys(kinds) as Kind[]).find(kind => kinds[kind].includes(domainOf(entity)))
/** What the Owner picked, by id. */
export const picked = (choices: Choices) => new Set((choices ?? []).map(({ value }) => value))
export const calendarDays = (settings: Settings) => Number(settings.calendarDays) || 7
