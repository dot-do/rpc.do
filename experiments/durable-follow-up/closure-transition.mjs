import { normalCompletion, returnCompletion, throwCompletion, completeFinally, selectCatchValue, controlCompletion } from './language-completion.mjs'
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
  if (['iteration-pair-call', 'iteration-batch-call', 'iteration-shared-call'].includes(value[0])) {
    const shared = value[0] === 'iteration-shared-call'
    const count = shared ? value.length - 4 : value[0] === 'iteration-pair-call' ? 2 : 3
    if (![2, 3].includes(count) || value.length !== count + 4 || new Set(value.slice(1)).size !== count + 3 || !value.slice(1).every(closureArgumentName)) return null
    return { tree: ['read', 'reply'], argument: true, reply: true, retainedIterationPair: value.slice(4), ...(shared ? { sharedIterationCell: true } : {}) }
  }
  if (value[0] === 'iteration-retained-call') {
    if (value.length !== 6 || new Set(value.slice(1)).size !== 5 || !value.slice(1).every(closureArgumentName)) return null
    return { tree: ['read', 'reply'], argument: true, reply: true, retainedIterationCallable: value[4] }
  }
  if (value[0] === 'retained-reply-call') {
    if (value.length !== 5 || new Set(value.slice(1)).size !== 4 || !value.slice(1).every(closureArgumentName)) return null
    return { tree: ['read', 'reply'], argument: true, reply: true, retainedReplyCallable: value[3] }
  }
  if (value[0] === 'nested-reply-call') {
    if (value.length !== 4 || !closureArgumentName(value[3]) || [value[1], value[2]].includes(value[3])) return null
    return { tree: ['read', 'reply'], argument: true, reply: true, allocateReplyCallable: value[3] }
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
    if (depth > 4 || ++nodes > (stages.length === 2 || loopFinally && value[6]?.length === 8 ? 23 : 15) || !Array.isArray(node)) return null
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
    if (!Array.isArray(edge) || (loopFinally ? ![6, 7, 8].includes(edge.length) || edge[0] !== 'repeat-finally' :
        ![3, 4].includes(edge.length) || edge[0] !== 'repeat') || ![2, 3].includes(edge[1]) ||
        !closureArgumentName(edge[2]) || [value[1], value[2], value[3]].includes(edge[2]) || value[4][1][0] !== 'set') return null
    if (edge.length >= 4) {
      const control = edge[3]
      if (!Array.isArray(control) || control.length !== 2 || !['break', 'continue'].includes(control[0]) ||
          walk(control[1], 0, true) !== 'boolean') return null
      conditional = true
    }
    if (loopFinally && (!closureArgumentName(edge[4]) || [value[1], value[2], value[3], edge[2]].includes(edge[4]) ||
        walk(edge[5], 0, true) !== 'number' || edge.length >= 7 && !closureArgumentName(edge[6]))) return null
    if (loopFinally && edge.length === 8) {
      const outer = edge[7]
      if (!Array.isArray(outer) || outer.length !== 4 || !closureArgumentName(outer[0]) || outer[0] === edge[6] ||
          ![2, 3].includes(outer[1]) || outer[1] * edge[1] > 4 || !closureArgumentName(outer[2]) ||
          [value[1], value[2], value[3], edge[2], edge[4]].includes(outer[2]) ||
          edge[3][0] !== 'continue' || walk(outer[3], 0, true) !== 'boolean') return null
    }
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
    ...(value[6][0] !== 'finally' ? { overrideKind: value[6][0] === 'finally-throw' ? 'throw' : 'return' } : {}) } : {}) } : {}), ...(loop ? { loop: value[6][1], ...(value[6].length >= 4 ? { control: value[6][3] } : {}), ...(loopFinally ? { loopFinally: value[6][5], ...(value[6].length >= 7 ? { loopTarget: value[6][6] } : {}), ...(value[6].length === 8 ? { outerLoop: value[6][7] } : {}) } : {}) } : {}) } : null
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
  const current = abrupt === 'throw' ? throwCompletion({ value, origin: { kind: 'source', site } }) :
    abrupt === 'return' ? returnCompletion(value) : normalCompletion()
  const completion = site === 2 ? completeFinally(bodyCompletion, current) : current
  return { local: abrupt ? retained : value, completion, next: site === 1 ? 2 : null }
}

export function stepClosureCatch(delta, { site, argument, retained, caught, fulfillment, reply }) {
  const model = normalizeClosureDelta(delta)
  const fromCaught = selectCatchValue(caught, value => value.kind === 'throw' && value.origin?.kind === 'source' && value.origin.site === 1 ||
    value.kind === 'fixture-rejection' && (value.site === 1 || model?.nested && value.site === 2))
  if (!model?.catcher || !closureNumber(argument) || !Number.isSafeInteger(retained) || typeof fulfillment !== 'boolean' ||
      (site === 1 ? caught !== undefined : site !== 2 || !fromCaught) ||
      (fulfillment || site === 1 ? !closureNumber(reply) : reply !== undefined)) throw Error('Invalid closure catch transition')
  if (site === 1 && !fulfillment) return { completion: { kind: 'fixture-rejection', site, value: reply }, next: 2 }
  if (site === 2 && !fulfillment) return { completion: { kind: 'fixture-rejection', site }, next: null }
  const value = closureEvaluator(argument, reply, () => retained, null, fromCaught?.value)
    (site === 1 ? model.local[1][1] : model.catcher)
  return site === 1 && model.bodyKind === 'throw' ?
    { completion: throwCompletion({ value, origin: { kind: 'source', site } }), next: 2 } :
    { completion: returnCompletion(value), next: null }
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
  const returning = model.tail[0] === 'finally-return'
  return { local: returning ? retained : value,
    completion: completeFinally(prior, returning ? returnCompletion(value) : normalCompletion()), next: null }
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
  return [{ kind: 'finally', scope: 'iteration', site: 2, action: model.loopFinally,
    ...(model.outerLoop ? { targets: [model.loopTarget, model.outerLoop[0]] } : {}) }]
}
export function stepLoopClosureFinally(delta, input) {
  const { site, occurrence, iteration, outerIteration, argument, retained, caught, fulfillment, reply, stack, handler } = input
  const model = normalizeClosureDelta(delta)
  if (!model?.loopFinally || !Number.isInteger(iteration) || iteration < 1 || iteration > model.loop ||
      (model.outerLoop ? !Number.isInteger(outerIteration) || outerIteration < 1 || outerIteration > model.outerLoop[1] ||
        occurrence !== ((outerIteration - 1) * model.loop + iteration - 1) * 2 + site : outerIteration !== undefined) ||
      ![1, 2].includes(site) || !closureNumber(argument) || !Number.isSafeInteger(retained) ||
      typeof fulfillment !== 'boolean' || (fulfillment ? !closureNumber(reply) : reply !== undefined)) throw Error('Invalid loop cleanup state')
  const evaluate = closureEvaluator(argument, reply, () => retained, null)
  if (site === 1) {
    if (handler || caught || stack.length !== 1) throw Error('Invalid loop body handler')
    const selected = fulfillment && evaluate(model.control[1])
    const exitsOuter = !selected && fulfillment && model.outerLoop && evaluate(model.outerLoop[3])
    const completion = !fulfillment ? { kind: 'fixture-rejection', site } : selected ?
      controlCompletion(model.control[0], model.loopTarget) : exitsOuter ?
        controlCompletion('break', model.outerLoop[0]) : normalCompletion()
    const next = unwindClosureStack(stack, completion)
    return { local: fulfillment && !selected && !exitsOuter ? evaluate(model.local[1][1]) : retained,
      completion, next: next.handler.site, stack: next.remaining, handler: next.handler, iteration,
      ...(model.outerLoop ? { outerIteration } : {}) }
  }
  if (handler?.kind !== 'finally' || handler.site !== 2 || stack.length || !caught ||
      !['normal', 'break', 'continue', 'fixture-rejection'].includes(caught.kind) ||
      (model.outerLoop ?
        caught.target !== (caught.kind === 'continue' ? model.loopTarget : caught.kind === 'break' ? model.outerLoop[0] : undefined) ||
          handler.targets?.length !== 2 || handler.targets[0] !== model.loopTarget || handler.targets[1] !== model.outerLoop[0] :
        caught.target !== (['break', 'continue'].includes(caught.kind) ? model.loopTarget : undefined))) throw Error('Invalid loop cleanup handler')
  const completion = fulfillment ? caught : { kind: 'fixture-rejection', site }
  const local = fulfillment ? evaluate(model.outerLoop ? model.loopFinally : handler.action) : retained
  const survives = !['break', 'fixture-rejection'].includes(completion.kind)
  const advanceOuter = survives && model.outerLoop && iteration === model.loop && outerIteration < model.outerLoop[1]
  const repeats = survives && (iteration < model.loop || advanceOuter)
  return { local, completion: !repeats && completion.kind !== 'fixture-rejection' ? { kind: 'normal' } : completion,
    next: repeats ? 1 : null, stack: repeats ? loopClosureHandlerStack(delta) : [], handler: null, iteration: advanceOuter ? 1 : repeats ? iteration + 1 : iteration,
    ...(model.outerLoop ? { outerIteration: advanceOuter ? outerIteration + 1 : outerIteration } : {}) }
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
      completion = completeFinally(pending, mode === 'finally-return' ? returnCompletion(value) : normalCompletion())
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

// Canonical host-neutral control for the admitted linear, guarded and
// looping expressions. Wire recipes remain unchanged; the receiver
// builds this graph only after checking every scoped expression.
export function closureControlGraph(delta) {
  const model = normalizeClosureDelta(delta)
  if (!model || model.loopFinally || !(model.stages || model.branch || model.loop)) return null
  const terminal = (apply = true) => ({ target: null, apply })
  const advance = (target, set) => ({ target, ...(set ? { set } : {}) })
  let sites, budget
  if (model.stages) {
    budget = model.stages.length + 1
    sites = [...model.stages.map((expr, i) => ({ id: i + 1, next: advance(i + 2, expr) })),
      { id: budget, next: terminal() }]
  } else if (model.branch) {
    budget = model.joins ? 3 : 2
    sites = [{ id: 1, when: model.branch, yes: advance(2), no: model.joins ? advance(3) : terminal(false) },
      { id: 2, next: model.joins ? advance(3, model.local[1][1]) : terminal() }]
    if (model.joins) sites.push({ id: 3, next: terminal(false) })
  } else {
    budget = model.loop
    const set = model.local[1][1]
    const node = { id: 1, next: advance(1, set), whenExhausted: terminal() }
    if (model.control) {
      node.when = model.control[1]
      node.yes = model.control[0] === 'break' ? terminal(false) : advance(1)
      node.no = node.next
      node.control = model.control[0]
    }
    sites = [node]
  }
  // A graph is inspection data: callers never supply it as authority.
  const ids = new Set(sites.map(({ id }) => id))
  if (!ids.has(1) || ids.size !== sites.length || budget < 2 || budget > 3 ||
      sites.some(node => [node.next, node.yes, node.no, node.whenExhausted].some(edge =>
        edge && edge.target !== null && !ids.has(edge.target)))) throw Error('Invalid derived closure control graph')
  return { version: 1, entry: 1, budget, sites }
}
export function stepClosureControl(delta, { site, occurrence, argument, local, fulfilled, reply }) {
  const graph = closureControlGraph(delta), node = graph?.sites.find(({ id }) => id === site)
  if (!node || !Number.isInteger(occurrence) || occurrence < 1 || occurrence > graph.budget ||
      !closureNumber(argument) || !Number.isSafeInteger(local) || typeof fulfilled !== 'boolean' ||
      (fulfilled ? !closureNumber(reply) : reply !== undefined)) throw Error('Invalid owned closure graph step')
  if (!fulfilled) return { next: null, local, apply: false }
  const evaluate = closureEvaluator(argument, reply, () => local, null)
  const selected = node.when ? evaluate(node.when) : null
  let edge = selected === null ? node.next : selected ? node.yes : node.no
  const action = node.control ? selected ? node.control : 'set' : undefined
  if (node.whenExhausted && occurrence === graph.budget && edge.target !== null) {
    edge = action ? { target: null, set: edge.set, apply: false } : node.whenExhausted
  }
  // Controlled loop locals carry changes through the graph, including
  // the last iteration. Other terminal edges preserve the old evaluator.
  const controlled = Boolean(action)
  const value = edge.set ? evaluate(edge.set) : local
  if (edge.target !== null && occurrence >= graph.budget) throw Error('Closure graph fuel exhausted')
  return { next: edge.target, local: value, apply: edge.apply ?? !controlled, selected, action }
}

// One finite continuation contract for checked local control and the
// two admitted handler-stack families. Topology is re-derived from
// source-linked data; no caller provides an executable graph.
export function closureContinuationGraph(delta) {
  const control = closureControlGraph(delta)
  if (control) return { ...control, family: 'local-control', maximumHandlerDepth: 0 }
  const model = normalizeClosureDelta(delta)
  if (model?.retainedIterationPair) return { version: 1, family: model.sharedIterationCell ? 'iteration-shared-call' : model.retainedIterationPair.length === 2 ? 'iteration-pair-call' : 'iteration-batch-call', entry: 1, budget: 1,
    maximumHandlerDepth: 0, sites: [{ id: 1, successors: [null] }] }
  if (model?.retainedIterationCallable) return { version: 1, family: 'iteration-retained-call', entry: 1, budget: 2,
    maximumHandlerDepth: 0, sites: [{ id: 1, successors: [1, null] }] }
  if (model?.retainedReplyCallable) return { version: 1, family: 'retained-reply-call', entry: 1, budget: 2,
    maximumHandlerDepth: 0, sites: [{ id: 1, successors: [2, null] }, { id: 2, successors: [null] }] }
  if (model?.nested) return {
    version: 1, family: 'nested-handlers', entry: 1, budget: 3, maximumHandlerDepth: 2,
    sites: [{ id: 1, successors: [2] }, { id: 2, successors: [3, null] }, { id: 3, successors: [null] }],
  }
  if (model?.loopFinally) return {
    version: 1, family: 'loop-handlers', entry: 1, budget: model.loop * (model.outerLoop?.[1] ?? 1) * 2, maximumHandlerDepth: 1,
    ...(model.outerLoop ? { outerLoop: { target: model.outerLoop[0], iterations: model.outerLoop[1] } } : {}), ...(model.loopTarget !== undefined ? { loopTarget: model.loopTarget } : {}),
    sites: [{ id: 1, successors: [2] }, { id: 2, successors: [1, null] }],
  }
  if (model?.catcher) return {
    version: 1, family: model.tail ? 'catch-finally' : 'catch-only', entry: 1, budget: model.tail ? 3 : 2,
    maximumHandlerDepth: 1, sites: model.tail ? [
      { id: 1, successors: [2, 3] }, { id: 2, successors: [3] }, { id: 3, successors: [null] },
    ] : [{ id: 1, successors: [2, null] }, { id: 2, successors: [null] }],
  }
  if (model?.cleanup) return { version: 1, family: 'finally-only', entry: 1, budget: 2,
    maximumHandlerDepth: 1, sites: [{ id: 1, successors: [2] }, { id: 2, successors: [null] }] }
  if (model) return { version: 1, family: 'direct-closure', entry: 1, budget: 1,
    maximumHandlerDepth: 0, sites: [{ id: 1, successors: [null] }] }
  return null
}
export function stepClosureContinuation(delta, input) {
  const graph = closureContinuationGraph(delta), node = graph?.sites.find(({ id }) => id === input?.site)
  if (!node || !Number.isInteger(input.occurrence) || input.occurrence < 1 || input.occurrence > graph.budget) {
    throw Error('Invalid owned continuation graph step')
  }
  if (['iteration-retained-call', 'iteration-pair-call', 'iteration-batch-call', 'iteration-shared-call'].includes(graph.family)) {
    const { occurrence, argument, fulfilled, reply } = input
    if (!closureNumber(argument) || typeof fulfilled !== 'boolean' || (fulfilled ? !closureNumber(reply) : reply !== undefined))
      throw Error('Invalid retained iteration step')
    if (graph.family !== 'iteration-retained-call') return fulfilled ?
      { next: null, orderedCaptures: delta.slice(4).map((_, index, slots) => graph.family === 'iteration-shared-call' ? slots.length : index), addend: reply } : { next: null, completion: { kind: 'reject' } }
    return fulfilled ? { next: occurrence === 1 ? 1 : null, invocation: { expectedCapture: occurrence - 1, addend: reply } } :
      { next: null, completion: { kind: 'reject' } }
  }
  if (graph.family === 'retained-reply-call') {
    const { site, occurrence, argument, fulfilled, reply, local } = input
    if (site !== occurrence || !closureNumber(argument) || typeof fulfilled !== 'boolean' ||
        (fulfilled ? !closureNumber(reply) : reply !== undefined) ||
        (site === 1 ? local !== undefined : !closureNumber(local))) throw Error('Invalid retained callable step')
    if (!fulfilled) return { next: null, completion: { kind: 'reject' } }
    if (site === 1) return { next: 2, local: reply, allocation: { name: delta[3], binding: delta[2], value: reply } }
    return { next: null, invocation: { name: delta[3], expectedCapture: local, addend: reply } }
  }
  if (graph.family === 'direct-closure') {
    if (typeof input.fulfilled !== 'boolean' || input.stack?.length || input.handler || input.caught) {
      throw Error('Invalid direct continuation state')
    }
    const completion = stepClosureAddition(delta, input.captured, input.argument,
      input.fulfilled ? 'fulfill' : 'reject', input.reply, input.local)
    return { kind: 'complete', next: null, completion }
  }
  if (graph.family === 'local-control') {
    const effect = stepClosureControl(delta, input)
    return { ...effect, kind: effect.next === null ? 'complete' : 'resume' }
  }
  if (['catch-only', 'catch-finally', 'finally-only'].includes(graph.family)) {
    const request = { ...input, retained: input.local, fulfillment: input.fulfilled }
    const effect = graph.family === 'catch-only' ? stepClosureCatch(delta, request) :
      graph.family === 'catch-finally' ? stepClosureCatchFinally(delta, request) :
        stepClosureCleanup(delta, { ...request, bodyCompletion: input.caught })
    const local = effect.local ?? input.local
    if (!node.successors.includes(effect.next) || effect.next !== null && input.occurrence >= graph.budget ||
        !Number.isSafeInteger(local)) throw Error('Invalid derived owned handler transition')
    return { ...effect, local, kind: effect.next === null ? 'complete' : 'resume' }
  }
  const canonical = graph.family === 'nested-handlers' ? closureHandlerStack(delta) : loopClosureHandlerStack(delta)
  const { stack, handler } = input
  const names = (values) => values.map(({ kind, site, scope }) => kind + ':' + site + ':' + scope).join(',')
  const expectedStack = canonical.filter(({ site }) => site > input.site)
  if (!Array.isArray(stack) || stack.length > graph.maximumHandlerDepth || names(stack) !== names(expectedStack) ||
      input.site !== 1 && (!handler || names([handler]) !== names(canonical.filter(({ site }) => site === input.site))) ||
      input.site === 1 && handler) throw Error('Invalid owned handler graph state')
  // Recover instruction bodies from the admitted graph, never from a
  // snapshot's copies of stack/cursor records.
  const request = { ...input, retained: input.local, fulfillment: input.fulfilled, stack: expectedStack,
    handler: canonical.find(({ site }) => site === input.site) }
  const effect = graph.family === 'nested-handlers' ? stepNestedClosureHandlers(delta, request) : stepLoopClosureFinally(delta, request)
  if (!node.successors.includes(effect.next) || effect.next !== null && input.occurrence >= graph.budget ||
      effect.stack.length > graph.maximumHandlerDepth || !Number.isSafeInteger(effect.local)) {
    throw Error('Invalid derived handler graph transition')
  }
  return { ...effect, kind: effect.next === null ? 'complete' : 'resume' }
}
