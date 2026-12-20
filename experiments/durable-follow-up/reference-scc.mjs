// Experimental scheduler oracle, not a wire admission/execution path.
// Closed inert operations only: observe scalar, and at most one modeled await.
export function referenceScc(entry, records) {
  if (!Array.isArray(records) || !records.length || records.length > 16) throw Error('Invalid reference records')
  const map = new Map()
  let awaits = 0
  for (const { id, requests, body } of records) {
    if (typeof id !== 'string' || map.has(id) || !Array.isArray(requests) || requests.length > 16 ||
        new Set(requests).size !== requests.length || !Array.isArray(body) || body.length > 16) throw Error('Invalid reference module')
    for (const op of body) {
      if (!Array.isArray(op) || op.length !== 2) throw Error('Invalid reference operation')
      if (op[0] === 'await' && typeof op[1] === 'boolean') awaits++
      else if (!(op[0] === 'observe' && Number.isSafeInteger(op[1]))) throw Error('Invalid reference operation')
    }
    map.set(id, { id, requests: [...requests], body: body.map((op) => [...op]), hasTla: body.some(([op]) => op === 'await'),
      phase: 'new', index: null, low: null, root: null, pending: 0, parents: [], order: null, pc: 0 })
  }
  if (awaits > 1 || !map.has(entry) || [...map.values()].some((m) => m.requests.some((id) => !map.has(id)))) {
    throw Error('Invalid reference graph')
  }
  let index = 0, order = 0
  const stack = [], jobs = [], trace = [], transitions = []
  function body(m) {
    while (m.pc < m.body.length) {
      const [op, value] = m.body[m.pc++]
      if (op === 'observe') trace.push([m.id, value])
      else { jobs.push([m, value]); return }
    }
    m.phase = 'ok'
  }
  function visit(m) {
    if (m.phase !== 'new') return
    m.phase = 'evaluating'
    m.index = m.low = index++
    stack.push(m)
    for (const id of m.requests) {
      let dep = map.get(id)
      visit(dep)
      if (dep.root === null) m.low = Math.min(m.low, dep.low)
      else dep = dep.root
      if (dep.order !== null && dep.phase !== 'ok') {
        m.pending++
        dep.parents.push(m)
        transitions.push(['parent', dep.id, m.id])
      }
    }
    if (m.pending || m.hasTla) {
      m.order = order++
      if (!m.pending) body(m)
    } else body(m)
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
  function reject(m) {
    if (m.phase === 'FixtureRejection') return
    m.phase = 'FixtureRejection'
    transitions.push(['reject', m.id])
    for (const parent of m.parents) reject(parent)
  }
  function fulfill(m) {
    body(m)
    const ready = new Set()
    function gather(dep) {
      for (const parent of dep.parents) {
        if (ready.has(parent) || parent.root.phase === 'FixtureRejection') continue
        if (--parent.pending === 0) {
          ready.add(parent)
          if (!parent.hasTla) gather(parent)
        }
      }
    }
    gather(m)
    for (const parent of [...ready].sort((a, b) => a.order - b.order)) {
      transitions.push(['release', parent.id])
      body(parent)
    }
  }
  visit(map.get(entry))
  while (jobs.length) {
    const [m, ok] = jobs.shift()
    if (ok) fulfill(m)
    else reject(m)
  }
  const status = map.get(entry).phase
  if (status !== 'ok' && status !== 'FixtureRejection') throw Error('Stalled reference scheduler')
  return { status, trace, transitions, records: [...map.values()].map((m) => ({
    id: m.id, phase: m.phase, index: m.index, low: m.low, root: m.root?.id ?? null,
    order: m.order, pending: m.pending, parents: m.parents.map(({ id }) => id),
  })) }
}
