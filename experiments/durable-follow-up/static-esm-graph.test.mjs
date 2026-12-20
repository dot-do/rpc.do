import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runStaticGraph, staticGraphFormat } from './static-esm-graph.mjs'

test('per-module alias cells, shared dependencies, benign cycle and TDZ via Cap’n Web', async () => {
  const fixtures = ['benign', 'tdz']
  const readFixture = (fixture) => Object.fromEntries(['a.js', 'b.js', 'c.js'].map((f) => [
    './' + f, readFileSync(new URL('./static-esm-fixtures/' + fixture + '/' + f, import.meta.url), 'utf8'),
  ]))
  const [benign, cycleError] = fixtures.map(readFixture)
  const expected = { status: 'ok', trace: [['./b.js', 2], ['./a.js', 2], ['./c.js', 8], ['./c.js', 2]] }
  const tdz = { status: 'ReferenceError', trace: [['./b.js', 2]] }
  let requests = 0
  const observed = []
  class Endpoint extends RpcTarget {
    capabilities() { return [staticGraphFormat] }
    run(plan) {
      const outcome = runStaticGraph(plan)
      observed.push(...outcome.trace)
      return outcome
    }
  }
  const old = globalThis.fetch
  const endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/modules')
    requests++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const plans = [benign, cycleError].map((src) => JSON.parse(JSON.stringify(compileStaticGraph(src, './c.js'))))
    for (const invalid of [
      { ...benign, './c.js': benign['./c.js'].replace('{ b }', '{ nope }') },
      { ...benign, './c.js': benign['./c.js'] + 'alias = 3;' },
      { ...benign, './c.js': benign['./c.js'] + 'await observe(1);' },
      { ...benign, './c.js': benign['./c.js'] + 'import("./a.js");' },
    ]) assert.throws(() => compileStaticGraph(invalid, './c.js'))
    assert.equal(requests, 0)
    assert.deepEqual(observed, [])
    assert.deepEqual(plans.map(runStaticGraph), [expected, tdz])
    const nativePath = fileURLToPath(new URL('./static-esm-fixtures/native.mjs', import.meta.url))
    const native = fixtures.map((fixture) => JSON.parse(execFileSync('node',
      ['--max-old-space-size=32', nativePath, fixture],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }
    )))
    assert.deepEqual(native, [expected, tdz].map((e) => ({
      status: e.status, observed: e.trace.map(([, v]) => v),
    })))

    const rpc = RPC(http('https://fixture.invalid/modules'))
    assert.deepEqual(await rpc.capabilities(), [staticGraphFormat])
    const broken = structuredClone(plans[0])
    broken.modules.at(-1).steps.push(['unsupported'])
    await assert.rejects(async () => rpc.run(broken))
    assert.deepEqual(observed, [])
    const before = requests
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(plan))), [expected, tdz])
    assert.equal(requests - before, 1)
  } finally { globalThis.fetch = old }
})
