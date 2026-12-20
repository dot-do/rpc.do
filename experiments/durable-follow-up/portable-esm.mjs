import ts from 'typescript'

class PortableProfileError extends Error {
  constructor(node) {
    super('Outside the portable ESM fixture profile')
    if (node) {
      const file = node.getSourceFile()
      const at = file.getLineAndCharacterOfPosition(node.getStart(file))
      this.generated = { file: './' + file.fileName, line: at.line + 1, column: at.character + 1 }
    }
  }
}
function demand(condition, node) {
  if (!condition) throw new PortableProfileError(node)
}
const tag = (node, kind) => node?.kind === ts.SyntaxKind[kind]
// Reviewed binding names, avoiding unsupported JS early-error rules in this pilot.
const fixtureNames = new Set(['count', 'set', 'n', 'value', 'mutate', 'run', 'observe'])
const ident = (node, text) => tag(node, 'Identifier') && fixtureNames.has(node.text) &&
  (text === undefined || node.text === text)
const decimal = (node) => {
  demand(tag(node, 'NumericLiteral') && /^(0|[1-9][0-9]{0,3})$/.test(node.getText()), node)
  return Number(node.getText())
}
const modifiers = (node, kinds) => (node.modifiers ?? []).map((m) => m.kind).join() === kinds.map((k) => ts.SyntaxKind[k]).join()
const parse = (name, source) => {
  demand(typeof source === 'string' && source.length <= 2048)
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
  demand(!file.parseDiagnostics.length)
  return file.statements
}

export function lowerLinkedFixture(sources) {
  const extension = Object.hasOwn(sources, './entry.mjs') ? 'mjs' : 'js'
  const entry = './entry.' + extension
  const state = './state.' + extension
  demand(Object.keys(sources).sort().join() === entry + ',' + state)
  const provider = parse(state, sources[state])
  const consumer = parse(entry, sources[entry])
  demand(provider.length === 2 && consumer.length === 2)
  const [variable, setter] = provider
  const [dep, exportFn] = consumer
  demand(tag(variable, 'VariableStatement') && modifiers(variable, ['ExportKeyword']) &&
    (variable.declarationList.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Let &&
    variable.declarationList.declarations.length === 1, variable)
  const [binding] = variable.declarationList.declarations
  demand(ident(binding.name) && !binding.type && !binding.exclamationToken)
  const initial = decimal(binding.initializer)
  demand(tag(setter, 'FunctionDeclaration') && modifiers(setter, ['ExportKeyword']) &&
    ident(setter.name) && setter.name.text !== binding.name.text && !setter.typeParameters && !setter.type &&
    !setter.asteriskToken && setter.parameters.length === 1 && setter.body?.statements.length === 1, setter)
  const [param] = setter.parameters
  demand(ident(param.name) && !param.type && !param.questionToken && !param.initializer && !param.dotDotDotToken &&
    param.name.text !== binding.name.text && !param.modifiers?.length)
  const [effect] = setter.body.statements
  demand(tag(effect, 'ExpressionStatement') && tag(effect.expression, 'BinaryExpression') &&
    tag(effect.expression.operatorToken, 'EqualsToken') && ident(effect.expression.left, binding.name.text) &&
    ident(effect.expression.right, param.name.text))
  demand(tag(dep, 'ImportDeclaration') && !dep.attributes && tag(dep.moduleSpecifier, 'StringLiteral') &&
    dep.moduleSpecifier.text === state && !dep.importClause?.name && !dep.importClause?.isTypeOnly &&
    tag(dep.importClause?.namedBindings, 'NamedImports'), dep)
  const imports = dep.importClause.namedBindings.elements
  demand(imports.length === 2 && imports.every((e) => !e.isTypeOnly && ident(e.name) &&
    (!e.propertyName || ident(e.propertyName))))
  const byExport = new Map(imports.map((e) => [(e.propertyName ?? e.name).text, e.name.text]))
  const cell = byExport.get(binding.name.text)
  const write = byExport.get(setter.name.text)
  demand(cell && write && cell !== write)
  demand(tag(exportFn, 'FunctionDeclaration') && modifiers(exportFn, ['ExportKeyword']) &&
    ident(exportFn.name, 'run') && cell !== 'run' && write !== 'run' && !exportFn.type && !exportFn.typeParameters &&
    !exportFn.asteriskToken && exportFn.parameters.length === 0 &&
    exportFn.body?.statements.length > 0 && exportFn.body.statements.length <= 16, exportFn)
  // Only explicit record reads and bounded setter arguments. Imported aliases
  // resolve to the defining binding; there is no copied import value.
  const steps = exportFn.body.statements.map((stmt) => {
    demand(tag(stmt, 'ExpressionStatement') && tag(stmt.expression, 'CallExpression') &&
      !stmt.expression.questionDotToken && !stmt.expression.typeArguments && stmt.expression.arguments.length === 1, stmt)
    const call = stmt.expression
    if (ident(call.expression, write)) return ['write', decimal(call.arguments[0])]
    demand(cell !== 'observe' && write !== 'observe' && ident(call.expression, 'observe') && ident(call.arguments[0], cell), call)
    return ['read']
  })
  return { format: 'portable-esm-live-binding/1', initial, steps }
}

// Only operates on an already admitted IR. The host records ordered observations;
// values and mutable state are local to this invocation and never JS closures.
export function runLinkedFixture({ initial, steps }, observe) {
  let cell = initial
  for (const [op, value] of steps) {
    if (op === 'write') cell = value
    else observe(cell)
  }
}
