import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runStaticGraph, namespaceCallableGraphFormat } from './static-esm-graph.mjs'
import { lowerLinkedModuleEnvelope, createLinkedModuleStepper, runLinkedModuleEnvelope, requiredLinkedEnvelopeCapability,
  replayLinkedModulePrefix, linkedReplayWitnessFormat, linkedNamespaceCallableFormat, linkedQuotedNamespaceExportsFormat,
  linkedDefaultCallableFormat } from './linked-module-envelope.mjs'

test('quoted namespace re-exports compose with live callable rebinding in one module cycle', async () => {
  const dir = new URL('./namespace-callable-fixtures/', import.meta.url)
  const source = Object.fromEntries(['entry', 'owner', 'early', 'barrel', 'mirror'].map((filename) => [
    './' + filename + '.mjs', readFileSync(new URL(filename + '.mjs', dir), 'utf8'),
  ]))
  const compile = (src) => compileStaticGraph(src, './entry.mjs', { namespaceCallable: true })
  const legacy = compile(source), plan = lowerLinkedModuleEnvelope(legacy)
  assert.equal(legacy.format, namespaceCallableGraphFormat)
  assert.equal(requiredLinkedEnvelopeCapability(plan), linkedNamespaceCallableFormat)
  const expected = { status: 'ok', trace: [['./early.mjs', 7], ['./owner.mjs', 7], ['./owner.mjs', 11],
    ['./entry.mjs', true], ['./entry.mjs', false], ['./entry.mjs', 11], ['./entry.mjs', 11]] }
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', dir))], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native, expected.trace.map(([, value]) => value))
  assert.deepEqual(runStaticGraph(legacy), expected)
  assert.deepEqual(runLinkedModuleEnvelope(plan), expected)
  const machine = createLinkedModuleStepper(plan), initial = machine.snapshot(), first = machine.step()
  assert.equal(initial.cells.find(({ id }) => id === './owner.mjs:work').contents.kind, 'default-callable')
  assert.equal(initial.modules.find(({ url }) => url === './owner.mjs').status, 'unstarted')
  assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix: [] }).next, first)
  assert.equal(first.signals.filter(({ kind }) => kind === 'write-default-callable').length, 1)
  assert.deepEqual(machine.result(), expected)

  assert.throws(() => compile({ ...source, './early.mjs': source['./early.mjs'].replace("['run-now']()", "['run-now']") }),
    /not a portable value/)
  assert.throws(() => compile({ ...source, './early.mjs': source['./early.mjs'].replace("['run-now']()", "['run-now'](3)") }),
    /nullary/)
  assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedQuotedNamespaceExportsFormat }), /defining callable/)
  assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedDefaultCallableFormat }), /Unknown or unreachable/)
  const forged = structuredClone(plan)
  forged.modules.find(({ url }) => url === './early.mjs').steps.push(
    ['write-default-callable', './owner.mjs:work', 12])
  const published = []
  class Endpoint extends RpcTarget {
    capabilities() { return [namespaceCallableGraphFormat, linkedNamespaceCallableFormat] }
    run(data) {
      const result = data.format === linkedNamespaceCallableFormat ? runLinkedModuleEnvelope(data) : runStaticGraph(data)
      published.push(...result.trace)
      return result
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/namespace-callable')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/namespace-callable'))
    assert.deepEqual(await rpc.capabilities(), [namespaceCallableGraphFormat, linkedNamespaceCallableFormat])
    await assert.rejects(async () => rpc.run(forged), /Invalid defining-module callable write/)
    assert.deepEqual(published, [])
    assert.deepEqual(await rpc.run(plan), expected)
    assert.deepEqual(await rpc.run(legacy), expected)
  } finally { globalThis.fetch = saved }
})
