import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runStaticGraph, namespaceGraphFormat } from './static-esm-graph.mjs'

test('default expressions, live aliases, and omitted ambiguous namespace members', async () => {
  const root = new URL('./namespace-esm-fixtures/', import.meta.url)
  const files = ['core.js', 'live.js', 'right.js', 'barrel.js', 'entry.js']
  const src = Object.fromEntries(files.map((file) => ['./' + file, readFileSync(new URL(file, root), 'utf8')]))
  const compile = (sources) => compileStaticGraph(sources, './entry.js', { namespaces: true })
  const expected = { status: 'ok', trace: [
    ['./core.js', 8], ...[1, 1, 8, 8, false, false, 7].map((v) => ['./entry.js', v]),
  ] }
  let requests = 0
  const observed = []
  class Endpoint extends RpcTarget {
    capabilities() { return [namespaceGraphFormat] }
    run(plan) {
      assert.equal(plan.format, namespaceGraphFormat)
      const result = runStaticGraph(plan)
      observed.push(...result.trace)
      return result
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/namespaces')
    requests++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const plan = JSON.parse(JSON.stringify(compile(src)))
    assert.throws(() => compile({ ...src, './entry.js': src['./entry.js'] + 'observe(mixed.count);' }), /Absent namespace/)
    assert.throws(() => compile({ ...src, './entry.js': src['./entry.js'] + 'observe(ns);' }), /Invalid module operand/)
    assert.throws(() => compile({ ...src, './entry.js': "import missing from './barrel.js'; observe(missing);" }), /Missing named export/)
    assert.throws(() => compile({ ...src, './core.js': src['./core.js'] + 'export { count as default };' }), /Duplicate explicit export/)
    assert.equal(requests, 0)
    assert.deepEqual(observed, [])
    assert.deepEqual(runStaticGraph(plan), expected)
    const runner = fileURLToPath(new URL('native.mjs', root))
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', runner], {
      timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH },
    }))
    assert.deepEqual(native, expected.trace.map(([, value]) => value))
    const rpc = RPC(http('https://fixture.invalid/namespaces'))
    assert.deepEqual(await rpc.capabilities(), [namespaceGraphFormat])
    const forged = structuredClone(plan)
    forged.modules.at(-1).steps.push(['observe', ['namespace-get', 'mixed', 'count']])
    await assert.rejects(async () => rpc.run(forged), /Absent namespace/)
    assert.deepEqual(observed, [])
    assert.deepEqual(await rpc.run(plan), expected)
  } finally { globalThis.fetch = saved }
})
