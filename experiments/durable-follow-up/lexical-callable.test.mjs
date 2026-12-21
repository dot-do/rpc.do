import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stepClosureAddition, normalizeClosureDelta, closureControlGraph, stepClosureControl, closureContinuationGraph, stepClosureContinuation, closureHandlerStack } from './closure-transition.mjs'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileNamespaceSourceMapping, verifyNamespaceSourceMapping } from './linked-source-manifest.mjs'
import { runLinkedModuleEnvelope, requiredLinkedEnvelopeCapability, createLinkedModuleStepper, replayLinkedModulePrefix, linkedReplayWitnessFormat } from './linked-module-envelope.mjs'

test('same nullary body closes over two owned cells; a namespace route invokes the original closure', () => {
  const files = new URL('./lexical-callable-fixtures/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'a', 'b'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs'
  const paired = compileNamespaceSourceMapping(sources, entry)
  const { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+lexical-callable$/)
  const expected = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(expected, { trace: [7, 11, 7], answer: 11 })
  const observed = runLinkedModuleEnvelope(envelope, { exportRead: { module: entry, export: 'answer', type: 'number', cell: entry + ':answer' } })
  assert.deepEqual({ trace: observed.trace.map(([, value]) => value), answer: observed.output.value }, expected)
  const verified = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.deepEqual(verified.sites.filter(({ kind }) => kind === 'callable-capture').map(({ capture }) => capture),
    ['./a.mjs:closed', './b.mjs:closed'])
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === './a.mjs').steps.find(([tag]) => tag === 'eval-default-callable')[2][1] = './b.mjs:closed'
  assert.throws(() => runLinkedModuleEnvelope(forged), /Invalid linked defining/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, './a.mjs': sources['./a.mjs'].replace('const', 'let') }, entry), /immutable scalar capture/)
})

test('one lexical factory creates fresh parameter cells and re-export preserves callable identity', () => {
  const files = new URL('./lexical-callable-fixtures/factory/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'maker', 'bridge'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs'
  const paired = compileNamespaceSourceMapping(sources, entry)
  const { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+parameter-factory$/)
  const expected = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(expected, { trace: [true, true, false, 7, 11, 7], answer: 7 })
  const observed = runLinkedModuleEnvelope(envelope, { exportRead: { module: entry, export: 'answer', type: 'number', cell: entry + ':answer' } })
  assert.deepEqual({ trace: observed.trace.map(([, value]) => value), answer: observed.output.value }, expected)
  const sites = verifyNamespaceSourceMapping(sources, entry, paired).sites
  assert.deepEqual(sites.filter(({ kind }) => kind === 'factory-call').map(({ factory }) => factory),
    Array(3).fill('./maker.mjs:make'))
  const forged = structuredClone(envelope)
  const ops = forged.modules.find(({ url }) => url === './maker.mjs').steps
  ;[ops[0], ops[1]] = [ops[1], ops[0]]
  assert.throws(() => runLinkedModuleEnvelope(forged), /previously initialized owned linked factory/)
})

test('a defining module cannot invoke an uninitialized closure', () => {
  const files = new URL('./lexical-callable-fixtures/tdz/', import.meta.url)
  const sources = Object.fromEntries(['entry'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const { envelope } = compileNamespaceSourceMapping(sources, './entry.mjs')
  const expected = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(expected, { trace: [], error: 'ReferenceError' })
  assert.deepEqual(runLinkedModuleEnvelope(envelope), { status: expected.error, trace: expected.trace })
})

test('mutable parameter cells are independently owned and replay checks identity at equal numeric values', () => {
  const files = new URL('./lexical-callable-fixtures/mutable/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'maker', 'bridge'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', paired = compileNamespaceSourceMapping(sources, entry)
  const { envelope } = paired
  const options = { exportRead: { module: entry, export: 'answer', type: 'number', cell: entry + ':answer' } }
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+mutable-parameter-factory$/)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native, { trace: [10, 10, 13], answer: 13 })
  const stepper = createLinkedModuleStepper(envelope, options), first = stepper.step()
  const result = stepper.result()
  assert.deepEqual({ trace: result.trace.map(([, value]) => value), answer: result.output.value }, native)
  const writes = first.signals.filter(({ kind }) => kind === 'write-parameter-cell')
  assert.deepEqual(writes.map(({ closure, before, after }) => [closure, before, after]),
    [['./maker.mjs:first', 7, 10], ['./maker.mjs:second', 7, 10],
      ['./maker.mjs:first', 10, 13], ['./maker.mjs:second', 10, 13]])
  const witness = { format: linkedReplayWitnessFormat, envelope, prefix: [first] }
  assert.doesNotThrow(() => replayLinkedModulePrefix(envelope, witness, options))
  const forged = structuredClone(witness)
  const equal = forged.prefix[0].signals.filter(({ kind }) => kind === 'write-parameter-cell')
  ;[equal[0].closure, equal[1].closure] = [equal[1].closure, equal[0].closure]
  assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
  assert.deepEqual(verifyNamespaceSourceMapping(sources, entry, paired).sites.find(({ kind }) => kind === 'factory-create').captureWrite,
    { operation: 'add', delta: 3 })
})

test('retains owned mutable activation over module suspension and does not publish on rejection', async () => {
  const files = new URL('./lexical-callable-fixtures/suspended/', import.meta.url)
  const base = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', cases = []
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  for (const fulfilled of [true, false]) {
    const sources = { ...base, './producer.mjs': base['./producer.mjs'].replace('pause(1)', fulfilled ? 'pause(1)' : 'pause(0)') }
    const paired = compileNamespaceSourceMapping(sources, entry)
    const { envelope } = paired
    const capability = requiredLinkedEnvelopeCapability(envelope)
    assert.match(capability, /\+mutable-parameter-factory\+capture-checkpoint$/)
    assert.deepEqual(verifyNamespaceSourceMapping(sources, entry, paired), paired.manifest)
    const machine = createLinkedModuleStepper(envelope, options)
    const start = machine.step()
    assert.deepEqual(start.after.capturedParameters.map(({ closure, value }) => [closure, value]),
      [['./producer.mjs:work', 10], ['./producer.mjs:peer', 7]])
    assert.equal(start.after.cells.find(({ id }) => id === options.exportRead.cell).contents.kind, 'uninitialized')
    const resume = machine.step(), expected = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), fulfilled ? 'resolve' : 'reject'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const pending = start.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value)
    assert.deepEqual({ pending, trace: expected.trace.map(([, value]) => value),
      ...(expected.output ? { latest: expected.output.value } : { reason: expected.status === 'FixtureRejection' ? 'fixture' : expected.status }) }, native)
    assert.deepEqual(resume.after.capturedParameters.map(({ value }) => value), fulfilled ? [16, 10] : [10, 7])
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: [start] }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, resume)
    const forged = structuredClone(witness)
    forged.prefix[0].after.capturedParameters[0].value = 7
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    cases.push({ envelope, expected, capability })
  }
  class Endpoint extends RpcTarget {
    capabilities() { return [cases[0].capability] }
    run(plan, descriptor) { return runLinkedModuleEnvelope(plan, descriptor) }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/suspended-capture')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/suspended-capture'))
    assert.deepEqual(await rpc.capabilities(), [cases[0].capability])
    for (const item of cases) assert.deepEqual(await rpc.run(item.envelope, options), item.expected)
  } finally { globalThis.fetch = saved }
})

test('bounded async closure resumes its own body before its module caller can publish', async () => {
  const files = new URL('./lexical-callable-fixtures/async-body/', import.meta.url)
  const base = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', owner = './producer.mjs', cases = []
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  for (const fulfilled of [true, false]) {
    const sources = { ...base, [owner]: base[owner].replace('pause(1)', fulfilled ? 'pause(1)' : 'pause(0)') }
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    const capability = requiredLinkedEnvelopeCapability(envelope)
    assert.match(capability, /\+async-closure$/)
    assert.deepEqual(verifyNamespaceSourceMapping(sources, entry, paired), paired.manifest)
    const machine = createLinkedModuleStepper(envelope, options)
    const start = machine.step(), body = machine.step()
    assert.equal(start.after.asyncClosureFrames[0].phase, 'waiting-body')
    assert.equal(start.after.capturedParameters[0].value, 7)
    assert.equal(body.job.kind, 'resume-async-closure')
    assert.equal(body.after.asyncClosureFrames[0].phase, fulfilled ? 'fulfilled' : 'rejected')
    assert.equal(body.after.capturedParameters[0].value, fulfilled ? 10 : 7)
    assert.equal(body.after.cells.find(({ id }) => id === owner + ':sequence').contents.value, 4)
    assert.equal(body.after.cells.find(({ id }) => id === options.exportRead.cell).contents.kind, 'uninitialized')
    const caller = machine.step(), result = machine.result()
    assert.equal(caller.job.kind, 'resume-async-closure-caller')
    assert.deepEqual(caller.after.asyncClosureFrames, [])
    assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope, prefix: [start, body] }, options).next, caller)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), fulfilled ? 'resolve' : 'reject'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const pending = start.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value)
    assert.deepEqual({ pending, trace: result.trace.map(([, value]) => value),
      ...(result.output ? { latest: result.output.value } : { reason: result.status === 'FixtureRejection' ? 'fixture' : result.status }) }, native)
    cases.push({ envelope, result, capability })
  }
  assert.throws(() => compileNamespaceSourceMapping({ ...base, [owner]: base[owner].replace('await work()', 'work()') }, entry), /local declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...base, [owner]: base[owner].replace('pause(1)', 'outside(1)') }, entry), /bounded lexical factory/)
  assert.throws(() => compileNamespaceSourceMapping({ ...base, [owner]:
    base[owner].replace('(x)', '(pause)').replace('x += 3', 'pause += 3') }, entry), /bounded lexical factory/)
  const forged = structuredClone(cases[0].envelope)
  forged.modules.find(({ url }) => url === owner).steps.find(([, , spec]) => spec?.[0] === 'factory-create')[2][1] = 'pause'
  assert.throws(() => runLinkedModuleEnvelope(forged, options), /defining callable/)
  class Endpoint extends RpcTarget { run(plan, opts) { return runLinkedModuleEnvelope(plan, opts) } }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/async-closure')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/async-closure'))
    for (const item of cases) assert.deepEqual(await rpc.run(item.envelope, options), item.result)
  } finally { globalThis.fetch = saved }
})

test('parallel async bodies consume only owned replies and independent activation survives other rejection', () => {
  const files = new URL('./lexical-callable-fixtures/parallel/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'left', 'right'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', { envelope } = compileNamespaceSourceMapping(sources, entry)
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+async-closure\+parallel-owned$/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    './right.mjs': "import './left.mjs'\n" + sources['./right.mjs'] }, entry), /independent owners/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    './right.mjs': sources['./right.mjs'].replace('pause(1)', 'pause(0)') }, entry), /externally settled fixture markers/)
  const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
  for (const order of ['forward', 'reverse', 'reject-right']) {
    const owners = order === 'forward' ? ['./left.mjs', './right.mjs'] : ['./right.mjs', './left.mjs']
    const fixtureReplies = owners.map(owner => ({ owner, occurrence: 1, fulfilled: order !== 'reject-right' || owner !== './right.mjs' }))
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let record; (record = machine.step());) records.push(record)
    const labels = records.map(({ job }) => job.kind)
    assert.deepEqual(labels, ['start', ...Array(2).fill(['deliver-namespace-fixture', 'resume-async-closure', 'resume-async-closure-caller']).flat()])
    assert.deepEqual(records[0].after.asyncClosureFrames.map(({ closure }) => closure), ['./left.mjs:work', './right.mjs:work'])
    const observations = []
    const checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const result = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), order],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value),
      ...(result.output ? { latest: result.output.value } : { reason: result.status === 'FixtureRejection' ? 'fixture' : result.status }) }, native)
    assert.deepEqual(records.at(-1).after.capturedParameters.map(({ value }) => value), order === 'reject-right' ? [10, 11] : [10, 14])
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 3) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[3])
    const forged = structuredClone(witness)
    forged.prefix[2].job.closure = owners[1] + ':work'
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead,
      fixtureReplies: [fixtureReplies[0], fixtureReplies[0]] }), /stale owner/)
  }
})

test('one host turn stages both deliveries before FIFO body and caller microtasks', () => {
  const files = new URL('./lexical-callable-fixtures/parallel/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'left', 'right'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', { envelope } = compileNamespaceSourceMapping(sources, entry)
  const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
  const batch = (reject) => ['./right.mjs', './left.mjs'].map(owner => ({
    owner, occurrence: 1, fulfilled: !(reject && owner === './right.mjs'),
  }))
  for (const reject of [false, true]) {
    const options = { exportRead, fixtureReplyBatch: batch(reject) }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let record; (record = machine.step());) records.push(record)
    assert.deepEqual(records.map(({ job }) => job.kind), ['start', 'deliver-namespace-fixture', 'deliver-namespace-fixture',
      'resume-async-closure', 'resume-async-closure', 'resume-async-closure-caller', 'resume-async-closure-caller'])
    assert.deepEqual(records[4].after.capturedParameters.map(({ value }) => value), reject ? [10, 11] : [10, 14])
    assert.ok(records[4].after.cells.some(({ id, contents }) => id === './left.mjs:sequence' && contents.value === 4))
    assert.ok(records[4].after.cells.some(({ id, contents }) => id === './right.mjs:sequence' && contents.value === 8))
    const observations = [], checkpoints = []
    for (const { job, signals } of records.slice(0, 5)) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const result = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), reject ? 'reject-right' : 'reverse', 'same-turn'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, firstMicrotask: observations, trace: result.trace.map(([, value]) => value),
      ...(result.output ? { latest: result.output.value } : { reason: result.status === 'FixtureRejection' ? 'fixture' : result.status }) }, native)
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 3) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[3])
    assert.throws(() => replayLinkedModulePrefix(envelope, witness, { exportRead, fixtureReplies: batch(reject) }), /prefix mismatch/)
  }
  assert.throws(() => createLinkedModuleStepper(envelope, { exportRead, fixtureReplyBatch: batch(false).slice(0, 1) }), /fixture replies/)
  assert.throws(() => createLinkedModuleStepper(envelope, { exportRead, fixtureReplyBatch: [batch(false)[0], batch(false)[0]] }), /stale owner/)
  const dependent = new URL('./namespace-async-fixtures/dependent/', import.meta.url)
  const serialSources = Object.fromEntries(['entry', 'left', 'priced', 'rated', 'right', 'side'].map(name =>
    ['./' + name + '.mjs', readFileSync(new URL(name + '.mjs', dependent), 'utf8')]))
  // A delivery batch cannot pregrant an owner whose async dependency has not completed.
  const serial = compileNamespaceSourceMapping(serialSources, './entry.mjs').envelope
  assert.throws(() => createLinkedModuleStepper(serial, { fixtureReplyBatch: batch(false) }), /independent async closure owners/)
})

test('one lowering carries distinct scalar operands through suspended call frames to a shared pure transition', () => {
  const files = new URL('./lexical-callable-fixtures/argument/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'left', 'right'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+scalar-call-frame$/)
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.deepEqual(manifest.sites.filter(({ kind }) => kind === 'async-closure-call').map(({ argument }) => argument), [2, 5])
  assert.deepEqual(manifest.sites.filter(({ kind }) => kind === 'factory-create').map(({ captureWrite }) => captureWrite),
    Array(2).fill({ operation: 'add', fromArgument: 'delta' }))
  const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
  for (const reject of [false, true]) {
    const options = { exportRead, fixtureReplyBatch: ['./right.mjs', './left.mjs'].map(owner => ({
      owner, occurrence: 1, fulfilled: owner !== './right.mjs' || !reject,
    })) }
    const machine = createLinkedModuleStepper(envelope, options), start = machine.step()
    assert.deepEqual(start.after.asyncClosureFrames.map(({ argument }) => argument), [2, 5])
    const prefix = [start]
    for (let record; (record = machine.step());) prefix.push(record)
    const result = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), reject ? 'reject-right' : 'reverse', 'same-turn'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ trace: result.trace.map(([, value]) => value),
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) },
    { trace: native.trace, ...(native.latest !== undefined ? { latest: native.latest } : { reason: native.reason }) })
    const changed = prefix.flatMap(({ signals }) => signals).filter(({ kind }) => kind === 'write-parameter-cell')
    const expected = (reject ? [[7, 2]] : [[11, 5], [7, 2]]).map(([before, argument]) =>
      stepClosureAddition(['argument', 'delta'], before, argument, 'fulfill').write)
    assert.deepEqual(changed.map(({ before, after }) => ({ before, after })), expected)
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: prefix.slice(0, 1) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, prefix[1])
    const forged = structuredClone(witness)
    forged.prefix[0].after.asyncClosureFrames[0].argument = 5
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
  }
  assert.deepEqual(stepClosureAddition(['argument', 'delta'], 7, 2, 'reject'), { kind: 'reject' })
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    './left.mjs': sources['./left.mjs'].replace('work(2)', 'work()') }, entry), /owned awaited closure/)
  const malformed = structuredClone(envelope)
  malformed.modules.find(({ url }) => url === './left.mjs').steps.find(([tag]) => tag === 'async-closure-write')[3] = -1
  assert.throws(() => createLinkedModuleStepper(malformed), /linked awaited closure/)
})

test('bounded async frame joins scalar reply with its immutable argument, without mutation on rejected reply', () => {
  const files = new URL('./lexical-callable-fixtures/reply/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'left', 'right'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+scalar-fixture-reply$/)
  const sourceMap = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.deepEqual(sourceMap.sites.filter(({ kind }) => kind === 'factory-create').map(({ captureWrite }) => captureWrite),
    Array(2).fill({ operation: 'add', fromArgument: 'delta', fromAwaitBinding: 'reply' }))
  const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
  const left = { owner: './left.mjs', occurrence: 1, fulfilled: true, value: 4 }
  const right = { owner: './right.mjs', occurrence: 1, fulfilled: true, value: 9 }
  for (const reject of [false, true]) {
    const options = { exportRead, fixtureReplyBatch: [
      reject ? { owner: right.owner, occurrence: 1, fulfilled: false } : right, left,
    ] }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let rec; (rec = machine.step());) records.push(rec)
    const result = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), reject ? 'reject-right' : 'reverse', 'same-turn'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ trace: result.trace.map(([, value]) => value),
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) },
    { trace: native.trace, ...(native.latest !== undefined ? { latest: native.latest } : { reason: native.reason }) })
    assert.deepEqual(records[4].after.capturedParameters.map(({ value }) => value), reject ? [13, 11] : [13, 25])
    assert.deepEqual(records.slice(3, 5).map(({ job }) => job.value), [reject ? undefined : 9, 4])
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 3) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[3])
    const forged = structuredClone(witness)
    forged.prefix[2].job.value = 9
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
  }
  for (const invalid of [null, '4', Infinity, 10000]) assert.throws(() => createLinkedModuleStepper(envelope,
    { exportRead, fixtureReplyBatch: [right, { ...left, value: invalid }] }), /inactive or stale/)
  assert.throws(() => createLinkedModuleStepper(envelope,
    { exportRead, fixtureReplyBatch: [right, { ...left, fulfilled: false }] }), /inactive or stale/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    './left.mjs': sources['./left.mjs'].replace('const reply', 'let reply') }, entry), /bounded lexical factory/)
})

test('typed numeric tree preserves grouped operand order and normalizes legacy expression recipes', () => {
  assert.deepEqual([3, ['argument', 'delta'], ['argument-reply', 'delta', 'reply']].map(op => normalizeClosureDelta(op).tree),
    [['number', 3], ['read', 'argument'], ['add', ['read', 'argument'], ['read', 'reply']]])
  const files = new URL('./lexical-callable-fixtures/expression/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'left', 'right'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+numeric-expression$/)
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  const tree = manifest.sites.filter(({ kind }) => kind === 'factory-create').map(({ captureWrite }) => captureWrite.expression)
  assert.deepEqual(tree, [
    ['add', ['read', 'argument'], ['add', ['read', 'reply'], ['number', 3]]],
    ['add', ['add', ['number', 5], ['read', 'reply']], ['read', 'argument']],
  ])
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' },
    fixtureReplyBatch: [{ owner: './right.mjs', occurrence: 1, fulfilled: true, value: 9 },
      { owner: './left.mjs', occurrence: 1, fulfilled: true, value: 4 }] }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let rec; (rec = machine.step());) records.push(rec)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), 'reverse', 'same-turn'],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, value]) => value), latest: result.output.value },
    { trace: native.trace, latest: native.latest })
  assert.deepEqual(records[4].after.capturedParameters.map(({ value }) => value), [16, 30])
  const malformed = structuredClone(envelope)
  malformed.modules.find(({ url }) => url === './left.mjs').steps.find(([, , op]) => op?.[0] === 'factory-create')[2][2][3][0] = 'subtract'
  assert.throws(() => createLinkedModuleStepper(malformed, options), /defining callable/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    './left.mjs': sources['./left.mjs'].replace('reply + 3', 'reply + missing') }, entry), /bounded lexical factory/)
})

test('typed conditional reads only its selected branch while all AST arms are admitted statically', () => {
  const files = new URL('./lexical-callable-fixtures/conditional/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'left', 'right'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+numeric-expression\+conditional-expression$/)
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  const [left, right] = manifest.sites.filter(({ kind }) => kind === 'factory-create').map(({ captureWrite }) => captureWrite.expression)
  assert.deepEqual(left, ['choose', ['less', ['read', 'argument'], ['read', 'reply']],
    ['add', ['read', 'argument'], ['number', 1]], ['add', ['read', 'reply'], ['number', 10]]])
  assert.deepEqual(right[1], ['less', ['read', 'reply'], ['read', 'argument']])
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' },
    fixtureReplyBatch: [{ owner: './right.mjs', occurrence: 1, fulfilled: true, value: 9 },
      { owner: './left.mjs', occurrence: 1, fulfilled: true, value: 4 }] }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let rec; (rec = machine.step());) records.push(rec)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), 'reverse', 'same-turn'],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, value]) => value), latest: result.output.value },
    { trace: native.trace, latest: native.latest })
  assert.deepEqual(records.flatMap(({ signals }) => signals.filter(({ kind }) => kind === 'write-parameter-cell'))
    .map(({ after, reads }) => [after, reads]),
  [[26, ['reply', 'argument', 'argument']], [10, ['argument', 'reply', 'argument']]])
  // A comparison is not a numeric arm; an unchosen unknown call still fails admission.
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    './left.mjs': sources['./left.mjs'].replace('reply + 10', 'reply < 10') }, entry), /bounded lexical factory/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    './left.mjs': sources['./left.mjs'].replace('reply + 10', 'outside(reply)') }, entry), /bounded lexical factory/)
  const malformed = structuredClone(envelope)
  malformed.modules.find(({ url }) => url === './left.mjs').steps.find(([, , op]) => op?.[0] === 'factory-create')[2][2][3][3] = ['number', Infinity]
  assert.throws(() => createLinkedModuleStepper(malformed, options), /defining callable/)
})

test('nested async lexical let is initialized once; only the taken local statement runs', () => {
  const files = new URL('./lexical-callable-fixtures/local/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'left', 'right'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+scoped-local-program$/)
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.deepEqual(manifest.sites.filter(({ kind }) => kind === 'factory-create').map(({ captureWrite }) => captureWrite.local), ['next', 'next'])
  for (const reject of [false, true]) {
    const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' },
      fixtureReplyBatch: [{ owner: './right.mjs', occurrence: 1, fulfilled: !reject, ...(!reject ? { value: 9 } : {}) },
        { owner: './left.mjs', occurrence: 1, fulfilled: true, value: 4 }] }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let rec; (rec = machine.step());) records.push(rec)
    const result = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), reject ? 'reject-right' : 'reverse', 'same-turn'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ trace: result.trace.map(([, value]) => value),
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) },
    { trace: native.trace, ...(native.latest !== undefined ? { latest: native.latest } : { reason: native.reason }) })
    const writes = records.flatMap(({ signals }) => signals.filter(({ kind }) => kind === 'write-parameter-cell'))
    const left = [{ kind: 'let', value: 2 }, { kind: 'set', value: 6 }], right = [{ kind: 'let', value: 9 }]
    assert.deepEqual(writes.map(({ localWrites }) => localWrites), reject ? [left] : [right, left])
    assert.deepEqual(records[4].after.capturedParameters.map(({ value }) => value), reject ? [13, 11] : [13, 20])
  }
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    './left.mjs': sources['./left.mjs'].replace('let next = delta', 'let next = next') }, entry), /bounded lexical factory/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    './right.mjs': sources['./right.mjs'].replace('next + delta', 'outside(delta)') }, entry), /bounded lexical factory/)
})

test('a scoped numeric local initialized before await survives only in its owned frame', () => {
  const files = new URL('./lexical-callable-fixtures/retained/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'left', 'right'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+scoped-local-program\+retained-local$/)
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.deepEqual(manifest.sites.filter(({ kind }) => kind === 'factory-create').map(({ captureWrite }) => captureWrite.initialized),
    ['before-await', 'before-await'])
  for (const reject of [false, true]) {
    const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' },
      fixtureReplyBatch: [{ owner: './right.mjs', occurrence: 1, fulfilled: !reject, ...(!reject ? { value: 9 } : {}) },
        { owner: './left.mjs', occurrence: 1, fulfilled: true, value: 4 }] }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let rec; (rec = machine.step());) records.push(rec)
    const result = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), reject ? 'reject-right' : 'reverse', 'same-turn'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ trace: result.trace.map(([, value]) => value),
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) },
    { trace: native.trace, ...(native.latest !== undefined ? { latest: native.latest } : { reason: native.reason }) })
    assert.deepEqual(records[0].after.asyncClosureFrames.map(({ local }) => local.value), [3, 7])
    assert.deepEqual(records[4].after.asyncClosureFrames.map(({ local }) => local.value), [7, 7])
    assert.deepEqual(records[4].after.capturedParameters.map(({ value }) => value), reject ? [14, 11] : [14, 18])
    assert.deepEqual(records[6].after.asyncClosureFrames, [])
    assert.equal(records.flatMap(({ signals }) => signals.filter(({ kind }) => kind === 'initialize-closure-local')).length, 2)
    assert.ok(records.flatMap(({ signals }) => signals).every(({ localWrites }) => !localWrites?.some(({ kind }) => kind === 'let')))
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 1) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[1])
    const forged = structuredClone(witness), frames = forged.prefix[0].after.asyncClosureFrames
    ;[frames[0].local.value, frames[1].local.value] = [frames[1].local.value, frames[0].local.value]
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
  }
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    './left.mjs': sources['./left.mjs'].replace('let next = delta + 1', 'let next = reply') }, entry), /bounded lexical factory/)
})

test('one async closure owns sequential reply occurrences without losing its local or publishing early', () => {
  const files = new URL('./lexical-callable-fixtures/staged/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', owner = './producer.mjs', paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+sequential-closure$/)
  const site = verifyNamespaceSourceMapping(sources, entry, paired).sites.find(({ kind }) => kind === 'factory-create')
  assert.deepEqual(site.captureWrite.intermediate, ['first', ['add', ['read', 'local'], ['read', 'reply']]])
  assert.equal(site.captureWrite.occurrences, 2)
  const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
  const goodFirst = { owner, occurrence: 1, fulfilled: true, value: 4 }
  const goodSecond = { owner, occurrence: 2, fulfilled: true, value: 2 }
  for (const reject of [0, 1, 2]) {
    const fixtureReplies = reject === 1 ? [{ owner, occurrence: 1, fulfilled: false }] :
      [goodFirst, reject === 2 ? { owner, occurrence: 2, fulfilled: false } : goodSecond]
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), String(reject)],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value),
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) }, native)
    assert.deepEqual(records[0].after.asyncClosureFrames.map(({ occurrence, local }) => [occurrence, local.value]), [[1, 3]])
    assert.deepEqual(records[2].after.asyncClosureFrames.map(({ occurrence, local }) => [occurrence, local.value]),
      reject === 1 ? [[1, 3]] : [[2, 7]])
    assert.equal(records[2].after.capturedParameters[0].value, 7)
    assert.equal(records.at(-1).after.capturedParameters[0].value, reject ? 7 : 16)
    assert.equal(records.filter(({ job }) => job.kind === 'resume-async-closure-caller').length, 1)
    if (reject !== 1) {
      const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 3) }
      assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[3])
      const forged = structuredClone(witness)
      forged.prefix[2].after.asyncClosureFrames[0].occurrence = 1
      assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    }
  }
  for (const fixtureReplies of [[goodSecond, goodFirst], [goodFirst, goodFirst], [goodFirst],
    [{ owner, occurrence: 1, fulfilled: false }, goodSecond]]) {
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead, fixtureReplies }), /fixture replies/)
  }
  assert.throws(() => createLinkedModuleStepper(envelope, { exportRead, fixtureReplyBatch: [goodFirst, goodSecond] }), /independent async closure/)
})

test('ordered stage list supports a third occurrence; intermediate rejection prevents later activation', () => {
  const files = new URL('./lexical-callable-fixtures/three/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', owner = './producer.mjs', paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+sequential-closure\+three-stages$/)
  const site = verifyNamespaceSourceMapping(sources, entry, paired).sites.find(({ kind }) => kind === 'factory-create')
  assert.deepEqual(site.captureWrite.intermediate.map(([name]) => name), ['first', 'second'])
  assert.equal(site.captureWrite.occurrences, 3)
  const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
  const payloads = [4, 2, 5]
  for (const reject of [0, 2]) {
    const fixtureReplies = payloads.slice(0, reject || 3).map((value, index) => ({
      owner, occurrence: index + 1, fulfilled: index + 1 !== reject, ...(index + 1 !== reject ? { value } : {}),
    }))
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), String(reject)],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value),
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) }, native)
    const suspended = records.flatMap(({ signals }) => signals.filter(({ kind }) => kind === 'resuspended-async-closure'))
    assert.deepEqual(suspended.map(({ occurrence, before, after }) => [occurrence, before, after]),
      reject ? [[2, 3, 7]] : [[2, 3, 7], [3, 7, 10]])
    assert.equal(records.at(-1).after.capturedParameters[0].value, reject ? 7 : 22)
    assert.equal(records.filter(({ job }) => job.kind === 'resume-async-closure-caller').length, 1)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead, fixtureReplies: [
      fixtureReplies[0], { ...fixtureReplies[1], occurrence: 3 }, ...fixtureReplies.slice(2),
    ] }), /fixture replies/)
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 5) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[5])
  }
  const forged = structuredClone(envelope), factory = forged.modules.find(({ url }) => url === owner)
    .steps.find(([, , op]) => op?.[0] === 'factory-create')
  factory[2][2][6][1][0] = factory[2][2][6][0][0]
  assert.throws(() => createLinkedModuleStepper(forged), /defining callable/)
})

test('guarded await is activated only by the taken source edge', () => {
  const files = new URL('./lexical-callable-fixtures/branch-await/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', owner = './producer.mjs', paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+guarded-await$/)
  const site = verifyNamespaceSourceMapping(sources, entry, paired).sites.find(({ kind }) => kind === 'factory-create')
  assert.deepEqual(site.captureWrite.branch, ['await-if', ['less', ['read', 'reply'], ['read', 'local']], 'second'])
  const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
  const second = { owner, occurrence: 2, fulfilled: true, value: 5 }
  for (const mode of ['skip', 'take', 'reject']) {
    const first = { owner, occurrence: 1, fulfilled: true, value: mode === 'skip' ? 4 : 2 }
    const fixtureReplies = mode === 'skip' ? [first] : [first,
      mode === 'reject' ? { owner, occurrence: 2, fulfilled: false } : second]
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) }, native)
    assert.equal(records[2].signals.find(({ kind }) => kind === 'guarded-closure-edge').selected,
      mode === 'skip' ? 'complete' : 'suspend')
    assert.deepEqual(records[2].after.suspendedAwaits, mode === 'skip' ? [] : [{ owner, occurrence: 2 }])
    assert.equal(records.at(-1).after.capturedParameters[0].value, mode === 'skip' ? 10 : mode === 'take' ? 15 : 7)
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 3) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[3])
    const forged = structuredClone(witness)
    forged.prefix[2].signals.find(({ kind }) => kind === 'guarded-closure-edge').selected = mode === 'skip' ? 'suspend' : 'complete'
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
  }
  assert.throws(() => createLinkedModuleStepper(envelope, { exportRead,
    fixtureReplies: [{ owner, occurrence: 1, fulfilled: true, value: 4 }, second] }), /inactive or stale/)
  assert.throws(() => createLinkedModuleStepper(envelope, { exportRead,
    fixtureReplies: [{ owner, occurrence: 1, fulfilled: true, value: 2 }] }), /missing eligible owner/)
})

test('skip and taken edges join one stable source site at different dynamic occurrences', () => {
  const files = new URL('./lexical-callable-fixtures/join-await/', import.meta.url)
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const entry = './entry.mjs', owner = './producer.mjs', paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+site-join\+guarded-await$/)
  const site = verifyNamespaceSourceMapping(sources, entry, paired).sites.find(({ kind }) => kind === 'factory-create')
  assert.deepEqual(site.captureWrite.sites, [[1, 'first'], [2, 'second'], [3, 'final']])
  const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
  for (const mode of ['skip', 'take', 'reject']) {
    const first = { owner, occurrence: 1, site: 1, fulfilled: true, value: mode === 'skip' ? 4 : 2 }
    const second = { owner, occurrence: 2, site: 2, fulfilled: true, value: 5 }
    const final = { owner, occurrence: mode === 'skip' ? 2 : 3, site: 3, fulfilled: true, value: 1 }
    const fixtureReplies = mode === 'skip' ? [first, final] : mode === 'take' ? [first, second, final] :
      [first, { owner, occurrence: 2, site: 2, fulfilled: false }]
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) }, native)
    assert.deepEqual(records.filter(({ job }) => job.kind === 'deliver-namespace-fixture')
      .map(({ job }) => [job.occurrence, job.site]), mode === 'skip' ? [[1, 1], [2, 3]] : mode === 'take' ? [[1, 1], [2, 2], [3, 3]] : [[1, 1], [2, 2]])
    assert.equal(records[2].after.capturedParameters[0].value, 7)
    assert.equal(records.at(-1).after.capturedParameters[0].value, mode === 'skip' ? 11 : mode === 'take' ? 16 : 7)
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 3) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[3])
    const forged = structuredClone(witness)
    forged.prefix[2].after.asyncClosureFrames[0].site = mode === 'skip' ? 2 : 3
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead,
      fixtureReplies: [first, { ...fixtureReplies[1], site: mode === 'skip' ? 2 : 3 }, ...fixtureReplies.slice(2)] }),
    /inactive or stale/)
  }
})

test('bounded source loops repeat the same authorized site with fresh occurrences and finite fuel', () => {
  const files = new URL('./lexical-callable-fixtures/loop/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  for (const [bound, reject] of [[2, 0], [3, 0], [3, 2]]) {
    const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + (name === 'producer' && bound === 2 ? '-two' : '') + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(requiredLinkedEnvelopeCapability(envelope), /\+bounded-loop$/)
    const mapping = verifyNamespaceSourceMapping(sources, entry, paired)
    assert.deepEqual(mapping.sites.find(({ kind }) => kind === 'factory-create').captureWrite.repeat, ['repeat', bound, 'i'])
    const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
    const fixtureReplies = [2, 5, 1].slice(0, reject || bound).map((value, index) => ({
      owner, site: 1, occurrence: index + 1, fulfilled: index + 1 !== reject, ...(index + 1 !== reject ? { value } : {}),
    }))
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), String(bound), String(reject)],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) }, native)
    assert.deepEqual(records.filter(({ job }) => job.kind === 'deliver-namespace-fixture').map(({ job }) => [job.site, job.occurrence]),
      fixtureReplies.map(({ site, occurrence }) => [site, occurrence]))
    const loops = records.flatMap(({ signals }) => signals.filter(({ kind }) => kind === 'closure-loop-backedge'))
    assert.deepEqual(loops.map(({ occurrence, fuelRemaining }) => [occurrence, fuelRemaining]),
      Array.from({ length: (reject || bound) - 1 }, (_, index) => [index + 2, bound - index - 1]))
    assert.equal(records.at(-1).after.capturedParameters[0].value, reject ? 7 : bound === 2 ? 17 : 18)
    const prefix = records.slice(0, 3), witness = { format: linkedReplayWitnessFormat, envelope, prefix }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[3])
    const forged = structuredClone(witness)
    forged.prefix[2].after.asyncClosureFrames[0].occurrence = 1
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead, fixtureReplies: [fixtureReplies[0],
      { ...fixtureReplies[1], site: 2 }, ...fixtureReplies.slice(2)] }), /inactive or stale/)
    assert.throws(() => compileNamespaceSourceMapping({ ...sources, [owner]: sources[owner].replace('i < ' + bound, 'i < 4') }, entry), /bounded lexical factory/)
    if (reject) assert.throws(() => createLinkedModuleStepper(envelope, { exportRead,
      fixtureReplies: [...fixtureReplies, { owner, site: 1, occurrence: 3, fulfilled: true, value: 1 }] }), /inactive or stale/)
  }
})

test('bounded awaited break exits and continue skips local arithmetic before fresh occurrence', () => {
  const files = new URL('./lexical-callable-fixtures/loop-control/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  for (const mode of ['break', 'continue', 'reject']) {
    const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + (name === 'producer' && mode !== 'break' ? '-continue' : '') + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(requiredLinkedEnvelopeCapability(envelope), /\+bounded-loop\+loop-control$/)
    const mapping = verifyNamespaceSourceMapping(sources, entry, paired)
    assert.deepEqual(mapping.sites.find(({ kind }) => kind === 'factory-create').captureWrite.repeat,
      ['repeat', 3, 'i', [mode === 'break' ? 'break' : 'continue', ['less', ['read', 'reply'], ['read', 'argument']]]])
    const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
    const fixtureReplies = [2, 1, 5].slice(0, mode === 'continue' ? 3 : 2).map((value, index) => ({
      owner, site: 1, occurrence: index + 1, fulfilled: !(mode === 'reject' && index === 1),
      ...(mode === 'reject' && index === 1 ? {} : { value }),
    }))
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) }, native)
    const controls = records.flatMap(({ signals }) => signals.filter(({ kind }) => kind === 'closure-loop-control'))
    assert.deepEqual(controls.map(({ action, before, after }) => [action, before, after]),
      mode === 'break' ? [['set', 3, 5], ['break', 5, 5]] :
        mode === 'continue' ? [['set', 3, 5], ['continue', 5, 5], ['set', 5, 10]] : [['set', 3, 5]])
    const prefix = records.slice(0, 5), witness = { format: linkedReplayWitnessFormat, envelope, prefix }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[5])
    const forged = structuredClone(witness)
    forged.prefix[4].after.asyncClosureFrames[0].occurrence = 1
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead, fixtureReplies: [fixtureReplies[0],
      { ...fixtureReplies[1], site: 2 }, ...fixtureReplies.slice(2)] }), /inactive or stale/)
    if (mode !== 'continue') assert.throws(() => createLinkedModuleStepper(envelope, { exportRead, fixtureReplies:
      [...fixtureReplies, { owner, site: 1, occurrence: 3, fulfilled: true, value: 5 }] }), /inactive or stale/)
  }
})

test('owned awaited finally preserves body rejection unless the cleanup also rejects', () => {
  const files = new URL('./lexical-callable-fixtures/finally/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+owned-finally$/)
  const mapping = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.deepEqual(mapping.sites.find(({ kind }) => kind === 'factory-create').captureWrite.sites, [[1, 'reply'], [2, 'cleanup']])
  const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
  for (const mode of ['ok', 'body', 'cleanup', 'both']) {
    const fixtureReplies = [1, 2].map(site => {
      const fulfilled = mode !== 'both' && mode !== (site === 1 ? 'body' : 'cleanup')
      return { owner, site, occurrence: site, fulfilled, ...(fulfilled ? { value: site === 1 ? 4 : 2 } : {}) }
    })
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: result.completion.site === 1 ? 'body' : 'cleanup' }) }, native)
    assert.deepEqual(records[2].after.asyncClosureFrames[0].bodyCompletion, fixtureReplies[0].fulfilled ?
      { kind: 'normal' } : { kind: 'fixture-rejection', site: 1 })
    assert.equal(records[2].after.capturedParameters[0].value, 7)
    assert.equal(records.at(-1).after.capturedParameters[0].value, mode === 'ok' ? 16 : 7)
    assert.equal(records.filter(({ job }) => job.kind === 'resume-async-closure-caller').length, 1)
    const prefix = records.slice(0, 3), witness = { format: linkedReplayWitnessFormat, envelope, prefix }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[3])
    const forged = structuredClone(witness)
    forged.prefix[2].after.asyncClosureFrames[0].bodyCompletion = { kind: 'fixture-rejection', site: 2 }
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead, fixtureReplies: [fixtureReplies[0]] }), /missing eligible owner/)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead,
      fixtureReplies: [fixtureReplies[0], { ...fixtureReplies[1], site: 1 }] }), /inactive or stale/)
  }
})

test('numeric try return is pending across cleanup and finally return replaces either outcome', () => {
  const files = new URL('./lexical-callable-fixtures/finally-return/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  for (const [style, mode, expected] of [['preserve', 'ok', 7], ['preserve', 'body', null],
    ['preserve', 'cleanup', null], ['override', 'ok', 5], ['override', 'body', 5], ['override', 'both', null]]) {
    const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + (name === 'producer' && style === 'override' ? '-override' : '') + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(requiredLinkedEnvelopeCapability(envelope), /\+owned-finally\+pending-return$/)
    const mapping = verifyNamespaceSourceMapping(sources, entry, paired).sites.find(({ kind }) => kind === 'factory-create')
    assert.deepEqual(mapping.completion.pending, ['return', ['add', ['read', 'local'], ['read', 'reply']]])
    assert.equal(mapping.completion.cleanup[0], style === 'override' ? 'finally-return' : 'finally')
    const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
    const fixtureReplies = [1, 2].map(site => {
      const fulfilled = mode !== 'both' && mode !== (site === 1 ? 'body' : 'cleanup')
      return { owner, site, occurrence: site, fulfilled, ...(fulfilled ? { value: site === 1 ? 4 : 2 } : {}) }
    })
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode, style],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: result.completion.site === 1 ? 'body' : 'cleanup' }) }, native)
    assert.deepEqual(records[2].after.asyncClosureFrames[0].bodyCompletion, fixtureReplies[0].fulfilled ?
      { kind: 'return', value: 7 } : { kind: 'fixture-rejection', site: 1 })
    assert.equal(records[2].after.cells.find(({ id }) => id === exportRead.cell).contents.kind, 'uninitialized')
    assert.equal(records.at(-1).after.capturedParameters[0].value, 7)
    assert.equal(result.output?.value ?? null, expected)
    const prefix = records.slice(0, 3), witness = { format: linkedReplayWitnessFormat, envelope, prefix }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[3])
    const forged = structuredClone(witness)
    forged.prefix[2].after.asyncClosureFrames[0].bodyCompletion = { kind: 'return', value: 19 }
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    assert.throws(() => compileNamespaceSourceMapping({ ...sources,
      [owner]: sources[owner].replace('next + cleanup', 'missing(cleanup)') }, entry), /bounded returning cleanup/)
  }
})

test('an authored numeric throw is distinct from equal return and from both fixture rejection sites', () => {
  const files = new URL('./lexical-callable-fixtures/finally-throw/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  for (const [style, mode, status] of [['return', 'ok', 'ok'], ['throw', 'ok', 'SourceThrow'],
    ['recover', 'ok', 'ok'], ['replace', 'ok', 'SourceThrow'], ['throw', 'cleanup', 'FixtureRejection'],
    ['throw', 'body', 'FixtureRejection'], ['replace', 'body', 'SourceThrow']]) {
    const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + (name === 'producer' && style !== 'throw' ? '-' + style : '') + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    const capability = requiredLinkedEnvelopeCapability(envelope)
    assert.equal(capability.endsWith('+source-throw'), style !== 'return')
    const site = verifyNamespaceSourceMapping(sources, entry, paired).sites.find(({ kind }) => kind === 'factory-create')
    assert.equal(site.completion.pending[0], style === 'return' ? 'return' : 'throw')
    const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
    const fixtureReplies = [1, 2].map(site => {
      const fulfilled = mode !== (site === 1 ? 'body' : 'cleanup')
      return { owner, site, occurrence: site, fulfilled, ...(fulfilled ? { value: site === 1 ? 4 : 2 } : {}) }
    })
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode, style],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.equal(result.status, status)
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: result.completion.kind === 'throw' ?
        result.completion.value : result.completion.site === 1 ? 'body' : 'cleanup' }) }, native)
    const pending = records[2].after.asyncClosureFrames[0].bodyCompletion
    if (mode !== 'body') assert.deepEqual(pending, style === 'return' ? { kind: 'return', value: 7 } :
      { kind: 'throw', value: 7, origin: { kind: 'source', site: 1 } })
    if (status === 'SourceThrow') assert.deepEqual(result.completion.origin, { kind: 'source', site: style === 'replace' ? 2 : 1 })
    assert.equal(records.at(-1).after.capturedParameters[0].value, 7)
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 3) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[3])
    if (pending.kind === 'throw') {
      const forged = structuredClone(witness)
      forged.prefix[2].after.asyncClosureFrames[0].bodyCompletion.origin.site = 2
      assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    }
  }
})

test('a scoped catch binds source-throw or numeric fixture-rejection payload and awaits its own reply', () => {
  const files = new URL('./lexical-callable-fixtures/catch/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  for (const mode of ['return', 'throw', 'fixture', 'reject']) {
    const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + (name === 'producer' && mode === 'return' ? '-return' : '') + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(requiredLinkedEnvelopeCapability(envelope), /\+owned-catch$/)
    const site = verifyNamespaceSourceMapping(sources, entry, paired).sites.find(({ kind }) => kind === 'factory-create')
    assert.deepEqual(site.completion.handler, ['catch-return', 'error', 'transform', ['add', ['read', 'caught'], ['read', 'reply']]])
    const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
    const body = { owner, site: 1, occurrence: 1, fulfilled: mode !== 'fixture', value: mode === 'fixture' ? 7 : 4 }
    const catcher = { owner, site: 2, occurrence: 2, fulfilled: mode !== 'reject', ...(mode !== 'reject' ? { value: 2 } : {}) }
    const fixtureReplies = mode === 'return' ? [body] : [body, catcher]
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: result.completion.site === 2 ? 'catch-await' : 'unknown' }) }, native)
    assert.equal(records[2].after.cells.find(({ id }) => id === exportRead.cell).contents.kind, 'uninitialized')
    if (mode !== 'return') {
      const completion = records[2].after.asyncClosureFrames[0].bodyCompletion
      assert.deepEqual(completion, mode === 'fixture' ? { kind: 'fixture-rejection', site: 1, value: 7 } :
        { kind: 'throw', value: 7, origin: { kind: 'source', site: 1 } })
      const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 3) }
      const forged = structuredClone(witness)
      forged.prefix[2].after.asyncClosureFrames[0].bodyCompletion.value = 8
      assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    } else assert.throws(() => createLinkedModuleStepper(envelope, { exportRead, fixtureReplies: [body, catcher] }), /inactive or stale/)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead, fixtureReplies: [
      { ...body, value: 'invalid' }, ...fixtureReplies.slice(1),
    ] }), /inactive or stale/)
  }
})

test('catch and finally compose with one later site on both protected-body paths', () => {
  const files = new URL('./lexical-callable-fixtures/catch-finally/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  for (const mode of ['return', 'throw', 'fixture', 'catch-reject', 'cleanup-reject', 'override']) {
    const suffix = ['return', 'override'].includes(mode) ? '-' + mode : ''
    const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + (name === 'producer' ? suffix : '') + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(requiredLinkedEnvelopeCapability(envelope), /\+owned-catch\+owned-finally-join$/)
    const source = verifyNamespaceSourceMapping(sources, entry, paired).sites.find(({ kind }) => kind === 'factory-create')
    assert.deepEqual(source.completion.sites, [[1, 'reply'], [2, 'transform'], [3, 'cleanup']])
    const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
    const fixtureReplies = (mode === 'return' ? [1, 3] : [1, 2, 3]).map((site, index) => {
      const fulfilled = !(mode === 'fixture' && site === 1 || ['catch-reject', 'override'].includes(mode) && site === 2 ||
        mode === 'cleanup-reject' && site === 3)
      return { owner, site, occurrence: index + 1, fulfilled,
        ...(fulfilled ? { value: [4, 2, 5][site - 1] } : site === 1 ? { value: 7 } : {}) }
    })
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: result.completion.site === 3 ? 'cleanup-await' : 'catch-await' }) }, native)
    const index = records.findIndex(({ signals }) => signals.some(({ kind }) => kind === 'enter-closure-finally'))
    assert.equal(records[index].after.asyncClosureFrames[0].site, 3)
    assert.equal(records[index].after.asyncClosureFrames[0].occurrence, mode === 'return' ? 2 : 3)
    assert.equal(records[index].after.cells.find(({ id }) => id === exportRead.cell).contents.kind, 'uninitialized')
    assert.equal(records.slice(0, index + 1).some(({ signals }) => signals.some(({ kind }) => kind === 'write-async-closure-result')), false)
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, index + 1) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[index + 1])
    const forged = structuredClone(witness)
    forged.prefix.at(-1).after.asyncClosureFrames[0].site = 2
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead,
      fixtureReplies: [...fixtureReplies.slice(0, -1), { ...fixtureReplies.at(-1), site: 2 }] }), /inactive or stale/)
  }
})

test('inner awaited finally unwinds before the outer catch binds the pending completion', () => {
  const files = new URL('./lexical-callable-fixtures/nested/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  for (const mode of ['return', 'throw', 'body-reject', 'cleanup-reject', 'override', 'catch-reject']) {
    const suffix = ['return', 'override'].includes(mode) ? '-' + mode : ''
    const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + (name === 'producer' ? suffix : '') + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(requiredLinkedEnvelopeCapability(envelope), /\+owned-catch\+nested-handlers$/)
    const source = verifyNamespaceSourceMapping(sources, entry, paired).sites.find(({ kind }) => kind === 'factory-create')
    assert.deepEqual(source.completion.sites, [[1, 'reply'], [2, 'cleanup'], [3, 'recovery']])
    const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
    const fixtureReplies = (suffix ? [1, 2] : [1, 2, 3]).map((site, index) => {
      const fulfilled = !(mode === 'body-reject' && site === 1 || mode === 'cleanup-reject' && site === 2 ||
        mode === 'catch-reject' && site === 3)
      return { owner, site, occurrence: index + 1, fulfilled,
        ...(fulfilled ? { value: [4, 5, 2][site - 1] } : site === 1 ? { value: 13 } : site === 2 ? { value: 11 } : {}) }
    })
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: result.completion.site === 3 ? 'outer-await' : '?' }) }, native)
    assert.deepEqual(records[0].after.asyncClosureFrames[0].handlers, ['outer-catch', 'inner-finally'])
    assert.deepEqual(records[2].after.asyncClosureFrames[0].handlers, ['outer-catch'])
    assert.equal(records[2].after.asyncClosureFrames[0].site, 2)
    const caught = records[4].signals.find(({ kind }) => kind === 'enter-closure-catch')?.caught
    if (suffix) assert.equal(caught, undefined)
    else {
      assert.deepEqual(records[4].after.asyncClosureFrames[0].handlers, [])
      assert.deepEqual(caught, mode === 'cleanup-reject' ? { kind: 'fixture-rejection', site: 2, value: 11 } :
        mode === 'body-reject' ? { kind: 'fixture-rejection', site: 1, value: 13 } :
          { kind: 'throw', value: 7, origin: { kind: 'source', site: 1 } })
      assert.equal(records[4].after.cells.find(({ id }) => id === exportRead.cell).contents.kind, 'uninitialized')
    }
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 3) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[3])
    const forged = structuredClone(witness)
    forged.prefix[2].after.asyncClosureFrames[0].handlers.unshift('inner-finally')
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead,
      fixtureReplies: [fixtureReplies[0], { ...fixtureReplies[1], site: 3 }, ...fixtureReplies.slice(2)] }), /inactive or stale/)
  }
})

test('one checked handler stack unwinds two distinct finally scopes on nested failures', () => {
  const files = new URL('./lexical-callable-fixtures/nested-finally/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  for (const mode of ['throw', 'inner-reject', 'outer-reject', 'both', 'return']) {
    const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + (name === 'producer' && mode === 'return' ? '-return' : '') + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(requiredLinkedEnvelopeCapability(envelope), /\+nested-handlers\+outer-finally$/)
    const source = verifyNamespaceSourceMapping(sources, entry, paired).sites.find(({ kind }) => kind === 'factory-create')
    assert.deepEqual(source.completion.sites, [[1, 'reply'], [2, 'inner'], [3, 'outer']])
    const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
    const fixtureReplies = [1, 2, 3].map(site => {
      const fulfilled = !(['inner-reject', 'both'].includes(mode) && site === 2 ||
        ['outer-reject', 'both'].includes(mode) && site === 3)
      return { owner, occurrence: site, site, fulfilled, value: fulfilled ? [4, 5, 2][site - 1] : site === 2 ? 11 : 13 }
    })
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: result.completion.value }) }, native)
    assert.equal(result.status, mode === 'return' ? 'ok' : mode === 'throw' ? 'SourceThrow' : 'FixtureRejection')
    assert.deepEqual(records[0].after.asyncClosureFrames[0].handlers, ['outer-finally', 'inner-finally'])
    assert.deepEqual(records[2].after.asyncClosureFrames[0].handlers, ['outer-finally'])
    assert.deepEqual(records[4].after.asyncClosureFrames[0].handlers, [])
    assert.equal(records[4].after.cells.find(({ id }) => id === exportRead.cell).contents.kind, 'uninitialized')
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 5) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[5])
    const forged = structuredClone(witness)
    forged.prefix[4].after.asyncClosureFrames[0].handlers.push('inner-finally')
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead,
      fixtureReplies: [fixtureReplies[0], { ...fixtureReplies[1], site: 3 }, fixtureReplies[2]] }), /inactive or stale/)
  }
})

test('pending loop control unwinds an owned cleanup before breaking or activating a fresh iteration', () => {
  const files = new URL('./lexical-callable-fixtures/loop-finally/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  for (const mode of ['break', 'continue', 'body-reject', 'cleanup-reject']) {
    const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + (name === 'producer' && mode === 'continue' ? '-continue' : '') + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(requiredLinkedEnvelopeCapability(envelope), /\+bounded-loop\+loop-finally$/)
    const source = verifyNamespaceSourceMapping(sources, entry, paired).sites.find(({ kind }) => kind === 'factory-create')
    assert.deepEqual(source.captureWrite.sites, [[1, 'reply'], [2, 'cleanup']])
    const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
    const fixtureReplies = [2, 3, 1, 4, 5, 6].slice(0, mode === 'continue' ? 6 : 4).map((value, index) => {
      const fulfilled = !(mode === 'body-reject' && index === 2 || mode === 'cleanup-reject' && index === 3)
      return { owner, occurrence: index + 1, site: index % 2 + 1, fulfilled, ...(fulfilled ? { value } : {}) }
    })
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: result.completion.site === 1 ? 'body' : 'cleanup' }) }, native)
    const pending = records[6].after.asyncClosureFrames[0]
    assert.equal(pending.bodyCompletion.kind, mode === 'body-reject' ? 'fixture-rejection' : mode === 'continue' ? 'continue' : 'break')
    assert.deepEqual([pending.site, pending.occurrence, pending.iteration], [2, 4, 2])
    assert.equal(records[6].after.capturedParameters[0].value, 7)
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 7) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[7])
    const forged = structuredClone(witness)
    forged.prefix[6].after.asyncClosureFrames[0].iteration = 3
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead,
      fixtureReplies: [...fixtureReplies.slice(0, 3), { ...fixtureReplies[3], site: 1 }, ...fixtureReplies.slice(4)] }), /inactive or stale/)
    if (mode !== 'continue') assert.throws(() => createLinkedModuleStepper(envelope, { exportRead,
      fixtureReplies: [...fixtureReplies, { owner, occurrence: 5, site: 1, fulfilled: true, value: 5 }] }), /inactive or stale/)
  }
})

test('same checked graph composes loop backedge, guarded continue and an ordered conditional update', () => {
  const files = new URL('./lexical-callable-fixtures/normalized/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  const delta = envelope.modules.find(({ url }) => url === owner)
    .steps.find(([, , op]) => op?.[0] === 'factory-create')[2][2]
  const graph = closureControlGraph(delta)
  assert.deepEqual({ version: graph.version, entry: graph.entry, budget: graph.budget,
    sites: graph.sites.map(({ id, yes, no }) => [id, yes.target, no.target]) },
    { version: 1, entry: 1, budget: 3, sites: [[1, 1, 1]] })
  const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
  const fixtureReplies = [2, 1, 5].map((value, index) => ({ owner, site: 1, occurrence: index + 1, fulfilled: true, value }))
  const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), 'continue'],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, value]) => value), latest: result.output.value },
    { trace: native.trace, latest: native.latest })
  assert.equal(result.output.value, 19)
  assert.deepEqual(records.flatMap(({ signals }) => signals.filter(({ kind }) => kind === 'closure-loop-control'))
    .map(({ action, before, after }) => [action, before, after]),
  [['set', 3, 7], ['continue', 7, 7], ['set', 7, 12]])
  const prefix = records.slice(0, 5)
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope, prefix }, options).next, records[5])
  assert.throws(() => stepClosureControl(delta, { site: 1, occurrence: 4, argument: 2, local: 12, fulfilled: true, reply: 1 }), /graph step/)
  assert.throws(() => stepClosureControl(delta, { site: 2, occurrence: 1, argument: 2, local: 3, fulfilled: true, reply: 1 }), /graph step/)
})

test('finite graph handles two awaited cleanup returns without bypassing the outer continuation', () => {
  const files = new URL('./lexical-callable-fixtures/handler-composition/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  const delta = envelope.modules.find(({ url }) => url === owner).steps
    .find(([, , op]) => op?.[0] === 'factory-create')[2][2]
  assert.deepEqual(closureContinuationGraph(delta), { version: 1, family: 'nested-handlers', entry: 1, budget: 3,
    maximumHandlerDepth: 2, sites: [{ id: 1, successors: [2] }, { id: 2, successors: [3, null] },
      { id: 3, successors: [null] }] })
  const bad = closureHandlerStack(delta)
  bad.reverse()
  assert.throws(() => stepClosureContinuation(delta, { site: 1, occurrence: 1, argument: 2, local: 3,
    fulfilled: true, reply: 4, stack: bad }), /handler graph state/)
  const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
  for (const mode of ['throw', 'inner-reject', 'outer-reject']) {
    const fixtureReplies = [1, 2, 3].map(site => {
      const fulfilled = !(mode === 'inner-reject' && site === 2 || mode === 'outer-reject' && site === 3)
      return { owner, occurrence: site, site, fulfilled, value: fulfilled ? [4, 5, 2][site - 1] : site === 2 ? 11 : 13 }
    })
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: result.completion.value }) }, native)
    assert.deepEqual(records[4].after.asyncClosureFrames[0].bodyCompletion, mode === 'inner-reject' ?
      { kind: 'fixture-rejection', site: 2, value: 11 } : { kind: 'return', value: 8 })
    assert.equal(result.output?.value, mode === 'outer-reject' ? undefined : 6)
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 5) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[5])
  }
})

test('legacy authored catch routes through the same finite continuation gate as nested cleanup', () => {
  const files = new URL('./lexical-callable-fixtures/legacy-graph/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  const delta = envelope.modules.find(({ url }) => url === owner).steps
    .find(([, , op]) => op?.[0] === 'factory-create')[2][2]
  assert.deepEqual(closureContinuationGraph(delta), { version: 1, family: 'catch-only', entry: 1, budget: 2,
    maximumHandlerDepth: 1, sites: [{ id: 1, successors: [2, null] }, { id: 2, successors: [null] }] })
  const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
  const options = { exportRead, fixtureReplies: [
    { owner, site: 1, occurrence: 1, fulfilled: false, value: 7 },
    { owner, site: 2, occurrence: 2, fulfilled: true, value: 2 },
  ] }
  const result = runLinkedModuleEnvelope(envelope, options)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), 'fixture'],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, value]) => value), latest: result.output.value },
    { trace: native.trace, latest: native.latest })
  assert.equal(result.output.value, 10)
  assert.throws(() => stepClosureContinuation(delta, {
    site: 2, occurrence: 3, argument: 2, local: 3, fulfilled: true, reply: 2,
    caught: { kind: 'fixture-rejection', site: 1, value: 7 },
  }), /graph step/)
})

test('one-shot scalar closure registers a terminal graph step without merging body and caller jobs', () => {
  const files = new URL('./lexical-callable-fixtures/direct-graph/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  for (const fulfilled of [true, false]) {
    const src = { ...sources, [owner]: sources[owner].replace('pause(1)', fulfilled ? 'pause(1)' : 'pause(0)') }
    const { envelope } = compileNamespaceSourceMapping(src, entry)
    const delta = envelope.modules.find(({ url }) => url === owner).steps.find(([, , op]) => op?.[0] === 'factory-create')[2][2]
    assert.deepEqual(closureContinuationGraph(delta), { version: 1, family: 'direct-closure', entry: 1, budget: 1,
      maximumHandlerDepth: 0, sites: [{ id: 1, successors: [null] }] })
    const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
    const machine = createLinkedModuleStepper(envelope, options), start = machine.step(), body = machine.step(), caller = machine.step()
    assert.deepEqual([start.job.kind, body.job.kind, caller.job.kind],
      ['start', 'resume-async-closure', 'resume-async-closure-caller'])
    const effect = stepClosureContinuation(delta, { site: 1, occurrence: 1, argument: 9, captured: 7, fulfilled })
    assert.equal(effect.next, null)
    assert.deepEqual(effect.completion, fulfilled ?
      { kind: 'return', value: 16, write: { before: 7, after: 16 } } : { kind: 'reject' })
    assert.equal(body.after.capturedParameters[0].value, fulfilled ? 16 : 7)
    assert.equal(body.after.cells.find(({ id }) => id === options.exportRead.cell).contents.kind, 'uninitialized')
    const result = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), fulfilled ? 'resolve' : 'reject'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ pending: start.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value),
      trace: result.trace.map(([, value]) => value), ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) }, native)
    assert.throws(() => stepClosureContinuation(delta, { site: 1, occurrence: 2, argument: 9, captured: 7, fulfilled }), /graph step/)
    assert.throws(() => stepClosureContinuation(delta, { site: 1, occurrence: 1, argument: 9, captured: 7, fulfilled, reply: 2 }), /transition input/)
  }
})

test('one graph runs sync and async factory instances without confusing their captures', () => {
  const files = new URL('./lexical-callable-fixtures/mixed-graph/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  for (const fulfilled of [true, false]) {
    const src = { ...sources, [owner]: sources[owner].replace('pause(1)', fulfilled ? 'pause(1)' : 'pause(0)') }
    const { envelope } = compileNamespaceSourceMapping(src, entry)
    const delta = envelope.modules.find(({ url }) => url === owner).steps.find(([, , op]) => op?.[0] === 'factory-create')[2][2]
    assert.deepEqual(closureContinuationGraph(delta), { version: 1, family: 'direct-closure', entry: 1, budget: 1,
      maximumHandlerDepth: 0, sites: [{ id: 1, successors: [null] }] })
    const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
    const machine = createLinkedModuleStepper(envelope, options), start = machine.step(), body = machine.step(), caller = machine.step()
    assert.deepEqual([start.job.kind, body.job.kind, caller.job.kind],
      ['start', 'resume-async-closure', 'resume-async-closure-caller'])
    const effect = stepClosureContinuation(delta, { site: 1, occurrence: 1, argument: 9, captured: 7, fulfilled })
    assert.equal(effect.next, null)
    assert.deepEqual(effect.completion, fulfilled ?
      { kind: 'return', value: 16, write: { before: 7, after: 16 } } : { kind: 'reject' })
    assert.equal(body.after.capturedParameters[0].value, fulfilled ? 16 : 7)
    assert.equal(body.after.cells.find(({ id }) => id === options.exportRead.cell).contents.kind, 'uninitialized')
    const result = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), fulfilled ? 'resolve' : 'reject'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ pending: start.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value),
      trace: result.trace.map(([, value]) => value), ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) }, native)
    assert.deepEqual(native.pending, [4, 3])
    assert.equal(body.after.capturedParameters.length, 1)
  }
})

test('a source wrapper chooses one of two owned mutable closure cells without touching the other', () => {
  const files = new URL('./lexical-callable-fixtures/choice-graph/', import.meta.url)
  for (const [entry, side, observed] of [['entry', 'side', [4, 5, 7, 10]], ['alternate', 'right', [4, 10, 5, 12]]]) {
    const entryId = './' + entry + '.mjs'
    const sources = Object.fromEntries([entry, 'producer', 'barrel', side].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entryId)
    const { envelope } = paired
    const site = verifyNamespaceSourceMapping(sources, entryId, paired).sites.find(({ kind }) => kind === 'closure-choice')
    assert.deepEqual([site.selector, site.threshold, site.whenTrue, site.whenFalse],
      ['./'+side+'.mjs:selector', 5, './'+side+'.mjs:left', './'+side+'.mjs:right'])
    const options = { exportRead: { module: entryId, export: 'latest', type: 'number', cell: entryId + ':latest' } }
    const machine = createLinkedModuleStepper(envelope, options), start = machine.step()
    const pending = start.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value)
    machine.step(); machine.step()
    const result = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), 'resolve', side],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ pending, trace: result.trace.map(([, value]) => value), latest: result.output.value }, native)
    assert.deepEqual(pending, observed)
    const forged = JSON.parse(JSON.stringify(envelope))
    const [_, ownCell, op] = forged.modules.find(({ url }) => url === './' + side + '.mjs').steps.find(([, , op]) => op?.[0] === 'closure-choice')
    op[3] = ownCell
    assert.throws(() => createLinkedModuleStepper(forged, options), /owned initialized scalar/)
  }
})

test('an owned resume allocates and calls a new lexical closure over that invocation reply', () => {
  const files = new URL('./lexical-callable-fixtures/nested-reply/', import.meta.url)
  const entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'left', 'right'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+nested-reply-call\+/)
  const sites = verifyNamespaceSourceMapping(sources, entry, paired).sites.filter(({ kind }) => kind === 'factory-create')
  assert.deepEqual(sites.map(({ captureWrite }) => [captureWrite.nested, captureWrite.captures]), [['read', 'incoming'], ['read', 'incoming']])
  for (const reject of [false, true]) {
    const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' },
      fixtureReplyBatch: [{ owner: './right.mjs', occurrence: 1, fulfilled: !reject, ...(!reject ? { value: 9 } : {}) },
        { owner: './left.mjs', occurrence: 1, fulfilled: true, value: 4 }] }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let rec; (rec = machine.step());) records.push(rec)
    const allocations = records.flatMap(({ job, signals }, i) => signals.filter(({ kind }) => kind === 'allocate-nested-callable').map(s => {
      assert.equal(job.kind, 'resume-async-closure')
      assert.equal(job.url, s.module)
      assert.equal(records[i].after.cells.find(({ id }) => id === entry + ':latest').contents.kind, 'uninitialized')
      return s.module
    }))
    assert.deepEqual(allocations, reject ? ['./left.mjs'] : ['./right.mjs', './left.mjs'])
    const result = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), reject ? 'reject-right' : 'reverse', 'same-turn'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ trace: result.trace.map(([, value]) => value),
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) },
    { trace: native.trace, ...(native.latest !== undefined ? { latest: native.latest } : { reason: native.reason }) })
    assert.deepEqual(records[4].after.capturedParameters.map(({ value }) => value), reject ? [11, 11] : [11, 20])
  }
})

test('a fresh nested callable survives the next owned await without escaping its frame', () => {
  const files = new URL('./lexical-callable-fixtures/retained-reply/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(requiredLinkedEnvelopeCapability(envelope), /\+retained-reply-call$/)
  for (const reject of [false, true]) {
    const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' },
      fixtureReplies: [{ owner, site: 1, occurrence: 1, fulfilled: true, value: 2 },
        { owner, site: 2, occurrence: 2, fulfilled: !reject, ...(!reject ? { value: 1 } : {}) }] }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let rec; (rec = machine.step());) records.push(rec)
    const result = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), reject ? 'reject' : 'fulfill'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ trace: result.trace.map(([, value]) => value),
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) },
    { trace: native.trace, ...(native.latest !== undefined ? { latest: native.latest } : { reason: native.reason }) })
    const parked = records.findIndex(({ signals }) => signals.some(({ kind }) => kind === 'allocate-nested-callable'))
    assert.equal(parked, 2)
    assert.deepEqual(records[parked].after.asyncClosureFrames[0].nested,
      { name: 'read', binding: 'incoming', value: 2, allocatedAt: 1, occurrence: 1 })
    assert.equal(records[parked].after.capturedParameters[0].value, 7)
    const prefix = records.slice(0, parked + 1)
    assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope, prefix }, options).next, records[parked + 1])
    const forged = structuredClone(prefix)
    forged[parked].after.asyncClosureFrames[0].nested.occurrence = 2
    assert.throws(() => replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope, prefix: forged }, options), /prefix mismatch/)
    const terminalBody = records.find(({ job }) => job.kind === 'resume-async-closure' && job.site === 2)
    assert.equal(terminalBody.after.capturedParameters[0].value, reject ? 7 : 10)
    assert.equal(terminalBody.after.asyncClosureFrames[0].nested, undefined)
  }
})

test('bounded recursive calls preserve frames, operand order and fresh arguments', () => {
  const files = new URL('./lexical-callable-fixtures/recursive/', import.meta.url)
  const entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.match(manifest.capability, /\+bounded-recursion\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let rec; (rec = machine.step());) records.push(rec)
  const result = machine.result(), native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ latest: result.output.value, trace: result.trace.map(([, value]) => value) }, native)
  const calls = records.flatMap(({ signals }) => signals.filter(({ kind }) => kind === 'bounded-recursive-call'))
  assert.deepEqual(calls.map(({ closure }) => closure), [entry + ':left', entry + ':right', entry + ':right'])
  assert.deepEqual(calls[0].events, [['enter', 3], ['literal', 3, 3], ['enter', 2], ['literal', 2, 3],
    ['enter', 1], ['literal', 1, 3], ['enter', 0], ['return', 0, 2], ['return', 1, 5], ['return', 2, 8], ['return', 3, 11]])
  assert.deepEqual(calls[1].events, [['enter', 1], ['enter', 0], ['return', 0, 5], ['literal', 1, 2], ['return', 1, 7]])
  for (const [find, replace] of [['left(3)', 'left(4)'], ['left(n - 1)', 'left(n - 0)']]) {
    assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace(find, replace) }, entry), /bounded named recursive call|unit recursive decrease/)
  }
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === entry).steps.find(op => op[1]?.[0] === 'call-recursive')[1][2] = 4
  assert.throws(() => createLinkedModuleStepper(forged, options), /Invalid linked recursive argument/)
})

test('an ordinary source call graph uses ordered operands and returns through the same bounded stack', () => {
  const files = new URL('./lexical-callable-fixtures/ordinary/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.match(manifest.capability, /\+bounded-ordinary-call\+/)
  assert.deepEqual(manifest.sites.filter(s => s.kind === 'ordinary-callable').map(s => s.cell), [entry + ':g', entry + ':f', entry + ':h'])
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  assert.deepEqual(machine.snapshot().cells.map(cell => cell.contents.kind), ['uninitialized', 'uninitialized', 'uninitialized', 'uninitialized'])
  for (let rec; (rec = machine.step());) records.push(rec)
  const result = machine.result(), native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ latest: result.output.value, trace: result.trace.map(([, value]) => value) }, native)
  const calls = records.flatMap(({ signals }) => signals.filter(({ kind }) => kind === 'bounded-ordinary-call'))
  const f = entry + ':f', g = entry + ':g'
  assert.deepEqual(calls[0].events, [['enter', f, 3], ['literal', f, 4], ['argument', g, 5],
    ['enter', g, 5], ['return', g, 10], ['return', f, 14]])
  assert.deepEqual(calls[1].events, [['enter', entry + ':h', 2], ['argument', g, 5], ['enter', g, 5],
    ['return', g, 10], ['literal', entry + ':h', 9], ['return', entry + ':h', 19]])
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === entry).steps.find(op => op[2]?.[0] === 'bounded-ordinary-caller')[2][1] = f
  assert.throws(() => createLinkedModuleStepper(forged, options), /initialized linked ordinary callee/)
})

test('ordinary calls interleave scalar observations in native argument and operand order', () => {
  const files = new URL('./lexical-callable-fixtures/effect-call/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.match(manifest.capability, /\+call-observations\+bounded-ordinary-call\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  assert(machine.snapshot().cells.every(({ contents }) => contents.kind === 'uninitialized'))
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result(), native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ latest: result.output.value, trace: result.trace.map(([, value]) => value) }, native)
  assert.deepEqual(native.trace, [9, 40, 50, 5, 14, 60, 5, 70, 19, 40, 50, 4])
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === entry).steps.find(op => op[2]?.[0] === 'bounded-ordinary-caller')[2][5] = 'effect'
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    [entry]: sources[entry].replace('observe(50)', 'other(50)') }, entry), /scalar observation sequence/)
})

test('ordinary modules execute a validated shared-leaf call DAG with at most four frames', () => {
  const files = new URL('./lexical-callable-fixtures/call-dag/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.match(manifest.capability, /\+bounded-ordinary-dag\+call-observations\+bounded-ordinary-call\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result(), native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ latest: result.output.value, trace: result.trace.map(([, value]) => value) }, native)
  assert.deepEqual(native.trace, [9, 80, 40, 50, 60, 7, 70, 90, 27, 60, 3, 70, 17, 40, 50, 60, 7, 70])
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls[0].events.filter(([kind]) => kind === 'enter').map(([, id]) => id),
    ['top', 'f', 'g', 'leaf'].map(n => entry + ':' + n))
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('observe(top(1))',
    'const extra = (n) => 3 + top(n + 1)\nobserve(extra(1))') }, entry), /callee within depth 4/)
  const forged = structuredClone(envelope)
  const steps = forged.modules.find(({ url }) => url === entry).steps
  steps.find(op => op[1] === entry + ':g')[2][1] = entry + ':top'
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked ordinary callee within depth 4/)
})

test('ordinary paired calls finish the left operand before starting the right and combine the returned values', () => {
  const files = new URL('./lexical-callable-fixtures/paired-calls/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.match(manifest.capability, /\+bounded-paired-calls\+bounded-ordinary-dag\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result(), native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ latest: result.output.value, trace: result.trace.map(([, value]) => value) }, native)
  assert.deepEqual(native.trace, [9, 5, 4, 23, 2, 1, 3, 2, 36, 3, 2, 4, 3])
  const [first, second] = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(first.events.filter(([kind]) => ['enter', 'return'].includes(kind))
    .map(([kind, id, value]) => [kind, id.split(':')[1], value]),
  [['enter', 'f', 3], ['enter', 'g', 5], ['return', 'g', 10], ['enter', 'h', 4], ['return', 'h', 13], ['return', 'f', 23]])
  assert.equal(second.events.filter(([kind, id]) => kind === 'enter' && id === entry + ':f').length, 2)
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][3] = entry + ':pair'
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked ordinary callee within depth 4/)
})

test('a typed call conditional validates both arms and evaluates only the selected branch', () => {
  const files = new URL('./lexical-callable-fixtures/conditional-call/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-call-choice\+bounded-paired-calls\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result(), native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ latest: result.output.value, trace: result.trace.map(([, value]) => value) }, native)
  assert.deepEqual(native.trace, [9, 4, 9, 8, 10, 32, 3])
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.filter(([kind]) => kind === 'enter').map(([, id]) => id.split(':')[1])),
    [['f', 'g'], ['f', 'both', 'g', 'h'], ['f', 'g']])
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][4] = entry + ':f'
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked ordinary callee within depth 4/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    [entry]: sources[entry].replace('both(n + 1)', 'ambient(n + 1)') }, entry), /ordinary callee within depth 4/)
})

test('one typed expression evaluator composes paired calls and a call-valued argument inside lazy branches', () => {
  const files = new URL('./lexical-callable-fixtures/expression-call/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-expression-tree\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result(), native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ latest: result.output.value, trace: result.trace.map(([, value]) => value) }, native)
  assert.deepEqual(native.trace, [9, 3, 2, 19, 4, 13, 18, 2, 1])
  const [pairedCalls, nested] = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(pairedCalls.events.filter(([kind]) => kind === 'argument').map(([, id, value]) => [id, value]),
    [[entry + ':g', 3], [entry + ':h', 2]])
  assert.deepEqual(nested.events.filter(([kind]) => kind === 'argument').map(([, id, value]) => [id, value]),
    [[entry + ':h', 4], [entry + ':g', 13]])
  const forged = structuredClone(envelope)
  const body = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
  body[3][2] = ['less', ['argument'], ['number', 4]]
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked defining callable declaration/)
})

test('typed lexical local initializes once, feeds a later call, and remains readable at return', () => {
  const files = new URL('./lexical-callable-fixtures/local-call/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-lexical-binding\+bounded-expression-tree\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  const result = machine.result()
  assert.deepEqual({ latest: result.output.value, trace: result.trace.map(([, value]) => value) }, native)
  assert.deepEqual(native.trace, [9, 2, 14, 30, 3, 16, 33, 1, 12])
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls[0].events.filter(([kind]) => ['argument', 'initialize-local'].includes(kind))
    .map(([kind, id, value, n]) => [kind, id.split(':')[1], value, n]),
    [['argument', 'g', 2, undefined], ['initialize-local', 'f', 'value', 7],
      ['argument', 'h', 14, undefined], ['initialize-local', 'f', 'next', 23]])
  for (const replacement of ['g(value + 1)', 'g(next + 1)'])
    assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('g(n + 1)', replacement) }, entry), /Local used before initialization/)
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1][2] = ['local', 'value']
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked defining callable declaration/)
})

test('a bounded let assignment evaluates its effectful RHS before the write and the alias reads the new value', () => {
  const files = new URL('./lexical-callable-fixtures/local-set/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-local-write\+bounded-lexical-binding\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  const result = machine.result()
  assert.deepEqual({ latest: result.output.value, trace: result.trace.map(([, value]) => value) }, native)
  assert.deepEqual(native.trace, [9, 2, 3, 32, 3, 4, 34, 1, 2])
  const [call] = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(call.events.filter(([kind]) => ['observe', 'set-local', 'initialize-local'].includes(kind))
    .map(([kind, id, ...rest]) => [kind, id.split(':')[1], ...rest]),
  [['observe', 'g', 2], ['initialize-local', 'f', 'value', 7], ['observe', 'h', 3],
    ['set-local', 'f', 'value', 7, 16], ['initialize-local', 'f', 'alias', 16]])
  for (const [from, to, error] of [['let value', 'const value', /assignable let/],
    ['g(n + 1)', 'g(value + 1)', /before initialization/],
    ['4 + h(n + 2)', 'value + h(n + 2)', /Self-read outside/]]) {
    assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace(from, to) }, entry), error)
  }
  const forged = structuredClone(envelope)
  const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
  tree[0] = 'let'
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked defining callable declaration/)
})

test('lexical shadow uses a distinct block cell and restores the outer cell after the block', () => {
  const files = new URL('./lexical-callable-fixtures/local-shadow/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-lexical-shadow\+bounded-lexical-binding\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const native = (mode) => JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), mode], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  const result = machine.result()
  assert.deepEqual({ latest: result.output.value, trace: result.trace.map(([, value]) => value) }, native('ok'))
  assert.deepEqual(native('ok').trace, [9, 2, 3, 13, 7, 16, 3, 4, 14, 8, 17, 1, 2, 12, 6])
  const [call] = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(call.events.filter(([kind]) => kind === 'initialize-local').map(([,,name, value]) => [name, value]),
    [['value', 7], ['value', 12]])
  assert.deepEqual(native('tdz'), { error: 'ReferenceError', trace: [9, 2] })
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: readFileSync(new URL('tdz.mjs', files), 'utf8') }, entry),
    /Shadowed local used before initialization/)
  const forged = structuredClone(envelope)
  const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
  tree[3][1][2] = ['local', 'value']
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked defining callable declaration/)
})

test('a caught lexical TDZ aborts before callee entry while preserving prior observations and outer binding', () => {
  const files = new URL('./lexical-callable-fixtures/caught-tdz/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-caught-tdz\+bounded-lexical-shadow\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ latest: result.output.value, trace: result.trace.map(([, value]) => value) }, native)
  assert.deepEqual(native.trace, [9, 2, 70, 7, 16, 3, 70, 8, 17, 1, 70, 6])
  const [call] = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(call.events.filter(([kind]) => kind === 'argument' || kind.includes('reference-error')),
    [['argument', entry + ':g', 2], ['throw-reference-error', entry + ':f', 'value'],
      ['catch-reference-error', entry + ':f'], ['argument', entry + ':h', 7]])
  const forged = structuredClone(envelope)
  const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
  tree[3][1][1][2][2][1][1] = 'absent'
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked defining callable declaration/)
})

test('a caught const assignment evaluates the RHS call before TypeError, then reads the same immutable value', () => {
  const files = new URL('./lexical-callable-fixtures/caught-const/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-caught-const-write\+bounded-lexical-binding\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ latest: result.output.value, trace: result.trace.map(([, value]) => value) }, native)
  assert.deepEqual(native.trace, [9, 2, 3, 80, 7, 16, 3, 4, 80, 8, 17, 1, 2, 80, 6])
  const [call] = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(call.events.filter(([kind]) => kind === 'observe' || kind.includes('type-error')),
    [['observe', entry + ':g', 2], ['observe', entry + ':h', 3], ['throw-type-error', entry + ':f', 'value', 12],
      ['catch-type-error', entry + ':f'], ['observe', entry + ':f', 80], ['observe', entry + ':h', 7]])
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1][0] = 'let-mutable'
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('const value', 'let value') }, entry),
    /initialized const/)
})

test('bounded source throw carries the exact evaluated number into a separately scoped catch return', () => {
  const files = new URL('./lexical-callable-fixtures/caught-number/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-caught-number\+bounded-lexical-binding\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ latest: result.output.value, trace: result.trace.map(([, value]) => value) }, native)
  assert.deepEqual(native.trace, [9, 2, 9, 19, 24, 3, 10, 20, 25, 1, 8, 18])
  const [call] = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(call.events.filter(([kind]) => ['observe', 'throw-number', 'catch-number'].includes(kind)),
    [['observe', entry + ':g', 2], ['observe', entry + ':h', 9], ['throw-number', entry + ':f', 18],
      ['catch-number', entry + ':f', 'reason', 18], ['observe', entry + ':g', 19]])
  const forged = structuredClone(envelope)
  const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
  tree[3][2][1] = ['local', 'reason']
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('catch (reason)', 'catch (value)') }, entry),
    /numeric throw and scoped catch return/)
})

test('numeric throws unwind normally entered function frames and skip the caller right operand', () => {
  const files = new URL('./lexical-callable-fixtures/unwind-number/', import.meta.url)
  const native = mode => JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), mode], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  for (const mode of ['entry', 'uncaught']) {
    const entry = './' + mode + '.mjs'
    const sources = Object.fromEntries([mode, 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-call-unwind\+/)
    const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), trace = result.trace.map(([, value]) => value)
    const signals = records.flatMap(r => r.signals)
    if (mode === 'uncaught') {
      assert.equal(result.status, 'SourceThrow')
      assert.equal(result.output, undefined)
      const completion = signals.find(s => s.kind === 'uncaught-synchronous-throw').completion
      assert.deepEqual({ trace, error: completion.value }, native(mode))
      assert.deepEqual(trace, [9, 6])
      continue
    }
    assert.deepEqual({ latest: result.output.value, trace }, native(mode))
    assert.deepEqual(trace, [9, 2, 14, 24, 29, 3, 15, 25, 30, 1, 13, 23])
    const [call] = signals.filter(s => s.kind === 'bounded-ordinary-call')
    assert.deepEqual(call.events.filter(([op]) => ['throw-number', 'unwind-call-frame', 'catch-number'].includes(op)),
      [['throw-number', entry + ':fail', 23], ['unwind-call-frame', entry + ':fail', 23],
        ['unwind-call-frame', entry + ':middle', 23], ['catch-number', entry + ':f', 'reason', 23]])
    assert.equal(call.events.some(([op, , value]) => op === 'observe' && value === 31), false)
    const forged = structuredClone(envelope)
    const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
    tree[3][2][2][1] = entry + ':f'
    assert.throws(() => createLinkedModuleStepper(forged, options), /linked ordinary callee within depth 4/)
  }
})

test('synchronous finally preserves executed effects and replaces a pending return or throw', () => {
  const files = new URL('./lexical-callable-fixtures/sync-finally/', import.meta.url)
  const native = mode => JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), mode], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  for (const mode of ['entry', 'uncaught']) {
    const entry = './' + mode + '.mjs'
    const sources = Object.fromEntries([mode, 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-sync-finally\+/)
    const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), trace = result.trace.map(([, value]) => value)
    const signals = records.flatMap(r => r.signals)
    if (mode === 'uncaught') {
      assert.equal(result.status, 'SourceThrow')
      assert.equal(result.output, undefined)
      assert.deepEqual({ trace, error: signals.find(s => s.kind === 'uncaught-synchronous-throw').completion.value }, native(mode))
      assert.deepEqual(trace, [9, 2, 9, 13])
      continue
    }
    assert.deepEqual({ latest: result.output.value, trace }, native(mode))
    assert.deepEqual(trace, [9, 2, 9, 10, 15, 3, 13, 11, 16, 1, 11, 9])
    const [normal, abrupt] = signals.filter(s => s.kind === 'bounded-ordinary-call')
    assert.deepEqual(normal.events.filter(([tag]) => tag.includes('finally')),
      [['enter-finally', entry + ':f', { kind: 'return', value: 18 }], ['return-finally', entry + ':f', 15]])
    assert.deepEqual(abrupt.events.filter(([tag]) => tag.includes('finally')),
      [['enter-finally', entry + ':x', { kind: 'throw', reason: 'number', value: 22 }], ['return-finally', entry + ':x', 16]])
    const forged = structuredClone(envelope)
    const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
    tree[3][2] = ['less', ['argument'], ['number', 1]]
    assert.throws(() => createLinkedModuleStepper(forged, options), /linked defining callable declaration/)
  }
})

test('normal synchronous cleanup preserves the shared pending return or numeric throw', () => {
  const files = new URL('./lexical-callable-fixtures/normal-finally/', import.meta.url)
  for (const mode of ['entry', 'uncaught']) {
    const entry = './' + mode + '.mjs'
    const sources = Object.fromEntries([mode, 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-normal-finally\+bounded-sync-finally\+/)
    const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), trace = result.trace.map(([, value]) => value)
    const signals = records.flatMap(r => r.signals)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const calls = signals.filter(s => s.kind === 'bounded-ordinary-call')
    assert.deepEqual(calls[0].events.filter(([tag]) => tag.includes('finally')),
      [['enter-finally', entry + ':f', { kind: 'return', value: 18 }], ['normal-finally', entry + ':f']])
    if (mode === 'uncaught') {
      assert.equal(result.status, 'SourceThrow')
      assert.equal(result.output, undefined)
      const completion = signals.find(s => s.kind === 'uncaught-synchronous-throw').completion
      assert.deepEqual({ trace, error: completion.value }, native)
      assert.deepEqual(calls[1].events.filter(([tag]) => tag.includes('finally')),
        [['enter-finally', entry + ':x', completion], ['normal-finally', entry + ':x']])
      assert.deepEqual(trace, [9, 2, 9, 10, 18, 1, 11, 9])
    } else {
      assert.deepEqual({ trace, latest: result.output.value }, native)
      assert.equal(result.output.value, 17)
    }
  }
})

test('source rethrow creates a new origin while normal outer finally preserves the numeric payload', () => {
  const files = new URL('./lexical-callable-fixtures/sync-rethrow/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-source-rethrow\+bounded-normal-finally\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result(), trace = result.trace.map(([, value]) => value), signals = records.flatMap(r => r.signals)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files))], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  const completion = signals.find(s => s.kind === 'uncaught-synchronous-throw').completion
  assert.deepEqual({ trace, error: completion.value }, native)
  assert.equal(result.status, 'SourceThrow')
  assert.equal(result.output, undefined)
  assert.deepEqual(trace, [9, 2, 9, 10])
  assert.deepEqual(completion.origin, { kind: 'source', site: 2 })
  const call = signals.find(s => s.kind === 'bounded-ordinary-call')
  assert.deepEqual(call.events.filter(([op]) => ['throw-number', 'catch-number', 'enter-finally', 'normal-finally'].includes(op)),
    [['throw-number', entry + ':f', 18, { kind: 'source', site: 1 }], ['catch-number', entry + ':f', 'reason', 18],
      ['throw-number', entry + ':f', 18, { kind: 'source', site: 2 }],
      ['enter-finally', entry + ':f', completion], ['normal-finally', entry + ':f']])
  const forged = structuredClone(envelope)
  const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
  tree[3][1][3][1] = 1
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked defining callable declaration/)
})

test('a two-scalar frame receives both arguments left to right and never enters after an argument throws', () => {
  const files = new URL('./lexical-callable-fixtures/tuple-call/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-tuple-call\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result(), trace = result.trace.map(([, value]) => value), signals = records.flatMap(r => r.signals)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace, latest: result.output.value }, native)
  assert.deepEqual(trace, [9, 3, 4, 21, 22, 8, 14, 23, 3, 9, 15, 24, 2, 3, 19])
  const [success, failedFirst, failedSecond] = signals.filter(s => s.kind === 'bounded-ordinary-call')
  assert.deepEqual(success.events.filter(([kind]) => kind === 'argument' || kind === 'argument-tuple'),
    [['argument', entry + ':g', 3], ['argument', entry + ':h', 4], ['argument-tuple', entry + ':pair', [8, 13]]])
  assert.deepEqual(failedFirst.events.filter(([kind]) => kind === 'enter').map(([, id]) => id.split(':')[1]),
    ['first', 'fail', 'g', 'h'])
  assert.deepEqual(failedSecond.events.filter(([kind]) => kind === 'enter').map(([, id]) => id.split(':')[1]),
    ['second', 'g', 'fail', 'g', 'h'])
  const forged = structuredClone(envelope)
  const f = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
  f[3][1] = entry + ':g'
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked ordinary callee within depth 4/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    [entry]: sources[entry].replace('pair(g(value + 1), h(value + 2))', 'pair(g(value + 1))') }, entry), /ordinary callee within depth 4/)
})

test('the tuple frame defaults an omitted or void-zero second argument, never a supplied zero', () => {
  const files = new URL('./lexical-callable-fixtures/tuple-default/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-parameter-default\+bounded-tuple-call\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result(), trace = result.trace.map(([, value]) => value)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace, latest: result.output.value }, native)
  assert.deepEqual(trace, [9, 3, 11, 19, 3, 0, 0, 8, 4, 12, 21, 2, 0, 0])
  const [missing, given, undef] = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  const stream = call => call.events.filter(([kind]) => kind === 'argument-tuple' || kind === 'default-parameter')
  assert.deepEqual(stream(missing), [['argument-tuple', entry + ':pair', [8]], ['default-parameter', entry + ':pair', 1, 11]])
  assert.deepEqual(stream(given), [['argument-tuple', entry + ':pair', [8, 0]]])
  assert.deepEqual(stream(undef), [['argument-tuple', entry + ':pair', [9]], ['default-parameter', entry + ':pair', 1, 12]])
  const forged = structuredClone(envelope)
  const descriptor = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':pair')[2]
  descriptor[3][1] = ['parameter', 1]
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked defining callable declaration/)
  const missingDefault = structuredClone(envelope)
  missingDefault.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':pair')[2].pop()
  assert.throws(() => createLinkedModuleStepper(missingDefault, options), /linked ordinary callee within depth 4/)
})

test('first parameter initialization cannot read a later binding, even with its argument already evaluated', () => {
  const files = new URL('./lexical-callable-fixtures/parameter-tdz/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-parameter-tdz\+bounded-parameter-default\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result(), trace = result.trace.map(([, value]) => value)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace, latest: result.output.value }, native)
  assert.deepEqual(trace, [9, 32, 37, 3, 11, 11, 12, 42, 47, 2, 10])
  const [missing, supplied, hole] = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  const scope = events => events.filter(([kind]) => kind === 'argument-tuple' || kind.includes('parameter'))
  assert.deepEqual(scope(missing.events), [['argument-tuple', entry + ':pair', []],
    ['throw-parameter-reference-error', entry + ':pair', 1], ['catch-parameter-reference-error', entry + ':missing', 1]])
  assert.deepEqual(scope(supplied.events), [['argument-tuple', entry + ':pair', [8]], ['default-parameter', entry + ':pair', 1, 3]])
  assert.deepEqual(scope(hole.events), [['argument-tuple', entry + ':pair', [null, 17]],
    ['throw-parameter-reference-error', entry + ':pair', 1], ['catch-parameter-reference-error', entry + ':hole', 1]])
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':pair')[2].pop()
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked ordinary callee within depth 4/)
})

test('nullable scalar parameters preserve null, false and zero without invoking the Boolean default', () => {
  const files = new URL('./lexical-callable-fixtures/nullable-default/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-nullable-default\+bounded-parameter-default\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result(), trace = result.trace.map(([, value]) => value)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace, latest: result.output.value }, native)
  assert.deepEqual(trace, [9, 2, 37, 2, 17, 2, 27, 2, 47, 1])
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.find(([op]) => op === 'argument-tuple')[2]), [[7], [7, null], [7, false], [7, 0], [6]])
  assert.deepEqual(calls.map(c => c.events.filter(([op]) => op === 'default-parameter').map(([, , , value]) => value)),
    [[true], [], [], [], [true]])
  const forged = structuredClone(envelope)
  const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':nil')[2][1]
  tree[3][1] = entry + ':guard'
  assert.throws(() => createLinkedModuleStepper(forged, options), /linked ordinary callee within depth 4/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    [entry]: sources[entry].replace('b === null ? a + 10 : b === false ? a + 20 : b === true ? a + 30 : a + 40', 'a + b') }, entry),
  /bounded tuple callable/)
})

test('ordinary scalar functions return actual Boolean and null values through typed ESM exports', () => {
  const files = new URL('./lexical-callable-fixtures/scalar-result/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.match(manifest.capability, /\+bounded-typed-result\+/)
  assert.deepEqual(manifest.sites.filter(site => site.kind === 'callable-call').map(site => site.result),
    ['boolean', 'boolean', 'null', 'null', 'boolean'])
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  for (const [key, type] of [['latest', 'null'], ['eligible', 'boolean']]) {
    const options = { exportRead: { module: entry, export: key, type, cell: entry + ':' + key } }
    const machine = createLinkedModuleStepper(envelope, options), steps = []
    for (let r; (r = machine.step());) steps.push(r)
    const result = machine.result()
    assert.deepEqual(result.trace.map(([, value]) => value), native.trace)
    assert.equal(result.output.value, native[key])
    assert.deepEqual(steps.at(-1).after.cells.find(c => c.id === options.exportRead.cell).contents, { kind: type, value: native[key] })
  }
  assert.deepEqual(native, { trace: [9, true, false, null], latest: null, eligible: false })
  const numericUse = sources[entry].replace('observe(decide(1))',
    'const invalid = (n) => { const x = decide(n + 1); return x + 1 }; observe(invalid(0))')
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: numericUse }, entry), /typed bounded local expression/)
  const forged = structuredClone(envelope)
  const body = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':decide')[2]
  body[2] = 'null-result'
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
})

test('typed ordinary caller consumes null and Boolean results with strict comparisons, never coercion', () => {
  const files = new URL('./lexical-callable-fixtures/typed-caller/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-typed-call\+bounded-typed-result\+/)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  for (const [key, type] of [['latest', 'null'], ['eligible', 'boolean']]) {
    const options = { exportRead: { module: entry, export: key, type, cell: entry + ':' + key } }
    const machine = createLinkedModuleStepper(envelope, options), steps = []
    for (let r; (r = machine.step());) steps.push(r)
    const result = machine.result()
    assert.deepEqual(result.trace.map(([, value]) => value), native.trace)
    assert.equal(result.output.value, native[key])
    const [first] = steps.flatMap(step => step.signals.filter(s => s.kind === 'bounded-ordinary-call'))
    assert.deepEqual(first.events.filter(([kind]) => kind === 'return'),
      [['return', entry + ':absent', null], ['return', entry + ':decide', true], ['return', entry + ':combined', false]])
  }
  assert.deepEqual(native, { trace: [9, 4, 1, false, 5, 2, true, 0, 5, 2], latest: null, eligible: true })
  const forged = structuredClone(envelope)
  const f = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':combined')[2][1]
  f[1][1][1] = entry + ':decide'
  assert.throws(() => createLinkedModuleStepper(forged), /linked ordinary callee within depth 4/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    [entry]: sources[entry].replace('absent(n + 3) === null', 'decide(n + 3) === null') }, entry), /typed Boolean or null result/)
})

test('a string callable and its strict typed consumer preserve exact well-formed UTF-16 values', () => {
  const files = new URL('./lexical-callable-fixtures/string-result/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.match(manifest.capability, /\+bounded-string-result\+bounded-typed-call\+bounded-typed-result\+/)
  assert.deepEqual(manifest.sites.filter(s => s.kind === 'callable-call').map(s => s.result),
    ['string', 'string', 'boolean', 'boolean', 'string', 'boolean'])
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  for (const [key, type] of [['latest', 'string'], ['eligible', 'boolean']]) {
    const options = { exportRead: { module: entry, export: key, type, cell: entry + ':' + key } }
    const machine = createLinkedModuleStepper(envelope, options), steps = []
    for (let r; (r = machine.step());) steps.push(r)
    const result = machine.result()
    assert.deepEqual(result.trace.map(([, value]) => value), native.trace)
    assert.equal(result.output.value, native[key])
    assert.deepEqual(steps.at(-1).after.cells.find(c => c.id === options.exportRead.cell).contents, { kind: type, value: native[key] })
  }
  assert.deepEqual(native, {
    trace: [9, 1, 'e\u0301😀', 2, 'é😀', 1, true, 2, false, 2, 1], latest: 'é😀', eligible: true,
  })
  for (const invalid of ['\uD800', '\uDC00', 'x'.repeat(65)]) {
    const forged = structuredClone(envelope)
    const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':word')[2][1]
    tree[2][2][1] = invalid
    assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  }
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    [entry]: sources[entry].replace("'\\u00e9😀'", "'\\uD800'") }, entry), /Invalid bounded scalar string/)
})

test('ready undefined result survives portable data distinctly from an absent or uninitialized ESM cell', () => {
  const files = new URL('./lexical-callable-fixtures/undefined-result/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.match(manifest.capability, /\+bounded-undefined-result\+bounded-typed-call\+bounded-typed-result\+/)
  assert.deepEqual(manifest.sites.filter(s => s.kind === 'callable-call').map(s => s.result),
    ['undefined', 'undefined', 'boolean', 'undefined', 'boolean'])
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  const tag = { kind: 'undefined' }
  assert.deepEqual(native, { trace: [9, 1, tag, tag, 2, true, 0, 3], latest: tag, eligible: true, has: true })
  for (const [key, type] of [['latest', 'undefined'], ['eligible', 'boolean']]) {
    const options = { exportRead: { module: entry, export: key, type, cell: entry + ':' + key } }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    assert.deepEqual(machine.snapshot().cells.find(c => c.id === options.exportRead.cell).contents, { kind: 'uninitialized' })
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), roundTrip = JSON.parse(JSON.stringify(result))
    assert.deepEqual(roundTrip.trace.map(([, value]) => value), native.trace)
    assert.deepEqual(roundTrip.output.value, native[key])
    assert.deepEqual(records.at(-1).after.cells.find(c => c.id === options.exportRead.cell).contents,
      type === 'undefined' ? tag : { kind: type, value: native[key] })
    const replay = replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
      prefix: JSON.parse(JSON.stringify(records)) }, options)
    assert.equal(replay.next, null)
    assert.deepEqual(replay.result, result)
  }
  assert.throws(() => createLinkedModuleStepper(envelope, { exportRead: { module: entry, export: 'missing', type: 'undefined', cell: entry + ':missing' } }),
    /Export missing/)
  const wrongPort = createLinkedModuleStepper(envelope, { exportRead: { module: entry, export: 'latest', type: 'boolean', cell: entry + ':latest' } })
  while (wrongPort.step()) {}
  assert.throws(() => wrongPort.result(), /Export read scalar type mismatch/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace("import './side.mjs'", "import './side.mjs'\nconst undefined = 4") }, entry),
    /unshadowed undefined/)
})

test('bounded BigInt returns exact decimal data and strict comparisons survive replay and Cap’n Web', async () => {
  const files = new URL('./lexical-callable-fixtures/bigint-result/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.match(manifest.capability, /\+bounded-bigint-result\+bounded-typed-call\+bounded-typed-result\+/)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  const lower = { kind: 'bigint', value: '9007199254740992' }, higher = { kind: 'bigint', value: '9007199254740993' }
  assert.deepEqual(native, { trace: [9, 1, lower, 2, higher, 1, true, 2, false, 2, 1], latest: higher, eligible: true })
  const options = { exportRead: { module: entry, export: 'latest', type: 'bigint', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  assert.deepEqual(result.trace.map(([, v]) => v), native.trace)
  assert.deepEqual(result.output.value, native.latest)
  assert.deepEqual(records.at(-1).after.cells.find(c => c.id === options.exportRead.cell).contents, higher)
  const prefix = JSON.parse(JSON.stringify(records))
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope, prefix }, options).result, result)

  const saved = globalThis.fetch, url = 'https://fixture.invalid/bigint-result'
  class Endpoint extends RpcTarget {
    capabilities() { return [manifest.capability] }
    run(plan, descriptor) {
      assert.equal(requiredLinkedEnvelopeCapability(plan), manifest.capability)
      return runLinkedModuleEnvelope(plan, descriptor)
    }
  }
  const endpoint = new Endpoint()
  globalThis.fetch = (input, init) => {
    assert.equal(String(input), url)
    return newHttpBatchRpcResponse(new Request(input, init), endpoint)
  }
  try {
    const rpc = RPC(http(url))
    assert.deepEqual(await rpc.capabilities(), [manifest.capability])
    assert.deepEqual(await rpc.run(envelope, options), result)
  } finally { globalThis.fetch = saved }
  for (const invalid of [9007199254740992, '09007199254740992', '1\n', '9'.repeat(25)]) {
    const forged = structuredClone(envelope)
    const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':exact')[2][1]
    tree[2][2][1] = invalid
    assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  }
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    [entry]: sources[entry].replace('9007199254740992n :', '9007199254740992n + 1n :') }, entry), /typed observable/)
})

test('a lexical rest count distinguishes missing actuals and explicit undefined while retaining ordered effects', () => {
  const files = new URL('./lexical-callable-fixtures/rest-count/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-rest-count\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native.trace, [9, 2, 0, 7, 2, 1, 8, 2, 3, 2, 9, 1, 2, 2])
  const tag = { kind: 'undefined' }
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.find(([op]) => op === 'argument-rest')[2]),
    [[7], [7, tag], [7, tag, 8], [6, tag, 7]])
  const prefix = JSON.parse(JSON.stringify(records))
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope, prefix }, options).result, result)
  const forged = structuredClone(envelope)
  const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':both')[2][1]
  tree[3][1] = entry + ':g'
  assert.throws(() => createLinkedModuleStepper(forged), /linked ordinary callee within depth 4/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    [entry]: sources[entry].replace('void 0, g(x + 1)', 'void 0, g(x + 1), 0') }, entry), /one to three bounded rest actuals/)
})

test('indexed rest read equates omission and undefined, but own-slot presence distinguishes them', () => {
  const files = new URL('./lexical-callable-fixtures/rest-index/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  const manifest = verifyNamespaceSourceMapping(sources, entry, paired)
  assert.match(manifest.capability, /\+bounded-rest-index\+bounded-rest-count\+bounded-typed-result\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'boolean', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native.trace, [9, 2, true, 3, true, 4, false, 5, false, 6])
  assert.deepEqual(records.at(-1).after.cells.find(c => c.id === options.exportRead.cell).contents, { kind: 'boolean', value: true })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.find(([op]) => op === 'argument-rest')[2]),
    [[2], [3, { kind: 'undefined' }], [4, 0], [5], [6, { kind: 'undefined' }]])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const forged = structuredClone(envelope)
  const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':read')[2][1]
  tree[2][1][1] = 2
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    [entry]: sources[entry].replace('0 in rest', '2 in rest') }, entry), /bounded expression tree/)
})

test('strict named function arguments retain original actuals across parameter mutation', () => {
  const files = new URL('./lexical-callable-fixtures/strict-arguments/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-strict-arguments\+bounded-rest-count\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 2, 13, 2, 114, 2, 214, 1], latest: 113 })
  const [call] = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(call.events.filter(([tag]) => ['argument-rest', 'set-parameter', 'observe'].includes(tag)),
    [['argument-rest', entry + ':inspect', [2]], ['set-parameter', entry + ':inspect', 0, 2, 12],
      ['observe', entry + ':inspect', 2]])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':inspect')[2][2] = 'rest-count'
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('function inspect(n)', '(n) =>') }, entry),
    /bounded observable leaf/)
})

test('an owned rest spread forwards only present raw actuals after evaluating its fixed expression', () => {
  const files = new URL('./lexical-callable-fixtures/rest-spread/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-rest-spread\+bounded-rest-index\+bounded-rest-count\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 3, 8, 8, 3, 8, 109, 4, 3, 8, 110, 3, 2, 7], latest: 109 })
  const tag = { kind: 'undefined' }
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.find(([op]) => op === 'argument-spread-rest')[2]),
    [[8], [8, tag], [8, tag, 9], [7, tag, 8]])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':relay')[2][1][1] = entry + ':g'
  assert.throws(() => createLinkedModuleStepper(forged), /linked ordinary callee within depth 4/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('g(n + 1), ...rest)', 'g(n + 1), ...n)') }, entry),
    /own lexical rest spread/)
})

test('strict arguments retain explicit undefined even when the formal uses an earlier-parameter default', () => {
  const files = new URL('./lexical-callable-fixtures/strict-default-arguments/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-strict-default-arguments\+bounded-parameter-default\+bounded-tuple-call\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 1, 5, 2, 105, 2, 200, 2], latest: 104 })
  const [missing, explicit, zero] = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  const scope = c => c.events.filter(([op]) => op === 'argument-tuple' || op === 'default-parameter')
  assert.deepEqual(scope(missing), [['argument-tuple', entry + ':inspect', [2]], ['default-parameter', entry + ':inspect', 1, 5]])
  assert.deepEqual(scope(explicit), [['argument-tuple', entry + ':inspect', [2, { kind: 'undefined' }]], ['default-parameter', entry + ':inspect', 1, 5]])
  assert.deepEqual(scope(zero), [['argument-tuple', entry + ':inspect', [2, 0]]])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':inspect')[2][2] = 2
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('b = a + 3', 'b = b + 3') }, entry), /bounded tuple callable/)
})

test('a named early return lowers through the same lazy typed branch and owns its block binding', () => {
  const files = new URL('./lexical-callable-fixtures/strict-early-return/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-strict-default-arguments\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 3, 13, 3, 13, 2, 11, 2], latest: 11 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.find(([op]) => op === 'branch')[2]), [true, true, false, true])
  assert.deepEqual(calls.map(c => c.events.filter(([op, , name]) => op === 'initialize-local' && name === 'result').length),
    [1, 1, 0, 1])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('h(b + 2)', 'result') }, entry),
    /bounded expression tree/)
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':inspect')[2][1][3] = ['local', 'result']
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
})

test('a fall-through if mutates one local only on the selected path, then both paths join at the same return', () => {
  const files = new URL('./lexical-callable-fixtures/conditional-write/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-local-write\+bounded-lexical-binding\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 2, 3, 12, 17, 3, 8, 13, 1, 2, 11], latest: 16 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.filter(([op]) => op === 'set-local').map(event => event.slice(2))),
    [[['value', 7, 12]], [], [['value', 6, 11]]])
  assert.deepEqual(calls.map(c => c.events.filter(([op]) => op === 'argument').at(-1)[2]), [12, 8, 11])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('let value', 'const value') }, entry), /assignable let/)
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1][3][1][2][1] = 'absent'
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
})

test('a structural synchronous counted loop aggregates effects with zero, bounded and clamped iterations', () => {
  const files = new URL('./lexical-callable-fixtures/ordinary-for/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-ordinary-for\+bounded-local-write\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 0, 5, 1, 2, 3, 21, 26, 1, 2, 3, 21, 26, 1, 2, 13], latest: 18 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  const limits = calls.map(c => c.events.filter(([op]) => op === 'for-iteration').map(event => event.slice(3)))
  assert.deepEqual(limits, [[], [[0, 2], [1, 1], [2, 0]], [[0, 2], [1, 1], [2, 0]], [[0, 2], [1, 1]]])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1][3][1][3] = 4
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('g(total + 0)', 'g(i + 0)') }, entry),
    /bounded expression tree/)
})

test('ordinary loop continue advances the counter and break skips both update and later iterations', () => {
  const files = new URL('./lexical-callable-fixtures/controlled-for/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-ordinary-loop-control\+bounded-ordinary-for\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 0, 5, 0, 5, 2, 3, 15, 20, 2, 3, 15], latest: 20 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  const control = c => c.events.filter(([op]) => op === 'for-loop-control').map(event => event.slice(3))
  assert.deepEqual(calls.map(control), [[], [[0, 'continue'], [1, 'break']], [[0, 'continue']], [[0, 'continue']]])
  assert.deepEqual(calls.map(c => c.events.filter(([op]) => op === 'for-iteration').map(event => event.slice(3))),
    [[], [[0, 2], [1, 1]], [[0, 2], [1, 1], [2, 0]], [[0, 2], [1, 1], [2, 0]]])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const forged = structuredClone(envelope)
  const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
  tree[3][1][4][2][1] = 'return'
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('continue', 'continue outer') }, entry), /unlabeled/)
})

test('a source-clamped while decrements its live counter through the common counted loop machine', () => {
  const files = new URL('./lexical-callable-fixtures/ordinary-while/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-ordinary-while\+bounded-local-write\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 0, 5, 3, 2, 1, 21, 26, 3, 2, 1, 21, 26, 2, 1, 13], latest: 18 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.filter(([op]) => op === 'while-decrement').map(event => event.slice(3))),
    [[], [[3, 2], [2, 1], [1, 0]], [[3, 2], [2, 1], [1, 0]], [[2, 1], [1, 0]]])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const forged = structuredClone(envelope)
  const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
  tree[3][3][1][2] = 4
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('n < 3 ? n : 3', 'n') }, entry),
    /source-clamped while counter/)
})

test('a zero-input do-while executes once before testing and preserves the actual negative decrement', () => {
  const files = new URL('./lexical-callable-fixtures/ordinary-do-while/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-ordinary-do-while\+bounded-local-write\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 0, 4, 9, 3, 2, 1, 21, 26, 3, 2, 1, 21, 26, 2, 1, 13], latest: 18 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.filter(([op]) => op === 'do-while-decrement').map(event => event.slice(3))),
    [[[0, -1]], [[3, 2], [2, 1], [1, 0]], [[3, 2], [2, 1], [1, 0]], [[2, 1], [1, 0]]])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const changed = structuredClone(paired)
  changed.envelope.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1][3][3][1][0] = 'while-count'
  assert.throws(() => verifyNamespaceSourceMapping(sources, entry, changed), /match|differ|mapping/i)
})

test('a bounded switch evaluates its discriminant once and preserves fall-through, break and default order', () => {
  const files = new URL('./lexical-callable-fixtures/ordinary-switch/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-ordinary-switch\+bounded-local-write\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 1, 1, 12, 21, 26, 2, 2, 11, 16, 0, 3, 8], latest: 13 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.filter(([op]) => op.startsWith('switch-')).map(e => [e[0], ...e.slice(2)])),
    [[['switch-select', 6, 6], ['switch-case', 6], ['switch-case', 7], ['switch-break', 7]],
      [['switch-select', 7, 7], ['switch-case', 7], ['switch-break', 7]],
      [['switch-select', 5, null], ['switch-case', null]]])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const forged = structuredClone(envelope)
  const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
  tree[3][1][3][1][2] = false
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('; break', '') }, entry), /default-isolating break/)
})

test('effectful switch tests stop at match while middle default and fall-through stay in body order', () => {
  const files = new URL('./lexical-callable-fixtures/tested-switch/', import.meta.url), entry = './entry.mjs'
  const sources = Object.fromEntries(['entry', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-switch-tests\+bounded-ordinary-switch\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 8, 4, 1, 12, 20, 29, 34, 9, 4, 5, 3, 12, 17, 10, 4, 5, 2, 10, 19], latest: 24 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  const events = c => c.events.filter(([op]) => op === 'switch-test' || op === 'switch-case').map(e => [e[0], ...e.slice(2)])
  assert.deepEqual(calls.map(events), [
    [['switch-test', 0, 13], ['switch-case', 0], ['switch-case', 1], ['switch-case', 2]],
    [['switch-test', 0, 13], ['switch-test', 2, 14], ['switch-case', 2]],
    [['switch-test', 0, 13], ['switch-test', 2, 14], ['switch-case', 1], ['switch-case', 2]],
  ])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const forged = structuredClone(envelope)
  const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
  tree[3][1][3][2][0][1] = entry + ':absent'
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('case h(5)', 'case 14') }, entry), /known case test/)
})

test('one switch CaseBlock cell is initialized by fall-through but remains in TDZ on direct later entry', () => {
  const files = new URL('./lexical-callable-fixtures/switch-scope/', import.meta.url)
  for (const mode of ['entry', 'direct']) {
    const entry = './' + mode + '.mjs'
    const sources = Object.fromEntries([mode, 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-switch-case-scope\+bounded-ordinary-switch\+/)
    const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), trace = result.trace.map(([, v]) => v)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', files)), mode],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const signals = records.flatMap(r => r.signals)
    const call = signals.find(s => s.kind === 'bounded-ordinary-call')
    if (mode === 'direct') {
      assert.deepEqual({ trace, error: result.status }, native)
      assert.deepEqual(native, { trace: [9, 2], error: 'ReferenceError' })
      assert.equal(result.output, undefined)
      assert.deepEqual(signals.find(s => s.kind === 'uncaught-synchronous-throw').completion,
        { kind: 'throw', reason: 'reference', origin: { kind: 'switch-case', binding: 'inner' } })
      assert.deepEqual(call.events.filter(([op]) => op.startsWith('initialize-case-') || op === 'throw-case-reference-error'),
        [['throw-case-reference-error', entry + ':f', 'inner']])
    } else {
      assert.deepEqual({ trace, latest: result.output.value }, native)
      assert.deepEqual(native, { trace: [9, 1, 1, 10, 12, 21, 26, 0, 3, 8], latest: 13 })
      assert.deepEqual(call.events.filter(([op]) => op === 'initialize-case-local'),
        [['initialize-case-local', entry + ':f', 'inner', 10]])
    }
    assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
      prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
    const forged = structuredClone(envelope)
    const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
    tree[3][1][3][1][1][2][1][1] = 'missing'
    assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  }
})

test('same-name CaseBlock binding shadows case tests and bodies, but not discriminant or post-switch read', () => {
  const files = new URL('./lexical-callable-fixtures/switch-shadow/', import.meta.url)
  const expected = {
    entry: { trace: [9, 1, 1, 10, 12, 27, 32, 0, 3, 13], latest: 18 },
    direct: { trace: [9, 2], error: 'ReferenceError' },
    tested: { trace: [9, 5, 1, 1, 10, 12, 31], latest: 36 },
    pretest: { trace: [9, 4, 1], error: 'ReferenceError' },
  }
  for (const mode of Object.keys(expected)) {
    const entry = './' + mode + '.mjs'
    const sources = Object.fromEntries([mode, 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-switch-case-shadow\+bounded-switch-case-scope\+/)
    const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), trace = result.trace.map(([, v]) => v)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual(result.output ? { trace, latest: result.output.value } : { trace, error: result.status }, native)
    assert.deepEqual(native, expected[mode])
    const call = records.flatMap(r => r.signals).find(s => s.kind === 'bounded-ordinary-call')
    if (mode === 'pretest') {
      assert.deepEqual(call.events.filter(([op]) => op === 'switch-test' || op === 'switch-case' || op === 'throw-case-reference-error'),
        [['switch-test', entry + ':f', 0, 10], ['throw-case-reference-error', entry + ':f', 'x']])
    }
    if (mode === 'direct') assert.deepEqual(call.events.filter(([op]) => op === 'switch-case' || op === 'throw-case-reference-error'),
      [['switch-case', entry + ':f', 7], ['throw-case-reference-error', entry + ':f', 'x']])
    assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
      prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
    if (mode === 'tested') {
      const forged = structuredClone(envelope)
      const tree = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')[2][1]
      tree[3][3][1][3][1][0][2][1][0] = 'local'
      assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
    }
  }
})

test('a labeled break crosses the switch to its lexical block, while a plain break resumes the block', () => {
  const entry = './entry.mjs', files = new URL('./lexical-callable-fixtures/switch-label/', import.meta.url)
  const sources = Object.fromEntries([entry, './side.mjs'].map(name => [name, readFileSync(new URL(name, files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-switch-label\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), 'entry'], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 1, 6, 11, 2, 17, 22, 27, 3, 18, 23], latest: 28 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.filter(([op]) => op === 'consume-label-break' || op === 'switch-break')),
    [[['consume-label-break', entry + ':f', 'outer']], [['switch-break', entry + ':f', 1]], []])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const forged = structuredClone(envelope)
  const [, , [, tree]] = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')
  tree[3][1][3][0][2] = 'nonexistent'
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('break outer', 'break absent') }, entry),
    /Invalid bounded break target/)
})

test('a labeled continue from a nested switch advances only the owning counted loop', () => {
  const entry = './entry.mjs', files = new URL('./lexical-callable-fixtures/for-label/', import.meta.url)
  const sources = Object.fromEntries([entry, './side.mjs'].map(name => [name, readFileSync(new URL(name, files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-for-label\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), 'entry'], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 0, 1, 6, 1, 8, 23, 31, 46], latest: 51 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.filter(([op]) => op === 'for-iteration').map(e => e[3])), [[], [0], [0, 1, 2]])
  assert.deepEqual(calls.flatMap(c => c.events.filter(([op]) => op === 'consume-loop-target')),
    Array.from({ length: 2 }, () => ['consume-loop-target', entry + ':f', 'outer', 0, 'continue']))
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const forged = structuredClone(envelope)
  const [, , [, tree]] = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')
  tree[3][1][4][3][0][2] = 'nonexistent'
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('continue outer', 'continue absent') }, entry),
    /Invalid bounded loop continue target/)
})

test('labeled switch arms distinguish owner break from owner continue independently of case position', () => {
  const entry = './entry.mjs', files = new URL('./lexical-callable-fixtures/for-label-targets/', import.meta.url)
  const sources = Object.fromEntries([entry, './side.mjs'].map(name => [name, readFileSync(new URL(name, files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-loop-targets\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), 'entry'], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 1, 6, 3, 18, 23, 2, 10, 25, 33, 48], latest: 53 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.filter(([op]) => op === 'for-iteration').map(e => e[3])), [[0], [0], [0, 1, 2]])
  assert.deepEqual(calls.flatMap(c => c.events.filter(([op]) => op === 'consume-loop-target')),
    [['consume-loop-target', entry + ':f', 'outer', 0, 'break'],
      ['consume-loop-target', entry + ':f', 'outer', 0, 'continue']])
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const forged = structuredClone(envelope)
  const [, , [, tree]] = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')
  tree[3][1][4][3][1][2][1] = 'nonexistent'
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('continue outer', 'continue absent') }, entry),
    /Invalid bounded loop continue target/)
})

test('nested labeled loops consume continue at its lexical owner and skip only the unwound suffixes', () => {
  const entry = './entry.mjs', files = new URL('./lexical-callable-fixtures/nested-labels/', import.meta.url)
  const sources = Object.fromEntries([entry, './side.mjs'].map(name => [name, readFileSync(new URL(name, files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-nested-labels\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), 'entry'], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 0, 1, 8, 13, 1, 8, 15], latest: 20 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.filter(([op]) => op === 'for-iteration').map(e => [e[2], e[3]])), [[], [['i',0],['j',0],['j',1]], [['i',0],['j',0],['j',1],['i',1],['j',0]]])
  assert.deepEqual(calls.flatMap(c => c.events.filter(([op]) => op === 'consume-loop-target')),
    [['inner',0],['outer',0],['inner',0],['outer',0],['outer',1]].map(([label, index]) =>
      ['consume-loop-target', entry + ':f', label, index, 'continue']))
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const forged = structuredClone(envelope)
  const [, , [, tree]] = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')
  tree[3][1][4][1][4][3][1][2][1] = 'nonexistent'
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('j < 2; j++', 'j < 3; j++') }, entry),
    /Invalid bounded nested labeled loop/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('continue outer', 'continue absent') }, entry),
    /Invalid bounded loop continue target/)
})

test('owned labeled loop control retains the lexical target through awaited cleanup', () => {
  const files = new URL('./lexical-callable-fixtures/labeled-loop-finally/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  for (const mode of ['break', 'continue', 'body-reject', 'cleanup-reject']) {
    const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
      readFileSync(new URL(name + (name === 'producer' && mode === 'continue' ? '-continue' : '') + '.mjs', files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(requiredLinkedEnvelopeCapability(envelope), /\+bounded-loop\+loop-finally\+owned-loop-label$/)
    assert.throws(() => compileNamespaceSourceMapping({ ...sources, [owner]: sources[owner].replace(/(break|continue) outer/, '$1 missing') }, entry),
      /bounded|closure|program/i)
    const delta = envelope.modules.find(({ url }) => url === owner).steps.find(([, , op]) => op?.[0] === 'factory-create')[2][2]
    assert.deepEqual(closureContinuationGraph(delta), { version: 1, family: 'loop-handlers', entry: 1, budget: 6,
      maximumHandlerDepth: 1, loopTarget: 'outer', sites: [{ id: 1, successors: [2] }, { id: 2, successors: [1, null] }] })
    const source = verifyNamespaceSourceMapping(sources, entry, paired).sites.find(({ kind }) => kind === 'factory-create')
    assert.deepEqual(source.captureWrite.sites, [[1, 'reply'], [2, 'cleanup']])
    const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
    const fixtureReplies = [2, 3, 1, 4, 5, 6].slice(0, mode === 'continue' ? 6 : 4).map((value, index) => {
      const fulfilled = !(mode === 'body-reject' && index === 2 || mode === 'cleanup-reject' && index === 3)
      return { owner, occurrence: index + 1, site: index % 2 + 1, fulfilled, ...(fulfilled ? { value } : {}) }
    })
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: result.completion.site === 1 ? 'body' : 'cleanup' }) }, native)
    const pending = records[6].after.asyncClosureFrames[0]
    assert.equal(pending.bodyCompletion.kind, mode === 'body-reject' ? 'fixture-rejection' : mode === 'continue' ? 'continue' : 'break')
    assert.equal(pending.bodyCompletion.target, mode === 'body-reject' ? undefined : 'outer')
    assert.deepEqual([pending.site, pending.occurrence, pending.iteration], [2, 4, 2])
    assert.equal(records[6].after.capturedParameters[0].value, 7)
    const witness = { format: linkedReplayWitnessFormat, envelope, prefix: records.slice(0, 7) }
    assert.deepEqual(replayLinkedModulePrefix(envelope, witness, options).next, records[7])
    const forged = structuredClone(witness)
    forged.prefix[6].after.asyncClosureFrames[0].bodyCompletion.target = 'forged'
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead,
      fixtureReplies: [...fixtureReplies.slice(0, 3), { ...fixtureReplies[3], site: 1 }, ...fixtureReplies.slice(4)] }), /inactive or stale/)
    if (mode !== 'continue') assert.throws(() => createLinkedModuleStepper(envelope, { exportRead,
      fixtureReplies: [...fixtureReplies, { owner, occurrence: 5, site: 1, fulfilled: true, value: 5 }] }), /inactive or stale/)
  }
})

test('two owned async loop targets diverge only after their shared awaited cleanup', () => {
  const files = new URL('./lexical-callable-fixtures/nested-async-labels/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+owned-loop-label\+outer-loop-target$/)
  const delta = envelope.modules.find(({ url }) => url === owner).steps.find(([, , op]) => op?.[0] === 'factory-create')[2][2]
  assert.deepEqual(closureContinuationGraph(delta).outerLoop, { target: 'outer', iterations: 2 })
  assert.equal(closureContinuationGraph(delta).budget, 8)
  for (const mode of ['success', 'body-reject', 'cleanup-reject', 'exhaust']) {
    const exportRead = { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' }
    const fixtureReplies = (mode === 'exhaust' ? [5, 1, 5, 1, 5, 1, 5, 1] : [1, 3, 5, 4, 3, 6]).map((value, index) => {
      const fulfilled = !(mode === 'body-reject' && index === 4 || mode === 'cleanup-reject' && index === 5)
      return { owner, occurrence: index + 1, site: index % 2 + 1, fulfilled, ...(fulfilled ? { value } : {}) }
    })
    const options = { exportRead, fixtureReplies }, machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: result.completion.site === 1 ? 'body' : 'cleanup' }) }, native)
    const controls = records.flatMap(r => r.signals.filter(s => s.kind === 'enter-loop-finally'))
    const expected = mode === 'exhaust' ? [
      [2, 2, 1, 1, 'normal', undefined], [2, 4, 1, 2, 'normal', undefined],
      [2, 6, 2, 1, 'normal', undefined], [2, 8, 2, 2, 'normal', undefined],
    ] : [
      [2, 2, 1, 1, 'continue', 'inner'], [2, 4, 1, 2, 'normal', undefined],
      [2, 6, 2, 1, mode === 'body-reject' ? 'fixture-rejection' : 'break', mode === 'body-reject' ? undefined : 'outer'],
    ]
    assert.deepEqual(controls.map(s => [s.site, s.occurrence, s.outerIteration, s.iteration, s.pending.kind, s.pending.target]), expected)
    const replay = replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
      prefix: JSON.parse(JSON.stringify(records.slice(0, 17))) }, options)
    if (records.length > 17) assert.deepEqual(replay.next, records[17])
    else assert.deepEqual(replay.result, result)
    const index = records.findIndex(r => r.signals.some(s => s.kind === 'enter-loop-finally' && s.occurrence === 2))
    const forged = { format: linkedReplayWitnessFormat, envelope, prefix: structuredClone(records.slice(0, index + 1)) }
    forged.prefix[index].after.asyncClosureFrames[0].bodyCompletion.target = 'outer'
    assert.throws(() => replayLinkedModulePrefix(envelope, forged, options), /prefix mismatch/)
    assert.throws(() => createLinkedModuleStepper(envelope, { exportRead,
      fixtureReplies: [...fixtureReplies, { owner, occurrence: fixtureReplies.length + 1, site: 1, fulfilled: true, value: 5 }] }), mode === 'exhaust' ? /Invalid owned namespace fixture replies/ : /inactive or stale/)
  }
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [owner]: sources[owner].replace('break outer', 'break inner') }, entry),
    /bounded|closure|program/i)
})

test('two callbacks retained past a for iteration read their separate lexical cells', () => {
  const entry = './entry.mjs', files = new URL('./lexical-callable-fixtures/iteration-captures/', import.meta.url)
  const sources = Object.fromEntries([entry, './side.mjs'].map(name => [name, readFileSync(new URL(name, files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-iteration-captures\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), 'entry'], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 0, 1, 11, 0, 1], latest: 11 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.filter(([op]) => op.endsWith('iteration-cell')).map(([op, , name, value]) => [op, name, value])),
    Array.from({ length: 2 }, () => [
      ['capture-iteration-cell', 'first', 0], ['capture-iteration-cell', 'second', 1],
      ['read-iteration-cell', 'first', 0], ['read-iteration-cell', 'second', 1],
    ]))
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const forged = structuredClone(envelope)
  const [, , [, tree]] = forged.modules.find(({ url }) => url === entry).steps.find(op => op[1] === entry + ':f')
  tree[2][1] = tree[2][0]
  assert.throws(() => createLinkedModuleStepper(forged), /linked defining callable declaration/)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('second = () => i', 'second = () => n') }, entry),
    /owned captured-cell calls/)
})

test('each owned await retains its own iteration cell for a post-resumption closure call', () => {
  const files = new URL('./lexical-callable-fixtures/iteration-await/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+owned-iteration-callable$/)
  const delta = envelope.modules.find(({ url }) => url === owner).steps.find(([, , op]) => op?.[0] === 'factory-create')[2][2]
  assert.deepEqual(closureContinuationGraph(delta), { version: 1, family: 'iteration-retained-call', entry: 1,
    budget: 2, maximumHandlerDepth: 0, sites: [{ id: 1, successors: [1, null] }] })
  for (const mode of ['success', 'reject', 'reject-first']) {
    const fixtureReplies = [2, 1].slice(0, mode === 'reject-first' ? 1 : 2).map((value, index) => {
      const fulfilled = mode === 'success' || mode === 'reject' && index === 0
      return { owner, site: 1, occurrence: index + 1, fulfilled, ...(fulfilled ? { value } : {}) }
    })
    const options = { fixtureReplies, exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) }, native)
    const allocations = records.flatMap(r => r.signals.filter(s => s.kind === 'allocate-nested-callable'))
    assert.deepEqual(allocations.map(s => [s.occurrence, s.value]), mode === 'reject-first' ? [[1, 0]] : [[1, 0], [2, 1]])
    const invocations = records.flatMap(r => r.signals.filter(s => s.kind === 'invoke-iteration-callable'))
    assert.deepEqual(invocations.map(s => [s.occurrence, s.value]),
      mode === 'reject-first' ? [] : mode === 'reject' ? [[1, 0]] : [[1, 0], [2, 1]])
    const first = records.findIndex(r => r.signals.some(s => s.kind === 'allocate-nested-callable'))
    const corrupted = { format: linkedReplayWitnessFormat, envelope, prefix: structuredClone(records.slice(0, first + 1)) }
    corrupted.prefix[first].after.asyncClosureFrames[0].nested.value = 1
    assert.throws(() => replayLinkedModulePrefix(envelope, corrupted, options), /prefix mismatch/)
    assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
      prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
    assert.throws(() => createLinkedModuleStepper(envelope, { ...options,
      fixtureReplies: fixtureReplies.map((reply, i) => i === 0 ? { ...reply, occurrence: 2 } : reply) }),
      /inactive or stale/)
  }
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [owner]: sources[owner].replace('() => i', '() => delta') }, entry),
    /bounded lexical factory/)
})

test('two iteration closures stay live together across one owned final suspension', () => {
  const files = new URL('./lexical-callable-fixtures/iteration-pair-await/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+owned-iteration-pair$/)
  const delta = envelope.modules.find(({ url }) => url === owner).steps.find(([, , op]) => op?.[0] === 'factory-create')[2][2]
  assert.deepEqual(closureContinuationGraph(delta), { version: 1, family: 'iteration-pair-call', entry: 1,
    budget: 1, maximumHandlerDepth: 0, sites: [{ id: 1, successors: [null] }] })
  for (const fulfilled of [true, false]) {
    const options = { fixtureReplies: [{ owner, site: 1, occurrence: 1, fulfilled, ...(fulfilled ? { value: 2 } : {}) }],
      exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), fulfilled ? 'success' : 'reject'],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) }, native)
    const index = records.findIndex(r => r.signals.filter(s => s.kind === 'allocate-nested-callable').length === 2)
    const slots = records[index].after.asyncClosureFrames[0].nestedPair
    assert.deepEqual(slots.map(s => [s.name, s.binding, s.value]), [['first', 'i', 0], ['second', 'i', 1]])
    const invocations = records.flatMap(r => r.signals.filter(s => s.kind === 'invoke-iteration-callable'))
    assert.deepEqual(invocations.map(s => [s.name, s.value]), fulfilled ? [['first', 0], ['second', 1]] : [])
    assert.ok(records.at(-1).after.asyncClosureFrames.every(frame => !frame.nestedPair))
    assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
      prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
    const corrupted = { format: linkedReplayWitnessFormat, envelope, prefix: structuredClone(records.slice(0, index + 1)) }
    corrupted.prefix[index].after.asyncClosureFrames[0].nestedPair.reverse()
    assert.throws(() => replayLinkedModulePrefix(envelope, corrupted, options), /prefix mismatch/)
  }
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [owner]: sources[owner].replace('second = () => i', 'second = () => delta') }, entry),
    /bounded lexical factory/)
})

test('three iteration closures stay live together across one owned final suspension', () => {
  const files = new URL('./lexical-callable-fixtures/iteration-batch-await/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+owned-iteration-batch$/)
  const delta = envelope.modules.find(({ url }) => url === owner).steps.find(([, , op]) => op?.[0] === 'factory-create')[2][2]
  assert.deepEqual(closureContinuationGraph(delta), { version: 1, family: 'iteration-batch-call', entry: 1,
    budget: 1, maximumHandlerDepth: 0, sites: [{ id: 1, successors: [null] }] })
  for (const fulfilled of [true, false]) {
    const options = { fixtureReplies: [{ owner, site: 1, occurrence: 1, fulfilled, ...(fulfilled ? { value: 2 } : {}) }],
      exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), fulfilled ? 'success' : 'reject'],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) }, native)
    const index = records.findIndex(r => r.signals.filter(s => s.kind === 'allocate-nested-callable').length === 3)
    const slots = records[index].after.asyncClosureFrames[0].nestedPair
    assert.deepEqual(slots.map(s => [s.name, s.binding, s.value]), [['first', 'i', 0], ['second', 'i', 1], ['third', 'i', 2]])
    const invocations = records.flatMap(r => r.signals.filter(s => s.kind === 'invoke-iteration-callable'))
    assert.deepEqual(invocations.map(s => [s.name, s.value]), fulfilled ? [['first', 0], ['second', 1], ['third', 2]] : [])
    assert.ok(records.at(-1).after.asyncClosureFrames.every(frame => !frame.nestedPair))
    assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
      prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
    const corrupted = { format: linkedReplayWitnessFormat, envelope, prefix: structuredClone(records.slice(0, index + 1)) }
    corrupted.prefix[index].after.asyncClosureFrames[0].nestedPair.reverse()
    assert.throws(() => replayLinkedModulePrefix(envelope, corrupted, options), /prefix mismatch/)
  }
  for (const producer of [
    sources[owner].replace('i < 3', 'i < 4'),
    sources[owner].replace('first() + second() + third()', 'second() + first() + third()'),
    sources[owner].replace('i === 1', 'i === 2'),
  ]) assert.throws(() => compileNamespaceSourceMapping({ ...sources, [owner]: producer }, entry), /bounded lexical factory/)
  const forged = structuredClone(envelope)
  const forgedDelta = forged.modules.find(({ url }) => url === owner).steps.find(([, , op]) => op?.[0] === 'factory-create')[2][2]
  forgedDelta[6] = forgedDelta[5]
  assert.throws(() => createLinkedModuleStepper(forged), /bounded lexical factory|invalid factory|linked defining callable/i)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [owner]: sources[owner].replace('second = () => i', 'second = () => delta') }, entry),
    /bounded lexical factory/)
})

test('var iteration closures read one shared final counter across an owned suspension', () => {
  const files = new URL('./lexical-callable-fixtures/iteration-var-await/', import.meta.url)
  const entry = './entry.mjs', owner = './producer.mjs'
  const sources = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map(name => ['./' + name + '.mjs',
    readFileSync(new URL(name + '.mjs', files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+owned-shared-iteration-cell$/)
  const delta = envelope.modules.find(({ url }) => url === owner).steps.find(([, , op]) => op?.[0] === 'factory-create')[2][2]
  assert.deepEqual(closureContinuationGraph(delta), { version: 1, family: 'iteration-shared-call', entry: 1,
    budget: 1, maximumHandlerDepth: 0, sites: [{ id: 1, successors: [null] }] })
  for (const fulfilled of [true, false]) {
    const options = { fixtureReplies: [{ owner, site: 1, occurrence: 1, fulfilled, ...(fulfilled ? { value: 2 } : {}) }],
      exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result(), observations = [], checkpoints = []
    for (const { job, signals } of records) {
      if (job.kind === 'deliver-namespace-fixture') checkpoints.push([...observations])
      observations.push(...signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), fulfilled ? 'success' : 'reject'],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: result.trace.map(([, value]) => value), awaits: checkpoints.length,
      ...(result.output ? { latest: result.output.value } : { reason: 'fixture' }) }, native)
    const index = records.findIndex(r => r.signals.filter(s => s.kind === 'allocate-nested-callable').length === 2)
    const slots = records[index].after.asyncClosureFrames[0].nestedPair
    assert.deepEqual(slots.map(s => [s.name, s.binding, s.value, s.scope]), [['first', 'i', 2, 'function'], ['second', 'i', 2, 'function']])
    const invocations = records.flatMap(r => r.signals.filter(s => s.kind === 'invoke-iteration-callable'))
    assert.deepEqual(invocations.map(s => [s.name, s.value]), fulfilled ? [['first', 2], ['second', 2]] : [])
    assert.ok(records.at(-1).after.asyncClosureFrames.every(frame => !frame.nestedPair))
    assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
      prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
    const corrupted = { format: linkedReplayWitnessFormat, envelope, prefix: structuredClone(records.slice(0, index + 1)) }
    corrupted.prefix[index].after.asyncClosureFrames[0].nestedPair.reverse()
    assert.throws(() => replayLinkedModulePrefix(envelope, corrupted, options), /prefix mismatch/)
  }
  const lexical = { ...sources, [owner]: sources[owner].replace('for (var i', 'for (let i') }
  assert.match(requiredLinkedEnvelopeCapability(compileNamespaceSourceMapping(lexical, entry).envelope), /\+owned-iteration-pair$/)
  assert.throws(() => verifyNamespaceSourceMapping(lexical, entry, paired), /mismatch/i)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [owner]: sources[owner].replace('second = () => i', 'second = () => delta') }, entry),
    /bounded lexical factory/)
})

test('var is initialized to undefined before its source declaration, unlike lexical TDZ', () => {
  const files = new URL('./lexical-callable-fixtures/var-hoist/', import.meta.url)
  for (const mode of ['entry', 'lexical']) {
    const entry = './' + mode + '.mjs'
    const sources = Object.fromEntries([entry, './side.mjs'].map(name => [name, readFileSync(new URL(name, files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-declaration-observation\+/)
    const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual(result.output ? { trace: result.trace.map(([, v]) => v), latest: result.output.value } :
      { trace: result.trace.map(([, v]) => v), error: result.status }, native)
    assert.deepEqual(native, mode === 'entry' ? { trace: [9, 1, 2, 13, 4, 5], latest: 19 } : { trace: [9], error: 'ReferenceError' })
    const events = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call')).flatMap(c => c.events)
    assert.deepEqual(events.filter(([kind]) => kind === 'set-hoisted-cell' || kind === 'throw-declaration-reference-error'),
      mode === 'entry' ? [7, 10].map(value => ['set-hoisted-cell', entry + ':f', 'value', { kind: 'undefined' }, value]) :
        [['throw-declaration-reference-error', entry + ':f', 'value']])
    assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
      prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
    assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('const g =', 'const undefined = 0\nconst g =') }, entry),
      /shadow|undefined/i)
    assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('value === undefined', 'value === null') }, entry),
      /bounded|unsupported|fresh|assign/i)
  }
})

test('a function declaration is callable before its statement and captures the initialized parameter', () => {
  const files = new URL('./lexical-callable-fixtures/function-hoist/', import.meta.url)
  for (const mode of ['entry', 'lexical']) {
    const entry = './' + mode + '.mjs'
    const sources = Object.fromEntries([entry, './side.mjs'].map(name => [name, readFileSync(new URL(name, files), 'utf8')]))
    const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
    assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-local-function-hoist\+/)
    const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
    const machine = createLinkedModuleStepper(envelope, options), records = []
    for (let r; (r = machine.step());) records.push(r)
    const result = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', files)), mode], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual(result.output ? { trace: result.trace.map(([, v]) => v), latest: result.output.value } :
      { trace: result.trace.map(([, v]) => v), error: result.status }, native)
    assert.deepEqual(native, mode === 'entry' ? { trace: [9, 0, 5, 3], latest: 8 } : { trace: [9], error: 'ReferenceError' })
    const events = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call')).flatMap(c => c.events)
    assert.deepEqual(events.filter(([kind]) => kind === 'instantiate-local-function' || kind === 'throw-local-call-reference-error'),
      mode === 'entry' ? Array.from({ length: 2 }, () => ['instantiate-local-function', entry + ':f', 'helper']) :
        [['throw-local-call-reference-error', entry + ':f', 'helper']])
    assert.deepEqual(events.filter(([kind, id]) => kind === 'enter' && id.endsWith('#helper')).map(e => e[2]),
      mode === 'entry' ? [0, 3] : [])
    assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
      prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
    assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('return n + 5', 'return found + 5') }, entry),
      /bounded local function declaration probe/)
  }
})

test('a hoisted nested function reads the same live outer cell on either side of a write', () => {
  const entry = './entry.mjs', files = new URL('./lexical-callable-fixtures/function-live/', import.meta.url)
  const sources = Object.fromEntries([entry, './side.mjs'].map(name => [name, readFileSync(new URL(name, files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-local-function-live\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), 'entry'], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 0, 3, 13, 3, 6], latest: 19 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.filter(([kind, id]) => kind === 'set-local' || kind === 'enter' && id.endsWith('#helper'))),
    [0, 3].map(n => [['enter', entry + ':f#helper', n], ['set-local', entry + ':f', 'value', n, n + 3],
      ['enter', entry + ':f#helper', n + 3]]))
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('observe(value)', 'observe(n)') }, entry),
    /bounded live local function capture/)
})

test('a ready hoisted function enters before its captured lexical binding throws TDZ', () => {
  const entry = './entry.mjs', files = new URL('./lexical-callable-fixtures/function-capture-tdz/', import.meta.url)
  const sources = Object.fromEntries([entry, './side.mjs'].map(name => [name, readFileSync(new URL(name, files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-local-capture-tdz\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), 'entry'], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), error: result.status }, native)
  assert.deepEqual(native, { trace: [9], error: 'ReferenceError' })
  assert.equal(result.output, undefined)
  const signals = records.flatMap(r => r.signals)
  const call = signals.find(s => s.kind === 'bounded-ordinary-call')
  assert.deepEqual(call.events.filter(([kind, id]) => ['observe', 'initialize-local', 'set-local', 'throw-captured-reference-error'].includes(kind) ||
      kind === 'enter' && id.endsWith('#helper')), [
    ['enter', entry + ':f#helper', { kind: 'uninitialized-capture', binding: 'value' }],
    ['throw-captured-reference-error', entry + ':f#helper', 'value'],
  ])
  assert.deepEqual(signals.find(s => s.kind === 'uncaught-synchronous-throw').completion,
    { kind: 'throw', reason: 'reference', origin: { kind: 'captured-lexical-binding', binding: 'value' } })
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  const post = { ...sources, [entry]: sources[entry].replace('  const first = helper()\n  let value = n', '  let value = n\n  const first = helper()') }
  assert.match(requiredLinkedEnvelopeCapability(compileNamespaceSourceMapping(post, entry).envelope), /\+bounded-local-function-live\+/)
  assert.throws(() => verifyNamespaceSourceMapping(post, entry, paired), /mismatch/i)
})

test('the outer caller catches captured TDZ and the same helper later reads the initialized cell', () => {
  const entry = './entry.mjs', files = new URL('./lexical-callable-fixtures/function-capture-recovery/', import.meta.url)
  const sources = Object.fromEntries([entry, './side.mjs'].map(name => [name, readFileSync(new URL(name, files), 'utf8')]))
  const paired = compileNamespaceSourceMapping(sources, entry), { envelope } = paired
  assert.match(verifyNamespaceSourceMapping(sources, entry, paired).capability, /\+bounded-local-capture-recovery\+/)
  const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  const machine = createLinkedModuleStepper(envelope, options), records = []
  for (let r; (r = machine.step());) records.push(r)
  const result = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', files)), 'entry'], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ trace: result.trace.map(([, v]) => v), latest: result.output.value }, native)
  assert.deepEqual(native, { trace: [9, 0, 3, 8, 3, 6], latest: 11 })
  const calls = records.flatMap(r => r.signals.filter(s => s.kind === 'bounded-ordinary-call'))
  assert.deepEqual(calls.map(c => c.events.filter(([kind, id]) => ['throw-captured-reference-error', 'catch-captured-reference-error',
    'initialize-local', 'set-local', 'observe'].includes(kind) || kind === 'enter' && id.endsWith('#helper')).map(([kind, , ...args]) => [kind, ...args])),
    [0, 3].map(n => [
      ['enter', { kind: 'uninitialized-capture', binding: 'value' }], ['throw-captured-reference-error', 'value'],
      ['catch-captured-reference-error', 'value'], ['observe', n], ['initialize-local', 'value', n],
      ['set-local', 'value', n, n + 3], ['enter', n + 3], ['observe', n + 3],
    ]))
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
    prefix: JSON.parse(JSON.stringify(records)) }, options).result, result)
  assert.throws(() => compileNamespaceSourceMapping({ ...sources, [entry]: sources[entry].replace('catch (error) { observe(n) }', 'catch (error) { observe(error) }') }, entry),
    /bounded live local function capture/)
})
