import ts from 'typescript'

// Optional structural evidence for one direct, scoped fixture await. This
// verifier has no execution authority and imports neither linker nor runner.
export const asyncTranslationWitnessFormat = 'portable-async-translation/1'
const check = (value, reason) => { if (!value) throw Error(reason) }
const tuple = (value, size) => Array.isArray(value) && value.length === size &&
  Array.from({ length: size }, (_, i) => i).every(i => Object.hasOwn(value, i))
const numeric = value => !Object.is(value, -0) && Number.isInteger(value) && value >= 0 && value <= 9999
const name = value => typeof value === 'string' && /^[a-z][a-z0-9]{0,23}$/.test(value) &&
  !['arguments', 'eval', 'observe', 'pause', 'undefined'].includes(value)
const same = (a, b) => Object.is(a, b) || a && b && typeof a === 'object' && typeof b === 'object' &&
  Array.isArray(a) === Array.isArray(b) && (!Array.isArray(a) || a.length === b.length) && Object.keys(a).length === Object.keys(b).length &&
  Object.keys(a).every(key => Object.hasOwn(b, key) && same(a[key], b[key]))
function selector({ module, factory, closure, result }) {
  check(typeof module === 'string' && /^\.\/[a-z][a-z0-9]{0,23}\.m?js$/.test(module) &&
    [factory, closure, result].every(name) && new Set([factory, closure, result]).size === 3,
  'Invalid async translation selector')
  return { module, factory, closure, result }
}

function projectSource(source, chosen, withScope) {
  const { module, factory, closure, result } = selector(chosen)
  check(typeof source === 'string' && source.length <= 8192, 'Invalid async translation source')
  const file = ts.createSourceFile(module, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
  check(file.parseDiagnostics.length === 0 && file.statements.length === 6, 'Outside async translation source module grammar')
  const [factoryDecl, closureDecl, resultDecl, before, assign, after] = file.statements
  const named = (node, text) => node && ts.isIdentifier(node) && node.text === text
  const range = node => [node.getStart(file), node.getEnd()]
  const span = (kind, node) => ({ kind, span: range(node) })
  function decl(stmt, binding, flags, isExport = false) {
    const modifiers = stmt.modifiers ?? []
    const d = ts.isVariableStatement(stmt) && modifiers.length === (isExport ? 1 : 0) &&
      (!isExport || modifiers[0].kind === ts.SyntaxKind.ExportKeyword) &&
      (stmt.declarationList.flags & ts.NodeFlags.BlockScoped) === flags && stmt.declarationList.declarations.length === 1 &&
      stmt.declarationList.declarations[0]
    return d && named(d.name, binding) && !d.type && !d.exclamationToken && d.initializer
  }
  const literal = node => node && ts.isNumericLiteral(node) && /^(0|[1-9][0-9]{0,3})$/.test(node.getText(file)) ?
    Number(node.getText(file)) : null
  function call(node, binding) {
    return node && ts.isCallExpression(node) && !node.questionDotToken && !node.typeArguments &&
      named(node.expression, binding) && node.arguments.length === 1 ? node.arguments[0] : null
  }
  const observe = node => ts.isExpressionStatement(node) && named(call(node.expression, 'observe'), result)
  const outer = decl(factoryDecl, factory, ts.NodeFlags.Const)
  const inner = outer && ts.isArrowFunction(outer) && outer.body
  function parameter(node, async) {
    const mods = node?.modifiers ?? [], p = node?.parameters?.[0]
    return node && ts.isArrowFunction(node) && mods.length === (async ? 1 : 0) &&
      (!async || mods[0].kind === ts.SyntaxKind.AsyncKeyword) && !node.type && !node.typeParameters &&
      node.parameters.length === 1 && ts.isIdentifier(p.name) && !p.type && !p.dotDotDotToken &&
      !p.questionToken && !p.initializer && !p.modifiers?.length && p.name.text
  }
  const capture = parameter(outer, false), argument = parameter(inner, true)
  const body = argument && ts.isBlock(inner.body) && inner.body.statements
  const [awaitBinding, ret] = body || []
  const binding = awaitBinding && ts.isVariableStatement(awaitBinding) && !awaitBinding.modifiers?.length &&
    (awaitBinding.declarationList.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Const &&
    awaitBinding.declarationList.declarations.length === 1 && awaitBinding.declarationList.declarations[0]
  const reply = binding && ts.isIdentifier(binding.name) && binding.name.text
  const awaited = binding && !binding.type && !binding.exclamationToken && binding.initializer
  const expression = ret && ts.isReturnStatement(ret) && ret.expression
  const rhs = expression && ts.isBinaryExpression(expression) && expression.operatorToken.kind === ts.SyntaxKind.PlusEqualsToken &&
    named(expression.left, capture) && expression.right
  const valueExpr = rhs && ts.isParenthesizedExpression(rhs) ? rhs.expression : rhs
  check(body?.length === 2 && [capture, argument, reply].every(name) &&
    new Set([factory, closure, result, capture, argument, reply]).size === 6 &&
    awaited && ts.isAwaitExpression(awaited) && literal(call(awaited.expression, 'pause')) === 1 &&
    valueExpr && ts.isConditionalExpression(valueExpr), 'Outside async translation owned await/continuation grammar')
  const seed = literal(call(decl(closureDecl, closure, ts.NodeFlags.Const), factory))
  const initial = literal(decl(resultDecl, result, ts.NodeFlags.Let, true))
  const assignment = ts.isExpressionStatement(assign) && assign.expression
  const invocation = assignment && ts.isBinaryExpression(assignment) && assignment.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    named(assignment.left, result) && assignment.right
  const actual = invocation && ts.isAwaitExpression(invocation) ? literal(call(invocation.expression, closure)) : null
  check(numeric(seed) && numeric(initial) && numeric(actual) && observe(before) && observe(after),
    'Outside async translation caller source grammar')
  let nodes = 0
  function read(node, depth = 0) {
    check(depth <= 4 && ++nodes <= 18, 'Async source tree exceeds grammar bounds')
    const make = (kind, type, children = [], value = null) => ({ kind, type, children, value, span: range(node) })
    const walk = child => read(child, depth + 1)
    if (named(node, argument)) return make('Formal', 'number', [], argument)
    if (named(node, reply)) return make('AwaitBinding', 'number', [], reply)
    if (literal(node) !== null) return make('Decimal', 'number', [], literal(node))
    if (ts.isBinaryExpression(node) && [ts.SyntaxKind.PlusToken, ts.SyntaxKind.LessThanToken].includes(node.operatorToken.kind)) {
      const args = [walk(node.left), walk(node.right)]
      check(args.every(e => e.type === 'number'), 'Expected numeric async source operands')
      return node.operatorToken.kind === ts.SyntaxKind.PlusToken ? make('Sum', 'number', args) : make('LessThan', 'boolean', args)
    }
    if (ts.isConditionalExpression(node)) {
      const args = [walk(node.condition), walk(node.whenTrue), walk(node.whenFalse)]
      check(args[0].type === 'boolean' && args[1].type === 'number' && args[2].type === 'number',
        'Expected typed async source conditional')
      return make('Select', 'number', args)
    }
    throw Error('Outside async translation source expression grammar')
  }
  return { capture, argument, reply, seed, initial, actual, await: span('OwnedAwait', awaited),
    resume: span('ReturnCaptureUpdate', ret), caller: span('AwaitClosureWrite', assign), expression: read(valueExpr),
    ...(withScope ? { bindingSpans: { capture: range(outer.parameters[0].name), argument: range(inner.parameters[0].name),
      reply: range(binding.name) } } : {}) }
}

export const projectAsyncTranslationSource = (source, chosen) => projectSource(source, chosen, false)
export const projectAsyncTranslationSourceWithScope = (source, chosen) => projectSource(source, chosen, true)

export function projectAsyncTranslationTarget(envelope, chosen) {
  const { module, factory, closure, result } = selector(chosen)
  check(Array.isArray(envelope?.modules) && envelope.modules.length <= 64, 'Invalid async translation target modules')
  const modules = envelope.modules.filter(m => m?.url === module)
  const steps = modules.length === 1 && modules[0].steps
  check(tuple(steps, 6), 'Invalid async translation target module shape')
  const [make, work, init, before, invoke, after] = steps
  const key = local => module + ':' + local
  const define = (step, local) => tuple(step, 3) && step[0] === 'eval-default-callable' && step[1] === key(local) && step[2]
  const d = define(make, factory), f = define(work, closure)
  const observe = step => tuple(step, 2) && step[0] === 'observe' && same(step[1], ['cell', key(result)])
  check(tuple(d, 4) && d[0] === 'factory-create' && name(d[1]) && d[3] === 1 &&
    tuple(d[2], 4) && d[2][0] === 'numeric-expression' && name(d[2][1]) && name(d[2][2]) &&
    new Set([d[1], d[2][1], d[2][2], factory, closure, result]).size === 6 &&
    tuple(f, 3) && f[0] === 'factory-call' && f[1] === key(factory) && numeric(f[2]) &&
    tuple(init, 3) && init[0] === 'init' && init[1] === key(result) && tuple(init[2], 2) && init[2][0] === 'number' &&
    numeric(init[2][1]) && observe(before) && tuple(invoke, 4) && invoke[0] === 'async-closure-write' &&
    invoke[1] === key(result) && invoke[2] === key(closure) && numeric(invoke[3]) && observe(after),
  'Invalid async translation target continuation or caller')
  check(same(modules[0].cells, [[key(factory), false], [key(result), true], [key(closure), false]]) &&
    same(modules[0].exports, [[result, key(result)]]) && same(modules[0].requests, []) &&
    same(modules[0].aliases, []) && same(modules[0].namespaces, []), 'Invalid async translation target ownership')
  let count = 0
  function project(node, path, depth = 0) {
    const invalid = () => { throw Error('Invalid async translation target expression at ' + path.join('.')) }
    if (!Array.isArray(node) || depth > 4 || ++count > 18) return invalid()
    const [op, value] = node
    const make = (type, children = [], immediate = null) => ({ op, type, value: immediate, children, path })
    const child = i => project(node[i], [...path, i], depth + 1)
    if (op === 'read' && tuple(node, 2) && ['argument', 'reply'].includes(value)) return make('number', [], value)
    if (op === 'number' && tuple(node, 2) && numeric(value)) return make('number', [], value)
    if (['add', 'less'].includes(op) && tuple(node, 3)) {
      const args = [child(1), child(2)]
      if (args.every(e => e.type === 'number')) return make(op === 'add' ? 'number' : 'boolean', args)
    }
    if (op === 'choose' && tuple(node, 4)) {
      const args = [child(1), child(2), child(3)]
      if (args[0].type === 'boolean' && args[1].type === 'number' && args[2].type === 'number') return make('number', args)
    }
    return invalid()
  }
  const expression = project(d[2][3], [0, 2, 2, 3])
  check(expression.op === 'choose', 'Expected lazy async target conditional')
  // Derived static metadata for this one direct IR profile, not a receipt,
  // queue inspection, trusted ownership grant or evidence of delivery.
  const continuation = { version: 1, family: 'direct-closure', entry: 1, budget: 1,
    maximumHandlerDepth: 0, sites: [{ id: 1, successors: [null] }] }
  return { capture: d[1], argument: d[2][1], reply: d[2][2], seed: f[2], initial: init[2][1], actual: invoke[3],
    fixture: d[3], owner: module, cell: key(result), callerInstruction: 4, continuation, expression }
}

function relate(source, envelope, chosen) {
  const ids = selector(chosen)
  const from = projectAsyncTranslationSource(source, ids), to = projectAsyncTranslationTarget(envelope, ids)
  check(['capture', 'argument', 'reply', 'seed', 'initial', 'actual'].every(field => from[field] === to[field]),
    'Async translation source/target binding correspondence mismatch')
  const ops = { Formal: 'read', AwaitBinding: 'read', Decimal: 'number', Sum: 'add', LessThan: 'less', Select: 'choose' }
  const rows = []
  function relation(a, b) {
    const expected = a.kind === 'Formal' ? 'argument' : a.kind === 'AwaitBinding' ? 'reply' : a.value
    check(ops[a.kind] === b.op && a.type === b.type && expected === b.value && a.children.length === b.children.length,
      'Async translation source/target expression mismatch')
    rows.push({ kind: a.kind, span: a.span, path: b.path, op: b.op, type: b.type, value: a.value })
    a.children.forEach((node, i) => relation(node, b.children[i]))
  }
  relation(from.expression, to.expression)
  return { format: asyncTranslationWitnessFormat, ...ids, fixture: to.fixture, seed: to.seed, initial: to.initial, actual: to.actual,
    capture: to.capture, argument: to.argument, reply: to.reply, owner: to.owner, cell: to.cell,
    await: from.await, resume: from.resume, caller: from.caller, callerInstruction: to.callerInstruction,
    continuation: to.continuation, rows }
}
export const createAsyncTranslationWitness = relate
export function verifyAsyncTranslationWitness(source, envelope, chosen, supplied) {
  const expected = relate(source, envelope, chosen)
  check(same(expected, supplied), 'Async translation witness mismatch')
  return expected
}
