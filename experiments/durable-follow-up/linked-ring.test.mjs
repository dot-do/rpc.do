import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runAsyncGraph } from './static-esm-graph.mjs'
import { linkedEnvelopeFormat, linkedEnvelopeRingCapability, linkedEnvelopeBoundedRingCapability, linkedChordFormat, linkedChordTwoAwaitFormat, linkedChordParallelFormat, linkedTwoChordFormat, linkedFigureEightFormat, linkedStructuralSccFormat, linkedStructuralTwoAwaitFormat, linkedStructuralSequentialAwaitFormat, linkedStructuralTwoAwaitUnifiedFormat, linkedIntrinsicPromiseFormat, linkedIntrinsicBindFormat, linkedIntrinsicBindNullFormat, linkedIntrinsicBindChainFormat, linkedIntrinsicBindAdoptionFormat, linkedIntrinsicBindProjectionFormat, linkedIntrinsicBindStatusFormat, linkedIntrinsicThenFormat, linkedIntrinsicBranchFormat, linkedIntrinsicChainFormat, linkedBoundedChainFormat, linkedAdoptingChainFormat, linkedAdoptingOutcomeFormat, linkedIntrinsicFinallyFormat, linkedIntrinsicAllFormat, linkedIntrinsicRaceFormat, linkedIntrinsicAllSettledFormat, linkedIntrinsicAnyFormat, linkedPendingRaceFormat, linkedPendingAnyFormat, linkedPendingAllFormat, linkedPendingAllSettledFormat, linkedPendingBoundedFormat, linkedPendingSequenceFormat, linkedPendingGroupsFormat, linkedPendingOverlapRejectionFormat, describeLinkedModuleCapability, runLinkedModuleDispatch, lowerLinkedModuleEnvelope,
  requiredLinkedEnvelopeCapability, runLinkedModuleEnvelope, createLinkedModuleStepper,
  replayLinkedModulePrefix, linkedReplayWitnessFormat } from './linked-module-envelope.mjs'

test('three-module closed SCC cuts only its back edge and gates outside dependents', async () => {
  const fixtures = ['resolve', 'reject', 'tdz']
  const readFixture = (fixture) => Object.fromEntries(['core.js', 'middle.js', 'leaf.js', 'watcher.js', 'sibling.js', 'c.js'].map((file) => [
    './' + file, readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + file, import.meta.url), 'utf8'),
  ]))
  const [resolve, reject, tdz] = fixtures.map(readFixture)
  const expected = [
    { status: 'ok', trace: [['./leaf.js', 2], ['./middle.js', 5], ['./core.js', 1], ['./sibling.js', 4],
      ['./core.js', 8], ['./watcher.js', 2], ['./c.js', 8]] },
    { status: 'FixtureRejection', trace: [['./leaf.js', 2], ['./sibling.js', 4]] },
    { status: 'ReferenceError', trace: [['./leaf.js', 2]] },
  ]
  let requests = 0
  const observed = []
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedEnvelopeFormat, linkedEnvelopeRingCapability] }
    run(plan, descriptor) {
      assert.equal(requiredLinkedEnvelopeCapability(plan), linkedEnvelopeRingCapability, 'Endpoint only accepts triplet SCCs')
      const result = runLinkedModuleEnvelope(plan, { exportRead: descriptor })
      observed.push(...result.trace)
      return result
    }
  }
  const saved = globalThis.fetch
  const endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/async')
    requests++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const compile = (src) => compileStaticGraph(src, './c.js', { asyncDag: 'ring-cycle', namespaces: true })
    const old = [resolve, reject, tdz].map((src) => JSON.parse(JSON.stringify(compile(src))))
    const plans = old.map(lowerLinkedModuleEnvelope)
    for (const plan of plans) assert.equal(requiredLinkedEnvelopeCapability(plan), linkedEnvelopeRingCapability)
    const byUrl = new Map(plans[0].modules.map((m) => [m.url, m]))
    assert.deepEqual(byUrl.get('./core.js').requests, ['./middle.js'])
    assert.deepEqual(byUrl.get('./leaf.js').requests, ['./core.js'])
    assert.deepEqual(byUrl.get('./watcher.js').requests, ['./leaf.js'])
    const descriptor = { module: './core.js', export: 'count', cell: './core.js:count', type: 'number' }
    const withOutput = [{ ...expected[0], output: { ...descriptor, value: 8 } }, ...expected.slice(1)]
    assert.throws(() => compile({
      ...resolve, './core.js': resolve['./core.js'] + "export * from './sibling.js';",
    }), /Ring SCC must be closed/)
    assert.throws(() => compileStaticGraph(resolve, './c.js', { asyncDag: 'queued', namespaces: true }), /Async cycles unsupported/)
    assert.equal(requests, 0)
    assert.deepEqual(observed, [])
    assert.deepEqual(old.map(runAsyncGraph), expected)
    assert.deepEqual(plans.map((plan) => runLinkedModuleEnvelope(plan, { exportRead: descriptor })), withOutput)
    const nativePath = fileURLToPath(new URL('./ring-esm-fixtures/native.mjs', import.meta.url))
    const native = fixtures.map((fixture) => JSON.parse(execFileSync('node',
      ['--max-old-space-size=32', nativePath, fixture],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }
    )))
    assert.deepEqual(native, expected.map((result) => ({
      status: result.status, observed: result.trace.map(([, value]) => value),
    })))
    const rpc = RPC(http('https://fixture.invalid/async'))
    assert.deepEqual(await rpc.capabilities(), [linkedEnvelopeFormat, linkedEnvelopeRingCapability])
    const chord = structuredClone(plans[0])
    chord.modules.find((m) => m.url === './core.js').requests.push('./leaf.js')
    await assert.rejects(async () => rpc.run(chord, descriptor), /closed simple ring/)
    const larger = structuredClone(plans[0])
    larger.modules.find((m) => m.url === './core.js').requests = ['./sibling.js']
    larger.modules.find((m) => m.url === './sibling.js').requests = ['./middle.js', './leaf.js']
    await assert.rejects(async () => rpc.run(larger, descriptor), /closed simple ring/)
    assert.deepEqual(observed, [])
    const before = requests
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(plan, descriptor))), withOutput)
    assert.equal(requests - before, 1)
  } finally { globalThis.fetch = saved }
})

test('bounded four/five-node rings preserve native ordering, gate outsiders, and reject before effects', () => {
  const compile = (src) => lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js', {
    asyncDag: 'ring-cycle', namespaces: true,
  }))
  for (const [dir, size, status, expected] of [
    ['four', 4, 'ok', [3, 2, 1, 0, 9, 8, 2, 8]],
    ['five', 5, 'FixtureRejection', [4, 3, 2, 1, 0, 9]],
  ]) {
    const source = Object.fromEntries(['c', 'watch', 'sibling', ...Array.from({ length: size }, (_, i) => 'm' + i)]
      .map((m) => ['./' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + dir + '/' + m + '.js', import.meta.url), 'utf8')]))
    const plan = compile(source)
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedEnvelopeBoundedRingCapability)
    const result = runLinkedModuleEnvelope(plan)
    assert.deepEqual({ status: result.status, observed: result.trace.map(([, v]) => v) }, { status, observed: expected })
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native.mjs', import.meta.url)), dir],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual(native, { status, observed: expected })
    for (const bad of ['./m2.js', './sibling.js']) {
      const input = structuredClone(plan)
      input.modules.find((m) => m.url === './m0.js').requests.push(bad)
      assert.throws(() => runLinkedModuleEnvelope(input), /closed simple ring/)
    }
    const ring = (width) => Object.fromEntries([
      ['./c.js', "import { marker } from './m0.js';"],
      ...Array.from({ length: width }, (_, i) => ['./m' + i + '.js',
        "import { marker as unused } from './m" + ((i + 1) % width) + ".js'; export const marker = 1;" + (i ? '' : ' await pause(1);')]),
    ])
    assert.equal(requiredLinkedEnvelopeCapability(compile(ring(8))), linkedEnvelopeBoundedRingCapability)
    assert.throws(() => compile(ring(9)), /Unsupported SCC width/)
  }
})

test('one-chord SCC has native behavior but the one-back-edge evaluator rejects it before any job', () => {
  for (const [fixture, status, observed] of [
    ['chord-ok', 'ok', [3, 9, 8, 2, 1, 0, 2, 0]],
    ['chord-reject', 'FixtureRejection', [3, 9]],
  ]) {
    const src = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (input) => compileStaticGraph(input, './c.js', { asyncDag: 'ring-cycle', namespaces: true })
    assert.throws(() => compile(src), /Ring SCC must be closed/)
    const withoutChord = { ...src, './m2.js': src['./m2.js'].replace("import { val as root } from './m0.js'; ", '') }
    const forged = lowerLinkedModuleEnvelope(compile(withoutChord))
    const m2 = forged.modules.find((m) => m.url === './m2.js')
    m2.requests.unshift('./m0.js')
    assert.throws(() => runLinkedModuleEnvelope(forged), /closed simple ring/)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual(native, { status, observed })
  }
})

test('negotiated live-cell chord dispatch matches native success, reject and TDZ', async () => {
  const expected = [
    ['chord-ok', 'ok', [3, 9, 8, 2, 1, 0, 2, 0]],
    ['chord-reject', 'FixtureRejection', [3, 9]],
    ['chord-tdz', 'ReferenceError', [9]],
  ]
  const output = { module: './c.js', export: 'latest', cell: './m3.js:val', type: 'number' }
  const plans = expected.map(([fixture]) => {
    const src = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    src['./c.js'] += "export { val as latest } from './m3.js';"
    return lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js', { asyncDag: 'chord-cycle', namespaces: true }))
  })
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedChordFormat] }
    run(plan, descriptor) {
      if (requiredLinkedEnvelopeCapability(plan) !== linkedChordFormat) throw Error('Unsupported profile')
      return runLinkedModuleEnvelope(plan, { exportRead: descriptor })
    }
  }
  const endpoint = new Endpoint()
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => newHttpBatchRpcResponse(new Request(url, init), endpoint)
  try {
    const rpc = RPC(http('https://fixture.invalid/chord'))
    assert.deepEqual(await rpc.capabilities(), [linkedChordFormat])
    const results = await Promise.all(plans.map((plan) => rpc.run(plan, output)))
    for (const [i, [fixture, status, observed]] of expected.entries()) {
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('./ring-esm-fixtures/native.mjs', import.meta.url)), fixture],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual(native, { status, observed })
      const options = { exportRead: output }
      const plan = plans[i]
      assert.deepEqual(results[i], runLinkedModuleEnvelope(plan, options))
      const machine = createLinkedModuleStepper(plan, options)
      const fresh = machine.snapshot()
      assert.deepEqual(fresh.queue, [{ kind: 'start', url: './c.js' }])
      assert.throws(() => machine.result(), /still has queued jobs/)
      const start = machine.step()
      assert.equal(start.job.kind, 'start')
      assert.equal(start.after.queue.length, 1)
      assert.equal(start.after.cells.find(({ id }) => id === './m3.js:val').contents.kind,
        fixture === 'chord-tdz' ? 'uninitialized' : 'number')
      assert.throws(() => machine.result(), /still has queued jobs/)
      const settle = machine.step()
      assert.equal(settle.job.kind, 'settle')
      assert.equal(settle.after.queue.length, 0)
      assert.equal(machine.step(), null)
      assert.deepEqual(machine.result(), results[i])
      const witness = (prefix) => ({ format: linkedReplayWitnessFormat, envelope: plan, prefix })
      assert.deepEqual(replayLinkedModulePrefix(plan, witness([]), options).next, start)
      assert.deepEqual(replayLinkedModulePrefix(plan, witness([start]), options).next, settle)
      assert.deepEqual(replayLinkedModulePrefix(plan, witness([start, settle]), options).result, results[i])
      const poisoned = structuredClone(start)
      poisoned.after.cells[0].contents = { kind: 'number', value: 999 }
      assert.throws(() => replayLinkedModulePrefix(plan, witness([poisoned]), options), /prefix mismatch/)
      assert.deepEqual({ status: results[i].status, observed: results[i].trace.map(([, n]) => n) }, native)
    }
    assert.deepEqual(results[0].output, { ...output, value: 8 })
    assert.equal(results[1].output, undefined)
    assert.equal(results[2].output, undefined)
    await assert.rejects(async () => rpc.run({ ...plans[0], format: 'unknown' }, output), /Invalid linked envelope/)
  } finally { globalThis.fetch = saved }
})

test('serial two-await chord jobs match native success and early/late rejection', () => {
  for (const [fixture, status, observed, jobUrls] of [
    ['two-both', 'ok', [3, 9, 8, 2, 1, 0, 7, 2, 7], ['./c.js', './m3.js', './m0.js']],
    ['two-late', 'FixtureRejection', [3, 9, 8, 2, 1, 0], ['./c.js', './m3.js', './m0.js']],
    ['two-early', 'FixtureRejection', [3, 9], ['./c.js', './m3.js']],
  ]) {
    const src = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const plan = lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js', { asyncDag: 'chord-cycle', namespaces: true }))
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedChordTwoAwaitFormat)
    assert.throws(() => requiredLinkedEnvelopeCapability({ ...plan, format: linkedChordFormat }), /await profile mismatch/)
    const machine = createLinkedModuleStepper(plan)
    const prefix = []
    for (const url of jobUrls) {
      const job = machine.step()
      assert.equal(job.job.url, url)
      assert.deepEqual(replayLinkedModulePrefix(plan,
        { format: linkedReplayWitnessFormat, envelope: plan, prefix }).next, job)
      prefix.push(job)
    }
    assert.equal(machine.step(), null)
    const result = machine.result()
    assert.deepEqual(result, runLinkedModuleEnvelope(plan))
    assert.deepEqual({ status: result.status, observed: result.trace.map(([, n]) => n) }, { status, observed })
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual(native, { status, observed })
    if (jobUrls.length === 3) {
      assert.deepEqual(prefix[1].transitions.filter(([tag]) => tag === 'release').map(([, id]) => id),
        ['./m2.js', './m1.js', './m0.js'])
      assert.equal(prefix[1].after.records.find(({ id }) => id === './watch.js').phase, 'async')
    }
    if (fixture === 'two-both') {
      const parallel = structuredClone(plan)
      // Request order enters m1 and m3 as separate DFS branches under m0;
      // two TLA bodies would start before either can settle.
      const root = parallel.modules.find((m) => m.url === './m0.js')
      const chord = parallel.modules.find((m) => m.url === './m2.js')
      root.requests = ['./m1.js', './m3.js']
      chord.requests = ['./m0.js']
      chord.aliases = chord.aliases.filter(([name]) => name === 'root')
      root.steps = root.steps.filter(([tag]) => tag !== 'pause')
      parallel.modules.find((m) => m.url === './m1.js').steps.push(['pause', 1])
      assert.throws(() => requiredLinkedEnvelopeCapability(parallel), /one DFS ancestry chain/)
    }
  }
})

test('parallel chord separates two TLA body reactions from owned settlement and parent release', () => {
  for (const [fixture, status, observed] of [
    ['parallel-ok', 'ok', [2, 3, 9, 6, 8, 1, 0, 6, 0]],
    ['parallel-reject', 'FixtureRejection', [2, 3, 9, 8]],
    ['parallel-right-reject', 'FixtureRejection', [2, 3, 9, 6, 1]],
  ]) {
    const src = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const plan = lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js', { asyncDag: 'parallel-chord-cycle', namespaces: true }))
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedChordParallelFormat)
    assert.throws(() => requiredLinkedEnvelopeCapability({ ...plan, format: linkedChordTwoAwaitFormat }), /one DFS ancestry chain/)
    const machine = createLinkedModuleStepper(plan)
    const prefix = []
    while (true) {
      const job = machine.step()
      if (!job) break
      assert.deepEqual(replayLinkedModulePrefix(plan,
        { format: linkedReplayWitnessFormat, envelope: plan, prefix }).next, job)
      prefix.push(job)
    }
    assert.deepEqual(prefix.map(({ job }) => [job.kind, job.url]), [
      ['start', './c.js'], ['resume', './m2.js'], ['resume', './m3.js'], ['settle', './m2.js'], ['settle', './m3.js'],
    ])
    assert.equal(prefix[0].after.records.find(({ id }) => id === './m0.js').pending, 2)
    assert.equal(prefix[2].after.cells.find(({ id }) => id === './m3.js:val').contents.value, fixture === 'parallel-right-reject' ? 3 : 8)
    assert.deepEqual(prefix.slice(1, 3).flatMap(({ transitions }) => transitions), [])
    const release = (step) => step.transitions.filter(([tag]) => tag === 'release').map(([, id]) => id)
    assert.deepEqual(release(prefix[3]), fixture === 'parallel-reject' ? [] : ['./m1.js'])
    assert.deepEqual(release(prefix[4]), status === 'ok' ? ['./m0.js', './watch.js', './c.js'] : [])
    const result = machine.result()
    assert.deepEqual(result, runLinkedModuleEnvelope(plan))
    assert.deepEqual({ status: result.status, observed: result.trace.map(([, n]) => n) }, { status, observed })
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual(native, { status, observed })
  }
})

test('two chord SCC preserves duplicate async dependency paths without duplicate body release', () => {
  for (const [fixture, status, observed] of [
    ['twochord-ok', 'ok', [3, 9, 8, 2, 8, 1, 0, 2, 0]],
    ['twochord-reject', 'FixtureRejection', [3, 9]],
  ]) {
    const src = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (input, asyncDag = 'two-chord-cycle') =>
      lowerLinkedModuleEnvelope(compileStaticGraph(input, './c.js', { asyncDag, namespaces: true }))
    const plan = compile(src)
    assert.equal(describeLinkedModuleCapability(plan).topology, 'spanning-cycle-two-chords')
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedTwoChordFormat)
    assert.throws(() => compile(src, 'chord-cycle'), /Expected exactly one chord/)
    const machine = createLinkedModuleStepper(plan)
    const start = machine.step()
    assert.equal(start.after.records.find(({ id }) => id === './m1.js').pending, 2)
    assert.ok(start.transitions.some(([tag, dep, parent]) => tag === 'parent' && dep === './m3.js' && parent === './m1.js'))
    assert.ok(start.transitions.some(([tag, dep, parent]) => tag === 'parent' && dep === './m2.js' && parent === './m1.js'))
    const settle = machine.step()
    const release = settle.transitions.filter(([tag]) => tag === 'release').map(([, id]) => id)
    assert.deepEqual(release, status === 'ok' ? ['./m2.js', './m1.js', './m0.js', './watch.js', './c.js'] : [])
    assert.deepEqual(replayLinkedModulePrefix(plan, {
      format: linkedReplayWitnessFormat, envelope: plan, prefix: [start],
    }).next, settle)
    assert.equal(machine.step(), null)
    assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan))
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual(native, { status, observed })
    assert.deepEqual({ status: machine.result().status, observed: machine.result().trace.map(([, n]) => n) }, native)
    const outside = structuredClone(plan)
    outside.modules.find((m) => m.url === './m3.js').requests.push('./sibling.js')
    assert.throws(() => createLinkedModuleStepper(outside), /Chord SCC must be closed/)
    const third = structuredClone(plan)
    third.modules.find((m) => m.url === './m3.js').requests.push('./m2.js')
    assert.throws(() => createLinkedModuleStepper(third), /Expected exactly two chords/)
  }
  const figureEight = {
    './c.js': "import { x as a } from './m1.js'; import { x as b } from './m2.js'; export const x = 0;",
    './m1.js': "import { x as a } from './c.js'; import { x as b } from './m3.js'; export const x = 1;",
    './m2.js': "import { x as a } from './c.js'; export const x = 2; await pause(1);",
    './m3.js': "import { x as a } from './m1.js'; export const x = 3;",
  }
  assert.throws(() => lowerLinkedModuleEnvelope(compileStaticGraph(figureEight, './c.js',
    { asyncDag: 'two-chord-cycle', namespaces: true })), /requires a spanning directed cycle/)
})

test('two-chord topology has explicit lower and upper width bounds', () => {
  const plan = (width) => lowerLinkedModuleEnvelope(compileStaticGraph(Object.fromEntries(
    Array.from({ length: width }, (_, i) => ['./m' + i + '.js',
      "import { x as next } from './m" + ((i + 1) % width) + ".js';" +
      (i <= 1 ? "import { x as chord } from './m" + ((i + 2) % width) + ".js';" : '') +
      'export const x = ' + i + '; observe(x);' + (i === width - 1 ? 'await pause(1);' : '')]),
  ), './m0.js', { asyncDag: 'two-chord-cycle', namespaces: true }))
  for (const width of [3, 5]) {
    const graph = plan(width)
    assert.equal(describeLinkedModuleCapability(graph).sccWidth, width)
    assert.deepEqual(runLinkedModuleEnvelope(graph).trace.map(([, value]) => value),
      Array.from({ length: width }, (_, i) => width - i - 1))
  }
  assert.throws(() => plan(6), /Chord SCC width unsupported/)
})

test('non-Hamiltonian figure-eight retains independent lobe execution and live output gate', () => {
  for (const [fixture, status, observed] of [
    ['eight-ok', 'ok', [1, 3, 3, 2, 9, 8, 8, 2, 2, 0]],
    ['eight-reject', 'FixtureRejection', [1, 3, 3, 2, 9]],
    ['eight-tdz', 'ReferenceError', [1, 3, 3, 2, 9]],
  ]) {
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const plan = lowerLinkedModuleEnvelope(compileStaticGraph(sources, './c.js', { asyncDag: 'figure-eight-cycle', namespaces: true }))
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedFigureEightFormat)
    assert.equal(describeLinkedModuleCapability(plan).topology, 'figure-eight')
    const spec = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'number' }
    const opts = { exportRead: spec }
    const machine = createLinkedModuleStepper(plan, opts)
    const start = machine.step()
    const settle = machine.step()
    assert.equal(start.after.records.find(({ id }) => id === './m2.js').root, './m0.js')
    assert.equal(start.after.records.find(({ id }) => id === './m2.js').phase, 'ok')
    assert.equal(start.after.records.find(({ id }) => id === './watch.js').phase, 'async')
    assert.deepEqual(replayLinkedModulePrefix(plan, {
      format: linkedReplayWitnessFormat, envelope: plan, prefix: [start],
    }, opts).next, settle)
    assert.equal(machine.step(), null)
    const result = machine.result()
    assert.deepEqual(result, runLinkedModuleEnvelope(plan, opts))
    assert.deepEqual(result.output, status === 'ok' ? { ...spec, value: 8 } : undefined)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual(native, { status, observed })
    assert.deepEqual({ status: result.status, observed: result.trace.map(([, n]) => n) }, native)
    const wrongDegree = structuredClone(plan)
    wrongDegree.modules.find(({ url }) => url === './m1.js').requests = ['./m2.js']
    wrongDegree.modules.find(({ url }) => url === './m1.js').aliases = []
    assert.throws(() => requiredLinkedEnvelopeCapability(wrongDegree), /one shared cycle hub/)
  }
})

test('one structural SCC capability admits legacy controls and held-out three-lobe topology', () => {
  const cases = [
    ['four', 'ring-cycle'], ['chord-ok', 'chord-cycle'], ['chord-reject', 'chord-cycle'],
    ['eight-ok', 'figure-eight-cycle'], ['eight-tdz', 'figure-eight-cycle'],
    ['rosette-ok', null], ['rosette-reject', null],
  ]
  for (const [fixture, legacy] of cases) {
    const src = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (mode) => lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js', { asyncDag: mode, namespaces: true }))
    const plan = compile('closed-scc')
    const info = describeLinkedModuleCapability(plan)
    assert.deepEqual([info.capability, info.family, info.sccWidth, info.awaits, info.deferredImports],
      [linkedStructuralSccFormat, 'closed-scc', 4, 1, 0])
    const machine = createLinkedModuleStepper(plan)
    const start = machine.step(), settle = machine.step()
    assert.equal(machine.step(), null)
    assert.deepEqual(replayLinkedModulePrefix(plan, {
      format: linkedReplayWitnessFormat, envelope: plan, prefix: [start],
    }).next, settle)
    const result = machine.result()
    if (legacy) assert.deepEqual(result, runLinkedModuleEnvelope(compile(legacy)))
    else {
      const extra = structuredClone(plan)
      for (const [from, to] of [['m1', 'm2'], ['m2', 'm3']]) {
        extra.modules.find(({ url }) => url === './' + from + '.js').requests.push('./' + to + '.js')
      }
      assert.throws(() => requiredLinkedEnvelopeCapability(extra), /internal edge budget exceeded/)
      const open = structuredClone(plan)
      open.modules.find(({ url }) => url === './m1.js').requests.push('./sibling.js')
      assert.throws(() => createLinkedModuleStepper(open), /SCC must be closed/)
      assert.throws(() => compile('figure-eight-cycle'), /Expected exactly one chord|Chord SCC must be closed/)
      assert.throws(() => compile('two-chord-cycle'), /requires a spanning directed cycle/)
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ status: result.status, observed: result.trace.map(([, n]) => n) }, native)
  }
  const sources = {
    './c.js': "import { x as a } from './a.js'; export const x = 0; await pause(1);",
    './a.js': "import { x as a } from './c.js'; export const x = 1; await pause(1);",
  }
  const two = lowerLinkedModuleEnvelope(compileStaticGraph(sources, './c.js', { asyncDag: 'closed-scc', namespaces: true }))
  assert.throws(() => requiredLinkedEnvelopeCapability({ ...two, format: linkedStructuralSccFormat }), /await profile mismatch/)
})

test('two-await structural SCC derives parallel or cross-branch serial ownership from DFS', () => {
  for (const [fixture, topology, expectedJobs] of [
    ['rosette-two-parallel', 'parallel', ['start:c', 'resume:m1', 'resume:m2', 'settle:m1', 'settle:m2']],
    ['rosette-two-reject', 'parallel', ['start:c', 'resume:m1', 'resume:m2', 'settle:m1', 'settle:m2']],
    ['rosette-two-serial', 'serial', ['start:c', 'resume:m1', 'settle:m1', 'resume:m2', 'settle:m2']],
  ]) {
    const src = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const plan = lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js', { asyncDag: 'closed-scc', namespaces: true }))
    const advertised = describeLinkedModuleCapability(plan)
    assert.equal(advertised.capability, linkedStructuralTwoAwaitUnifiedFormat)
    assert.deepEqual(advertised.awaitPlan, {
      owners: [{ module: './m1.js', occurrences: 1 }, { module: './m2.js', occurrences: 1 }],
      initiallyReady: topology === 'parallel' ? ['./m1.js', './m2.js'] : ['./m1.js'],
      resuspends: false,
    })
    assert.equal(describeLinkedModuleCapability({ ...plan, format: linkedStructuralTwoAwaitFormat }).awaitPlan, undefined)
    const forged = structuredClone(advertised)
    forged.awaitPlan.initiallyReady.reverse()
    if (topology === 'serial') forged.awaitPlan.initiallyReady.push('./m2.js')
    assert.throws(() => runLinkedModuleDispatch({ envelope: plan, descriptor: forged }), /descriptor mismatch/)
    assert.deepEqual(runLinkedModuleDispatch({ envelope: plan, descriptor: advertised }),
      runLinkedModuleEnvelope({ ...plan, format: linkedStructuralTwoAwaitFormat }))
    assert.equal(advertised.topology, 'bounded-closed-scc-' + topology)
    assert.equal(advertised.reactions, 'split')
    const machine = createLinkedModuleStepper(plan)
    const prefix = []
    for (const label of expectedJobs) {
      const job = machine.step()
      assert.equal(job.job.kind + ':' + job.job.url.slice(2, -3), label)
      assert.deepEqual(replayLinkedModulePrefix(plan, {
        format: linkedReplayWitnessFormat, envelope: plan, prefix,
      }).next, job)
      prefix.push(job)
    }
    assert.equal(machine.step(), null)
    const result = machine.result()
    assert.deepEqual(result, runLinkedModuleEnvelope(plan))
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ status: result.status, observed: result.trace.map(([, n]) => n) }, native)
    assert.equal(prefix[0].after.queue.length, topology === 'parallel' ? 2 : 1)
    if (topology === 'serial') {
      assert.ok(prefix[0].transitions.some(([tag, dep, parent]) => tag === 'parent' && dep === './m1.js' && parent === './m2.js'))
      assert.ok(prefix[2].transitions.some(([tag, parent]) => tag === 'release' && parent === './m2.js'))
    }
    const sameBody = structuredClone(plan)
    sameBody.modules.find(({ url }) => url === './m2.js').steps =
      sameBody.modules.find(({ url }) => url === './m2.js').steps.filter(([tag]) => tag !== 'pause')
    sameBody.modules.find(({ url }) => url === './m1.js').steps.push(['pause', 1])
    assert.throws(() => createLinkedModuleStepper({ ...sameBody, format: linkedStructuralTwoAwaitFormat }), /await profile mismatch/)
    assert.equal(describeLinkedModuleCapability(sameBody).awaitPlan.resuspends, true)
  }
})

test('same-body sequential awaits retain one module settlement and real program counter', () => {
  for (const [fixture, success] of [['rosette-sequential', true], ['rosette-sequential-reject', false]]) {
    const src = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const plan = lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js', { asyncDag: 'closed-scc', namespaces: true }))
    const descriptor = describeLinkedModuleCapability(plan)
    assert.equal(descriptor.capability, linkedStructuralTwoAwaitUnifiedFormat)
    assert.deepEqual(descriptor.awaitPlan, { owners: [{ module: './m1.js', occurrences: 2 }],
      initiallyReady: ['./m1.js'], resuspends: true })
    assert.deepEqual(runLinkedModuleDispatch({ envelope: plan, descriptor }),
      runLinkedModuleEnvelope({ ...plan, format: linkedStructuralSequentialAwaitFormat }))
    assert.throws(() => runLinkedModuleDispatch({ envelope: plan, descriptor: {
      ...descriptor, awaitPlan: { ...descriptor.awaitPlan, resuspends: false },
    } }), /descriptor mismatch/)
    assert.throws(() => requiredLinkedEnvelopeCapability({ ...plan, format: linkedStructuralTwoAwaitFormat }), /await profile mismatch/)
    const port = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'number' }
    const options = { exportRead: port }
    const machine = createLinkedModuleStepper(plan, options)
    const prefix = []
    for (const kind of ['start', 'resume', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.equal(step.job.url, kind === 'start' ? './c.js' : './m1.js')
      assert.deepEqual(replayLinkedModulePrefix(plan, {
        format: linkedReplayWitnessFormat, envelope: plan, prefix,
      }, options).next, step)
      prefix.push(step)
    }
    const [start, first, second, settle] = prefix
    const body = (step) => step.after.records.find(({ id }) => id === './m1.js')
    const hub = (step) => step.after.records.find(({ id }) => id === './m0.js')
    assert.deepEqual(prefix.map((step) => body(step).pc), [3, 6, success ? 8 : 6, success ? 8 : 6])
    assert.deepEqual(first.transitions, [['resuspend', './m1.js', 6]])
    assert.equal(first.after.queue[0].kind, 'resume')
    assert.equal(second.after.queue[0].kind, 'settle')
    for (const step of [start, first, second]) assert.equal(hub(step).pending, 1)
    assert.equal(prefix.flatMap(({ signals }) => signals)
      .filter(({ kind, cell }) => kind === 'init' && cell === './m1.js:val').length, 1)
    assert.equal(settle.transitions.filter(([tag, id]) => tag === 'release' && id === './m0.js').length, success ? 1 : 0)
    assert.equal(machine.step(), null)
    const result = machine.result()
    assert.deepEqual(runLinkedModuleEnvelope(plan, options), result)
    assert.deepEqual(result.output, success ? { ...port, value: 10 } : undefined)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ status: result.status, observed: result.trace.map(([, value]) => value) }, native)
  }
})

test('bounded fixture replies resolve the later active owner first, without forging settlement', () => {
  const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
    './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/rosette-two-parallel/' + m + '.js', import.meta.url), 'utf8'),
  ]))
  const compile = (input) => lowerLinkedModuleEnvelope(compileStaticGraph(input, './c.js', { asyncDag: 'closed-scc', namespaces: true }))
  const plan = compile(sources)
  const reply = (owner, fulfilled = true) => ({ owner: './' + owner + '.js', fulfilled })
  for (const fulfilled of [true, false]) {
    const options = { fixtureReplies: [reply('m2'), reply('m1', fulfilled)] }
    const machine = createLinkedModuleStepper(plan, options)
    const prefix = []
    for (const [kind, owner] of [['start', 'c'], ['resume', 'm2'], ['settle', 'm2'], ['resume', 'm1'], ['settle', 'm1']]) {
      const step = machine.step()
      assert.deepEqual([step.job.kind, step.job.url], [kind, './' + owner + '.js'])
      assert.deepEqual(replayLinkedModulePrefix(plan, {
        format: linkedReplayWitnessFormat, envelope: plan, prefix,
      }, options).next, step)
      prefix.push(step)
    }
    assert.equal(machine.step(), null)
    const result = machine.result()
    assert.equal(prefix[0].after.records.find(({ id }) => id === './m0.js').pending, 2)
    assert.equal(prefix[2].after.records.find(({ id }) => id === './m0.js').pending, 1)
    assert.equal(prefix[2].after.records.find(({ id }) => id === './watch.js').phase, 'async')
    assert.deepEqual(result, runLinkedModuleEnvelope(plan, options))
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/manual-replies.mjs', import.meta.url)),
      fulfilled ? 'reverse' : 'reverse-reject'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ status: result.status, observed: result.trace.map(([, n]) => n) }, native)
  }
  assert.deepEqual(runLinkedModuleEnvelope(plan).trace.map(([, n]) => n), [3, 1, 2, 9, 8, 7, 8, 7, 3, 7, 0])
  assert.throws(() => createLinkedModuleStepper(plan, { fixtureReplies: [reply('m2'), reply('m2')] }), /Invalid fixture reply occurrence sequence/)
  assert.throws(() => createLinkedModuleStepper(plan, { fixtureReplies: [reply('watch'), reply('m1')] }), /Invalid fixture reply sequence/)
  // This owner appears ready structurally but its TLA body encounters TDZ
  // before awaiting. Its actual job cannot be redirected by the script.
  const inactive = compile({ ...sources, './m2.js': sources['./m2.js'].replace('await pause(1);', 'observe(hub); await pause(1);') })
  const machine = createLinkedModuleStepper(inactive, { fixtureReplies: [reply('m2'), reply('m1')] })
  assert.equal(machine.step().job.kind, 'start')
  assert.equal(machine.step().job.kind, 'settle') // actual TDZ, no fixture consumed
  const before = machine.snapshot()
  assert.throws(() => machine.step(), /Fixture reply targets an inactive await owner/)
  assert.deepEqual(machine.snapshot(), before)
})

test('manual sequential fixture replies address actual distinct suspension occurrences', () => {
  const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
    './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/rosette-sequential/' + m + '.js', import.meta.url), 'utf8'),
  ]))
  const plan = lowerLinkedModuleEnvelope(compileStaticGraph(sources, './c.js', { asyncDag: 'closed-scc', namespaces: true }))
  const reply = (occurrence, fulfilled = true) => ({ owner: './m1.js', occurrence, fulfilled })
  for (const fulfilled of [true, false]) {
    const options = { fixtureReplies: [reply(1), reply(2, fulfilled)] }
    const machine = createLinkedModuleStepper(plan, options)
    const prefix = []
    for (const [kind, occurrence] of [['start', undefined], ['resume', 1], ['resume', 2], ['settle', undefined]]) {
      const step = machine.step()
      assert.deepEqual([step.job.kind, step.job.occurrence], [kind, occurrence])
      assert.deepEqual(replayLinkedModulePrefix(plan, {
        format: linkedReplayWitnessFormat, envelope: plan, prefix,
      }, options).next, step)
      prefix.push(step)
    }
    const [start, first, second] = prefix
    assert.equal(first.after.queue[0].occurrence, 2)
    for (const step of [start, first, second]) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
    assert.equal(machine.step(), null)
    const result = machine.result()
    const observed = ({ signals }) => signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/manual-sequential-replies.mjs', import.meta.url)), fulfilled ? 'success' : 'reject'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ status: result.status, observed: result.trace.map(([, n]) => n),
      firstPending: observed(start), secondPending: [...observed(start), ...observed(first)] }, native)
  }
  for (const scripted of [[reply(1), reply(1)], [reply(2), reply(1)], [reply(1), reply(3)]]) {
    assert.throws(() => createLinkedModuleStepper(plan, { fixtureReplies: scripted }), /occurrence sequence/)
  }
  assert.throws(() => createLinkedModuleStepper(plan, { fixtureReplies: [reply(1), { ...reply(2), owner: './watch.js' }] }),
    /Invalid fixture reply sequence/)
})

test('intrinsic settled Promise TLA preserves scalar rejection and separate module settlement', () => {
  for (const fixture of ['promise-ok', 'promise-reject']) {
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (source) => lowerLinkedModuleEnvelope(compileStaticGraph(source, './c.js',
      { asyncDag: 'intrinsic-promise-scc', namespaces: true }))
    const plan = compile(sources)
    assert.equal(describeLinkedModuleCapability(plan).capability, linkedIntrinsicPromiseFormat)
    const port = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'number' }
    const options = { exportRead: port }
    const machine = createLinkedModuleStepper(plan, options)
    const prefix = []
    for (const kind of ['start', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix },
        options).next, step)
      prefix.push(step)
    }
    assert.equal(prefix[1].job.scalar, 42)
    assert.ok(prefix[0].signals.some(({ kind, module }) => kind === 'observe' && module === './sibling.js'))
    assert.equal(prefix[1].after.records.find(({ id }) => id === './m0.js').pending, 1)
    assert.equal(machine.step(), null)
    const result = machine.result()
    assert.deepEqual(result, runLinkedModuleEnvelope(plan, options))
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-intrinsic-promise.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { trace, output, ...completion } = result
    assert.deepEqual({ ...completion, observed: trace.map(([, n]) => n) }, native)
    assert.deepEqual(output, fixture === 'promise-ok' ? { ...port, value: 8 } : undefined)
    if (fixture === 'promise-ok') {
      for (const expression of ["Promise['resolve'](42)", 'Promise.resolve({ then: f })',
        'Promise.resolve(val)', 'Promise.resolve?.(42)', 'Promise.resolve(10000)', 'other.resolve(42)']) {
        assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('Promise.resolve(42)', expression) }))
      }
      assert.throws(() => compile({ ...sources, './m1.js': 'const Promise = fake; ' + sources['./m1.js'] }))
      assert.throws(() => compile({ ...sources, './m1.js': 'Promise.resolve = fake; ' + sources['./m1.js'] }))
      assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedStructuralSccFormat }), /Invalid linked intrinsic promise await/)
      assert.throws(() => createLinkedModuleStepper(plan, { fixtureReplies: [] }), /Invalid fixture reply sequence/)
    }
  }
})

test('intrinsic then reaction is a distinct scalar job and preserves rejection without handler', () => {
  for (const fixture of ['then-ok', 'then-reject']) {
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (source) => lowerLinkedModuleEnvelope(compileStaticGraph(source, './c.js',
      { asyncDag: 'intrinsic-then-scc', namespaces: true }))
    const plan = compile(sources)
    assert.equal(describeLinkedModuleCapability(plan).capability, linkedIntrinsicThenFormat)
    const port = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'number' }
    const options = { exportRead: port }
    const machine = createLinkedModuleStepper(plan, options)
    const prefix = []
    for (const kind of ['start', 'then', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix },
        options).next, step)
      prefix.push(step)
    }
    assert.ok(prefix[0].signals.some(({ kind, module }) => kind === 'observe' && module === './sibling.js'))
    assert.deepEqual(prefix[1].signals, [])
    assert.equal(prefix[1].job.scalar, 42)
    assert.equal(prefix[1].job.increment, 5)
    for (const step of prefix.slice(0, 3)) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
    assert.equal(machine.step(), null)
    const result = machine.result()
    assert.deepEqual(result, runLinkedModuleEnvelope(plan, options))
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-intrinsic-promise.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { reactionScalar, ...nativeResult } = native
    const { trace, output, ...completion } = result
    assert.deepEqual({ ...completion, observed: trace.map(([, n]) => n) }, nativeResult)
    assert.equal(prefix[2].job.scalar, reactionScalar ?? nativeResult.rejection)
    assert.deepEqual(output, fixture === 'then-ok' ? { ...port, value: 8 } : undefined)
    if (fixture === 'then-ok') {
      for (const expression of ["Promise.resolve(42)['then'](x => x + 5)",
        'Promise.resolve(42).then(x => x + val)', 'Promise.resolve(42).then(x => z + 5)',
        'Promise.resolve(42).then(x => observe(x))', 'Promise.resolve(42).then(x => x + 1, x => x + 2)',
        'Promise.resolve(42).then(async x => x + 5)', 'Promise.resolve(42).then?.(x => x + 5)',
        'Promise.resolve(42).then(x => ({ then: x }))', 'Promise.resolve(42).then(x => x + 5).then(x => x + 5)']) {
        assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('Promise.resolve(42).then(x => x + 5)', expression) }))
      }
      assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedIntrinsicPromiseFormat }), /Invalid linked intrinsic then await/)
    }
  }
})

test('intrinsic two-arm reaction selects only one data recipe and gates settlement', () => {
  for (const [fixture, arm, action] of [
    ['branch-fulfill', 'fulfill', 'add'], ['branch-recover', 'reject', 'add'],
    ['branch-pass', 'reject', 'pass'], ['branch-rethrow', 'reject', 'throw-input'], ['branch-throw', 'fulfill', 'throw'],
  ]) {
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (source) => lowerLinkedModuleEnvelope(compileStaticGraph(source, './c.js',
      { asyncDag: 'intrinsic-branch-scc', namespaces: true }))
    const plan = compile(sources)
    assert.equal(describeLinkedModuleCapability(plan).capability, linkedIntrinsicBranchFormat)
    const machine = createLinkedModuleStepper(plan)
    const prefix = []
    for (const kind of ['start', 'then', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }).next, step)
      prefix.push(step)
    }
    assert.deepEqual(prefix[1].transitions, [['select-handler', './m1.js', arm, action]])
    for (const step of prefix.slice(0, 3)) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
    const result = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-intrinsic-promise.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { reactionScalar, ...nativeResult } = native
    const { trace, ...completion } = result
    assert.deepEqual({ ...completion, observed: trace.map(([, n]) => n) }, nativeResult)
    assert.equal(prefix[2].job.scalar, reactionScalar ?? nativeResult.rejection)
    assert.equal(prefix[3].transitions.some(([tag]) => tag === 'release'), native.status === 'ok')
    assert.deepEqual(result, runLinkedModuleEnvelope(plan))
    if (fixture === 'branch-pass') {
      assert.throws(() => compile({ ...sources, './m1.js': 'const undefined = 1; ' + sources['./m1.js'] }),
        /requires unshadowed undefined/)
      assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace(
        'undefined)', 'e => { throw other; })') }), /Expected bounded scalar throw/)
      const malformed = structuredClone(plan)
      malformed.modules.find(({ url }) => url === './m1.js').steps.find(([op]) => op === 'promise-branch-await')[4] = ['call', 1]
      assert.throws(() => createLinkedModuleStepper(malformed), /Invalid linked intrinsic branch await/)
    }
  }
})

test('two bounded intrinsic reaction stages preserve intermediate rejection and late recovery', () => {
  for (const [fixture, intermediate, actions] of [
    ['chain-recover', 7, ['throw', 'add']], ['chain-reject', 42, ['pass', 'pass']],
  ]) {
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (source) => lowerLinkedModuleEnvelope(compileStaticGraph(source, './c.js',
      { asyncDag: 'intrinsic-chain-scc', namespaces: true }))
    const plan = compile(sources)
    assert.equal(describeLinkedModuleCapability(plan).capability, linkedIntrinsicChainFormat)
    const machine = createLinkedModuleStepper(plan)
    const prefix = []
    for (const kind of ['start', 'then', 'then', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }).next, step)
      prefix.push(step)
    }
    assert.deepEqual(prefix.slice(1,3).map(({ job }) => job.stage), [1, 2])
    assert.deepEqual(prefix.slice(1,3).map(({ transitions }) => transitions[0][3]), actions)
    assert.equal(prefix[2].job.scalar, intermediate)
    assert.equal(prefix[2].job.outcome, false)
    for (const step of prefix.slice(0,4)) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
    assert.equal(machine.step(), null)
    const { trace, ...completion } = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-intrinsic-promise.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { reactionScalar, ...nativeResult } = native
    assert.equal(prefix[3].job.scalar, reactionScalar ?? nativeResult.rejection)
    assert.deepEqual({ ...completion, observed: trace.map(([, n]) => n) }, nativeResult)
    assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('throw 999', 'throw other') }),
      /Expected bounded scalar throw/)
    assert.throws(() => createLinkedModuleStepper(plan, { fixtureReplies: [] }), /Invalid fixture reply sequence/)
  }
})

test('bounded chain replays three native stages and independently admits one through four', () => {
  const base = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
    './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/chain-three/' + m + '.js', import.meta.url), 'utf8'),
  ]))
  const compile = (src) => lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js',
    { asyncDag: 'intrinsic-bounded-chain-scc', namespaces: true }))
  const plan = compile(base)
  assert.equal(requiredLinkedEnvelopeCapability(plan), linkedBoundedChainFormat)
  const machine = createLinkedModuleStepper(plan), prefix = []
  for (const kind of ['start', 'then', 'then', 'then', 'resume', 'settle']) {
    const step = machine.step()
    assert.equal(step.job.kind, kind)
    assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }).next, step)
    prefix.push(step)
  }
  assert.deepEqual(prefix.slice(1,4).map(({ job, transitions }) =>
    [job.stage, job.outcome, job.scalar, transitions[0][3]]),
  [[1, true, 42, 'throw'], [2, false, 7, 'pass'], [3, false, 7, 'add']])
  for (const step of prefix.slice(0,5)) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('./ring-esm-fixtures/native-intrinsic-promise.mjs', import.meta.url)), 'chain-three'],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ status: machine.result().status, observed: machine.result().trace.map(([, n]) => n),
    reactionScalar: prefix[4].job.scalar }, native)
  const bounded = (n) => ({ ...base, './m1.js': base['./m1.js'].replace(/await Promise[^;]*[\s\S]*?\); val/,
    'await Promise.resolve(42)' + '.then(x => x + 1)'.repeat(n) + '; val') })
  for (const n of [1, 4]) assert.equal(runLinkedModuleEnvelope(compile(bounded(n))).status, 'ok')
  assert.throws(() => compile(bounded(5)), /Exceeded intrinsic chain stage bound/)
  assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedIntrinsicChainFormat }), /Invalid linked intrinsic chain await/)
  const malformed = structuredClone(plan)
  const op = malformed.modules.find(({ url }) => url === './m1.js').steps.find(([tag]) => tag === 'promise-chain-await')
  op[3][2][0] = ['call', 1] // dormant even though this recipe would not be selected
  assert.throws(() => createLinkedModuleStepper(malformed), /Invalid linked intrinsic chain await/)
})

test('pristine intrinsic adoption owns two extra native turns before the downstream reaction', () => {
  const fixture = (dir) => Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
    './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + dir + '/' + m + '.js', import.meta.url), 'utf8'),
  ]))
  const compile = (src, asyncDag) => lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js', { asyncDag, namespaces: true }))
  const source = fixture('adopt-ok')
  const plan = compile(source, 'intrinsic-adoption-scc')
  assert.equal(requiredLinkedEnvelopeCapability(plan), linkedAdoptingChainFormat)
  const native = (mode) => JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('./ring-esm-fixtures/native-intrinsic-adoption.mjs', import.meta.url)), mode],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  const machine = createLinkedModuleStepper(plan), prefix = []
  for (const kind of ['start', 'then', 'adopt', 'forward', 'then', 'resume', 'settle']) {
    const step = machine.step()
    assert.equal(step.job.kind, kind)
    assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }).next, step)
    prefix.push(step)
  }
  const adopted = native('adopt'), scalar = native('scalar')
  const control = compile(fixture('adopt-control'), 'intrinsic-bounded-chain-scc')
  const direct = runLinkedModuleEnvelope(control)
  assert.deepEqual(machine.result(), direct)
  assert.deepEqual(direct.trace.map(([, n]) => n), adopted.observed)
  assert.deepEqual(adopted.observed, scalar.observed)
  assert.equal(adopted.bodyAt - scalar.bodyAt, prefix.filter(({ job }) => ['adopt', 'forward'].includes(job.kind)).length)
  assert.equal(prefix[5].job.scalar, adopted.scalar)
  assert.equal(prefix[5].job.scalar, 48)
  for (const step of prefix.slice(0,6)) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
  assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedBoundedChainFormat }), /Invalid linked intrinsic chain await/)
  for (const bad of ['other.resolve(x + 5)', 'Promise.reject(x + 5)', "Promise['resolve'](x + 5)", 'Promise.resolve({ then: x })']) {
    assert.throws(() => compile({ ...source, './m1.js': source['./m1.js'].replace('Promise.resolve(x + 5)', bad) }, 'intrinsic-adoption-scc'))
  }
})

test('rejected intrinsic adoption forwards once and delays late recovery versus direct throw', () => {
  const fixture = (dir) => Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
    './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + dir + '/' + m + '.js', import.meta.url), 'utf8'),
  ]))
  const compile = (src, asyncDag) => lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js', { asyncDag, namespaces: true }))
  const source = fixture('adopt-reject')
  const plan = compile(source, 'intrinsic-adoption-outcome-scc')
  assert.equal(requiredLinkedEnvelopeCapability(plan), linkedAdoptingOutcomeFormat)
  const machine = createLinkedModuleStepper(plan), prefix = []
  for (const kind of ['start', 'then', 'adopt', 'forward', 'then', 'resume', 'settle']) {
    const step = machine.step()
    assert.equal(step.job.kind, kind)
    assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }).next, step)
    prefix.push(step)
  }
  assert.deepEqual(prefix.slice(2,5).map(({ job }) => [job.outcome, job.scalar]), [[false, 12], [false, 12], [false, 12]])
  assert.deepEqual(prefix[4].transitions, [['select-handler', './m1.js', 'reject', 'add']])
  assert.equal(prefix[5].job.scalar, 42)
  for (const step of prefix.slice(0,6)) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
  const native = (mode) => JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('./ring-esm-fixtures/native-intrinsic-adoption.mjs', import.meta.url)), mode],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  const rejected = native('reject'), direct = native('throw')
  assert.equal(rejected.bodyAt - direct.bodyAt, 2)
  assert.equal(rejected.scalar, direct.scalar)
  assert.equal(rejected.scalar, prefix[5].job.scalar)
  assert.deepEqual(machine.result().trace.map(([, n]) => n), rejected.observed)
  assert.deepEqual(machine.result(), runLinkedModuleEnvelope(compile(fixture('direct-throw'), 'intrinsic-bounded-chain-scc')))
  assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedAdoptingChainFormat }), /Invalid linked intrinsic chain await/)
  assert.throws(() => compile({ ...source, './m1.js': source['./m1.js'].replace('Promise.reject(x + 5)', 'Promise.reject(Promise.resolve(x + 5))') },
    'intrinsic-adoption-outcome-scc'), /Expected scalar parameter plus integer literal/)
})

test('scalar finally restores prior outcome after native cleanup turns; throwing cleanup replaces it', () => {
  const native = (fixture) => JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('./ring-esm-fixtures/native-intrinsic-finally.mjs', import.meta.url)), fixture],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  for (const fixture of ['finally-ok', 'finally-reject', 'finally-throw']) {
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (source) => lowerLinkedModuleEnvelope(compileStaticGraph(source, './c.js',
      { asyncDag: 'intrinsic-finally-scc', namespaces: true }))
    const plan = compile(sources)
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedIntrinsicFinallyFormat)
    const machine = createLinkedModuleStepper(plan), prefix = []
    const cleanup = fixture !== 'finally-throw' ? ['cleanup-thunk', 'adopt-cleanup', 'forward'] : []
    for (const kind of ['start', 'finally', ...cleanup, 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }).next, step)
      prefix.push(step)
    }
    if (cleanup.length) assert.deepEqual(prefix[1].after.queue.map(({ kind }) => kind), ['cleanup-thunk', 'adopt-cleanup'])
    for (const step of prefix.slice(0,-1)) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
    const result = machine.result()
    const { bodyAt, scalar, ...control } = native(fixture)
    assert.deepEqual({ status: result.status, observed: result.trace.map(([, n]) => n),
      ...(result.rejection === undefined ? {} : { rejection: result.rejection }) }, control)
    assert.equal(prefix.at(-2).job.scalar, scalar ?? control.rejection)
    if (fixture === 'finally-ok') {
      // The cleanup thunk and adoption are queued together, so the
      // recurring native marker sees two extra turns, not three.
      assert.deepEqual([bodyAt, native('finally-control').bodyAt], [4, 2])
      const op = sources['./m1.js']
      for (const bad of ['() => Promise.resolve(7)', '() => ({ then: f })', 'x => x + 7', 'async () => 7']) {
        assert.throws(() => compile({ ...sources, './m1.js': op.replace('() => 7', bad) }))
      }
    }
  }
})

test('intrinsic Promise.all owns per-input reactions and settles once with ordered data', () => {
  for (const fixture of ['all-ok', 'all-early', 'all-late']) {
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (source) => lowerLinkedModuleEnvelope(compileStaticGraph(source, './c.js',
      { asyncDag: 'intrinsic-all-scc', namespaces: true }))
    const plan = compile(sources)
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedIntrinsicAllFormat)
    const prefix = [], machine = createLinkedModuleStepper(plan)
    for (const kind of ['start', 'aggregate-input', 'aggregate-input', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }).next, step)
      prefix.push(step)
    }
    assert.deepEqual(prefix.slice(1,3).map(({ job }) => job.inputIndex), [0, 1])
    assert.deepEqual(prefix[1].after.queue.map(({ kind }) => kind), fixture === 'all-early' ?
      ['aggregate-input', 'resume'] : ['aggregate-input'])
    assert.deepEqual(prefix[2].after.queue.map(({ kind }) => kind), ['resume'])
    for (const step of prefix.slice(0,4)) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-intrinsic-all.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { payload, ...control } = native
    const { trace, ...result } = machine.result()
    assert.deepEqual({ ...result, observed: trace.map(([, value]) => value) }, control)
    assert.deepEqual(prefix[3].job.payload, payload)
    assert.deepEqual(prefix[3].job.scalar, control.rejection)
    if (fixture === 'all-ok') {
      for (const bad of ['Promise.resolve(val)', '42', 'Promise.resolve({ then: f })', 'Promise.resolve?.(7)']) {
        assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('Promise.resolve(7)', bad) }))
      }
      assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('Promise.resolve(7)', 'Promise.resolve(7), Promise.resolve(8)') }),
        /exactly two/)
      assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedIntrinsicPromiseFormat }), /Invalid linked intrinsic all await/)
    }
  }
})

test('intrinsic Promise.race settles on the first reaction even when it fulfills', () => {
  for (const fixture of ['race-ok', 'race-reject']) {
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (source) => lowerLinkedModuleEnvelope(compileStaticGraph(source, './c.js',
      { asyncDag: 'intrinsic-race-scc', namespaces: true }))
    const plan = compile(sources)
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedIntrinsicRaceFormat)
    const prefix = [], machine = createLinkedModuleStepper(plan)
    for (const kind of ['start', 'aggregate-input', 'aggregate-input', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }).next, step)
      prefix.push(step)
    }
    assert.deepEqual(prefix.slice(1,3).map(({ job }) => job.inputIndex), [0, 1])
    assert.deepEqual(prefix[1].after.queue.map(({ kind }) => kind), ['aggregate-input', 'resume'])
    assert.deepEqual(prefix[2].after.queue, [prefix[1].after.queue[1]]) // queued loser cannot replace winner
    assert.equal(prefix[1].after.records.find(({ id }) => id === './m1.js').aggregate.remaining, 1)
    for (const step of prefix.slice(0,4)) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
    assert.equal(machine.step(), null)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-intrinsic-race.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { payload, ...control } = native
    const { trace, ...result } = machine.result()
    assert.deepEqual({ ...result, observed: trace.map(([, n]) => n) }, control)
    assert.equal(prefix[3].job.scalar, payload ?? native.rejection)
    assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan))
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedIntrinsicAllFormat }), /Invalid linked intrinsic all await/)
    assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('Promise.race([', 'Promise.race([...') }))
  }
})

test('intrinsic allSettled waits on both owned inputs and returns ordered scalar outcome records', () => {
  for (const fixture of ['settled-mixed', 'settled-both']) {
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (source) => lowerLinkedModuleEnvelope(compileStaticGraph(source, './c.js',
      { asyncDag: 'intrinsic-all-settled-scc', namespaces: true }))
    const plan = compile(sources)
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedIntrinsicAllSettledFormat)
    const prefix = [], machine = createLinkedModuleStepper(plan)
    for (const kind of ['start', 'aggregate-input', 'aggregate-input', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }).next, step)
      prefix.push(step)
      if (prefix.length === 3) {
        const inspection = machine.snapshot()
        inspection.queue[0].payload[0].reason = 999
        assert.equal(machine.snapshot().queue[0].payload[0].reason, 42)
      }
    }
    assert.deepEqual(prefix[1].after.queue.map(({ kind }) => kind), ['aggregate-input'])
    assert.deepEqual(prefix[1].after.records.find(({ id }) => id === './m1.js').aggregate.slots,
      [{ status: 'rejected', reason: 42 }, null])
    assert.equal(prefix[3].job.outcome, true)
    for (const step of prefix.slice(0,4)) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-intrinsic-all-settled.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { trace, ...result } = machine.result()
    assert.deepEqual({ ...result, observed: trace.map(([, n]) => n), payload: prefix[3].job.payload }, native)
    assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan))
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedIntrinsicAllFormat }), /Invalid linked intrinsic all await/)
    assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('Promise.allSettled([', 'Promise.allSettled([...') }))
  }
})

test('intrinsic any settles first fulfillment or ordered closed AggregateError reasons', () => {
  for (const fixture of ['any-first', 'any-second', 'any-reject']) {
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (source) => lowerLinkedModuleEnvelope(compileStaticGraph(source, './c.js',
      { asyncDag: 'intrinsic-any-scc', namespaces: true }))
    const plan = compile(sources)
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedIntrinsicAnyFormat)
    const port = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'number' }
    const options = { exportRead: port }, prefix = [], machine = createLinkedModuleStepper(plan, options)
    for (const kind of ['start', 'aggregate-input', 'aggregate-input', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, step)
      prefix.push(step)
    }
    assert.deepEqual(prefix[1].after.queue.map(({ kind }) => kind), fixture === 'any-first' ?
      ['aggregate-input', 'resume'] : ['aggregate-input'])
    assert.deepEqual(prefix[2].after.queue.map(({ kind }) => kind), ['resume'])
    for (const step of prefix.slice(0,4)) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-intrinsic-any.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { payload, ...control } = native
    const { trace, output, ...result } = machine.result()
    assert.deepEqual({ ...result, observed: trace.map(([, n]) => n) }, control)
    assert.deepEqual(prefix[3].job.scalar, payload ?? native.rejection)
    assert.deepEqual(output, fixture === 'any-reject' ? undefined : { ...port, value: 8 })
    if (native.rejection) {
      result.rejection.errors.reverse()
      assert.deepEqual(machine.result().rejection.errors, [42, 7])
    }
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedIntrinsicAllSettledFormat }), /Invalid linked intrinsic all await/)
    assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('Promise.any([', 'Promise.any([...') }))
  }
})

test('pending race delivers by owner and input identity without advancing the reaction', () => {
  const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
    './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/pending-race/' + m + '.js', import.meta.url), 'utf8'),
  ]))
  const compile = (source) => lowerLinkedModuleEnvelope(compileStaticGraph(source, './c.js',
    { asyncDag: 'fixture-pending-race-scc', namespaces: true }))
  const plan = compile(sources)
  assert.equal(requiredLinkedEnvelopeCapability(plan), linkedPendingRaceFormat)
  assert.throws(() => createLinkedModuleStepper(plan), /requires explicit fixture replies/)
  const reply = (inputIndex, fulfilled = true) => ({ owner: './m1.js', occurrence: 1, inputIndex, fulfilled, value: inputIndex ? 7 : 42 })
  for (const mode of ['reverse-ok', 'reverse-reject', 'forward-ok']) {
    const first = mode === 'forward-ok' ? 0 : 1
    const options = { pendingReplies: [reply(first, mode !== 'reverse-reject'), reply(1 - first)] }
    const prefix = [], machine = createLinkedModuleStepper(plan, options)
    for (const kind of ['start', 'fixture-input', 'pending-input-reaction', 'resume', 'settle', 'fixture-input', 'pending-input-reaction']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, step)
      prefix.push(step)
    }
    assert.equal(machine.step(), null)
    assert.deepEqual(prefix[1].signals, [])
    const pending = (step) => step.after.records.find(({ id }) => id === './m1.js').pendingRace
    assert.equal(pending(prefix[1]).aggregate.settled, false)
    assert.deepEqual(pending(prefix[1]).aggregate.arrived, [])
    assert.deepEqual(pending(prefix[2]).aggregate.arrived, [first])
    assert.deepEqual(pending(prefix[6]).aggregate.arrived, [first, 1 - first])
    assert.equal(prefix[3].job.scalar, first ? 7 : 42)
    assert.ok(prefix[3].after.records.find(({ id }) => id === './m0.js').pending > 0)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-pending-race.mjs', import.meta.url)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const observed = (steps) => steps.flatMap(({ signals }) => signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    const { trace, ...result } = machine.result()
    assert.deepEqual({ ...result, beforeDelivery: observed(prefix.slice(0, 1)), beforeLoser: observed(prefix.slice(0, 5)),
      observed: trace.map(([, n]) => n) }, native)
    assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan, options))
  }
  for (const bad of [[reply(0), reply(0)], [reply(0), { ...reply(1), occurrence: 2 }],
    [reply(0), { ...reply(1), owner: './watch.js' }]]) {
    assert.throws(() => createLinkedModuleStepper(plan, { pendingReplies: bad }), /Invalid pending input reply sequence/)
  }
  assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('pending(1)', 'pending(0)') }))
})

test('pending any ignores first reverse-arrival rejection and orders both reasons by index', () => {
  const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
    './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/pending-any/' + m + '.js', import.meta.url), 'utf8'),
  ]))
  const plan = lowerLinkedModuleEnvelope(compileStaticGraph(sources, './c.js',
    { asyncDag: 'fixture-pending-any-scc', namespaces: true }))
  assert.equal(requiredLinkedEnvelopeCapability(plan), linkedPendingAnyFormat)
  const reply = (inputIndex, fulfilled) => ({ owner: './m1.js', occurrence: 1, inputIndex, fulfilled, value: inputIndex ? 7 : 42 })
  for (const mode of ['recover', 'reject']) {
    const options = { pendingReplies: [reply(1, false), reply(0, mode === 'recover')] }
    const prefix = [], machine = createLinkedModuleStepper(plan, options)
    for (const kind of ['start', 'fixture-input', 'pending-input-reaction', 'fixture-input', 'pending-input-reaction', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, step)
      prefix.push(step)
    }
    const pending = (step) => step.after.records.find(({ id }) => id === './m1.js').pendingRace.aggregate
    assert.deepEqual(prefix[2].after.queue, [])
    assert.deepEqual(pending(prefix[2]).arrived, [1])
    assert.equal(pending(prefix[2]).settled, false)
    assert.deepEqual(pending(prefix[4]).arrived, [1, 0])
    assert.equal(pending(prefix[4]).settled, true)
    assert.ok(prefix[5].after.records.find(({ id }) => id === './m0.js').pending > 0)
    const { trace, ...result } = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-pending-any.mjs', import.meta.url)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({
      ...result,
      beforeLast: prefix.slice(0, 3).flatMap(({ signals }) => signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value)),
      observed: trace.map(([, n]) => n),
    }, native)
    assert.deepEqual(prefix[5].job.scalar, native.rejection ?? 42)
    assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan, options))
    assert.throws(() => createLinkedModuleStepper(plan, {
      pendingReplies: [reply(1, false), { ...reply(0, true), owner: './watch.js' }],
    }), /Invalid pending input reply sequence/)
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedPendingRaceFormat }, options), /Invalid linked pending race await/)
  }
})

test('pending all preserves index order and drains a late loser after early rejection', () => {
  const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
    './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/pending-all/' + m + '.js', import.meta.url), 'utf8'),
  ]))
  const plan = lowerLinkedModuleEnvelope(compileStaticGraph(sources, './c.js',
    { asyncDag: 'fixture-pending-all-scc', namespaces: true }))
  assert.equal(requiredLinkedEnvelopeCapability(plan), linkedPendingAllFormat)
  const reply = (inputIndex, fulfilled) => ({ owner: './m1.js', occurrence: 1, inputIndex, fulfilled, value: inputIndex ? 7 : 42 })
  for (const mode of ['success', 'reject']) {
    const success = mode === 'success'
    const port = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'number' }
    const options = { pendingReplies: [reply(1, success), reply(0, true)], exportRead: port }
    const prefix = [], machine = createLinkedModuleStepper(plan, options)
    const kinds = success ?
      ['start', 'fixture-input', 'pending-input-reaction', 'fixture-input', 'pending-input-reaction', 'resume', 'settle'] :
      ['start', 'fixture-input', 'pending-input-reaction', 'resume', 'settle', 'fixture-input', 'pending-input-reaction']
    for (const kind of kinds) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, step)
      prefix.push(step)
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-pending-all.mjs', import.meta.url)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { trace, output, ...result } = machine.result()
    const paused = prefix[2].after.cells.find(({ id }) => id === './m1.js:val')
    assert.deepEqual(paused.contents, { kind: 'number', value: 1 })
    const lastDelivery = prefix.findIndex(({ job }, i) => i > 1 && job.kind === 'fixture-input')
    const beforeLast = prefix.slice(0, lastDelivery).flatMap(({ signals }) =>
      signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    const resume = prefix.find(({ job }) => job.kind === 'resume')
    assert.deepEqual({ ...result, beforeLast, observed: trace.map(([, n]) => n),
      ...(success ? { payload: resume.job.payload } : {}) }, native)
    assert.deepEqual(output, success ? { ...port, value: 8 } : undefined)
    assert.ok(resume.after.records.find(({ id }) => id === './m0.js').pending > 0)
    assert.equal(machine.step(), null)
    assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan, options))
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedPendingAnyFormat }, options), /Invalid linked pending race await/)
  }
})

test('pending allSettled stores reverse-arriving terminal records in source order', () => {
  const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
    './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/pending-all-settled/' + m + '.js', import.meta.url), 'utf8'),
  ]))
  const plan = lowerLinkedModuleEnvelope(compileStaticGraph(sources, './c.js',
    { asyncDag: 'fixture-pending-all-settled-scc', namespaces: true }))
  assert.equal(requiredLinkedEnvelopeCapability(plan), linkedPendingAllSettledFormat)
  const reply = (inputIndex, fulfilled) => ({ owner: './m1.js', occurrence: 1, inputIndex, fulfilled, value: inputIndex ? 7 : 42 })
  for (const mode of ['mixed', 'both']) {
    const port = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'number' }
    const options = { pendingReplies: [reply(1, false), reply(0, mode === 'mixed')], exportRead: port }
    const prefix = [], machine = createLinkedModuleStepper(plan, options)
    for (const kind of ['start', 'fixture-input', 'pending-input-reaction', 'fixture-input', 'pending-input-reaction', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, step)
      prefix.push(step)
    }
    assert.deepEqual(prefix[2].after.queue, [])
    assert.equal(prefix[2].after.records.find(({ id }) => id === './m1.js').pendingRace.aggregate.settled, false)
    assert.ok(prefix[5].after.records.find(({ id }) => id === './m0.js').pending > 0)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-pending-all-settled.mjs', import.meta.url)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { trace, output, ...result } = machine.result()
    assert.deepEqual({ ...result, beforeLast: trace.slice(0, prefix[2].after.observationCount).map(([, n]) => n),
      observed: trace.map(([, n]) => n), payload: prefix[5].job.payload }, native)
    assert.deepEqual(output, { ...port, value: 8 })
    assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan, options))
    const forged = structuredClone(prefix.slice(0, 2))
    forged[1].job.inputIndex = 0
    assert.throws(() => replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix: forged }, options),
      /prefix mismatch/)
    assert.throws(() => createLinkedModuleStepper(plan, { pendingReplies: [reply(1, false), reply(2, true)] }),
      /Invalid pending input reply sequence/)
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedPendingAllFormat }, options), /Invalid linked pending race await/)
  }
})

test('bounded pending aggregates preserve held-out three-input slot order under non-FIFO arrival', () => {
  for (const mode of ['all', 'any']) {
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/pending-three-' + mode + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (src) => lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js', { asyncDag: 'fixture-pending-bounded-scc', namespaces: true }))
    const plan = compile(sources)
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedPendingBoundedFormat)
    assert.deepEqual(describeLinkedModuleCapability(plan).pendingPlan, { mode, count: 3, owner: './m1.js', occurrence: 1 })
    const replies = [2, 0, 1].map((inputIndex) => ({ owner: './m1.js', occurrence: 1, inputIndex, fulfilled: mode === 'all', value: [42, 7, 13][inputIndex] }))
    const options = { pendingReplies: replies }, prefix = [], machine = createLinkedModuleStepper(plan, options)
    for (const kind of ['start', 'fixture-input', 'pending-input-reaction', 'fixture-input', 'pending-input-reaction',
      'fixture-input', 'pending-input-reaction', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, step)
      prefix.push(step)
    }
    const read = (step) => step.after.records.find(({ id }) => id === './m1.js').pendingRace.aggregate
    assert.deepEqual([0, 2, 4, 6].map((i) => read(prefix[i]).arrived), [[], [2], [2, 0], [2, 0, 1]])
    assert.deepEqual([0, 2, 4, 6].map((i) => read(prefix[i]).settled), [false, false, false, true])
    const { trace, ...result } = machine.result()
    const observed = trace.map(([, n]) => n)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-pending-three.mjs', import.meta.url)), mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ ...result, observed, before: [0, 2, 4].map((i) => observed.slice(0, prefix[i].after.observationCount)),
      ...(mode === 'all' ? { payload: prefix[7].job.payload } : {}) }, native)
    assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan, options))
    assert.throws(() => createLinkedModuleStepper(plan, { pendingReplies: replies.slice(0,2) }), /Invalid pending input reply sequence/)
    assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('pending(2)', 'pending(2), pending(3), pending(4)') }))
    assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('pending(2)', 'pending(1)') }))
  }
})

test('two sequential pending aggregates retain separate occurrences and a single module settlement', () => {
  const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
    './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/pending-sequence/' + m + '.js', import.meta.url), 'utf8'),
  ]))
  const plan = lowerLinkedModuleEnvelope(compileStaticGraph(sources, './c.js',
    { asyncDag: 'fixture-pending-sequence-scc', namespaces: true }))
  assert.equal(requiredLinkedEnvelopeCapability(plan), linkedPendingSequenceFormat)
  assert.deepEqual(describeLinkedModuleCapability(plan).pendingSites, [
    { owner: './m1.js', occurrence: 1, mode: 'race', count: 2 },
    { owner: './m1.js', occurrence: 2, mode: 'all', count: 2 },
  ])
  const pendingReplies = [[1, 1, 7], [1, 0, 42], [2, 1, 13], [2, 0, 99]].map(([occurrence, inputIndex, value]) =>
    ({ owner: './m1.js', occurrence, inputIndex, value, fulfilled: true }))
  const port = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'number' }
  const options = { pendingReplies, exportRead: port }
  const prefix = [], machine = createLinkedModuleStepper(plan, options)
  for (const kind of ['start', 'fixture-input', 'pending-input-reaction', 'resume',
    'fixture-input', 'pending-input-reaction', 'fixture-input', 'pending-input-reaction',
    'fixture-input', 'pending-input-reaction', 'resume', 'settle']) {
    const step = machine.step()
    assert.equal(step.job.kind, kind)
    assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, step)
    prefix.push(step)
  }
  assert.deepEqual(prefix[3].transitions.filter(([tag]) => tag === 'resuspend-pending').map(([, , occurrence]) => occurrence), [2])
  const owner = (i) => prefix[i].after.records.find(({ id }) => id === './m1.js')
  assert.deepEqual(owner(5).pendingSequence.map(({ aggregate }) => aggregate.arrived), [[1, 0], []])
  assert.deepEqual(owner(7).pendingSequence.map(({ aggregate }) => aggregate.arrived), [[1, 0], [1]])
  assert.deepEqual(prefix[10].job.payload, [99, 13])
  assert.equal(prefix[3].after.cells.find(({ id }) => id === './m1.js:val').contents.value, 8)
  for (const step of prefix.slice(0,-1)) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
  assert.equal(machine.step(), null)
  const { trace, output } = machine.result()
  const observed = trace.map(([, n]) => n)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('./ring-esm-fixtures/native-pending-sequence.mjs', import.meta.url))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  const until = (i) => observed.slice(0, prefix[i].after.observationCount)
  assert.deepEqual({ before: until(0), between: until(3), afterLoser: until(5), halfSecond: until(7), observed, latest: output.value }, native)
  assert.deepEqual(output, { ...port, value: 10 })
  assert.throws(() => createLinkedModuleStepper(plan, { pendingReplies: [
    { ...pendingReplies[0], fulfilled: false }, ...pendingReplies.slice(1),
  ] }), /requires first aggregate fulfillment/)
  const premature = createLinkedModuleStepper(plan, { pendingReplies: [pendingReplies[2], pendingReplies[0], pendingReplies[1], pendingReplies[3]] })
  premature.step()
  const unchanged = premature.snapshot()
  assert.throws(() => premature.step(), /inactive or busy owner/)
  assert.deepEqual(premature.snapshot(), unchanged)
  const forged = structuredClone(prefix.slice(0, 7))
  forged[6].job.occurrence = 1
  assert.throws(() => replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix: forged }, options), /prefix mismatch/)
})

test('two activated groups can settle B while the module remains awaiting A', () => {
  const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
    './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/pending-groups/' + m + '.js', import.meta.url), 'utf8'),
  ]))
  const compile = (src) => lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js',
    { asyncDag: 'fixture-pending-groups-scc', namespaces: true }))
  const plan = compile(sources)
  assert.equal(requiredLinkedEnvelopeCapability(plan), linkedPendingGroupsFormat)
  assert.deepEqual(describeLinkedModuleCapability(plan).pendingSites.map(({ label, occurrence }) => [label, occurrence]), [['a', 1], ['b', 2]])
  const pendingReplies = [[2, 1, 13], [2, 0, 99], [1, 1, 7], [1, 0, 42]].map(([occurrence, inputIndex, value]) =>
    ({ owner: './m1.js', occurrence, inputIndex, value, fulfilled: true }))
  const port = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'number' }
  const options = { pendingReplies, exportRead: port }, prefix = [], machine = createLinkedModuleStepper(plan, options)
  for (const kind of ['start', 'fixture-input', 'pending-input-reaction', 'fixture-input', 'pending-input-reaction',
    'fixture-input', 'pending-input-reaction', 'fixture-input', 'pending-input-reaction', 'resume', 'resume', 'settle']) {
    const step = machine.step()
    assert.equal(step.job.kind, kind)
    assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, step)
    prefix.push(step)
  }
  const groups = (i) => prefix[i].after.records.find(({ id }) => id === './m1.js').pendingSequence
  assert.deepEqual(groups(0).map(({ label, waiting }) => [label, waiting]), [['a', true], ['b', false]])
  assert.deepEqual(groups(4).map(({ aggregate, waiting }) => [aggregate.settled, waiting]), [[false, true], [true, false]])
  assert.deepEqual(prefix[4].after.queue, [])
  assert.deepEqual(prefix[9].job.payload, [42, 7])
  assert.deepEqual(prefix[10].job.payload, [99, 13])
  assert.equal(prefix[9].after.cells.find(({ id }) => id === './m1.js:val').contents.value, 8)
  for (const step of prefix.slice(0,-1)) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
  const { trace, output } = machine.result()
  const observed = trace.map(([, v]) => v), until = (i) => observed.slice(0, prefix[i].after.observationCount)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('./ring-esm-fixtures/native-pending-groups.mjs', import.meta.url))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ before: until(0), afterB: until(4), halfA: until(6), observed, latest: output.value }, native)
  assert.equal(output.value, 10)
  const mixed = compile({ ...sources, './m1.js': sources['./m1.js'].replace('const a = Promise.all', 'const a = Promise.race') })
  assert.deepEqual(describeLinkedModuleCapability(mixed).pendingSites.map(({ label, mode }) => [label, mode]),
    [['a', 'race'], ['b', 'all']])
  const mixedMachine = createLinkedModuleStepper(mixed, options)
  const resumed = []
  for (let step; (step = mixedMachine.step()); ) {
    if (step.job.kind === 'resume') resumed.push(step.job.payload ?? step.job.scalar)
  }
  assert.deepEqual(resumed, [7, [99, 13]])
  assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('await a;', 'await b;') }), /sequential awaits/)
  assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('const b', 'const a') }), /group declaration/)
  assert.throws(() => createLinkedModuleStepper(plan, { pendingReplies: [{ ...pendingReplies[0], fulfilled: false }, ...pendingReplies.slice(1)] }),
    /only fulfillment fixtures/)
})

test('supervised pending overlap saves B rejection without advancing A or exposing exports', () => {
  const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
    './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/pending-groups/' + m + '.js', import.meta.url), 'utf8'),
  ]))
  const plan = lowerLinkedModuleEnvelope(compileStaticGraph(sources, './c.js',
    { asyncDag: 'fixture-pending-overlap-rejection-scc', namespaces: true }))
  assert.equal(requiredLinkedEnvelopeCapability(plan), linkedPendingOverlapRejectionFormat)
  const pendingReplies = [[2, 1, 13], [2, 0, 99], [1, 1, 7], [1, 0, 42]].map(([occurrence, inputIndex, value]) =>
    ({ owner: './m1.js', occurrence, inputIndex, value, fulfilled: value !== 13 }))
  const port = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'number' }
  const options = { pendingReplies, exportRead: port }, prefix = [], machine = createLinkedModuleStepper(plan, options)
  for (const kind of ['start', 'fixture-input', 'pending-input-reaction', 'fixture-input', 'pending-input-reaction',
    'fixture-input', 'pending-input-reaction', 'fixture-input', 'pending-input-reaction', 'resume', 'resume', 'settle']) {
    const step = machine.step()
    assert.equal(step.job.kind, kind)
    assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, step)
    prefix.push(step)
  }
  const groups = (i) => prefix[i].after.records.find(({ id }) => id === './m1.js').pendingSequence
  assert.deepEqual(groups(4).map(({ waiting, completion }) => [waiting, completion]), [[true, null], [false, { fulfilled: false, payload: 13 }]])
  assert.deepEqual(prefix[4].after.queue, [])
  assert.deepEqual(prefix[9].job.payload, [42, 7])
  assert.equal(prefix[9].after.cells.find(({ id }) => id === './m1.js:val').contents.value, 8)
  assert.equal(prefix[10].job.outcome, false)
  assert.equal(prefix[10].job.scalar, 13)
  assert.equal(prefix[11].transitions.some(([tag]) => tag === 'release'), false)
  for (const step of prefix.slice(0,-1)) assert.equal(step.after.records.find(({ id }) => id === './m0.js').pending, 1)
  const { trace, ...result } = machine.result()
  const observed = trace.map(([, v]) => v), until = (i) => observed.slice(0, prefix[i].after.observationCount)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', '--unhandled-rejections=strict',
    fileURLToPath(new URL('./ring-esm-fixtures/native-pending-groups-rejection.mjs', import.meta.url))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ ...result, before: until(0), afterB: until(4), halfA: until(6), observed }, native)
  assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan, options))
  assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedPendingGroupsFormat }, options), /only fulfillment fixtures/)
  assert.throws(() => createLinkedModuleStepper(plan, { pendingReplies: pendingReplies.map((reply) => ({ ...reply, fulfilled: true })) }),
    /Expected supervised B rejection/)
})

test('intrinsic awaited binding initializes or updates only on successful owned resume', () => {
  for (const kind of ['init', 'write']) for (const success of [true, false]) {
    const fixture = 'bind-' + kind + '-' + (success ? 'ok' : 'reject')
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (src) => lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js',
      { asyncDag: 'intrinsic-bind-scc', namespaces: true }))
    const plan = compile(sources)
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedIntrinsicBindFormat)
    const port = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'number' }
    const options = { exportRead: port }, prefix = [], machine = createLinkedModuleStepper(plan, options)
    const before = kind === 'init' ? { kind: 'uninitialized' } : { kind: 'number', value: 1 }
    for (const key of ['start', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, key)
      if (key !== 'settle') assert.throws(() => machine.result(), /still has queued jobs/)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, step)
      prefix.push(step)
    }
    assert.deepEqual(prefix[0].after.cells.find(({ id }) => id === port.cell).contents, before)
    assert.deepEqual(prefix[1].after.cells.find(({ id }) => id === port.cell).contents,
      success ? { kind: 'number', value: 42 } : before)
    assert.equal(prefix[1].signals.filter(({ kind: tag, cell }) => tag === kind && cell === port.cell).length, success ? 1 : 0)
    assert.equal(prefix[1].after.records.find(({ id }) => id === './m0.js').pending, 1)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-await-binding.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { trace, output, ...result } = machine.result()
    assert.deepEqual({ ...result, observed: trace.map(([, v]) => v),
      ...(output ? { latest: output.value } : {}) }, native)
    assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan, options))
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedIntrinsicPromiseFormat }), /Invalid linked intrinsic awaited binding/)
    if (kind === 'write' && success) {
      assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('export let', 'export const') }),
        /Invalid intrinsic awaited binding/)
      assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('val = await', 'unused = await') }),
        /Invalid intrinsic awaited binding/)
    }
  }
})

test('bounded intrinsic chain binds only its resumed result and leaves selected throws uncommitted', () => {
  for (const [fixture, stageCount, kind, value] of [
    ['bind-chain-init', 2, 'init', 49], ['bind-chain-recover', 1, 'write', 47], ['bind-chain-throw', 1, 'write', null],
  ]) {
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (source) => lowerLinkedModuleEnvelope(compileStaticGraph(source, './c.js',
      { asyncDag: 'intrinsic-bind-chain-scc', namespaces: true }))
    const plan = compile(sources)
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedIntrinsicBindChainFormat)
    const port = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'number' }
    const options = { exportRead: port }, prefix = [], machine = createLinkedModuleStepper(plan, options)
    const before = kind === 'init' ? { kind: 'uninitialized' } : { kind: 'number', value: 1 }
    for (const key of ['start', ...Array(stageCount).fill('then'), 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, key)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, step)
      prefix.push(step)
    }
    const target = (step) => step.after.cells.find(({ id }) => id === port.cell).contents
    for (const step of prefix.slice(0, stageCount + 1)) assert.deepEqual(target(step), before)
    assert.deepEqual(target(prefix.at(-2)), value === null ? before : { kind: 'number', value })
    assert.equal(prefix.at(-2).job.scalar, value ?? 9)
    assert.equal(prefix.at(-2).after.records.find(({ id }) => id === './m0.js').pending, 1)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-await-binding.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { trace, output, ...result } = machine.result()
    assert.deepEqual({ ...result, observed: trace.map(([, n]) => n), ...(output ? { latest: output.value } : {}) }, native)
    assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan, options))
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedIntrinsicBindFormat }), /Invalid linked intrinsic awaited binding/)
    if (fixture === 'bind-chain-init') assert.throws(() => compile({
      ...sources, './m1.js': sources['./m1.js'].replace('x => x + 2', 'x => Promise.resolve(x + 2)'),
    }))
  }
})

test('adopted intrinsic chains hold live binding through forwarding and late recovery', () => {
  function native(fixture) {
    return JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-await-adoption-binding.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  }
  for (const [fixture, kind, value, later] of [
    ['bind-adopt-init', 'init', 49, false], ['bind-adopt-recover', 'write', 47, true], ['bind-adopt-reject', 'write', null, false],
  ]) {
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const compile = (src) => lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js',
      { asyncDag: 'intrinsic-bind-adoption-scc', namespaces: true }))
    const plan = compile(sources)
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedIntrinsicBindAdoptionFormat)
    const port = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'number' }
    const options = { exportRead: port }, prefix = [], machine = createLinkedModuleStepper(plan, options)
    const before = kind === 'init' ? { kind: 'uninitialized' } : { kind: 'number', value: 1 }
    for (const key of ['start', 'then', 'adopt', 'forward', ...(later ? ['then'] : []), 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, key)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, step)
      prefix.push(step)
    }
    const target = (step) => step.after.cells.find(({ id }) => id === port.cell).contents
    for (const step of prefix.slice(0, -2)) assert.deepEqual(target(step), before)
    assert.deepEqual(target(prefix.at(-2)), value === null ? before : { kind: 'number', value })
    assert.equal(prefix.at(-2).job.scalar, value ?? 44)
    assert.equal(prefix.at(-2).after.records.find(({ id }) => id === './m0.js').pending, 1)
    const bindingSites = new Set(prefix.slice(1, -1).map(({ job }) => job.bindingInstruction))
    assert.equal(bindingSites.size, 1)
    assert.ok(Number.isInteger([...bindingSites][0]))
    const { bodyAt, ...control } = native(fixture)
    if (later) assert.equal(bodyAt - native('bind-adopt-control').bodyAt, 2)
    const { trace, output, ...result } = machine.result()
    assert.deepEqual({ ...result, observed: trace.map(([, n]) => n), ...(output ? { latest: output.value } : {}) }, control)
    assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan, options))
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedIntrinsicBindChainFormat }), /Invalid linked intrinsic awaited binding/)
    if (later) assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace(
      'Promise.reject(x + 2)', 'Promise.reject(Promise.resolve(x + 2))') }))
  }
})

test('literal Promise.all projection initializes or writes only at actual aggregate resume', () => {
  for (const [fixture, value] of [['bind-all-first', 42], ['bind-all-second', 7], ['bind-all-reject', null], ['bind-settled-value', 42], ['bind-settled-reason', 7], ['bind-status-value', 'fulfilled'], ['bind-status-reason', 'rejected'], ['bind-boolean-value', true], ['bind-boolean-reason', false]]) {
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const boolean = fixture.startsWith('bind-boolean-')
    const status = boolean || fixture.startsWith('bind-status-')
    const compile = (src) => lowerLinkedModuleEnvelope(compileStaticGraph(src, './c.js',
      { asyncDag: status ? 'intrinsic-bind-status-scc' : 'intrinsic-bind-projection-scc', namespaces: true }))
    const plan = compile(sources)
    assert.equal(requiredLinkedEnvelopeCapability(plan), status ? linkedIntrinsicBindStatusFormat : linkedIntrinsicBindProjectionFormat)
    const port = { module: './c.js', export: 'latest', cell: './m1.js:val', type: boolean ? 'boolean' : status ? 'string' : 'number' }
    const options = { exportRead: port }, prefix = [], machine = createLinkedModuleStepper(plan, options)
    for (const key of ['start', 'aggregate-input', 'aggregate-input', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, key)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, step)
      prefix.push(step)
    }
    assert.deepEqual(prefix.slice(1,3).map(({ job }) => job.inputIndex), [0, 1])
    const target = (step) => step.after.cells.find(({ id }) => id === port.cell).contents
    const before = (fixture === 'bind-all-first' || (fixture.startsWith('bind-settled-') || status)) ? { kind: 'uninitialized' } : { kind: 'number', value: 1 }
    for (const step of prefix.slice(0,3)) assert.deepEqual(target(step), before)
    assert.deepEqual(target(prefix[3]), value === null ? before : { kind: typeof value, value })
    assert.deepEqual(prefix[3].job.payload, value === null ? undefined : (fixture.startsWith('bind-settled-') || status) ? [
      fixture.endsWith('value') ? { status: 'fulfilled', value: 42 } : { status: 'rejected', reason: 42 },
      { status: 'rejected', reason: 7 },
    ] : [42, 7])
    assert.equal(prefix[3].after.records.find(({ id }) => id === './m0.js').pending, 1)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-await-binding.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { trace, output, ...result } = machine.result()
    assert.deepEqual({ ...result, observed: trace.map(([, n]) => n), ...(output ? { latest: output.value } : {}) }, native)
    assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan, options))
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedIntrinsicBindFormat }), /Invalid linked intrinsic awaited binding/)
    if (status) {
      assert.throws(() => runLinkedModuleEnvelope(plan, { exportRead: { ...port, type: 'number' } }), /scalar type mismatch/)
      assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedIntrinsicBindProjectionFormat }), /Invalid linked intrinsic awaited binding/)
    }
    if (boolean) {
      assert.throws(() => runLinkedModuleEnvelope(plan, { exportRead: { ...port, type: 'string' } }), /scalar type mismatch/)
      assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('===', '==') }),
        /Expected strict equality/)
      const bad = structuredClone(plan)
      bad.modules.find(({ url }) => url === './m1.js').steps.find(([tag]) => tag === 'promise-bind-projection-await')[4][2] = true
      assert.throws(() => createLinkedModuleStepper(bad), /Invalid linked intrinsic awaited binding/)
    }
    if (fixture.startsWith('bind-settled-')) {
      const wrong = fixture.endsWith('value') ? 'reason' : 'value'
      assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace(/\.(value|reason);/, '.' + wrong + ';') }),
        /Selected aggregate outcome field/)
      const bad = structuredClone(plan)
      bad.modules.find(({ url }) => url === './m1.js').steps.find(([tag]) => tag === 'promise-bind-projection-await')[4][1] = wrong
      assert.throws(() => createLinkedModuleStepper(bad), /Invalid linked intrinsic awaited binding/)
    }
    if (fixture === 'bind-all-first') {
      for (const index of ['2', 'val', '"0"']) {
        assert.throws(() => compile({ ...sources, './m1.js': sources['./m1.js'].replace('[0]', '[' + index + ']') }),
          /Expected literal index/)
      }
      const bad = structuredClone(plan)
      bad.modules.find(({ url }) => url === './m1.js').steps.find(([tag]) => tag === 'promise-bind-projection-await')[4] = 2
      assert.throws(() => createLinkedModuleStepper(bad), /Invalid linked intrinsic awaited binding/)
    }
  }
})


test('versioned null binding distinguishes TDZ, fulfillment, and rejected null', () => {
  for (const fixture of ['bind-null-ok', 'bind-null-reject']) {
    const rejected = fixture.endsWith('-reject')
    const sources = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const plan = lowerLinkedModuleEnvelope(compileStaticGraph(sources, './c.js', { asyncDag: 'intrinsic-bind-null-scc', namespaces: true }))
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedIntrinsicBindNullFormat)
    const port = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'null' }
    const options = { exportRead: port }, prefix = [], machine = createLinkedModuleStepper(plan, options)
    for (const kind of ['start', 'resume', 'settle']) {
      const step = machine.step()
      assert.equal(step.job.kind, kind)
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, step)
      prefix.push(step)
    }
    const state = (step) => step.after.cells.find(({ id }) => id === port.cell).contents
    assert.deepEqual(state(prefix[0]), { kind: 'uninitialized' })
    assert.equal(prefix[1].job.scalar, null)
    assert.deepEqual(state(prefix[1]), rejected ? { kind: 'uninitialized' } : { kind: 'null', value: null })
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-await-binding.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    while (machine.step()) {}
    const { trace, output, ...result } = machine.result()
    assert.deepEqual({ ...result, observed: trace.map(([, n]) => n), ...(output ? { latest: output.value } : {}) }, native)
    assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan, options))
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedIntrinsicBindFormat }), /Invalid linked intrinsic awaited binding/)
    const bad = structuredClone(plan)
    bad.modules.find(({ url }) => url === './m1.js').steps.find(([tag]) => tag === 'promise-bind-await')[4] = {}
    assert.throws(() => createLinkedModuleStepper(bad), /Invalid linked intrinsic awaited binding/)
    if (!rejected) assert.throws(() => runLinkedModuleEnvelope(plan, { exportRead: { ...port, type: 'number' } }), /scalar type mismatch/)
  }
})

test('one-await open SCC waits for its DFS-tail body before releasing the cyclic importer', async () => {
  const evidence = []
  for (const fixture of ['async-open-ok', 'async-open-reject']) {
    const sources = Object.fromEntries(['c', 'root', 'tail', 'leaf', 'sibling'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const plan = lowerLinkedModuleEnvelope(compileStaticGraph(sources, './c.js',
      { namespaces: true, asyncDag: 'async-open-scc' }))
    const port = { module: './c.js', export: 'latest', cell: './tail.js:val', type: 'number' }
    const options = { exportRead: port }, prefix = [], machine = createLinkedModuleStepper(plan, options)
    assert.equal(requiredLinkedEnvelopeCapability(plan), 'portable-linked-module-one-await-open-scc/1')
    const initial = machine.step()
    const paused = initial.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value)
    assert.deepEqual(paused, [2, 2, 3])
    assert.equal(initial.after.records.find(({ id }) => id === './root.js').pending, 1)
    assert.equal(initial.after.cells.find(({ id }) => id === './root.js:val').contents.kind, 'uninitialized')
    prefix.push(initial)
    for (let next; (next = machine.step()); prefix.push(next)) {
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, next)
    }
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-async-open.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    const { output, status, trace } = machine.result()
    assert.deepEqual({ paused, trace: trace.map(([, value]) => value),
      ...(status === 'ok' ? { latest: output.value } : { reason: status === 'FixtureRejection' ? 'fixture' : status }) }, native)
    assert.deepEqual(machine.result(), runLinkedModuleEnvelope(plan, options))
    const wrongOwner = structuredClone(plan)
    const body = wrongOwner.modules.find(({ url }) => url === './tail.js').steps
    const [pause] = body.splice(body.findIndex(([tag]) => tag === 'pause'), 1)
    wrongOwner.modules.find(({ url }) => url === './root.js').steps.push(pause)
    assert.throws(() => createLinkedModuleStepper(wrongOwner), /owned by the final DFS member/)
    evidence.push({ plan, options, wrongOwner, expected: machine.result() })
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedStructuralSccFormat }), /must be closed/)
  }
  class Endpoint extends RpcTarget {
    capabilities() { return ['portable-linked-module-one-await-open-scc/1'] }
    run(plan, opts) { return runLinkedModuleEnvelope(plan, opts) }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/async-open-scc')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/async-open-scc'))
    assert.deepEqual(await rpc.capabilities(), ['portable-linked-module-one-await-open-scc/1'])
    for (const { plan, options, wrongOwner, expected } of evidence) {
      await assert.rejects(async () => rpc.run(wrongOwner, options), /owned by the final DFS member/)
      assert.deepEqual(await rpc.run(plan, options), expected)
    }
  } finally { globalThis.fetch = saved }
})

test('two open SCC await owners suspend serially while the unrelated branch proceeds', () => {
  for (const outcome of ['ok', 'tailreject', 'rootreject']) {
    const fixture = 'async-open-two-' + outcome
    const sources = Object.fromEntries(['c', 'root', 'tail', 'leaf', 'sibling'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const plan = lowerLinkedModuleEnvelope(compileStaticGraph(sources, './c.js',
      { namespaces: true, asyncDag: 'async-open-two-scc' }))
    const options = { exportRead: { module: './c.js', export: 'latest', cell: './tail.js:val', type: 'number' } }
    const machine = createLinkedModuleStepper(plan, options), prefix = [], waits = [], observations = []
    const owners = []
    assert.equal(requiredLinkedEnvelopeCapability(plan), 'portable-linked-module-two-await-open-scc/1')
    for (let step; (step = machine.step()); prefix.push(step)) {
      assert.deepEqual(replayLinkedModulePrefix(plan, { envelope: plan, format: linkedReplayWitnessFormat, prefix }, options).next, step)
      observations.push(...step.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
      const nextResume = step.after.queue.find(({ kind }) => kind === 'resume')
      if (nextResume && !owners.includes(nextResume.url)) {
        owners.push(nextResume.url)
        waits.push([...observations])
        assert.equal(step.after.cells.find(({ id }) => id === './root.js:val').contents.kind,
          nextResume.url === './tail.js' ? 'uninitialized' : 'number')
      }
    }
    assert.deepEqual(owners, outcome === 'tailreject' ? ['./tail.js'] : ['./tail.js', './root.js'])
    const { status, output, trace } = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-async-open.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ waits, trace: trace.map(([, value]) => value),
      ...(status === 'ok' ? { latest: output.value } : { reason: status === 'FixtureRejection' ? 'fixture' : status }) }, native)
    assert.deepEqual(runLinkedModuleEnvelope(plan, options), machine.result())
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: 'portable-linked-module-one-await-open-scc/1' }), /requires one await/)
    const wrong = structuredClone(plan)
    const root = wrong.modules.find(({ url }) => url === './root.js')
    const [pause] = root.steps.splice(root.steps.findIndex(([tag]) => tag === 'pause'), 1)
    wrong.modules.find(({ url }) => url === './sibling.js').steps.push(pause)
    assert.throws(() => createLinkedModuleStepper(wrong), /distinct DFS tail and root/)
  }
})

test('async open SCC and independent sibling each publish an initial job, with separate parent gates', () => {
  for (const [outcome, reverse] of [['ok', false], ['ok', true], ['reject', false]]) {
    const fixture = 'async-open-sibling-' + outcome
    const sources = Object.fromEntries(['c', 'root', 'tail', 'leaf', 'sibling'].map((m) => [
      './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/' + fixture + '/' + m + '.js', import.meta.url), 'utf8'),
    ]))
    const plan = lowerLinkedModuleEnvelope(compileStaticGraph(sources, './c.js',
      { namespaces: true, asyncDag: 'async-open-sibling-scc' }))
    const port = { module: './c.js', export: 'latest', cell: './tail.js:val', type: 'number' }
    const fixtureReplies = [
      { owner: './tail.js', fulfilled: outcome === 'ok' }, { owner: './sibling.js', fulfilled: true },
    ]
    if (reverse) fixtureReplies.reverse()
    const options = { exportRead: port, fixtureReplies }
    const machine = createLinkedModuleStepper(plan, options), prefix = [], waits = [], observations = []
    assert.equal(requiredLinkedEnvelopeCapability(plan), 'portable-linked-module-two-await-open-sibling/1')
    for (let step; (step = machine.step()); prefix.push(step)) {
      assert.deepEqual(replayLinkedModulePrefix(plan, { envelope: plan, format: linkedReplayWitnessFormat, prefix }, options).next, step)
      if (step.job.kind === 'resume' && step.job.url === fixtureReplies[1].owner) waits.push([...observations])
      observations.push(...step.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
      if (step.job.kind === 'start') {
        assert.deepEqual(step.after.queue.filter(({ kind }) => kind === 'resume').map(({ url }) => url), ['./tail.js', './sibling.js'])
        waits.push([...observations])
        assert.equal(step.after.records.find(({ id }) => id === './root.js').pending, 1)
        assert.equal(step.after.records.find(({ id }) => id === './c.js').pending, 3)
      }
    }
    const { status, output, trace } = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-async-open.mjs', import.meta.url)), fixture, reverse ? 'reverse' : 'forward'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ waits, trace: trace.map(([, value]) => value),
      ...(status === 'ok' ? { latest: output.value } : { reason: status === 'FixtureRejection' ? 'fixture' : status }) }, native)
    assert.deepEqual(runLinkedModuleEnvelope(plan, options), machine.result())
    assert.throws(() => createLinkedModuleStepper(plan, { exportRead: port }), /scripted host replies/)
    assert.throws(() => createLinkedModuleStepper(plan, { ...options, fixtureReplies: [fixtureReplies[0], fixtureReplies[0]] }), /reply occurrence|reply sequence/)
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: 'portable-linked-module-two-await-open-scc/1' }), /distinct DFS tail and root/)
    const coupled = structuredClone(plan)
    coupled.modules.find(({ url }) => url === './sibling.js').requests.push('./root.js')
    assert.throws(() => createLinkedModuleStepper(coupled), /independently awaiting entry sibling/)
  }
})

test('open SCC DAG derives three independent owners including a transitive body with a synchronous dependency', () => {
  const sources = Object.fromEntries(['c', 'root', 'tail', 'leaf', 'sibling', 'branch', 'stage', 'boot'].map((m) => [
    './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/async-open-dag/' + m + '.js', import.meta.url), 'utf8'),
  ]))
  const plan = lowerLinkedModuleEnvelope(compileStaticGraph(sources, './c.js',
    { namespaces: true, asyncDag: 'async-open-dag-scc' }))
  const fixtureReplies = ['./stage.js', './tail.js', './sibling.js'].map((owner) => ({ owner, fulfilled: true }))
  const options = { fixtureReplies, exportRead: { module: './c.js', export: 'latest', cell: './tail.js:val', type: 'number' } }
  const machine = createLinkedModuleStepper(plan, options), prefix = [], prefixes = [], observations = []
  assert.equal(requiredLinkedEnvelopeCapability(plan), 'portable-linked-module-open-scc-async-dag/1')
  for (let step; (step = machine.step()); prefix.push(step)) {
    assert.deepEqual(replayLinkedModulePrefix(plan, { envelope: plan, format: linkedReplayWitnessFormat, prefix }, options).next, step)
    if (step.job.kind === 'resume') prefixes.push([...observations])
    observations.push(...step.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    if (step.job.kind === 'start') {
      assert.deepEqual(step.after.queue.filter(({ kind }) => kind === 'resume').map(({ url }) => url),
        ['./tail.js', './sibling.js', './stage.js'])
    }
  }
  const { output, trace } = machine.result()
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('./ring-esm-fixtures/native-async-open-dag.mjs', import.meta.url))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual({ prefixes, trace: trace.map(([, value]) => value), latest: output.value }, native)
  assert.deepEqual(runLinkedModuleEnvelope(plan, options), machine.result())
  const coupled = structuredClone(plan)
  coupled.modules.find(({ url }) => url === './stage.js').requests.push('./sibling.js')
  assert.throws(() => createLinkedModuleStepper(coupled, options), /independent bounded await owners/)
  assert.throws(() => createLinkedModuleStepper(plan, { ...options, fixtureReplies: fixtureReplies.slice(0, 2) }), /Invalid fixture reply sequence/)
})

test('an outer DAG dependent becomes pending only after its async prerequisite fulfills', () => {
  const names = ['./tail.js', './sibling.js', './stage.js']
  const sources = Object.fromEntries(['c', 'root', 'tail', 'leaf', 'sibling', 'branch', 'stage'].map((m) => [
    './' + m + '.js', readFileSync(new URL('./ring-esm-fixtures/async-open-dependent/' + m + '.js', import.meta.url), 'utf8'),
  ]))
  const plan = lowerLinkedModuleEnvelope(compileStaticGraph(sources, './c.js',
    { namespaces: true, asyncDag: 'async-open-dependent-scc' }))
  assert.equal(requiredLinkedEnvelopeCapability(plan), 'portable-linked-module-open-scc-dependent-dag/1')
  for (const outcome of ['tailfirst', 'leaffirst', 'reject']) {
    const order = outcome === 'tailfirst' ? [0, 1, 2] : outcome === 'reject' ? [1, 0] : [1, 2, 0]
    const fixtureReplies = order.map((n) => ({ owner: names[n], fulfilled: !(outcome === 'reject' && n === 1) }))
    const options = { fixtureReplies, exportRead: { module: './c.js', export: 'latest', cell: './tail.js:val', type: 'number' } }
    const machine = createLinkedModuleStepper(plan, options), prefix = [], prefixes = [], observations = []
    for (let step; (step = machine.step()); prefix.push(step)) {
      assert.deepEqual(replayLinkedModulePrefix(plan, { envelope: plan, format: linkedReplayWitnessFormat, prefix }, options).next, step)
      if (step.job.kind === 'resume') prefixes.push({ pending: prefix.at(-1).after.queue.filter(({ kind }) => kind === 'resume')
        .map(({ url }) => names.indexOf(url)).sort(), trace: [...observations] })
      observations.push(...step.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
      if (step.job.kind === 'start') assert.equal(step.after.records.find(({ id }) => id === './stage.js').pending, 1)
    }
    const { trace, status, output } = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./ring-esm-fixtures/native-async-open-dependent.mjs', import.meta.url)), outcome],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ prefixes, trace: trace.map(([, value]) => value),
      ...(status === 'ok' ? { latest: output.value } : { reason: status === 'FixtureRejection' ? 'fixture' : status }) }, native)
    assert.deepEqual(runLinkedModuleEnvelope(plan, options), machine.result())
    assert.throws(() => createLinkedModuleStepper(plan, { ...options, fixtureReplies: [
      { owner: './stage.js', fulfilled: true }, ...fixtureReplies,
    ].slice(0, 3) }), /inactive or duplicate owner/)
    if (outcome === 'reject') assert.throws(() => createLinkedModuleStepper(plan, { ...options, fixtureReplies: [
      ...fixtureReplies, { owner: './stage.js', fulfilled: true },
    ] }), /inactive or duplicate owner/)
  }
})
