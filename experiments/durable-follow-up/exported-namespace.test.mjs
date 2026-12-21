import { lowerLinkedModuleEnvelope, runLinkedModuleEnvelope, createLinkedModuleStepper, linkedEnvelopeFormat, linkedNamespaceExportsFormat, requiredLinkedEnvelopeCapability, linkedReplayWitnessFormat, replayLinkedModulePrefix } from './linked-module-envelope.mjs'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runStaticGraph, namespaceExportsGraphFormat } from './static-esm-graph.mjs'

test('namespace re-export identity survives default forwarding and live reads', async () => {
  const root = new URL('./exported-namespace-fixtures/', import.meta.url)
  const files = ['core.js', 'barrel.js', 'forward.js', 'entry.js', 'mirror.js']
  const src = Object.fromEntries(files.map((file) => ['./' + file, readFileSync(new URL(file, root), 'utf8')]))
  const compile = (sources) => compileStaticGraph(sources, './entry.js', { namespaceExports: true })
  const expected = { status: 'ok', trace: [
    ['./core.js', 8], ...[8, 1, true, true, true, 8, false, 8].map((v) => ['./entry.js', v]),
  ] }
  let requests = 0
  const observed = []
  class Endpoint extends RpcTarget {
    capabilities() { return [namespaceExportsGraphFormat, linkedNamespaceExportsFormat] }
    run(plan) {
      assert([namespaceExportsGraphFormat, linkedNamespaceExportsFormat].includes(plan.format))
      const result = plan.format === linkedNamespaceExportsFormat ? runLinkedModuleEnvelope(plan) : runStaticGraph(plan)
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
    assert.throws(() => compile({ ...src, './entry.js': src['./entry.js'] + 'observe(outer.ns.missing);' }), /Absent namespace/)
    assert.throws(() => compile({ ...src, './entry.js': src['./entry.js'] + 'observe(outer.ns);' }), /not a portable value/)
    assert.throws(() => compile({ ...src, './entry.js': src['./entry.js'] + 'observe(outer.ns.value === direct);' }), /requires namespaces/)
    assert.throws(() => compileStaticGraph(src, './entry.js', { namespaces: true }))
    assert.equal(requests, 0)
    assert.deepEqual(observed, [])
    assert.deepEqual(runStaticGraph(plan), expected)
    const linked = lowerLinkedModuleEnvelope(plan)
    assert.equal(requiredLinkedEnvelopeCapability(linked), linkedNamespaceExportsFormat)
    assert.deepEqual(runLinkedModuleEnvelope(linked), expected)
    const canonicalBarrel = linked.modules.find(({ url }) => url === './barrel.js')
    assert.deepEqual(canonicalBarrel.exports, [
      ['default', ['namespace', './core.js']], ['ns', ['namespace', './core.js']],
    ])
    const machine = createLinkedModuleStepper(linked), first = machine.step()
    assert.deepEqual(replayLinkedModulePrefix(linked, { format: linkedReplayWitnessFormat, envelope: linked, prefix: [] }).next, first)
    assert.deepEqual(machine.result(), expected)
    assert.throws(() => createLinkedModuleStepper({ ...linked, format: linkedEnvelopeFormat }), /Unknown or unreachable/)
    const forgedLinked = structuredClone(linked)
    forgedLinked.modules.find(({ url }) => url === './entry.js').steps.push(['observe', ['namespace-path', ['outer', 'ns', 'unknown']]])
    assert.throws(() => createLinkedModuleStepper(forgedLinked), /Absent linked namespace export/)
    const runner = fileURLToPath(new URL('native.mjs', root))
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', runner], {
      timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH },
    }))
    assert.deepEqual(native, expected.trace.map(([, value]) => value))
    const rpc = RPC(http('https://fixture.invalid/namespaces'))
    assert.deepEqual(await rpc.capabilities(), [namespaceExportsGraphFormat, linkedNamespaceExportsFormat])
    const forged = structuredClone(plan)
    forged.modules.find(({ url }) => url === './entry.js').steps.push(['observe', ['namespace-path', ['outer', 'ns', 'unknown']]])
    await assert.rejects(async () => rpc.run(forged), /Absent namespace/)
    await assert.rejects(async () => rpc.run(forgedLinked), /Absent linked namespace export/)
    assert.deepEqual(observed, [])
    assert.deepEqual(await rpc.run(plan), expected)
    assert.deepEqual(await rpc.run(linked), expected)
  } finally { globalThis.fetch = saved }
})
