import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runAsyncGraph, asyncGraphFormat } from './static-esm-graph.mjs'

test('one deterministic top-level await: sibling ordering and rejection over Cap’n Web', async () => {
  const fixtures = ['resolve', 'reject']
  const readFixture = (fixture) => Object.fromEntries(['a.js','b.js','c.js'].map((file) => [
    './' + file, readFileSync(new URL('./async-esm-fixtures/' + fixture + '/' + file, import.meta.url), 'utf8'),
  ]))
  const [resolve, reject] = fixtures.map(readFixture)
  const expected = [
    { status: 'ok', trace: [['./a.js', 1], ['./b.js', 3], ['./a.js', 2], ['./c.js', 2], ['./c.js', 3]] },
    { status: 'FixtureRejection', trace: [['./a.js', 1], ['./b.js', 3]] },
  ]
  let requests = 0
  const observed = []
  class Endpoint extends RpcTarget {
    capabilities() { return [asyncGraphFormat] }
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
    const compile = (src) => compileStaticGraph(src, './c.js', { asyncDag: true })
    const plans = [resolve, reject].map((src) => JSON.parse(JSON.stringify(compile(src))))
    for (const invalid of [
      { ...resolve, './b.js': "import { a } from './a.js';" + resolve['./b.js'],
        './a.js': "import { b } from './b.js';" + resolve['./a.js'] },
      { ...resolve, './b.js': resolve['./b.js'] + 'await pause(1);' },
      { ...resolve, './a.js': resolve['./a.js'].replace('pause(1)', 'Promise.resolve()') },
      { ...resolve, './a.js': resolve['./a.js'].replace('pause(1)', 'pause(2)') },
    ]) assert.throws(() => compile(invalid))
    assert.throws(() => compileStaticGraph(resolve, './c.js'))
    assert.equal(requests, 0)
    assert.deepEqual(observed, [])
    assert.deepEqual(plans.map(runAsyncGraph), expected)
    const nativePath = fileURLToPath(new URL('./async-esm-fixtures/native.mjs', import.meta.url))
    const native = fixtures.map((fixture) => JSON.parse(execFileSync('node',
      ['--max-old-space-size=32', nativePath, fixture],
      { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }
    )))
    assert.deepEqual(native, expected.map((result) => ({
      status: result.status, observed: result.trace.map(([, value]) => value),
    })))
    const rpc = RPC(http('https://fixture.invalid/async'))
    assert.deepEqual(await rpc.capabilities(), [asyncGraphFormat])
    const bad = structuredClone(plans[0])
    bad.modules.at(-1).steps.push(['pause', 1])
    await assert.rejects(async () => rpc.run(bad))
    assert.deepEqual(observed, [])
    const before = requests
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(plan))), expected)
    assert.equal(requests - before, 1)
  } finally { globalThis.fetch = saved }
})
