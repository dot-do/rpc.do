import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { createDispatch, createPauseDispatch, protocol, pauseProfile, pauseProtocol } from './coexistence.mjs'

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
const { lowerPause, startPause, resumePause } = await load('portable-pause.mjs')
const copy = (value) => JSON.parse(JSON.stringify(value))
const valuesV1 = 'portable-values/1'
const values = 'portable-values/2'
const latestValues = 'portable-values/5'
const namespaces = 'portable-esm-static-namespace/1'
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
    const namespacePlan = compileStaticGraph({
      './core.js': 'export let count = 1; export default count; count = 8; observe(count);',
      './barrel.js': "export * from './core.js'; export * from './right.js';",
      './right.js': 'export const count = 15; export const extra = 7;',
      './live.js': "import { count as value } from './core.js'; export { value as default };",
      './entry.js': "import snapshot, * as ns from './core.js'; import live from './live.js'; import * as mixed from './barrel.js'; observe(snapshot); observe(ns.default); observe(ns.count); observe(live); observe('count' in mixed); observe('default' in mixed); observe(mixed.extra);",
    }, './entry.js', { namespaces: true })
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
      [namespaces, namespacePlan, { completion: ['ok', ['undefined']], trace: [
        observation('./core.js', 8),
        ...[1, 1, 8, 8, false, false, 7].map((v) => ['observe', './entry.js', [typeof v, typeof v === 'number' ? String(v) : v]]),
      ] }],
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
    assert.deepEqual(await rpc.capabilities(), { protocol, profiles: [valuesV1, values, latestValues, modules, reexports, namespaces, asyncModules, queuedModules, typescript] })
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

test('pause/start and resume preserve ordered steps and JSON checkpoints over Cap’n Web', async () => {
  const mux = createPauseDispatch({ startPause, resumePause })
  const published = []
  const publish = (result) => {
    const { checkpoint: _checkpoint, ...event } = result
    published.push(event)
    return result
  }
  class Endpoint extends RpcTarget {
    capabilities() { return mux.capabilities() }
    start(...args) { return publish(mux.start(...args)) }
    resume(...args) { return publish(mux.resume(...args)) }
  }
  const server = new Endpoint()
  const oldFetch = globalThis.fetch
  let batches = 0
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/pause')
    batches++
    return newHttpBatchRpcResponse(new Request(url, init), server)
  }
  try {
    const plan = copy(lowerPause("export async function run() { return 10 - (await pause('step') - await pause('step')); }"))
    const other = lowerPause("export async function run() { return await pause('different'); }")
    const fixtureArgs = [pauseProtocol, pauseProfile, plan]
    assert.equal(batches, 0)

    // Verify direct semantics independently of the RPC envelope.
    const directOne = startPause(plan)
    const answerOne = { kind: 'resolve', step: directOne.step, value: 7 }
    const directTwo = resumePause(plan, copy(directOne.checkpoint), answerOne)
    const answerTwo = { kind: 'resolve', step: directTwo.step, value: 2 }
    assert.deepEqual([directOne.label, directTwo.label], ['step', 'step'])
    assert.notEqual(directOne.step, directTwo.step)
    const directFinal = resumePause(plan, copy(directTwo.checkpoint), answerTwo)
    assert.deepEqual(directFinal, { kind: 'return', value: 5 })

    const rpc = RPC(http('https://fixture.invalid/pause'))
    assert.deepEqual(await rpc.capabilities(), { protocol: pauseProtocol, profile: pauseProfile, checkpoint: 'json/1' })
    const first = await rpc.start(...fixtureArgs)
    assert.equal(typeof first.checkpoint, 'string')
    assert.deepEqual(JSON.parse(first.checkpoint), directOne.checkpoint)
    assert.deepEqual({ kind: first.kind, step: first.step, label: first.label }, { kind: 'pause', step: directOne.step, label: 'step' })
    const second = await rpc.resume(...fixtureArgs, first.checkpoint, answerOne)
    assert.deepEqual(JSON.parse(second.checkpoint), directTwo.checkpoint)
    assert.deepEqual({ kind: second.kind, step: second.step, label: second.label }, { kind: 'pause', step: directTwo.step, label: 'step' })
    const malformed = copy(plan)
    malformed.instructions.splice(-1, 0, ['unsupported'])
    const forged = JSON.parse(first.checkpoint)
    forged.replies.push({ ...answerOne, step: first.step + 1 })
    const wrongVersion = JSON.parse(first.checkpoint)
    wrongVersion.format = 'portable-await-fixture/2'
    const before = batches
    const settled = await Promise.allSettled([
      rpc.resume(...fixtureArgs, second.checkpoint, answerTwo),
      rpc.resume(...fixtureArgs, second.checkpoint, answerOne),
      rpc.resume(...fixtureArgs, first.checkpoint, { kind: 'reject', step: first.step, value: 'denied' }),
      rpc.resume(pauseProtocol, pauseProfile, other, first.checkpoint, answerOne),
      rpc.resume(...fixtureArgs, JSON.stringify(forged), answerOne),
      rpc.resume(...fixtureArgs, JSON.stringify(wrongVersion), answerOne),
      rpc.resume(...fixtureArgs, '{', answerOne),
      rpc.start(pauseProtocol, pauseProfile, malformed),
      rpc.start('portable-program-pause/2', pauseProfile, plan),
    ])
    assert.equal(batches - before, 1)
    assert.deepEqual(settled[0], { status: 'fulfilled', value: directFinal })
    assert.deepEqual(settled[2], { status: 'fulfilled', value: { kind: 'throw', value: 'denied' } })
    assert.deepEqual(settled.map((r) => r.status), ['fulfilled', 'rejected', 'fulfilled', 'rejected',
      'rejected', 'rejected', 'rejected', 'rejected', 'rejected'])
    assert.deepEqual(published, [
      { kind: 'pause', step: first.step, label: 'step' }, { kind: 'pause', step: second.step, label: 'step' },
      directFinal, { kind: 'throw', value: 'denied' },
    ])
    // Explicit negative control: replay is allowed in this stateless fixture.
    assert.deepEqual(await rpc.resume(...fixtureArgs, second.checkpoint, answerTwo), directFinal)
    assert.equal(published.length, 5)
  } finally { globalThis.fetch = oldFetch }
})
