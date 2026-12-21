import { createLinkedModuleStepper, describeLinkedModuleCapability } from './linked-module-envelope.mjs'
const check = (ok, why) => { if (!ok) throw Error('Intrinsic TLA adapter: ' + why) }

export function inspectIntrinsicTlaProgramCutAdapter(bytes, { readIntrinsicTlaProgramCut }) {
  const { program, result: [exportName, type] } = readIntrinsicTlaProgramCut(bytes)
  const capability = describeLinkedModuleCapability(program)
  check(capability.capability === 'portable-linked-module-intrinsic-bind-scc/1' &&
    capability.awaits === 1 && capability.sccWidth === 2 && capability.reactions === 'split', 'unexpected linked capability')
  const [awaiter, parent, entry] = program.modules
  const [exportedName, finalCell] = entry.exports[0], readyCell = awaiter.steps[1][2]
  check(exportedName === exportName, 'unavailable result port')
  const machine = createLinkedModuleStepper(program, { exportRead: { module: program.entry, export: exportName, cell: finalCell, type } })
  const consumers = new Map(program.modules.map(m => [m.url, { m, pc: 0 }]))
  const values = new Map(), steps = []
  const normalize = job => {
    if (job.kind === 'start') return ['start', job.url]
    if (job.kind === 'resume') return ['resume', job.url, job.bindingInstruction, job.outcome, job.scalar]
    check(job.kind === 'settle' && [true, 'PromiseRejection'].includes(job.outcome), 'unexpected job')
    return job.outcome === true ? ['settle', job.url, true] : ['settle', job.url, false, job.scalar]
  }
  for (let observed; (observed = machine.step());) {
    const job = normalize(observed.job), queue = observed.after.queue.map(normalize)
    const events = job[0] === 'start' ? [] : [job]
    for (const signal of observed.signals) {
      const consumer = consumers.get(signal.module), op = consumer?.m.steps[consumer.pc++]
      check(op && ['observe', 'init'].includes(signal.kind), 'unexpected source observation')
      const value = signal.value?.value
      check(signal.value?.kind === 'number' && Number.isInteger(value), 'unexpected scalar observation')
      if (op[0] === 'promise-bind-await') {
        check(job[0] === 'resume' && job[1] === signal.module && job[2] === consumer.pc - 1 &&
          job[3] === true && signal.kind === 'init' && signal.cell === readyCell && value === job[4], 'invalid resumed binding')
      } else {
        check(op[0] === signal.kind && (op[0] !== 'init' || op[1] === signal.cell), 'source PC/effect mismatch')
        const [kind, operand] = op.at(-1)
        if (kind === 'cell') {
          check(values.has(operand) && values.get(operand) === value, 'uninitialized or inconsistent reference observation')
          events.push(['reference', signal.module, operand, value])
        } else check(kind === 'number' && operand === value, 'unmapped scalar observation')
      }
      if (signal.kind === 'init') {
        check(!values.has(signal.cell), 'duplicate target initialization')
        values.set(signal.cell, value)
        events.push(['init', signal.module, signal.cell, value])
      } else events.push(['observe', signal.module, value])
      // The existing scheduler queues the sole intrinsic resume as the
      // awaiter's prefix ends. Project that checked queue edge alongside its
      // matching PC, without inventing an external delivery or callback.
      if (job[0] === 'start' && signal.module === awaiter.url && consumer.pc === 1) {
        const [next] = queue
        const live = observed.after.records.find(record => record.id === awaiter.url)
        check(queue.length === 1 && next[0] === 'resume' && next[1] === awaiter.url && next[2] === consumer.pc &&
          live?.phase === 'async' && live.pc === consumer.pc + 1, 'missing owned suspended site')
        events.push(['open', awaiter.url, consumer.pc, readyCell], ['enqueue', ...next])
      }
    }
    if (job[0] === 'resume') {
      check(queue.length === 1 && queue[0][0] === 'settle' && queue[0][1] === awaiter.url, 'missing intrinsic settlement')
      events.push(['enqueue', ...queue[0]])
    }
    const parentRecord = observed.after.records.find(record => record.id === parent.url)
    const entryRecord = observed.after.records.find(record => record.id === entry.url)
    const publishable = entryRecord?.phase === 'ok'
    if (job[0] !== 'settle') check(queue.length === 1 && entryRecord?.phase === 'async' &&
      parentRecord?.pending === 1 && !values.has(finalCell), 'dependent released too early')
    if (publishable) {
      const actual = machine.result()
      check(job[0] === 'settle' && actual.output?.cell === finalCell && actual.output.value === values.get(finalCell),
        'unmapped public result')
      events.push(['publish', entry.url, exportName, finalCell, actual.output.value])
    }
    const view = cell => {
      const contents = observed.after.cells.find(item => item.id === cell)?.contents
      if (contents?.kind === 'number') return ['number', contents.value]
      check(contents?.kind === 'uninitialized', 'unmapped cell state')
      return ['uninitialized']
    }
    steps.push({ job, events, after: { queue, binding: view(readyCell), dependent: view(finalCell), publishable } })
  }
  const observed = machine.result(), effects = observed.trace.map(([url, value]) => ['observe', url, value])
  check(steps.length === 3 && (observed.status === 'ok' || observed.status === 'PromiseRejection'), 'unexpected intrinsic terminal state')
  return { steps, outcome: observed.status === 'ok' ? { status: 'ok', result: observed.output.value, effects } :
    { status: observed.status, rejection: observed.rejection, effects } }
}

export function runIntrinsicTlaProgramCut(bytes, reader) {
  return inspectIntrinsicTlaProgramCutAdapter(bytes, reader).outcome
}
