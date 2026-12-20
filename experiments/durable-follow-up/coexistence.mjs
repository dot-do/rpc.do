// Unify observation shape, not language semantics. All runners supplied here
// are trusted, pinned local implementations; nothing loads from a submitted plan.
export const protocol = 'portable-program-dispatch/1'
export const pauseProtocol = 'portable-program-pause/1'
export const pauseProfile = 'portable-await-fixture/1'
export const cleanupPauseProtocol = 'portable-program-pause/2'
export const cleanupPauseProfile = 'portable-await-fixture/2'
export const cellPauseProtocol = 'portable-program-pause/3'
export const cellPauseProfile = 'portable-await-fixture/3'

function atom(value) {
  if (value === undefined) return ['undefined']
  if (value === null) return ['null']
  if (typeof value === 'number') {
    return ['number', Object.is(value, -0) ? '-0' : String(value)]
  }
  if (typeof value === 'string' || typeof value === 'boolean') return [typeof value, value]
  throw Error('unsupported observation value')
}

export function createDispatch({ runValuesV1, runValuesV2, runValuesV5, runStaticGraph, runAsyncGraph, runDynamicGraph, admitEsm, runLinkedFixture }) {
  const observeModules = (result) => ({
    completion: [result.status, atom(undefined)],
    trace: result.trace.map(([scope, value]) => ['observe', scope, atom(value)]),
  })
  const observeValues = (result) => ({ completion: [result.kind, atom(result.value)], trace: [] })
  const handlers = new Map([
    ['portable-values/1', (plan) => observeValues(runValuesV1(plan))],
    ['portable-values/2', (plan) => observeValues(runValuesV2(plan))],
    ['portable-values/5', (plan) => observeValues(runValuesV5(plan))],
    ['portable-esm-static-graph/1', (plan) => observeModules(runStaticGraph(plan))],
    ['portable-esm-static-source-requests/1', (plan) => observeModules(runStaticGraph(plan))],
    ['portable-esm-static-reexports/1', (plan) => observeModules(runStaticGraph(plan))],
    ['portable-esm-static-namespace/1', (plan) => observeModules(runStaticGraph(plan))],
    ['portable-esm-one-await-dag/1', (plan) => observeModules(runAsyncGraph(plan))],
    ['portable-esm-queued-await-dag/1', (plan) => observeModules(runAsyncGraph(plan))],
    ['portable-esm-queued-namespace-dag/1', (plan) => observeModules(runAsyncGraph(plan))],
    ['portable-esm-one-await-paired-scc/1', (plan) => observeModules(runAsyncGraph(plan))],
    ['portable-esm-bundle-dynamic-import/1', (plan) => observeModules(runDynamicGraph(plan))],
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

// Checkpoint transport, not authority. Replies and snapshots remain untrusted
// JSON data; this closed fixture hosts no effects and persists no state.
export function createPauseDispatch({ startPause, resumePause }, {
  protocol = pauseProtocol, profile = pauseProfile,
} = {}) {
  const check = (version, requestedProfile, plan) => {
    if (version !== protocol || requestedProfile !== profile) throw Error('unsupported pause capability')
    if (!plan || plan.format !== profile) throw Error('pause profile mismatch')
  }
  return {
    capabilities: () => ({ protocol, profile, checkpoint: 'json/1' }),
    start(version, profile, plan) {
      check(version, profile, plan)
      return encodeCheckpoint(startPause(plan))
    },
    resume(version, profile, plan, jsonCheckpoint, answer) {
      check(version, profile, plan)
      if (typeof jsonCheckpoint !== 'string' || jsonCheckpoint.length > 16384) throw Error('invalid checkpoint JSON')
      return encodeCheckpoint(resumePause(plan, JSON.parse(jsonCheckpoint), answer))
    },
  }
}

function encodeCheckpoint(result) {
  if (result.kind !== 'pause') return result
  const { checkpoint, ...rest } = result
  return { ...rest, checkpoint: JSON.stringify(checkpoint) }
}
