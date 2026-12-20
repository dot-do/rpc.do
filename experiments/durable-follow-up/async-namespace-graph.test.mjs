import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runAsyncGraph, asyncNamespaceGraphFormat } from './static-esm-graph.mjs'

test('async namespace consumers read live re-exports after await and are suppressed on rejection', async () => {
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
    capabilities() { return [asyncNamespaceGraphFormat] }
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
    const compile = (src) => compileStaticGraph(src, './c.js', { asyncDag: 'queued', namespaces: true })
    const plans = [resolve, reject].map((src) => JSON.parse(JSON.stringify(compile(src))))
    assert.throws(() => compile({
      ...resolve, './core.js': resolve['./core.js'] + "export * from './barrel.js';",
    }), /Async cycles unsupported/)
    assert.throws(() => compile({
      ...resolve, './barrel.js': resolve['./barrel.js'].replace('count as', 'unknown as'),
    }), /Missing named export/)
    assert.throws(() => compileStaticGraph(resolve, './c.js', { namespaces: true }))
    assert.equal(requests, 0)
    assert.deepEqual(observed, [])
    assert.deepEqual(plans.map(runAsyncGraph), expected)
    const nativePath = fileURLToPath(new URL('./async-namespace-fixtures/native.mjs', import.meta.url))
    const native = fixtures.map((fixture) => JSON.parse(execFileSync('node',
      ['--max-old-space-size=32', nativePath, fixture],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }
    )))
    assert.deepEqual(native, expected.map((result) => ({
      status: result.status, observed: result.trace.map(([, value]) => value),
    })))
    const rpc = RPC(http('https://fixture.invalid/async'))
    assert.deepEqual(await rpc.capabilities(), [asyncNamespaceGraphFormat])
    const bad = structuredClone(plans[0])
    bad.modules.find((module) => module.url === './core.js').requests.push('./barrel.js')
    bad.modules.find((module) => module.url === './core.js').exports.push(['star', './barrel.js'])
    await assert.rejects(async () => rpc.run(bad), /Async cycles unsupported/)
    assert.deepEqual(observed, [])
    const before = requests
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(plan))), expected)
    assert.equal(requests - before, 1)
  } finally { globalThis.fetch = saved }
})
