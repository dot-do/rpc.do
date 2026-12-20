import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runAsyncGraph } from './static-esm-graph.mjs'
import { linkedEnvelopeFormat, lowerLinkedModuleEnvelope, runLinkedModuleEnvelope } from './linked-module-envelope.mjs'

test('legacy reader migrates await/live-alias cross-section to one canonical linked envelope', async () => {
  const fixtures = ['resolve', 'reject']
  const readFixture = (fixture) => Object.fromEntries(['core.js', 'barrel.js', 'sibling.js', 'c.js'].map((file) => [
    './' + file, readFileSync(new URL('./async-namespace-fixtures/' + fixture + '/' + file, import.meta.url), 'utf8'),
  ]))
  const [resolve, reject] = fixtures.map(readFixture)
  const expected = [
    { status: 'ok', trace: [['./core.js', 1], ['./sibling.js', 3], ['./core.js', 8],
      ['./barrel.js', 2], ['./c.js', 1], ['./c.js', 8], ['./c.js', 3]] },
    { status: 'FixtureRejection', trace: [['./core.js', 1], ['./sibling.js', 3]] },
  ]
  let requests = 0
  const observed = []
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedEnvelopeFormat] }
    run(plan) {
      const result = runLinkedModuleEnvelope(plan)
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
    const compile = (src) => compileStaticGraph(src, './c.js', { asyncDag: 'queued', namespaces: true })
    const old = [resolve, reject].map((src) => JSON.parse(JSON.stringify(compile(src))))
    const plans = old.map(lowerLinkedModuleEnvelope)
    assert.deepEqual(plans[0], lowerLinkedModuleEnvelope(compile(Object.fromEntries(Object.entries(resolve).reverse()))))
    assert.deepEqual(plans[0].modules.find((m) => m.url === './barrel.js').exports,
      [['default', './core.js:default'], ['live', './core.js:count']])
    assert.deepEqual(plans[0].modules.find((m) => m.url === './c.js').namespaces, [['ns', './barrel.js']])
    assert.throws(() => lowerLinkedModuleEnvelope({ ...old[0], format: 'portable-esm-static-namespace/1' }),
      /No linked successor adapter/)
    assert.equal(requests, 0)
    assert.deepEqual(observed, [])
    assert.deepEqual(old.map(runAsyncGraph), expected)
    assert.deepEqual(plans.map(runLinkedModuleEnvelope), expected)
    const nativePath = fileURLToPath(new URL('./async-namespace-fixtures/native.mjs', import.meta.url))
    const native = fixtures.map((fixture) => JSON.parse(execFileSync('node',
      ['--max-old-space-size=32', nativePath, fixture],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }
    )))
    assert.deepEqual(native, expected.map((result) => ({
      status: result.status, observed: result.trace.map(([, value]) => value),
    })))
    const rpc = RPC(http('https://fixture.invalid/async'))
    assert.deepEqual(await rpc.capabilities(), [linkedEnvelopeFormat])
    const bad = structuredClone(plans[0])
    bad.modules.find((m) => m.url === './c.js').steps.push(['write', './core.js:count', ['number', 9]])
    await assert.rejects(async () => rpc.run(bad), /Write outside defining module/)
    const missing = structuredClone(plans[0])
    missing.modules.find((m) => m.url === './barrel.js').exports[0][1] = './sibling.js:ready'
    await assert.rejects(async () => rpc.run(missing), /Unknown or unreachable cell/)
    assert.deepEqual(observed, [])
    const before = requests
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(plan))), expected)
    assert.equal(requests - before, 1)
  } finally { globalThis.fetch = saved }
})

test('pinned TypeScript emitter artifact links without rewrite', () => {
  const repository = fileURLToPath(new URL('../../', import.meta.url))
  const bytes = execFileSync('git', ['--no-replace-objects', 'show',
    'ab4cd0b0566ecb00b91c736bef8bc85d12d90aad:experiments/durable-follow-up/typed-linked-fixture.json'],
  { cwd: repository, timeout: 2000, maxBuffer: 32768 })
  const { entry, javascript } = JSON.parse(bytes)
  const old = compileStaticGraph(javascript, entry, { asyncDag: 'queued', namespaces: true })
  const linked = lowerLinkedModuleEnvelope(old)
  const expected = {
    status: 'ok', trace: [['./state.js', 1], ['./sibling.js', 3], ['./state.js', 8],
      ['./entry.js', 8], ['./entry.js', 8], ['./entry.js', 3]],
  }
  assert.deepEqual(runAsyncGraph(old), expected)
  assert.deepEqual(runLinkedModuleEnvelope(linked), expected)
})
