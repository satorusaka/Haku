import { v2StandardCapabilities, v2ValueValidator } from '@haku/contracts'
import type { V2CapabilityRegistry, V2WidgetNode, V2WidgetPackage } from '@haku/contracts'

/** Every node in a layout, including repeat templates and variants. */
function nodes(node: V2WidgetNode): V2WidgetNode[] {
  const children = 'children' in node ? node.children : node.type === 'repeat' ? [node.template] : node.type === 'gridRepeat' ? [node.cell] : []
  return [node, ...children.flatMap(nodes)]
}

/** The actions that the package's controls send to an input, limited to those its capability declares, in name order. */
export function declaredActions(manifest: V2WidgetPackage, inputKey: string, capabilities: V2CapabilityRegistry = v2StandardCapabilities) {
  const capability = manifest.inputs[inputKey]?.capability
  const contract = capability && Object.hasOwn(capabilities, capability) ? capabilities[capability] : undefined
  if (!contract) return []
  const actions = new Set<string>()
  for (const layout of manifest.layouts) {
    for (const root of [layout.root, layout.ambient, layout.interactive]) {
      if (!root) continue
      for (const node of nodes(root)) {
        if ('input' in node && 'action' in node && node.input === inputKey && Object.hasOwn(contract.actions, node.action)) actions.add(node.action)
        if ('input' in node && node.input === inputKey) {
          // A slider's tap (power) and Stop chip, and a button's action cases, send actions of their own.
          const more = node.type === 'slider' ? [node.tap?.action, node.stop?.action]
            : node.type === 'button' && node.actionCases ? Object.values(node.actionCases.cases) : []
          for (const action of more) if (action !== undefined && Object.hasOwn(contract.actions, action)) actions.add(action)
        }
        // A seekable progress declares its seek action too (HAK-161).
        if (node.type === 'progress' && node.input === inputKey && node.seek && Object.hasOwn(contract.actions, node.seek)) actions.add(node.seek)
      }
    }
  }
  // The More drawer's rows send too (HAK-143), some with actions no tile layout uses, such as swing.
  for (const section of manifest.drawer?.sections ?? []) {
    for (const row of section.rows) {
      for (const each of row.kind === 'pair' ? row.rows : [row]) {
        if (each.input === inputKey && Object.hasOwn(contract.actions, each.action)) actions.add(each.action)
      }
    }
  }
  return [...actions].sort()
}

/** Validates a command's arguments against the capability's argument schema; undefined when the action is not declared. */
export function argumentsValidator(capability: string, action: string, capabilities: V2CapabilityRegistry = v2StandardCapabilities) {
  const contract = Object.hasOwn(capabilities, capability) ? capabilities[capability] : undefined
  const declared = contract && Object.hasOwn(contract.actions, action) ? contract.actions[action] : undefined
  return declared ? v2ValueValidator(declared.args) : undefined
}

/**
 * Actions whose effect shows in the resource's own report. A command for one of these is confirmed when a fresh
 * report matches its arguments, and is skipped when the report already matches. Other actions settle on the
 * provider's answer.
 */
const field = (report: unknown, name: string) =>
  typeof report === 'object' && report !== null && Object.hasOwn(report, name) ? (report as Record<string, unknown>)[name] : undefined

/** How close a reported position must come to a seek for it to confirm: players report position coarsely. */
const seekToleranceSeconds = 2

/**
 * A player's position now, in seconds: the reported position, counted forward from when it was measured while playing
 * (HAK-161). Null without a position, or with a playing position and no time it was measured.
 */
export function projectedPosition(report: unknown, now = Date.now()) {
  const position = field(report, 'position')
  if (typeof position !== 'number') return null
  if (field(report, 'state') !== 'playing') return position
  const measured = field(report, 'positionAt')
  const at = typeof measured === 'string' ? Date.parse(measured) : NaN
  return Number.isFinite(at) ? position + Math.max(0, now - at) / 1000 : null
}

const coverPositionTolerance = 5
/** A fan's speed step: Home Assistant rounds a percentage to the fan's nearest speed, so a speed confirms within one step. */
const fanSpeedTolerance = (report: unknown) => {
  const step = field(report, 'speedStep')
  return typeof step === 'number' && step >= 1 && step <= 100 ? step : 1
}

/** Whether a group's report lists the member in the power asked for. */
/** A warmth (kelvin, min, max) within 1.5% of the kelvin asked for, clamped to the light's range. */
function warmthConfirmed(args: Record<string, unknown>, warmth: unknown) {
  const kelvin = field(warmth, 'kelvin'), min = field(warmth, 'min'), max = field(warmth, 'max')
  if (typeof kelvin !== 'number' || typeof min !== 'number' || typeof max !== 'number') return false
  const wanted = Math.min(max, Math.max(min, args.kelvin as number))
  return Math.abs(kelvin - wanted) <= wanted * 0.015
}

function memberConfirmed(args: Record<string, unknown>, report: unknown) {
  const items = field(field(report, 'members'), 'items')
  return Array.isArray(items) && items.some(item => field(item, 'key') === args.member && field(item, 'isOn') === args.isOn)
}

const confirmations: Readonly<Record<string, (args: Record<string, unknown>, report: unknown) => boolean>> = {
  'light.power.v1/setPower': (args, report) => field(report, 'isOn') === args.isOn,
  // Level 0 is off. Otherwise the light is on within a percent of the level (Home Assistant keeps brightness in 0-255).
  'light.power.v1/setLevel': (args, report) => args.level === 0
    ? field(report, 'isOn') === false
    : field(report, 'isOn') === true && typeof field(report, 'level') === 'number' && Math.abs((field(report, 'level') as number) - (args.level as number)) <= 1,
  // Lights (ADR-033 amendment, lights): power and level as on light.power.v1. Warmth confirms within 1.5% of the
  // kelvin asked for, clamped to the light's range: Home Assistant keeps many lights in mireds, a step of about 40 K at
  // the cool end. An effect confirms when it is the light's effect.
  'light.control.v1/setPower': (args, report) => field(report, 'isOn') === args.isOn,
  // A light that doesn't dim (a Light slider on an on/off bulb) only switches: any level above 0 confirms once it is on.
  'light.control.v1/setLevel': (args, report) => args.level === 0
    ? field(report, 'isOn') === false
    : field(report, 'isOn') === true && (field(field(report, 'supports'), 'level') === false
      || typeof field(report, 'level') === 'number' && Math.abs((field(report, 'level') as number) - (args.level as number)) <= 1),
  'light.control.v1/setWarmth': (args, report) => warmthConfirmed(args, field(report, 'warmth')),
  'light.warmth.v1/setWarmth': (args, report) => warmthConfirmed(args, report),
  'light.control.v1/setEffect': (args, report) => field(report, 'effect') === args.effect,
  // Fans (ADR-033 amendment, fans): a speed confirms within the fan's speed step (many fans have 3 to 6 speeds, and
  // Home Assistant rounds a percentage to the nearest); speed 0 confirms as off, and a fan without a speed confirms on.
  'fan.control.v1/setPower': (args, report) => field(report, 'isOn') === args.isOn,
  'fan.control.v1/setSpeed': (args, report) => args.speed === 0
    ? field(report, 'isOn') === false
    : field(report, 'isOn') === true && (field(field(report, 'supports'), 'speed') === false
      || (typeof field(report, 'speed') === 'number' && Math.abs((field(report, 'speed') as number) - (args.speed as number)) <= fanSpeedTolerance(report))),
  'fan.control.v1/setPreset': (args, report) => field(report, 'preset') === args.preset,
  'fan.control.v1/setOscillating': (args, report) => field(report, 'oscillating') === args.oscillating,
  'fan.control.v1/setDirection': (args, report) => field(report, 'direction') === args.direction,
  'fan.control.v1/setMemberPower': memberConfirmed,
  // A group's member (ADR-033 amendment, groups) confirms when the group lists it in the state asked for.
  'control.power.v1/setMemberPower': memberConfirmed,
  'control.level.v1/setMemberPower': memberConfirmed,
  'light.control.v1/setMemberPower': memberConfirmed,
  // Generic controls (ADR-033). A level confirms within a percent, and level 0 confirms as off when the device switches.
  'control.power.v1/setPower': (args, report) => field(report, 'isOn') === args.isOn,
  'control.level.v1/setPower': (args, report) => field(report, 'isOn') === args.isOn,
  'control.level.v1/setLevel': (args, report) => {
    const level = field(report, 'level')
    if (args.level === 0 && typeof field(report, 'isOn') === 'boolean') return field(report, 'isOn') === false
    return typeof level === 'number' && Math.abs(level - (args.level as number)) <= 1
  },
  'control.number.v1/setValue': (args, report) => typeof field(report, 'value') === 'number'
    && Math.abs((field(report, 'value') as number) - (args.value as number)) < 1e-6,
  'control.mode.v1/setMode': (args, report) => field(report, 'mode') === args.mode,
  'media.playback.v1/play': (_args, report) => field(report, 'state') === 'playing',
  'media.playback.v1/pause': (_args, report) => field(report, 'state') === 'paused',
  'media.playback.v1/setVolume': (args, report) => field(report, 'volume') === args.volume,
  'media.playback.v1/setPower': (args, report) => field(report, 'isOn') === args.isOn,
  'media.playback.v1/setShuffle': (args, report) => field(report, 'shuffle') === args.shuffle,
  'media.playback.v1/setRepeat': (args, report) => field(report, 'repeat') === args.repeat,
  'media.playback.v1/setSource': (args, report) => field(report, 'source') === args.source,
  'media.playback.v1/seek': (args, report) => {
    const position = projectedPosition(report)
    return position !== null && Math.abs(position - (args.position as number)) <= seekToleranceSeconds
  },
  // A cover confirms once it is on its way: opening or open, closing or closed. Stop has no confirmation, so it is never
  // skipped against a report that lags the cover; it settles on Home Assistant's answer.
  // A cover stopped partway reports open, so open confirms only when fully open (or with no position to say otherwise).
  'cover.position.v1/open': (_args, report) => field(report, 'state') === 'opening'
    || (field(report, 'state') === 'open' && (field(report, 'position') ?? 100) === 100),
  'cover.position.v1/close': (_args, report) => field(report, 'state') === 'closing' || field(report, 'state') === 'closed',
  // Motors stop near a position rather than on it, and Home Assistant doesn't say how finely a cover can stop, so a
  // position confirms within 5.
  'cover.position.v1/setPosition': (args, report) => typeof field(report, 'position') === 'number'
    && Math.abs((field(report, 'position') as number) - (args.position as number)) <= coverPositionTolerance,
  'climate.control.v1/setPower': (args, report) => field(report, 'isOn') === args.isOn,
  // A target confirms within a hundredth, since providers round to their own step.
  'climate.control.v1/setTarget': (args, report) => typeof field(report, 'target') === 'number'
    && Math.abs((field(report, 'target') as number) - (args.target as number)) < 0.01 + 1e-9,
  'climate.control.v1/setMode': (args, report) => field(report, 'mode') === args.mode,
  'climate.control.v1/setFanMode': (args, report) => field(report, 'fanMode') === args.fanMode,
  'climate.control.v1/setSwing': (args, report) => field(report, 'swing') === args.swing,
  'climate.control.v1/setSwingHorizontal': (args, report) => field(report, 'swingHorizontal') === args.swingHorizontal,
}

/**
 * After dispatch only: a command also confirms once the device reports that it is on its way to the requested value.
 * A cover can take a minute to travel, longer than a command lives, so a position confirms as soon as the cover moves
 * toward it. These never skip a dispatch: a cover already moving the same way may be headed past the target.
 */
const underway: Readonly<Record<string, (args: Record<string, unknown>, report: unknown) => boolean>> = {
  'cover.position.v1/setPosition': (args, report) => {
    const position = field(report, 'position')
    const state = field(report, 'state')
    if (typeof position !== 'number') return false
    return (state === 'opening' && position < (args.position as number)) || (state === 'closing' && position > (args.position as number))
  },
}

/** The confirmation to wait for after dispatch: the settled value, or the device on its way to it. */
export function dispatchConfirmationFor(capability: string, action: string) {
  const settled = confirmationFor(capability, action)
  const moving = Object.hasOwn(underway, `${capability}/${action}`) ? underway[`${capability}/${action}`] : undefined
  if (!settled || !moving) return settled
  return (args: Record<string, unknown>, report: unknown) => settled(args, report) || moving(args, report)
}

export function confirmationFor(capability: string, action: string) {
  return Object.hasOwn(confirmations, `${capability}/${action}`) ? confirmations[`${capability}/${action}`] : undefined
}
