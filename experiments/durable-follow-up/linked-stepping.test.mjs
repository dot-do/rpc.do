import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runAsyncGraph } from './static-esm-graph.mjs'
import { createLinkedModuleStepper, linkedEvaluationRecordFormat, linkedReplayWitnessFormat, lowerLinkedModuleEnvelope,
  replayLinkedModulePrefix,
  runLinkedModuleEnvelope } from './linked-module-envelope.mjs'

function fixture(folder, mode = 'resolve') {
  const root = new URL('./' + folder + '/' + mode + '/', import.meta.url)
  return Object.fromEntries(readdirSync(root).map((filename) => [
    './' + filename, readFileSync(new URL(filename, root), 'utf8'),
  ]))
}
function native(folder, mode) {
  return JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('./' + folder + '/native.mjs', import.meta.url)), mode],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
}
function drain(machine) {
  const changes = []
  for (let item = machine.step(); item; item = machine.step()) changes.push(item)
  return changes
}

test('data-only step records preserve actual DAG and SCC signals over Cap’n Web', async () => {
  const groups = [
    ['async-namespace-fixtures', 'queued', 'resolve', './barrel.js', './core.js'],
    ['paired-esm-fixtures', 'paired-cycle', 'resolve', './watcher.js', './core.js'],
    ['ring-esm-fixtures', 'ring-cycle', 'resolve', './watcher.js', './core.js'],
    ['ring-esm-fixtures', 'ring-cycle', 'reject', './watcher.js', './core.js'],
    ['ring-esm-fixtures', 'ring-cycle', 'tdz', './watcher.js', './core.js'],
  ]
  class Endpoint extends RpcTarget {
    run(envelope) {
      const machine = createLinkedModuleStepper(envelope)
      const initial = machine.snapshot()
      const steps = drain(machine)
      return { initial, steps, result: machine.result() }
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/linked-steps')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/linked-steps'))
    for (const [directory, asyncDag, mode, watcher, cycleRoot] of groups) {
      const legacy = compileStaticGraph(fixture(directory, mode), './c.js', { asyncDag, namespaces: true })
      const envelope = lowerLinkedModuleEnvelope(legacy)
      const machine = createLinkedModuleStepper(envelope)
      assert.throws(() => machine.result(), /queued jobs/)
      const initial = machine.snapshot()
      assert.equal(initial.format, linkedEvaluationRecordFormat)
      assert.deepEqual(initial.queue, [{ kind: 'start', url: './c.js' }])
      assert(initial.modules.every((m) => m.dfsIndex === null && m.pc === 0 && m.status === 'unstarted'))
      assert(initial.cells.every((c) => c.contents.kind === 'uninitialized'))
      const first = machine.step()
      assert(first.signals.some((e) => e.kind === 'phase' && e.module === './c.js' && e.to === 'starting'))
      if (mode !== 'tdz') {
        const watcherState = first.after.modules.find((m) => m.url === watcher)
        assert.equal(watcherState.pendingDependencies, 1)
        assert.deepEqual(watcherState.scheduled, [cycleRoot])
        assert(first.signals.some((e) => e.kind === 'observe' && e.module === './sibling.js'))
        assert(!first.signals.some((e) => e.kind === 'observe' && e.module === watcher))
        assert.equal(first.after.queue[0].kind, 'pause')
      }
      if (asyncDag !== 'queued') {
        for (const peer of asyncDag === 'ring-cycle' ? ['./leaf.js', './middle.js'] : ['./peer.js']) {
          assert.equal(first.after.modules.find((m) => m.url === peer).cycleRoot, cycleRoot)
        }
      }
      const steps = [first, ...drain(machine)]
      const result = machine.result()
      const actual = { initial, steps, result }
      assert.deepEqual(JSON.parse(JSON.stringify(actual)), actual)
      assert.deepEqual(await rpc.run(envelope), actual)
      assert.deepEqual(runAsyncGraph(legacy), result)
      assert.deepEqual(runLinkedModuleEnvelope(envelope), result)
      assert.deepEqual(native(directory, mode), { status: result.status, observed: result.trace.map(([, n]) => n) })
      assert.deepEqual(steps.flatMap((step) => step.signals.filter(({ kind }) => kind === 'observe')
        .map(({ module, value }) => [module, value.value])), result.trace)
    }
  } finally { globalThis.fetch = saved }
})

test('deferred import continuation has explicit identity and immutable admitted code', () => {
  const legacy = compileStaticGraph(fixture('deferred-await-fixtures', 'dependency'),
    './entry.mjs', { dynamic: 'queued' })
  const envelope = lowerLinkedModuleEnvelope(legacy)
  const machine = createLinkedModuleStepper(envelope)
  // Admitted bytes and returned snapshots cannot be modified by the caller.
  envelope.modules.find((m) => m.url === './entry.mjs').steps.length = 0
  const initial = machine.snapshot()
  initial.queue.length = 0
  const [first, ...rest] = drain(machine)
  assert.deepEqual(first.after.importContinuation,
    { url: './entry.mjs', alias: 'first', target: './target.mjs' })
  assert.deepEqual(first.after.queue, [{ kind: 'pause', url: './slow.mjs', fulfilled: 1 }])
  assert.deepEqual(rest.map(({ job }) => job.kind), ['pause', 'import-complete', 'import-complete'])
  assert.deepEqual(machine.snapshot().namespaces, [
    { alias: 'first', module: './target.mjs' }, { alias: 'again', module: './target.mjs' },
  ])
  assert.deepEqual(native('deferred-await-fixtures', 'dependency'), {
    status: machine.result().status, observed: machine.result().trace.map(([, n]) => n),
  })
})

test('fresh replay verifies completed job prefixes and reconstructs the exact next job', () => {
  for (const [directory, mode, asyncDag] of [
    ['async-namespace-fixtures', 'resolve', 'queued'],
    ['paired-esm-fixtures', 'resolve', 'paired-cycle'],
    ['ring-esm-fixtures', 'reject', 'ring-cycle'],
    ['ring-esm-fixtures', 'tdz', 'ring-cycle'],
  ]) {
    const envelope = lowerLinkedModuleEnvelope(compileStaticGraph(fixture(directory, mode),
      './c.js', { asyncDag, namespaces: true }))
    const machine = createLinkedModuleStepper(envelope)
    const initial = machine.snapshot()
    const steps = drain(machine)
    const expected = machine.result()
    for (let length = 0; length <= steps.length; length++) {
      const witness = JSON.parse(JSON.stringify({ format: linkedReplayWitnessFormat, envelope, prefix: steps.slice(0, length) }))
      const replayed = replayLinkedModulePrefix(envelope, witness)
      assert.deepEqual(replayed.snapshot, length ? steps[length - 1].after : initial)
      assert.deepEqual(replayed.next, steps[length] ?? null)
      assert.deepEqual(replayed.result, length === steps.length ? expected : null)
      assert.deepEqual(replayed.observations.map(({ module, value }) => [module, value.value]),
        expected.trace.slice(0, replayed.snapshot.observationCount))
    }
    const corrupted = { format: linkedReplayWitnessFormat, envelope, prefix: structuredClone(steps) }
    corrupted.prefix[0].after.modules[0].pc++
    assert.throws(() => replayLinkedModulePrefix(envelope, corrupted), /prefix mismatch/)
    const spliced = { format: linkedReplayWitnessFormat, envelope, prefix: [...steps, steps.at(-1)] }
    assert.throws(() => replayLinkedModulePrefix(envelope, spliced), /prefix mismatch/)
    const changed = structuredClone(envelope)
    changed.modules.find((m) => m.url === './sibling.js').steps.at(-1)[1] = ['number', 7]
    assert.throws(() => replayLinkedModulePrefix(changed, { ...spliced, prefix: [] }), /envelope mismatch/)
    assert.deepEqual(native(directory, mode), { status: expected.status, observed: expected.trace.map(([, n]) => n) })
  }
})
