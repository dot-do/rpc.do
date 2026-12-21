// Scalar expression IR used inside linked closure frames. Admission and
// evaluation are data-only; the runner alone can commit a capture write.
export const closureArgumentName = (value) => typeof value === 'string' &&
  /^[a-z][a-z0-9]{0,23}$/.test(value) && !['pause', 'observe', 'eval', 'arguments'].includes(value)
export const closureNumber = (value) => Number.isInteger(value) && value >= 0 && value <= 9999

export function closureStageBindings(delta) {
  if (delta?.[0] !== 'staged-local-program' || !Array.isArray(delta[6])) return []
  return typeof delta[6][0] === 'string' ? [delta[6]] : delta[6]
}
export function normalizeClosureDelta(value) {
  if (closureNumber(value)) return { tree: ['number', value], argument: false, reply: false }
  if (!Array.isArray(value) || !closureArgumentName(value[1])) return null
  if (value.length === 2 && value[0] === 'argument') return { tree: ['read', 'argument'], argument: true, reply: false }
  if (!closureArgumentName(value[2]) || value[1] === value[2]) return null
  if (value.length === 3 && value[0] === 'argument-reply') {
    return { tree: ['add', ['read', 'argument'], ['read', 'reply']], argument: true, reply: true }
  }
  const staged = value[0] === 'staged-local-program'
  const outerFinally = value[0] === 'nested-finally-program'
  const nested = outerFinally || value[0] === 'nested-handler-program'
  const handledFinally = nested || value[0] === 'catch-finally-program'
  const catcher = handledFinally || value[0] === 'catch-return-program'
  const pendingReturn = value[0] === 'return-cleanup-program' || catcher
  const cleanup = pendingReturn || value[0] === 'cleanup-local-program'
  const loopFinally = value[0] === 'loop-finally-program'
  const loop = loopFinally || value[0] === 'loop-local-program'
  const join = value[0] === 'join-branch-local-program'
  const branch = join || value[0] === 'branch-local-program'
  const preAwait = cleanup || loop || branch || staged || value[0] === 'suspended-local-program'
  const local = preAwait || value[0] === 'local-program'
  if (local ? value.length !== (join || handledFinally ? 8 : staged || branch || loop || cleanup ? 7 : 6) || !closureArgumentName(value[3]) || [value[1], value[2]].includes(value[3]) ||
      !Array.isArray(value[4]) || value[4].length !== 2 : value.length !== 4 || value[0] !== 'numeric-expression') return null
  const stages = closureStageBindings(value)
  let nodes = 0, conditional = false, catchReady = false
  const reads = new Set()
  function walk(node, depth, localReady = false) {
    if (depth > 4 || ++nodes > (stages.length === 2 ? 23 : 15) || !Array.isArray(node)) return null
    if (node.length === 2 && node[0] === 'number') return closureNumber(node[1]) ? 'number' : null
    if (node.length === 2 && node[0] === 'read' && node[1] === 'caught') return catchReady ? 'number' : null
    if (node.length === 2 && node[0] === 'read' && node[1] === 'local') return localReady ? 'number' : null
    if (node.length === 2 && node[0] === 'read' && (node[1] === 'argument' || node[1] === 'reply')) {
      reads.add(node[1])
      return 'number'
    }
    if (node.length === 3 && (node[0] === 'add' || node[0] === 'less')) {
      const left = walk(node[1], depth + 1, localReady), right = walk(node[2], depth + 1, localReady)
      return left === 'number' && right === 'number' ? (node[0] === 'less' ? 'boolean' : 'number') : null
    }
    if (node.length === 4 && node[0] === 'choose') {
      conditional = true
      const test = walk(node[1], depth + 1, localReady), yes = walk(node[2], depth + 1, localReady), no = walk(node[3], depth + 1, localReady)
      return test === 'boolean' && yes === 'number' && no === 'number' ? 'number' : null
    }
    return null
  }
  if (local) {
    const [initial, effect] = value[4]
    if (!Array.isArray(initial) || initial.length !== 2 || initial[0] !== 'let' || walk(initial[1], 0) !== 'number' ||
        !Array.isArray(effect) || preAwait && reads.has('reply')) return null
    if (pendingReturn) {
      if (!['return', 'throw'].includes(effect[0]) || effect.length !== 2 || walk(effect[1], 0, true) !== 'number') return null
    } else if (effect[0] === 'set') {
      if (effect.length !== 2 || walk(effect[1], 0, true) !== 'number') return null
    } else if (effect[0] === 'if-set') {
      if (effect.length !== 3 || walk(effect[1], 0, true) !== 'boolean' || walk(effect[2], 0, true) !== 'number') return null
      conditional = true
    } else return null
  }
  if (staged) {
    if (stages.length < 1 || stages.length > 2 || stages.length === 1 && stages[0] !== value[6]) return null
    const names = new Set([value[1], value[2], value[3]])
    for (const stage of stages) {
      if (!Array.isArray(stage) || stage.length !== 2 || !closureArgumentName(stage[0]) ||
          names.has(stage[0]) || walk(stage[1], 0, true) !== 'number') return null
      names.add(stage[0])
    }
  }
  if (branch) {
    const edge = value[6]
    if (join && value[4][1][0] !== 'set' || !Array.isArray(edge) || edge.length !== 3 || edge[0] !== 'await-if' ||
        !closureArgumentName(edge[2]) || [value[1], value[2], value[3]].includes(edge[2]) ||
        walk(edge[1], 0, true) !== 'boolean' || join &&
        (!closureArgumentName(value[7]) || [value[1], value[2], value[3], edge[2]].includes(value[7]))) return null
    conditional = true
  }
  if (loop) {
    const edge = value[6]
    if (!Array.isArray(edge) || (loopFinally ? edge.length !== 6 || edge[0] !== 'repeat-finally' :
        ![3, 4].includes(edge.length) || edge[0] !== 'repeat') || ![2, 3].includes(edge[1]) ||
        !closureArgumentName(edge[2]) || [value[1], value[2], value[3]].includes(edge[2]) || value[4][1][0] !== 'set') return null
    if (edge.length >= 4) {
      const control = edge[3]
      if (!Array.isArray(control) || control.length !== 2 || !['break', 'continue'].includes(control[0]) ||
          walk(control[1], 0, true) !== 'boolean') return null
      conditional = true
    }
    if (loopFinally && (!closureArgumentName(edge[4]) || [value[1], value[2], value[3], edge[2]].includes(edge[4]) ||
        walk(edge[5], 0, true) !== 'number')) return null
  }
  if (catcher) {
    const edge = value[6]
    if (outerFinally) {
      if (!Array.isArray(edge) || edge.length !== 3 || !['finally', 'finally-return'].includes(edge[0]) ||
          !closureArgumentName(edge[1]) || [value[1], value[2], value[3]].includes(edge[1]) ||
          walk(edge[2], 0, true) !== 'number') return null
    } else {
      if (!Array.isArray(edge) || edge.length !== 4 || edge[0] !== 'catch-return' ||
          !closureArgumentName(edge[1]) || !closureArgumentName(edge[2]) || new Set([value[1], value[2], value[3], edge[1], edge[2]]).size !== 5) return null
      catchReady = true
      if (walk(edge[3], 0, false) !== 'number') return null
      catchReady = false
    }
    if (handledFinally) {
      const tail = value[7]
      if (!Array.isArray(tail) || tail.length !== 3 || !['finally', 'finally-return'].includes(tail[0]) ||
          !closureArgumentName(tail[1]) || [value[1], value[2], value[3], edge[1], ...(outerFinally ? [] : [edge[2]])].includes(tail[1]) ||
          walk(tail[2], 0, true) !== 'number' ||
          nested && !normalizeClosureDelta(['return-cleanup-program', ...value.slice(1, 6), tail])) return null
    }
  } else if (cleanup) {
    const edge = value[6]
    if (!Array.isArray(edge) || edge.length !== 3 || (edge[0] !== 'finally' && !(pendingReturn && ['finally-return', 'finally-throw'].includes(edge[0]))) || !closureArgumentName(edge[1]) ||
        [value[1], value[2], value[3]].includes(edge[1]) || walk(edge[2], 0, true) !== 'number' ||
        value[4][1][0] !== (pendingReturn ? value[4][1][0] : 'set')) return null
  }
  const tree = local ? value[5] : value[3]
  const priorReads = new Set(reads)
  if (branch || loop || cleanup) reads.clear()
  return walk(tree, 0, local) === 'number' && (branch || loop || cleanup ? (join || !reads.has('reply')) && new Set([...priorReads, ...reads]).size === 2 : reads.size === 2) ?
    { tree, argument: true, reply: true, ...(local ? { local: value[4], ...(preAwait ? { preAwait: true } : {}) } : {}), ...(conditional ? { conditional: true } : {}), ...(staged ? { stages: stages.map(([, expression]) => expression) } : {}), ...(branch ? { branch: value[6][1], ...(join ? { joins: true } : {}) } : {}), ...(catcher ? { catcher: value[6][3], bodyKind: value[4][1][0], ...(handledFinally ? { tail: value[7], ...(nested ? { nested: true, outerFinally } : {}) } : {}) } : cleanup ? { cleanup: value[6][2], ...(pendingReturn ? { pendingReturn: true, bodyKind: value[4][1][0],
    ...(value[6][0] !== 'finally' ? { overrideKind: value[6][0] === 'finally-throw' ? 'throw' : 'return' } : {}) } : {}) } : {}), ...(loop ? { loop: value[6][1], ...(value[6].length >= 4 ? { control: value[6][3] } : {}), ...(loopFinally ? { loopFinally: value[6][5] } : {}) } : {}) } : null
}
export const isClosureDelta = (value) => normalizeClosureDelta(value) !== null

function closureEvaluator(argument, reply, getLocal, reads, caught) {
  return function evaluate([op, left, right, alternate]) {
    if (op === 'number') return left
    if (op === 'read') {
      reads?.push(left)
      return left === 'argument' ? argument : left === 'reply' ? reply : left === 'caught' ? caught : getLocal()
    }
    if (op === 'choose') return evaluate(evaluate(left) ? right : alternate)
    if (op === 'less') return evaluate(left) < evaluate(right)
    // Left is evaluated before right, without flattening the source grouping.
    const value = evaluate(left) + evaluate(right)
    if (!Number.isSafeInteger(value)) throw Error('Invalid modeled scalar addition')
    return value
  }
}
export function initializeClosureLocal(delta, argument) {
  const model = normalizeClosureDelta(delta)
  if (!model?.preAwait || !closureNumber(argument)) throw Error('Invalid pre-await closure local')
  return closureEvaluator(argument, undefined, () => undefined, null)(model.local[0][1])
}

export function advanceClosureLocal(delta, argument, retained, reply, occurrence = 1) {
  const model = normalizeClosureDelta(delta)
  const stage = Number.isInteger(occurrence) && occurrence > 0 && model?.stages?.[occurrence - 1]
  if (!stage || !closureNumber(argument) || !Number.isSafeInteger(retained) || !closureNumber(reply)) {
    throw Error('Invalid intermediate closure stage')
  }
  return closureEvaluator(argument, reply, () => retained, null)(stage)
}

export function closureTakesAwait(delta, argument, retained, reply) {
  const model = normalizeClosureDelta(delta)
  if (!model?.branch || !closureNumber(argument) || !Number.isSafeInteger(retained) || !closureNumber(reply)) throw Error('Invalid guarded closure stage')
  return closureEvaluator(argument, reply, () => retained, null)(model.branch)
}

export function closureJoinSuccessor(delta, site, argument, retained, reply) {
  const model = normalizeClosureDelta(delta)
  if (!model?.joins || !Number.isSafeInteger(retained) || !closureNumber(argument) || !closureNumber(reply)) throw Error('Invalid joined closure stage')
  if (site === 1) return closureTakesAwait(delta, argument, retained, reply) ? 2 : 3
  if (site === 2) return 3
  if (site !== 3) throw Error('Unknown joined closure site')
  return null
}
export function advanceOptionalClosureLocal(delta, argument, retained, reply) {
  const model = normalizeClosureDelta(delta)
  if (!(model?.joins || model?.loop) || model.local[1][0] !== 'set' || !Number.isSafeInteger(retained) ||
      !closureNumber(argument) || !closureNumber(reply)) throw Error('Invalid joined closure update')
  return closureEvaluator(argument, reply, () => retained, null)(model.local[1][1])
}

export function stepControlledClosureLoop(delta, argument, retained, reply, occurrence) {
  const model = normalizeClosureDelta(delta)
  if (!model?.control || !Number.isInteger(occurrence) || occurrence < 1 || occurrence > model.loop ||
      !closureNumber(argument) || !Number.isSafeInteger(retained) || !closureNumber(reply)) throw Error('Invalid controlled closure loop')
  const evaluate = closureEvaluator(argument, reply, () => retained, null)
  const action = evaluate(model.control[1]) ? model.control[0] : 'set'
  return { action, local: action === 'set' ? evaluate(model.local[1][1]) : retained,
    repeats: action !== 'break' && occurrence < model.loop }
}

// Only modeled fixture deliveries enter this transition. Runtime faults
// are not coerced to language rejection or passed through finally here.
export function stepClosureCleanup(delta, { site, argument, retained, bodyCompletion, fulfillment, reply }) {
  const model = normalizeClosureDelta(delta)
  const incoming = site === 1 && bodyCompletion === undefined || site === 2 &&
    (bodyCompletion?.kind === 'normal' && !model?.pendingReturn ||
      bodyCompletion?.kind === 'return' && model?.bodyKind === 'return' && Number.isSafeInteger(bodyCompletion.value) ||
      bodyCompletion?.kind === 'throw' && model?.bodyKind === 'throw' && bodyCompletion.origin?.kind === 'source' &&
      bodyCompletion.origin.site === 1 && Number.isSafeInteger(bodyCompletion.value) ||
      bodyCompletion?.kind === 'fixture-rejection' && bodyCompletion.site === 1)
  if (!model?.cleanup || !incoming || !closureNumber(argument) || !Number.isSafeInteger(retained) ||
      typeof fulfillment !== 'boolean' || (fulfillment ? !closureNumber(reply) : reply !== undefined)) throw Error('Invalid closure cleanup transition')
  if (!fulfillment) return { local: retained, completion: { kind: 'fixture-rejection', site }, next: site === 1 ? 2 : null }
  const value = closureEvaluator(argument, reply, () => retained, null)(site === 1 ? model.local[1][1] : model.cleanup)
  const abrupt = model.pendingReturn && (site === 1 ? model.bodyKind : model.overrideKind)
  const completion = abrupt ? { kind: abrupt, value, ...(abrupt === 'throw' ? { origin: { kind: 'source', site } } : {}) } :
    site === 2 ? bodyCompletion : { kind: 'normal' }
  return { local: abrupt ? retained : value, completion, next: site === 1 ? 2 : null }
}

export function stepClosureCatch(delta, { site, argument, retained, caught, fulfillment, reply }) {
  const model = normalizeClosureDelta(delta)
  const fromCaught = caught && (caught.kind === 'throw' && caught.origin?.kind === 'source' && caught.origin.site === 1 ||
    caught.kind === 'fixture-rejection' && (caught.site === 1 || model?.nested && caught.site === 2)) && Number.isSafeInteger(caught.value)
  if (!model?.catcher || !closureNumber(argument) || !Number.isSafeInteger(retained) || typeof fulfillment !== 'boolean' ||
      (site === 1 ? caught !== undefined : site !== 2 || !fromCaught) ||
      (fulfillment || site === 1 ? !closureNumber(reply) : reply !== undefined)) throw Error('Invalid closure catch transition')
  if (site === 1 && !fulfillment) return { completion: { kind: 'fixture-rejection', site, value: reply }, next: 2 }
  if (site === 2 && !fulfillment) return { completion: { kind: 'fixture-rejection', site }, next: null }
  const value = closureEvaluator(argument, reply, () => retained, null, caught?.value)
    (site === 1 ? model.local[1][1] : model.catcher)
  return site === 1 && model.bodyKind === 'throw' ?
    { completion: { kind: 'throw', value, origin: { kind: 'source', site } }, next: 2 } :
    { completion: { kind: 'return', value }, next: null }
}

export function stepClosureCatchFinally(delta, input) {
  const model = normalizeClosureDelta(delta)
  if (!model?.tail) throw Error('Invalid composed cleanup')
  if (input.site !== 3) {
    const step = stepClosureCatch(delta, input)
    return { local: input.retained, completion: step.completion, next: step.next ?? 3 }
  }
  const { argument, retained, caught: prior, fulfillment, reply } = input
  const pending = prior?.kind === 'return' && Number.isSafeInteger(prior.value) ||
    prior?.kind === 'fixture-rejection' && prior.site === 2
  if (!pending || !closureNumber(argument) || !Number.isSafeInteger(retained) || typeof fulfillment !== 'boolean' ||
      (fulfillment ? !closureNumber(reply) : reply !== undefined)) throw Error('Invalid joined cleanup completion')
  if (!fulfillment) return { local: retained, completion: { kind: 'fixture-rejection', site: 3 }, next: null }
  const value = closureEvaluator(argument, reply, () => retained, null)(model.tail[2])
  return model.tail[0] === 'finally-return' ?
    { local: retained, completion: { kind: 'return', value }, next: null } :
    { local: value, completion: prior, next: null }
}

// Compile the admitted two-level source scope into the same typed
// inner-to-outer unwinder. The live stack is separate from wire receipts.
export function closureHandlerStack(delta) {
  const model = normalizeClosureDelta(delta)
  if (!model?.nested) throw Error('Invalid nested closure handlers')
  return [
    { kind: model.outerFinally ? 'finally' : 'catch', scope: 'outer', site: 3, action: delta[6] },
    { kind: 'finally', scope: 'inner', site: 2, action: delta[7] },
  ]
}

function unwindClosureStack(stack, completion) {
  const remaining = [...stack]
  while (remaining.length) {
    const handler = remaining.pop()
    if (handler.kind === 'finally' || completion.kind === 'throw' || completion.kind === 'fixture-rejection') {
      return { handler, remaining }
    }
  }
  return { handler: null, remaining }
}

export function loopClosureHandlerStack(delta) {
  const model = normalizeClosureDelta(delta)
  if (!model?.loopFinally) throw Error('Invalid loop cleanup graph')
  return [{ kind: 'finally', scope: 'iteration', site: 2, action: model.loopFinally }]
}
export function stepLoopClosureFinally(delta, input) {
  const { site, iteration, argument, retained, caught, fulfillment, reply, stack, handler } = input
  const model = normalizeClosureDelta(delta)
  if (!model?.loopFinally || !Number.isInteger(iteration) || iteration < 1 || iteration > model.loop ||
      ![1, 2].includes(site) || !closureNumber(argument) || !Number.isSafeInteger(retained) ||
      typeof fulfillment !== 'boolean' || (fulfillment ? !closureNumber(reply) : reply !== undefined)) throw Error('Invalid loop cleanup state')
  const evaluate = closureEvaluator(argument, reply, () => retained, null)
  if (site === 1) {
    if (handler || caught || stack.length !== 1) throw Error('Invalid loop body handler')
    const selected = fulfillment && evaluate(model.control[1])
    const completion = !fulfillment ? { kind: 'fixture-rejection', site } : selected ?
      { kind: model.control[0] } : { kind: 'normal' }
    const next = unwindClosureStack(stack, completion)
    return { local: fulfillment && !selected ? evaluate(model.local[1][1]) : retained,
      completion, next: next.handler.site, stack: next.remaining, handler: next.handler, iteration }
  }
  if (handler?.kind !== 'finally' || handler.site !== 2 || stack.length || !caught ||
      !['normal', 'break', 'continue', 'fixture-rejection'].includes(caught.kind)) throw Error('Invalid loop cleanup handler')
  const completion = fulfillment ? caught : { kind: 'fixture-rejection', site }
  const local = fulfillment ? evaluate(handler.action) : retained
  const repeats = !['break', 'fixture-rejection'].includes(completion.kind) && iteration < model.loop
  return { local, completion: !repeats && completion.kind !== 'fixture-rejection' ? { kind: 'normal' } : completion,
    next: repeats ? 1 : null, stack: repeats ? loopClosureHandlerStack(delta) : [], handler: null, iteration: repeats ? iteration + 1 : iteration }
}

export function stepNestedClosureHandlers(delta, input) {
  const model = normalizeClosureDelta(delta)
  if (!model?.nested || !Array.isArray(input.stack) || input.stack.length > 2 ||
      (input.handler?.site ?? 1) !== input.site) throw Error('Invalid nested closure handlers')
  let local = input.retained, completion
  if (!input.handler) {
    if (!closureNumber(input.reply)) throw Error('Invalid protected fixture payload')
    const inner = ['return-cleanup-program', ...delta.slice(1, 6), delta[7]]
    const placed = stepClosureCleanup(inner, { ...input, bodyCompletion: undefined,
      reply: input.fulfillment ? input.reply : undefined })
    completion = !input.fulfillment ? { ...placed.completion, value: input.reply } : placed.completion
  } else if (input.handler.kind === 'catch') {
    const step = stepClosureCatch(delta, { ...input, site: 2 })
    completion = step.completion.kind === 'fixture-rejection' ? { ...step.completion, site: input.site } : step.completion
  } else {
    const pending = input.caught
    if (!pending || !closureNumber(input.argument) || !Number.isSafeInteger(local) ||
        typeof input.fulfillment !== 'boolean' || !closureNumber(input.reply)) throw Error('Invalid nested cleanup input')
    if (!input.fulfillment) completion = { kind: 'fixture-rejection', site: input.site, value: input.reply }
    else {
      const [mode, , expression] = input.handler.action
      const value = closureEvaluator(input.argument, input.reply, () => local, null)(expression)
      completion = mode === 'finally-return' ? { kind: 'return', value } : pending
      if (mode !== 'finally-return') local = value
    }
  }
  const { handler, remaining } = unwindClosureStack(input.stack, completion)
  return { local, completion, next: handler?.site ?? null, stack: remaining, handler }
}

export function stepClosureAddition(delta, captured, argument, completion, reply, retained, skipEffect = false) {
  const model = normalizeClosureDelta(delta)
  if (!model || skipEffect && !(model.branch || model.loop || model.cleanup) || !Number.isSafeInteger(captured) ||
      (model.argument ? !closureNumber(argument) : argument !== undefined) ||
      !['fulfill', 'reject'].includes(completion) ||
      (model.preAwait ? !Number.isSafeInteger(retained) : retained !== undefined) ||
      (completion === 'fulfill' && model.reply ? !closureNumber(reply) : reply !== undefined)) throw Error('Invalid closure transition input')
  if (completion === 'reject') return { kind: 'reject' }
  const reads = [], localWrites = []
  let localValue
  const evaluate = closureEvaluator(argument, reply, () => localValue, model.conditional ? reads : null)
  if (model.local) {
    const [initial, effect] = model.local
    if (model.preAwait) localValue = retained
    else {
      localValue = evaluate(initial[1])
      localWrites.push({ kind: 'let', value: localValue })
    }
    if (!skipEffect && (effect[0] === 'set' || evaluate(effect[1]))) {
      localValue = evaluate(effect[effect.length - 1])
      localWrites.push({ kind: 'set', value: localValue })
    }
  }
  const value = captured + evaluate(model.tree)
  if (!Number.isSafeInteger(value)) throw Error('Invalid modeled scalar update')
  return { kind: 'return', value, write: { before: captured, after: value }, ...(model.conditional ? { reads } : {}), ...(model.local ? { localWrites } : {}), ...(model.preAwait ? { retained: localValue } : {}) }
}
