import { applyEagerOperator } from './portable-operators.mjs'

const integer = (value) => Number.isSafeInteger(value) && Math.abs(value) <= 1_000_000 && !Object.is(value, -0)
export const settledChainLimit = 4
export const isSettledAwait = (op) => op === 'awaitSettled' || op === 'awaitThenSettled' || op === 'awaitSettledChain'

const adopts = (recipe) => recipe?.op === 'adopt-add' || recipe?.op === 'adopt-reject-add'

function admitCallback(callback, need) {
  need(callback && typeof callback === 'object' && Object.keys(callback).sort().join() === 'literal,op')
  const numericLiteral = integer(callback.literal) && callback.literal >= 0 && callback.literal <= 999999
  const scalarLiteral = numericLiteral || callback.literal === null || typeof callback.literal === 'boolean'
  need((callback.op === '+' || adopts(callback)) && numericLiteral || (callback.op === 'value' || ['throw','finally-throw','finally-value'].includes(callback.op)) && scalarLiteral ||
    callback.op === 'throw-input' && callback.literal === null)
}

export function admitSettledAwait(row, need) {
  const [op, kind, fulfilled, rejected] = row
  need(kind === 'resolve' || kind === 'reject')
  if (op === 'awaitSettled') need(row.length === 2)
  else if (op === 'awaitSettledChain') {
    need(row.length === 3 && Array.isArray(fulfilled) && fulfilled.length >= 2 && fulfilled.length <= settledChainLimit)
    for (const stage of fulfilled) {
      need(Array.isArray(stage) && (stage.length === 1 || stage.length === 2))
      admitSettledAwait(['awaitThenSettled', kind, ...stage], need)
    }
  } else {
    need(row.length === 3 || row.length === 4)
    if (fulfilled !== null || row.length === 3) admitCallback(fulfilled, need)
    if (row.length === 4) admitCallback(rejected, need)
    if ([fulfilled, rejected].some((recipe) => recipe?.op?.startsWith('finally-')))
      need(row.length === 4 && fulfilled && rejected &&
        fulfilled.op === rejected.op && fulfilled.literal === rejected.literal)
  }
}

export function makeAwaitReaction([op, kind, fulfilled, rejected], pc, value, need, site, sequence) {
  need(value === null || typeof value === 'boolean' || integer(value))
  const settled = { kind, value }
  if (op === 'awaitSettledChain') return chainJob(pc, settled, structuredClone(fulfilled), site, sequence, 0)
  if (op === 'awaitThenSettled' && [fulfilled, rejected].some((r) => adopts(r) || r?.op === 'finally-value'))
    return chainJob(pc, settled, structuredClone([[fulfilled, rejected]]), site, sequence, 0)
  return op === 'awaitThenSettled' ? {
    kind: 'then', pc, settled, callback: fulfilled === null ? null : { ...fulfilled },
    ...(rejected === undefined ? {} : { onRejected: { ...rejected } }),
  } : { kind: 'resume-await', pc, settled }
}

function chainJob(pc, settled, remaining, site, sequence, phase) {
  const identity = { site, sequence, phase, id: `${site}:${sequence}:${phase}` }
  if (!remaining.length) return { kind: 'resume-await', pc, settled, ...identity }
  const [[callback, onRejected], ...tail] = remaining
  return { kind: 'then', pc, settled, callback, ...(onRejected ? { onRejected } : {}), remaining: tail, ...identity }
}

export function runThenReaction(job, need) {
  if (job.kind === 'finally-frontier') {
    const [{ settlement }, { kind }] = job.frontier
    need(kind === 'adopt-promise')
    const { pc, remaining, site, sequence, phase } = job
    return { kind:'forward-adoption', pc, remaining, site, sequence,
      phase:phase+1, id:`${site}:${sequence}:${phase+1}`, settled:settlement }
  }
  if (job.kind === 'adopt-promise') return {
    ...job, kind: 'forward-adoption', phase: job.phase + 1,
    id: `${job.site}:${job.sequence}:${job.phase + 1}`,
  }
  if (job.kind === 'forward-adoption')
    return chainJob(job.pc, job.settled, job.remaining, job.site, job.sequence, job.phase + 1)
  const selected = job.settled.kind === 'resolve' ? job.callback : job.onRejected
  if (selected?.op === 'finally-value') {
    need(job.remaining)
    const {pc, remaining, site, sequence, phase, settled} = job
    return {kind:'finally-frontier', pc, remaining, site, sequence, phase:phase+1,
      id:`${site}:${sequence}:${phase+1}`, settled,
      frontier:[{kind:'restore-original', settlement:{...settled}}, {kind:'adopt-promise'}]}
  }
  const next = runRecipe(job, need)
  if (adopts(selected)) {
    need(job.remaining)
    const {pc, remaining, site, sequence, phase} = job
    return {kind: 'adopt-promise', pc, remaining, site, sequence, phase:phase + 1,
      id:`${site}:${sequence}:${phase + 1}`, settled:next.settled}
  }
  return job.remaining ? chainJob(job.pc, next.settled, job.remaining, job.site, job.sequence, job.phase + 1) : next
}

function runRecipe({ pc, settled, callback, onRejected }, need) {
  const selected = settled.kind === 'resolve' ? callback : onRejected
  if (!selected) return { kind: 'resume-await', pc, settled }
  if (selected.op === 'value') return { kind: 'resume-await', pc, settled: { kind: 'resolve', value: selected.literal } }
  if (['throw','throw-input','finally-throw'].includes(selected.op)) return {
    kind: 'resume-await', pc, settled: { kind: 'reject', value: selected.op === 'throw-input' ? settled.value : selected.literal },
  }
  need(integer(settled.value))
  const value = applyEagerOperator(adopts(selected) ? '+' : selected.op, settled.value, selected.literal, need)
  need(integer(value))
  return { kind: 'resume-await', pc, settled: { kind: selected.op === 'adopt-reject-add' ? 'reject' : 'resolve', value } }
}


export function admitAggregate(row, need) {
  const [op, kinds, index, field] = row
  need(Array.isArray(kinds) && kinds.length === 2 &&
    ['resolve','reject'].includes(kinds[0]) && ['resolve','reject'].includes(kinds[1]))
  if (op === 'awaitRace' || op === 'awaitAny') need(row.length === 2)
  else {
    need(index === 0 || index === 1)
    if (op === 'awaitAllSettledField') need(row.length === 4 &&
      (field === 'status' || field === 'value' && kinds[index] === 'resolve' || field === 'reason' && kinds[index] === 'reject'))
    else need(row.length === 3)
  }
}

export function makeAggregateReaction([op, kinds, index = null, field = null], pc, values, site, sequence, need) {
  need(values.every((v) => v === null || typeof v === 'boolean' || integer(v)))
  return {kind:op === 'awaitRace' ? 'race-input' : op === 'awaitAny' ? 'any-input' : field === null ? 'all-input' : 'all-settled-input', pc, site, sequence, phase:0, id:`${site}:${sequence}:0`, index,
    ...(field === null ? {} : {field}), inputs:values.map((value,i) => ({kind:kinds[i],value})), ...(op === 'awaitRace' || op === 'awaitAny' ? {winner:null} : {rejected:null})}
}

export function runAggregateReaction(job) {
  const {pc, phase, site, sequence, index, inputs} = job
  const current = inputs[phase]
  const id = `${site}:${sequence}:${phase+1}`
  if (job.kind === 'all-settled-input') {
    if (phase === 0) return {...job, phase:1,id,first:current}
    const selected = index === 0 ? job.first : current
    const value = job.field === 'status' ? selected.kind === 'resolve' ? 'fulfilled' : 'rejected' : selected.value
    return {kind:'resume-await',pc,site,sequence,phase:2,id,settled:{kind:'resolve',value}}
  }
  if (job.kind === 'any-input') {
    const winner = job.winner ?? (current.kind === 'resolve' ? current : null)
    if (phase === 0) return {...job, phase:1,id,winner}
    const settled = winner ?? {kind:'reject',value:null,error:'AggregateError',errors:inputs.map(({value}) => value)}
    return {kind:'resume-await',pc,site,sequence,phase:2,id,settled}
  }
  if (job.kind === 'race-input') {
    if (phase === 0) return {...job, phase:1, id:`${site}:${sequence}:1`, winner:current}
    return {kind:'resume-await',pc,site,sequence,phase:2,id:`${site}:${sequence}:2`,settled:job.winner}
  }
  const rejected = job.rejected ?? (current.kind === 'reject' ? current : null)
  if (phase === 0) return {...job, phase:1,id,rejected}
  return {kind:'resume-await',pc,site,sequence,phase:2,id,settled:rejected ?? inputs[index]}
}
