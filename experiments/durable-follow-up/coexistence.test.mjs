import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { createDispatch, protocol } from './coexistence.mjs'

const root = process.env.COEXISTENCE_INPUTS
if (!root) throw Error('Run through run-coexistence.sh to resolve pinned inputs')
const load = (file) => import(pathToFileURL(resolve(root, file)))
const { lowerValues, runValues } = await load('portable-values.mjs')
const { compileStaticGraph, runStaticGraph } = await load('static-esm-graph.mjs')
const { compileTypeScriptFixture } = await load('portable-ts.mjs')
const { runLinkedFixture } = await load('portable-esm.mjs')
const { admitEsm } = await load('esm-profile.mjs')
const copy = (value) => JSON.parse(JSON.stringify(value))
const values = 'portable-values/1'
const modules = 'portable-esm-static-graph/1'
const typescript = 'portable-esm-live-binding/1'
const observation = (scope, value) => ['observe', scope, ['number', String(value)]]

test('one negotiated Cap’n Web batch transports pinned values, static ESM and erased TypeScript plans', async () => {
  const mux = createDispatch({ runValues, runStaticGraph, admitEsm, runLinkedFixture })
  const observed = []
  class Endpoint extends RpcTarget {
    capabilities() { return mux.capabilities() }
    run(version, profile, plan) {
      const outcome = mux.run(version, profile, plan)
      observed.push(...outcome.trace)
      return outcome
    }
  }
  const server = new Endpoint()
  const oldFetch = globalThis.fetch
  let batches = 0
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/coexistence')
    batches++
    return newHttpBatchRpcResponse(new Request(url, init), server)
  }
  try {
    const positive = [
      [values, lowerValues('export function run() { return 0 / (0 - 1); }'), { completion: ['return', ['number', '-0']], trace: [] }],
      [values, lowerValues('export function run() { return 0 / 0; }'), { completion: ['return', ['number', 'NaN']], trace: [] }],
      [values, lowerValues('export function run() { throw 4; }'), { completion: ['throw', ['number', '4']], trace: [] }],
      [modules, compileStaticGraph({
        './entry.js': 'import { count as n } from "./state.js"; observe(n);',
        './state.js': 'export let count = 4; observe(count); count = 9;',
      }, './entry.js'), { completion: ['ok', ['undefined']], trace: [observation('./state.js', 4), observation('./entry.js', 9)] }],
      [typescript, compileTypeScriptFixture({
        './types.ts': 'export type Count = number;',
        './state.ts': 'import type { Count } from "./types.js"; export let count: Count = 1; export function set(n: Count): void { count = n; }',
        './entry.ts': 'import { count as value, set as mutate } from "./state.js"; declare function observe(n: number): void; export function run(): void { observe(value); mutate(7); observe(value); }',
      }).plan, { completion: ['ok', ['undefined']], trace: [observation('./entry.js', 1), observation('./entry.js', 7)] }],
    ]
    assert.equal(batches, 0)
    assert.deepEqual(observed, [])
    for (const [profile, plan, expected] of positive) assert.deepEqual(mux.run(protocol, profile, copy(plan)), expected)

    const rpc = RPC(http('https://fixture.invalid/coexistence'))
    assert.deepEqual(await rpc.capabilities(), { protocol, profiles: [values, modules, typescript] })
    const malformed = copy(positive[3][1])
    malformed.modules.at(-1).steps.push(['unsupported'])
    await assert.rejects(async () => rpc.run(protocol, modules, malformed))
    await assert.rejects(async () => rpc.run('portable-program-dispatch/2', modules, positive[3][1]), /unsupported dispatch/)
    await assert.rejects(async () => rpc.run(protocol, values, positive[3][1]), /profile mismatch/)
    assert.deepEqual(observed, [])
    const before = batches
    const results = await Promise.all(positive.map(([profile, plan]) => rpc.run(protocol, profile, copy(plan))))
    assert.deepEqual(results, positive.map(([, , expected]) => expected))
    assert.equal(batches - before, 1)
    assert.equal(observed.length, 4)
  } finally { globalThis.fetch = oldFetch }
})
