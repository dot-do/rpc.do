import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph } from './static-esm-graph.mjs'
import { createLinkedModuleStepper, describeLinkedModuleCapability, lowerLinkedModuleEnvelope, runLinkedModuleDispatch,
  linkedOwnedRecordFormat, linkedReplayWitnessFormat, replayLinkedModulePrefix } from './linked-module-envelope.mjs'

test('one owned lexical record substrate executes a handwritten IIFE and byte-exact checked TypeScript enum output', async () => {
  const base = new URL('./lexical-callable-fixtures/owned-record/', import.meta.url)
  const entry = './entry.mjs', state = './state.mjs'
  const read = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
  class Endpoint extends RpcTarget {
    run(request, options) { return runLinkedModuleDispatch(request, options) }
  }
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/owned-record')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/owned-record'))
    for (const [mode, control, binding, writes] of [
      ['handwritten', 'handwritten', 'rack', [['row', 2], ['2', 'spare'], ['row', 7]]],
      ['emitted', 'enum', 'Tier', [['Base', 7], ['7', 'Base'], ['Ready', 8], ['8', 'Ready']]],
    ]) {
      const sources = Object.fromEntries([entry, state].map(m => [m, readFileSync(new URL(mode + '/' + m.slice(2), base), 'utf8')]))
      if (mode === 'emitted') {
        assert.match(sources[state], /export var Tier;/)
        assert.match(sources[state], /Tier\[Tier\["Ready"\] = 8\] = "Ready";/)
        assert.throws(() => compileStaticGraph(sources, entry, { sourceRequests: true }))
      }
      const envelope = lowerLinkedModuleEnvelope(compileStaticGraph(sources, entry, { ownedRecords: true }))
      const descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, linkedOwnedRecordFormat)
      const stepper = createLinkedModuleStepper(envelope, read), records = []
      const before = stepper.snapshot().cells.find(cell => cell.id === state + ':' + binding).contents
      assert.equal(before.kind, mode === 'emitted' ? 'undefined' : 'uninitialized')
      for (let step; (step = stepper.step());) records.push(step)
      const actual = stepper.result()
      const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
        fileURLToPath(new URL('native/' + control + '.mjs', base))],
        { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
      assert.deepEqual({ observed: actual.trace.map(([, v]) => v), latest: actual.output.value }, native)
      assert.deepEqual(await rpc.run({ descriptor, envelope }, read), actual)
      assert.deepEqual(replayLinkedModulePrefix(envelope, { format: linkedReplayWitnessFormat, envelope,
        prefix: JSON.parse(JSON.stringify(records)) }, read).result, actual)
      assert.deepEqual(records.flatMap(r => r.signals.filter(s => s.kind === 'owned-record-write')).map(s => [s.key, s.value.value]), writes)
      assert.throws(() => createLinkedModuleStepper(envelope, { exportRead: {
        module: state, export: binding, type: 'number', cell: state + ':' + binding,
      } }), /Export read cell provenance mismatch|Invalid export read descriptor/)
      const forged = structuredClone(envelope)
      const own = forged.modules.find(m => m.url === state).steps.find(op => op[0] === 'owned-record-iife')
      own[3][0][1] = ['owned-string', '__proto__']
      assert.throws(() => createLinkedModuleStepper(forged), /Invalid linked owned lexical record call/)
      assert.throws(() => compileStaticGraph({ ...sources, [entry]: sources[entry] + '\nobserve(' + binding + ')' },
        entry, { ownedRecords: true }), /Invalid module operand/)
      assert.throws(() => compileStaticGraph({ ...sources, [entry]: sources[entry] +
        ';\n(function (owned) { owned.row = 99; })(' + binding + ')' }, entry, { ownedRecords: true }),
      /Invalid owned lexical record call/)
    }
    const bad = {
      [entry]: 'export var table; (function (record) { observe(3); })(table);',
    }
    assert.throws(() => compileStaticGraph(bad, entry, { ownedRecords: true }), /Invalid owned lexical record call/)
    assert.throws(() => compileStaticGraph({
      [entry]: 'const table = {}; (function (owned) { owned[owned.missing] = 7; })(table);',
    }, entry, { ownedRecords: true }), /Invalid bounded owned record program/)
  } finally { globalThis.fetch = saved }
})
