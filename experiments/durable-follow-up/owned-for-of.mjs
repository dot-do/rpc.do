import { controlCompletion, normalCompletion } from './language-completion.mjs'

// Body blocks share the completion vocabulary of ordinary call control flow.
// No body operation can synthesize or replace the owned cursor.
export function runOwnedForOf({ cursor, pushIteration, observe, evaluate, set, limit }, body) {
  function block(statements, bound) {
    for (const [tag, a, b, c, d] of statements) {
      const get = value => value[0] === 'iteration-value' ? bound : evaluate(value)
      if (tag === 'if-equal') {
        const done = block(get(a) === get(b) ? c : d, bound)
        if (done.kind !== 'normal') return done
      } else if (tag === 'observe') observe(get(a))
      else if (tag === 'set') set(a, b, () => get(c))
      else if (tag === 'break' || tag === 'continue') return controlCompletion(tag)
      else throw Error('Unrecognized owned iterator body instruction')
    }
    return normalCompletion()
  }
  for (let index = 0; index <= limit; index++) {
    const next = cursor.next()
    if (next.done) return 'exhausted'
    if (index === limit) throw Error('Owned iteration budget exhausted')
    pushIteration(index, next.value)
    const done = block(body, next.value)
    if (done.kind === 'break') return 'break'
  }
  throw Error('Unreachable owned iterator transition')
}
