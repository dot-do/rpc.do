import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, namespaceAsyncGraphFormat } from './static-esm-graph.mjs'
import { lowerLinkedModuleEnvelope, createLinkedModuleStepper, runLinkedModuleEnvelope, requiredLinkedEnvelopeCapability,
  replayLinkedModulePrefix, linkedReplayWitnessFormat, linkedNamespaceAsyncFormat, linkedQuotedNamespaceExportsFormat,
  linkedEnvelopeFormat } from './linked-module-envelope.mjs'

test('owned top-level async producer updates live namespace data before downstream publication', async () => {
  const root = new URL('./namespace-async-fixtures/', import.meta.url)
  const input = Object.fromEntries(['entry', 'producer', 'barrel', 'side'].map((name) => [
    './' + name + '.mjs', readFileSync(new URL(name + '.mjs', root), 'utf8'),
  ]))
  const compile = (src) => compileStaticGraph(src, './entry.mjs', { namespaceAsync: true })
  const make = (src) => lowerLinkedModuleEnvelope(compile(src))
  const comparisons = []
  for (const fulfilled of [true, false]) {
    const src = fulfilled ? input : { ...input, './producer.mjs': input['./producer.mjs'].replace('pause(1)', 'pause(0)') }
    const graph = compile(src)
    assert.equal(graph.format, namespaceAsyncGraphFormat)
    const plan = lowerLinkedModuleEnvelope(graph)
    assert.equal(requiredLinkedEnvelopeCapability(plan), linkedNamespaceAsyncFormat)
    const port = { exportRead: { module: './entry.mjs', export: 'latest', cell: './producer.mjs:count', type: 'number' } }
    const machine = createLinkedModuleStepper(plan, port)
    const initial = machine.step()
    assert.equal(initial.job.kind, 'start')
    assert.equal(initial.after.modules.find(({ url }) => url === './entry.mjs').status, 'waiting')
    assert.equal(initial.after.modules.find(({ url }) => url === './producer.mjs').status, 'paused')
    assert.deepEqual(initial.after.cells.find(({ id }) => id === './producer.mjs:count').contents, { kind: 'number', value: 1 })
    assert.throws(() => machine.result(), /queued jobs/)
    const continuation = machine.step()
    assert.equal(continuation.job.url, './producer.mjs')
    assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix: [initial] }, port).next,
      continuation)
    assert.deepEqual(continuation.after.cells.find(({ id }) => id === './producer.mjs:count').contents,
      { kind: 'number', value: fulfilled ? 8 : 1 })
    const { output, status, trace } = machine.result()
    const pending = initial.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', root)), fulfilled ? 'resolve' : 'reject'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ pending, trace: trace.map(([, n]) => n),
      ...(output ? { latest: output.value } : { reason: status === 'FixtureRejection' ? 'fixture' : status }) }, native)
    if (!fulfilled) assert.equal(Object.hasOwn(machine.result(), 'output'), false)
    assert.deepEqual(runLinkedModuleEnvelope(plan, port), machine.result())
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedQuotedNamespaceExportsFormat }), /is synchronous/)
    assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedEnvelopeFormat }), /Unknown or unreachable/)
    comparisons.push({ plan, port, expected: machine.result() })
  }
  assert.throws(() => make({ ...input, './producer.mjs': input['./producer.mjs'].replace('await pause(1);', '') }),
    /Expected one owned async producer/)
  const stale = structuredClone(comparisons[0].plan)
  const producer = stale.modules.find(({ url }) => url === './producer.mjs')
  const [update] = producer.steps.splice(producer.steps.findIndex(([tag]) => tag === 'write'), 1)
  producer.steps.splice(producer.steps.findIndex(([tag]) => tag === 'pause'), 0, update)
  assert.throws(() => createLinkedModuleStepper(stale), /Expected one owned async producer/)
  const detached = structuredClone(comparisons[0].plan)
  detached.modules.find(({ url }) => url === './entry.mjs').steps = [['observe', ['number', 8]]]
  const published = []
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedNamespaceAsyncFormat] }
    run(data, options) {
      const result = runLinkedModuleEnvelope(data, options)
      published.push(...result.trace)
      return result
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/namespace-async')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/namespace-async'))
    assert.deepEqual(await rpc.capabilities(), [linkedNamespaceAsyncFormat])
    await assert.rejects(async () => rpc.run(detached), /Expected one owned async producer/)
    assert.deepEqual(published, [])
    for (const { plan, port, expected } of comparisons) assert.deepEqual(await rpc.run(plan, port), expected)
  } finally { globalThis.fetch = saved }
})
