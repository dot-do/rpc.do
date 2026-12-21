import { lowerLinkedModuleEnvelope, runLinkedModuleEnvelope, createLinkedModuleStepper, requiredLinkedEnvelopeCapability, describeLinkedModuleCapability, replayLinkedModulePrefix, linkedReplayWitnessFormat, linkedSyncOpenFormat, linkedEnvelopeFormat } from './linked-module-envelope.mjs'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runStaticGraph, reexportGraphFormat } from './static-esm-graph.mjs'

test('static ESM re-exports: shared-binding diamond, ambiguity and explicit precedence', async () => {
  const directory = new URL('./reexport-esm-fixtures/', import.meta.url)
  const readFixture = (fixture) => {
    const root = new URL(fixture + '/', directory)
    return Object.fromEntries(readdirSync(root).sort().map((filename) => [
      './' + filename, readFileSync(new URL(filename, root), 'utf8'),
    ]))
  }
  const compile = (src) => compileStaticGraph(src, './entry.js', { reexports: true })
  const expected = [
    { status: 'ok', trace: [['./source.js', 1], ['./left.js', 2], ['./right.js', 3], ['./barrel.js', 4], ['./entry.js', 8]] },
    { status: 'ok', trace: [['./left.js', 5], ['./right.js', 7], ['./entry.js', 7]] },
  ]
  let requests = 0
  const observed = []
  class Endpoint extends RpcTarget {
    capabilities() { return [reexportGraphFormat] }
    run(plan) {
      assert.equal(plan.format, reexportGraphFormat)
      const result = runStaticGraph(plan)
      observed.push(...result.trace)
      return result
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/reexports')
    requests++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const diamond = readFixture('diamond')
    const plans = [diamond, readFixture('precedence')].map((src) => JSON.parse(JSON.stringify(compile(src))))
    assert.throws(() => compile(readFixture('ambiguous')), /Ambiguous named export/)
    assert.throws(() => compile({ ...diamond, './right.js': "export { absent as value } from './source.js';" }), /Missing named export/)
    assert.throws(() => compile({ ...diamond, './right.js': "export { absent as value };" }), /Missing local export/)
    assert.throws(() => compile({ ...diamond, './right.js': "export { value } from './right.js';" }), /Missing named export/)
    assert.equal(requests, 0)
    assert.deepEqual(observed, [])
    assert.deepEqual(plans.map(runStaticGraph), expected)
    const nativePath = fileURLToPath(new URL('native.mjs', directory))
    const native = ['diamond', 'precedence', 'ambiguous'].map((fixture) => JSON.parse(execFileSync('node',
      ['--max-old-space-size=32', nativePath, fixture],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }
    )))
    assert.deepEqual(native, [
      ...expected.map(({ status, trace }) => ({ status, observed: trace.map(([, n]) => n) })),
      { status: 'SyntaxError', observed: [] },
    ])
    const rpc = RPC(http('https://fixture.invalid/reexports'))
    assert.deepEqual(await rpc.capabilities(), [reexportGraphFormat])
    const forged = structuredClone(plans[0])
    forged.modules.find((m) => m.url === './right.js').requests = []
    await assert.rejects(async () => rpc.run(forged), /Invalid request list/)
    assert.deepEqual(observed, [])
    const before = requests
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(plan))), expected)
    assert.equal(requests - before, 1)
  } finally { globalThis.fetch = saved }
})


test('cyclic re-export preserves explicit precedence and defining-cell identity through evaluation', async () => {
  function fixture(name) {
    const root = new URL('./reexport-esm-fixtures/' + name + '/', import.meta.url)
    return Object.fromEntries(readdirSync(root).sort().map((filename) => [
      './' + filename, readFileSync(new URL(filename, root), 'utf8'),
    ]))
  }
  const cases = {
    'cycle-precedence': { status: 'ok', trace: [['./left.js', 5], ['./right.js', 7], ['./entry.js', 8]] },
    'cycle-missing': { status: 'SyntaxError', trace: [] },
    'cycle-tdz': { status: 'ReferenceError', trace: [] },
  }
  const compile = (src) => compileStaticGraph(src, './entry.js', { reexports: true })
  const lower = (src) => lowerLinkedModuleEnvelope(compileStaticGraph(src, './entry.js', { namespaces: true }), { syncOpen: true })
  const successful = [], rejected = [], effects = []
  for (const [name, expected] of Object.entries(cases)) {
    const native = JSON.parse(execFileSync('node',
      ['--max-old-space-size=32', fileURLToPath(new URL('./reexport-esm-fixtures/native.mjs', import.meta.url)), name],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual(native, { status: expected.status, observed: expected.trace.map(([, n]) => n) })
    const src = fixture(name)
    if (name === 'cycle-missing') {
      // An explicit but unresolved cyclic export does not fall back to a star.
      // Both source compilation and receiver-side portable source admission
      // reject before any module can evaluate, even when a star has that name.
      assert.throws(() => compile(src), /Missing named export/)
      assert.throws(() => lower(src), /Missing named export/)
      const admitted = compile(fixture('cycle-precedence'))
      const forged = structuredClone(admitted)
      forged.modules.find(({ url }) => url === './barrel.js').exports.find(([kind]) => kind === 'indirect')[2] = './barrel.js'
      forged.modules.find(({ url }) => url === './barrel.js').requests.push('./barrel.js')
      assert.throws(() => runStaticGraph(forged), /Missing named export/)
      rejected.push(forged)
    } else {
      const plan = compile(src)
      assert.deepEqual(runStaticGraph(plan), expected)
      assert.deepEqual(runStaticGraph(JSON.parse(JSON.stringify(plan))), expected)
      const envelope = lower(src)
      assert.equal(requiredLinkedEnvelopeCapability(envelope), linkedSyncOpenFormat)
      assert.equal(describeLinkedModuleCapability(envelope).family, 'sync-open-scc')
      assert.deepEqual(runLinkedModuleEnvelope(envelope), expected)
      const machine = createLinkedModuleStepper(envelope), first = machine.step()
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope, prefix: [] }).next, first)
      assert.equal(first.after.modules.find(({ url }) => url === './left.js').cycleRoot, './barrel.js')
      assert.throws(() => createLinkedModuleStepper({ ...envelope, format: linkedEnvelopeFormat }), /closed two-module SCC/)
      const forged = structuredClone(envelope)
      forged.modules.find(({ url }) => url === './right.js').steps.push(['pause', 1])
      assert.throws(() => createLinkedModuleStepper(forged), /requires synchronous evaluation/)
      rejected.push(forged)
      const falseCycle = structuredClone(envelope)
      falseCycle.modules.find(({ url }) => url === './left.js').requests = []
      assert.throws(() => requiredLinkedEnvelopeCapability(falseCycle), /Expected one reachable bounded open synchronous SCC/)
      successful.push({ plan, envelope, expected })
    }
  }
  class Endpoint extends RpcTarget {
    capabilities() { return [reexportGraphFormat, linkedSyncOpenFormat] }
    run(plan) {
      const result = plan.format === linkedSyncOpenFormat ? runLinkedModuleEnvelope(plan) : runStaticGraph(plan)
      effects.push(...result.trace)
      return result
    }
  }
  const fetch = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/cyclic-reexport')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/cyclic-reexport'))
    assert.deepEqual(await rpc.capabilities(), [reexportGraphFormat, linkedSyncOpenFormat])
    for (const bad of rejected) await assert.rejects(async () => rpc.run(bad), /Missing named export|requires synchronous evaluation/)
    assert.deepEqual(effects, [])
    for (const { plan, envelope, expected } of successful) {
      assert.deepEqual(await rpc.run(plan), expected)
      assert.deepEqual(await rpc.run(envelope), expected)
    }
  } finally { globalThis.fetch = fetch }
})
