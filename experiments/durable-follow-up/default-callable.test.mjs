import { lowerLinkedModuleEnvelope, requiredLinkedEnvelopeCapability, linkedDefaultCallableFormat, createLinkedModuleStepper, runLinkedModuleEnvelope, replayLinkedModulePrefix, linkedReplayWitnessFormat, linkedEnvelopeFormat } from './linked-module-envelope.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { compileStaticGraph, runStaticGraph, defaultCallableGraphFormat, namespaceGraphFormat } from './static-esm-graph.mjs'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'

test('an indirect default function is callable during cyclic instantiation, while an arrow is TDZ', async () => {
  const dir = new URL('./default-callable-fixtures/', import.meta.url)
  const plans = []
  for (const [variant, expected] of [
    ['hoisted', { status: 'ok', trace: [['./consumer.mjs', 2], ['./consumer.mjs', 7], ['./entry.mjs', 3], ['./entry.mjs', 4]] }],
    ['named', { status: 'ok', trace: [['./consumer.mjs', 2], ['./consumer.mjs', 7], ['./consumer.mjs', 7], ['./entry.mjs', 3], ['./entry.mjs', 7], ['./entry.mjs', 4]] }],
    ['lexical', { status: 'ReferenceError', trace: [['./consumer.mjs', 2]] }],
    ['duplicate', { status: 'SyntaxError', trace: [] }],
    ['late', { status: 'ok', trace: [['./callable.mjs', 3], ['./callable.mjs', 4], ['./entry.mjs', 2], ['./entry.mjs', 7]] }],
  ]) {
    const files = variant === 'late' ? ['entry', 'callable'] : ['entry', 'consumer', 'barrel']
    const src = Object.fromEntries(files.map((name) => ['./' + name + '.mjs',
      readFileSync(new URL(variant + '/' + name + '.mjs', dir), 'utf8')]))
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', dir)), variant],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
    assert.deepEqual(native, { status: expected.status, observed: expected.trace.map(([, n]) => n) })
    const compile = (values) => compileStaticGraph(values, './entry.mjs', { defaultCallable: true })
    if (variant === 'duplicate') {
      assert.throws(() => compile(src), /Duplicate explicit export/)
    } else {
      const plan = compile(src)
      assert.equal(plan.format, defaultCallableGraphFormat)
      assert.deepEqual(runStaticGraph(plan), expected)
      const envelope = lowerLinkedModuleEnvelope(plan)
      assert.equal(requiredLinkedEnvelopeCapability(envelope), linkedDefaultCallableFormat)
      assert.deepEqual(runLinkedModuleEnvelope(envelope), expected)
      const machine = createLinkedModuleStepper(envelope)
      const initial = machine.snapshot()
      const owner = variant === 'late' ? './callable.mjs' : './entry.mjs'
      assert.equal(initial.modules.find(({ url }) => url === owner).status, 'unstarted')
      assert.equal(initial.cells.find(({ id }) => id === owner + (variant === 'named' ? ':choose' : ':default')).contents.kind,
        ['named', 'hoisted'].includes(variant) ? 'default-callable' : 'uninitialized')
      if (variant === 'named') {
        const linkedEntry = envelope.modules.find(({ url }) => url === './entry.mjs')
        assert.deepEqual(linkedEntry.exports, [['also', './entry.mjs:choose'], ['default', './entry.mjs:choose']])
        assert.deepEqual(linkedEntry.cells, [['./entry.mjs:choose', false]])
        assert.throws(() => compile({ ...src, './entry.mjs': src['./entry.mjs'] + 'choose = 8;' }), /Invalid write/)
      }
      const first = machine.step()
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope, prefix: [] }).next, first)
      assert.deepEqual(machine.result(), expected)
      if (variant === 'hoisted') {
        assert.throws(() => createLinkedModuleStepper(envelope, { exportRead: {
          module: './entry.mjs', export: 'default', cell: './entry.mjs:default', type: 'number',
        } }), /cell provenance mismatch/)
        assert.throws(() => createLinkedModuleStepper({ ...envelope, format: linkedEnvelopeFormat }))
      }
      plans.push({ plan, envelope, expected })
      if (variant === 'hoisted') {
        assert.throws(() => compile({ ...src, './consumer.mjs': src['./consumer.mjs'].replace('callable()', 'callable') }), /Invalid module operand/)
        assert.throws(() => compile({ ...src, './consumer.mjs': src['./consumer.mjs'].replace('callable()', 'callable(1)') }), /nullary/)
        assert.throws(() => runStaticGraph({ ...plan, format: namespaceGraphFormat }))
      }
    }
  }
  const forged = structuredClone(plans[0].plan)
  const barrel = forged.modules.find(({ url }) => url === './barrel.mjs')
  barrel.exports.push([...barrel.exports[0]])
  const forgedLinked = structuredClone(plans[0].envelope)
  const entry = forgedLinked.modules.find(({ url }) => url === './entry.mjs')
  const callable = entry.steps.find(([tag]) => tag === 'hoist-default-callable')
  entry.steps.push([...callable])
  assert.throws(() => createLinkedModuleStepper(forgedLinked), /Invalid linked defining callable declaration/)
  const published = []
  class Endpoint extends RpcTarget {
    capabilities() { return [defaultCallableGraphFormat, linkedDefaultCallableFormat] }
    run(plan) {
      const result = plan.format === linkedDefaultCallableFormat ? runLinkedModuleEnvelope(plan) : runStaticGraph(plan)
      published.push(...result.trace)
      return result
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/default-callable')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/default-callable'))
    assert.deepEqual(await rpc.capabilities(), [defaultCallableGraphFormat, linkedDefaultCallableFormat])
    await assert.rejects(async () => rpc.run(forged), /Duplicate explicit export/)
    await assert.rejects(async () => rpc.run(forgedLinked), /Invalid linked defining callable declaration/)
    assert.deepEqual(published, [])
    for (const { plan, envelope, expected } of plans) {
      assert.deepEqual(await rpc.run(plan), expected)
      assert.deepEqual(await rpc.run(envelope), expected)
    }
  } finally { globalThis.fetch = saved }
})
