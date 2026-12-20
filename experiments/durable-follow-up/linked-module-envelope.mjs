import { describeLinkedModuleOverlap } from './static-esm-graph.mjs'

export const linkedEnvelopeFormat = 'portable-linked-module/1'
export const linkedEnvelopeQueuedCapability = linkedEnvelopeFormat + '+queued-await'
const name = (x) => typeof x === 'string' && /^[a-z][a-z0-9]{0,23}$/.test(x)
const moduleId = (x) => typeof x === 'string' && /^\.\/[a-z][a-z0-9]{0,23}\.m?js$/.test(x)
const tuple = (x, n) => Array.isArray(x) && x.length === n
const bounded = (x, n = 128) => Array.isArray(x) && x.length <= n
const shape = (x, fields) => x && typeof x === 'object' && !Array.isArray(x) &&
  Object.keys(x).sort().join() === fields
const assert = (ok, why) => { if (!ok) throw Error(why) }
const ordered = (list, key) => list.every((item, i) => i === 0 || key(list[i - 1]) < key(item))

export function lowerLinkedModuleEnvelope(plan) {
  const envelope = { format: linkedEnvelopeFormat, entry: plan.entry, modules: describeLinkedModuleOverlap(plan) }
  admit(envelope)
  return envelope
}

function admit(envelope) {
  assert(shape(envelope, 'entry,format,modules') && envelope.format === linkedEnvelopeFormat &&
    moduleId(envelope.entry) && bounded(envelope.modules, 16) && envelope.modules.length, 'Invalid linked envelope')
  const modules = new Map(), cells = new Map()
  for (const m of envelope.modules) {
    assert(shape(m, 'aliases,cells,exports,namespaces,requests,steps,url') && moduleId(m.url) &&
      bounded(m.requests, 16) && bounded(m.cells) && bounded(m.aliases) && bounded(m.namespaces) &&
      bounded(m.exports) && bounded(m.steps) && !modules.has(m.url), 'Invalid linked module')
    const own = new Set()
    modules.set(m.url, { m, own })
    for (const pair of m.cells) {
      assert(tuple(pair, 2) && typeof pair[0] === 'string' && pair[0].startsWith(m.url + ':') &&
        (name(pair[0].slice(m.url.length + 1)) || pair[0] === m.url + ':default') &&
        typeof pair[1] === 'boolean' && !cells.has(pair[0]), 'Invalid cell identity')
      const [id, mutable] = pair
      own.add(id)
      cells.set(id, { mutable, ready: false, value: undefined })
    }
    assert(ordered(m.cells, ([id]) => id), 'Noncanonical cells')
  }
  assert(ordered(envelope.modules, (m) => m.url) && modules.has(envelope.entry), 'Noncanonical modules or missing entry')
  const reachable = new Map(), active = new Set()
  function lineage(url) {
    if (reachable.has(url)) return reachable.get(url)
    assert(!active.has(url), 'Linked envelope v1 requires acyclic requests')
    active.add(url)
    const req = modules.get(url).m.requests
    assert(new Set(req).size === req.length && req.every((dep) => moduleId(dep) && modules.has(dep)), 'Invalid linked request')
    const result = new Set([url])
    for (const dep of req) for (const visited of lineage(dep)) result.add(visited)
    active.delete(url)
    reachable.set(url, result)
    return result
  }
  let pauses = 0
  for (const [url, { m, own }] of modules) {
    const graph = lineage(url)
    const visible = new Set(own)
    const validCell = (id) => typeof id === 'string' && cells.has(id) && graph.has(id.split(':')[0])
    const pairs = (items, checkName, local) => {
      assert(ordered(items, ([n]) => n), 'Noncanonical name table')
      for (const pair of items) {
        assert(tuple(pair, 2) && checkName(pair[0]) && validCell(pair[1]), 'Unknown or unreachable cell')
        if (local) visible.add(pair[1])
      }
    }
    const exported = (s) => s === 'default' || name(s)
    pairs(m.exports, exported, false)
    pairs(m.aliases, name, true)
    assert(ordered(m.namespaces, ([n]) => n), 'Noncanonical namespace table')
    for (const ns of m.namespaces) {
      assert(tuple(ns, 2) && name(ns[0]) && moduleId(ns[1]) && graph.has(ns[1]), 'Invalid linked namespace')
      pairs(modules.get(ns[1]).m.exports, exported, true)
    }
    const validateValue = (v) => {
      assert(tuple(v, 2) && ((v[0] === 'cell' && visible.has(v[1])) ||
        (v[0] === 'boolean' && typeof v[1] === 'boolean') ||
        (v[0] === 'number' && Number.isInteger(v[1]) && v[1] >= 0 && v[1] <= 9999)), 'Invalid linked operand')
    }
    const initialization = new Set()
    for (const op of m.steps) {
      assert(Array.isArray(op), 'Unsupported linked instruction')
      const [tag, dest, src] = op
      if (tag === 'pause') assert(tuple(op, 2) && (dest === 0 || dest === 1) && ++pauses <= 8, 'Linked v1 supports at most eight fixture awaits')
      else if (tag === 'observe') {
        assert(tuple(op, 2), 'Invalid observe')
        validateValue(dest)
      } else {
        assert(tuple(op, 3) && own.has(dest), 'Write outside defining module')
        if (tag === 'init') {
          assert(!initialization.has(dest), 'Duplicate linked initialization')
          initialization.add(dest)
        } else assert(tag === 'write' && cells.get(dest).mutable, 'Unsupported linked instruction')
        validateValue(src)
      }
    }
    assert(initialization.size === own.size, 'Missing linked initialization')
  }
  return { modules, cells, scope: reachable.get(envelope.entry) }
}

export function requiredLinkedEnvelopeCapability(envelope) {
  const { modules } = admit(envelope)
  let awaits = 0
  for (const { m } of modules.values()) for (const step of m.steps) if (step[0] === 'pause') awaits++
  return awaits > 1 ? linkedEnvelopeQueuedCapability : linkedEnvelopeFormat
}

export function runLinkedModuleEnvelope(envelope, options = undefined) {
  const { modules, cells, scope } = admit(envelope)
  let exportRead
  if (options !== undefined) {
    assert(shape(options, 'exportRead') && shape(options.exportRead, 'cell,export,module,type'), 'Invalid export read descriptor')
    const spec = options.exportRead
    assert(moduleId(spec.module) && (spec.export === 'default' || name(spec.export)) &&
      typeof spec.cell === 'string' && (spec.type === 'number' || spec.type === 'boolean'), 'Invalid export read descriptor')
    assert(scope.has(spec.module), 'Export read module outside entry scope')
    const binding = modules.get(spec.module).m.exports.find(([n]) => n === spec.export)
    assert(binding, 'Export missing or unresolved')
    assert(binding[1] === spec.cell, 'Export read cell provenance mismatch')
    exportRead = { module: spec.module, export: spec.export, cell: spec.cell, type: spec.type }
  }
  const trace = [], states = new Map(), pending = [], waits = new Map()
  for (const url of modules.keys()) states.set(url, { phase: 'unstarted', pc: 0 })
  let sequence = 0
  const read = (id) => {
    const cell = cells.get(id)
    if (!cell.ready) throw new ReferenceError('TDZ')
    return cell.value
  }
  const evalOperand = ([kind, value]) => kind === 'cell' ? read(value) : value

  function evaluate(url) {
    const state = states.get(url)
    const { m } = modules.get(url)
    try {
      while (state.pc < m.steps.length) {
        const [tag, dest, src] = m.steps[state.pc++]
        if (tag === 'pause') {
          state.phase = 'paused'
          pending.push([url, dest])
          return
        }
        if (tag === 'observe') trace.push([url, evalOperand(dest)])
        else {
          const next = evalOperand(src), cell = cells.get(dest)
          if (tag === 'write') read(dest)
          cell.value = next
          cell.ready = true
        }
      }
      state.phase = 'ok'
    } catch (error) {
      if (!(error instanceof ReferenceError) || error.message !== 'TDZ') throw error
      state.phase = 'ReferenceError'
    }
  }
  function ready(url) {
    const state = states.get(url)
    if (state.phase !== 'waiting') return false
    const statuses = modules.get(url).m.requests.map((dep) => states.get(dep).phase)
    const failed = statuses.find((s) => s === 'ReferenceError' || s === 'FixtureRejection')
    if (failed) { state.phase = failed; return true }
    if (statuses.every((s) => s === 'ok')) { evaluate(url); return true }
    return false
  }
  function start(url) {
    const state = states.get(url)
    if (state.phase !== 'unstarted') return
    state.phase = 'starting'
    for (const dep of modules.get(url).m.requests) {
      start(dep)
      if (states.get(dep).phase === 'ReferenceError') { state.phase = 'ReferenceError'; return }
    }
    state.phase = 'waiting'
    if (!ready(url)) waits.set(sequence++, url)
  }
  start(envelope.entry)
  for (const [url, ok] of pending) {
    if (ok) evaluate(url)
    else states.get(url).phase = 'FixtureRejection'
    // DFS insertion order models the deterministic ready-ancestor ordering
    // of this admitted bounded FIFO await, acyclic profile.
    for (const [order, waiting] of waits) if (ready(waiting)) waits.delete(order)
  }
  const { phase } = states.get(envelope.entry)
  assert(phase === 'ok' || phase === 'FixtureRejection' || phase === 'ReferenceError', 'Incomplete linked evaluation')
  if (phase !== 'ok' || !exportRead) return { status: phase, trace }
  const value = read(exportRead.cell)
  assert(typeof value === exportRead.type, 'Export read scalar type mismatch')
  return { status: phase, trace, output: { ...exportRead, value } }
}
