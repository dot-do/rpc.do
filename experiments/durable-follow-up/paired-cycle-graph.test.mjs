import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runAsyncGraph, pairedCycleGraphFormat } from './static-esm-graph.mjs'

test('closed async SCC gates outside dependents on cycle root and preserves failures', async () => {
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
    capabilities() { return [pairedCycleGraphFormat] }
    run(plan) {
      const result = runAsyncGraph(plan)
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
    const plans = [resolve, reject, tdz].map((src) => JSON.parse(JSON.stringify(compile(src))))
    assert.throws(() => compile({
      ...resolve, './core.js': resolve['./core.js'] + "export * from './sibling.js';",
    }), /Paired SCC must be closed/)
    assert.throws(() => compileStaticGraph(resolve, './c.js', { asyncDag: 'queued', namespaces: true }), /Async cycles unsupported/)
    assert.equal(requests, 0)
    assert.deepEqual(observed, [])
    assert.deepEqual(plans.map(runAsyncGraph), expected)
    const nativePath = fileURLToPath(new URL('./paired-esm-fixtures/native.mjs', import.meta.url))
    const native = fixtures.map((fixture) => JSON.parse(execFileSync('node',
      ['--max-old-space-size=32', nativePath, fixture],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }
    )))
    assert.deepEqual(native, expected.map((result) => ({
      status: result.status, observed: result.trace.map(([, value]) => value),
    })))
    const rpc = RPC(http('https://fixture.invalid/async'))
    assert.deepEqual(await rpc.capabilities(), [pairedCycleGraphFormat])
    const bad = structuredClone(plans[0])
    bad.modules.find((module) => module.url === './core.js').requests.push('./sibling.js')
    bad.modules.find((module) => module.url === './core.js').exports.push(['star', './sibling.js'])
    await assert.rejects(async () => rpc.run(bad), /Paired SCC must be closed/)
    assert.deepEqual(observed, [])
    const before = requests
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(plan))), expected)
    assert.equal(requests - before, 1)
  } finally { globalThis.fetch = saved }
})
