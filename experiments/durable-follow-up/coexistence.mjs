// Unify observation shape, not language semantics. All runners supplied here
// are trusted, pinned local implementations; nothing loads from a submitted plan.
export const protocol = 'portable-program-dispatch/1'

function atom(value) {
  if (value === undefined) return ['undefined']
  if (value === null) return ['null']
  if (typeof value === 'number') {
    return ['number', Object.is(value, -0) ? '-0' : String(value)]
  }
  if (typeof value === 'string' || typeof value === 'boolean') return [typeof value, value]
  throw Error('unsupported observation value')
}

export function createDispatch({ runValues, runStaticGraph, admitEsm, runLinkedFixture }) {
  const handlers = new Map([
    ['portable-values/1', (plan) => {
      const result = runValues(plan)
      return { completion: [result.kind, atom(result.value)], trace: [] }
    }],
    ['portable-esm-static-graph/1', (plan) => {
      const result = runStaticGraph(plan)
      return { completion: [result.status, atom(undefined)], trace: result.trace.map(([scope, value]) => ['observe', scope, atom(value)]) }
    }],
    ['portable-esm-live-binding/1', (plan) => {
      const trace = []
      runLinkedFixture(admitEsm(plan), (value) => trace.push(['observe', './entry.js', atom(value)]))
      return { completion: ['ok', atom(undefined)], trace }
    }],
  ])
  return {
    capabilities: () => ({ protocol, profiles: [...handlers.keys()] }),
    run(version, profile, plan) {
      if (version !== protocol || !handlers.has(profile)) throw Error('unsupported dispatch capability')
      if (!plan || plan.format !== profile) throw Error('profile mismatch')
      return handlers.get(profile)(plan)
    },
  }
}
