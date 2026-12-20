import ts from 'typescript'

export const staticGraphFormat = 'portable-esm-static-graph/1'
export const asyncGraphFormat = 'portable-esm-one-await-dag/1'
export const queuedGraphFormat = 'portable-esm-queued-await-dag/1'
const reserved = (s) => s === 'observe' || s === 'pause'
function check(ok, message = 'Unsupported syntax') { if (!ok) throw Error(message) }
const name = (s) => typeof s === 'string' && /^[a-z][a-z0-9]{0,23}$/.test(s) &&
  !('await break case catch class const continue debugger default delete do else enum eval export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield arguments'.split(' ').includes(s))
const path = (s) => typeof s === 'string' && /^\.\/[a-z][a-z0-9]{0,23}\.js$/.test(s)
const number = (n) => Number.isInteger(n) && n >= 0 && n <= 9999
const key = (module, local) => module + ':' + local
const kind = (node, k) => node?.kind === ts.SyntaxKind[k]
const id = (node) => { check(ts.isIdentifier(node) && name(node.text)); return node.text }
function value(node) {
  check(node)
  if (ts.isNumericLiteral(node)) {
    check(/^(0|[1-9][0-9]{0,3})$/.test(node.getText()))
    return ['number', Number(node.text)]
  }
  return ['binding', id(node)]
}

export function compileStaticGraph(sources, entry, { asyncDag = false } = {}) {
  const entries = Object.entries(sources)
  check(asyncDag === false || asyncDag === true || asyncDag === 'queued', 'Unknown async profile')
  check(entries.length > 0 && entries.length <= 16 && path(entry), 'Invalid module graph')
  const modules = entries.map(([url, source]) => {
    check(path(url) && typeof source === 'string' && source.length <= 4096, 'Invalid module source')
    const file = ts.createSourceFile(url, source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS)
    check(!file.parseDiagnostics.length && file.statements.length <= 64)
    const imports = [], bindings = [], steps = []
    for (const stmt of file.statements) {
      if (ts.isImportDeclaration(stmt)) {
        const c = stmt.importClause
        check(!stmt.attributes && kind(stmt.moduleSpecifier, 'StringLiteral') && path(stmt.moduleSpecifier.text) &&
          c && !c.name && !c.isTypeOnly && kind(c.namedBindings, 'NamedImports') && c.namedBindings.elements.length)
        for (const e of c.namedBindings.elements) {
          check(!e.isTypeOnly)
          imports.push([stmt.moduleSpecifier.text, id(e.propertyName ?? e.name), id(e.name)])
        }
      } else if (ts.isVariableStatement(stmt)) {
        const d = stmt.declarationList
        const lexical = d.flags & ts.NodeFlags.BlockScoped
        check(lexical === ts.NodeFlags.Let || lexical === ts.NodeFlags.Const)
        const modifiers = stmt.modifiers ?? []
        check(modifiers.length === 0 || (modifiers.length === 1 && kind(modifiers[0], 'ExportKeyword')))
        for (const item of d.declarations) {
          check(!item.type && !item.exclamationToken && item.initializer)
          const n = id(item.name)
          bindings.push([n, lexical === ts.NodeFlags.Let, modifiers.length !== 0])
          steps.push(['init', n, value(item.initializer)])
        }
      } else {
        check(ts.isExpressionStatement(stmt))
        const e = stmt.expression
        if (asyncDag && ts.isAwaitExpression(e)) {
          const call = e.expression
          check(ts.isCallExpression(call) && !call.questionDotToken && !call.typeArguments &&
            kind(call.expression, 'Identifier') && call.expression.text === 'pause' && call.arguments.length === 1)
          const operand = value(call.arguments[0])
          check(operand[0] === 'number' && (operand[1] === 0 || operand[1] === 1), 'Invalid pause outcome')
          steps.push(['pause', operand[1]])
        } else if (ts.isBinaryExpression(e) && kind(e.operatorToken, 'EqualsToken')) {
          steps.push(['write', id(e.left), value(e.right)])
        } else {
          check(ts.isCallExpression(e) && kind(e.expression, 'Identifier') && e.expression.text === 'observe' &&
            !e.questionDotToken && !e.typeArguments && e.arguments.length === 1)
          steps.push(['observe', value(e.arguments[0])])
        }
      }
    }
    return { url, imports, bindings, steps }
  })
  const plan = { format: asyncDag === 'queued' ? queuedGraphFormat : asyncDag ? asyncGraphFormat : staticGraphFormat, entry, modules }
  link(plan)
  return plan
}

const tuple = (a, len) => Array.isArray(a) && a.length === len
const bounded = (a) => Array.isArray(a) && a.length <= 128
function link(plan) {
  const queued = plan?.format === queuedGraphFormat
  const asynchronous = queued || plan?.format === asyncGraphFormat
  check((asynchronous || plan?.format === staticGraphFormat) && path(plan.entry) && Array.isArray(plan.modules) &&
    plan.modules.length > 0 && plan.modules.length <= 16, 'Invalid artifact')
  const graph = new Map(), cells = new Map()
  for (const m of plan.modules) {
    check(path(m?.url) && !graph.has(m.url) && bounded(m.imports) && bounded(m.bindings) && bounded(m.steps), 'Invalid module')
    const local = new Map()
    graph.set(m.url, { m, local })
    for (const b of m.bindings) {
      check(tuple(b, 3) && name(b[0]) && typeof b[1] === 'boolean' && typeof b[2] === 'boolean' &&
        !reserved(b[0]) && !local.has(b[0]), 'Invalid or duplicate binding')
      const cell = { mutable: b[1], exported: b[2], initialized: false, value: undefined }
      cells.set(key(m.url, b[0]), cell)
      local.set(b[0], { cell, own: true })
    }
  }
  check(graph.has(plan.entry), 'Missing entry')
  let pauses = 0
  for (const { m, local } of graph.values()) {
    for (const i of m.imports) {
      check(tuple(i, 3) && path(i[0]) && name(i[1]) && name(i[2]) && !reserved(i[2]) && !local.has(i[2]),
        'Invalid or duplicate import')
      const cell = cells.get(key(i[0], i[1]))
      check(cell?.exported, 'Missing named export')
      local.set(i[2], { cell, own: false })
    }
    const checkValue = (v) => {
      check(tuple(v, 2) && ((v[0] === 'number' && number(v[1])) ||
        (v[0] === 'binding' && name(v[1]) && local.has(v[1]))), 'Invalid module operand')
    }
    const init = new Set()
    for (const op of m.steps) {
      check(Array.isArray(op) && op.length > 0, 'Invalid instruction')
      if (op[0] === 'pause') {
        check(asynchronous && tuple(op, 2) && (op[1] === 0 || op[1] === 1) && ++pauses <= (queued ? 8 : 1),
          'Exceeded bounded awaits for this async profile')
      } else if (op[0] === 'observe') {
        check(tuple(op, 2))
        checkValue(op[1])
      } else {
        check(tuple(op, 3) && name(op[1]) && local.get(op[1])?.own, 'Invalid assignment target')
        if (op[0] === 'init') {
          check(!init.has(op[1]), 'Duplicate initialization')
          init.add(op[1])
        } else {
          check(op[0] === 'write' && local.get(op[1]).cell.mutable, 'Invalid write')
        }
        checkValue(op[2])
      }
    }
    check(init.size === m.bindings.length, 'Missing initialization')
  }
  if (asynchronous) {
    const active = new Set(), done = new Set()
    const dfs = (url) => {
      check(!active.has(url), 'Async cycles unsupported')
      if (done.has(url)) return
      active.add(url)
      for (const [dep] of graph.get(url).m.imports) dfs(dep)
      active.delete(url)
      done.add(url)
    }
    for (const url of graph.keys()) dfs(url)
  }
  return graph
}

export function runStaticGraph(plan) {
  check(plan?.format === staticGraphFormat, 'Expected synchronous artifact')
  const graph = link(plan)
  const visiting = new Set(), evaluated = new Set(), trace = []
  const read = (cell) => {
    if (!cell.initialized) throw new ReferenceError('TDZ')
    return cell.value
  }
  const run = (url) => {
    if (evaluated.has(url) || visiting.has(url)) return
    visiting.add(url)
    const { m, local } = graph.get(url)
    for (const [dep] of m.imports) run(dep)
    const evaluate = ([tag, x]) => tag === 'number' ? x : read(local.get(x).cell)
    for (const [tag, a, b] of m.steps) {
      if (tag === 'observe') trace.push([url, evaluate(a)])
      else {
        const next = evaluate(b)
        const cell = local.get(a).cell
        if (tag === 'write') read(cell)
        cell.value = next
        cell.initialized = true
      }
    }
    evaluated.add(url)
    visiting.delete(url)
  }
  try {
    run(plan.entry)
    return { status: 'ok', trace }
  } catch (e) {
    if (!(e instanceof ReferenceError) || e.message !== 'TDZ') throw e
    return { status: 'ReferenceError', trace }
  }
}

// Closed microtask model: bounded fixture awaits enqueue deterministic jobs. Dependencies
// start in requested order; ready synchronous siblings still run. No actual
// host job loading, Promise assimilation, or untrusted code is performed.
export function runAsyncGraph(plan) {
  check(plan?.format === asyncGraphFormat || plan?.format === queuedGraphFormat, 'Expected async DAG artifact')
  const graph = link(plan)
  const modules = new Map(), jobs = [], trace = [], ready = new Set()
  let order = 0, inJob = false
  for (const url of graph.keys()) modules.set(url, { status: 'new', next: 0, parents: [] })
  const read = (cell) => {
    if (!cell.initialized) throw new ReferenceError('TDZ')
    return cell.value
  }
  function finish(url, status) {
    const state = modules.get(url)
    state.status = status
    for (const parent of state.parents) advance(parent)
  }
  function execute(url) {
    const state = modules.get(url)
    const { m, local } = graph.get(url)
    const evaluate = ([tag, value]) => tag === 'number' ? value : read(local.get(value).cell)
    try {
      while (state.next < m.steps.length) {
        const [tag, a, b] = m.steps[state.next++]
        if (tag === 'pause') {
          state.status = 'paused'
          jobs.push(() => a === 0 ? finish(url, 'FixtureRejection') : execute(url))
          return
        }
        if (tag === 'observe') trace.push([url, evaluate(a)])
        else {
          const next = evaluate(b)
          const cell = local.get(a).cell
          if (tag === 'write') read(cell)
          cell.value = next
          cell.initialized = true
        }
      }
    } catch (e) {
      if (!(e instanceof ReferenceError) || e.message !== 'TDZ') throw e
      finish(url, 'ReferenceError')
      return
    }
    finish(url, 'ok')
  }
  function advance(url) {
    const state = modules.get(url)
    if (state.status !== 'waiting') return
    const dependencies = graph.get(url).m.imports.map(([dep]) => modules.get(dep).status)
    const error = dependencies.find((s) => s === 'FixtureRejection' || s === 'ReferenceError')
    if (error) finish(url, error)
    else if (dependencies.every((s) => s === 'ok')) {
      if (inJob) ready.add(url)
      else execute(url)
    }
  }
  function start(url) {
    const state = modules.get(url)
    if (state.status !== 'new') return
    state.status = 'starting'
    for (const dep of new Set(graph.get(url).m.imports.map(([source]) => source))) {
      modules.get(dep).parents.push(url)
      start(dep)
      // A synchronous abrupt completion aborts dependency traversal; an
      // awaited rejection remains pending until its job runs.
      const outcome = modules.get(dep).status
      if (outcome === 'ReferenceError') { finish(url, outcome); return }
    }
    state.status = 'waiting'
    state.order = order++
    advance(url)
  }
  start(plan.entry)
  for (const job of jobs) {
    inJob = true
    job()
    while (ready.size) {
      const url = [...ready].sort((a, b) => modules.get(a).order - modules.get(b).order)[0]
      ready.delete(url)
      if (modules.get(url).status === 'waiting') execute(url)
    }
    inJob = false
  }
  const { status } = modules.get(plan.entry)
  check(status === 'ok' || status === 'FixtureRejection' || status === 'ReferenceError', 'Incomplete async graph')
  return { status, trace }
}
