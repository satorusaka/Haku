// Writes the reference pages of the guide from the SDK's own code: node packages/sdk/scripts/docs/reference.mjs
//
// A function's description is its doc comment, and its options are the properties of its type with theirs. Commit what it
// writes: a test fails when the pages are out of date.
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { standardRegistry } from '@haku/contracts/widgets'
import { guide } from './pages.mjs'
import { capabilityGroups, configPages, modulePages, optionDocs, testingSections, widgetPages } from './reference-outline.mjs'
import { authorText } from './author-text.mjs'

const packages = fileURLToPath(new URL('../../..', import.meta.url))
const source = name => join(packages, 'sdk/src', name)
const program = ts.createProgram([source('widgets/index.ts'), source('runtime-module.ts'), source('extension.ts'), source('testing.ts')], {
  target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext,
  allowImportingTsExtensions: true, noEmit: true, strict: true, skipLibCheck: true, types: ['node'],
})
const checker = program.getTypeChecker()

/** What a file exports, by name. */
function exportsOf(name) {
  const file = program.getSourceFile(source(name))
  return new Map(checker.getExportsOfModule(checker.getSymbolAtLocation(file)).map(symbol =>
    [symbol.name, symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol]))
}

const doc = symbol => authorText(ts.displayPartsToString(symbol.getDocumentationComment(checker))).replace(/\s*\n\s*/g, ' ').trim()
const cell = text => text.replaceAll('|', '\\|')
const code = text => `\`${text}\``

const plainText = (type, flags = 0) => checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseSingleQuotesForStringLiteralType | flags)
/** The names a page keeps, because its Types section explains them. Any other alias is written out when it is short. */
const kept = /^(WidgetRef|WidgetExpr|WidgetNode|WidgetAction|WidgetPredicate|WidgetSceneNumber|WidgetTypography|WidgetSceneMark|WidgetScenePaint|WidgetScenePoint|WidgetHistoryRequest|WidgetChoiceOptions|WidgetPolicy|IconName|string|number|boolean|RuntimePhotoImage|RuntimePhotoPick)$/

/** A type as the source writes it, or as TypeScript does when the source is too indirect to read. */
function typeText(whole, node) {
  const type = checker.getNonNullableType(whole)
  if (type.isUnion() && type.types.filter(part => part.isStringLiteral()).length > 50) return ['IconName', ...type.types.filter(part => !part.isStringLiteral()).map(part => plainText(part))].join(' | ')
  const written = node && node.getText().replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').trim()
  const direct = written && !/NodeOf|Extract<|Omit<|Pick<|Parameters<|NonNullable<|\['/.test(written)
  const text = direct ? /^\w+$/.test(written) && !kept.test(written) && plainText(type, ts.TypeFormatFlags.InTypeAlias).length <= 160 ? plainText(type, ts.TypeFormatFlags.InTypeAlias) : written : plainText(type)
  return text
    .replace(/(?:(?:"[^"]*"|'[^']*')(?: \| )?){50,}/g, 'IconName')
    .replace(/WidgetChartNumber(<S>)?/g, 'number | WidgetRef').replace(/WidgetChartSetting|\bS\b/g, 'WidgetRef').replace(/WidgetChartField/g, 'string')
    .replace(/\bSelect\b/g, '(item) => WidgetRef').replace(/\((item|state): (Fields|ControlScope|Readonly<Record<[^(]*>>)/g, '($1').replace(/\(today: ?WidgetRef\)/, '(today)').replace(/\(key: WidgetRef\)/, '(key)')
    .replace(/<(WidgetRef|Settings)>/g, '').replace(/ *\| *undefined\b|\bundefined *\| */g, '').replace(/IconNameundefined/g, 'IconName').replace(/`(\$\{ ?\w+ ?\}\S?)+`/g, 'string').replace(/ *;? *\}/g, ' }').replace(/ +;/g, ';').replace(/ ;/g, ';').replace(/\{(?=\S)/g, '{ ')
    .replace(/(['\w])\|(?=['\w])/g, '$1 | ').trim()
}

const declaredType = symbol => symbol.valueDeclaration?.type
const ofProperty = symbol => checker.getTypeOfSymbolAtLocation(symbol, symbol.valueDeclaration ?? symbol.declarations?.[0] ?? program.getSourceFile(source('extension.ts')))

/** The comments on Haku's own values, by function: their types here are made from these tables. */
const valueDocs = new Map(program.getSourceFiles().flatMap(file => file.fileName.includes('contracts/src/widgets/')
  ? checker.getExportsOfModule(checker.getSymbolAtLocation(file) ?? { exports: new Map() }) : [])
  .filter(symbol => /^widget(Clock|Sun)Fields$|^widgetClockWeekDay$/.test(symbol.name))
  .map(symbol => [{ widgetClockFields: 'clock', widgetSunFields: 'sun', widgetClockWeekDay: 'clockWeekDay' }[symbol.name], ofProperty(symbol)]))

/** What the outline says about an option, for one function or for all, or else its doc comment. */
const missing = []
function optionText(name, symbol, heading) {
  const text = optionDocs[`${name}.${symbol.name}`] ?? (heading === 'Option' ? optionDocs[symbol.name] : undefined) ?? doc(valueDocs.get(name)?.getProperty(symbol.name) ?? symbol)
  if (!text) missing.push(`${name}.${symbol.name}`)
  return text.replace(/\.$/, '')
}

function table(owner, symbols, heading = 'Option') {
  const required = symbol => !(symbol.flags & ts.SymbolFlags.Optional)
  const rows = [...symbols].sort((a, b) => heading === 'Option' ? required(b) - required(a) : 0).map(symbol => {
    const type = ofProperty(symbol)
    const signature = type.getCallSignatures()[0]
    if (signature && !declaredType(symbol)?.getText().includes('=>')) return [code(call(symbol.name, signature)), '', optionText(owner, symbol, heading)]
    return [code(symbol.name) + (heading === 'Option' && required(symbol) ? ' *' : ''), code(cell(typeText(type, declaredType(symbol)))), cell(optionText(owner, symbol, heading))]
  })
  // Haku's own values are all references, which their entry says.
  const typed = heading === 'Option' || rows.some(([, type]) => type && !/^`(WidgetRef|\{ ref: .*)`$/.test(type))
  return [
    typed ? `| ${heading} | Type | |` : `| ${heading} | |`, typed ? '| --- | --- | --- |' : '| --- | --- |',
    ...rows.map(([name, type, text]) => typed ? `| ${name} | ${type} | ${text} |` : `| ${cell(name)} | ${cell(text)} |`),
  ].join('\n')
}

/** The properties of a type that a table should show, or undefined for one that reads better by name. */
function optionsOf(type) {
  const plain = checker.getNonNullableType(type)
  const parts = (plain.isUnion() ? plain.types : [plain]).filter(part => !(part.flags & ts.TypeFlags.BooleanLike))
  if (!parts.every(part => part.flags & ts.TypeFlags.Object || part.isIntersection())) return undefined
  if (parts.some(part => part.getCallSignatures().length || checker.isArrayType(part) || checker.isTupleType(part) || part.getStringIndexType())) return undefined
  const found = new Map(parts.flatMap(part => checker.getPropertiesOfType(part)).map(symbol => [symbol.name, symbol]))
  // Every part of a layout takes these, and `when`, `modify` and `optional` set them.
  if (found.has('modifiers')) for (const name of ['when', 'modifiers', 'priority', 'accent', 'redact']) found.delete(name)
  // A reference with something extra is still a reference.
  if (found.size === 1 && found.has('ref')) return undefined
  return found.size ? [...found.values()] : undefined
}

function call(name, signature) {
  const seen = new Set()
  const parameters = signature.getParameters().map(symbol => {
    const node = symbol.valueDeclaration
    const optional = node.questionToken || node.initializer ? '?' : ''
    const label = `${node.dotDotDotToken ? '...' : ''}${ts.isIdentifier(node.name) ? symbol.name.replace(/^_/, '') : 'options'}${optional}`
    const type = checker.getTypeOfSymbolAtLocation(symbol, node)
    if (seen.has(label)) return 'extra'
    seen.add(label)
    if (label.startsWith('options')) return label
    const text = !type.isTypeParameter() ? typeText(type, node.type) : checker.getBaseConstraintOfType(type)?.flags & ts.TypeFlags.String ? 'string' : ''
    return !text || text.length > 90 || /Variant|keyof/.test(text) ? label : `${label}: ${text}`
  })
  return `${name}(${parameters.join(', ')})`
}

/** One function or value: how to call it, what it does, and its options. */
function entry(name, symbol) {
  const type = checker.getTypeOfSymbolAtLocation(symbol, symbol.valueDeclaration)
  const signature = type.getCallSignatures()[0]
  const lines = [`### ${name}`, '']
  if (!doc(symbol)) throw Error(`${name} has no doc comment.`)
  if (!signature) {
    const names = checker.getPropertiesOfType(type)
    const calls = names.flatMap(member => {
      const options = ofProperty(member).getCallSignatures()[0]?.getParameters().find(parameter => parameter.name === 'options')
      const found = options && optionsOf(checker.getTypeOfSymbolAtLocation(options, options.valueDeclaration))
      return found ? ['', `#### ${name}.${member.name}`, '', table(`${name}.${member.name}`, found)] : []
    })
    return [...lines, doc(symbol), ...(names.length > 1 ? ['', table(name, names, 'Name')] : []), ...calls].join('\n')
  }
  lines.push('```ts', call(name, signature), '```', '', doc(symbol))
  for (const parameter of signature.getParameters()) {
    if (ts.isIdentifier(parameter.valueDeclaration.name) && !/^(options|definition)$/.test(parameter.name)) continue
    const options = optionsOf(checker.getTypeOfSymbolAtLocation(parameter, parameter.valueDeclaration))
    if (options) lines.push('', table(name, options))
  }
  return lines.join('\n')
}

const typeOf = symbol => checker.getDeclaredTypeOfSymbol(symbol)
const typeTable = (symbol, heading) => table(symbol.name, checker.getPropertiesOfType(typeOf(symbol)), heading)
const page = ({ title, description, note }, ...sections) => `---\ntitle: ${title}\ndescription: ${description}\n---\n\n${[note, ...sections].filter(Boolean).join('\n\n')}\n`

/** Every page, by its path in the guide. */
export function referencePages() {
  const pages = new Map()
  const widgets = exportsOf('widgets/index.ts')
  const left = new Set([...widgets].filter(([, symbol]) => symbol.flags & (ts.SymbolFlags.Function | ts.SymbolFlags.Variable)).map(([name]) => name))
  for (const [path, outline] of Object.entries(widgetPages)) {
    pages.set(path, page(outline, ...outline.sections.map(({ title, names, text }) => [`## ${title}`, ...(text ? [text] : []), ...(names ?? []).map(name => {
      if (!left.delete(name)) throw Error(`reference-outline.mjs lists ${name} twice, or the SDK doesn't export it.`)
      return entry(name, widgets.get(name))
    })].join('\n\n'))))
  }
  if (left.size) throw Error(`Add ${[...left].join(', ')} to reference-outline.mjs.`)
  if (missing.length) throw Error(`Say what these do, in a doc comment or in optionDocs: ${missing.join(', ')}`)
  return pages
}

if (process.argv[1] === fileURLToPath(import.meta.url)) for (const [path, text] of referencePages()) await writeFile(join(guide, path), text)
