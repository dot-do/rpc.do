import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runStaticGraph, namespaceGraphFormat, namespaceReflectionGraphFormat } from './static-esm-graph.mjs'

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


test('namespace own keys sort resolved exports; strict assignment fails without mutating the defining cell', async () => {
  const root = new URL('./namespace-esm-fixtures/reflection/', import.meta.url)
  const src = Object.fromEntries(['source', 'other', 'barrel', 'entry'].map((name) => [
    './' + name + '.mjs', readFileSync(new URL(name + '.mjs', root), 'utf8'),
  ]))
  const compile = (sources) => compileStaticGraph(sources, './entry.mjs', { namespaceReflection: true })
  const plan = compile(src)
  assert.equal(plan.format, namespaceReflectionGraphFormat)
  const expected = { status: 'ok', trace: [['./source.mjs', 2],
    ...['alpha,beta,default,zebra', 8, true, true, 8, 'alpha,beta,default,zebra'].map((v) => ['./entry.mjs', v])] }
  assert.deepEqual(runStaticGraph(plan), expected)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('./namespace-esm-fixtures/native-reflection.mjs', import.meta.url))],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native, expected.trace.map(([, value]) => value))
  const tdzDir = new URL('./namespace-esm-fixtures/reflection-tdz/', import.meta.url)
  const tdzPlan = compile(Object.fromEntries(['entry.mjs', 'reader.mjs'].map((file) =>
    ['./' + file, readFileSync(new URL(file, tdzDir), 'utf8')])))
  const nativeTdz = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('./namespace-esm-fixtures/native-reflection.mjs', import.meta.url)), 'tdz'],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(nativeTdz, { status: 'ReferenceError', trace: [] })
  assert.deepEqual(runStaticGraph(tdzPlan), nativeTdz)
  assert.throws(() => runStaticGraph({ ...plan, format: namespaceGraphFormat }))
  assert.throws(() => compile({ ...src, './entry.mjs': src['./entry.mjs'].replace('err instanceof TypeError', 'err instanceof Error') }),
    /Expected bounded caught namespace assignment/)
  assert.throws(() => compile({ ...src, './entry.mjs': src['./entry.mjs'].replace('Object.keys(ns)', 'Reflect.ownKeys(ns)') }))
  const forged = structuredClone(plan)
  forged.modules.find(({ url }) => url === './entry.mjs').steps.find(([tag]) => tag === 'namespace-write-catch')[1] = 'notnamespace'
  assert.throws(() => runStaticGraph(forged), /Invalid caught namespace assignment/)
  class Endpoint extends RpcTarget {
    capabilities() { return [namespaceReflectionGraphFormat] }
    run(data) { return runStaticGraph(data) }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/namespace-reflection')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/namespace-reflection'))
    assert.deepEqual(await rpc.capabilities(), [namespaceReflectionGraphFormat])
    await assert.rejects(async () => rpc.run(forged), /Invalid caught namespace assignment/)
    assert.deepEqual(await rpc.run(plan), expected)
    assert.deepEqual(await rpc.run(tdzPlan), nativeTdz)
  } finally { globalThis.fetch = saved }
})
