import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runStaticGraph, quotedNamespaceExportsGraphFormat } from './static-esm-graph.mjs'
import { lowerLinkedModuleEnvelope, createLinkedModuleStepper, runLinkedModuleEnvelope, requiredLinkedEnvelopeCapability,
  replayLinkedModulePrefix, linkedReplayWitnessFormat, linkedQuotedNamespaceExportsFormat, linkedNamespaceExportsFormat } from './linked-module-envelope.mjs'

test('quoted ESM export names link by decoded exact string, not local identifier syntax', async () => {
  const root = new URL('./quoted-export-fixtures/', import.meta.url)
  const source = (id) => Object.fromEntries(['entry', 'barrel', 'core'].map((name) => [
    './' + name + '.mjs', readFileSync(new URL(id + '/' + name + '.mjs', root), 'utf8'),
  ]))
  const compile = (src) => compileStaticGraph(src, './entry.mjs', { quotedNamespaceExports: true })
  const src = source('valid'), legacy = compile(src), envelope = lowerLinkedModuleEnvelope(legacy)
  const expected = { status: 'ok', trace: [8, 8, 1, 8, 8, true].map((n) => ['./entry.mjs', n]) }
  assert.equal(requiredLinkedEnvelopeCapability(envelope), linkedQuotedNamespaceExportsFormat)
  assert.deepEqual(runStaticGraph(legacy), expected)
  assert.deepEqual(runLinkedModuleEnvelope(envelope), expected)
  const port = { exportRead: { module: './barrel.mjs', export: 'x-y', cell: './core.mjs:value', type: 'number' } }
  const machine = createLinkedModuleStepper(envelope, port), first = machine.step()
  assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope, prefix: [] }, port).next, first)
  assert.deepEqual(machine.result(), { ...expected, output: { ...port.exportRead, value: 8 } })
  const native = (id) => JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', root)), id], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native('valid'), { status: 'ok', trace: expected.trace.map(([, n]) => n) })
  assert.deepEqual(native('duplicate'), { status: 'SyntaxError', trace: [] })
  assert.throws(() => compile(source('duplicate')), /Duplicate explicit export/)
  assert.throws(() => compile({ ...src, './entry.mjs': src['./entry.mjs'].replace("outer['x-y']", 'outer[live]') }),
    /Expected literal namespace export name/)
  assert.throws(() => compile({ ...src, './entry.mjs': src['./entry.mjs'].replace("'x-y'", "'wrong key'") }), /outside bounded/)
  assert.throws(() => createLinkedModuleStepper({ ...envelope, format: linkedNamespaceExportsFormat }), /Unknown or unreachable/)
  const forged = structuredClone(envelope)
  forged.modules.find(({ url }) => url === './barrel.mjs').exports.push(['plain', './core.mjs:value'])
  const observations = []
  class Endpoint extends RpcTarget {
    capabilities() { return [quotedNamespaceExportsGraphFormat, linkedQuotedNamespaceExportsFormat] }
    run(data) {
      const result = data.format === linkedQuotedNamespaceExportsFormat ? runLinkedModuleEnvelope(data) : runStaticGraph(data)
      observations.push(...result.trace)
      return result
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/quoted-export')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/quoted-export'))
    assert.deepEqual(await rpc.capabilities(), [quotedNamespaceExportsGraphFormat, linkedQuotedNamespaceExportsFormat])
    await assert.rejects(async () => rpc.run(forged), /Noncanonical name table/)
    assert.deepEqual(observations, [])
    assert.deepEqual(await rpc.run(legacy), expected)
    assert.deepEqual(await rpc.run(envelope), expected)
  } finally { globalThis.fetch = saved }
})
