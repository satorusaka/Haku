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
import { capabilityPage, configPage, modulePage, optionDocs, testingPage, widgetPages } from './reference-outline.mjs'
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
const kept = /^(WidgetRef|WidgetExpr|WidgetNode|WidgetAction|WidgetPredicate|WidgetSceneNumber|WidgetTypography|WidgetSceneMark|WidgetScenePaint|WidgetChartPaint|WidgetScenePoint|WidgetHistoryRequest|WidgetChoiceOptions|WidgetPolicy|IconName|string|number|boolean|Runtime\w+)$/

/** A type as the source writes it, or as TypeScript does when the source is too indirect to read. */
function typeText(whole, node) {
  const type = checker.getNonNullableType(whole)
  if (type.isUnion() && type.types.filter(part => part.isStringLiteral()).length > 50) return ['IconName', ...type.types.filter(part => !part.isStringLiteral() && !(part.flags & ts.TypeFlags.TemplateLiteral)).map(part => plainText(part))].join(' | ')
  const written = node && node.getText().replace(/\/\*[\s\S]*?\*\//g, '').replace(/([\w'\])}])\s*\n\s*(?=\w+\??:)/g, '$1; ').replace(/\s+/g, ' ').trim()
  const direct = written && !/NodeOf|Extract<|Omit<|Pick<|Parameters<|NonNullable<|\['/.test(written)
  const text = direct ? /^\w+$/.test(written) && !kept.test(written) && plainText(type, ts.TypeFormatFlags.InTypeAlias).length <= 160 ? plainText(type, ts.TypeFormatFlags.InTypeAlias) : written : plainText(type)
  return text
    .replace(/(?:(?:"[^"]*"|'[^']*')(?: \| )?){50,}/g, 'IconName')
    .replace(/WidgetChartNumber(<S>)?/g, 'number | WidgetRef').replace(/WidgetChartSetting|\bS\b/g, 'WidgetRef').replace(/WidgetChartField/g, 'string')
    .replace(/\bSelect\b/g, '(item) => WidgetRef').replace(/\((item|state): (Fields|ControlScope|Readonly<Record<[^(]*>>)/g, '($1').replace(/\(today: ?WidgetRef\)/, '(today)').replace(/\(key: WidgetRef\)/, '(key)')
    .replace(/<(WidgetRef|Settings)>/g, '').replace(/ *\| *undefined\b|\bundefined *\| */g, '').replace(/IconNameundefined/g, 'IconName').replace(/V2CapabilityDefinition/g, 'CapabilityDefinition').replace(/`(\$\{ ?\w+ ?\}\S?)+`/g, 'string').replace(/ *;? *\}/g, ' }').replace(/ +;/g, ';').replace(/ ;/g, ';').replace(/\{(?=\S)/g, '{ ')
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
  const text = optionDocs[`${name}.${symbol.name}`] ?? (heading === 'Option' && (!name.includes('.') || name.startsWith('plot.')) && !/^(Runtime|StartModule|TestModule)/.test(name) ? optionDocs[symbol.name] : undefined) ?? doc(valueDocs.get(name)?.getProperty(symbol.name) ?? symbol)
  if (!text) missing.push(`${name}.${symbol.name}`)
  return text.replace(/\.$/, '')
}

function table(owner, symbols, heading = 'Option') {
  const required = symbol => !(symbol.flags & ts.SymbolFlags.Optional)
  const rows = [...symbols].sort((a, b) => heading === 'Option' ? required(b) - required(a) : 0).map(symbol => {
    const type = ofProperty(symbol)
    const signature = type.getCallSignatures()[0]
    if (signature && !declaredType(symbol)?.getText().includes('=>')) return [code(cell(call(symbol.name, signature))), '', optionText(owner, symbol, heading)]
    return [code(symbol.name) + (heading === 'Option' && required(symbol) ? ' *' : ''), code(cell(typeText(type, declaredType(symbol)))).replace(/^.{250,}$/, ''), cell(optionText(owner, symbol, heading))]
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

const isArray = type => checker.isArrayType(type) || checker.isTupleType(type)
/** The type a config table is about: `ExtensionConfig` itself, or what sits at a path such as `runtime.network`. */
function configType(config, path) {
  let type = typeOf(config)
  for (const name of path.split('.').filter(Boolean)) {
    type = checker.getNonNullableType(ofProperty(type.getProperty(name)))
    if (isArray(type)) type = checker.getTypeArguments(type)[0]
  }
  return type
}
/** A table of haku.config.ts. A key with a table of its own links to it. */
function configTable(config, { path, title }, tables) {
  // In the order the outline describes them.
  const place = symbol => Object.keys(optionDocs).indexOf(`config.${path ? `${path}.` : ''}${symbol.name}`)
  const rows = checker.getPropertiesOfType(configType(config, path)).sort((a, b) => place(a) - place(b)).map(symbol => {
    const key = path ? `${path}.${symbol.name}` : symbol.name
    const text = optionDocs[`config.${key}`]
    if (!text) missing.push(`config.${key}`)
    const own = tables.find(entry => entry.path === key)
    const type = ofProperty(symbol)
    const plain = checker.getNonNullableType(type)
    const written = own ? `[${isArray(plain) ? 'list' : 'object'}](#${own.title.toLowerCase().replaceAll(' ', '-')})` : code(cell(isArray(plain) && typeText(type).length > 100 ? 'list' : typeText(type)))
    return `| ${code(symbol.name)}${symbol.flags & ts.SymbolFlags.Optional ? '' : ' *'} | ${written} | ${text} |`
  })
  return [`## ${title}`, `| Key | Type | |\n| --- | --- | --- |\n${rows.join('\n')}`].join('\n\n')
}

/** A declaration with its comments, as the SDK's source has it. */
const asWritten = node => {
  const indent = ' '.repeat(ts.getLineAndCharacterOfPosition(node.getSourceFile(), node.getStart()).character)
  return authorText(node.getText()).split('\n').map(line => line.startsWith(indent) ? line.slice(indent.length) : line).join('\n').replace(/^export type /, 'type ')
}
/** The unexported types a declaration is made of, which its page has to show too. */
const parts = node => node.getSourceFile().statements.filter(other => ts.isTypeAliasDeclaration(other) &&
  !other.modifiers?.length && new RegExp(`\\b${other.name.text}\\b`).test(node.getText().replace(/'[^']*'|\/\*[\s\S]*?\*\//g, '')))
const answer = signature => typeText(signature.getReturnType(), signature.declaration?.type).replace(/ \| Promise<.*>$/, '').replace(/^never$/, 'void')
/** A handler, or something a module calls: how it is written, and what it does. */
function member(owner, symbol, heading = '###', prefix = '') {
  const type = checker.getNonNullableType(ofProperty(symbol))
  const signature = type.getCallSignatures()[0]
  const title = `${heading} ${prefix}${symbol.name}`
  const text = optionDocs[`${owner}.${symbol.name}`] ?? doc(symbol)
  if (!text) missing.push(`${owner}.${symbol.name}`)
  if (signature) return [title, '', '```ts', `${prefix}${call(symbol.name, signature)}: ${answer(signature)}`, '```', '', text].join('\n')
  const members = checker.getPropertiesOfType(type)
  if (!members.some(item => ofProperty(item).getCallSignatures().length)) return [title, '', '```ts', `${prefix}${symbol.name}: ${typeText(ofProperty(symbol), declaredType(symbol))}`, '```', '', text].join('\n')
  return [title, '', text, '', '```ts', asWritten(symbol.valueDeclaration).replace(/^readonly /, ''), '```'].join('\n')
}

/** What a report or an argument holds, in one line. */
function schemaText(schema, nested = false) {
  const nullable = schema.nullable ? ' or null' : ''
  const range = schema.minimum !== undefined && schema.maximum !== undefined && schema.maximum < 100_000 ? `, ${schema.minimum.toLocaleString('en')} to ${schema.maximum.toLocaleString('en')}` : ''
  if (schema.type === 'boolean') return schema.nullable ? 'true, false or null' : 'true or false'
  if (schema.enum) return schema.enum.map(value => code(value)).join(', ') + nullable
  if (schema.type === 'object') return nested ? `\`{ ${Object.keys(schema.properties).join(', ')} }\`${nullable}` : 'object'
  if (schema.type === 'array') return `up to ${schema.maxItems} of ${schemaText(schema.items, true)}${nullable}`
  if (schema.type === 'map') return `${schemaText(schema.values, true)} for each key${nullable}`
  return { string: 'text', integer: 'whole number', number: 'number' }[schema.type] + range + nullable
}
function capability(name) {
  const { report, actions } = standardRegistry[name]
  const text = capabilityPage.docs[name]
  if (!text) throw Error(`Say what ${name} is in reference-outline.mjs.`)
  const fields = Object.entries(report.properties).map(([field, schema]) => `| ${code(field)}${report.required?.includes(field) ? ' *' : ''} | ${cell(schemaText(schema, true))} |`)
  const actionRows = Object.entries(actions).map(([action, { args }]) => `| ${code(action)} | ${cell(Object.entries(args.properties).map(([arg, schema]) => `${code(arg)}: ${schemaText(schema, true)}`).join('<br/>') || 'Nothing')} |`)
  return [`### ${name}`, text, ...(fields.length ? [`| Field | Holds |\n| --- | --- |\n${fields.join('\n')}`] : []),
    ...(actionRows.length ? [`| Action | Takes |\n| --- | --- |\n${actionRows.join('\n')}`] : [])].join('\n\n')
}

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
  const config = exportsOf('extension.ts').get('ExtensionConfig')
  pages.set('reference/config.md', page(configPage, ...configPage.tables.map(entry => configTable(config, entry, configPage.tables))))

  const runtime = exportsOf('runtime-module.ts')
  const module = typeOf(runtime.get('RuntimeModule')), context = typeOf(runtime.get('RuntimeContext'))
  const types = new Set([...runtime].filter(([name, symbol]) => name.startsWith('Runtime') && symbol.flags & ts.SymbolFlags.TypeAlias && !['RuntimeModule', 'RuntimeContext'].includes(name)).map(([name]) => name))
  pages.set('reference/modules.md', page(modulePage,
    '## Handlers', ...checker.getPropertiesOfType(module).map(symbol => member('RuntimeModule', symbol)),
    '## ctx', modulePage.ctx, ...checker.getPropertiesOfType(context).map(symbol => member('RuntimeContext', symbol, '###', 'ctx.')),
    '## Types', ...[...types].map(name => {
      const symbol = runtime.get(name)
      return [`### ${name}`, doc(symbol), `\`\`\`ts\n${[symbol.declarations[0], ...parts(symbol.declarations[0])].map(asWritten).join('\n')}\n\`\`\``].filter(Boolean).join('\n\n')
    })))

  const testing = exportsOf('testing.ts')
  const started = checker.getAwaitedType(checker.getTypeOfSymbolAtLocation(testing.get('startModule'), testing.get('startModule').valueDeclaration).getCallSignatures()[0].getReturnType())
  pages.set('reference/testing.md', page(testingPage, '## startModule', testingPage.start, typeTable(testing.get('StartModuleOptions')),
    '## What it returns', table('TestModule', checker.getPropertiesOfType(started).filter(symbol => !symbol.name.startsWith('__@')), 'Name'),
    '## reportProblem', doc(testing.get('reportProblem')), '## ModuleError', doc(testing.get('ModuleError'))))

  const known = new Set(Object.keys(standardRegistry))
  pages.set('reference/capabilities.md', page(capabilityPage, ...capabilityPage.groups.flatMap(({ title, names }) => [`## ${title}`, ...names.map(name => {
    if (!known.delete(name)) throw Error(`reference-outline.mjs lists ${name} twice, or Haku doesn't have it.`)
    return capability(name)
  })])))
  if (known.size) throw Error(`Add ${[...known].join(', ')} to reference-outline.mjs.`)
  if (missing.length) throw Error(`Say what these do, in a doc comment or in optionDocs: ${missing.join(', ')}`)
  return pages
}

if (process.argv[1] === fileURLToPath(import.meta.url)) for (const [path, text] of referencePages()) await writeFile(join(guide, path), text)
