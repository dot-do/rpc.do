import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { compileStaticGraph, runStaticGraph, defaultCallableGraphFormat, namespaceGraphFormat } from './static-esm-graph.mjs'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'

test('an indirect default function is callable during cyclic instantiation, while an arrow is TDZ', async () => {
  const dir = new URL('./default-callable-fixtures/', import.meta.url)
  const plans = []
  for (const [variant, expected] of [
    ['hoisted', { status: 'ok', trace: [['./consumer.mjs', 2], ['./consumer.mjs', 7], ['./entry.mjs', 3], ['./entry.mjs', 4]] }],
    ['lexical', { status: 'ReferenceError', trace: [['./consumer.mjs', 2]] }],
    ['duplicate', { status: 'SyntaxError', trace: [] }],
    ['late', { status: 'ok', trace: [['./callable.mjs', 3], ['./callable.mjs', 4], ['./entry.mjs', 2], ['./entry.mjs', 7]] }],
  ]) {
    const files = variant === 'late' ? ['entry', 'callable'] : ['entry', 'consumer', 'barrel']
    const src = Object.fromEntries(files.map((name) => ['./' + name + '.mjs',
      readFileSync(new URL(variant + '/' + name + '.mjs', dir), 'utf8')]))
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', dir)), variant],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual(native, { status: expected.status, observed: expected.trace.map(([, n]) => n) })
    const compile = (values) => compileStaticGraph(values, './entry.mjs', { defaultCallable: true })
    if (variant === 'duplicate') {
      assert.throws(() => compile(src), /Duplicate explicit export/)
    } else {
      const plan = compile(src)
      assert.equal(plan.format, defaultCallableGraphFormat)
      assert.deepEqual(runStaticGraph(plan), expected)
      plans.push({ plan, expected })
      if (variant === 'hoisted') {
        assert.throws(() => compile({ ...src, './consumer.mjs': src['./consumer.mjs'].replace('callable()', 'callable') }), /Invalid module operand/)
        assert.throws(() => compile({ ...src, './consumer.mjs': src['./consumer.mjs'].replace('callable()', 'callable(1)') }), /nullary/)
        assert.throws(() => runStaticGraph({ ...plan, format: namespaceGraphFormat }))
      }
    }
  }
  const forged = structuredClone(plans[0].plan)
  const barrel = forged.modules.find(({ url }) => url === './barrel.mjs')
  barrel.exports.push([...barrel.exports[0]])
  const published = []
  class Endpoint extends RpcTarget {
    capabilities() { return [defaultCallableGraphFormat] }
    run(plan) {
      const result = runStaticGraph(plan)
      published.push(...result.trace)
      return result
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/default-callable')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/default-callable'))
    assert.deepEqual(await rpc.capabilities(), [defaultCallableGraphFormat])
    await assert.rejects(async () => rpc.run(forged), /Duplicate explicit export/)
    assert.deepEqual(published, [])
    for (const { plan, expected } of plans) assert.deepEqual(await rpc.run(plan), expected)
  } finally { globalThis.fetch = saved }
})
