import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { lowerLinkedFixture, runLinkedFixture } from './portable-esm.mjs'

const { admitEsm, esmReference, esmFormat } = await import(pathToFileURL(
  resolve(process.env.INLINE_PROGRAM_FIXTURE_ROOT ?? '', 'esm-profile.mjs')
))

test('ESM aliases retain live bindings across calls over Cap’n Web', async () => {
  const samples = {
    './state.js': 'export let count = 1; export function set(n) { count = n; }',
    './entry.js': "import { count as value, set as mutate } from './state.js'; export function run() { observe(value); mutate(7); observe(value); mutate(0); observe(value); }",
  }
  let requests = 0
  const effects = []
  class Endpoint extends RpcTarget {
    capabilities() { return [esmFormat] }
    run(plan) {
      const trace = []
      runLinkedFixture(admitEsm(plan), (v) => { trace.push(['read', v]); effects.push(v) })
      return trace
    }
  }
  const saved = globalThis.fetch
  const endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/esm')
    requests++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const plan = JSON.parse(JSON.stringify(lowerLinkedFixture(samples)))
    for (const invalid of [
      { ...samples, './entry.js': samples['./entry.js'].replace('./state.js', './entry.js') },
      { ...samples, './entry.js': samples['./entry.js'].replace('count as', 'absent as') },
      { ...samples, './entry.js': samples['./entry.js'].replace('observe(value)', 'observe(import("./state.js"))') },
      { ...samples, './entry.js': samples['./entry.js'].replace('observe(value)', 'value = 5') },
      { ...samples, './state.js': samples['./state.js'].replace('1;', 'await observe(1);') },
    ]) assert.throws(() => lowerLinkedFixture(invalid), /Outside the portable ESM fixture profile/)
    assert.equal(requests, 0)
    assert.deepEqual(effects, [])
    const expected = [['read', 1], ['read', 7], ['read', 0]]
    assert.deepEqual(esmReference(plan), expected)
    const rpc = RPC(http('https://fixture.invalid/esm'))
    assert.deepEqual(await rpc.capabilities(), [esmFormat])
    const unknown = structuredClone(plan)
    unknown.steps.push(['unsupported'])
    await assert.rejects(async () => rpc.run(unknown), /invalid module instruction/)
    assert.deepEqual(effects, [])
    assert.deepEqual(await rpc.run(plan), expected)
    assert.deepEqual(effects, [1, 7, 0])
  } finally {
    globalThis.fetch = saved
  }
})

test('1092 bounded source traces agree with the independent reference', () => {
  const commands = ['observe(value);', 'mutate(0);', 'mutate(7);']
  const visit = (sequence, size) => {
    if (size === 0) {
      const plan = lowerLinkedFixture({
        './state.js': 'export let count = 1; export function set(n) { count = n; }',
        './entry.js': "import { count as value, set as mutate } from './state.js'; export function run() {" + sequence.join(' ') + '}',
      })
      const observed = []
      runLinkedFixture(admitEsm(plan), (value) => observed.push(['read', value]))
      assert.deepEqual(observed, esmReference(plan))
      return 1
    }
    return commands.reduce((n, item) => n + visit([...sequence, item], size - 1), 0)
  }
  assert.equal([1, 2, 3, 4, 5, 6].reduce((n, length) => n + visit([], length), 0), 1092)
})
