import { compareGroundScalars } from './ground-scalar-tag.mjs'
import { controlCompletion, normalCompletion, throwCompletion } from './language-completion.mjs'

// Body blocks share the completion vocabulary of ordinary call control flow.
// No body operation can synthesize or replace the owned cursor.
export function runOwnedForOfBody({ observe, evaluate, set, writeScalar }, body, value) {
  function block(statements, bound) {
    for (const [tag, a, b, c, d] of statements) {
      const get = value => value[0] === 'iteration-value' ? bound : evaluate(value)
      if (tag === 'if-equal' || tag === 'if-same') {
        const done = block(compareGroundScalars(tag==='if-same'?'same-value':'strict-equality',get(a),get(b)) ? c : d, bound)
        if (done.kind !== 'normal') return done
      } else if (tag === 'observe') observe(get(a))
      else if (tag === 'set') set(a, b, () => get(c))
      else if (tag === 'write-scalar') writeScalar(a,get(b))
      else if (tag === 'throw') return throwCompletion({reason:'number',value:get(a),origin:{kind:'owned-for-of'}})
      else if (tag === 'break' || tag === 'continue') return controlCompletion(tag)
      else throw Error('Unrecognized owned iterator body instruction')
    }
    return normalCompletion()
  }
  return block(body, value)
}
export function runOwnedForOf({ cursor, pushIteration, observe, evaluate, set, asAbrupt, limit }, body) {
  for (let index = 0; index <= limit; index++) {
    const next = cursor.next()
    if (next.kind === 'throw') return next
    if (next.done) return 'exhausted'
    if (index === limit) throw Error('Owned iteration budget exhausted')
    pushIteration(index, next.value)
    let done
    try { done = runOwnedForOfBody({observe,evaluate,set},body,next.value) } catch (error) {
      done = asAbrupt?.(error)
      if (!done) throw error
    }
    if (done.kind === 'break' || done.kind === 'throw') {
      const afterClose = cursor.close ? cursor.close(done) : done
      return afterClose.kind === 'throw' ? afterClose : 'break'
    }
  }
  throw Error('Unreachable owned iterator transition')
}
