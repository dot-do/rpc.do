import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runStaticGraph, unicodeNamespaceExportsGraphFormat, quotedNamespaceExportsGraphFormat } from './static-esm-graph.mjs'
import { lowerLinkedModuleEnvelope, createLinkedModuleStepper, runLinkedModuleEnvelope, requiredLinkedEnvelopeCapability,
  replayLinkedModulePrefix, linkedReplayWitnessFormat, linkedUnicodeNamespaceExportsFormat, linkedQuotedNamespaceExportsFormat, linkedNamespaceExportsFormat } from './linked-module-envelope.mjs'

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

test('Unicode export names retain exact code units and namespace keys sort by UTF-16', async () => {
  const dir = new URL('./quoted-export-fixtures/', import.meta.url)
  const sources = (kind) => Object.fromEntries(['entry', 'core'].map((n) => [
    './' + n + '.mjs', readFileSync(new URL(kind + '/' + n + '.mjs', dir), 'utf8'),
  ]))
  const native = (kind) => JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', dir)), kind], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  const legacy = compileStaticGraph(sources('unicode'), './entry.mjs', { quotedNamespaceExports: 'unicode' })
  const plan = lowerLinkedModuleEnvelope(legacy)
  const keys = ['10-x', '2-x', 'a', 'a!', 'e\u0301', '\u00e9', '🌍', '\uE000']
  const values = [3, 4, 5, 3, 4, keys.join(',')]
  const expected = { status: 'ok', trace: values.map((n) => ['./entry.mjs', n]) }
  assert.deepEqual(native('unicode'), { status: 'ok', trace: values })
  assert.deepEqual(native('surrogate'), { status: 'SyntaxError', trace: [] })
  assert.throws(() => compileStaticGraph(sources('surrogate'), './entry.mjs', { quotedNamespaceExports: 'unicode' }),
    /ill-formed Unicode/)
  assert.throws(() => compileStaticGraph(sources('unicode'), './entry.mjs', { quotedNamespaceExports: true }), /outside bounded/)
  const integerKeys = sources('unicode')
  integerKeys['./core.mjs'] = integerKeys['./core.mjs'].replace("'10-x'", "'10'")
  assert.throws(() => compileStaticGraph(integerKeys, './entry.mjs', { quotedNamespaceExports: 'unicode' }), /outside bounded/)
  assert.equal(legacy.format, unicodeNamespaceExportsGraphFormat)
  assert.equal(requiredLinkedEnvelopeCapability(plan), linkedUnicodeNamespaceExportsFormat)
  assert.deepEqual(plan.modules.find(({ url }) => url === './core.mjs').exports.map(([name]) => name), keys)
  assert.deepEqual(runStaticGraph(legacy), expected)
  const machine = createLinkedModuleStepper(plan), first = machine.step()
  assert.deepEqual(replayLinkedModulePrefix(plan, { format: linkedReplayWitnessFormat, envelope: plan, prefix: [] }).next, first)
  assert.deepEqual(machine.result(), expected)
  assert.throws(() => createLinkedModuleStepper({ ...plan, format: linkedQuotedNamespaceExportsFormat }), /Unknown or unreachable|Invalid linked namespace keys/)
  const forged = structuredClone(plan)
  forged.modules.find(({ url }) => url === './core.mjs').exports.push([String.fromCharCode(0xd800), './core.mjs:a'])
  const observed = []
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedUnicodeNamespaceExportsFormat] }
    run(data) {
      const output = runLinkedModuleEnvelope(data)
      observed.push(...output.trace)
      return output
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/unicode-export')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/unicode-export'))
    assert.deepEqual(await rpc.capabilities(), [linkedUnicodeNamespaceExportsFormat])
    // Check JS well-formedness before any possible wire codec substitution.
    assert.throws(() => createLinkedModuleStepper(forged), /Unknown or unreachable|Noncanonical/)
    assert.deepEqual(observed, [])
    assert.deepEqual(await rpc.run(plan), expected)
  } finally { globalThis.fetch = saved }
})
