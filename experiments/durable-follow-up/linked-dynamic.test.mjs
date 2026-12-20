import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runDynamicGraph } from './static-esm-graph.mjs'
import { linkedEnvelopeFormat, linkedEnvelopeDynamicCapability, lowerLinkedModuleEnvelope,
  requiredLinkedEnvelopeCapability, runLinkedModuleEnvelope } from './linked-module-envelope.mjs'

test('canonical envelope defers literal bundle edges and distinguishes missing from TDZ', async () => {
  const fixtures = ['success', 'missing', 'tdz']
  const readFixture = (fixture) => Object.fromEntries(['setup.js', 'entry.mjs', 'data.mjs', 'unused.mjs'].map((file) => [
    './' + file, readFileSync(new URL('./dynamic-esm-fixtures/' + fixture + '/' + file, import.meta.url), 'utf8'),
  ]))
  const [success, missing, tdz] = fixtures.map(readFixture)
  const expected = [
    { status: 'ok', trace: [['./setup.js', 3], ['./entry.mjs', 3], ['./data.mjs', 2],
      ['./entry.mjs', 8], ['./entry.mjs', true], ['./entry.mjs', 8]] },
    { status: 'ModuleNotFound', trace: [['./setup.js', 3], ['./entry.mjs', 3]] },
    { status: 'ReferenceError', trace: [['./setup.js', 3], ['./entry.mjs', 3], ['./data.mjs', 2]] },
  ]
  let requests = 0
  const observed = []
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedEnvelopeFormat, linkedEnvelopeDynamicCapability] }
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
    const compile = (src) => compileStaticGraph(src, './entry.mjs', { dynamic: true })
    const old = [success, missing, tdz].map((src) => JSON.parse(JSON.stringify(compile(src))))
    const plans = old.map(lowerLinkedModuleEnvelope)
    for (const plan of plans) {
      assert.equal(plan.format, linkedEnvelopeFormat)
      assert.equal(requiredLinkedEnvelopeCapability(plan), linkedEnvelopeDynamicCapability)
    }
    const entry = plans[0].modules.find((m) => m.url === './entry.mjs')
    assert.deepEqual(entry.requests, ['./setup.js'])
    assert(entry.steps.some((op) => op[0] === 'deferred-import' && op[2] === './data.mjs'))
    assert.throws(() => compile({
      ...success, './entry.mjs': success['./entry.mjs'].replace("'./data.mjs'", "'./' + 'data.mjs'"),
    }), /literal bundle import/)
    assert.throws(() => compile({
      ...success, './entry.mjs': success['./entry.mjs'].replace('./data.mjs', 'https://example.invalid/data.mjs'),
    }), /literal bundle import/)
    assert.throws(() => compile({
      ...success, './data.mjs': success['./data.mjs'] + "const nested = await import('./unused.mjs');",
    }), /entry-local/)
    assert.throws(() => compileStaticGraph(success, './entry.mjs', { sourceRequests: true }))
    assert.throws(() => compile({
      ...success, './data.mjs': success['./data.mjs'] + "import './entry.mjs';",
    }), /forbids static dependencies/)
    assert.throws(() => compile({
      ...success, './entry.mjs': success['./entry.mjs'].replace('./data.mjs', './entry.mjs'),
    }), /Invalid dynamic import/)

    assert.equal(requests, 0)
    assert.deepEqual(observed, [])
    assert.deepEqual(old.map(runDynamicGraph), expected)
    assert.deepEqual(plans.map((plan) => runLinkedModuleEnvelope(plan)), expected)
    const nativePath = fileURLToPath(new URL('./dynamic-esm-fixtures/native.mjs', import.meta.url))
    const native = fixtures.map((fixture) => JSON.parse(execFileSync('node',
      ['--max-old-space-size=32', nativePath, fixture],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }
    )))
    assert.deepEqual(native, expected.map((result) => ({
      status: result.status, observed: result.trace.map(([, value]) => value),
    })))
    const rpc = RPC(http('https://fixture.invalid/async'))
    assert.deepEqual(await rpc.capabilities(), [linkedEnvelopeFormat, linkedEnvelopeDynamicCapability])
    const bad = structuredClone(plans[0])
    bad.modules.find((module) => module.url === './entry.mjs').steps.find((op) => op[0] === 'deferred-import')[2] = '../outside.mjs'
    await assert.rejects(async () => rpc.run(bad), /Invalid deferred bundle import/)
    const mixed = structuredClone(plans[0])
    mixed.modules.find((module) => module.url === './entry.mjs').steps.push(['pause', 1])
    await assert.rejects(async () => rpc.run(mixed), /deferred target dependency graph/)
    assert.deepEqual(observed, [])
    const before = requests
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(plan))), expected)
    assert.equal(requests - before, 1)
  } finally { globalThis.fetch = saved }
})
