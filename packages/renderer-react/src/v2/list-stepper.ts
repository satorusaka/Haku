// The logic of a list stepper (a stepper with `options`): up moves to the next option, down to the previous, with no
// wrap. Plain functions, so they are testable in Node.

/** The text options of a list, in order: anything that is not text is left out. */
export function listOptions(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

/**
 * The option a step lands on, or undefined when the step is not possible (the first option going down, the last going
 * up, or no options). A current value outside the options sits before the first: up goes to the first option, down
 * is disabled.
 */
export function stepOption(options: readonly string[], current: unknown, direction: 1 | -1): string | undefined {
  const index = typeof current === 'string' ? options.indexOf(current) : -1
  const next = index + direction
  return next >= 0 && next < options.length ? options[next] : undefined
}

/** An option as shown: its own name from `labels` when it has one, else the first letter capitalised and underscores read as spaces ("up_down_auto" is "Up down auto"). */
export const optionLabel = (option: string, labels?: Readonly<Record<string, string>>) =>
  labels && Object.hasOwn(labels, option) ? labels[option]! : option.charAt(0).toLocaleUpperCase() + option.slice(1).replaceAll('_', ' ')
