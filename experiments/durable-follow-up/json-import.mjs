import ts from 'typescript'

// A host-policy experiment: the entire byte source is an explicit in-memory
// bundle. Only default and namespace imports with exactly type:'json' exist.
// No fallback/resolver, arbitrary JSON shape, mutation, or object export.
export const jsonImportFormat = 'portable-esm-static-json-import/1'
const jsId = (v) => typeof v === 'string' && /^\.\/[a-z][a-z0-9]{0,23}\.mjs$/.test(v)
const jsonId = (v) => typeof v === 'string' && /^\.\/[a-z][a-z0-9]{0,23}\.json$/.test(v)
const aliasName = (v) => typeof v === 'string' && /^[a-z][a-z0-9]{0,23}$/.test(v) && v !== 'observe'
const exact = (v, fields) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join() === fields
const tuple = (v, n) => Array.isArray(v) && v.length === n
const check = (ok, message) => { if (!ok) throw Error(message) }
const id = (node) => {
  check(node && ts.isIdentifier(node) && aliasName(node.text), 'Invalid JSON fixture alias')
  return node.text
}

function parseJsonFixture(bytes) {
  check(typeof bytes === 'string' && bytes.length <= 128 &&
    /^[ \t\r\n]*\{[ \t\r\n]*"count"[ \t\r\n]*:[ \t\r\n]*(0|[1-9][0-9]{0,3})[ \t\r\n]*\}[ \t\r\n]*$/.test(bytes),
  'Invalid JSON fixture bytes')
  return JSON.parse(bytes).count
}

function lowerJsonObservation(node) {
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken) {
    const operand = (expr) => {
      if (ts.isPropertyAccessExpression(expr) && !expr.questionDotToken && expr.name.text === 'default') {
        return ['default', id(expr.expression)]
      }
      return ['alias', id(expr)]
    }
    return ['same', operand(node.left), operand(node.right)]
  }
  check(ts.isPropertyAccessExpression(node) && !node.questionDotToken && node.name.text === 'count',
    'Unsupported JSON module observation')
  return ['count', id(node.expression)]
}

export function compileJsonImportBundle(sources, entry) {
  check(jsId(entry) && Object.hasOwn(sources, entry), 'Invalid JSON bundle entry')
  const entries = Object.entries(sources)
  check(entries.length >= 2 && entries.length <= 5 && entries.every(([name]) => name === entry || jsonId(name)),
    'Expected a single source-text importer and an in-memory JSON bundle')
  const modules = entries.filter(([name]) => name !== entry).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
  const input = sources[entry]
  check(typeof input === 'string' && input.length <= 4096, 'Invalid JSON importer source')
  const file = ts.createSourceFile(entry, input, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
  check(!file.parseDiagnostics.length && file.statements.length <= 32, 'Invalid JSON importer syntax')
  const imports = [], observations = []
  for (const stmt of file.statements) {
    if (ts.isImportDeclaration(stmt)) {
      const attributes = stmt.attributes, clause = stmt.importClause
      const attribute = attributes?.elements?.[0]
      check(attributes?.token === ts.SyntaxKind.WithKeyword && attributes.elements.length === 1 &&
        ts.isIdentifier(attribute.name) && attribute.name.text === 'type' &&
        ts.isStringLiteral(attribute.value) && attribute.value.text === 'json',
      'JSON import requires exactly with { type: "json" }')
      check(clause && !clause.isTypeOnly && ts.isStringLiteral(stmt.moduleSpecifier) && jsonId(stmt.moduleSpecifier.text),
        'Invalid static JSON bundle request')
      const url = stmt.moduleSpecifier.text
      if (clause.name) imports.push([url, 'json', 'default', id(clause.name)])
      if (clause.namedBindings) {
        check(ts.isNamespaceImport(clause.namedBindings), 'JSON supports default and namespace imports only')
        imports.push([url, 'json', 'namespace', id(clause.namedBindings.name)])
      }
    } else {
      check(ts.isExpressionStatement(stmt), 'Unsupported JSON importer statement')
      const call = stmt.expression
      check(ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
        ts.isIdentifier(call.expression) && call.expression.text === 'observe' && call.arguments.length === 1,
      'Expected bounded JSON observation')
      observations.push(lowerJsonObservation(call.arguments[0]))
    }
  }
  const plan = { format: jsonImportFormat, entry, modules, imports, observations }
  admitJsonBundle(plan)
  return plan
}

function admitJsonBundle(plan) {
  check(exact(plan, 'entry,format,imports,modules,observations') && plan.format === jsonImportFormat && jsId(plan.entry) &&
    Array.isArray(plan.modules) && plan.modules.length >= 1 && plan.modules.length <= 4 &&
    Array.isArray(plan.imports) && plan.imports.length >= 1 && plan.imports.length <= 16 &&
    Array.isArray(plan.observations) && plan.observations.length <= 16, 'Invalid JSON import artifact')
  const records = new Map(), bindings = new Map()
  let previous = ''
  for (const module of plan.modules) {
    check(tuple(module, 2) && jsonId(module[0]) && previous < module[0], 'Invalid JSON bundle module identity')
    previous = module[0]
    const object = Object.freeze({ count: parseJsonFixture(module[1]) })
    records.set(module[0], { object, namespace: Object.freeze({ default: object }) })
  }
  for (const request of plan.imports) {
    check(tuple(request, 4) && records.has(request[0]) && request[1] === 'json' &&
      ['default', 'namespace'].includes(request[2]) && aliasName(request[3]) && !bindings.has(request[3]),
    'Invalid linked JSON import/attribute')
    bindings.set(request[3], { module: request[0], kind: request[2] })
  }
  const operand = (token) => {
    check(tuple(token, 2) && bindings.has(token[1]) &&
      (token[0] === 'alias' || token[0] === 'default' && bindings.get(token[1]).kind === 'namespace'),
    'Invalid JSON identity operand')
  }
  for (const op of plan.observations) {
    if (op?.[0] === 'same') {
      check(tuple(op, 3), 'Invalid JSON identity observation')
      operand(op[1]); operand(op[2])
    } else check(tuple(op, 2) && op[0] === 'count' && bindings.get(op[1])?.kind === 'default',
      'Invalid JSON scalar observation')
  }
  return { records, bindings }
}

// Shared static host admission and scalar reads. The linked evaluator owns
// execution order and observation effects; the provider resolves only the
// predeclared JSON fixture bindings and cannot load an external module.
export function prepareJsonImportHost(plan) {
  const { records, bindings } = admitJsonBundle(plan)
  const read = ([kind, name]) => {
    const ref = bindings.get(name), module = records.get(ref.module)
    return kind === 'default' || ref.kind === 'default' ? module.object : module.namespace
  }
  return {
    readObservation([op, lhs, rhs]) {
      return op === 'same' ? read(lhs) === read(rhs) : read(['alias', lhs]).count
    },
  }
}

export function runJsonImportBundle(plan) {
  const host = prepareJsonImportHost(plan)
  return { status: 'ok', trace: plan.observations.map((observation) => [plan.entry, host.readObservation(observation)]) }
}
