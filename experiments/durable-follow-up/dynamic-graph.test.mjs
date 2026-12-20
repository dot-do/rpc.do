import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runDynamicGraph, dynamicGraphFormat } from './static-esm-graph.mjs'

test('literal dynamic imports load only when awaited, reuse namespaces, and defer missing failure', async () => {
  const fixtures = ['success', 'missing']
  const readFixture = (fixture) => Object.fromEntries(['setup.js', 'entry.mjs', 'data.mjs', 'unused.mjs'].map((file) => [
    './' + file, readFileSync(new URL('./dynamic-esm-fixtures/' + fixture + '/' + file, import.meta.url), 'utf8'),
  ]))
  const [success, missing] = fixtures.map(readFixture)
  const expected = [
    { status: 'ok', trace: [['./setup.js', 3], ['./entry.mjs', 3], ['./data.mjs', 2],
      ['./entry.mjs', 8], ['./entry.mjs', true], ['./entry.mjs', 8]] },
    { status: 'ModuleNotFound', trace: [['./setup.js', 3], ['./entry.mjs', 3]] },
  ]
  let requests = 0
  const observed = []
  class Endpoint extends RpcTarget {
    capabilities() { return [dynamicGraphFormat] }
    run(plan) {
      const result = runDynamicGraph(plan)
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
    const plans = [success, missing].map((src) => JSON.parse(JSON.stringify(compile(src))))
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
    assert.deepEqual(plans.map(runDynamicGraph), expected)
    const nativePath = fileURLToPath(new URL('./dynamic-esm-fixtures/native.mjs', import.meta.url))
    const native = fixtures.map((fixture) => JSON.parse(execFileSync('node',
      ['--max-old-space-size=32', nativePath, fixture],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }
    )))
    assert.deepEqual(native, expected.map((result) => ({
      status: result.status, observed: result.trace.map(([, value]) => value),
    })))
    const rpc = RPC(http('https://fixture.invalid/async'))
    assert.deepEqual(await rpc.capabilities(), [dynamicGraphFormat])
    const bad = structuredClone(plans[0])
    bad.modules.find((module) => module.url === './entry.mjs').steps.find((op) => op[0] === 'dynamic-import')[2] = '../outside.mjs'
    await assert.rejects(async () => rpc.run(bad), /Invalid dynamic import/)
    assert.deepEqual(observed, [])
    const before = requests
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(plan))), expected)
    assert.equal(requests - before, 1)
  } finally { globalThis.fetch = saved }
})
