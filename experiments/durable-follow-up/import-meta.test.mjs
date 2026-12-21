import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { createImportMetaRegistry } from './import-meta.mjs'
import { compileStaticGraph, runStaticGraph, importMetaGraphFormat } from './static-esm-graph.mjs'
import { lowerLinkedModuleEnvelope, createLinkedModuleStepper, requiredLinkedEnvelopeCapability, linkedImportMetaFormat,
  linkedEnvelopeFormat, replayLinkedModulePrefix, linkedReplayWitnessFormat } from './linked-module-envelope.mjs'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'

test('module identity is stable and its only host metadata is the logical bundle URL', async () => {
  const root = new URL('./import-meta-fixtures/', import.meta.url)
  const sources = Object.fromEntries(['entry.mjs', 'dep.mjs'].map((name) => [
    './' + name, readFileSync(new URL(name, root), 'utf8'),
  ]))
  const compile = (input) => compileStaticGraph(input, './entry.mjs', { importMeta: true })
  const sourcePlan = compile(sources)
  const envelope = lowerLinkedModuleEnvelope(sourcePlan)
  assert.equal(sourcePlan.format, importMetaGraphFormat)
  assert.equal(requiredLinkedEnvelopeCapability(envelope), linkedImportMetaFormat)
  const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', fileURLToPath(new URL('native.mjs', root))],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  const expected = { status: 'ok', trace: [
    ['./dep.mjs', 'bundle:/dep.mjs'], ['./dep.mjs', true], ['./entry.mjs', 'bundle:/entry.mjs'],
    ['./entry.mjs', true], ['./entry.mjs', 'bundle:/entry.mjs'],
  ] }
  assert.deepEqual(native, expected.trace.map(([, value]) => value))
  assert.deepEqual(runStaticGraph(sourcePlan), expected)
  const machine = createLinkedModuleStepper(envelope)
  const first = machine.step()
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope, prefix: [] }).next, first)
  assert.deepEqual(machine.result(), expected)
  const registry = createImportMetaRegistry()
  assert.equal(registry.same('./dep.mjs', './entry.mjs'), false)
  assert.throws(() => registry.readUrl('file:///outside.mjs'), /logical bundle/)
  assert.throws(() => compile({ ...sources, './entry.mjs': 'observe(import.meta.resolve);' }))
  assert.throws(() => compile({ ...sources, './entry.mjs': 'observe(import.meta);' }))
  assert.throws(() => compile({ ...sources, './entry.mjs': 'import.meta.url = 1;' }))
  assert.throws(() => createLinkedModuleStepper({ ...envelope, format: linkedEnvelopeFormat }), /Invalid linked import.meta/)
  const forged = structuredClone(envelope)
  forged.modules[0].steps[0][1].push('file:///outside.mjs')
  assert.throws(() => createLinkedModuleStepper(forged), /Invalid linked import.meta/)
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedImportMetaFormat] }
    run(plan) {
      const stepper = createLinkedModuleStepper(plan)
      while (stepper.step()) {}
      return stepper.result()
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/logical-import-meta')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/logical-import-meta'))
    assert.deepEqual(await rpc.capabilities(), [linkedImportMetaFormat])
    await assert.rejects(async () => rpc.run(forged), /Invalid linked import.meta/)
    assert.deepEqual(await rpc.run(envelope), expected)
  } finally { globalThis.fetch = saved }
})
