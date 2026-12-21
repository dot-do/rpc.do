import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, namespaceAsyncGraphFormat, namespaceGraphFormatV2 } from './static-esm-graph.mjs'
import { lowerLinkedModuleEnvelope, createLinkedModuleStepper, runLinkedModuleEnvelope, requiredLinkedEnvelopeCapability, describeLinkedModuleCapability, runLinkedModuleDispatch,
  replayLinkedModulePrefix, linkedReplayWitnessFormat, linkedNamespaceAsyncFormat, linkedQuotedNamespaceExportsFormat,
  linkedEnvelopeFormat, linkedNamespaceGraphFormat, linkedNamespaceJsonCapability } from './linked-module-envelope.mjs'

test('owned top-level async producer updates live namespace data before downstream publication', async () => {
  const root = new URL('./namespace-async-fixtures/', import.meta.url)
  const input = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map((name) => [
    './' + name + '.mjs', readFileSync(new URL(name + '.mjs', root), 'utf8'),
  ]))
  const compile = (src) => compileStaticGraph(src, './entry.mjs', { namespaceAsync: true })
  const make = (src) => lowerLinkedModuleEnvelope(compile(src))
  const comparisons = []
  for (const fulfilled of [true, false]) {
    const src = fulfilled ? input : { ...input, './producer.mjs': input['./producer.mjs'].replace('pause(1)', 'pause(0)') }
    const graph = compile(src)
    assert.equal(graph.format, namespaceAsyncGraphFormat)
    const plan = lowerLinkedModuleEnvelope(graph)
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedNamespaceAsyncFormat)
    const port = { exportRead: { module: './entry.mjs', export: 'latest', cell: './producer.mjs:count', type: 'number' } }
    const machine = createLinkedModuleStepper(plan, port)
    const initial = machine.step()
    assert.equal(initial.job.kind, 'start')
    assert.equal(initial.after.modules.find(({ url }) => url === './entry.mjs').status, 'waiting')
    assert.equal(initial.after.modules.find(({ url }) => url === './producer.mjs').status, 'paused')
    assert.deepEqual(initial.after.cells.find(({ id }) => id === './producer.mjs:count').contents, { kind: 'number', value: 1 })
    assert.throws(() => machine.result(), /queued jobs/)
    const continuation = machine.step()
    assert.equal(continuation.job.url, './producer.mjs')
    assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix: [initial] }, port).next,
      continuation)
    assert.deepEqual(continuation.after.cells.find(({ id }) => id === './producer.mjs:count').contents,
      { kind: 'number', value: fulfilled ? 8 : 1 })
    const { output, status, trace } = machine.result()
    const pending = initial.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', root)), fulfilled ? 'resolve' : 'reject'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ pending, trace: trace.map(([, n]) => n),
      ...(output ? { latest: output.value } : { reason: status === 'FixtureRejection' ? 'fixture' : status }) }, native)
    if (!fulfilled) assert.equal(Object.hasOwn(machine.result(), 'output'), false)
    assert.deepEqual(runLinkedModuleEnvelope(plan, port), machine.result())
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedQuotedNamespaceExportsFormat }), /is synchronous/)
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedEnvelopeFormat }), /Unknown or unreachable/)
    comparisons.push({ plan, port, expected: machine.result() })
  }
  assert.throws(() => make({ ...input, './producer.mjs': input['./producer.mjs'].replace('await pause(1);', '') }),
    /Expected one owned async producer/)
  const stale = structuredClone(comparisons[0].plan)
  const producer = stale.modules.find(({ url }) => url === './producer.mjs')
  const [update] = producer.steps.splice(producer.steps.findIndex(([tag]) => tag === 'write'), 1)
  producer.steps.splice(producer.steps.findIndex(([tag]) => tag === 'pause'), 0, update)
  assert.throws(() => createLinkedModuleStepper(stale), /Expected one owned async producer/)
  const detached = structuredClone(comparisons[0].plan)
  detached.modules.find(({ url }) => url === './entry.mjs').steps = [['observe', ['number', 8]]]
  const published = []
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedNamespaceAsyncFormat] }
    run(data, options) {
      const result = runLinkedModuleEnvelope(data, options)
      published.push(...result.trace)
      return result
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/namespace-async')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/namespace-async'))
    assert.deepEqual(await rpc.capabilities(), [linkedNamespaceAsyncFormat])
    await assert.rejects(async () => rpc.run(detached), /Expected one owned async producer/)
    assert.deepEqual(published, [])
    for (const { plan, port, expected } of comparisons) assert.deepEqual(await rpc.run(plan, port), expected)
  } finally { globalThis.fetch = saved }
})


test('async namespace fanout reaches two distinct consumers and preserves native release order', async () => {
  const root = new URL('./namespace-async-fixtures/', import.meta.url)
  const shared = Object.fromEntries(['left', 'right', 'mirror', 'producer', 'barrel', 'side'].map((name) => [
    './' + name + '.mjs', readFileSync(new URL('fanout/' + name + '.mjs', root), 'utf8'),
  ]))
  const results = []
  for (const variant of ['fanout', 'reverse']) for (const fulfilled of [true, false]) {
    const src = { ...shared, './entry.mjs': readFileSync(new URL(
      'fanout/' + (variant === 'fanout' ? 'entry' : 'reverse') + '.mjs', root), 'utf8') }
    if (!fulfilled) src['./producer.mjs'] = src['./producer.mjs'].replace('pause(1)', 'pause(0)')
    const plan = lowerLinkedModuleEnvelope(compileStaticGraph(src, './entry.mjs', { namespaceAsync: true }))
    const producer = './producer.mjs', cell = producer + ':count'
    assert.deepEqual(describeLinkedModuleCapability(plan).namespaceConsumers, [
      { consumer: './left.mjs', producer, cell }, { consumer: './right.mjs', producer, cell },
    ])
    const port = { exportRead: { module: './entry.mjs', export: 'latest', cell: './left.mjs:left', type: 'number' } }
    const machine = createLinkedModuleStepper(plan, port), start = machine.step()
    const readCell = (checkpoint, id) => checkpoint.after.cells.find((item) => item.id === id).contents
    for (const consumer of ['./left.mjs:left', './right.mjs:right']) {
      assert.deepEqual(readCell(start, consumer), { kind: 'uninitialized' })
    }
    assert.throws(() => machine.result(), /queued jobs/)
    const finish = machine.step()
    assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix: [start] }, port).next, finish)
    const pending = start.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value)
    assert.deepEqual(pending, [1, 3])
    const { output, status, trace } = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', root)), fulfilled ? 'resolve' : 'reject', variant],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ pending, trace: trace.map(([, n]) => n),
      ...(output ? { latest: output.value } : { reason: status === 'FixtureRejection' ? 'fixture' : status }) }, native)
    if (fulfilled) {
      assert.deepEqual(finish.signals.filter(({ kind }) => kind === 'init').map(({ cell }) => cell), variant === 'fanout' ?
        ['./left.mjs:left', './right.mjs:right'] : ['./right.mjs:right', './left.mjs:left'])
    } else {
      assert(!finish.signals.some(({ kind }) => kind === 'init' || kind === 'observe'))
      assert.equal(Object.hasOwn(machine.result(), 'output'), false)
    }
    for (const consumer of ['./left.mjs:left', './right.mjs:right']) {
      assert.deepEqual(readCell(finish, consumer), fulfilled ? { kind: 'number', value: 8 } : { kind: 'uninitialized' })
    }
    results.push({ plan, port, expected: machine.result() })
  }

  const { plan: original, port } = results[0]
  const descriptor = describeLinkedModuleCapability(original)
  const detached = structuredClone(original)
  const replaced = detached.modules.find(({ url }) => url === './right.mjs').steps.find(([op]) => op === 'init')
  replaced[2] = ['number', 1]
  assert.equal(describeLinkedModuleCapability(detached).namespaceConsumers.length, 1)
  assert.throws(() => runLinkedModuleDispatch({ descriptor, envelope: detached }, port), /descriptor mismatch/)

  class Endpoint extends RpcTarget {
    capabilities() { return [linkedNamespaceAsyncFormat] }
    run(data, opts) { return runLinkedModuleEnvelope(data, opts) }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/namespace-fanout')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/namespace-fanout'))
    assert.deepEqual(await rpc.capabilities(), [linkedNamespaceAsyncFormat])
    for (const { plan, port, expected } of results) assert.deepEqual(await rpc.run(plan, port), expected)
  } finally { globalThis.fetch = saved }
})


test('one namespace graph contract composes two writers, exact UTF-16 keys, and optional suspension', async () => {
  const root = new URL('./namespace-async-fixtures/', import.meta.url)
  const input = Object.fromEntries(['entry', 'barrel', 'priced', 'rated', 'side'].map((name) => [
    './' + name + '.mjs', readFileSync(new URL('typed/' + name + '.mjs', root), 'utf8'),
  ]))
  const compile = (src) => compileStaticGraph(src, './entry.mjs', { namespaceGraph: true })
  const src = compile(input)
  const asyncPlan = lowerLinkedModuleEnvelope(src)
  assert.equal(src.format, namespaceGraphFormatV2)
  const info = describeLinkedModuleCapability(asyncPlan)
  assert.equal(info.capability, linkedNamespaceGraphFormat)
  assert.deepEqual(info.namespaceFeatures, { names: 'utf16-well-formed', ownKeys: true, suspension: 'owned-single-await' })
  assert.deepEqual(info.namespaceConsumers, [
    { consumer: './entry.mjs', producer: './priced.mjs', cell: './priced.mjs:price' },
  ])
  const keys = ['é', 'é', '🌍', '']
  assert.deepEqual(asyncPlan.modules.find(({ url }) => url === './barrel.mjs').exports.map(([n]) => n), keys)
  const port = { exportRead: { module: './entry.mjs', export: 'latest-price', cell: './priced.mjs:price', type: 'number' } }
  const machine = createLinkedModuleStepper(asyncPlan, port), first = machine.step()
  assert.equal(first.after.modules.find(({ url }) => url === './entry.mjs').status, 'waiting')
  assert.deepEqual(first.after.cells.find(({ id }) => id === './priced.mjs:price').contents, { kind: 'number', value: 1 })
  assert.deepEqual(first.after.cells.find(({ id }) => id === './rated.mjs:rating').contents, { kind: 'number', value: 6 })
  assert.throws(() => machine.result(), /queued jobs/)
  const final = machine.step()
  assert.deepEqual(replayLinkedModulePrefix(asyncPlan, { format: linkedReplayWitnessFormat, envelope: asyncPlan, prefix: [first] }, port).next, final)
  const { trace, output } = machine.result()
  const pending = first.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', root)), 'resolve', 'typed'],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native, { pending: [1, 6, 3], trace: [1, 6, 3, 8, 8, 6, keys.join(',')], latest: 8 })
  assert.deepEqual({ pending, trace: trace.map(([, n]) => n), latest: output.value }, native)

  const syncPlan = lowerLinkedModuleEnvelope(compile({ ...input,
    './priced.mjs': input['./priced.mjs'].replace('await pause(1);', '') }))
  const sync = describeLinkedModuleCapability(syncPlan)
  assert.equal(sync.capability, info.capability)
  assert.deepEqual(sync.namespaceFeatures, { names: 'utf16-well-formed', ownKeys: true, suspension: 'none' })
  assert.equal(runLinkedModuleEnvelope(syncPlan, port).output.value, 8)
  assert.deepEqual(sync.namespaceConsumers, [])
  assert.throws(() => runLinkedModuleDispatch({ descriptor: info, envelope: syncPlan }, port), /descriptor mismatch/)
  assert.throws(() => createLinkedModuleStepper({ ...asyncPlan, format: linkedNamespaceAsyncFormat }), /Unknown or unreachable/)

  class Endpoint extends RpcTarget {
    capabilities() { return [linkedNamespaceGraphFormat] }
    run(data, opts) { return runLinkedModuleEnvelope(data, opts) }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/typed-namespace-graph')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/typed-namespace-graph'))
    assert.deepEqual(await rpc.capabilities(), [linkedNamespaceGraphFormat])
    assert.deepEqual(await rpc.run(asyncPlan, port), machine.result())
    assert.deepEqual(await rpc.run(syncPlan, port), runLinkedModuleEnvelope(syncPlan, port))
  } finally { globalThis.fetch = saved }
})

test('one namespace graph runs independent held await owners even when entry rejects', async () => {
  const dir = new URL('./namespace-async-fixtures/parallel/', import.meta.url)
  const src = Object.fromEntries(['entry', 'priced', 'rated', 'left', 'right', 'side'].map((name) => [
    './' + name + '.mjs', readFileSync(new URL(name + '.mjs', dir), 'utf8'),
  ]))
  const plan = lowerLinkedModuleEnvelope(compileStaticGraph(src, './entry.mjs', { namespaceGraph: true }))
  const owners = ['./priced.mjs', './rated.mjs']
  const info = describeLinkedModuleCapability(plan)
  assert.equal(info.capability, linkedNamespaceGraphFormat)
  assert.deepEqual(info.namespaceFeatures, { names: 'utf16-well-formed', ownKeys: false, suspension: 'owned-parallel-awaits', owners })
  const port = { module: './entry.mjs', export: 'latest-price', cell: './left.mjs:price', type: 'number' }
  const results = []
  for (const fixture of ['forward', 'reverse', 'reject']) {
    const order = fixture === 'reverse' ? [1, 0] : [0, 1]
    const fixtureReplies = order.map((num) => ({ owner: owners[num], occurrence: 1, fulfilled: !(fixture === 'reject' && num === 0) }))
    const options = { exportRead: port, fixtureReplies }
    const machine = createLinkedModuleStepper(plan, options), prefix = [], observations = [], checkpoints = []
    for (let next; (next = machine.step()); prefix.push(next)) {
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, next)
      if (next.job.kind === 'start') {
        assert.deepEqual(next.after.suspendedAwaits, owners.map((owner) => ({ owner, occurrence: 1 })))
        assert.deepEqual(next.after.queue, [])
        assert.throws(() => machine.result(), /suspended owners/)
      }
      if (next.job.kind === 'deliver-namespace-fixture') {
        checkpoints.push([...observations])
        assert(!next.signals.some(({ kind }) => kind === 'observe'))
      }
      if (fixture === 'reject' && next.job.kind === 'pause' && next.job.url === owners[0]) {
        assert.equal(next.after.modules.find(({ url }) => url === './entry.mjs').status, 'FixtureRejection')
        assert.deepEqual(next.after.suspendedAwaits, [{ owner: owners[1], occurrence: 1 }])
        assert.throws(() => machine.result(), /suspended owners/)
      }
      observations.push(...next.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
    }
    const { trace, status, output } = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./namespace-async-fixtures/native-parallel.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: trace.map(([, n]) => n),
      ...(output ? { latest: output.value } : { reason: status === 'FixtureRejection' ? 'fixture' : status }) }, native)
    assert.deepEqual(runLinkedModuleEnvelope(plan, options), machine.result())
    if (fixture === 'reject') {
      assert.equal(Object.hasOwn(machine.result(), 'output'), false)
      assert.deepEqual(prefix.at(-1).after.cells.find(({ id }) => id === './right.mjs:rating').contents, { kind: 'number', value: 6 })
      assert.deepEqual(prefix.at(-1).after.cells.find(({ id }) => id === './left.mjs:price').contents, { kind: 'uninitialized' })
    }
    results.push({ options, expected: machine.result() })
  }
  assert.throws(() => createLinkedModuleStepper(plan, { exportRead: port }), /Invalid owned namespace fixture replies/)
  const stale = structuredClone(results[0].options)
  stale.fixtureReplies[0].occurrence = 2
  assert.throws(() => createLinkedModuleStepper(plan, stale), /Invalid owned namespace fixture replies/)
  const coupled = structuredClone(plan)
  coupled.modules.find(({ url }) => url === './rated.mjs').requests.push('./priced.mjs')
  assert.equal(describeLinkedModuleCapability(coupled).namespaceFeatures.suspension, 'owned-dependent-awaits')
  assert.throws(() => runLinkedModuleDispatch({ descriptor: info, envelope: coupled }, stale), /descriptor mismatch/)
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedNamespaceGraphFormat] }
    run(data, opts) { return runLinkedModuleEnvelope(data, opts) }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/namespace-parallel')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/namespace-parallel'))
    assert.deepEqual(await rpc.capabilities(), [linkedNamespaceGraphFormat])
    await assert.rejects(async () => rpc.run(plan, stale), /Invalid owned namespace fixture replies/)
    for (const { options, expected } of results) assert.deepEqual(await rpc.run(plan, options), expected)
  } finally { globalThis.fetch = saved }
})

test('a transitive namespace dependency gates the second await owner and root publication', async () => {
  const dir = new URL('./namespace-async-fixtures/dependent/', import.meta.url)
  const src = Object.fromEntries(['entry', 'priced', 'rated', 'left', 'right', 'side'].map((name) => [
    './' + name + '.mjs', readFileSync(new URL(name + '.mjs', dir), 'utf8'),
  ]))
  const plan = lowerLinkedModuleEnvelope(compileStaticGraph(src, './entry.mjs', { namespaceGraph: true }))
  const firstOwner = './priced.mjs', secondOwner = './rated.mjs'
  const info = describeLinkedModuleCapability(plan)
  assert.equal(info.capability, linkedNamespaceGraphFormat)
  assert.deepEqual(info.namespaceFeatures.dependency, { owner: secondOwner, after: firstOwner })
  assert.equal(info.namespaceFeatures.suspension, 'owned-dependent-awaits')
  const port = { module: './entry.mjs', export: 'latest-price', cell: './left.mjs:price', type: 'number' }
  const reply = (owner, fulfilled) => ({ owner, occurrence: 1, fulfilled })
  const results = []
  for (const fixture of ['resolve', 'reject-first', 'reject-second']) {
    const fixtureReplies = fixture === 'reject-first' ? [reply(firstOwner, false)] :
      [reply(firstOwner, true), reply(secondOwner, fixture !== 'reject-second')]
    const options = { exportRead: port, fixtureReplies }
    const machine = createLinkedModuleStepper(plan, options), prefix = [], observed = [], checkpoints = []
    for (let next; (next = machine.step()); prefix.push(next)) {
      assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix }, options).next, next)
      if (next.job.kind === 'deliver-namespace-fixture') checkpoints.push([...observed])
      observed.push(...next.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value))
      if (next.job.kind === 'start') {
        assert.deepEqual(next.after.suspendedAwaits, [{ owner: firstOwner, occurrence: 1 }])
        assert.equal(next.after.modules.find(({ url }) => url === secondOwner).status, 'waiting')
        assert.throws(() => machine.result(), /queued jobs or suspended owners/)
      }
      if (next.job.kind === 'pause' && next.job.url === firstOwner) {
        assert.deepEqual(next.after.suspendedAwaits, fixture === 'reject-first' ? [] : [{ owner: secondOwner, occurrence: 1 }])
      }
    }
    const { trace, status, output } = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('./namespace-async-fixtures/native-dependent.mjs', import.meta.url)), fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ checkpoints, trace: trace.map(([, n]) => n),
      ...(output ? { latest: output.value } : { reason: status === 'FixtureRejection' ? 'fixture' : status }) }, native)
    assert.deepEqual(checkpoints[0], [1, 3])
    if (fixture === 'reject-first') {
      assert.equal(prefix.at(-1).after.cells.find(({ id }) => id === './rated.mjs:rating').contents.kind, 'uninitialized')
      assert.equal(Object.hasOwn(machine.result(), 'output'), false)
    }
    results.push({ options, expected: machine.result() })
  }
  const early = { exportRead: port, fixtureReplies: [reply(secondOwner, true), reply(firstOwner, true)] }
  assert.throws(() => createLinkedModuleStepper(plan, early), /inactive or stale owner/)
  assert.throws(() => createLinkedModuleStepper(plan,
    { exportRead: port, fixtureReplies: [reply(firstOwner, false), reply(secondOwner, true)] }), /inactive or stale owner/)

  class Endpoint extends RpcTarget {
    capabilities() { return [linkedNamespaceGraphFormat] }
    run(data, opts) { return runLinkedModuleEnvelope(data, opts) }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/namespace-dependent')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/namespace-dependent'))
    assert.deepEqual(await rpc.capabilities(), [linkedNamespaceGraphFormat])
    await assert.rejects(async () => rpc.run(plan, early), /inactive or stale owner/)
    for (const { options, expected } of results) assert.deepEqual(await rpc.run(plan, options), expected)
  } finally { globalThis.fetch = saved }
})


test('static JSON typed host leaves feed two source modules before async namespace publication', async () => {
  const root = new URL('./namespace-async-fixtures/', import.meta.url)
  const input = Object.fromEntries(['entry.mjs', 'barrel.mjs', 'priced.mjs', 'rated.mjs', 'settings.json', 'side.mjs'].map((name) => [
    './' + name, readFileSync(new URL('json/' + name, root), 'utf8'),
  ]))
  const compile = (src) => lowerLinkedModuleEnvelope(compileStaticGraph(src, './entry.mjs', { namespaceGraph: true }))
  const cases = []
  for (const fulfilled of [true, false]) {
    const src = fulfilled ? input : { ...input, './priced.mjs': input['./priced.mjs'].replace('pause(1)', 'pause(0)') }
    const plan = compile(src), info = describeLinkedModuleCapability(plan)
    assert.equal(plan.format, linkedNamespaceGraphFormat)
    assert.equal(info.capability, linkedNamespaceJsonCapability)
    assert.equal(info.hostPolicy, 'closed-json-scalar-dependencies/1')
    assert.equal(info.topology, 'acyclic-static')
    assert.deepEqual(plan.host.modules, [['./settings.json', '{"count":4}\n']])
    assert.deepEqual(plan.host.imports, [
      ['./priced.mjs', './settings.json', 'json', 'cfg'], ['./rated.mjs', './settings.json', 'json', 'cfg'],
    ])
    const port = { exportRead: { module: './entry.mjs', export: 'latest-price', cell: './priced.mjs:price', type: 'number' } }
    const machine = createLinkedModuleStepper(plan, port), start = machine.step(), end = machine.step()
    assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix: [start] }, port).next, end)
    assert.equal(start.after.modules.find(({ url }) => url === './entry.mjs').status, 'waiting')
    assert.deepEqual(start.after.cells.find(({ id }) => id === './priced.mjs:price').contents, { kind: 'number', value: 4 })
    assert.deepEqual(start.after.cells.find(({ id }) => id === './rated.mjs:rating').contents, { kind: 'number', value: 6 })
    const pending = start.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value)
    assert.deepEqual(pending, [4, 4, 6, 3])
    const { trace, output, status } = machine.result()
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', root)), fulfilled ? 'resolve' : 'reject', 'json'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ pending, trace: trace.map(([, n]) => n),
      ...(output ? { latest: output.value } : { reason: status === 'FixtureRejection' ? 'fixture' : status }) }, native)
    cases.push({ plan, port, expected: machine.result() })
  }
  assert.throws(() => compile({ ...input, './priced.mjs': input['./priced.mjs'].replace(" with { type: 'json' }", '') }), /exactly type json/)
  assert.throws(() => compile({ ...input, './settings.json': '{"count":4,"extra":1}' }), /Invalid JSON fixture bytes/)
  assert.throws(() => compile({ ...input, './rated.mjs': input['./rated.mjs'].replace('cfg.count', 'cfg.other') }), /bounded count field/)
  const forged = structuredClone(cases[0].plan)
  forged.host.imports[0][0] = './entry.mjs'
  assert.throws(() => createLinkedModuleStepper(forged), /Unbound scoped JSON alias/)
  const missingProvider = structuredClone(cases[0].plan)
  delete missingProvider.host
  assert.throws(() => createLinkedModuleStepper(missingProvider), /Unbound scoped JSON alias/)
  const published = []
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedNamespaceGraphFormat, linkedNamespaceJsonCapability] }
    run(data, opts) {
      const result = runLinkedModuleEnvelope(data, opts)
      published.push(...result.trace)
      return result
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/namespace-json')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/namespace-json'))
    assert.deepEqual(await rpc.capabilities(), [linkedNamespaceGraphFormat, linkedNamespaceJsonCapability])
    await assert.rejects(async () => rpc.run(forged), /Unbound scoped JSON alias/)
    assert.deepEqual(published, [])
    for (const { plan, port, expected } of cases) assert.deepEqual(await rpc.run(plan, port), expected)
  } finally { globalThis.fetch = saved }
})
