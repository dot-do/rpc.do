import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runDynamicGraph } from './static-esm-graph.mjs'
import { linkedEnvelopeFormat, linkedEnvelopeDynamicAwaitCapability, lowerLinkedModuleEnvelope,
  requiredLinkedEnvelopeCapability, runLinkedModuleEnvelope } from './linked-module-envelope.mjs'

test('deferred root resumes after target await while a sibling proceeds, only one target evaluation', async () => {
  const root = new URL('./deferred-await-fixtures/', import.meta.url)
  const modes = ['own', 'dependency', 'reject']
  const fixture = (mode) => Object.fromEntries(['entry.mjs','target.mjs','slow.mjs','side.js','unused.mjs'].map((file) => [
    './' + file, readFileSync(new URL(mode + '/' + file, root), 'utf8'),
  ]))
  const compile = (source) => compileStaticGraph(source, './entry.mjs', { dynamic: 'queued' })
  const own = fixture('own'), dependency = fixture('dependency')
  const old = [own, dependency, fixture('reject')].map(compile)
  assert.throws(() => runDynamicGraph(old[0]), /require the linked envelope reader/)
  const plans = old.map(lowerLinkedModuleEnvelope)
  const expected = [
    { status: 'ok', trace: [['./entry.mjs', 3], ['./side.js', 4], ['./target.mjs', 2],
      ['./target.mjs', 8], ['./entry.mjs', 8], ['./entry.mjs', true]] },
    { status: 'ok', trace: [['./entry.mjs', 3], ['./slow.mjs', 2], ['./side.js', 4],
      ['./slow.mjs', 8], ['./target.mjs', 8], ['./entry.mjs', 8], ['./entry.mjs', true]] },
    { status: 'FixtureRejection', trace: [['./entry.mjs', 3], ['./slow.mjs', 2], ['./side.js', 4]] },
  ]
  for (const plan of plans) {
    assert.equal(plan.format, linkedEnvelopeFormat)
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedEnvelopeDynamicAwaitCapability)
  }
  assert.deepEqual(plans.map((plan) => runLinkedModuleEnvelope(plan)), expected)
  assert.throws(() => lowerLinkedModuleEnvelope(compile({
    ...own, './unused.mjs': 'await pause(1);',
  })), /Exceeded bounded awaits/)
  assert.throws(() => lowerLinkedModuleEnvelope(compile({
    ...own, './target.mjs': own['./target.mjs'].replace('await pause(1);', ''),
    './unused.mjs': 'await pause(1);',
  })), /deferred target dependency graph/)
  const runner = fileURLToPath(new URL('native.mjs', root))
  const native = modes.map((mode) => JSON.parse(execFileSync('node', ['--max-old-space-size=32', runner, mode], {
    timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH },
  })))
  assert.deepEqual(native, expected.map(({ status, trace }) => ({ status, observed: trace.map(([, v]) => v) })))

  const seen = []
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedEnvelopeFormat, linkedEnvelopeDynamicAwaitCapability] }
    run(plan) {
      const result = runLinkedModuleEnvelope(plan)
      seen.push(result.trace)
      return result
    }
  }
  const endpoint = new Endpoint(), saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/deferred-await')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/deferred-await'))
    assert.deepEqual(await rpc.capabilities(), [linkedEnvelopeFormat, linkedEnvelopeDynamicAwaitCapability])
    const cycle = structuredClone(plans[1])
    cycle.modules.find((m) => m.url === './slow.mjs').requests.push('./target.mjs')
    await assert.rejects(async () => rpc.run(cycle), /paired SCC must be reachable/)
    assert.deepEqual(seen, [])
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(plan))), expected)
  } finally { globalThis.fetch = saved }
})
