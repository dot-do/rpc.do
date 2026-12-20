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
const { lowerValues: lowerValuesV1, runValues: runValuesV1 } = await load('portable-values-v1.mjs')
const { lowerValues, runValues: runValuesV2 } = await load('portable-values-v2.mjs')
const { lowerValues: lowerValuesV5, runValues: runValuesV5 } = await load('portable-values-v5.mjs')
const { compileStaticGraph, runStaticGraph, runAsyncGraph } = await load('static-esm-graph.mjs')
const { checkAndEraseTypeScriptFixture, compileTypeScriptFixture, explicitEmitProfile } = await load('portable-ts.mjs')
const { runLinkedFixture } = await load('portable-esm.mjs')
const { admitEsm } = await load('esm-profile.mjs')
const copy = (value) => JSON.parse(JSON.stringify(value))
const valuesV1 = 'portable-values/1'
const values = 'portable-values/2'
const latestValues = 'portable-values/5'
const reexports = 'portable-esm-static-reexports/1'
const modules = 'portable-esm-static-graph/1'
const asyncModules = 'portable-esm-one-await-dag/1'
const queuedModules = 'portable-esm-queued-await-dag/1'
const typescript = 'portable-esm-live-binding/1'
const observation = (scope, value) => ['observe', scope, ['number', String(value)]]

test('one negotiated Cap’n Web batch transports pinned values, sync/async ESM and erased TypeScript plans', async () => {
  const admissions = []
  const audited = (runner) => (plan) => {
    admissions.push(plan.format)
    return runner(plan)
  }
  const mux = createDispatch({
    runValuesV1: audited(runValuesV1), runValuesV2: audited(runValuesV2), runValuesV5: audited(runValuesV5),
    runStaticGraph: audited(runStaticGraph), runAsyncGraph: audited(runAsyncGraph),
    admitEsm: audited(admitEsm), runLinkedFixture,
  })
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
    const asyncGraph = (pauseMode) => compileStaticGraph({
      './a.js': 'observe(1); await pause(' + pauseMode + '); export const a = 2; observe(a);',
      './b.js': 'export const b = 3; observe(b);',
      './c.js': "import { a } from './a.js'; import { b } from './b.js'; observe(a); observe(b);",
    }, './c.js', { asyncDag: true })
    const queuedGraph = (pauseMode) => compileStaticGraph({
      './a.js': 'observe(1); await pause(1); observe(2); await pause(1); export const a = 6; observe(a);',
      './b.js': 'observe(3); await pause(' + pauseMode + '); export const b = 4; observe(b);',
      './c.js': "import { a } from './a.js'; import { b } from './b.js'; observe(a); observe(b);",
    }, './c.js', { asyncDag: 'queued' })
    const typedForStatic = {
      './types.ts': 'export type Count = number;',
      './state.ts': 'import type { Count } from "./types.js"; export type * from "./types.js"; declare function observe(n: number): void; export let count: Count = 1; observe(count); count = 7;',
      './entry.ts': 'import { type Count, count as value } from "./state.js"; declare function observe(n: number): void; const seen: Count = value; observe(seen);',
    }
    const erased = checkAndEraseTypeScriptFixture(typedForStatic)
    assert.deepEqual(erased.emittedEdges.map(({ from, specifier, kind }) => [from, specifier, kind]),
      [['./entry.js', './state.js', 'value']])
    assert.deepEqual(Object.keys(erased.javascript).sort(), ['./entry.js', './state.js'])
    const typedToStatic = compileStaticGraph(erased.javascript, './entry.js')
    const source = {
      './types.ts': 'export type Count = number;',
      './state.ts': 'import type { Count } from "./types.js"; export type * from "./types.js"; export let count: Count = 1; export function set(n: Count): void { count = n; }',
      './entry.ts': 'import { type Count, count as value, set as mutate } from "./state.js"; declare function observe(n: Count): void; export function run(): void { observe(value); mutate(7); observe(value); }',
    }
    const typed = compileTypeScriptFixture(source)
    assert.deepEqual(typed.emittedEdges, [
      { from: './entry.js', specifier: './state.js', syntax: 'import', kind: 'value' },
    ])
    assert.throws(() => compileTypeScriptFixture({ ...source, './entry.ts': source['./entry.ts'].replace('mutate(7)', 'mutate(') }),
      (error) => error.phase === 'syntax')
    assert.throws(() => compileTypeScriptFixture({ ...source, './entry.ts': source['./entry.ts'].replace('mutate(7)', 'mutate("x")') }),
      (error) => error.phase === 'typecheck')
    assert.throws(() => compileTypeScriptFixture({ ...source, './entry.ts': source['./entry.ts'].replace('mutate(7)', 'mutate(3 + 4)') }),
      (error) => error.phase === 'runtime-profile')
    const typedEnum = { ...source,
      './entry.ts': 'const enum Marker { Seven = 7 } ' + source['./entry.ts'].replace('mutate(7)', 'mutate(Marker.Seven)'),
    }
    assert.throws(() => compileTypeScriptFixture(typedEnum), (error) => error.phase === 'typecheck')
    const enumResult = compileTypeScriptFixture(typedEnum, { emitProfile: explicitEmitProfile })
    assert.match(enumResult.javascript['./entry.js'], /mutate\(7 \/\* Marker\.Seven \*\/\)/)
    assert.doesNotMatch(enumResult.javascript['./entry.js'], /const enum|var Marker/)
    const diamond = compileStaticGraph({
      './source.js': 'export let count = 1; observe(count); count = 8;',
      './left.js': "export { count as value } from './source.js'; export * from './barrel.js'; observe(2);",
      './right.js': "import { count as picked } from './source.js'; export { picked as value }; observe(3);",
      './barrel.js': "export * from './left.js'; export * from './right.js'; observe(4);",
      './entry.js': "import { value } from './barrel.js'; observe(value);",
    }, './entry.js', { reexports: true })
    const resolved = [observation('./a.js', 1), observation('./b.js', 3), observation('./a.js', 2), observation('./c.js', 2), observation('./c.js', 3)]
    const rejected = resolved.slice(0, 2)
    const positive = [
      [values, lowerValues('export function run() { let cell = 1; const add = () => { cell = cell + 6; }; add(); return cell; }'),
        { completion: ['return', ['number', '7']], trace: [] }],
      [values, lowerValues('export function run() { const f = () => { return missing; }; try { return f(); } catch (e) { return undefined; } }'),
        { completion: ['return', ['undefined']], trace: [] }],
      [asyncModules, asyncGraph(1), { completion: ['ok', ['undefined']], trace: resolved }],
      [asyncModules, asyncGraph(0), { completion: ['FixtureRejection', ['undefined']], trace: rejected }],
      [queuedModules, queuedGraph(1), { completion: ['ok', ['undefined']], trace: [
        observation('./a.js', 1), observation('./b.js', 3), observation('./a.js', 2), observation('./b.js', 4),
        observation('./a.js', 6), observation('./c.js', 6), observation('./c.js', 4),
      ] }],
      [queuedModules, queuedGraph(0), { completion: ['FixtureRejection', ['undefined']], trace: [
        observation('./a.js', 1), observation('./b.js', 3), observation('./a.js', 2), observation('./a.js', 6),
      ] }],
      [modules, typedToStatic, { completion: ['ok', ['undefined']], trace: [
        observation('./state.js', 1), observation('./entry.js', 7),
      ] }],
      [latestValues, lowerValuesV5('export function run() { try { throw 2; } finally { return 11; } }'),
        { completion: ['return', ['number', '11']], trace: [] }],
      [latestValues, lowerValuesV5('export function run() { try { return 2; } finally { throw 12; } }'),
        { completion: ['throw', ['number', '12']], trace: [] }],
      [reexports, diamond, { completion: ['ok', ['undefined']], trace: [
        observation('./source.js', 1), observation('./left.js', 2), observation('./right.js', 3),
        observation('./barrel.js', 4), observation('./entry.js', 8),
      ] }],
      [typescript, enumResult.plan, { completion: ['ok', ['undefined']], trace: [observation('./entry.js', 1), observation('./entry.js', 7)] }],
      [valuesV1, lowerValuesV1('export function run() { return 0 / (0 - 1); }'), { completion: ['return', ['number', '-0']], trace: [] }],
      [values, lowerValues('export function run() { return 0 / 0; }'), { completion: ['return', ['number', 'NaN']], trace: [] }],
      [values, lowerValues('export function run() { throw 4; }'), { completion: ['throw', ['number', '4']], trace: [] }],
      [modules, compileStaticGraph({
        './entry.js': 'import { count as n } from "./state.js"; observe(n);',
        './state.js': 'export let count = 4; observe(count); count = 9;',
      }, './entry.js'), { completion: ['ok', ['undefined']], trace: [observation('./state.js', 4), observation('./entry.js', 9)] }],
      [typescript, typed.plan, { completion: ['ok', ['undefined']], trace: [observation('./entry.js', 1), observation('./entry.js', 7)] }],
    ]
    assert.equal(batches, 0)
    assert.deepEqual(observed, [])
    for (const [profile, plan, expected] of positive) assert.deepEqual(mux.run(protocol, profile, copy(plan)), expected)

    const rpc = RPC(http('https://fixture.invalid/coexistence'))
    assert.deepEqual(await rpc.capabilities(), { protocol, profiles: [valuesV1, values, latestValues, modules, reexports, asyncModules, queuedModules, typescript] })
    const staticPlan = positive.find(([profile]) => profile === modules)[1]
    const v2Plan = positive.find(([profile]) => profile === values)[1]
    const beforeDenied = admissions.length
    await assert.rejects(async () => rpc.run(protocol, valuesV1, v2Plan), /profile mismatch/)
    await assert.rejects(async () => rpc.run('portable-program-dispatch/2', modules, staticPlan), /unsupported dispatch/)
    await assert.rejects(async () => rpc.run(protocol, 'unknown/1', staticPlan), /unsupported dispatch/)
    await assert.rejects(async () => rpc.run(protocol, values, staticPlan), /profile mismatch/)
    assert.equal(admissions.length, beforeDenied)
    const malformed = copy(staticPlan)
    malformed.modules.at(-1).steps.push(['unsupported'])
    await assert.rejects(async () => rpc.run(protocol, modules, malformed))
    assert.deepEqual(observed, [])
    const before = batches
    const brokenAsync = copy(positive.find(([profile]) => profile === queuedModules)[1])
    brokenAsync.modules.at(-1).steps.push(['unsupported'])
    assert.throws(() => mux.run(protocol, queuedModules, brokenAsync))
    const wrongProvenance = copy(diamond)
    wrongProvenance.modules.find((m) => m.url === './right.js').requests = []
    const budget = lowerValuesV5('export function run() { try { while (true) {} } finally { return 7; } }')
    assert.throws(() => mux.run(protocol, reexports, wrongProvenance), /Invalid request list/)
    assert.throws(() => mux.run(protocol, latestValues, budget), /Outside portable values profile/)
    const cases = positive.map(([profile, plan, expected]) => ({ profile, plan, expected }))
    cases.splice(1, 0, { profile: latestValues, plan: budget, error: /Outside portable values profile/ })
    cases.splice(5, 0, { profile: queuedModules, plan: brokenAsync, error: /Unsupported|Invalid/ })
    cases.splice(10, 0, { profile: reexports, plan: wrongProvenance, error: /Invalid request list/ })
    const results = await Promise.allSettled(cases.map(({ profile, plan }) => rpc.run(protocol, profile, copy(plan))))
    for (const [i, { expected, error }] of cases.entries()) {
      if (error) {
        assert.equal(results[i].status, 'rejected')
        assert.match(String(results[i].reason), error)
      } else assert.deepEqual(results[i], { status: 'fulfilled', value: expected })
    }
    assert.equal(batches - before, 1)
    // A rejected invalid artifact publishes zero observations and doesn't poison
    // its siblings. A modeled language rejection keeps its own trace prefix.
    assert.deepEqual(observed, positive.flatMap(([, , expected]) => expected.trace))

  } finally { globalThis.fetch = oldFetch }
})
