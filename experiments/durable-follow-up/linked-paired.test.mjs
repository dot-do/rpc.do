import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runAsyncGraph } from './static-esm-graph.mjs'
import { linkedEnvelopeFormat, linkedEnvelopePairedCapability, lowerLinkedModuleEnvelope,
  requiredLinkedEnvelopeCapability, runLinkedModuleEnvelope } from './linked-module-envelope.mjs'

test('canonical SCC keeps the raw graph and schedules outside aliases through CycleRoot', async () => {
  const fixtures = ['resolve', 'reject', 'tdz']
  const readFixture = (fixture) => Object.fromEntries(['core.js', 'peer.js', 'watcher.js', 'sibling.js', 'c.js'].map((file) => [
    './' + file, readFileSync(new URL('./paired-esm-fixtures/' + fixture + '/' + file, import.meta.url), 'utf8'),
  ]))
  const [resolve, reject, tdz] = fixtures.map(readFixture)
  const expected = [
    { status: 'ok', trace: [['./peer.js', 2], ['./core.js', 1], ['./sibling.js', 4],
      ['./core.js', 8], ['./watcher.js', 2], ['./c.js', 8]] },
    { status: 'FixtureRejection', trace: [['./peer.js', 2], ['./core.js', 1], ['./sibling.js', 4]] },
    { status: 'ReferenceError', trace: [['./peer.js', 2]] },
  ]
  let requests = 0
  const observed = []
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedEnvelopeFormat, linkedEnvelopePairedCapability] }
    run(plan, descriptor) {
      assert.equal(requiredLinkedEnvelopeCapability(plan), linkedEnvelopePairedCapability, 'Endpoint only accepts paired SCCs')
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
    const compile = (src) => compileStaticGraph(src, './c.js', { asyncDag: 'paired-cycle', namespaces: true })
    const old = [resolve, reject, tdz].map((src) => JSON.parse(JSON.stringify(compile(src))))
    const plans = old.map(lowerLinkedModuleEnvelope)
    for (const plan of plans) assert.equal(requiredLinkedEnvelopeCapability(plan), linkedEnvelopePairedCapability)
    const byUrl = new Map(plans[0].modules.map((m) => [m.url, m]))
    assert.deepEqual(byUrl.get('./core.js').requests, ['./peer.js'])
    assert.deepEqual(byUrl.get('./peer.js').requests, ['./core.js'])
    assert.deepEqual(byUrl.get('./watcher.js').requests, ['./peer.js'])
    const descriptor = { module: './core.js', export: 'count', cell: './core.js:count', type: 'number' }
    const withOutput = [{ ...expected[0], output: { ...descriptor, value: 8 } }, ...expected.slice(1)]
    assert.throws(() => compile({
      ...resolve, './core.js': resolve['./core.js'] + "export * from './sibling.js';",
    }), /Paired SCC must be closed/)
    assert.throws(() => compileStaticGraph(resolve, './c.js', { asyncDag: 'queued', namespaces: true }), /Async cycles unsupported/)
    assert.equal(requests, 0)
    assert.deepEqual(observed, [])
    assert.deepEqual(old.map(runAsyncGraph), expected)
    assert.deepEqual(plans.map((plan) => runLinkedModuleEnvelope(plan, { exportRead: descriptor })), withOutput)
    const nativePath = fileURLToPath(new URL('./paired-esm-fixtures/native.mjs', import.meta.url))
    const native = fixtures.map((fixture) => JSON.parse(execFileSync('node',
      ['--max-old-space-size=32', nativePath, fixture],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }
    )))
    assert.deepEqual(native, expected.map((result) => ({
      status: result.status, observed: result.trace.map(([, value]) => value),
    })))
    const rpc = RPC(http('https://fixture.invalid/async'))
    assert.deepEqual(await rpc.capabilities(), [linkedEnvelopeFormat, linkedEnvelopePairedCapability])
    const wrong = structuredClone(plans[0])
    wrong.modules.find((module) => module.url === './core.js').requests.push('./sibling.js')
    await assert.rejects(async () => rpc.run(wrong, descriptor), /closed two-module SCC/)
    const larger = structuredClone(plans[0])
    larger.modules.find((module) => module.url === './core.js').requests = ['./sibling.js']
    larger.modules.find((module) => module.url === './sibling.js').requests = ['./peer.js']
    await assert.rejects(async () => rpc.run(larger, descriptor), /only accepts paired SCCs/)
    assert.deepEqual(observed, [])
    const before = requests
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(plan, descriptor))), withOutput)
    assert.equal(requests - before, 1)
  } finally { globalThis.fetch = saved }
})
