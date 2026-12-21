import { createLinkedModuleStepper, describeLinkedModuleCapability } from './linked-module-envelope.mjs'
const check = (ok, why) => { if (!ok) throw Error('Owned resume adapter: ' + why) }

export function inspectOwnedResumeProgramCutAdapter(bytes, { readOwnedResumeProgramCut }) {
  const { program, result: [name, type] } = readOwnedResumeProgramCut(bytes)
  const capability = describeLinkedModuleCapability(program), spec = capability.ownedComposition
  check(capability.capability === 'portable-linked-module-owned-class-array-composition/5' && capability.awaits === 1 &&
    spec.instances === 1 && spec.arrays === 2, 'unexpected linked capability')
  const entry = program.entry, cell = n => entry + ':' + n
  const selected = { module: entry, export: name, cell: cell(name), type }
  const machine = createLinkedModuleStepper(program, { exportRead: selected })
  const steps = [], receiverLabels = new Map(), receiverCells = new Map(), arrayCells = new Set()
  const normalize = job => {
    if (job.kind === 'start') return ['start', job.url]
    if (job.kind === 'resume') return ['resume', job.url, job.outcome, job.scalar]
    check(job.kind === 'settle' && [true, 'PromiseRejection'].includes(job.outcome), 'unexpected target job')
    return job.outcome === true ? ['settle', job.url, true] : ['settle', job.url, false, job.scalar]
  }
  for (let step; (step = machine.step());) {
    const intrinsic = step.signals.find(signal => signal.kind === 'intrinsic-dependency-step')?.job
    check(intrinsic, 'missing target job evidence')
    const job = normalize(intrinsic), after = step.after
    const queue = after.intrinsicDependency.queue.map(normalize), events = job[0] === 'settle' ? [job] : []
    for (const signal of step.signals) {
      if (signal.module !== entry) continue
      const id = signal.cell
      switch (signal.kind) {
        case 'owned-constructor-enter':
          check(!receiverLabels.has(signal.receiver) && !receiverCells.has(id), 'duplicate receiver allocation')
          receiverLabels.set(signal.receiver, receiverLabels.size + 1)
          receiverCells.set(id, signal.receiver)
          events.push(['receiver-allocate', id, receiverLabels.get(signal.receiver), signal.argument.value])
          break
        case 'owned-constructor-bind':
          check(receiverCells.get(id) === signal.receiver, 'allocation disagrees with lexical receiver binding')
          break
        case 'owned-array-allocation':
          check(!arrayCells.has(id), 'array was allocated a second time')
          arrayCells.add(id)
          events.push(['array-allocate', id, signal.length])
          break
        case 'owned-array-spread':
          check(arrayCells.has(id), 'spread did not select the pre-await array binding')
          events.push(['spread', id, signal.values])
          break
        case 'owned-member-reference':
          check(receiverCells.get(id) === signal.receiver && receiverLabels.has(signal.receiver), 'receiver replaced across await')
          events.push(['member-reference', id, receiverLabels.get(signal.receiver), signal.key])
          break
        case 'owned-record-write':
          check(receiverCells.has(id), 'write not bound to retained receiver')
          events.push(['receiver-write', id, receiverLabels.get(receiverCells.get(id)), signal.key, signal.value.value])
          break
        case 'owned-call': events.push(['call', id, signal.argument, signal.result]); break
        case 'observe': events.push(['observe', entry, signal.value.value]); break
        case 'init': events.push(['scalar-init', id, signal.value.value]); break
        case 'suspend-owned-module':
          check(signal.site === spec.awaitSite && signal.occurrence === 1 && queue[0]?.[0] === 'resume', 'invalid suspended owner')
          events.push(['open', entry, signal.site, signal.occurrence])
          break
        case 'resume-owned-module':
          check(signal.site === spec.awaitSite && signal.occurrence === 1 && signal.fulfilled === job[2], 'incorrect owned resume')
          events.push(['resume', entry, signal.site, signal.occurrence, signal.fulfilled])
          break
      }
    }
    if (queue.length) events.push(['enqueue', ...queue[0]])
    const outputs = ['omitted', 'withHole'].map(n => {
      const id = cell(n), contents = after.cells.find(item => item.id === id).contents
      const value = contents.kind === 'uninitialized' ? ['uninitialized'] : ['number', contents.value]
      return [id, value]
    })
    const field = (id, key) => after.cells.find(c => c.id === id).contents.fields.find(([name]) => name === key)[1].value
    const publishable = job[0] === 'settle' && job[2]
    if (publishable) {
      const result = machine.result()
      check(result.status === 'ok' && result.output.cell === selected.cell, 'invalid scalar publication')
      events.push(['publish', result.output.cell, result.output.value])
    }
    steps.push({ job, events, after: { suspended: after.ownedSuspension ?
      [after.ownedSuspension.module, after.ownedSuspension.site, after.ownedSuspension.occurrence] : null, queue,
      receiverField: field(cell('point'), 'raw'),
      arrays: ['empty', 'hole'].map(n => [cell(n), field(cell(n), 'length')]), outputs, publishable } })
  }
  const result = machine.result()
  check(steps.length === 3 && ['ok', 'SourceThrow'].includes(result.status), 'unexpected terminal state')
  const effects = result.trace.map(([module, value]) => ['observe', module, value])
  return { steps, outcome: result.status === 'ok' ? { status: 'ok', result: result.output.value, effects } :
    { status: 'SourceThrow', rejection: result.rejection, effects } }
}

export function runOwnedResumeProgramCut(bytes, reader) {
  return inspectOwnedResumeProgramCutAdapter(bytes, reader).outcome
}
