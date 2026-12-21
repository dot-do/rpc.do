import { ownedSymbolCompletionRef } from './owned-symbol-completion.mjs'
import { ownedRecordCompletionRef } from './owned-record-completion.mjs'
import { isCompletionPrimitivePayload } from './owned-completion-value.mjs'
import { ownedErrorReference } from './owned-error-value.mjs'
import { createOwnedPromisePhases } from './owned-promise-phases.mjs'
import { validOwnedThenable, resolveOwnedThenable, hasOwnedNestedResolution, runOwnedPromiseExecutor, runOwnedAsyncReturn, ownedAsyncCatchFrame } from './owned-thenable.mjs'
import { reduceSettledAggregate, reducePendingAggregate, pendingAggregateSpec, pendingGroupSites, settledAggregateMode, projectComputedAnyRejection } from './settled-aggregate.mjs'
import { boundedPromiseInteger, isScalarReaction, isBoundedScalarChain, isAdoptingScalarChain, isScalarFinalizer, isTwoSettledScalarInputs, transitionIntrinsicPromiseJob, validComputedAll, computedAllHandler, validComputedAggregateProgram, isComputedFinallyStage, retainIntrinsicFinallyOutcome } from './promise-reaction.mjs'

function taggedBodyRejection(value, mode){
  if(!['error','mixed','exact','special','ground','record','symbol','union'].includes(mode))return false
  return (['symbol','union'].includes(mode)&&ownedSymbolCompletionRef(value))||(['record','union'].includes(mode)&&ownedRecordCompletionRef(value))||ownedErrorReference(value)||mode!=='error'&&isCompletionPrimitivePayload(value,['special','ground','record','symbol','union'].includes(mode)?mode:mode==='exact')
}

// Experimental scheduler oracle, not a wire admission/execution path.
// Closed inert operations only: observe scalar, and at most one modeled await.
export function referenceScc(entry, records) {
  return runSccTransitions(entry, records)
}

// Optional local body driver; never populated from a serialized program.
export function runSccTransitions(entry, records, execute) {
  const machine = createSccTransitionStepper(entry, records, execute)
  while (machine.step()) { /* drain the same scheduler jobs */ }
  return machine.result()
}

// Shared by intrinsically owned static DAGs and closed deferred subtrees.
export function createIntrinsicDependencyStepper(entry,records,execute,additionalRoots = []) {
  return createSccTransitionStepper(entry,records,execute,true,false,2,true,additionalRoots)
}

export function createSccTransitionStepper(entry, records, execute, splitReactions = false, manualReplies = false, maxAwaits = 2, firstRejection = false, additionalRoots = []) {
  if (firstRejection && (!splitReactions || manualReplies || maxAwaits !== 2)) throw Error('Invalid first-rejection profile')
  if (maxAwaits !== 2 && !(maxAwaits === 3 && splitReactions && manualReplies)) throw Error('Invalid reference await budget')
  if (!Array.isArray(records) || !records.length || records.length > 16) throw Error('Invalid reference records')
  const map = new Map()
  let awaits = 0
  let continuationBudget=0
  for (const { id, requests, body } of records) {
    if (typeof id !== 'string' || map.has(id) || !Array.isArray(requests) || requests.length > 16 ||
        new Set(requests).size !== requests.length || !Array.isArray(body) || body.length > 16) throw Error('Invalid reference module')
    const groups = pendingGroupSites(body)
    for (const op of body) {
      if (Array.isArray(op) && op[0] === 'promise-await' && op.length === 3 &&
        splitReactions && !manualReplies && typeof op[1] === 'boolean' && Number.isSafeInteger(op[2])) {
        awaits++
        continue
      }
      if (Array.isArray(op) && op[0] === 'promise-then-await' && op.length === 4 &&
        splitReactions && !manualReplies && typeof op[1] === 'boolean' &&
        [op[2], op[3]].every((x) => Number.isSafeInteger(x) && x >= 0 && x <= 9999)) {
        awaits++
        continue
      }
      if (Array.isArray(op) && op[0] === 'promise-branch-await' && op.length === 5 &&
        splitReactions && !manualReplies && typeof op[1] === 'boolean' && boundedPromiseInteger(op[2]) &&
        isScalarReaction(op[3]) && isScalarReaction(op[4])) {
        awaits++
        continue
      }
      if (Array.isArray(op) && op[0] === 'promise-chain-await' && op.length === 4 &&
        splitReactions && !manualReplies && typeof op[1] === 'boolean' && boundedPromiseInteger(op[2]) &&
        (isBoundedScalarChain(op[3]) || isAdoptingScalarChain(op[3], true))) {
        awaits++
        continue
      }
      if(Array.isArray(op)&&op[0]==='promise-computed-aggregate-bind'&&execute&&splitReactions&&
          !manualReplies&&(op.length===4&&['allSettled','race'].includes(op[3])&&validComputedAll(op[1],op[3]==='allSettled',true,op[3]==='allSettled')||
            op.length===5&&op[3]==='any'&&validComputedAggregateProgram('any',op[1],op[4]))&&
          Number.isInteger(op[2])&&op[2]>=0&&op[2]<body.length){
        awaits++
        continue
      }
      if(Array.isArray(op)&&op[0]==='promise-computed-all-bind'&&op.length===3&&execute&&splitReactions&&
          !manualReplies&&validComputedAll(op[1])&&Number.isInteger(op[2])&&op[2]>=0&&op[2]<body.length){
        awaits++
        continue
      }
      if(Array.isArray(op)&&op[0]==='promise-owned-thenable-await'&&op.length===3&&execute&&splitReactions&&
          !manualReplies&&validOwnedThenable(op[1],true,hasOwnedNestedResolution(op[1]))&&Number.isInteger(op[2])&&op[2]>=0&&op[2]<body.length){
        awaits++
        continue
      }
      if (Array.isArray(op) && op[0] === 'promise-finally-await' && op.length === 4 &&
        splitReactions && !manualReplies && typeof op[1] === 'boolean' && boundedPromiseInteger(op[2]) &&
        isScalarFinalizer(op[3])) {
        awaits++
        continue
      }
      if (Array.isArray(op) && (op[0] === 'promise-all-await' || op[0] === 'promise-race-await' || op[0] === 'promise-all-settled-await' || op[0] === 'promise-any-await') && op.length === 2 &&
        splitReactions && !manualReplies && isTwoSettledScalarInputs(op[1], op[0] === 'promise-all-settled-await' || op[0] === 'promise-any-await')) {
        awaits++
        continue
      }
      if (Array.isArray(op) && op[0] === 'promise-bind-await' && op.length === 4 &&
        execute && splitReactions && !manualReplies && typeof op[1] === 'boolean' && (op[2] === null || boundedPromiseInteger(op[2])) &&
        Number.isInteger(op[3]) && op[3] >= 0 && op[3] < body.length) {
        awaits++
        continue
      }
      if (Array.isArray(op) && op[0] === 'promise-bind-chain-await' && op.length === 5 &&
        execute && splitReactions && !manualReplies && typeof op[1] === 'boolean' && boundedPromiseInteger(op[2]) &&
        (isBoundedScalarChain(op[3]) || isAdoptingScalarChain(op[3], true)) && Number.isInteger(op[4]) && op[4] >= 0 && op[4] < body.length) {
        awaits++
        continue
      }
      if (Array.isArray(op) && op[0] === 'promise-bind-projection-await' && op.length === 4 &&
        execute && splitReactions && !manualReplies && ['all', 'allSettled'].includes(op[3]) && isTwoSettledScalarInputs(op[1], op[3] === 'allSettled') &&
        Number.isInteger(op[2]) && op[2] >= 0 && op[2] < body.length) {
        awaits++
        continue
      }
      if (groups.length && splitReactions && !manualReplies && (op[0] === 'pending-group-open' || op[0] === 'pending-group-await')) {
        if (op[0] === 'pending-group-await') awaits++
        continue
      }
      if (pendingAggregateSpec(op) && splitReactions && !manualReplies) {
        awaits++
        continue
      }
      if(Array.isArray(op)&&op[0]==='continue-owned-body'&&(op.length===3||op.length===4&&op[3]===true||op.length===5&&op[3]===true&&op[4]===true||op.length===6&&op[3]===true&&op[4]===true&&[3,'catch','error','mixed','exact','special','ground','record','symbol','union'].includes(op[5]))&&execute&&splitReactions&&!manualReplies&&
        Number.isSafeInteger(op[1])&&Number.isSafeInteger(op[2])&&
        (op.length===6?op[2]>=6&&op[2]<=12&&op[2]%3===0:op.length===5?op[2]>=4&&op[2]<=8&&op[2]%2===0:op[2]>=2&&op[2]<=4)&&!continuationBudget){
        continuationBudget=op[2]
        continue
      }
      if (!Array.isArray(op) || op.length !== 2) throw Error('Invalid reference operation')
      if (op[0] === 'await' && typeof op[1] === 'boolean') awaits++
      else if (!(execute && op[0] === 'step' && Number.isSafeInteger(op[1])) && !(op[0] === 'observe' && Number.isSafeInteger(op[1]))) throw Error('Invalid reference operation')
    }
    map.set(id, { id, requests: [...requests], body: structuredClone(body), hasTla: body.some(([op]) => op === 'continue-owned-body' || op === 'promise-bind-projection-await' || op === 'promise-bind-chain-await' || op === 'promise-bind-await' || op === 'pending-group-await' || op === 'promise-pending-bounded-await' || op === 'await' || op === 'promise-await' || op === 'promise-then-await' || op === 'promise-branch-await' || op === 'promise-chain-await' || op === 'promise-owned-thenable-await' || op === 'promise-computed-all-bind' || op === 'promise-computed-aggregate-bind' || op === 'promise-finally-await' || op === 'promise-all-await' || op === 'promise-race-await' || op === 'promise-all-settled-await' || op === 'promise-any-await' || op === 'promise-pending-race-await' || op === 'promise-pending-any-await' || op === 'promise-pending-all-await' || op === 'promise-pending-all-settled-await'),
      phase: 'new', occurrences: 0,
      ...((groups.length || body.filter(pendingAggregateSpec).length === 2) ? { pendingSequence: [] } : {}), index: null, low: null, root: null, pending: 0, parents: [], order: null, pc: 0 })
  }
  if (awaits > maxAwaits || continuationBudget&&(awaits||map.size!==1) || !map.has(entry) || [...map.values()].some((m) => m.requests.some((id) => !map.has(id)))) {
    throw Error('Invalid reference graph')
  }
  let index = 0, order = 0, rejection
  const stack = [], jobs = [], trace = [], transitions = []
  const promisePhases=createOwnedPromisePhases()
  function body(m, resumed = false, rejected = undefined, resumedSite = undefined) {
    while (m.pc < m.body.length) {
      const instruction = m.body[m.pc++]
      const [op, value, scalar, increment, onRejected] = instruction
      if (op === 'observe') trace.push([m.id, value])
      else if (op === 'pending-group-open') {
        const group = { label: value, mode: scalar, count: increment, occurrence: m.pendingSequence.length + 1,
          delivered: [], reactions: [], waiting: false, completion: null, aggregate: reducePendingAggregate(scalar, [], increment).state }
        m.pendingSequence.push(group)
        transitions.push(['open-group', m.id, group.label, group.occurrence])
      } else if (op === 'pending-group-await') {
        const group = m.pendingSequence.find(({ label }) => label === value)
        if (!group || group.waiting) throw Error('Pending group await lost binding')
        group.waiting = true
        transitions.push(['await-group', m.id, group.label, group.occurrence])
        if (group.completion) jobs.push([m, group.completion.fulfilled, 'resume', ++m.occurrences, group.completion.payload])
        return
      } else if (pendingAggregateSpec(instruction)) {
        const { mode, count } = pendingAggregateSpec(instruction)
        const pending = { occurrence: m.pendingSequence ? m.pendingSequence.length + 1 : ++m.occurrences,
          delivered: [], reactions: [], ...(mode === 'race' ? {} : { mode }),
          ...(op === 'promise-pending-bounded-await' ? { count } : {}), aggregate: reducePendingAggregate(mode, [], count).state }
        if (m.pendingSequence) {
          if (resumed) transitions.push(['resuspend-pending', m.id, pending.occurrence, m.pc])
          m.pendingSequence.push(pending)
        } else m.pendingRace = pending
        return
      } else if (settledAggregateMode(op) || op === 'promise-bind-projection-await') {
        if (op === 'promise-bind-projection-await') m.aggregateBinding = scalar
        m.aggregateDescriptor = { mode: settledAggregateMode(op) ?? increment, inputs: value }
        m.aggregate = reduceSettledAggregate(m.aggregateDescriptor, 0).state
        for (const [inputIndex, [fulfilled, input]] of value.entries()) {
          jobs.push([m, fulfilled, 'aggregate-input', undefined, input, inputIndex])
        }
        return
      } else if (op === 'promise-finally-await') {
        jobs.push([m, value, 'finally', undefined, scalar, increment])
        return
      } else if(op==='promise-computed-all-bind'||op==='promise-computed-aggregate-bind'){
        const legacy=op==='promise-computed-all-bind'
        m.computedAggregate={binding:scalar,reactions:[],mode:legacy?'all':increment,legacy,catchSelector:onRejected}
        // Construct every input in source order before registering any
        // aggregate reaction. Executor bodies never enter the job queue.
        const inputs=value.map(([kind,seed,chain],input)=>{
          if(kind==='async-return'){
            transitions.push(['computed-async-start',m.id,input])
            const catchFrame=ownedAsyncCatchFrame(seed)
            const outcome=runOwnedAsyncReturn(seed,n=>execute(m.id,null,n,'computed-observe'),()=>{
              transitions.push([catchFrame?'computed-async-return-await':'computed-async-return',m.id,input],
                ['get-owned-async-return-then',m.id,input])
            })
            const action=promisePhases.capture(m,input,outcome,catchFrame)
            if(action.kind==='invoke'){
              jobs.push([m,true,'computed-async-return-adopt',undefined,undefined,input,undefined,chain])
              return null
            }
            if(action.kind==='object-resume')throw Error('Expected owned async return adoption or rejection')
            transitions.push(['computed-async-reject-get',m.id,input,action.scalar])
            if(action.kind==='resume'){
              jobs.push([m,false,'computed-async-return-resume',undefined,action.scalar,input,undefined,chain])
              return null
            }
            return [false,action.scalar,chain]
          }
          if(kind!=='executor')return [kind,seed,chain]
          transitions.push(['computed-executor-start',m.id,input])
          const {fulfilled,scalar:value}=runOwnedPromiseExecutor(seed,n=>execute(m.id,null,n,'computed-observe'))
          transitions.push(['computed-executor-settle',m.id,input,fulfilled,value])
          return [fulfilled,value,chain]
        })
        for(const [input,computation] of inputs.entries()){
          if(!computation)continue
          const [fulfilled,seed,chain]=computation
          jobs.push([m,fulfilled,legacy?'computed-all-then':'computed-aggregate-then',undefined,seed,input,chain[0],chain,0])
        }
        return
      } else if(op==='promise-owned-thenable-await'){
        transitions.push(['get-owned-then',m.id,m.pc-1])
        const outcome=resolveOwnedThenable(value,n=>execute(m.id,null,n,'thenable-observe'),true,hasOwnedNestedResolution(value))
        const action=promisePhases.capture(m,null,outcome)
        if(action.kind==='invoke'){
          jobs.push([m,true,'resolve-owned-thenable',undefined,undefined,scalar])
        }else if(action.kind==='settled'){
          transitions.push(['reject-owned-then-get',m.id,action.scalar])
          jobs.push([m,false,'resume',++m.occurrences,action.scalar,scalar])
        }else{
          transitions.push(['fulfill-owned-noncallable-then',m.id])
          jobs.push([m,true,'resume',++m.occurrences,undefined,scalar])
        }
        return
      } else if (op === 'promise-chain-await') {
        jobs.push([m, value, 'then', undefined, scalar, undefined, increment[0], increment, 0])
        return
      } else if (op === 'promise-branch-await') {
        jobs.push([m, value, 'then', undefined, scalar, undefined, [increment, onRejected]])
        return
      } else if (op === 'promise-then-await') {
        jobs.push([m, value, 'then', undefined, scalar, increment])
        return
      } else if (op === 'promise-bind-chain-await') {
        jobs.push([m, value, 'then', undefined, scalar, undefined, increment[0], increment, 0, onRejected])
        return
      } else if (op === 'promise-bind-await') {
        jobs.push([m, value, 'resume', ++m.occurrences, scalar, increment])
        return
      } else if (op === 'promise-await') {
        jobs.push([m, value, 'resume', ++m.occurrences, scalar])
        return
      } else if (op === 'await') {
        // A resumed TLA body can suspend again. Its only promise is still
        // unresolved; queue another body reaction, never a parent settlement.
        if (resumed && splitReactions) transitions.push(['resuspend', m.id, m.pc])
        jobs.push([m, value, splitReactions ? 'resume' : 'settle', ++m.occurrences])
        return
      }
      else if(op==='continue-owned-body'){
        const result=execute(m.id,value,undefined,undefined,rejected,resumedSite)
        rejected=undefined
        if(result?.kind==='intrinsic-rejection'){
          const tagged=taggedBodyRejection(result.scalar,instruction[5])
          if(increment!==true||!tagged&&(!Number.isSafeInteger(result.scalar)||result.scalar<0||result.scalar>
            (result.origin?.region==='catch'?19998:9999)))throw Error('Invalid private body rejection')
          jobs.push([m,'PromiseRejection','settle',undefined,result.scalar])
          return
        }
        if(result?.kind==='intrinsic-await'){
          if(typeof result.fulfilled!=='boolean'||!(boundedPromiseInteger(result.scalar)||!result.fulfilled&&taggedBodyRejection(result.scalar,instruction[5]))||m.occurrences>=scalar)
            throw Error('Invalid or exhausted private body continuation')
          m.pc-- // return to this instruction's live subframe, not its entry
          if(resumed)transitions.push(['resuspend',m.id,m.pc])
          let subsite
          if(onRejected===true){
            if(!['body','cleanup',...(['catch','error','mixed','exact','special','ground','record','symbol','union'].includes(instruction[5])?['catch']:[])].includes(result.phase)||!Number.isSafeInteger(result.bodySite)||result.bodySite<0||result.bodySite>=8)
              throw Error('Invalid private body await subsite')
            if(result.region!==undefined&&result.region!==(result.phase==='body'?'body':result.phase==='catch'?'catch':'outer-cleanup')&&
              !(instruction[5]===3&&result.phase==='cleanup'&&result.region==='inner-cleanup'))
              throw Error('Invalid nested private body region')
            subsite={phase:result.phase,bodySite:result.bodySite,...(result.region?{region:result.region}:{})}
          }
          jobs.push([m,result.fulfilled,'resume',++m.occurrences,result.scalar,undefined,undefined,undefined,undefined,undefined,m.pc,subsite])
          return
        }
        if(result?.kind!=='complete')throw Error('Invalid private body completion')
      }
      else if (execute(m.id, value) === 'ReferenceError') {
        if (splitReactions && resumed) jobs.push([m, 'ReferenceError', 'settle'])
        else if (m.hasTla && !resumed) jobs.push([m, 'ReferenceError'])
        else reject(m, 'ReferenceError')
        return
      }
    }
    if (splitReactions && (resumed||continuationBudget)) jobs.push([m, true, 'settle'])
    else m.phase = 'ok'
  }
  function visit(m) {
    if (m.phase !== 'new') return
    m.phase = 'evaluating'
    m.index = m.low = index++
    stack.push(m)
    const prerequisites = []
    for (const id of m.requests) {
      let dep = map.get(id)
      if (visit(dep) || dep.phase === 'ReferenceError') { reject(m, 'ReferenceError'); return true }
      if (dep.root === null) m.low = Math.min(m.low, dep.low)
      else dep = dep.root
      if (dep.order !== null && dep.phase !== 'ok') {
        m.pending++
        prerequisites.push(dep)
        dep.parents.push(m)
        transitions.push(['parent', dep.id, m.id])
      }
    }
    if (m.pending || m.hasTla) {
      m.order = order++
      if (prerequisites.some((dep) => dep.order === null || dep.order >= m.order)) {
        throw Error('Async dependency must precede its parent in evaluation order')
      }
      if (!m.pending) body(m)
    } else body(m)
    if (m.phase === 'ReferenceError') return true
    if (m.index === m.low) {
      let member
      do {
        member = stack.pop()
        member.root = m
        if (member.order !== null && member.phase !== 'ok') member.phase = 'async'
        transitions.push(['root', member.id, m.id])
      } while (member !== m)
    }
  }
  function reject(m, error = 'FixtureRejection', failure) {
    if (firstRejection ? m.failure !== undefined : m.phase === error) return
    m.phase = error
    // AsyncModuleExecutionRejected leaves an already evaluated parent's
    // recorded error intact. Subsequent branches still settle themselves.
    if (firstRejection) m.failure = failure ?? { origin: m.id, value: undefined }
    transitions.push(['reject', m.id])
    for (const parent of m.parents) reject(parent, error, m.failure)
  }
  function fulfill(m) {
    if (splitReactions) m.phase = 'ok'
    else body(m, true)
    const ready = new Set()
    function gather(dep) {
      for (const parent of dep.parents) {
        if (ready.has(parent) || ['FixtureRejection', 'ReferenceError', 'PromiseRejection'].includes(parent.root.phase)) continue
        if (--parent.pending === 0) {
          ready.add(parent)
          if (!parent.hasTla) gather(parent)
        }
      }
    }
    if (m.phase !== 'ok') return
    gather(m)
    for (const parent of [...ready].sort((a, b) => a.order - b.order)) {
      if (parent.phase !== 'async') continue
      transitions.push(['release', parent.id])
      body(parent)
    }
  }
  const snapshotRecords = () => [...map.values()].map((m) => ({
    id: m.id, phase: m.phase, index: m.index, low: m.low, root: m.root?.id ?? null,
    pc: m.pc, order: m.order, pending: m.pending, parents: m.parents.map(({ id }) => id),
    ...(m.pendingSequence ? { pendingSequence: structuredClone(m.pendingSequence) } : {}),
    ...(m.pendingRace ? { pendingRace: structuredClone(m.pendingRace) } : {}),
    ...(m.aggregate ? { aggregate: structuredClone(m.aggregate) } : {}),
    ...(promisePhases.pendingCatchSlots(m).length?{computedAsyncCatch:promisePhases.pendingCatchSlots(m).map(inputIndex=>({inputIndex,phase:'await-return'}))}:{}),
    ...(m.computedAggregate?.cleanup?.size?{computedCleanup:[...m.computedAggregate.cleanup].map(([slot,result])=>({slot,...result}))}:{}),
    ...(m.computedAggregate ? (m.computedAggregate.legacy ?
      {computedAll:reducePendingAggregate('all',m.computedAggregate.reactions).state} :
      {computedAggregate:{mode:m.computedAggregate.mode,...reducePendingAggregate(m.computedAggregate.mode,m.computedAggregate.reactions).state}}) : {}),
    ...(m.cleanupCompletion ? { cleanupCompletion: { ...m.cleanupCompletion } } : {}),
    ...(m.failure ? { failure: { origin: m.failure.origin,
      ...(m.failure.value !== undefined ? { value: structuredClone(m.failure.value) } : {}) } } : {}),
  }))
  let started = false, stepIndex = 0
  const describeJob = ([m, outcome, kind = 'settle', occurrence, scalar, increment, handlers, chain, stage, binding, continuationPc, subsite]) => ({
    kind, url: m.id, outcome, ...(manualReplies && kind === 'resume' ? { occurrence } : {}),
    ...(Array.isArray(scalar) ? { payload: structuredClone(scalar) } : scalar !== undefined ? { scalar: structuredClone(scalar) } : {}),
    ...(['aggregate-input', 'pending-input-reaction','computed-all-then','computed-all-input','computed-aggregate-then','computed-aggregate-input','computed-finally-thunk','computed-finally-adopt','computed-finally-forward','computed-async-return-adopt','computed-async-return-resume'].includes(kind) ? { inputIndex: increment } :
      (kind === 'resume' || kind === 'resolve-owned-thenable') && increment !== undefined ? { bindingInstruction: increment } :
      increment !== undefined ? { increment: structuredClone(increment) } : {}),
    ...(kind === 'pending-input-reaction' || kind==='resolve-owned-thenable'&&occurrence!==undefined ? { occurrence } : {}),
    ...(handlers ? { handlers: structuredClone(handlers) } : {}),
    ...(chain && Number.isInteger(stage) ? { stage: stage + 1 } : {}),
    ...(binding !== undefined ? { bindingInstruction: binding } : {}),
    ...(continuationPc===undefined?{}:{continuationPc,occurrence}),
    ...(subsite===undefined?{}:{subsite:{...subsite}}),
  })
  function snapshot() {
    return { step: stepIndex, records: snapshotRecords(),
      queue: started ? jobs.map(describeJob) : [{ kind: 'start', url: entry }] }
  }
  function deliverPendingInput(reply) {
    const owner = map.get(reply?.owner)
    const race = owner?.pendingSequence ? owner.pendingSequence.find(({ occurrence }) => occurrence === reply.occurrence) : owner?.pendingRace
    if (!started || jobs.length || !race) throw Error('Pending input targets an inactive or busy owner')
    if (reply.occurrence !== race.occurrence) throw Error('Pending input occurrence mismatch')
    if ((!Number.isInteger(reply.inputIndex) || reply.inputIndex < 0 || reply.inputIndex >= (race.count ?? 2)) || race.delivered.includes(reply.inputIndex) ||
      typeof reply.fulfilled !== 'boolean' || !boundedPromiseInteger(reply.value)) throw Error('Invalid or duplicate pending input')
    race.delivered.push(reply.inputIndex)
    jobs.push([owner, reply.fulfilled, 'pending-input-reaction', reply.occurrence, reply.value, reply.inputIndex])
    stepIndex++
    return { job: { kind: 'fixture-input', url: owner.id, inputIndex: reply.inputIndex, occurrence: reply.occurrence,
      outcome: reply.fulfilled, scalar: reply.value }, transitions: [] }
  }
  function step(reply, dynamicRoot) {
    const before = transitions.length
    let job
    if (reply !== undefined && (!manualReplies || !started || jobs.some(([, , kind]) => kind !== 'resume'))) {
      throw Error('Fixture reply is not currently admissible')
    }
    if (!started) {
      started = true
      job = { kind: 'start', url: entry }
      visit(map.get(entry))
    } else if (dynamicRoot !== undefined) {
      const root=map.get(dynamicRoot)
      if(!additionalRoots.includes(dynamicRoot)||root?.phase!=='new'||reply!==undefined)throw Error('Invalid additional intrinsic root')
      job={kind:'start',url:dynamicRoot}
      visit(root)
    } else if (jobs.length) {
      let index = 0
      if (manualReplies) {
        if (reply !== undefined) {
          index = jobs.findIndex(([owner, , kind]) => owner.id === reply.owner && owner.phase === 'async' && kind === 'resume')
          if (index < 0) throw Error('Fixture reply targets an inactive await owner')
          if (jobs[index][3] !== reply.occurrence) throw Error('Fixture reply occurrence mismatch')
          if (typeof reply.fulfilled !== 'boolean') throw Error('Invalid fixture reply outcome')
        } else {
          index = jobs.findIndex(([, , kind]) => kind !== 'resume')
          if (index < 0) return null
        }
      }
      const [queued] = jobs.splice(index, 1)
      if (reply !== undefined) queued[1] = reply.fulfilled
      job = describeJob(queued)
      const [m, ok, , , scalar, increment, handlers, chain, stage, binding] = queued
      function downstream(fulfilled, value) {
        if (chain && stage + 1 < chain.length) {
          jobs.push([m, fulfilled, 'then', undefined, value, undefined, chain[stage + 1], chain, stage + 1, binding])
        } else jobs.push([m, fulfilled, 'resume', ++m.occurrences, value, binding])
      }
      function computedDownstream(fulfilled,value){
        const legacy=m.computedAggregate.legacy
        if(stage+1<chain.length){
          jobs.push([m,fulfilled,legacy?'computed-all-then':'computed-aggregate-then',undefined,value,increment,chain[stage+1],chain,stage+1])
        }else jobs.push([m,fulfilled,legacy?'computed-all-input':'computed-aggregate-input',undefined,value,increment])
      }
      if (job.kind === 'pending-input-reaction') {
        const race = m.pendingSequence ? m.pendingSequence.find(({ occurrence }) => occurrence === job.occurrence) : m.pendingRace
        if (!race || job.occurrence !== race.occurrence || !race.delivered.includes(increment)) {
          throw Error('Pending input reaction lost owner')
        }
        const reactions = [...race.reactions, [increment, ok, scalar]]
        const { state, completion } = reducePendingAggregate(race.mode ?? 'race', reactions, race.count ?? 2)
        race.reactions = reactions
        race.aggregate = state
        if (completion && race.label) {
          race.completion = completion
          if (race.waiting) downstream(completion.fulfilled, completion.payload)
        } else if (completion) downstream(completion.fulfilled, completion.payload)
      } else if (job.kind === 'aggregate-input') {
        const consumed = 2 - m.aggregate.remaining
        const input = m.aggregateDescriptor.inputs[consumed]
        if (increment !== consumed || input[0] !== ok || input[1] !== scalar) {
          throw Error('Aggregate input reaction lost owner, index or outcome')
        }
        const { state, completion } = reduceSettledAggregate(m.aggregateDescriptor, consumed + 1)
        m.aggregate = state
        if (completion && m.aggregateBinding !== undefined) {
          jobs.push([m, completion.fulfilled, 'resume', ++m.occurrences, completion.payload, m.aggregateBinding])
        } else if (completion) downstream(completion.fulfilled, completion.payload)
      } else if(job.kind==='computed-async-return-adopt'){
        const result=promisePhases.invoke(m,increment,value=>execute(m.id,null,value,'computed-observe'))
        transitions.push(['computed-async-adopt-settle',m.id,increment,result.fulfilled,result.scalar])
        if(result.kind==='resume'){
          jobs.push([m,result.fulfilled,'computed-async-return-resume',undefined,result.scalar,increment,undefined,chain])
        }else jobs.push([m,result.fulfilled,'computed-aggregate-then',undefined,result.scalar,increment,chain[0],chain,0])
      } else if(job.kind==='computed-async-return-resume'){
        const result=promisePhases.resume(m,increment,ok,scalar,value=>execute(m.id,null,value,'computed-observe'))
        transitions.push(['computed-async-return-resume',m.id,increment,ok,result.fulfilled])
        jobs.push([m,result.fulfilled,'computed-aggregate-then',undefined,result.scalar,increment,chain[0],chain,0])
      } else if(job.kind==='computed-all-then'||job.kind==='computed-aggregate-then'){
        if(isComputedFinallyStage(handlers)){
          const [,marker,action,value]=handlers
          if(marker!==null)execute(m.id,null,marker,'computed-observe')
          transitions.push(['computed-finally',m.id,increment,action])
          if(action==='throw'){
            const completion=retainIntrinsicFinallyOutcome(ok,scalar,action,value)
            computedDownstream(completion.fulfilled,completion.scalar)
          }else {
            jobs.push([m,ok,'computed-finally-thunk',undefined,scalar,increment,handlers,chain,stage])
            jobs.push([m,ok,'computed-finally-adopt',undefined,scalar,increment,undefined,chain,stage])
          }
        }else{
          const selected=handlers[ok?0:1]
          if(selected?.[0]==='mark')execute(m.id,null,selected[1],'computed-observe')
          const result=transitionIntrinsicPromiseJob({kind:'then',fulfilled:ok,scalar,handlers:handlers.map(computedAllHandler)})
          computedDownstream(result.fulfilled,result.scalar)
        }
      } else if(job.kind==='computed-finally-thunk'){
        const completion=retainIntrinsicFinallyOutcome(ok,scalar,handlers[2],handlers[3])
        m.computedAggregate.cleanup??=new Map()
        if(m.computedAggregate.cleanup.has(increment))throw Error('Duplicate computed cleanup job')
        m.computedAggregate.cleanup.set(increment,completion)
      } else if(job.kind==='computed-finally-adopt'){
        const completion=m.computedAggregate.cleanup?.get(increment)
        if(!completion)throw Error('Computed cleanup continuation not settled')
        m.computedAggregate.cleanup.delete(increment)
        jobs.push([m,completion.fulfilled,'computed-finally-forward',undefined,completion.scalar,increment,undefined,chain,stage])
      } else if(job.kind==='computed-finally-forward'){
        computedDownstream(ok,scalar)
      } else if(job.kind==='computed-all-input'||job.kind==='computed-aggregate-input'){
        const aggregate=m.computedAggregate
        if(!aggregate)throw Error('Computed aggregate reaction missing owner')
        const reactions=[...aggregate.reactions,[increment,ok,scalar]]
        const {completion}=reducePendingAggregate(aggregate.mode,reactions)
        aggregate.reactions=reactions
        transitions.push([job.kind,m.id,increment,ok,scalar])
        if(completion){
          if(aggregate.mode==='any'&&aggregate.catchSelector){
            aggregate.caught=completion
            jobs.push([m,completion.fulfilled,'computed-any-catch'])
          }else jobs.push([m,completion.fulfilled,'resume',++m.occurrences,completion.payload,aggregate.binding])
        }
      } else if(job.kind==='computed-any-catch'){
        const aggregate=m.computedAggregate, completion=aggregate?.caught
        if(!completion||aggregate.mode!=='any'||!aggregate.catchSelector||completion.fulfilled)
          throw Error('Invalid computed any catch continuation')
        delete aggregate.caught
        const value=projectComputedAnyRejection(completion.payload,aggregate.catchSelector)
        transitions.push(['computed-any-catch',m.id,...aggregate.catchSelector])
        jobs.push([m,true,'resume',++m.occurrences,value,aggregate.binding])
      } else if(job.kind==='resolve-owned-thenable'){
        const observe=value=>execute(m.id,null,value,'thenable-observe')
        const outcome=promisePhases.invoke(m,null,observe,job.occurrence===2?undefined:plan=>{
          transitions.push(['get-owned-nested-then',m.id])
          const inner=resolveOwnedThenable(plan,observe,true)
          const next=promisePhases.capture(m,null,inner)
          if(next.kind==='invoke'){
            jobs.push([m,true,'resolve-owned-thenable',2,undefined,increment])
            return {kind:'adopting'}
          }
          if(next.kind!=='settled')throw Error('Nested resolver requires callable then or abrupt Get')
          return {fulfilled:false,scalar:next.scalar}
        })
        if(outcome.kind!=='adopting'){
          transitions.push(['settle-owned-thenable',m.id,outcome.fulfilled,outcome.scalar])
          jobs.push([m,outcome.fulfilled,'resume',++m.occurrences,outcome.scalar,increment])
        }
      } else if (job.kind === 'finally') {
        const [action, value] = increment
        if (action === 'throw') downstream(false, value)
        else {
          // Finally's return value is ignored. Await the cleanup promise;
          // its continuation restores the original completion.
          jobs.push([m, ok, 'cleanup-thunk', undefined, scalar, value])
          jobs.push([m, ok, 'adopt-cleanup', undefined, scalar])
        }
      } else if (job.kind === 'cleanup-thunk') {
        const completion=retainIntrinsicFinallyOutcome(ok,scalar,'return')
        m.cleanupCompletion = { ok:completion.fulfilled, scalar:completion.scalar }
      } else if (job.kind === 'adopt-cleanup') {
        const completion = m.cleanupCompletion
        if (!completion) throw Error('Cleanup continuation not settled')
        delete m.cleanupCompletion
        jobs.push([m, completion.ok, 'forward', undefined, completion.scalar])
      } else if (['then', 'adopt', 'forward'].includes(job.kind)) {
        const result = transitionIntrinsicPromiseJob({ kind: job.kind, fulfilled: ok, scalar,
          ...(job.kind === 'then' ? { handlers: handlers ?? [['add', increment], null] } : {}) })
        if (job.kind === 'then' && handlers) transitions.push(['select-handler', m.id, ok ? 'fulfill' : 'reject', result.action])
        // All newly created jobs go to the tail, including the forwarding
        // reaction from adopting a pristine already-settled promise.
        if (result.next === 'downstream') downstream(result.fulfilled, result.scalar)
        else jobs.push([m, result.fulfilled, result.next, undefined, result.scalar, undefined, undefined, chain, stage, binding])
      } else if (job.kind === 'resume') {
        if (ok === true) {
          const delivered=promisePhases.project(m,null,scalar)
          if (increment !== undefined && execute(m.id, increment, delivered) === 'ReferenceError') jobs.push([m, 'ReferenceError', 'settle'])
          else body(m,true,undefined,job.subsite?.region==='catch'?{pc:job.continuationPc,occurrence:job.occurrence,...job.subsite}:undefined)
        } else if(job.continuationPc!==undefined&&m.body[job.continuationPc]?.[3]===true){
          if(job.continuationPc!==m.pc||!(boundedPromiseInteger(scalar)||taggedBodyRejection(scalar,m.body[m.pc]?.[5])))throw Error('Invalid rejected private body continuation')
          body(m,true,{value:scalar,...(job.subsite?{site:{pc:job.continuationPc,occurrence:job.occurrence,...job.subsite}}:{})})
        } else jobs.push([m, scalar === undefined ? 'FixtureRejection' : 'PromiseRejection', 'settle', undefined, scalar])
      } else if (ok === true) fulfill(m)
      else {
        if (ok === 'PromiseRejection' && !firstRejection) rejection = scalar
        reject(m, ok === false ? 'FixtureRejection' : ok, firstRejection ? { origin: m.id, value: scalar } : undefined)
      }
    } else {
      if (reply !== undefined) throw Error('Fixture reply targets an inactive await owner')
      return null
    }
    stepIndex++
    return { job, transitions: transitions.slice(before).map((row) => [...row]) }
  }
  function result() {
    if (!started || jobs.length || [...map.values()].some((m) => (m.pendingSequence ?? [m.pendingRace]).some((race) => race && race.reactions.length < (race.count ?? 2))))
      throw Error('Reference scheduler still has queued jobs or pending inputs')
    const status = map.get(entry).phase
    if (status !== 'ok' && status !== 'FixtureRejection' && status !== 'ReferenceError' && status !== 'PromiseRejection') throw Error('Stalled reference scheduler')
    const failure = map.get(entry).failure
    return { status, ...(status === 'PromiseRejection' ? firstRejection ?
      { rejection: structuredClone(failure.value), rejectionOrigin: failure.origin } : { rejection: structuredClone(rejection) } : {}), trace: trace.map((row) => [...row]),
      transitions: transitions.map((row) => [...row]), records: snapshotRecords() }
  }
  return { step, snapshot, result, deliverPendingInput }
}
