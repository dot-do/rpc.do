import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph } from './static-esm-graph.mjs'
import { describeLinkedChordCapability, linkedChordDispatchFormat, linkedChordFormat,
  linkedChordParallelFormat, linkedChordTwoAwaitFormat, linkedEnvelopeBoundedRingCapability,
  lowerLinkedModuleEnvelope, requiredLinkedEnvelopeCapability, runLinkedChordDispatch,
  runLinkedModuleEnvelope } from './linked-module-envelope.mjs'

const dir = './ring-esm-fixtures/'
const nativePath = fileURLToPath(new URL(dir + 'native.mjs', import.meta.url))
const fixture = (name, mode) => lowerLinkedModuleEnvelope(compileStaticGraph(Object.fromEntries(
  ['c', 'm0', 'm1', 'm2', 'm3', 'watch', 'sibling'].map((id) => ['./' + id + '.js',
    readFileSync(new URL(dir + name + '/' + id + '.js', import.meta.url), 'utf8')]),
), './c.js', { asyncDag: mode, namespaces: true }))
const native = (name) => JSON.parse(execFileSync('node', ['--max-old-space-size=32', nativePath, name],
  { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))

test('mixed chord handoff recomputes exact capabilities and leaves old readers unchanged', async () => {
  const names = ['chord-ok', 'two-late', 'parallel-reject']
  const plans = names.map((name, i) => fixture(name, i === 2 ? 'parallel-chord-cycle' : 'chord-cycle'))
  const requests = plans.map((envelope) => ({ envelope, descriptor: describeLinkedChordCapability(envelope) }))
  assert.deepEqual(requests.map(({ descriptor }) => descriptor), [
    { format: linkedChordDispatchFormat, capability: linkedChordFormat, width: 4, awaits: 1, topology: 'single-tla', reactions: 'combined' },
    { format: linkedChordDispatchFormat, capability: linkedChordTwoAwaitFormat, width: 4, awaits: 2, topology: 'serial-dfs-ancestry', reactions: 'combined' },
    { format: linkedChordDispatchFormat, capability: linkedChordParallelFormat, width: 4, awaits: 2, topology: 'parallel-dfs-branches', reactions: 'split' },
  ])
  const legacy = fixture('four', 'ring-cycle')
  assert.equal(requiredLinkedEnvelopeCapability(legacy), linkedEnvelopeBoundedRingCapability)
  assert.throws(() => describeLinkedChordCapability(legacy), /Expected negotiated chord envelope/)
  assert.throws(() => runLinkedModuleEnvelope(requests[0]), /Invalid linked envelope/)
  const calls = []
  class Endpoint extends RpcTarget {
    dispatch(list) {
      return list.map((request) => {
        const result = runLinkedChordDispatch(request)
        calls.push(result)
        return result
      })
    }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  try {
    const rpc = RPC(http('https://fixture.invalid/chord-matrix'))
    const [single, serial, parallel] = requests
    for (const descriptor of [
      serial.descriptor, { ...single.descriptor, surplus: true },
      { ...single.descriptor, width: 3 }, { ...single.descriptor, format: 'unknown' },
      { ...single.descriptor, topology: 'parallel-dfs-branches' },
    ]) await assert.rejects(async () => rpc.dispatch([{ ...single, descriptor }]), /descriptor mismatch/)
    const falseTopology = { ...parallel.envelope, format: linkedChordTwoAwaitFormat }
    await assert.rejects(async () => rpc.dispatch([{ envelope: falseTopology, descriptor: serial.descriptor }]), /one DFS ancestry chain/)
    assert.deepEqual(calls, [])
    const results = await rpc.dispatch(requests)
    assert.deepEqual(results, plans.map((plan) => runLinkedModuleEnvelope(plan)))
    assert.deepEqual(results.map(({ status, trace }) => ({ status, observed: trace.map(([, n]) => n) })), names.map(native))
    const { status, trace } = runLinkedModuleEnvelope(legacy)
    assert.deepEqual({ status, observed: trace.map(([, n]) => n) }, native('four'))
  } finally { globalThis.fetch = saved }
})
