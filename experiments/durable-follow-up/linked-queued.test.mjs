import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runAsyncGraph } from './static-esm-graph.mjs'
import { linkedEnvelopeFormat, linkedEnvelopeQueuedCapability, lowerLinkedModuleEnvelope,
  requiredLinkedEnvelopeCapability, runLinkedModuleEnvelope } from './linked-module-envelope.mjs'

test('one linked envelope keeps queued serial/sibling ordering and scalar output across Cap’n Web', async () => {
  const root = new URL('./queued-esm-fixtures/', import.meta.url)
  const fixture = (mode) => Object.fromEntries(['a.js','b.js','c.js'].map((file) => [
    './' + file, readFileSync(new URL(mode + '/' + file, root), 'utf8'),
  ]))
  const old = ['resolve', 'reject'].map((mode) => compileStaticGraph(fixture(mode), './c.js', { asyncDag: 'queued' }))
  const plans = old.map(lowerLinkedModuleEnvelope)
  for (const plan of plans) {
    assert.equal(plan.format, linkedEnvelopeFormat)
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedEnvelopeQueuedCapability)
  }
  const reduced = fixture('resolve')
  reduced['./a.js'] = reduced['./a.js'].replace('observe(2); await pause(1);', 'observe(2);')
  reduced['./b.js'] = reduced['./b.js'].replace('await pause(1);', '')
  assert.equal(requiredLinkedEnvelopeCapability(lowerLinkedModuleEnvelope(
    compileStaticGraph(reduced, './c.js', { asyncDag: 'queued' })
  )), linkedEnvelopeFormat)

  const descriptor = { module: './a.js', export: 'a', cell: './a.js:a', type: 'number' }
  const expected = [
    { status: 'ok', trace: [['./a.js', 1], ['./b.js', 3], ['./a.js', 2], ['./b.js', 4], ['./a.js', 6], ['./c.js', 6], ['./c.js', 4]],
      output: { ...descriptor, value: 6 } },
    { status: 'FixtureRejection', trace: [['./a.js', 1], ['./b.js', 3], ['./a.js', 2], ['./a.js', 6]] },
  ]
  assert.deepEqual(old.map(runAsyncGraph), expected.map(({ status, trace }) => ({ status, trace })))
  assert.deepEqual(plans.map((plan) => runLinkedModuleEnvelope(plan, { exportRead: descriptor })), expected)
  const nativePath = fileURLToPath(new URL('native.mjs', root))
  const native = ['resolve', 'reject'].map((mode) => JSON.parse(execFileSync('node',
    ['--max-old-space-size=32', nativePath, mode],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }
  )))
  assert.deepEqual(native, expected.map(({ status, trace }) => ({ status, observed: trace.map(([, value]) => value) })))

  const seen = []
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedEnvelopeFormat, linkedEnvelopeQueuedCapability] }
    run(plan, spec) {
      const result = runLinkedModuleEnvelope(plan, { exportRead: spec })
      seen.push(result.trace)
      return result
    }
  }
  const endpoint = new Endpoint(), oldFetch = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/linked-queued')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/linked-queued'))
    assert.deepEqual(await rpc.capabilities(), [linkedEnvelopeFormat, linkedEnvelopeQueuedCapability])
    const cycle = structuredClone(plans[0])
    cycle.modules.find((m) => m.url === './a.js').requests.push('./c.js')
    await assert.rejects(async () => rpc.run(cycle, descriptor), /acyclic requests/)
    const excess = structuredClone(plans[0])
    excess.modules.at(-1).steps.push(...Array.from({ length: 6 }, () => ['pause', 1]))
    await assert.rejects(async () => rpc.run(excess, descriptor), /at most eight/)
    assert.deepEqual(seen, [])
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(plan, descriptor))), expected)
  } finally { globalThis.fetch = oldFetch }
})
