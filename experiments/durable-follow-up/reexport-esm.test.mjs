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
