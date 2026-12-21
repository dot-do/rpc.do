import { validOwnedThenable, ownedThenableRejection, validOwnedPromiseExecutor, ownedExecutorInitialOutcome, validOwnedAsyncReturn, ownedAsyncReturnInitialOutcome } from './owned-thenable.mjs'
export const boundedPromiseInteger = (n) => Number.isInteger(n) && n >= 0 && n <= 9999

// A transportable recipe, not a callable reference.
export function isScalarReaction(handler) {
  if (handler === null) return true
  return Array.isArray(handler) && (handler[0] === 'throw-input' ? handler.length === 1 :
    handler.length === 2 && ['add', 'throw'].includes(handler[0]) && boundedPromiseInteger(handler[1]))
}

export function runScalarReaction(fulfilled, scalar, onFulfilled, onRejected) {
  const selected = fulfilled ? onFulfilled : onRejected
  if (selected === null) return [fulfilled, scalar, 'pass']
  const [op, n] = selected
  if (op === 'adopt-reject-add') return [false, scalar + n, op]
  if (op === 'adopt-add') return [true, scalar + n, op]
  if (op === 'add') return [true, scalar + n, op]
  return [false, op === 'throw-input' ? scalar : n, op]
}

export const maxIntrinsicReactionStages = 4
export const isBoundedScalarChain = (stages) => Array.isArray(stages) && stages.length >= 1 &&
  stages.length <= maxIntrinsicReactionStages && Array.from(stages).every((pair) =>
    Array.isArray(pair) && pair.length === 2 && Array.from(pair).every(isScalarReaction))
export const isTwoStageScalarChain = (stages) => isBoundedScalarChain(stages) && stages.length === 2

const isAdoptRecipe = (recipe, allowReject) => Array.isArray(recipe) && recipe.length === 2 &&
  (recipe[0] === 'adopt-add' || (allowReject && recipe[0] === 'adopt-reject-add')) && boundedPromiseInteger(recipe[1])
export const isAdoptingScalarChain = (stages, allowReject = false) => Array.isArray(stages) && stages.length >= 1 &&
  stages.length <= maxIntrinsicReactionStages && Array.from(stages).every((pair) =>
    Array.isArray(pair) && pair.length === 2 && Array.from(pair).every((recipe) => isScalarReaction(recipe) || isAdoptRecipe(recipe, allowReject))) &&
  stages.flat().filter((recipe) => isAdoptRecipe(recipe, allowReject)).length === 1

export const isScalarFinalizer = (recipe) => Array.isArray(recipe) && recipe.length === 2 &&
  ['cleanup', 'throw'].includes(recipe[0]) && boundedPromiseInteger(recipe[1])

export const isTwoSettledScalarInputs = (inputs, allowBothReject = false) => Array.isArray(inputs) && inputs.length === 2 &&
  Array.from(inputs).every((input) => Array.isArray(input) && input.length === 2 &&
    typeof input[0] === 'boolean' && boundedPromiseInteger(input[1])) &&
  (allowBothReject || inputs.filter(([fulfilled]) => !fulfilled).length <= 1)

// Pure internal job transition. The scheduler owns which job runs, its
// parent/owner identity, FIFO placement, stage and binding; this reducer
// supplies only the resulting settled signal and the next kind of work.
export function transitionIntrinsicPromiseJob({ kind, fulfilled, scalar, handlers }) {
  if (!['then', 'adopt', 'forward'].includes(kind) || typeof fulfilled !== 'boolean' ||
      !Number.isSafeInteger(scalar) || scalar < 0) throw Error('Invalid bounded intrinsic reaction job')
  if (kind === 'adopt' || kind === 'forward') {
    if (handlers !== undefined) throw Error('Unexpected handlers on intrinsic adoption job')
    return { next: kind === 'adopt' ? 'forward' : 'downstream', fulfilled, scalar }
  }
  if (!Array.isArray(handlers) || handlers.length !== 2 ||
      !Array.from(handlers).every(h => isScalarReaction(h) || isAdoptRecipe(h, true)))
    throw Error('Invalid bounded intrinsic handlers')
  const [outcome, value, action] = runScalarReaction(fulfilled, scalar, handlers[0], handlers[1])
  if (!Number.isSafeInteger(value) || value < 0) throw Error('Intrinsic reaction scalar overflow')
  return { next: action === 'adopt-add' || action === 'adopt-reject-add' ? 'adopt' : 'downstream',
    fulfilled: outcome, scalar: value, action }
}

// Descriptors for independent scalar computations consumed by an internal
// aggregate. Marker observations are interpreted only on the selected arm.
export const computedAllHandler = recipe => recipe?.[0]==='mark' ? recipe[2] : recipe
const validComputedHandler = recipe => isScalarReaction(recipe) ||
  Array.isArray(recipe)&&recipe.length===3&&recipe[0]==='mark'&&boundedPromiseInteger(recipe[1])&&
    recipe[2]!==null&&isScalarReaction(recipe[2])
export const isComputedFinallyStage=stage=>Array.isArray(stage)&&stage.length===4&&stage[0]==='finally'&&
  (stage[1]===null||boundedPromiseInteger(stage[1]))&&['return','throw','resolve','reject'].includes(stage[2])&&boundedPromiseInteger(stage[3])
export const retainIntrinsicFinallyOutcome=(fulfilled,scalar,cleanup,reason)=>
  cleanup==='throw'||cleanup==='reject'?{fulfilled:false,scalar:reason}:{fulfilled,scalar}
function reduceComputedStage(ok,value,stage){
  if(isComputedFinallyStage(stage)){
    const {fulfilled,scalar}=retainIntrinsicFinallyOutcome(ok,value,stage[2],stage[3])
    return [fulfilled,scalar]
  }
  return runScalarReaction(ok,value,...stage.map(computedAllHandler))
}
function computedInitialOutcome([kind,seed]){
  // Admission checks the first potential settlement without executing observations.
  return kind==='executor'?ownedExecutorInitialOutcome(seed):kind==='async-return'?ownedAsyncReturnInitialOutcome(seed):[kind,seed]
}
export function validComputedAll(inputs, allowFinally=false, allowExecutor=false, allowAsyncReturn=false){
  return Array.isArray(inputs)&&inputs.length===2&&Array.from(inputs).every(input=>{
    if(!Array.isArray(input)||input.length!==3||
      !(typeof input[0]==='boolean'&&boundedPromiseInteger(input[1]) ||
        allowExecutor&&input[0]==='executor'&&validOwnedPromiseExecutor(input[1]) ||
        allowAsyncReturn&&input[0]==='async-return'&&validOwnedAsyncReturn(input[1])))return false
    const stages=input[2]
    if(!Array.isArray(stages)||stages.length<1||stages.length>maxIntrinsicReactionStages||
        !Array.from(stages).every(pair=>Array.isArray(pair)&&pair.length===2&&Array.from(pair).every(validComputedHandler)||
          allowFinally&&isComputedFinallyStage(pair))||stages.filter(isComputedFinallyStage).length>1)return false
    let [ok,value]=computedInitialOutcome(input)
    if(!boundedPromiseInteger(value))return false
    for(const handlers of stages){
      [ok,value]=reduceComputedStage(ok,value,handlers)
      if(!boundedPromiseInteger(value))return false
    }
    return true
  })
}
function computedInputRejected(input){
  let [ok,value]=computedInitialOutcome(input)
  for(const handlers of input[2])[ok,value]=reduceComputedStage(ok,value,handlers)
  return !ok
}

export function validComputedAggregateProgram(mode, inputs, selector){
  if(!validComputedAll(inputs,mode!=='race',true,mode!=='race'))return false
  if(mode==='race')return selector===null
  if(mode==='any'){
    const allRejected=inputs.every(computedInputRejected)
    // Raw AggregateError cannot escape the module contract.
    return selector===null?!allRejected:allRejected&&Array.isArray(selector)&&
      (selector.length===2&&selector[0]==='catch-reason'&&[0,1].includes(selector[1])||
       selector.length===1&&selector[0]==='catch-is-aggregate-error')
  }
  if(mode!=='allSettled'||!Array.isArray(selector)||![0,1].includes(selector[0]))return false
  if(selector.length===3)return selector[1]==='status'&&selector[2]==='fulfilled'
  return selector.length===2&&selector[1]===(computedInputRejected(inputs[selector[0]])?'reason':'value')
}

// Each supported chain has exactly one FIFO job per stage, then one
// aggregate input job. Shorter wins; ties retain input request order.
// This static property characterizes outcome metadata, not runtime scheduling.
function computedRaceMayReject(inputs){
  return computedInputRejected(inputs[inputs[0][2].length<=inputs[1][2].length?0:1])
}

// Derive a transport-neutral readiness shape from bounded static
// dependencies and admitted Promise chain instructions. This does not run
// the modules, predict job ordering, or accept a sender's ready set.
export function describeIntrinsicDependencyGraph(entry, modules, { closedPair = false, ownedThenable = false, ownedThenProperty = false, ownedNestedThenable=false, computedAll=false, computedAggregate=false } = {}) {
  if (!Array.isArray(modules) || modules.length < 3 || modules.length > 5) return null
  const byId = new Map(modules.map(m => [m?.url, m]))
  if (byId.size !== modules.length || !byId.has(entry)) return null
  const owners = [], initiallyReady = [], active = new Set(), waits = new Map()
  let edges = 0, rejections = 0, thenableCount = 0, computedCount = 0
  for (const m of modules) {
    if (typeof m?.url !== 'string' || !Array.isArray(m.requests) || m.requests.length > 3 ||
        new Set(m.requests).size !== m.requests.length || m.requests.some(dep => !byId.has(dep)) ||
        !Array.isArray(m.steps) || m.steps.length > 16 ||
        Array.from(m.steps).some(op => !Array.isArray(op) || !['observe', 'init', 'write', 'promise-chain-await'].includes(op[0]) && !(ownedThenable && op[0]==='promise-owned-thenable-await') && !(computedAll&&op[0]==='promise-computed-all-bind') && !(computedAggregate&&op[0]==='promise-computed-aggregate-bind'))) return null
    edges += m.requests.length
  }
  if (edges > 8 || modules.some(m => m.requests.includes(m.url))) return null
  let component, cycleRoot
  if (closedPair) {
    const reach = new Map()
    for (const { url } of modules) {
      const seen = new Set()
      function walk(id) {
        if (seen.has(id)) return
        seen.add(id)
        for (const dep of byId.get(id).requests) walk(dep)
      }
      walk(url)
      reach.set(url, seen)
    }
    component = [...byId.keys()].filter(url => [...reach.get(url)].some(dep => dep !== url && reach.get(dep).has(url))).sort()
    if (component.length !== 2 || component.includes(entry) ||
        !component.every(url => byId.get(url).requests.length === 1 &&
          byId.get(url).requests.every(dep => component.includes(dep)))) return null
  }
  function visit(url) {
    if (active.has(url)) return null
    if (component?.includes(url)) cycleRoot ??= url
    if (waits.has(url)) return waits.get(url)
    active.add(url)
    const { requests, steps } = byId.get(url)
    let dependsOnAsync = false
    for (const dep of requests) {
      const internal = component?.includes(url) && component.includes(dep)
      // Only skip this closed pair's active DFS edge for readiness; the
      // execution scheduler receives the original requests, not this cut.
      if (internal && active.has(dep)) continue
      const pending = visit(dep)
      if (pending === null) return null
      dependsOnAsync ||= pending || Boolean(component?.includes(dep) && !internal)
    }
    const chains = steps.filter(op => op[0] === 'promise-chain-await'||op[0]==='promise-owned-thenable-await'||op[0]==='promise-computed-all-bind'||op[0]==='promise-computed-aggregate-bind')
    if (chains.length > 1) return null
    if (chains.length) {
      const [op] = chains, [, fulfilled, seed, stages] = op
      if(op[0]==='promise-owned-thenable-await'){
        if(op.length!==3||!validOwnedThenable(seed,ownedThenProperty,ownedNestedThenable))return null
        thenableCount++
        if(ownedThenableRejection(seed))rejections++
      }else if(op[0]==='promise-computed-aggregate-bind'){
        if(op.length!==5||!validComputedAggregateProgram(op[4],seed,stages))return null
        computedCount++
        if(op[4]==='race'&&computedRaceMayReject(seed))rejections++
      }else if(op[0]==='promise-computed-all-bind'){
        if(op.length!==4||!validComputedAll(seed)||![0,1].includes(stages))return null
        computedCount++
        if(seed.some(computedInputRejected))rejections++
      }else{
        if (op.length !== 4 || typeof fulfilled !== 'boolean' || !boundedPromiseInteger(seed) ||
            !isBoundedScalarChain(stages) && !isAdoptingScalarChain(stages, true)) return null
        let outcome = fulfilled, value = seed
        for (const [yes, no] of stages) [outcome, value] = runScalarReaction(outcome, value, yes, no)
        if (!outcome) rejections++
      }
      owners.push(url)
      if (!dependsOnAsync) initiallyReady.push(url)
    }
    active.delete(url)
    const asynchronous = Boolean(chains.length) || dependsOnAsync
    waits.set(url, asynchronous)
    return asynchronous
  }
  if (visit(entry) !== true || waits.size !== byId.size || owners.length !== 2 ||
      owners.includes(entry) || initiallyReady.length === 0 || ownedThenable && thenableCount!==1 || (computedAll||computedAggregate)&&computedCount!==1) return null
  const inside = closedPair ? owners.filter(url => component.includes(url)) : []
  if (closedPair && (inside.length !== 1 || !initiallyReady.includes(inside[0]))) return null
  return { owners, initiallyReady, terminalRejections: rejections,
    ...(closedPair ? { component: { members: component, cycleRoot, internalOwner: inside[0] } } : {}) }
}

// The v1/v2 readers keep their original leaf placement and failure domains.
export function intrinsicSiblingTopology(entry, modules, competing = false) {
  const graph = describeIntrinsicDependencyGraph(entry, modules)
  if (!graph || modules.length !== 3 || graph.initiallyReady.length !== 2) return false
  const root = modules.find(m => m.url === entry)
  if (root.requests.length !== 2 || root.requests.some(url => !graph.owners.includes(url)) ||
      modules.some(m => m.url !== entry && m.requests.length)) return false
  return competing ? graph.terminalRejections === 2 : graph.terminalRejections <= 1
}
