import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileNamespaceSourceMapping, verifyNamespaceSourceMapping } from './linked-source-manifest.mjs'
import { createLinkedModuleStepper, describeLinkedModuleCapability, runLinkedModuleEnvelope, replayLinkedModulePrefix,
  linkedReplayWitnessFormat, linkedNamespaceGraphFormat, linkedNamespaceJsonCapability } from './linked-module-envelope.mjs'

test('canonical namespace call lowers to a verified literal callable recipe and publishes its scalar result', async () => {
  const root = new URL('./namespace-async-fixtures/', import.meta.url)
  const sources = Object.fromEntries(['entry.mjs', 'barrel.mjs', 'producer.mjs', 'side.mjs', 'settings.json'].map((name) => [
    './' + name, readFileSync(new URL('callable/' + name, root), 'utf8'),
  ]))
  const entry = './entry.mjs', capability = linkedNamespaceJsonCapability + '+literal-callable', cases = []
  for (const fulfilled of [true, false]) {
    const src = fulfilled ? sources : { ...sources, './producer.mjs': sources['./producer.mjs'].replace('pause(1)', 'pause(0)') }
    const pair = compileNamespaceSourceMapping(src, entry), { envelope, manifest } = pair
    const info = describeLinkedModuleCapability(envelope)
    const cell = './producer.mjs:work'
    assert.equal(envelope.format, linkedNamespaceGraphFormat)
    assert.equal(info.capability, capability)
    assert.equal(info.hostPolicy, 'closed-json-scalar-dependencies/1')
    assert.equal(info.namespaceFeatures.callables, 'literal-nullary')
    assert.deepEqual(info.namespaceConsumers, [{ consumer: entry, producer: './producer.mjs', cell }])
    const read = manifest.sites.find(({ module, kind }) => module === entry && kind === 'callable-call')
    const statement = "export const result = outer['data-view']['run-now']();"
    const startOfCall = src[entry].indexOf(statement)
    assert.deepEqual(read, { module: entry, statement: 2, start: startOfCall, end: startOfCall + statement.length,
      kind: 'callable-call', instruction: 0, cell, result: 'number' })
    assert.deepEqual(verifyNamespaceSourceMapping(src, entry, pair), manifest)
    const forgedMap = structuredClone(pair)
    forgedMap.manifest.sites.find(({ module, kind }) => module === entry && kind === 'callable-call').cell = entry + ':result'
    assert.throws(() => verifyNamespaceSourceMapping(src, entry, forgedMap), /site mismatch/)
    const options = { exportRead: { module: entry, export: 'latest-price', cell: entry + ':result', type: 'number' } }
    const machine = createLinkedModuleStepper(envelope, options), start = machine.step()
    assert.equal(start.after.modules.find(({ url }) => url === entry).status, 'waiting')
    assert.equal(start.after.cells.find(({ id }) => id === entry + ':result').contents.kind, 'uninitialized')
    assert.throws(() => machine.result(), /queued jobs/)
    const end = machine.step()
    assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope, prefix: [start] }, options).next, end)
    const { output, status, trace } = machine.result()
    const pending = start.signals.filter(({ kind }) => kind === 'observe').map(({ value }) => value.value)
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', root)), fulfilled ? 'resolve' : 'reject', 'callable'],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual({ pending, trace: trace.map(([, value]) => value),
      ...(output ? { latest: output.value } : { reason: status === 'FixtureRejection' ? 'fixture' : status }) }, native)
    assert.deepEqual(native.pending, [4, 7, 3])
    if (fulfilled) assert.equal(output.value, 11)
    else assert.equal(output, undefined)
    cases.push({ envelope, options, expected: machine.result() })
  }
  assert.throws(() => compileNamespaceSourceMapping({ ...sources,
    './entry.mjs': sources['./entry.mjs'].replace("['run-now']()", "['run-now'](2)") }, entry), /direct nullary/)
  const forged = structuredClone(cases[0].envelope)
  forged.modules.find(({ url }) => url === entry).steps[0][2] = ['namespace-path', ['outer', 'data-view', 'run-now']]
  assert.throws(() => createLinkedModuleStepper(forged), /not a portable value/)
  class Endpoint extends RpcTarget {
    capabilities() { return [capability] }
    run(data, options) { return runLinkedModuleEnvelope(data, options) }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/linked-namespace-callable')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/linked-namespace-callable'))
    assert.deepEqual(await rpc.capabilities(), [capability])
    for (const { envelope, options, expected } of cases) assert.deepEqual(await rpc.run(envelope, options), expected)
  } finally { globalThis.fetch = saved }
})
