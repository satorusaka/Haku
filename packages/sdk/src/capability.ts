// defineCapability: an extension's capability, with controls typed by its actions (ADR-031, HAK-124).
import type { V2CapabilityDefinition, V2Expression, V2IconName, V2WidgetNode } from '@haku/contracts'

type Scalar =
  | { readonly type: 'boolean'; readonly nullable?: boolean }
  | { readonly type: 'number' | 'integer'; readonly minimum?: number; readonly maximum?: number; readonly nullable?: boolean }
  | { readonly type: 'string'; readonly maxLength: number; readonly enum?: readonly string[]; readonly nullable?: boolean }
type Value = Scalar
  | { readonly type: 'object'; readonly properties: { readonly [field: string]: Value }; readonly required?: readonly string[]; readonly nullable?: boolean }
  | { readonly type: 'array'; readonly items: Value; readonly maxItems: number; readonly nullable?: boolean }
type Arguments = { readonly type: 'object'; readonly properties: { readonly [name: string]: Scalar }; readonly required?: readonly string[] }

/** A capability file's contents, as `defineCapability` accepts it. Write it inline so its action names stay literal. */
export type CapabilitySpec = {
  readonly name: string
  readonly report: { readonly type: 'object'; readonly properties: { readonly [field: string]: Value }; readonly required?: readonly string[] }
  readonly actions: { readonly [action: string]: { readonly args: Arguments } }
}

type Expr = V2Expression
type Common = Pick<V2WidgetNode, 'id' | 'when' | 'accent' | 'priority' | 'transition'>
type ActionName<C extends CapabilitySpec> = keyof C['actions'] & string
type ArgsOf<C extends CapabilitySpec, A extends ActionName<C>> = C['actions'][A]['args']
type Props<C extends CapabilitySpec, A extends ActionName<C>> = ArgsOf<C, A>['properties']
type RequiredOf<C extends CapabilitySpec, A extends ActionName<C>> =
  ArgsOf<C, A>['required'] extends readonly (infer Name)[] ? Name & keyof Props<C, A> & string : never

/** A literal an argument accepts, or an expression the display works out. */
type ArgValue<S extends Scalar> = Exclude<Expr, string | number | boolean | null>
  | (S extends { readonly type: 'boolean' } ? boolean
    : S extends { readonly type: 'number' | 'integer' } ? number
    : S extends { readonly enum: readonly (infer E)[] } ? E
    : string)
  | (S extends { readonly nullable: true } ? null : never)

/** The arguments a button passes to an action: each required one, and any optional ones. */
export type ActionArgs<C extends CapabilitySpec, A extends ActionName<C>> =
  { [N in RequiredOf<C, A>]: ArgValue<Props<C, A>[N]> } & { [N in Exclude<keyof Props<C, A> & string, RequiredOf<C, A>>]?: ArgValue<Props<C, A>[N]> }

/** The name in K when K is exactly one name, otherwise never. */
type Only<K extends string> = [K] extends [never] ? never : { [P in K]: [Exclude<K, P>] extends [never] ? P : never }[K]
/** The argument a toggle, slider or stepper sends its value in: the one required argument, or the only argument. */
type Sent<C extends CapabilitySpec, A extends ActionName<C>> = Only<[RequiredOf<C, A>] extends [never] ? keyof Props<C, A> & string : RequiredOf<C, A>>
/** The actions whose single sent argument is of type T. */
type ActionsSending<C extends CapabilitySpec, T extends Scalar['type']> = {
  [A in ActionName<C>]: [Sent<C, A>] extends [never] ? never : Props<C, A>[Sent<C, A>]['type'] extends T ? A : never
}[ActionName<C>]

type ButtonOptions = Common & { label?: Expr; disabled?: Expr; icon?: V2IconName | { asset: string } }
type ButtonArgs<C extends CapabilitySpec, A extends ActionName<C>> = [RequiredOf<C, A>] extends [never]
  ? [options?: ButtonOptions & { args?: ActionArgs<C, A> }]
  : [options: ButtonOptions & { args: ActionArgs<C, A> }]
type Range = { min: number; max: number; step?: number }

/** Reads a report field: the field's name first, then any nested fields or list positions. */
export type ReportField<C extends CapabilitySpec> = (keyof C['report']['properties'] & string) | `${keyof C['report']['properties'] & string}.${string}`

/** Builders for one widget input bound to this capability. Controls only take actions, and arguments, the capability declares. */
export type CapabilityInput<C extends CapabilitySpec> = {
  readonly input: string
  readonly capability: C['name']
  /** Binds a report field, such as `contrib.bind('total')` for `{ bind: 'contrib.total' }`. */
  bind(field: ReportField<C>): { bind: string }
  /** A button that sends an action with fixed or bound arguments. */
  Button<A extends ActionName<C>>(action: A, ...options: ButtonArgs<C, A>): V2WidgetNode
  /** A switch for an action that takes one true or false value. */
  Toggle(action: ActionsSending<C, 'boolean'>, value: Expr, options?: Common): V2WidgetNode
  /** A slider for an action that takes one number. */
  Slider(action: ActionsSending<C, 'number' | 'integer'>, value: Expr, range: Range, options?: Common & Pick<Extract<V2WidgetNode, { type: 'slider' }>, 'presentation' | 'axis' | 'icons'>): V2WidgetNode
  /** Minus and plus buttons for an action that takes one number. */
  Stepper(action: ActionsSending<C, 'number' | 'integer'>, value: Expr, range: Range, options?: Common): V2WidgetNode
}

export type DefinedCapability<C extends CapabilitySpec = CapabilitySpec> = {
  readonly name: C['name']
  /** The capability file's contents: write it as `<name>.capability.json` and list it in `haku-extension.json`. */
  readonly definition: V2CapabilityDefinition
  /** Builders for a widget input named `input` that takes this capability. */
  input(input: string): CapabilityInput<C>
}

/**
 * Defines a capability for an extension. Use its `name` in a widget's inputs, or pass the capability itself, and build
 * controls with `input(name)` so a wrong action or argument fails to compile. Validation runs in `haku-widget check`.
 */
export function defineCapability<const C extends CapabilitySpec>(spec: C): DefinedCapability<C> {
  const definition = JSON.parse(JSON.stringify(spec)) as V2CapabilityDefinition
  return {
    name: spec.name,
    definition,
    input(input: string): CapabilityInput<C> {
      const range = (value: Expr, { min, max, step = 1 }: Range) => ({ value, min, max, step })
      return {
        input,
        capability: spec.name,
        bind: field => ({ bind: `${input}.${field}` }),
        Button: (action, ...[options]) => {
          const { icon, ...rest } = (options ?? {}) as ButtonOptions & { args?: Record<string, Expr> }
          return { type: 'button', ...rest, ...(icon ? { icon: typeof icon === 'string' ? { name: icon } : icon } : {}), input, action }
        },
        Toggle: (action, value, options = {}) => ({ type: 'toggle', ...options, input, action, value }),
        Slider: (action, value, limits, options = {}) => ({ type: 'slider', ...options, input, action, ...range(value, limits) }),
        Stepper: (action, value, limits, options = {}) => ({ type: 'stepper', ...options, input, action, ...range(value, limits) }),
      }
    },
  }
}

export function isDefinedCapability(value: unknown): value is DefinedCapability {
  return typeof value === 'object' && value !== null && 'definition' in value && 'input' in value
    && typeof (value as DefinedCapability).input === 'function' && typeof (value as DefinedCapability).name === 'string'
}
