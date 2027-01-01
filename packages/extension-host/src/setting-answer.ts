// What a module's `options` answered for a setting's search (doc 12, HAK-842), kept to what Studio can show. The server,
// `haku dev` and the testing kit read it here, so an author hears about what Haku would leave out.
import { choiceCodeMax, connectionSettingValueIssue, settingFieldsText, settingForm } from '@haku/contracts'
import type { V1ExtensionSettingField, V1IntegrationSettingAnswer, V1IntegrationSettingOption } from '@haku/contracts'

const optionsMax = 50
const tryMax = 4
type SearchSetting = { fields?: V1ExtensionSettingField[]; forms?: { key: string; fields: V1ExtensionSettingField[] }[] }
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Reads the answer for `form`, null for a setting without forms. Throws a sentence when it isn't an answer at all. */
export function readSettingAnswer(setting: SearchSetting, form: string | null, value: unknown): { answer: V1IntegrationSettingAnswer; problems: string[] } {
  const given = Array.isArray(value) ? { options: value as unknown[] } : value
  if (!isRecord(given) || !Array.isArray(given.options)) throw new Error('options must return a list, or an object with options.')
  const problems: string[] = []
  /** Text Studio can show, or undefined. `where` says what it was when it is there and no good. */
  const text = (item: unknown, max: number, where: string) => {
    if (item === undefined || item === null || item === '') return undefined
    if (typeof item === 'string' && item.trim() && item.length <= max && !/[\p{Cc}\p{Cs}]/u.test(item)) return item.trim()
    problems.push(`${where} is text of up to ${max} characters.`)
    return undefined
  }
  /** Some of a form's values as the text Studio fills in. */
  const filled = (fields: V1ExtensionSettingField[], values: unknown, where: string) => {
    if (!isRecord(values)) { problems.push(`${where} is an object of the form's fields.`); return undefined }
    const unknown = Object.keys(values).find(key => !fields.some(field => field.key === key))
    if (unknown !== undefined) { problems.push(`${where}: there is no field ${unknown}.`); return undefined }
    const typed = settingFieldsText(fields, values)
    for (const [key, entry] of Object.entries(typed)) {
      const issue = connectionSettingValueIssue(fields.find(field => field.key === key)!, entry)
      if (issue) { problems.push(`${where}: ${issue}`); return undefined }
    }
    if (!Object.keys(typed).length) { problems.push(`${where} fills in nothing.`); return undefined }
    return typed
  }
  const end = (item: unknown, where: string) => {
    if (!isRecord(item)) return undefined
    const shown = text(item.text, 16, `${where}.text`), note = text(item.note, 16, `${where}.note`)
    return shown === undefined ? undefined : { text: shown, ...note ? { note } : {} }
  }
  const nextOf = (item: unknown, where: string) => {
    if (item === undefined || item === null) return undefined
    const next = isRecord(item) ? item : {}
    const nextForm = typeof next.form === 'string' ? next.form : form
    const fields = settingForm(setting, nextForm)
    const label = text(next.label, 40, `${where}.label`), detail = text(next.detail, 120, `${where}.detail`)
    if (!fields?.length || !label) { problems.push(`${where} has a label, fields and the form they belong to.`); return undefined }
    const values = filled(fields, next.fields, `${where}.fields`)
    return values && { label, ...detail ? { detail } : {}, ...nextForm === null ? {} : { form: nextForm }, fields: values }
  }
  const options: V1IntegrationSettingOption[] = []
  const seen = new Set<string>()
  if (given.options.length > optionsMax) problems.push(`Haku keeps the first ${optionsMax} options.`)
  given.options.slice(0, optionsMax).forEach((item, index) => {
    const entry = isRecord(item) ? item : {}
    const where = `options[${index}]`
    const key = text(entry.value, 64, `${where}.value`), label = text(entry.label, 120, `${where}.label`)
    if (!key || !label) { problems.push(`${where} needs a value and a label.`); return }
    if (seen.has(key)) { problems.push(`${where} repeats the value ${key}.`); return }
    seen.add(key)
    const shown = Object.fromEntries(([['detail', 120], ['meta', 32], ['group', 40], ['code', choiceCodeMax], ['note', 40], ['length', 16]] as const)
      .map(([name, max]) => [name, text(entry[name], max, `${where}.${name}`)]).filter(([, found]) => found !== undefined)) as Partial<V1IntegrationSettingOption>
    const start = end(entry.start, `${where}.start`), finish = end(entry.end, `${where}.end`)
    if (!start !== !finish) problems.push(`${where} has a start and an end, or neither.`)
    const next = nextOf(entry.next, `${where}.next`)
    options.push({ value: key, label, ...shown, ...start && finish ? { start, end: finish } : {}, ...next ? { next } : {} })
  })
  const answer: V1IntegrationSettingAnswer = { options }
  const message = text((given as { message?: unknown }).message, 200, 'message')
  if (message) answer.message = message
  const tries = (given as { try?: unknown }).try
  if (tries !== undefined && tries !== null) {
    const fields = settingForm(setting, form)
    if (!Array.isArray(tries) || !fields?.length) problems.push('try is a list of values for the form that was filled in.')
    else {
      if (tries.length > tryMax) problems.push(`Haku keeps the first ${tryMax} of try.`)
      const good = tries.slice(0, tryMax).map((item, index) => filled(fields, item, `try[${index}]`)).filter(item => item !== undefined)
      if (good.length) answer.try = good
    }
  }
  return { answer, problems }
}
