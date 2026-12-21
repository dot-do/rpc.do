import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { createRegisteredArtifacts } from './registered-artifacts.mjs'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { createDispatch, createPauseDispatch, protocol, pauseProfile, pauseProtocol, cleanupPauseProfile, cleanupPauseProtocol, cellPauseProtocol, cellPauseProfile } from './coexistence.mjs'

const root = process.env.COEXISTENCE_INPUTS
if (!root) throw Error('Run through run-coexistence.sh to resolve pinned inputs')
const load = (file) => import(pathToFileURL(resolve(root, file)))
const { lowerValues: lowerValuesV1, runValues: runValuesV1 } = await load('portable-values-v1.mjs')
const { lowerValues, runValues: runValuesV2 } = await load('portable-values-v2.mjs')
const { lowerValues: lowerValuesV5, runValues: runValuesV5 } = await load('portable-values-v5.mjs')
const { compileStaticGraph, runStaticGraph, runAsyncGraph, runDynamicGraph } = await load('static-esm-graph.mjs')
const { checkAndEraseTypeScriptFixture, compileTypeScriptFixture, explicitEmitProfile } = await load('portable-ts.mjs')
const { runLinkedFixture } = await load('portable-esm.mjs')
const { admitEsm } = await load('esm-profile.mjs')
const { lowerPause, startPause, resumePause } = await load('portable-pause.mjs')
const { lowerPause: lowerCleanup, startPause: startCleanup, resumePause: resumeCleanup } = await load('portable-cleanup-pause.mjs')
const { lowerPause: lowerCell, startPause: startCell, resumePause: resumeCell } = await load('portable-cell-pause.mjs')
const copy = (value) => JSON.parse(JSON.stringify(value))
const valuesV1 = 'portable-values/1'
const values = 'portable-values/2'
const latestValues = 'portable-values/5'
const namespaces = 'portable-esm-static-namespace/1'
const reexports = 'portable-esm-static-reexports/1'
const modules = 'portable-esm-static-graph/1'
const asyncModules = 'portable-esm-one-await-dag/1'
const queuedModules = 'portable-esm-queued-await-dag/1'
const dynamicModules = 'portable-esm-bundle-dynamic-import/1'
const asyncNamespaces = 'portable-esm-queued-namespace-dag/1'
const sourceRequests = 'portable-esm-static-source-requests/1'
const pairedScc = 'portable-esm-one-await-paired-scc/1'
const typescript = 'portable-esm-live-binding/1'
const observation = (scope, value) => ['observe', scope, ['number', String(value)]]

const asyncNamespaceGraph = (pauseMode) => compileStaticGraph({
    './core.js': 'export let count = 1; export default count; observe(count); await pause(' + pauseMode + '); count = 8; observe(count);',
    './barrel.js': "export { count as live, default } from './core.js'; observe(2);",
    './sibling.js': 'export const ready = 3; observe(ready);',
    './c.js': "import snapshot, * as ns from './barrel.js'; import { ready } from './sibling.js'; observe(snapshot); observe(ns.live); observe(ready);",
  }, './c.js', { asyncDag: 'queued', namespaces: true })

test('one negotiated Cap’n Web batch transports pinned values, sync/async ESM and erased TypeScript plans', async () => {
  const admissions = []
  const audited = (runner) => (plan) => {
    admissions.push(plan.format)
    return runner(plan)
  }
  const mux = createDispatch({
    runValuesV1: audited(runValuesV1), runValuesV2: audited(runValuesV2), runValuesV5: audited(runValuesV5),
    runStaticGraph: audited(runStaticGraph), runAsyncGraph: audited(runAsyncGraph), runDynamicGraph: audited(runDynamicGraph),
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
    const asyncNamespaceRejection = [observation('./core.js', 1), observation('./sibling.js', 3)]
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
      [asyncNamespaces, asyncNamespaceGraph(1), { completion: ['ok', ['undefined']], trace: [
        ...asyncNamespaceRejection, observation('./core.js', 8), observation('./barrel.js', 2),
        observation('./c.js', 1), observation('./c.js', 8), observation('./c.js', 3),
      ] }],
      [asyncNamespaces, asyncNamespaceGraph(0), { completion: ['FixtureRejection', ['undefined']], trace: asyncNamespaceRejection }],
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
    assert.deepEqual(await rpc.capabilities(), { protocol, profiles: [valuesV1, values, latestValues, modules, sourceRequests, reexports, namespaces, asyncModules, queuedModules, asyncNamespaces, pairedScc, dynamicModules, typescript] })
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
    const cyclicAsync = copy(asyncNamespaceGraph(1))
    const core = cyclicAsync.modules.find(({ url }) => url === './core.js')
    core.requests.push('./barrel.js')
    core.exports.push(['star', './barrel.js'])
    assert.throws(() => mux.run(protocol, asyncNamespaces, cyclicAsync), /Async cycles unsupported/)
    cases.splice(12, 0, { profile: asyncNamespaces, plan: cyclicAsync, error: /Async cycles unsupported/ })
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

test('paused finally preserves or replaces pending completion across versioned transport', async () => {
  const dispatch1 = createPauseDispatch({ startPause, resumePause })
  const dispatch2 = createPauseDispatch({ startPause: startCleanup, resumePause: resumeCleanup }, {
    protocol: cleanupPauseProtocol, profile: cleanupPauseProfile,
  })
  const completed = []
  const moduleObservations = []
  const moduleMux = createDispatch({ runValuesV1, runValuesV2, runValuesV5, runStaticGraph, runAsyncGraph, runDynamicGraph, admitEsm, runLinkedFixture })
  const route = (version) => {
    if (version === pauseProtocol) return dispatch1
    if (version === cleanupPauseProtocol) return dispatch2
    throw Error('unsupported pause capability')
  }
  class Endpoint extends RpcTarget {
    capabilities() { return [dispatch1.capabilities(), dispatch2.capabilities(), moduleMux.capabilities()] }
    run(version, profile, plan) {
      const result = moduleMux.run(version, profile, plan)
      moduleObservations.push(...result.trace)
      return result
    }
    start(version, ...args) { return route(version).start(version, ...args) }
    resume(version, ...args) {
      const result = route(version).resume(version, ...args)
      if (result.kind !== 'pause') completed.push(result)
      return result
    }
  }
  const server = new Endpoint()
  const oldFetch = globalThis.fetch
  let requests = 0
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/cleanup')
    requests++
    return newHttpBatchRpcResponse(new Request(url, init), server)
  }
  try {
    const cases = [
      { body: "return 1 + await pause('body');", cleanup: "await pause('clean');", expected: { kind: 'return', value: 5 } },
      { body: "throw await pause('body');", cleanup: "await pause('clean');", expected: { kind: 'throw', value: 4 } },
      { body: "throw await pause('body');", cleanup: "return await pause('clean');", expected: { kind: 'return', value: 99 } },
      { body: "return await pause('body');", cleanup: "await pause('clean');", rejected: true, expected: { kind: 'throw', value: 'cleanup rejected' } },
    ].map((fixture) => ({
      ...fixture,
      plan: copy(lowerCleanup('export async function run() { try { ' + fixture.body + ' } finally { ' + fixture.cleanup + ' } }')),
    }))
    assert.equal(requests, 0)
    const rpc = RPC(http('https://fixture.invalid/cleanup'))
    assert.deepEqual(await rpc.capabilities(), [
      { protocol: pauseProtocol, profile: pauseProfile, checkpoint: 'json/1' },
      { protocol: cleanupPauseProtocol, profile: cleanupPauseProfile, checkpoint: 'json/1' },
      moduleMux.capabilities(),
    ])
    const prefix = [cleanupPauseProtocol, cleanupPauseProfile]
    const directBodies = cases.map(({ plan }) => startCleanup(plan))
    const beforeStarts = requests
    const bodies = await Promise.all(cases.map(({ plan }) => rpc.start(...prefix, plan)))
    assert.equal(requests - beforeStarts, 1)
    for (const [i, body] of bodies.entries()) {
      assert.deepEqual(JSON.parse(body.checkpoint), directBodies[i].checkpoint)
      assert.equal(body.label, 'body')
    }
    const answered = (pause, kind, value) => ({ step: pause.step, kind, value })
    const beforeBodies = requests
    const cleanups = await Promise.all(cases.map(({ plan }, i) =>
      rpc.resume(...prefix, plan, bodies[i].checkpoint, answered(bodies[i], 'resolve', 4))))
    assert.equal(requests - beforeBodies, 1)
    for (const [i, cleanup] of cleanups.entries()) {
      const { plan, rejected, expected } = cases[i]
      const clean = resumeCleanup(plan, directBodies[i].checkpoint, answered(directBodies[i], 'resolve', 4))
      assert.equal(cleanup.label, 'clean')
      assert.equal(cleanup.step, clean.step)
      assert.deepEqual(JSON.parse(cleanup.checkpoint), clean.checkpoint)
      assert.deepEqual(resumeCleanup(plan, copy(clean.checkpoint),
        answered(clean, rejected ? 'reject' : 'resolve', rejected ? 'cleanup rejected' : 99)), expected)
    }
    assert.deepEqual(completed, [])
    const beforeCleanups = requests
    const pending = cases.map(({ plan, rejected }, i) => rpc.resume(...prefix, plan, cleanups[i].checkpoint,
      answered(cleanups[i], rejected ? 'reject' : 'resolve', rejected ? 'cleanup rejected' : 99)))
    const v1plan = lowerPause("export async function run() { return await pause('older'); }")
    const invalid = [
      rpc.resume(pauseProtocol, pauseProfile, v1plan, cleanups[0].checkpoint, answered(cleanups[0], 'resolve', 99)),
      rpc.resume(...prefix, cases[0].plan, cleanups[0].checkpoint, answered(bodies[0], 'resolve', 99)),
      rpc.start(...prefix, v1plan),
    ]
    // The same wire batch handles a module's legal rejection independently of
    // continuation replies, including old-version and bad-step rejections.
    const moduleRejection = rpc.run(protocol, asyncNamespaces, asyncNamespaceGraph(0))
    const settled = await Promise.allSettled([...pending, ...invalid, moduleRejection])
    assert.equal(requests - beforeCleanups, 1)
    assert.deepEqual(settled.slice(0, cases.length), cases.map(({ expected }) => ({ status: 'fulfilled', value: expected })))
    assert.deepEqual(settled.slice(cases.length, -1).map((result) => result.status), ['rejected', 'rejected', 'rejected'])
    const moduleTrace = [observation('./core.js', 1), observation('./sibling.js', 3)]
    assert.deepEqual(settled.at(-1), { status: 'fulfilled', value: {
      completion: ['FixtureRejection', ['undefined']], trace: moduleTrace,
    } })
    assert.deepEqual(moduleObservations, moduleTrace)
    assert.deepEqual(completed, cases.map(({ expected }) => expected))
  } finally { globalThis.fetch = oldFetch }
})

test('same plan has independent invocation continuations beside restricted async SCC results', async () => {
  const pauseMux = createPauseDispatch({ startPause: startCell, resumePause: resumeCell }, {
    protocol: cellPauseProtocol, profile: cellPauseProfile,
  })
  const moduleMux = createDispatch({ runValuesV1, runValuesV2, runValuesV5, runStaticGraph, runAsyncGraph, runDynamicGraph, admitEsm, runLinkedFixture })
  const plan = copy(lowerCell("export async function run(){ let cell = 2; try { cell = cell + await pause('body'); return cell; } finally { await pause('cleanup'); return cell = cell + 3; } }"))
  const prefix = [cellPauseProtocol, cellPauseProfile]
  const scopes = new Map([['left', 'inv-a'], ['right', 'inv-b']])
  const active = new Map()
  const results = []
  const moduleResults = []
  const scoped = (scope, invocation) => {
    if (scopes.get(scope) !== invocation || !scopes.has(scope)) throw Error('fixture scope denied')
  }
  // An ID or a JSON checkpoint grants no authority. This stand-in uses the
  // fixture's explicit allowlist and one in-memory owner's matched state;
  // the wire's scope labels are not authenticated principals or durable claims.
  class Endpoint extends RpcTarget {
    capabilities() { return [pauseMux.capabilities(), moduleMux.capabilities()] }
    start(version, profile, scope, invocation, program) {
      scoped(scope, invocation)
      if (active.has(invocation)) throw Error('fixture invocation already started')
      const body = pauseMux.start(version, profile, program)
      active.set(invocation, { checkpoint: body.checkpoint, terminal: false })
      return { ...body, invocation }
    }
    resume(version, profile, scope, invocation, program, supplied, answer) {
      scoped(scope, invocation)
      const state = active.get(invocation)
      if (supplied?.invocation !== invocation || !state || state.terminal ||
          typeof supplied?.checkpoint !== 'string' || state.checkpoint !== supplied.checkpoint) {
        throw Error('fixture checkpoint is not current for this invocation')
      }
      const step = pauseMux.resume(version, profile, program, supplied.checkpoint, answer)
      if (step.kind === 'pause') state.checkpoint = step.checkpoint
      else {
        state.terminal = true
        results.push({ invocation, completion: step })
      }
      return { ...step, invocation }
    }
    run(version, profile, plan) {
      const observation = moduleMux.run(version, profile, plan)
      moduleResults.push(observation)
      return observation
    }
  }
  const graph = (pauseMode) => compileStaticGraph({
    './core.js': "import { pair } from './peer.js'; export let count = 1; observe(count); await pause(" + pauseMode + "); count = 8; observe(count);",
    './peer.js': "import { count } from './core.js'; export const pair = 2; observe(pair);",
    './watcher.js': "import { pair } from './peer.js'; observe(pair);",
    './sibling.js': 'export const ready = 4; observe(ready);',
    './c.js': "import { count } from './core.js'; import * as view from './watcher.js'; import { ready } from './sibling.js'; observe(count);",
  }, './c.js', { asyncDag: 'paired-cycle', namespaces: true })
  const expectedPrefix = [observation('./peer.js', 2), observation('./core.js', 1), observation('./sibling.js', 4)]
  const expectedGraph = { completion: ['ok', ['undefined']], trace: [
    ...expectedPrefix, observation('./core.js', 8), observation('./watcher.js', 2), observation('./c.js', 8),
  ] }
  const expectedRejection = { completion: ['FixtureRejection', ['undefined']], trace: expectedPrefix }
  const decline = graph(0), accept = graph(1)
  assert.deepEqual(moduleMux.run(protocol, pairedScc, decline), expectedRejection)
  assert.deepEqual(moduleMux.run(protocol, pairedScc, accept), expectedGraph)
  const badGraph = copy(accept)
  const core = badGraph.modules.find(({ url }) => url === './core.js')
  core.requests.push('./sibling.js'); core.exports.push(['star', './sibling.js'])
  const saved = globalThis.fetch
  const server = new Endpoint()
  let requests = 0
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/cell')
    requests++
    return newHttpBatchRpcResponse(new Request(url, init), server)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/cell'))
    const caps = await rpc.capabilities()
    assert.deepEqual(caps[0], { protocol: cellPauseProtocol, profile: cellPauseProfile, checkpoint: 'json/1' })
    assert(caps[1].profiles.includes(pairedScc))
    const [a, b] = await Promise.all([
      rpc.start(...prefix, 'left', 'inv-a', plan),
      rpc.start(...prefix, 'right', 'inv-b', plan),
    ])
    const direct = startCell(plan)
    assert.equal(a.checkpoint, b.checkpoint) // identical bytes, intentionally not an authority token
    assert.deepEqual(JSON.parse(a.checkpoint), direct.checkpoint)
    assert.notEqual(a.invocation, b.invocation)
    const answer = (pause, value) => ({ kind: 'resolve', step: pause.step, value })
    const directA = resumeCell(plan, direct.checkpoint, answer(direct, 7))
    const directB = resumeCell(plan, direct.checkpoint, answer(direct, 4))
    assert.deepEqual(resumeCell(plan, directA.checkpoint, answer(directA, 0)), { kind: 'return', value: 12 })
    assert.deepEqual(resumeCell(plan, directB.checkpoint, answer(directB, 100)), { kind: 'return', value: 9 })
    const [cleanA, cleanB] = await Promise.all([
      rpc.resume(...prefix, 'left', 'inv-a', plan, a, answer(a, 7)),
      rpc.resume(...prefix, 'right', 'inv-b', plan, b, answer(b, 4)),
    ])
    assert.deepEqual([a.label, cleanA.label, b.label, cleanB.label], ['body', 'cleanup', 'body', 'cleanup'])
    assert.deepEqual(JSON.parse(cleanA.checkpoint), directA.checkpoint)
    assert.deepEqual(JSON.parse(cleanB.checkpoint), directB.checkpoint)
    assert.notEqual(cleanA.checkpoint, cleanB.checkpoint)
    // Replay a genuine checkpoint with its wrong scope, and forge an envelope
    // using the correct invocation label but a different settled reply history.
    const before = requests
    const terminal = await Promise.allSettled([
      rpc.resume(...prefix, 'left', 'inv-b', plan, cleanB, answer(cleanB, 0)),
      rpc.resume(...prefix, 'left', 'inv-a', plan, { ...cleanB, invocation: 'inv-a' }, answer(cleanA, 0)),
      rpc.run(protocol, pairedScc, decline),
      rpc.resume(...prefix, 'left', 'inv-a', plan, cleanA, answer(cleanA, 0)),
      rpc.run(protocol, pairedScc, badGraph),
      rpc.resume(...prefix, 'right', 'inv-b', plan, cleanB, answer(cleanB, 100)),
      rpc.run(protocol, pairedScc, accept),
    ])
    assert.equal(requests - before, 1)
    assert.deepEqual(terminal.map((item) => item.status),
      ['rejected', 'rejected', 'fulfilled', 'fulfilled', 'rejected', 'fulfilled', 'fulfilled'])
    assert.match(String(terminal[0].reason), /scope denied/)
    assert.match(String(terminal[1].reason), /not current/)
    assert.match(String(terminal[4].reason), /Paired SCC must be closed/)
    assert.deepEqual(moduleResults, [expectedRejection, expectedGraph])
    const expected = [{ invocation: 'inv-a', completion: { kind: 'return', value: 12 } },
      { invocation: 'inv-b', completion: { kind: 'return', value: 9 } }]
    assert.deepEqual(results, expected)
    await assert.rejects(async () => rpc.resume(...prefix, 'left', 'inv-a', plan, cleanA, answer(cleanA, 0)), /not current/)
    // This distinction is deliberate: standalone deterministic replay still
    // accepts the same snapshot. The owner fixture is what rejects a repeat.
    assert.deepEqual(resumeCell(plan, JSON.parse(cleanA.checkpoint), answer(cleanA, 0)), expected[0].completion)
    assert.deepEqual(results, expected)
  } finally { globalThis.fetch = saved }
})

test('hermetic .mts emission and literal .mjs/.js effects coexist without duplicate initialization', async () => {
  const dispatch = createDispatch({ runValuesV1, runValuesV2, runValuesV5, runStaticGraph, runAsyncGraph, runDynamicGraph, admitEsm, runLinkedFixture })
  const published = []
  let requests = 0, completed = 0
  class Endpoint extends RpcTarget {
    capabilities() { return dispatch.capabilities() }
    run(version, profile, plan) {
      const result = dispatch.run(version, profile, plan)
      completed++
      published.push(result)
      return result
    }
  }
  const endpoint = new Endpoint()
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/source-requests')
    requests++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const source = (importType) => ({
      './types.mts': 'export type Count = number;',
      './state.mts': 'import ' + importType + ' from "./types.mjs"; declare function observe(n: number): void; export let count: Count = 1; observe(count); count = 7;',
      './entry.mts': 'import "./state.mjs"; import { count } from "./state.mjs"; declare function observe(n: number): void; observe(count);',
    })
    const explicit = checkAndEraseTypeScriptFixture(source('type { Count }'))
    const retained = checkAndEraseTypeScriptFixture(source('{ type Count }'))
    assert.equal(retained.entry, './entry.mjs')
    assert.deepEqual(Object.keys(retained.javascript).sort(), ['./entry.mjs', './state.mjs', './types.mjs'])
    assert.doesNotMatch(retained.javascript['./entry.mjs'], /require\(|module\.exports/)
    assert.deepEqual(retained.emittedEdges.map(({ from, specifier, kind }) => [from, specifier, kind]), [
      ['./entry.mjs', './state.mjs', 'effect-only'], ['./state.mjs', './types.mjs', 'effect-only'],
      ['./entry.mjs', './state.mjs', 'value'],
    ])
    for (const specifier of ['node:fs', 'https://fixture.invalid/state.js', './state.js', '../state.mjs']) {
      const invalid = source('type { Count }')
      invalid['./entry.mts'] = invalid['./entry.mts'].replaceAll('./state.mjs', specifier)
      assert.throws(() => checkAndEraseTypeScriptFixture(invalid),
        (e) => e.phase === 'typecheck' && e.codes.includes(2307))
    }
    const directive = source('type { Count }')
    directive['./entry.mts'] = '/// <reference lib="dom" />\n' + directive['./entry.mts']
    assert.throws(() => checkAndEraseTypeScriptFixture(directive), (e) => e.phase === 'compiler-input')

    const lower = (sources, entry = './entry.mjs') => compileStaticGraph(sources, entry, { sourceRequests: true })
    // Pass TypeScript's emitted modules unchanged; do not evaluate, rename or
    // remove the verbatim empty import to make the linker accept it.
    const first = lower(explicit.javascript, explicit.entry)
    const second = lower(retained.javascript, retained.entry)
    const literal = {
      './entry.mjs': 'import "./setup.mjs"; import "./setup.js"; import "./setup.mjs"; import { value } from "./data.js"; observe(value);',
      './setup.mjs': 'observe(11);',
      './setup.js': 'observe(12);',
      './data.js': 'import "./setup.mjs"; export const value = 13; observe(value);',
    }
    const third = lower(literal)
    assert.deepEqual(first.modules.find((m) => m.url === './state.mjs').requests, [])
    assert.deepEqual(second.modules.find((m) => m.url === './state.mjs').requests, ['./types.mjs'])
    assert.deepEqual(third.modules.find((m) => m.url === './entry.mjs').requests, ['./setup.mjs', './setup.js', './data.js'])
    assert.throws(() => lower({ ...literal, './setup.mjs': 'import "./missing.mjs";' }), /Missing effect module/)
    assert.throws(() => lower({ ...literal, './setup.mjs': 'import "bare-package";' }))
    assert.equal(requests, 0)
    assert.deepEqual(published, [])

    const traces = [
      [observation('./state.mjs', 1), observation('./entry.mjs', 7)],
      [observation('./state.mjs', 1), observation('./entry.mjs', 7)],
      [observation('./setup.mjs', 11), observation('./setup.js', 12), observation('./data.js', 13), observation('./entry.mjs', 13)],
    ]
    const expected = traces.map((trace) => ({ completion: ['ok', ['undefined']], trace }))
    assert.deepEqual([first, second, third].map((p) => dispatch.run(protocol, sourceRequests, copy(p))), expected)
    const rpc = RPC(http('https://fixture.invalid/source-requests'))
    assert((await rpc.capabilities()).profiles.includes(sourceRequests))
    const forged = copy(third)
    forged.modules.find((m) => m.url === './entry.mjs').requests.splice(1, 1)
    const before = requests
    const results = await Promise.allSettled([
      rpc.run(protocol, sourceRequests, first),
      rpc.run(protocol, modules, second),
      rpc.run(protocol, sourceRequests, second),
      rpc.run(protocol, sourceRequests, forged),
      rpc.run(protocol, sourceRequests, third),
    ])
    assert.equal(requests - before, 1)
    assert.equal(completed, 3)
    assert.match(String(results[1].reason), /profile mismatch/)
    assert.match(String(results[3].reason), /Invalid request list/)
    assert.deepEqual(results.map((r) => r.status), ['fulfilled', 'rejected', 'fulfilled', 'rejected', 'fulfilled'])
    assert.deepEqual(results.filter((r) => r.status === 'fulfilled').map(({ value }) => value), expected)
    assert.deepEqual(published, expected)
  } finally { globalThis.fetch = saved }
})

test('typed await and bundle-only dynamic import retain independent traces in one mixed batch', async () => {
  const dispatch = createDispatch({ runValuesV1, runValuesV2, runValuesV5, runStaticGraph, runAsyncGraph, runDynamicGraph, admitEsm, runLinkedFixture })
  const published = []
  let requests = 0
  class Endpoint extends RpcTarget {
    capabilities() { return dispatch.capabilities() }
    run(version, profile, plan) {
      const result = dispatch.run(version, profile, plan)
      published.push(result)
      return result
    }
  }
  const endpoint = new Endpoint()
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/typed-await-and-bundle')
    requests++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const typed = (flag) => ({
      './types.ts': 'export type Count = number; export type PauseFlag = 0 | 1;',
      './state.ts': 'import type { Count, PauseFlag } from "./types.js"; declare function pause(flag: PauseFlag): Promise<void>; declare function observe(value: Count): void; export let count: Count = 1; export default count; observe(count); await pause(' + flag + '); count = 8; observe(count);',
      './entry.ts': 'import snapshot, * as ns from "./state.js"; declare function observe(value: number): void; observe(snapshot); observe(ns.count);',
    })
    const typedPlan = (flag) => {
      const { javascript, entry } = checkAndEraseTypeScriptFixture(typed(flag))
      assert.deepEqual(Object.keys(javascript).sort(), ['./entry.js', './state.js'])
      assert.ok(javascript['./state.js'].includes('await pause(' + flag + ');'))
      assert.doesNotMatch(javascript['./state.js'], /declare|types\.js/)
      return compileStaticGraph(javascript, entry, { asyncDag: 'queued', namespaces: true })
    }
    const success = typedPlan(1), rejected = typedPlan(0)
    assert.throws(() => typedPlan(2), (e) => e.phase === 'typecheck' && e.codes.includes(2345))

    const sources = (target) => ({
      './setup.js': 'export const ready = 3; observe(ready);',
      './data.mjs': 'export let value = 2; observe(value); value = 8;',
      './unused.mjs': 'observe(99);',
      './entry.mjs': 'import { ready } from "./setup.js"; observe(ready); const first = await import(' +
        JSON.stringify(target) + '); observe(first.value); const second = await import("./data.mjs"); observe(first === second); observe(second.value);',
    })
    const compile = (bundle) => compileStaticGraph(bundle, './entry.mjs', { dynamic: true })
    const lazy = compile(sources('./data.mjs')), absent = compile(sources('./missing.mjs'))
    for (const target of ['https://fixture.invalid/data.mjs', '../data.mjs', './entry.mjs']) {
      assert.throws(() => compile(sources(target)), /literal bundle import|Invalid dynamic import/)
    }
    const computed = sources('./data.mjs')
    computed['./entry.mjs'] = computed['./entry.mjs'].replace('import("./data.mjs")', 'import("./" + "data.mjs")')
    assert.throws(() => compile(computed), /literal bundle import/)
    assert.equal(requests, 0)
    assert.deepEqual(published, [])

    const expectResult = (status, trace) => ({ completion: [status, ['undefined']], trace })
    const cases = [
      { profile: asyncNamespaces, plan: success, expected: expectResult('ok', [observation('./state.js', 1),
        observation('./state.js', 8), observation('./entry.js', 1), observation('./entry.js', 8)]) },
      { profile: dynamicModules, plan: lazy, expected: expectResult('ok', [observation('./setup.js', 3),
        observation('./entry.mjs', 3), observation('./data.mjs', 2), observation('./entry.mjs', 8),
        ['observe', './entry.mjs', ['boolean', true]], observation('./entry.mjs', 8)]) },
      { profile: asyncNamespaces, plan: rejected, expected: expectResult('FixtureRejection', [observation('./state.js', 1)]) },
      { profile: dynamicModules, plan: absent, expected: expectResult('ModuleNotFound', [observation('./setup.js', 3),
        observation('./entry.mjs', 3)]) },
    ]
    for (const { profile, plan, expected } of cases) assert.deepEqual(dispatch.run(protocol, profile, copy(plan)), expected)
    const forged = copy(lazy)
    forged.modules.find((m) => m.url === './entry.mjs').steps.find((step) => step[0] === 'dynamic-import')[2] = '../outside.mjs'
    assert.throws(() => dispatch.run(protocol, dynamicModules, copy(forged)), /Invalid dynamic import/)

    const rpc = RPC(http('https://fixture.invalid/typed-await-and-bundle'))
    const { profiles } = await rpc.capabilities()
    assert(profiles.includes(asyncNamespaces) && profiles.includes(dynamicModules))
    const mixed = [...cases]
    mixed.splice(2, 0, { profile: dynamicModules, plan: forged, error: /Invalid dynamic import/ })
    mixed.splice(4, 0, { profile: dynamicModules, plan: rejected, error: /profile mismatch/ })
    const before = requests
    const outcomes = await Promise.allSettled(mixed.map(({ profile, plan }) => rpc.run(protocol, profile, copy(plan))))
    assert.equal(requests - before, 1)
    for (const [i, { expected, error }] of mixed.entries()) {
      if (error) {
        assert.equal(outcomes[i].status, 'rejected')
        assert.match(String(outcomes[i].reason), error)
      } else assert.deepEqual(outcomes[i], { status: 'fulfilled', value: expected })
    }
    assert.deepEqual(published, cases.map(({ expected }) => expected))
  } finally { globalThis.fetch = saved }
})

test('one explicit module result port feeds a bounded Function invocation', async () => {
  // This opt-in adapter closes over exact trusted fixture artifacts, not a
  // convention that every module observation can be consumed as a result.
  const { createNumericComposition, compositionFormat } = await import('./numeric-composition.mjs')
  const modulePlan = (input) => compileStaticGraph({
    './source.js': 'export const count = ' + input + ';',
    './entry.js': 'import { count } from "./source.js"; observe(count);',
  }, './entry.js')
  const entries = [4, 7].map(modulePlan)
  const template = lowerValuesV5('export function run() { return 0 * 3 + 2; }')
  const dispatches = []
  const compose = createNumericComposition({
    entries, template,
    runModule(plan) { dispatches.push('module'); return runStaticGraph(plan) },
    runFunction(plan) { dispatches.push('function'); return runValuesV5(plan) },
  })
  const envelope = (module) => ({
    format: compositionFormat, scope: 'numeric-fixture', module, fn: template,
    binding: { from: 'count', to: 'input', type: 'bounded-int' },
  })
  const expected = [4, 7].map((n) => ({
    trace: [['module.result', 'count', n], ['function.input', 'input', n], ['function.return', n * 3 + 2]],
    result: n * 3 + 2,
  }))
  assert.deepEqual(entries.map((module) => compose.run(compositionFormat, copy(envelope(module)))), expected)
  assert.throws(() => compose.run(compositionFormat, envelope(modulePlan(8))), /unapproved module/)
  assert.deepEqual(dispatches.splice(0), ['module', 'function', 'module', 'function'])
  const published = []
  let batches = 0
  class Endpoint extends RpcTarget {
    capabilities() { return compose.capabilities() }
    run(version, plan) {
      const output = compose.run(version, plan)
      published.push(output)
      return output
    }
  }
  const endpoint = new Endpoint()
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/numeric-composition')
    batches++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/numeric-composition'))
    assert.deepEqual(await rpc.capabilities(), {
      format: compositionFormat, authority: 'admitted-numeric-fixture-only', effects: [],
    })
    const invalid = [
      rpc.run(compositionFormat, { ...envelope(modulePlan(8)) }),
      rpc.run(compositionFormat, { ...envelope(entries[0]), binding: { from: 'host', to: 'input', type: 'bounded-int' } }),
      rpc.run(compositionFormat, { ...envelope(entries[0]), fn: lowerValuesV5('export function run() { return 99; }') }),
      rpc.run(compositionFormat, { ...envelope(entries[0]), scope: 'another-fixture' }),
      rpc.run('portable-numeric-composition/2', envelope(entries[0])),
    ]
    const mixed = await Promise.allSettled([...invalid, ...entries.map((module) => rpc.run(compositionFormat, copy(envelope(module))))])
    assert.equal(batches, 2) // negotiation, then one mixed batch
    assert(mixed.slice(0, invalid.length).every((result) => result.status === 'rejected'))
    assert.deepEqual(mixed.slice(invalid.length), expected.map((value) => ({ status: 'fulfilled', value })))
    assert.deepEqual(published, expected)
    assert.deepEqual(dispatches, ['module', 'function', 'module', 'function'])
  } finally { globalThis.fetch = saved }
})

test('unchanged typed emission feeds a named module cell into a true Function argument', async () => {
  const { readFileSync } = await import('node:fs')
  const { compileStaticGraph: compileLinkedSource } = await load('linked/static-esm-graph.mjs')
  const { lowerLinkedModuleEnvelope, runLinkedModuleEnvelope } = await load('linked/linked-module-envelope.mjs')
  const { lowerValues: lowerFunction, runValuesFunction } = await load('portable-values-v6.mjs')
  const { linkedCompositionFormat, createLinkedFunctionComposition } = await import('./linked-function-composition.mjs')
  const fixture = JSON.parse(readFileSync(resolve(root, 'typed-linked-fixture.json'), 'utf8'))
  const lower = (javascript) => lowerLinkedModuleEnvelope(compileLinkedSource(
    javascript, fixture.entry, { asyncDag: 'queued', namespaces: true },
  ))
  const module = lower(fixture.javascript)
  const rejected = lower({ ...fixture.javascript, './state.js': fixture.javascript['./state.js'].replace('pause(1)', 'pause(0)') })
  const fn = lowerFunction('export function run(input) { observe(input); let n = input + 1; observe(n); return n * 2; }', { functionPort: true })
  const exportRead = { module: './state.js', export: 'count', cell: './state.js:count', type: 'number' }
  const trace = [
    ['module.observe', './state.js', 1], ['module.observe', './sibling.js', 3], ['module.observe', './state.js', 8],
    ['module.observe', './entry.js', 8], ['module.observe', './entry.js', 8], ['module.observe', './entry.js', 3],
  ]
  const expected = { completion: ['function', 'return', 18], trace: [
    ...trace, ['module.output', './state.js:count', 8], ['function.input', 'input', 8],
    ['function.observe', 8], ['function.observe', 9], ['function.return', 18],
  ] }
  // Authored native control (not evaluation of either submitted artifact).
  // The last module observation is the sibling's 3, not the output cell's 8.
  const nativeTrace = []
  let count = 1
  const state = (async () => {
    nativeTrace.push(['module.observe', './state.js', count])
    await Promise.resolve()
    count = 8
    nativeTrace.push(['module.observe', './state.js', count])
  })()
  nativeTrace.push(['module.observe', './sibling.js', 3])
  await state
  nativeTrace.push(['module.observe', './entry.js', count], ['module.observe', './entry.js', count],
    ['module.observe', './entry.js', 3], ['module.output', './state.js:count', count], ['function.input', 'input', count])
  const nativeFn = (input) => {
    nativeTrace.push(['function.observe', input], ['function.observe', input + 1])
    return (input + 1) * 2
  }
  const nativeResult = nativeFn(count)
  nativeTrace.push(['function.return', nativeResult])
  assert.deepEqual({ completion: ['function', 'return', nativeResult], trace: nativeTrace }, expected)
  const stopped = { completion: ['module', 'FixtureRejection'], trace: trace.slice(0, 2) }
  const invoked = []
  const compose = createLinkedFunctionComposition({
    entries: [module, rejected], fn, exportRead,
    runModule(...args) { invoked.push('module'); return runLinkedModuleEnvelope(...args) },
    runFunction(...args) { invoked.push('function'); return runValuesFunction(...args) },
  })
  const envelope = (program) => ({
    format: linkedCompositionFormat, module: program, fn, scope: 'linked-function-fixture',
    binding: { exportRead, parameter: 'input', type: 'number' },
  })
  assert.deepEqual(compose.run(linkedCompositionFormat, copy(envelope(module))), expected)
  assert.deepEqual(compose.run(linkedCompositionFormat, copy(envelope(rejected))), stopped)
  assert.deepEqual(invoked.splice(0), ['module', 'function', 'module'])

  const published = []
  let batches = 0
  class Endpoint extends RpcTarget {
    capabilities() { return compose.capabilities() }
    run(version, plan) {
      const result = compose.run(version, plan)
      published.push(result)
      return result
    }
  }
  const endpoint = new Endpoint()
  const saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/linked-function')
    batches++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/linked-function'))
    assert.deepEqual((await rpc.capabilities()).binding.exportRead, exportRead)
    const malformed = copy(envelope(module))
    malformed.module.modules.find(({ url }) => url === './state.js').exports[0][1] = './sibling.js:ready'
    const forgedPort = copy(envelope(module))
    forgedPort.binding.exportRead.cell = './entry.js:live'
    const older = copy(envelope(module))
    older.fn.format = 'portable-values/5'
    const outcomes = await Promise.allSettled([
      rpc.run(linkedCompositionFormat, malformed),
      rpc.run(linkedCompositionFormat, envelope(module)),
      rpc.run(linkedCompositionFormat, forgedPort),
      rpc.run(linkedCompositionFormat, envelope(rejected)),
      rpc.run(linkedCompositionFormat, older),
    ])
    assert.equal(batches, 2)
    assert.deepEqual(outcomes.map((x) => x.status), ['rejected', 'fulfilled', 'rejected', 'fulfilled', 'rejected'])
    assert.match(String(outcomes[0].reason), /unapproved linked module/)
    assert.match(String(outcomes[2].reason), /unapproved explicit port/)
    assert.match(String(outcomes[4].reason), /unapproved Function/)
    assert.deepEqual(published, [expected, stopped])
    assert.deepEqual(invoked, ['module', 'function', 'module'])
  } finally { globalThis.fetch = saved }
})

test('queued module output resumes a paused Function without re-publishing invocation observations', async () => {
  const { compileStaticGraph: compile } = await load('linked/static-esm-graph.mjs')
  const { lowerLinkedModuleEnvelope, requiredLinkedEnvelopeCapability, runLinkedModuleEnvelope,
    linkedEnvelopeQueuedCapability } = await load('linked/linked-module-envelope.mjs')
  const { lowerPause, startPauseFunction, resumePauseFunction, pauseFunctionFormat } = await load('queued-function/portable-pause.mjs')
  const { lowerValues, runValuesFunction } = await load('queued-function/portable-values.mjs')
  const cap = 'queued-module-to-paused-function/1'
  const exportRead = { module: './a.js', export: 'a', cell: './a.js:a', type: 'number' }
  const artifact = lowerLinkedModuleEnvelope(compile({
    './a.js': 'observe(1); await pause(1); observe(2); await pause(1); export const a = 6; observe(a);',
    './b.js': 'observe(3); await pause(1); export const b = 4; observe(b);',
    './c.js': "import { a } from './a.js'; import { b } from './b.js'; observe(a); observe(b);",
  }, './c.js', { asyncDag: 'queued' }))
  assert.equal(requiredLinkedEnvelopeCapability(artifact), linkedEnvelopeQueuedCapability)
  const source = "export async function run(cell){ try { observe(cell); cell = cell + await pause('delta'); return cell; } finally { observe(cell); } }"
  const fn = lowerPause(source, { functionPort: true })
  const envelope = { module: artifact, fn, exportRead }
  const nativeModules = []
  const log = (scope, value) => nativeModules.push([scope, value])
  const pause = () => Promise.resolve()
  const nativeA = (async () => { log('./a.js', 1); await pause(); log('./a.js', 2); await pause(); log('./a.js', 6); return 6 })()
  const nativeB = (async () => { log('./b.js', 3); await pause(); log('./b.js', 4); return 4 })()
  const [a, b] = await Promise.all([nativeA, nativeB])
  log('./c.js', a); log('./c.js', b)
  const module = runLinkedModuleEnvelope(artifact, { exportRead })
  assert.deepEqual(module.trace, nativeModules)
  assert.deepEqual(module.output, { ...exportRead, value: a })
  const directStart = startPauseFunction(fn, module.output.value)
  assert(!Object.hasOwn(directStart, 'observations'))
  const answer = { kind: 'resolve', step: directStart.step, value: 8 }
  const direct = resumePauseFunction(fn, copy(directStart.checkpoint), answer)
  const nativeTape = []
  const nativeResult = await (async (cell) => {
    try { nativeTape.push(cell); cell += await Promise.resolve(8); return cell }
    finally { nativeTape.push(cell) }
  })(a)
  assert.deepEqual(direct, { result: { kind: 'return', value: nativeResult }, observations: nativeTape })
  const sync = lowerValues('export function run(cell) { try { observe(cell); cell = cell + 8; return cell; } finally { observe(cell); } }', { functionPort: true })
  assert.deepEqual(direct, runValuesFunction(sync, a))

  const published = []
  let state
  class Endpoint extends RpcTarget {
    capabilities() { return { cap, module: linkedEnvelopeQueuedCapability, fn: pauseFunctionFormat } }
    start(version, payload) {
      assert(version === cap && !state, 'unsupported capability or invocation started')
      assert.deepEqual(payload, envelope)
      const linked = runLinkedModuleEnvelope(payload.module, { exportRead: payload.exportRead })
      assert.equal(linked.status, 'ok')
      assert.deepEqual(linked.output, module.output)
      const step = startPauseFunction(payload.fn, linked.output.value)
      assert.equal(step.kind, 'pause')
      state = { checkpoint: JSON.stringify(step.checkpoint), step: step.step, completed: false }
      published.push(['module', linked.trace])
      return { step: step.step, label: step.label, checkpoint: state.checkpoint }
    }
    resume(version, checkpoint, reply) {
      assert(version === cap && state && !state.completed, 'unsupported capability or terminal invocation')
      assert(typeof checkpoint === 'string' && checkpoint === state.checkpoint, 'checkpoint not current')
      assert.equal(reply.step, state.step, 'wrong pause step')
      const result = resumePauseFunction(fn, JSON.parse(checkpoint), reply)
      assert(['return', 'throw'].includes(result.result.kind), 'unexpected Function completion')
      state.completed = true
      published.push(['function', result.observations])
      return result
    }
  }
  const endpoint = new Endpoint(), saved = globalThis.fetch
  let batches = 0, dropNextReply = false
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/queued-composition')
    batches++
    const response = await newHttpBatchRpcResponse(new Request(url, init), endpoint)
    if (dropNextReply) {
      dropNextReply = false
      assert(state?.completed, 'simulated reply loss must occur after terminal completion')
      throw Error('fixture reply lost after completion')
    }
    return response
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/queued-composition'))
    assert.deepEqual(await rpc.capabilities(), { cap, module: linkedEnvelopeQueuedCapability, fn: pauseFunctionFormat })
    const begin = batches
    const remoteStart = await rpc.start(cap, copy(envelope))
    assert.equal(remoteStart.step, directStart.step)
    assert.equal(remoteStart.label, 'delta')
    assert.deepEqual(JSON.parse(remoteStart.checkpoint), directStart.checkpoint)
    assert.deepEqual(published, [['module', nativeModules]])
    assert.deepEqual(await rpc.resume(cap, remoteStart.checkpoint, answer), direct)
    assert.equal(batches - begin, 2)
    await assert.rejects(async () => rpc.resume(cap, remoteStart.checkpoint, answer), /terminal invocation/)
    // Stateless interpreter deliberately rebuilds results; only the owner
    // prevents publication a second time. No external effect was dispatched.
    assert.deepEqual(resumePauseFunction(fn, JSON.parse(remoteStart.checkpoint), answer), direct)
    assert.deepEqual(published, [['module', nativeModules], ['function', nativeTape]])

    // New fixture invocation. A malformed or context-swapped checkpoint must
    // not consume its pending step. No prior invocation state carries forward.
    state = undefined
    const mark = published.length
    const throwStart = await rpc.start(cap, copy(envelope))
    const correct = JSON.parse(throwStart.checkpoint)
    const wrongInput = { ...correct, input: correct.input + 1 }
    const throwAnswer = { kind: 'reject', step: throwStart.step, value: 'fixture rejection' }
    const nativeThrowTape = []
    const nativeThrown = await (async (cell) => {
      try { nativeThrowTape.push(cell); cell += await Promise.reject('fixture rejection'); return cell }
      finally { nativeThrowTape.push(cell) }
    })(a).then((value) => ({ kind: 'return', value }), (value) => ({ kind: 'throw', value }))
    const expectedThrow = { result: nativeThrown, observations: nativeThrowTape }
    assert.deepEqual(expectedThrow, { result: { kind: 'throw', value: 'fixture rejection' }, observations: [6, 6] })
    // Pure replay has no authenticated invocation, so a structurally valid
    // edited input models a DIFFERENT execution, not an authoritative reply.
    assert.deepEqual(resumePauseFunction(fn, correct, throwAnswer), expectedThrow)
    assert.deepEqual(resumePauseFunction(fn, wrongInput, throwAnswer), {
      result: nativeThrown, observations: [7, 7],
    })
    const corrupt = [throwStart.checkpoint.slice(0, -2), JSON.stringify(wrongInput)]
    await Promise.all(corrupt.map((bytes) => assert.rejects(async () =>
      rpc.resume(cap, bytes, throwAnswer), /checkpoint not current/)))
    await assert.rejects(async () => rpc.resume(cap, throwStart.checkpoint,
      { ...throwAnswer, step: throwAnswer.step + 1 }), /wrong pause step/)
    assert.deepEqual(published.slice(mark), [['module', nativeModules]])
    assert.equal(state.completed, false)

    // Transport uncertainty: result is lost after the owner has completed.
    // No receipt query/recovery exists in this fixture. Retrying must not
    // republish the Function or module observation tape.
    dropNextReply = true
    await assert.rejects(async () => rpc.resume(cap, throwStart.checkpoint, throwAnswer),
      /fixture reply lost after completion/)
    assert.equal(state.completed, true)
    assert.deepEqual(published.slice(mark), [['module', nativeModules], ['function', nativeThrowTape]])
    await assert.rejects(async () => rpc.resume(cap, throwStart.checkpoint, throwAnswer), /terminal invocation/)
    for (let i = 0; i < 2; i++) assert.deepEqual(resumePauseFunction(fn, JSON.parse(throwStart.checkpoint), throwAnswer), expectedThrow)
    assert.deepEqual(published.slice(mark), [['module', nativeModules], ['function', nativeThrowTape]])

  } finally { globalThis.fetch = saved }
})

test('a designated module port selects exactly one await while both arms are admitted', async () => {
  const { compileStaticGraph: compile } = await load('linked/static-esm-graph.mjs')
  const { lowerLinkedModuleEnvelope, requiredLinkedEnvelopeCapability, runLinkedModuleEnvelope,
    linkedEnvelopeDynamicCapability } = await load('linked/linked-module-envelope.mjs')
  const { lowerPause, startPauseFunction, resumePauseFunction, pauseFunctionFormat } = await load('queued-function/portable-pause.mjs')
  const cap = 'module-conditional-pause/1'
  const exportRead = { module: './state.js', export: 'count', cell: './state.js:count', type: 'number' }
  const wire = (n) => lowerLinkedModuleEnvelope(compile({
    './state.js': 'export let count = 1; observe(count); await pause(1); count = ' + n + ';',
    './entry.js': "import * as ns from './state.js'; observe(ns.count);",
  }, './entry.js', { asyncDag: 'queued', namespaces: true }))
  const programs = [wire(1), wire(0)]
  const fn = lowerPause("export async function run(cell){ try { return cell ? await pause('taken') : await pause('alternate'); } finally { observe(cell); } }", { functionPort: true })
  const canonicalDynamic = lowerLinkedModuleEnvelope(compile({
    './entry.mjs': "observe(3); const first = await import('./data.mjs'); observe(first.value); const second = await import('./data.mjs'); observe(first === second);",
    './data.mjs': 'export let value = 2; observe(value); value = 8;',
    './unused.mjs': 'observe(99);',
  }, './entry.mjs', { dynamic: true }))
  assert.equal(requiredLinkedEnvelopeCapability(canonicalDynamic), linkedEnvelopeDynamicCapability)
  const dynamicExpected = { status: 'ok', trace: [['./entry.mjs', 3], ['./data.mjs', 2], ['./entry.mjs', 8], ['./entry.mjs', true]] }
  assert.deepEqual(runLinkedModuleEnvelope(canonicalDynamic), dynamicExpected)
  const published = [], active = new Map()
  class Endpoint extends RpcTarget {
    capabilities() { return [cap, pauseFunctionFormat, linkedEnvelopeDynamicCapability] }
    start(version, invocation, module, plan) {
      assert.equal(version, cap)
      assert(!active.has(invocation), 'invocation already active')
      // The pinned bounded start validates the full IR without dispatch.
      // Its provisional pause is discarded, never returned or published.
      startPauseFunction(plan, 0)
      assert.deepEqual(plan, fn)
      assert.deepEqual(module, programs[invocation])
      const output = runLinkedModuleEnvelope(module, { exportRead })
      const pause = startPauseFunction(plan, output.output.value)
      const checkpoint = JSON.stringify(pause.checkpoint)
      active.set(invocation, checkpoint)
      published.push(['module', invocation, output.trace, pause.label])
      return { step: pause.step, label: pause.label, checkpoint }
    }
    resume(version, invocation, checkpoint, answer) {
      assert.equal(version, cap)
      assert.equal(active.get(invocation), checkpoint)
      const completion = resumePauseFunction(fn, JSON.parse(checkpoint), answer)
      active.delete(invocation)
      published.push(['function', invocation, completion.observations])
      return completion
    }
    run(version, module) {
      assert.equal(version, linkedEnvelopeDynamicCapability)
      assert.deepEqual(module, canonicalDynamic)
      const result = runLinkedModuleEnvelope(module)
      published.push(['dynamic', result.trace])
      return result
    }
  }
  const saved = globalThis.fetch
  const endpoint = new Endpoint()
  let batches = 0
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/conditional-pause')
    batches++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/conditional-pause'))
    assert.deepEqual(await rpc.capabilities(), [cap, pauseFunctionFormat, linkedEnvelopeDynamicCapability])
    const bad = copy(fn)
    bad.instructions.find(([op, label]) => op === 'await' && label === 'alternate')[0] = 'unsupported'
    const [malformed, taken, dynamic, alternate] = await Promise.allSettled([
      rpc.start(cap, 0, programs[0], bad), rpc.start(cap, 0, programs[0], fn),
      rpc.run(linkedEnvelopeDynamicCapability, canonicalDynamic), rpc.start(cap, 1, programs[1], fn),
    ])
    assert.equal(batches, 2)
    assert.equal(malformed.status, 'rejected')
    assert.match(String(malformed.reason), /Outside/)
    assert.deepEqual([taken.value.label, alternate.value.label], ['taken', 'alternate'])
    assert.deepEqual(dynamic.value, dynamicExpected)
    const expected = []
    for (const [i, { value: pending }] of [taken, alternate].entries()) {
      const input = 1 - i, tape = [], labels = []
      const pause = async (label) => { labels.push(label); return 7 + i }
      const native = async (cell) => { try { return cell ? await pause('taken') : await pause('alternate') } finally { tape.push(cell) } }
      expected.push({ result: { kind: 'return', value: await native(input) }, observations: tape })
      assert.deepEqual(labels, [pending.label])
      const direct = startPauseFunction(fn, input)
      assert.deepEqual(JSON.parse(pending.checkpoint), direct.checkpoint)
      assert.deepEqual(resumePauseFunction(fn, direct.checkpoint, { kind: 'resolve', step: direct.step, value: 7 + i }), expected[i])
    }
    assert.deepEqual(await Promise.all([taken, alternate].map(({ value: p }, i) =>
      rpc.resume(cap, i, p.checkpoint, { kind: 'resolve', step: p.step, value: 7 + i }))), expected)
    assert.deepEqual(published, [
      ['module', 0, [['./state.js', 1], ['./entry.js', 1]], 'taken'],
      ['dynamic', dynamicExpected.trace],
      ['module', 1, [['./state.js', 1], ['./entry.js', 0]], 'alternate'],
      ['function', 0, [1]], ['function', 1, [0]],
    ])
  } finally { globalThis.fetch = saved }
})

test('deferred bundle await and selected helper catch keep separate observations', async () => {
  const { compileStaticGraph: compile } = await load('linked/static-esm-graph.mjs')
  const { lowerLinkedModuleEnvelope, requiredLinkedEnvelopeCapability, runLinkedModuleEnvelope,
    linkedEnvelopeDynamicAwaitCapability } = await load('linked/linked-module-envelope.mjs')
  const { lowerPause, startPauseFunction, resumePauseFunction, pauseFunctionFormat } = await load('queued-function/portable-pause.mjs')
  const plan = lowerLinkedModuleEnvelope(compile({
    './entry.mjs': "observe(3); const first = await import('./target.mjs'); observe(first.value); const again = await import('./target.mjs'); observe(first === again);",
    './side.js': 'observe(4); export const sibling = 4;',
    './slow.mjs': 'observe(2); export let live = 1; await pause(1); live = 8; observe(live);',
    './target.mjs': "import { live } from './slow.mjs'; import { sibling } from './side.js'; export { live as value } from './slow.mjs'; observe(live);",
    './unused.mjs': 'observe(99);',
  }, './entry.mjs', { dynamic: 'queued' }))
  assert.equal(requiredLinkedEnvelopeCapability(plan), linkedEnvelopeDynamicAwaitCapability)
  const moduleOutcome = { status: 'ok', trace: [
    ['./entry.mjs', 3], ['./slow.mjs', 2], ['./side.js', 4], ['./slow.mjs', 8], ['./target.mjs', 8], ['./entry.mjs', 8], ['./entry.mjs', true],
  ] }
  assert.deepEqual(runLinkedModuleEnvelope(plan), moduleOutcome)
  const source = "export async function run(cell) { const helper = async () => { observe(cell); throw await pause('inside'); }; try { return cell ? await helper() : 3; } catch { observe(cell + 10); return cell + 20; } finally { observe(cell + 30); } }"
  const fn = lowerPause(source, { functionPort: true })
  assert.throws(() => lowerPause(source.replace("pause('inside')", "unknown('inside')"), { functionPort: true }), /Outside/)
  const invalidFn = copy(fn)
  invalidFn.handler.unshift(['unsupported'])
  const invalidModule = copy(plan)
  invalidModule.modules.find((m) => m.url === './slow.mjs').requests.push('./target.mjs')
  const native = async (cell) => {
    const observations = [], labels = []
    const observe = (v) => observations.push(v)
    const pause = async (label) => { labels.push(label); return 11 }
    const run = async () => {
      const helper = async () => { observe(cell); throw await pause('inside') }
      try { return cell ? await helper() : 3 }
      catch { observe(cell + 10); return cell + 20 }
      finally { observe(cell + 30) }
    }
    return { result: { kind: 'return', value: await run() }, observations, labels }
  }
  const selected = await native(1)
  const unused = await native(0)
  assert.deepEqual(selected, { result: { kind: 'return', value: 21 }, observations: [1, 11, 31], labels: ['inside'] })
  assert.deepEqual(unused, { result: { kind: 'return', value: 3 }, observations: [30], labels: [] })
  const publish = []
  let checkpoint
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedEnvelopeDynamicAwaitCapability, pauseFunctionFormat] }
    run(version, module) {
      assert.equal(version, linkedEnvelopeDynamicAwaitCapability)
      assert.equal(requiredLinkedEnvelopeCapability(module), version)
      const result = runLinkedModuleEnvelope(module)
      publish.push(['module', result.trace])
      return result
    }
    start(version, artifact, input) {
      assert.equal(version, pauseFunctionFormat)
      const result = startPauseFunction(artifact, input)
      if (result.kind !== 'pause') { publish.push(['function', result.observations]); return result }
      const { checkpoint: state, ...pause } = result
      checkpoint = JSON.stringify(state)
      return { ...pause, checkpoint }
    }
    resume(version, state, answer) {
      assert.equal(version, pauseFunctionFormat)
      assert(typeof state === 'string' && state === checkpoint)
      const result = resumePauseFunction(fn, JSON.parse(state), answer)
      checkpoint = undefined
      publish.push(['function', result.observations])
      return result
    }
  }
  let batches = 0
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/deferred-and-helper')
    batches++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/deferred-and-helper'))
    assert.deepEqual(await rpc.capabilities(), [linkedEnvelopeDynamicAwaitCapability, pauseFunctionFormat])
    const [badFn, module, started, badModule, unselected] = await Promise.allSettled([
      rpc.start(pauseFunctionFormat, invalidFn, 0), rpc.run(linkedEnvelopeDynamicAwaitCapability, plan),
      rpc.start(pauseFunctionFormat, fn, 1), rpc.run(linkedEnvelopeDynamicAwaitCapability, invalidModule),
      rpc.start(pauseFunctionFormat, fn, 0),
    ])
    assert.equal(batches, 2)
    assert.equal(badFn.status, 'rejected')
    assert.match(String(badFn.reason), /Outside/)
    assert.equal(badModule.status, 'rejected')
    assert.match(String(badModule.reason), /Linked paired SCC must be reachable/)
    assert.deepEqual(module.value, moduleOutcome)
    assert.deepEqual(unselected.value, { result: unused.result, observations: unused.observations })
    assert.deepEqual([started.value.label], selected.labels)
    assert.deepEqual(publish, [['module', moduleOutcome.trace], ['function', [30]]])
    const direct = startPauseFunction(fn, 1)
    assert.deepEqual(JSON.parse(started.value.checkpoint), direct.checkpoint)
    const answer = { kind: 'resolve', step: started.value.step, value: 11 }
    const final = await rpc.resume(pauseFunctionFormat, started.value.checkpoint, answer)
    assert.deepEqual(final, resumePauseFunction(fn, direct.checkpoint, answer))
    assert.deepEqual(final, { result: selected.result, observations: selected.observations })
    assert.deepEqual(publish, [['module', moduleOutcome.trace], ['function', [30]], ['function', [1, 11, 31]]])
  } finally { globalThis.fetch = saved }
})

test('canonical paired SCC and shared completion algebra distinguish language from admission failure', async () => {
  const { compileStaticGraph: compile, runAsyncGraph: runLegacy } = await load('linked/static-esm-graph.mjs')
  const { lowerLinkedModuleEnvelope, requiredLinkedEnvelopeCapability, runLinkedModuleEnvelope,
    linkedEnvelopePairedCapability } = await load('linked/linked-module-envelope.mjs')
  const { lowerPause, runStackFunction } = await load('queued-function/portable-pause.mjs')
  const { lowerValues, runValuesFunction } = await load('queued-function/portable-values.mjs')
  const { completion, afterCleanup } = await load('queued-function/portable-completion.mjs')
  const fnCap = 'fixture-sync-completion/1'
  const parts = {
    './core.js': "import { pair } from './peer.js'; export let count = 1; observe(count); await pause(1); count = 8; observe(count);",
    './peer.js': "import { count } from './core.js'; export const pair = 2; observe(pair);",
    './watcher.js': "import { pair } from './peer.js'; observe(pair);",
    './sibling.js': 'export const ready = 4; observe(ready);',
    './c.js': "import { count } from './core.js'; import * as view from './watcher.js'; import { ready } from './sibling.js'; observe(count);",
  }
  const fixtures = [parts, { ...parts, './peer.js': parts['./peer.js'] + 'observe(count);' }]
  const descriptor = { module: './core.js', export: 'count', cell: './core.js:count', type: 'number' }
  const legacy = fixtures.map((src) => compile(src, './c.js', { asyncDag: 'paired-cycle', namespaces: true }))
  const canon = legacy.map(lowerLinkedModuleEnvelope)
  assert(canon.every((p) => requiredLinkedEnvelopeCapability(p) === linkedEnvelopePairedCapability))
  const good = { status: 'ok', trace: [['./peer.js', 2], ['./core.js', 1], ['./sibling.js', 4],
    ['./core.js', 8], ['./watcher.js', 2], ['./c.js', 8]] }
  const natural = { status: 'ReferenceError', trace: [['./peer.js', 2]] }
  const canonicalResults = [{ ...good, output: { ...descriptor, value: 8 } }, natural]
  assert.deepEqual(legacy.map(runLegacy), [good, natural])
  assert.deepEqual(canon.map((p) => runLinkedModuleEnvelope(p, { exportRead: descriptor })), canonicalResults)
  const malformed = copy(canon[0])
  malformed.modules.find(({ url }) => url === './core.js').requests.push('./sibling.js')
  assert.throws(() => runLinkedModuleEnvelope(malformed, { exportRead: descriptor }), /closed two-module SCC/)

  const source = 'export function run(cell) { try { observe(cell); throw cell + 1; } catch { observe(cell + 2); return cell + 3; } finally { observe(cell + 4); } }'
  const stack = lowerPause(source, { functionPort: true, sync: true })
  const tree = lowerValues(source, { functionPort: true })
  const nativeTape = []
  const observe = (v) => nativeTape.push(v)
  const native = (cell) => {
    try { observe(cell); throw cell + 1 }
    catch { observe(cell + 2); return cell + 3 }
    finally { observe(cell + 4) }
  }
  const caught = { result: { kind: 'return', value: native(4) }, observations: nativeTape }
  assert.deepEqual(runStackFunction(stack, 4), caught)
  assert.deepEqual(runValuesFunction(tree, 4), caught)
  assert.throws(() => afterCleanup(completion('throw', 5), { kind: 'host-abort' }), /Expected language/)
  const exceeds = lowerPause(
    'export function run(cell) { try { observe(cell); throw 999999 + cell; } catch { return 7; } finally { return 8; } }',
    { functionPort: true, sync: true },
  )
  assert.throws(() => runStackFunction(exceeds, 10), /Outside/)

  const emitted = []
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedEnvelopePairedCapability, fnCap] }
    run(version, plan, input) {
      let result
      if (version === linkedEnvelopePairedCapability) {
        assert.equal(requiredLinkedEnvelopeCapability(plan), version)
        result = runLinkedModuleEnvelope(plan, { exportRead: descriptor })
      } else {
        assert.equal(version, fnCap)
        result = runStackFunction(plan, input)
      }
      emitted.push([version, result.trace ?? result.observations])
      return result
    }
  }
  const endpoint = new Endpoint(), saved = globalThis.fetch
  let batches = 0
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/canonical-scc-and-completion')
    batches++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/canonical-scc-and-completion'))
    assert.deepEqual(await rpc.capabilities(), [linkedEnvelopePairedCapability, fnCap])
    const outcomes = await Promise.allSettled([
      rpc.run(linkedEnvelopePairedCapability, canon[0]), rpc.run(fnCap, exceeds, 10),
      rpc.run(fnCap, stack, 4), rpc.run(linkedEnvelopePairedCapability, malformed),
      rpc.run(linkedEnvelopePairedCapability, canon[1]),
    ])
    assert.equal(batches, 2)
    assert.deepEqual(outcomes.map((r) => r.status), ['fulfilled', 'rejected', 'fulfilled', 'rejected', 'fulfilled'])
    assert.deepEqual(outcomes.filter((r) => r.status === 'fulfilled').map((r) => r.value), [
      canonicalResults[0], caught, canonicalResults[1],
    ])
    assert.match(String(outcomes[1].reason), /Outside/)
    assert.match(String(outcomes[3].reason), /closed two-module SCC/)
    assert.deepEqual(emitted, [[linkedEnvelopePairedCapability, good.trace], [fnCap, [4, 6, 8]],
      [linkedEnvelopePairedCapability, natural.trace]])
  } finally { globalThis.fetch = saved }
})

test('negotiated Function instruction steps restore JSON state without accepting caller authority', async () => {
  const { lowerPause, startPauseFunction, resumePauseFunction } = await load('queued-function/portable-pause.mjs')
  const { startExplicitState, stepExplicitState } = await load('stepped-function/portable-step-state.mjs')
  const cap = 'portable-function-step-test/1'
  const source = "export async function run(cell) { try { observe(cell); cell = 2 + await pause('delta'); return cell; } finally { observe(cell); cell = await pause('clean'); observe(cell); } }"
  const plan = lowerPause(source, { functionPort: true })
  const predecessor = startPauseFunction(plan, 3)
  const first = { kind: 'resolve', step: predecessor.step, value: 5 }
  const pendingCleanup = resumePauseFunction(plan, copy(predecessor.checkpoint), first)
  const second = { kind: 'resolve', step: pendingCleanup.step, value: 8 }
  const expected = { result: { kind: 'return', value: 7 }, observations: [3, 7, 8] }
  assert.deepEqual(resumePauseFunction(plan, copy(pendingCleanup.checkpoint), second), expected)
  let owned, terminal = false, transitions = 0
  const published = []
  class Endpoint extends RpcTarget {
    capabilities() { return [cap] }
    start(version) {
      assert.equal(version, cap)
      assert(!owned, 'fixture already started')
      owned = startExplicitState(plan, 3)
      return copy(owned)
    }
    step(version, state, reply = null) {
      assert.equal(version, cap, 'unexpected step version')
      assert(owned && !terminal, 'not an open fixture invocation')
      assert.deepEqual(state, owned, 'snapshot differs from owner')
      const next = reply === null ? stepExplicitState(plan, state) : stepExplicitState(plan, state, reply)
      transitions++
      owned = next.state
      if (owned.outcome) {
        terminal = true
        published.push(owned.outcome)
      }
      return next
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/step-state')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/step-state'))
    assert.deepEqual(await rpc.capabilities(), [cap])
    const advance = async (state, reply = null) => {
      let next
      for (let i = 0; i < 40; i++) {
        const reference = reply === null ? stepExplicitState(plan, copy(state)) : stepExplicitState(plan, copy(state), reply)
        next = await rpc.step(cap, copy(state), reply)
        assert.deepEqual(next, reference)
        if (next.kind !== 'continue') return next
        state = next.state
        reply = null
      }
      assert.fail('step gate exhausted fixture budget')
    }
    const delta = await advance(await rpc.start(cap))
    assert.equal(delta.label, 'delta')
    assert.deepEqual(delta.state.frame.operands, [2])
    assert.deepEqual(delta.state.tape, [3])
    const cleanup = await advance(delta.state, first)
    assert.equal(cleanup.label, 'clean')
    assert.deepEqual(cleanup.state.pending, { kind: 'return', value: 7 })
    assert.deepEqual(cleanup.state.cells, { entry: 7 })
    assert.deepEqual(cleanup.state.tape, [3, 7])
    const forged = copy(cleanup.state)
    forged.pending.value = 99
    const before = transitions
    assert.throws(() => stepExplicitState(plan, forged, second), /Outside/)
    await assert.rejects(async () => rpc.step(cap, forged, second), /snapshot differs from owner/)
    await assert.rejects(async () => rpc.step('portable-function-step-test/2', cleanup.state, second), /unexpected step version/)
    assert.equal(transitions, before)
    assert.deepEqual(published, [])
    const restored = Object.fromEntries(Object.entries(copy(cleanup.state)).reverse())
    const done = await advance(restored, second)
    assert.deepEqual(done.state.outcome, expected)
    assert.deepEqual(published, [expected])
    await assert.rejects(async () => rpc.step(cap, restored, second), /not an open/)
    assert.deepEqual(published, [expected])
  } finally { globalThis.fetch = saved }
})

for (const mode of ['helpers', 'loop', 'jump', 'return', 'throw', 'nested', 'labeled-cleanup', 'arguments']) test(`owner-stepped Module output feeds Function: ${mode}`, async () => {
  const labeled = mode === 'labeled-cleanup', args = mode === 'arguments'
  const nested = mode === 'nested', loop = mode === 'loop', jump = mode === 'jump', override = ['return', 'throw'].includes(mode)
  const { compileStaticGraph: compile } = await load('step-linked/static-esm-graph.mjs')
  const { lowerLinkedModuleEnvelope, createLinkedModuleStepper, runLinkedModuleEnvelope,
    linkedEvaluationRecordFormat, replayLinkedModulePrefix, linkedReplayWitnessFormat } = await load('step-linked/linked-module-envelope.mjs')
  const { lowerPause, startPauseFunction, resumePauseFunction } = await load('stepped-function/portable-pause.mjs')
  const { startSteppedPauseFunction, resumeSteppedPauseFunction } = await load('stepped-function/portable-step-state.mjs')
  const moduleCap = 'fixture-module-job-step/1', functionCap = 'fixture-stepped-function-edge/1'
  const exportRead = { module: './a.js', export: 'a', cell: './a.js:a', type: 'number' }
  const graph = lowerLinkedModuleEnvelope(compile({
    './a.js': 'observe(1); await pause(1); observe(2); await pause(1); export const a = 6; observe(a);',
    './b.js': 'observe(3); await pause(1); export const b = 4; observe(b);',
    './c.js': "import { a } from './a.js'; import { b } from './b.js'; observe(a); observe(b);",
  }, './c.js', { asyncDag: 'queued' }))
  const repliesFor = args ? [3, 4] : labeled ? [7, 8] : nested ? [0, 0, 0] : loop ? [1, 1, 2] : jump ? [7, 8] : override ? [9] : [4, 6]
  const plan = lowerPause(args
    ? "export async function run(cell){ const helper = async (a,b) => { observe(a); observe(b); return a + b + await pause('body'); }; return await helper(cell = cell + await pause('argument'), cell = cell * 2); }"
    : labeled
    ? "export async function run(cell){try{outer:while(cell < 8){inner:while(true){cell = cell + 1; try{continue outer;}finally{observe(await pause('cleanup'));} } observe(40); } return cell;}finally{observe(cell + 10);}}"
    : nested
    ? "export async function run(cell){ try { while(cell < 11){ while(cell < 10){ while(cell){ cell = cell + 1; await pause('deep'); if(cell < 9){continue;} break; } cell = cell + 2; break; } observe(cell); } return cell; } finally { observe(cell); } }"
    : jump
    ? "export async function run(cell){ try { while (cell < 9) { cell = cell + 1; if (cell < 8) { try { continue; } finally { observe(await pause('continue')); } } try { break; } finally { observe(await pause('break')); } } return cell; } finally { observe(cell + 20); } }"
    : override ? "export async function run(cell){ try { while (cell < 8) { try { continue; } finally { " + mode + " await pause('override'); } } return cell; } finally { observe(cell + 10); } }"
    : loop
    ? "export async function run(cell) { try { while (cell < 10) { observe(cell); cell = cell + await pause('delta'); } return cell; } finally { observe(cell + 10); } }"
    : "export async function run(cell) { const helper = async () => { observe(cell); cell = cell + await pause('delta'); return cell; }; return await helper() + await helper(); }", { functionPort: true })
  const direct = createLinkedModuleStepper(graph, { exportRead })
  const expectedSteps = []
  for (let step = direct.step(); step; step = direct.step()) expectedSteps.push(copy(step))
  const full = runLinkedModuleEnvelope(graph, { exportRead })
  assert.deepEqual(direct.result(), full)
  assert.deepEqual(expectedSteps.flatMap((j) => j.signals.filter((s) => s.kind === 'observe')
    .map(({ module, value }) => [module, value.value])), full.trace)
  assert.deepEqual(full.trace, [['./a.js', 1], ['./b.js', 3], ['./a.js', 2], ['./b.js', 4], ['./a.js', 6], ['./c.js', 6], ['./c.js', 4]])
  assert.equal(full.output.value, 6)

  let machine, moduleResult, current, finished = false
  let published = []
  class Endpoint extends RpcTarget {
    capabilities() { return [moduleCap, functionCap] }
    startModule(version, envelope) {
      assert.equal(version, moduleCap)
      assert(!machine)
      assert.deepEqual(envelope, graph, 'graph is not admitted')
      machine = createLinkedModuleStepper(envelope, { exportRead })
      return machine.snapshot()
    }
    verifyPrefix(version, witness) {
      assert.equal(version, moduleCap)
      // Read-only verification; never set the owner machine or publish.
      return replayLinkedModulePrefix(graph, witness, { exportRead })
    }
    stepModule(version, ...supplied) {
      assert.equal(version, moduleCap)
      assert.equal(supplied.length, 0, 'module record is inspection only')
      assert(machine && !moduleResult, 'no live module machine')
      const job = machine.step()
      if (job) return { job }
      moduleResult = machine.result()
      published.push(['module', moduleResult.trace])
      return { result: moduleResult }
    }
    inspectNestedAdmission(version, candidate) {
      assert.equal(version, functionCap)
      assert(nested && moduleResult && !current, 'no nested inspection context')
      return startSteppedPauseFunction(candidate, moduleResult.output.value).label
    }
    startFunction(version, ...supplied) {
      assert.equal(version, functionCap)
      assert.equal(supplied.length, 0, 'function input is supplied by declared module output')
      assert(moduleResult && !current && !finished, 'module output not available')
      assert.deepEqual(moduleResult.output, { ...exportRead, value: 6 })
      current = startSteppedPauseFunction(plan, moduleResult.output.value)
      return copy(current)
    }
    resumeFunction(version, checkpoint, reply) {
      assert.equal(version, functionCap)
      assert(current?.kind === 'pause' && !finished, 'no live function checkpoint')
      assert.deepEqual(checkpoint, current.checkpoint, 'wrong function checkpoint')
      const result = resumeSteppedPauseFunction(plan, checkpoint, reply)
      current = result
      if (result.kind !== 'pause') {
        finished = true
        published.push(['function', result.observations])
      }
      return copy(result)
    }
  }
  const endpoint = new Endpoint(), saved = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/module-function-step')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/module-function-step'))
    assert.deepEqual(await rpc.capabilities(), [moduleCap, functionCap])
    await assert.rejects(async () => rpc.startModule(functionCap, graph))
    const forgedGraph = copy(graph)
    forgedGraph.format = 'portable-linked-module/99'
    await assert.rejects(async () => rpc.startModule(moduleCap, forgedGraph), /graph is not admitted/)
    assert.deepEqual(published, [])
    const witness = { format: linkedReplayWitnessFormat, envelope: copy(graph), prefix: copy(expectedSteps) }
    const forged = copy(witness)
    forged.prefix.reverse()
    await assert.rejects(async () => rpc.verifyPrefix(moduleCap, forged), /prefix mismatch/)
    const verified = await rpc.verifyPrefix(moduleCap, witness)
    assert.deepEqual(verified.result, full)
    assert.deepEqual(verified.observations.map(({module,value}) => [module,value.value]), full.trace)
    assert.deepEqual(published, [])
    await assert.rejects(async () => rpc.startFunction(functionCap), /not available/)
    const initial = await rpc.startModule(moduleCap, copy(graph))
    assert.equal(initial.format, linkedEvaluationRecordFormat)
    await assert.rejects(async () => rpc.stepModule(moduleCap, initial), /inspection only/)
    await assert.rejects(async () => rpc.startFunction(functionCap), /not available/)
    for (const job of expectedSteps) assert.deepEqual(await rpc.stepModule(moduleCap), { job })
    assert.deepEqual(await rpc.stepModule(moduleCap), { result: full })
    await assert.rejects(async () => rpc.startFunction(functionCap, 1), /declared module output/)
    if (nested) {
      const forged = copy(plan)
      const ancestorExit = plan.instructions.find(([op]) => op === 'loopFalse')[1]
      forged.instructions.find(([op]) => op === 'loopBreak')[1] = ancestorExit
      await assert.rejects(async () => rpc.inspectNestedAdmission(functionCap, forged), /Outside/)
      const depth = (n) => {
        const body = [['await', 'deep'], ['drop']]
        for (let i = n - 1; i >= 0; i--) {
          body.unshift(['getCell'], ['loopFalse', i * 2 + body.length + 3])
          body.push(['loopBack', i * 2])
        }
        return [...body, ['getCell'], ['return']]
      }
      const boundary = lowerPause('export async function run(cell){try{' +
        'while(cell){'.repeat(8) + "await pause('deep');" + '}'.repeat(8) +
        'return cell;}finally{observe(cell);}}', { functionPort: true })
      assert.deepEqual(boundary.instructions, depth(8))
      assert.equal(await rpc.inspectNestedAdmission(functionCap, boundary), 'deep')
      await assert.rejects(async () => rpc.inspectNestedAdmission(functionCap, { ...boundary, instructions: depth(9) }), /Outside/)
      assert.deepEqual(published, [['module', full.trace]])
    }
    let stepped = await rpc.startFunction(functionCap)
    let old = startPauseFunction(plan, full.output.value)
    await assert.rejects(async () => rpc.resumeFunction(moduleCap, stepped.checkpoint, {}))
    await assert.rejects(async () => rpc.resumeFunction(functionCap, initial, {}), /wrong function checkpoint/)
    assert.deepEqual(published, [['module', full.trace]])
    const chronology = []
    const steps = []
    while (stepped.kind === 'pause' && chronology.length < 4) {
      assert.deepEqual([stepped.step, stepped.label], [old.step, old.label])
      chronology.push(stepped.label)
      if (steps.length) {
        assert(!steps.includes(stepped.step))
        await assert.rejects(async () => rpc.resumeFunction(functionCap, copy(stepped.checkpoint),
          { kind: 'resolve', step: steps.at(-1), value: 6 }), /Outside/)
        assert.deepEqual(published, [['module', full.trace]])
      }
      steps.push(stepped.step)
      const reply = { kind: 'resolve', step: stepped.step, value: repliesFor[steps.length - 1] }
      if (args && chronology.length === 1) {
        assert.equal(stepped.checkpoint.caller, null)
        assert.deepEqual(stepped.checkpoint.frame.operands, [6])
      }
      if (args && chronology.length === 2) {
        assert.deepEqual(stepped.checkpoint.frame.parameters, [9, 18])
        const forged = copy(stepped.checkpoint)
        forged.frame.parameters.reverse()
        await assert.rejects(async () => rpc.resumeFunction(functionCap, forged, reply), /wrong function checkpoint/)
        assert.deepEqual(published, [['module', full.trace]])
      }
      if (labeled) {
        assert.equal(stepped.checkpoint.loopPending.label, 'outer')
        assert.equal(stepped.checkpoint.loopPending.record.kind, 'continue')
        const forged = copy(stepped.checkpoint)
        forged.loopPending.label = 'inner'
        await assert.rejects(async () => rpc.resumeFunction(functionCap, forged, reply), /wrong function checkpoint/)
        assert.deepEqual(published, [['module', full.trace]])
      }
      if (jump || override) {
        assert.equal(stepped.checkpoint.loopPending.record.kind, chronology.length === 2 ? 'break' : 'continue')
        const forged = copy(stepped.checkpoint)
        forged.loopPending.target++
        await assert.rejects(async () => rpc.resumeFunction(functionCap, forged, reply), /wrong function checkpoint/)
        assert.deepEqual(published, [['module', full.trace]])
      }
      old = resumePauseFunction(plan, old.checkpoint, reply)
      stepped = await rpc.resumeFunction(functionCap, copy(stepped.checkpoint), reply)
    }
    assert.deepEqual(chronology, args ? ['argument','body'] : labeled ? ['cleanup','cleanup'] : jump ? ['continue', 'break'] : override ? ['override'] : nested ? ['deep', 'deep', 'deep'] : repliesFor.map(() => 'delta'))
    assert.deepEqual(stepped, old)
    if (args) {
      let value = full.output.value
      const observations = []
      const helper = async (a,b) => { observations.push(a,b); return a + b + await Promise.resolve(4) }
      const expected = await helper(value = value + await Promise.resolve(3), value = value * 2)
      assert.deepEqual(stepped, { result: { kind: 'return', value: expected }, observations })
      assert.deepEqual(published, [['module', full.trace], ['function', [9,18]]])
      return
    }
    if (labeled) {
      let value = full.output.value
      const observations = [], replies = [...repliesFor]
      outer: while (value < 8) {
        while (true) {
          value++
          try { continue outer } finally { observations.push(await Promise.resolve(replies.shift())) }
        }
      }
      observations.push(value + 10)
      assert.deepEqual(stepped, { result: { kind: 'return', value }, observations })
      assert.deepEqual(published, [['module', full.trace], ['function', [7, 8, 18]]])
      return
    }
    if (nested) {
      let value = full.output.value
      const tape = [], labels = []
      const pause = async () => { labels.push('deep') }
      while (value < 11) {
        while (value < 10) {
          while (value) {
            value++
            await pause()
            if (value < 9) continue
            break
          }
          value += 2
          break
        }
        tape.push(value)
      }
      tape.push(value)
      assert.deepEqual(chronology, labels)
      assert.deepEqual(stepped, { result: { kind: 'return', value }, observations: tape })
      assert.deepEqual(stepped, { result: { kind: 'return', value: 11 }, observations: [11, 11] })
      assert.deepEqual(published, [['module', full.trace], ['function', tape]])
      return
    }
    if (jump || override) {
      const observations = jump ? [7, 8, 28] : [16]
      assert.deepEqual(stepped, { result: { kind: mode === 'throw' ? 'throw' : 'return', value: jump ? 8 : 9 }, observations })
      assert.deepEqual(published, [['module', full.trace], ['function', observations]])
      return
    }
    const observations = []
    let cell = full.output.value, replies = [...repliesFor]
    const helper = async () => { observations.push(cell); cell += await Promise.resolve(replies.shift()); return cell }
    const nativeLoop = async () => {
      try { while (cell < 10) await helper(); return cell } finally { observations.push(cell + 10) }
    }
    const nativeResult = loop ? await nativeLoop() : (await helper()) + (await helper())
    assert.deepEqual(stepped, { result: { kind: 'return', value: nativeResult }, observations })
    assert.deepEqual(stepped, { result: { kind: 'return', value: loop ? 10 : 26 }, observations: loop ? [6, 7, 8, 20] : [6, 10] })
    assert.deepEqual(published, [['module', full.trace], ['function', observations]])
  } finally { globalThis.fetch = saved }
})

test('bounded ring capability transports four/five nodes with independent sibling profile', async () => {
  const { compileStaticGraph: compile } = await load('step-linked/static-esm-graph.mjs')
  const { linkedEnvelopeFormat, linkedEnvelopeBoundedRingCapability: ringCap,
    requiredLinkedEnvelopeCapability, lowerLinkedModuleEnvelope: lower, runLinkedModuleEnvelope: run } =
    await load('step-linked/linked-module-envelope.mjs')
  const plans = [4, 5].map((size) => {
    const dir = size === 4 ? 'four' : 'five'
    const src = Object.fromEntries(['c', 'watch', 'sibling', ...Array.from({ length: size }, (_, i) => 'm' + i)]
      .map((m) => ['./' + m + '.js', readFileSync(resolve(root, 'step-linked/ring-esm-fixtures', dir, m + '.js'), 'utf8')]))
    return lower(compile(src, './c.js', { asyncDag: 'ring-cycle', namespaces: true }))
  })
  const expected = plans.map((p) => run(p))
  assert.deepEqual(expected.map(({ status, trace }) => [status, trace.map(([, v]) => v)]),
    [['ok', [3, 2, 1, 0, 9, 8, 2, 8]], ['FixtureRejection', [4, 3, 2, 1, 0, 9]]])
  const published = []
  let requests = 0
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedEnvelopeFormat, ringCap] }
    run(version, plan) {
      assert.equal(requiredLinkedEnvelopeCapability(plan), version)
      const result = run(plan)
      published.push([result.status, result.trace])
      return result
    }
    sibling() { return 17 }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    requests++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/bounded-ring'))
    assert.deepEqual(await rpc.capabilities(), [linkedEnvelopeFormat, ringCap])
    await assert.rejects(async () => rpc.run(linkedEnvelopeFormat, plans[0]))
    const chord = copy(plans[0])
    chord.modules.find((m) => m.url === './m0.js').requests.push('./m2.js')
    await assert.rejects(async () => rpc.run(ringCap, chord), /closed simple ring/)
    assert.deepEqual(published, [])
    const before = requests
    assert.deepEqual(await Promise.all([rpc.run(ringCap, plans[0]), rpc.sibling(), rpc.run(ringCap, plans[1])]),
      [expected[0], 17, expected[1]])
    assert.equal(requests - before, 1)
    assert.deepEqual(published, expected.map(({ status, trace }) => [status, trace]))
  } finally { globalThis.fetch = saved }
})

test('canonical chord negotiation exposes a live cell only on successful evaluation', async () => {
  const { compileStaticGraph: compile } = await load('chord-linked/static-esm-graph.mjs')
  const { linkedChordFormat: capability, requiredLinkedEnvelopeCapability, lowerLinkedModuleEnvelope: lower,
    runLinkedModuleEnvelope: run, createLinkedModuleStepper: stepper, replayLinkedModulePrefix: replay, linkedReplayWitnessFormat } = await load('chord-linked/linked-module-envelope.mjs')
  const exportRead = { module: './c.js', export: 'latest', cell: './m3.js:val', type: 'number' }
  const profiles = [
    ['ok', 'ok', [3, 9, 8, 2, 1, 0, 2, 0]],
    ['reject', 'FixtureRejection', [3, 9]],
    ['tdz', 'ReferenceError', [9]],
  ]
  const plans = profiles.map(([dir]) => {
    const src = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) =>
      ['./' + m + '.js', readFileSync(resolve(root, 'chord-linked/ring-esm-fixtures/chord-' + dir, m + '.js'), 'utf8')]))
    src['./c.js'] += "export { val as latest } from './m3.js';"
    return lower(compile(src, './c.js', { asyncDag: 'chord-cycle', namespaces: true }))
  })
  let accepted = 0, requests = 0
  class Endpoint extends RpcTarget {
    capabilities() { return [capability] }
    verify(version, plan, witness) {
      assert.equal(requiredLinkedEnvelopeCapability(plan), version)
      return replay(plan, witness, { exportRead })
    }
    run(version, plan, ...extra) {
      assert.equal(extra.length, 0, 'full run does not accept replay state')
      assert.equal(requiredLinkedEnvelopeCapability(plan), version)
      assert.equal(version, capability)
      const result = run(plan, { exportRead })
      accepted++
      return result
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    requests++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/linked-chord'))
    assert.deepEqual(await rpc.capabilities(), [capability])
    await assert.rejects(async () => rpc.run('unsupported', plans[0]))
    await assert.rejects(async () => rpc.run(capability, { ...plans[0], format: 'unsupported' }))
    assert.equal(accepted, 0)
    const machine = stepper(plans[0], { exportRead })
    const first = machine.step()
    const second = machine.step()
    assert.equal(first.job.kind, 'start')
    assert.equal(second.job.kind, 'settle')
    const beforeCell = machine.snapshot().cells.find(({ id }) => id === exportRead.cell)
    assert.deepEqual(beforeCell.contents, { kind: 'number', value: 8 })
    assert.notDeepEqual(first.after.cells.find(({ id }) => id === exportRead.cell), beforeCell)
    const witness = { format: linkedReplayWitnessFormat, envelope: plans[0], prefix: [first] }
    const invalid = copy(witness)
    invalid.prefix[0].after.cells[0].contents = { kind: 'number', value: 999 }
    await assert.rejects(async () => rpc.verify(capability, plans[0], invalid), /prefix mismatch/)
    const inspected = await rpc.verify(capability, plans[0], copy(witness))
    assert.deepEqual(inspected.next, second)
    assert.equal(inspected.result, null)
    const complete = await rpc.verify(capability, plans[0], { ...witness, prefix: [first, second] })
    assert.deepEqual(complete.result, machine.result())
    await assert.rejects(async () => rpc.run(capability, plans[0], complete.snapshot), /does not accept replay state/)
    assert.equal(accepted, 0)
    const before = requests
    const actual = await Promise.all(plans.map((p) => rpc.run(capability, p)))
    assert.equal(requests - before, 1)
    assert.deepEqual(actual, plans.map((p) => run(p, { exportRead })))
    assert.deepEqual(actual.map(({ status, trace }) => [status, trace.map(([, value]) => value)]),
      profiles.map(([, status, values]) => [status, values]))
    assert.deepEqual(actual.map((r) => r.output), [{ ...exportRead, value: 8 }, undefined, undefined])
  } finally { globalThis.fetch = saved }
})

test('two serial chord settlements coexist with independently scoped labeled Function control', async () => {
  const { compileStaticGraph: compile } = await load('chord-linked/static-esm-graph.mjs')
  const { linkedChordFormat, linkedChordTwoAwaitFormat: two, requiredLinkedEnvelopeCapability,
    lowerLinkedModuleEnvelope: lower, runLinkedModuleEnvelope: run, createLinkedModuleStepper: stepper } =
    await load('chord-linked/linked-module-envelope.mjs')
  const { linkedChordParallelFormat: parallel, requiredLinkedEnvelopeCapability: checkParallel,
    lowerLinkedModuleEnvelope: lowerParallel, createLinkedModuleStepper: parallelStepper,
    replayLinkedModulePrefix: replayParallel, linkedReplayWitnessFormat, describeLinkedChordCapability: describe,
    runLinkedChordDispatch: dispatch, describeLinkedModuleCapability: describeCommon,
    runLinkedModuleDispatch: dispatchCommon, runLinkedModuleEnvelope: runCommon } = await load('parallel-linked/linked-module-envelope.mjs')
  const { compileStaticGraph: compileParallel } = await load('parallel-linked/static-esm-graph.mjs')
  const parallelPlans = ['parallel-ok', 'parallel-reject', 'parallel-right-reject'].map((dir) => {
    const src = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) =>
      ['./' + m + '.js', readFileSync(resolve(root, 'parallel-linked/ring-esm-fixtures', dir, m + '.js'), 'utf8')]))
    return lowerParallel(compileParallel(src, './c.js', { asyncDag: 'parallel-chord-cycle', namespaces: true }))
  })
  const { lowerPause } = await load('stepped-function/portable-pause.mjs')
  const { startSteppedPauseFunction: start, resumeSteppedPauseFunction: resume } =
    await load('stepped-function/portable-step-state.mjs')
  const { emitTypeScriptModuleArtifact } = await load('typed-helper/portable-ts.mjs')
  const typedFixture = {
  './state.ts': 'export {};',
  './types.ts': 'export type Scalar = number; export type Label = "argument" | "helper";',
  './entry.ts': `
    import type { Scalar, Label } from "./types.js";
    declare function pause(label: Label): Promise<Scalar>;
    declare function observe(value: Scalar): void;
    export async function run(cell: Scalar): Promise<Scalar> {
      const helper = async (a: Scalar, b: Scalar): Promise<Scalar> => {
        observe(a);
        observe(b);
        cell = cell + a + await pause("helper");
        return b + cell;
      };
      try {
        return 20 + await helper(cell = cell + await pause("argument"), cell = cell * 2);
      } finally {
        observe(cell);
      }
    }`,
}
  const emitted = copy(emitTypeScriptModuleArtifact(typedFixture).moduleArtifact)
  const typed = lowerPause(emitted.javascript[emitted.entry], { functionPort: true })
  const { compileStaticGraph: compileTwoChord } = await load('two-chord/static-esm-graph.mjs')
  const { linkedFigureEightFormat, linkedTwoChordFormat, lowerLinkedModuleEnvelope: lowerTwoChord,
    requiredLinkedEnvelopeCapability: checkTwoChord, createLinkedModuleStepper: stepTwoChord } =
    await load('two-chord/linked-module-envelope.mjs')
  const twoChordPlans = ['twochord-ok', 'twochord-reject'].map((dir) => {
    const src = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) =>
      ['./' + m + '.js', readFileSync(resolve(root, 'two-chord/ring-esm-fixtures', dir, m + '.js'), 'utf8')]))
    return lowerTwoChord(compileTwoChord(src, './c.js', { asyncDag: 'two-chord-cycle', namespaces: true }))
  })
  const eight = ['eight-ok', 'eight-reject', 'eight-tdz'].map((dir) => {
    const src = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) =>
      ['./' + m + '.js', readFileSync(resolve(root, 'two-chord/ring-esm-fixtures', dir, m + '.js'), 'utf8')]))
    return lowerTwoChord(compileTwoChord(src, './c.js', { asyncDag: 'figure-eight-cycle', namespaces: true }))
  })
  const exportRead = { module: './c.js', export: 'latest', cell: './m1.js:val', type: 'number' }
  const defaults = ['', 'null'].map((args) => lowerPause(
    "export async function run(cell){const helper = async (a = 7) => { observe(a); return await pause('body'); };return await helper(" + args + ");}", {functionPort:true}))
  const failsDefault = lowerPause("export async function run(cell){const helper = async (a = (() => { throw 13; })(), b) => { observe(999); return cell; };try { return await helper(undefined, cell = await pause('argument')); } finally { observe(cell); }}", {functionPort:true})
  const badBitmap = copy(failsDefault)
  badBitmap.instructions.find(([op]) => op === 'callHelper')[2] = 1
  const source = "export async function run(cell){try{outer:while(cell < 5){ inner:while(true){ cell = cell + 1; await pause('nested'); if(cell < 2){continue outer;} if(cell < 3){break;} break outer; } observe(cell); } return cell;}finally{observe(cell + 10);}}"
  const fn = lowerPause(source, { functionPort: true })
  const wrong = copy(fn)
  wrong.instructions.find(([op,, label]) => op === 'loopBreak' && label === 'outer')[2] = 'inner'
  const plans = ['two-both', 'two-early', 'two-late'].map((dir) => {
    const src = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) =>
      ['./' + m + '.js', readFileSync(resolve(root, 'chord-linked/ring-esm-fixtures', dir, m + '.js'), 'utf8')]))
    return lower(compile(src, './c.js', { asyncDag: 'chord-cycle', namespaces: true }))
  })
  const tape = []
  let requests = 0
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedChordFormat, two, parallel, linkedTwoChordFormat, linkedFigureEightFormat] }
    runDefault(plan) {
      const first = start(plan, 0)
      const result = resume(plan, copy(first.checkpoint), {kind:'resolve', step:first.step, value:first.label === 'body' ? 9 : 5})
      tape.push(['default', result.observations])
      return result
    }
    runEight(version, plan) {
      assert.equal(version, linkedFigureEightFormat)
      assert.equal(checkTwoChord(plan), version)
      const machine = stepTwoChord(plan, {exportRead})
      const initial = machine.step()
      machine.step()
      assert.equal(machine.step(), null)
      const result = machine.result()
      tape.push(['eight', result.trace])
      return { gate: initial.after.records.find(({id}) => id === './watch.js').phase, result }
    }
    runTwoChord(version, plan) {
      assert.equal(version, linkedTwoChordFormat)
      assert.equal(checkTwoChord(plan), version)
      const machine = stepTwoChord(plan)
      const initial = machine.step()
      const settled = machine.step()
      assert.equal(machine.step(), null)
      const result = machine.result()
      tape.push(['two-chord', result.trace])
      return { initial, settled, result }
    }
    runTyped(plan, rejectArgument) {
      const caller = start(plan, 2)
      const next = resume(plan, copy(caller.checkpoint),
        { kind: rejectArgument ? 'reject' : 'resolve', step: caller.step, value: rejectArgument ? 'halt' : 3 })
      const result = rejectArgument ? next : resume(plan, copy(next.checkpoint),
        { kind: 'resolve', step: next.step, value: 4 })
      tape.push(['typed', result.observations])
      return { caller: caller.label, callee: next.label ?? null, parameters: next.checkpoint?.frame.parameters ?? null, result }
    }
    verifyParallel(plan, witness) {
      assert.equal(checkParallel(plan), parallel)
      return replayParallel(plan, witness)
    }
    common(request) {
      const result = dispatchCommon(request)
      tape.push(['common', result.trace])
      return result
    }
    matrix(request) {
      const result = dispatch(request)
      tape.push(['matrix', result.trace])
      return result
    }
    runParallel(version, plan) {
      assert.equal(version, parallel)
      assert.equal(checkParallel(plan), parallel)
      const machine = parallelStepper(plan), jobs = []
      for (let step = machine.step(); step; step = machine.step()) jobs.push(step)
      const result = machine.result()
      tape.push(['parallel', result.trace])
      return { jobs, result }
    }
    run(version, plan) {
      assert.equal(requiredLinkedEnvelopeCapability(plan), version)
      const machine = stepper(plan)
      const urls = []
      for (let step = machine.step(); step; step = machine.step()) urls.push(step.job.url)
      const result = machine.result()
      tape.push(['module', result.trace])
      return { urls, result }
    }
    runLabels(plan) {
      let state = start(plan, 0)
      const labels = [], steps = []
      while (state.kind === 'pause' && steps.length < 3) {
        labels.push(state.label)
        steps.push(state.step)
        state = resume(plan, copy(state.checkpoint), { kind: 'resolve', step: state.step, value: 0 })
      }
      assert.equal(state.result.kind, 'return')
      tape.push(['function', state.observations])
      return { state, labels, uniqueSteps: new Set(steps).size }
    }
    sibling() { return 17 }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    requests++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/serial-chord-and-labels'))
    assert.deepEqual(await rpc.capabilities(), [linkedChordFormat, two, parallel, linkedTwoChordFormat, linkedFigureEightFormat])
    await assert.rejects(async () => rpc.run(linkedChordFormat, plans[0]))
    const dir = 'chord-ok'
    const olderSource = Object.fromEntries(['c', 'watch', 'sibling', 'm0', 'm1', 'm2', 'm3'].map((m) =>
      ['./' + m + '.js', readFileSync(resolve(root, 'chord-linked/ring-esm-fixtures', dir, m + '.js'), 'utf8')]))
    const older = lower(compile(olderSource, './c.js', { asyncDag: 'chord-cycle', namespaces: true }))
    await assert.rejects(async () => rpc.run(two, older))
    const [bad, unaffected] = await Promise.allSettled([rpc.runLabels(wrong), rpc.sibling()])
    assert.equal(unaffected.value, 17)
    assert.equal(bad.status, 'rejected')
    assert.match(bad.reason.message, /Outside/)
    assert.deepEqual(tape, [])
    await assert.rejects(async () => rpc.runParallel(two, parallelPlans[0]))
    await assert.rejects(async () => rpc.runParallel(parallel, { ...parallelPlans[0], format: two }))
    const parallelReference = parallelStepper(parallelPlans[0])
    const first = parallelReference.step()
    const badOwnership = copy(first)
    const owner = badOwnership.after.records.find(({ id }) => id === './m0.js')
    assert.equal(owner.pending, 2)
    owner.pending = 1
    await assert.rejects(async () => rpc.verifyParallel(parallelPlans[0],
      { format: linkedReplayWitnessFormat, envelope: parallelPlans[0], prefix: [badOwnership] }), /prefix mismatch/)
    const bundleSource = Object.fromEntries(['entry.mjs','target.mjs','slow.mjs','side.js','unused.mjs'].map((name) =>
      ['./' + name, readFileSync(resolve(root, 'parallel-linked/deferred-await-fixtures/own', name), 'utf8')]))
    const bundle = lowerParallel(compileParallel(bundleSource, './entry.mjs', { dynamic:'queued' }))
    const common = [bundle, parallelPlans[0]].map((envelope) => ({ envelope, descriptor: describeCommon(envelope) }))
    assert.deepEqual(common.map(({descriptor}) => descriptor.family), ['bundle-import','chord-scc'])
    await assert.rejects(async () => rpc.common({ ...common[0], descriptor: common[1].descriptor }), /descriptor mismatch/)
    const request = { envelope: parallelPlans[0], descriptor: describe(parallelPlans[0]) }
    assert.deepEqual([request.descriptor.width, request.descriptor.awaits, request.descriptor.topology, request.descriptor.reactions],
      [4, 2, 'parallel-dfs-branches', 'split'])
    await assert.rejects(async () => rpc.matrix({ ...request, descriptor: { ...request.descriptor, reactions: 'combined' } }),
      /descriptor mismatch/)
    assert.deepEqual(tape, [])
    await assert.rejects(async () => rpc.runDefault(badBitmap), /Outside/)
    await assert.rejects(async () => rpc.runEight(linkedTwoChordFormat, eight[0]))
    assert.deepEqual(tape, [])
    const before = requests
    const [success, labels, early, late, sibling, matrixResult, bundleResult, commonChordResult, twoOk, twoReject, typedOk, typedReject,
      eightOk, eightReject, eightTdz, omitted, nullArg, throwDefault, ...parallelRuns] = await Promise.all([
      rpc.run(two, plans[0]), rpc.runLabels(fn), rpc.run(two, plans[1]), rpc.run(two, plans[2]), rpc.sibling(),
      rpc.matrix(request), ...common.map((r) => rpc.common(r)),
      ...twoChordPlans.map((p) => rpc.runTwoChord(linkedTwoChordFormat, p)), rpc.runTyped(typed, false), rpc.runTyped(typed, true),
      ...eight.map((p) => rpc.runEight(linkedFigureEightFormat, p)), ...[...defaults, failsDefault].map((p) => rpc.runDefault(p)),
      ...parallelPlans.map((p) => rpc.runParallel(parallel, p)),
    ])
    assert.equal(requests - before, 1)
    assert.equal(sibling, 17)
    assert.deepEqual(labels, { state: { result: { kind: 'return', value: 3 }, observations: [2, 13] },
      labels: ['nested', 'nested', 'nested'], uniqueSteps: 3 })
    assert.deepEqual([success, early, late].map(({ urls, result }) =>
      [urls, result.status, result.trace.map(([, value]) => value)]), [
      [['./c.js', './m3.js', './m0.js'], 'ok', [3, 9, 8, 2, 1, 0, 7, 2, 7]],
      [['./c.js', './m3.js'], 'FixtureRejection', [3, 9]],
      [['./c.js', './m3.js', './m0.js'], 'FixtureRejection', [3, 9, 8, 2, 1, 0]],
    ])
    assert.deepEqual([success, early, late].map((r) => r.result), plans.map((p) => run(p)))
    assert.deepEqual(parallelRuns.map(({ result }) => [result.status, result.trace.map(([, n]) => n)]), [
      ['ok', [2, 3, 9, 6, 8, 1, 0, 6, 0]],
      ['FixtureRejection', [2, 3, 9, 8]],
      ['FixtureRejection', [2, 3, 9, 6, 1]],
    ])
    for (const {jobs} of parallelRuns) assert.deepEqual(jobs.map(({ job }) => [job.kind, job.url]), [
      ['start','./c.js'], ['resume','./m2.js'], ['resume','./m3.js'], ['settle','./m2.js'], ['settle','./m3.js'],
    ])
    assert.deepEqual([twoOk, twoReject].map(({ result }) => [result.status, result.trace.map(([,n]) => n)]),
      [['ok', [3,9,8,2,8,1,0,2,0]], ['FixtureRejection', [3,9]]])
    for (const {initial} of [twoOk, twoReject]) {
      assert.equal(initial.after.records.find(({ id }) => id === './m1.js').pending, 2)
      for (const dependency of ['./m3.js','./m2.js'])
        assert(initial.transitions.some(([tag, child, parent]) => tag === 'parent' && child === dependency && parent === './m1.js'))
    }
    assert.deepEqual(twoOk.settled.transitions.filter(([tag]) => tag === 'release').map(([,id]) => id),
      ['./m2.js','./m1.js','./m0.js','./watch.js','./c.js'])
    assert.deepEqual(twoReject.settled.transitions.filter(([tag]) => tag === 'release'), [])
    assert.deepEqual(typedOk, { caller:'argument', callee:'helper', parameters:[5,10],
      result:{result:{kind:'return',value:49},observations:[5,10,19]} })
    assert.deepEqual(typedReject, { caller:'argument', callee:null, parameters:null,
      result:{result:{kind:'throw',value:'halt'},observations:[2]} })
    assert.deepEqual([eightOk, eightReject, eightTdz].map(({gate,result}) =>
      [gate,result.status,result.trace.map(([,n])=>n),result.output?.value]), [
      ['async','ok',[1,3,3,2,9,8,8,2,2,0],8],
      ['async','FixtureRejection',[1,3,3,2,9],undefined],
      ['async','ReferenceError',[1,3,3,2,9],undefined],
    ])
    const nativeDefault = (a = 7) => ({result:{kind:'return',value:9},observations:[a]})
    assert.deepEqual([omitted,nullArg], [nativeDefault(),nativeDefault(null)])
    const nativeTape = []
    let cell = 0
    const nativeThrow = async () => {
      const helper = async (a = (() => { throw 13 })(), b) => { nativeTape.push(999); return cell }
      try { return await helper(undefined, cell = await Promise.resolve(5)) } finally { nativeTape.push(cell) }
    }
    await assert.rejects(nativeThrow, (x) => x === 13)
    assert.deepEqual(throwDefault, {result:{kind:'throw',value:13},observations:nativeTape})
    assert.deepEqual(matrixResult, parallelRuns[0].result)
    assert.deepEqual(commonChordResult, matrixResult)
    assert.deepEqual(bundleResult, runCommon(bundle))
    assert.equal(bundleResult.status, 'ok')
    assert.deepEqual(tape, [['module', success.result.trace], ['function', [2, 13]],
      ['module', early.result.trace], ['module', late.result.trace], ['matrix', matrixResult.trace], ['common', bundleResult.trace], ['common', commonChordResult.trace], ['two-chord', twoOk.result.trace], ['two-chord', twoReject.result.trace],
      ['typed', [5,10,19]], ['typed', [2]], ...[eightOk,eightReject,eightTdz].map(({result})=>['eight',result.trace]),
      ['default',[7]], ['default',[null]], ['default',[5]], ...parallelRuns.map(({ result }) => ['parallel', result.trace])])
  } finally { globalThis.fetch = saved }
})

test('structural closed SCC dispatcher admits held-out rosettes and retains legacy ring reader', async () => {
  const { execFileSync } = await import('node:child_process')
  const { compileStaticGraph: compile } = await load('two-chord/static-esm-graph.mjs')
  const { describeLinkedModuleCapability: describe, runLinkedModuleDispatch: dispatch,
    linkedStructuralSccFormat, linkedStructuralTwoAwaitFormat, linkedStructuralSequentialAwaitFormat, linkedStructuralTwoAwaitUnifiedFormat, linkedEnvelopeBoundedRingCapability,
    createLinkedModuleStepper: stepper, lowerLinkedModuleEnvelope: lower } =
    await load('two-chord/linked-module-envelope.mjs')
  const entry = './c.js'
  const fixture = (name, asyncDag) => lower(compile(Object.fromEntries(
    ['c','watch','sibling','m0','m1','m2','m3'].map((m) =>
      ['./'+m+'.js',readFileSync(resolve(root,'two-chord/ring-esm-fixtures',name,m+'.js'),'utf8')])),
    entry, {asyncDag,namespaces:true}))
  const names = ['rosette-ok','rosette-reject','four','four','rosette-two-parallel','rosette-two-reject','rosette-two-serial','rosette-sequential','rosette-sequential-reject']
  const plans = names.map((name,i)=>fixture(name,i===3?'ring-cycle':'closed-scc'))
  const requests = plans.map((envelope)=>({envelope,descriptor:describe(envelope)}))
  assert.deepEqual(requests.map((r)=>r.descriptor.capability),
    [linkedStructuralSccFormat,linkedStructuralSccFormat,linkedStructuralSccFormat,linkedEnvelopeBoundedRingCapability,
      ...Array(5).fill(linkedStructuralTwoAwaitUnifiedFormat)])
  assert.equal(requests[0].descriptor.awaits, 1)
  const { lowerPause } = await load('stepped-function/portable-pause.mjs')
  const { startSteppedPauseFunction: start, resumeSteppedPauseFunction: resume } = await load('stepped-function/portable-step-state.mjs')
  const fn = lowerPause("export async function run(cell){const helper = async (a = cell, b = a) => { observe(a); observe(b); observe(cell); return await pause('body'); };return await helper(undefined, cell = cell + 3);}", {functionPort:true})
  const expr = lowerPause("export async function run(cell){const helper = async (a = (cell < 2 ? cell + 3 : b + 1), b = a * 2) => {observe(b); return await pause('body');}; try {return await helper();} catch {observe(cell); return 51;} finally {observe(12);} }", {functionPort:true})
  const malformedExpr = copy(expr)
  malformedExpr.helper[0][3][3][2][1] = 2
  const port = { module:'./c.js', export:'latest', cell:'./m1.js:val', type:'number' }
  const restSource = "export async function run(cell){const helper = async (a = 9, ...r) => {observe(a); observe(r[0]); observe(r.length); return r[1] + await pause('rest');}; try {return await helper(undefined, cell = cell + 1, cell = cell * 2) + await helper(null, cell = cell + 1, cell = cell * 2);} finally {observe(cell);} }"
  const rest = lowerPause(restSource,{functionPort:true})
  const forgedRest=copy(rest)
  forgedRest.instructions.find(([op])=>op==='callHelper')[3]=4
  const presence = ['', 'undefined, null','null'].map((actual) => lowerPause(
    "export async function run(cell){const helper = async (...r) => {observe(r.length); observe(0 in r); observe(1 in r); observe(r[0] === undefined); observe(r[1] === undefined); return await pause('body');}; return await helper(" + actual + ");}", {functionPort:true}))
  const replies = (ok) => [{owner:'./m2.js',fulfilled:true},{owner:'./m1.js',fulfilled:ok}]
  const sequentialReplies = (ok) => [{owner:'./m1.js', occurrence:1, fulfilled:true},{owner:'./m1.js',occurrence:2,fulfilled:ok}]
  const spread = lowerPause("export async function run(cell){const helper = async (a = 9, ...r) => {observe(a); observe(r[0] === undefined); observe(0 in r); observe(r[1]); observe(r[2]); return r.length + await pause('body');}; return await helper(cell = await pause('first'), ...[undefined, cell = cell + await pause('spread')], cell = cell * 2);}", {functionPort:true})
  const published = []
  class Endpoint extends RpcTarget {
    capabilities() { return [linkedStructuralSccFormat,linkedStructuralTwoAwaitFormat,linkedStructuralSequentialAwaitFormat,linkedStructuralTwoAwaitUnifiedFormat,linkedEnvelopeBoundedRingCapability] }
    defaults(plan) {
      const first = start(plan, 4)
      const result = resume(plan, copy(first.checkpoint), {kind:'resolve',step:first.step,value:15})
      published.push(['default',result])
      return { parameters:first.checkpoint.frame.parameters,result }
    }
    presence(plan) {
      const first = start(plan, 0)
      const result = resume(plan,copy(first.checkpoint),{kind:'resolve',step:first.step,value:6})
      published.push(['presence',result])
      return {rest:first.checkpoint.frame.rest,result}
    }
    spread(plan, rejects) {
      let state=start(plan,0), labels=[], rest
      for (const value of [2,3,4]) {
        if(state.kind!=='pause') break
        labels.push(state.label)
        if(state.label==='body') rest=state.checkpoint.frame.rest
        else assert.equal(state.checkpoint.caller,null)
        const reject=rejects&&state.label==='spread'
        state=resume(plan,copy(state.checkpoint),{kind:reject?'reject':'resolve',step:state.step,value:reject?'stop':value})
      }
      published.push(['spread',state])
      return {labels,rest:rest??null,state}
    }
    fixtureReplies(request, script) {
      const options = {fixtureReplies:script}
      const machine = stepper(request.envelope,options), jobs=[]
      for(let job=machine.step();job;job=machine.step()) jobs.push(job)
      const result = machine.result()
      assert.deepEqual(result,dispatch(request,options))
      published.push(['fixture-replies',result.status,result.trace])
      return {jobs,result}
    }
    rest(plan, request) {
      const input = dispatch(request,{exportRead:port}).output.value
      let state=start(plan,input)
      const arrays=[]
      for(let i=0;i<2;i++) {
        assert.equal(state.label,'rest')
        arrays.push(state.checkpoint.frame.rest)
        state=resume(plan,copy(state.checkpoint),{kind:'resolve',step:state.step,value:5})
      }
      published.push(['rest',state])
      return {arrays,state}
    }
    expression(plan, input) {
      const first = start(plan, input)
      const result = first.kind === 'pause' ?
        resume(plan, copy(first.checkpoint), {kind:'resolve',step:first.step,value:7}) : first
      published.push(['expression',result])
      return { paused:first.kind === 'pause',result }
    }
    sequential(request) {
      assert.equal(request.descriptor.capability,linkedStructuralTwoAwaitUnifiedFormat)
      assert.equal(request.descriptor.awaitPlan.resuspends,true)
      const result = dispatch(request, {exportRead:port})
      const machine=stepper(request.envelope,{exportRead:port}), jobs=[]
      for (let job=machine.step();job;job=machine.step()) jobs.push(job)
      assert.deepEqual(machine.result(),result)
      published.push([request.descriptor.capability,result.status,result.trace])
      return {jobs,result}
    }
    jobs(request) {
      assert.equal(request.descriptor.capability, linkedStructuralTwoAwaitUnifiedFormat)
      assert.equal(request.descriptor.awaitPlan.resuspends,false)
      const result = dispatch(request)
      const machine = stepper(request.envelope), order = []
      for (let job=machine.step(); job; job=machine.step()) order.push(job.job.kind+':'+job.job.url.slice(2,-3))
      assert.deepEqual(machine.result(), result)
      published.push([request.descriptor.capability,result.status,result.trace])
      return {order,result}
    }
    run(request) {
      const result = dispatch(request)
      published.push([request.descriptor.capability, result.status, result.trace])
      return result
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => newHttpBatchRpcResponse(new Request(url, init), endpoint)
  try {
    const rpc = RPC(http('https://fixture.invalid/structural-scc'))
    assert.deepEqual(await rpc.capabilities(), [linkedStructuralSccFormat,linkedStructuralTwoAwaitFormat,linkedStructuralSequentialAwaitFormat,linkedStructuralTwoAwaitUnifiedFormat,linkedEnvelopeBoundedRingCapability])
    const budget = copy(requests[0])
    budget.envelope.modules.find((m)=>m.url==='./m1.js').requests.push('./m2.js')
    budget.envelope.modules.find((m)=>m.url==='./m2.js').requests.push('./m3.js')
    await assert.rejects(async()=>rpc.run(budget),/internal edge budget exceeded/)
    const second = copy(requests[0])
    second.envelope.modules.find((m)=>m.url==='./m2.js').steps.push(['pause',1])
    await assert.rejects(async()=>rpc.run(second),/await profile mismatch/)
    await assert.rejects(async()=>rpc.run({...requests[0],descriptor:requests[3].descriptor}),/descriptor mismatch/)
    assert.deepEqual(published,[])
    const sameBody = copy(requests[4])
    sameBody.envelope.modules.find((m)=>m.url==='./m2.js').steps =
      sameBody.envelope.modules.find((m)=>m.url==='./m2.js').steps.filter(([op])=>op!=='pause')
    sameBody.envelope.modules.find((m)=>m.url==='./m1.js').steps.push(['pause',1])
    await assert.rejects(async()=>rpc.jobs(sameBody),/descriptor mismatch/)
    await assert.rejects(async()=>rpc.run({...requests[4],envelope:{...requests[4].envelope,format:linkedStructuralSccFormat}}),/await profile mismatch/)
    assert.deepEqual(published,[])
    await assert.rejects(async()=>rpc.expression(malformedExpr,1),/Outside/)
    await assert.rejects(async()=>rpc.sequential({...requests[7],descriptor:requests[4].descriptor}))
    for (const [index, change] of [
      [4, (p)=>{p.owners[0].module='./m3.js'}],
      [6, (p)=>{p.initiallyReady.push('./m2.js')}],
      [7, (p)=>{p.resuspends=false}],
    ]) {
      const request=copy(requests[index])
      change(request.descriptor.awaitPlan)
      await assert.rejects(async()=>rpc.run(request),/descriptor mismatch/)
    }
    await assert.rejects(async()=>rpc.rest(forgedRest,requests[7]),/Outside/)
    for(const script of [[replies(true)[0],replies(true)[0]],[{owner:'./watch.js',fulfilled:true},replies(true)[1]]])
      await assert.rejects(async()=>rpc.fixtureReplies(requests[4],script),/Invalid fixture reply (?:occurrence )?sequence/)
    const stale = sequentialReplies(true)
    stale[1].occurrence=1
    await assert.rejects(async()=>rpc.fixtureReplies(requests[7],stale),/occurrence sequence/)
    assert.deepEqual(published,[])
    const all=await Promise.all([...requests.slice(0,4).map((r)=>rpc.run(r)),
      ...requests.slice(4,7).map((r)=>rpc.jobs(r)), ...requests.slice(7).map((r)=>rpc.sequential(r)),
      rpc.defaults(fn), rpc.expression(expr,1), rpc.expression(expr,2), rpc.rest(rest,requests[7]),
      ...[true,false].map((ok)=>rpc.fixtureReplies(requests[4],replies(ok))), ...presence.map((p)=>rpc.presence(p)),
      ...[true,false].map((ok)=>rpc.fixtureReplies(requests[7],sequentialReplies(ok))),
      ...[false,true].map((bad)=>rpc.spread(spread,bad))])
    const orders = all.slice(4,7).map((r)=>r.order)
    const parallel = ['start:c','resume:m1','resume:m2','settle:m1','settle:m2']
    assert.deepEqual(orders,[parallel,parallel,['start:c','resume:m1','settle:m1','resume:m2','settle:m2']])
    let cell = 4
    const observations = []
    const helper = async (a=cell,b=a) => { observations.push(a,b,cell); return 15 }
    const expected = await helper(undefined, cell = cell+3)
    assert.deepEqual(all[9],{parameters:[7,7],result:{result:{kind:'return',value:expected},observations}})
    for (const [i,{jobs,result}] of all.slice(7,9).entries()) {
      assert.deepEqual(jobs.map(({job})=>job.kind),['start','resume','resume','settle'])
      assert.equal(jobs.flatMap(({signals})=>signals).filter(({kind,cell})=>kind==='init'&&cell===port.cell).length,1)
      for (const step of jobs.slice(0,3)) {
        assert.equal(step.after.records.find(({id})=>id==='./m0.js').pending,1)
        assert.equal(step.transitions.filter(([tag,id])=>tag==='release'&&id==='./m0.js').length,0)
      }
      assert.equal(jobs[3].transitions.filter(([tag,id])=>tag==='release'&&id==='./m0.js').length,i===0?1:0)
      assert.deepEqual(result.output,i===0?{...port,value:10}:undefined)
    }
    for (const [i,input] of [1,2].entries()) {
      const observations=[]
      let paused=false
      const helper=async(a=(input<2?input+3:b+1),b=a*2)=>{observations.push(b);paused=true;return 7}
      const native=async()=>{try{return await helper()}catch(error){
        assert.equal(error.name,'ReferenceError');observations.push(input);return 51
      }finally{observations.push(12)}}
      assert.deepEqual(all[10+i],{paused: input===1,
        result:{result:{kind:'return',value:await native()},observations}})
      assert.equal(paused,input===1)
    }
    const nativeRestTape=[]
    let captured=10
    const nativeRest=async(a=9,...r)=>{nativeRestTape.push(a,r[0],r.length);return r[1]+await Promise.resolve(5)}
    const result=(await nativeRest(undefined,captured=captured+1,captured=captured*2))+
      (await nativeRest(null,captured=captured+1,captured=captured*2))
    nativeRestTape.push(captured)
    assert.deepEqual(all[12],{arrays:[[11,22],[23,46]],state:{result:{kind:'return',value:result},observations:nativeRestTape}})
    for (const [i,{jobs,result}] of all.slice(13,15).entries()) {
      assert.deepEqual(jobs.map(({job})=>[job.kind,job.url]),
        [['start','./c.js'],['resume','./m2.js'],['settle','./m2.js'],['resume','./m1.js'],['settle','./m1.js']])
      assert.equal(jobs[2].after.records.find(({id})=>id==='./m0.js').pending,1)
      assert.equal(jobs[2].after.records.find(({id})=>id==='./watch.js').phase,'async')
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/manual-replies.mjs'), i===0?'reverse':'reverse-reject'],{
        timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH},
      }))
      assert.deepEqual({status:result.status,observed:result.trace.map(([,n])=>n)},native)
    }
    for(const [i,values] of [[],[undefined,null],[null]].entries()) {
      const native=(...r)=>[r.length,0 in r,1 in r,r[0]===undefined,r[1]===undefined]
      assert.deepEqual(all[15+i],{rest:values.map((v)=>v===undefined?{kind:'portable-rest-undefined'}:v),
        result:{result:{kind:'return',value:6},observations:native(...values)}})
    }
    for(const [i,{jobs,result}] of all.slice(18,20).entries()) {
      assert.deepEqual(jobs.map(({job})=>[job.kind,job.occurrence]),[['start',undefined],['resume',1],['resume',2],['settle',undefined]])
      assert.equal(jobs[1].after.queue[0].occurrence,2)
      const observed=({signals})=>signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/manual-sequential-replies.mjs'),i===0?'success':'reject'],{
        timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH},
      }))
      assert.deepEqual({status:result.status,observed:result.trace.map(([,n])=>n),
        firstPending:observed(jobs[0]),secondPending:[...observed(jobs[0]),...observed(jobs[1])]},native)
    }
    for(const [i,bad] of [false,true].entries()) {
      let cell=0
      const labels=[], observations=[]
      const pause=async(label)=>{labels.push(label);if(bad&&label==='spread')throw 'stop';return [2,3,4][labels.length-1]}
      const helper=async(a,...r)=>{observations.push(a,r[0]===undefined,0 in r,r[1],r[2]);return r.length+await pause('body')}
      const native=async()=>await helper(cell=await pause('first'),...[undefined,cell=cell+await pause('spread')],cell=cell*2)
      const result=await native().then(value=>({kind:'return',value}),value=>({kind:'throw',value}))
      assert.deepEqual(all[20+i],{labels,rest:bad?null:[{kind:'portable-rest-undefined'},5,10],state:{result,observations}})
    }
    const results = [...all.slice(0,4),...all.slice(4,9).map((r)=>r.result)]
    assert.deepEqual(results[2],results[3])
    for (const [i,{status,trace}] of results.entries()) {
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native.mjs'), names[i]],{
        timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH},
      }))
      assert.deepEqual({status,observed:trace.map(([,n])=>n)},native)
    }
    assert.deepEqual(published,[...results.map(({status,trace},i)=>[requests[i].descriptor.capability,status,trace]),
      ['default',all[9].result],['expression',all[10].result],['expression',all[11].result],['rest',all[12].state],
      ...all.slice(13,15).map(({result})=>['fixture-replies',result.status,result.trace]),
      ...all.slice(15,18).map(({result})=>['presence',result]),
      ...all.slice(18,20).map(({result})=>['fixture-replies',result.status,result.trace]),
      ...all.slice(20).map(({state})=>['spread',state])])
  } finally { globalThis.fetch = saved }
})

test('owned intrinsic Promise reactions share a batch but cannot be settled by host replies', async () => {
  const { execFileSync } = await import('node:child_process')
  const { compileStaticGraph: compile } = await load('two-chord/static-esm-graph.mjs')
  const { describeLinkedModuleCapability: describe, linkedIntrinsicPromiseFormat: moduleCap, linkedIntrinsicThenFormat: thenCap, linkedIntrinsicBranchFormat: branchCap, linkedIntrinsicChainFormat: chainCap, linkedBoundedChainFormat: boundedCap, linkedAdoptingChainFormat: adoptCap, linkedAdoptingOutcomeFormat: outcomeCap,
    replayLinkedModulePrefix: replay, linkedReplayWitnessFormat,
    createLinkedModuleStepper: moduleStepper, lowerLinkedModuleEnvelope: lowerModule } =
    await load('two-chord/linked-module-envelope.mjs')
  const { lowerPause } = await load('stepped-function/portable-pause.mjs')
  const { startExplicitState: start, stepExplicitState: step } = await load('stepped-function/portable-step-state.mjs')
  const functionCap = 'fixture-function-settled-await/1'
  const port = {module:'./c.js',export:'latest',cell:'./m1.js:val',type:'number'}
  const names=['promise-ok','promise-reject','then-ok','then-reject','branch-fulfill','branch-recover','branch-throw','chain-recover','chain-reject','chain-three','adopt-ok','adopt-control','adopt-reject','direct-throw']
  const modules = names.map((dir)=>lowerModule(compile(Object.fromEntries(
    ['c','watch','sibling','m0','m1','m2','m3'].map((m)=>['./'+m+'.js',
      readFileSync(resolve(root,'two-chord/ring-esm-fixtures',dir,m+'.js'),'utf8')])),
    './c.js',{asyncDag:dir==='adopt-reject'?'intrinsic-adoption-outcome-scc':dir==='adopt-ok'?'intrinsic-adoption-scc':['chain-three','adopt-control','direct-throw'].includes(dir)?'intrinsic-bounded-chain-scc':dir.startsWith('chain')?'intrinsic-chain-scc':dir.startsWith('branch')?'intrinsic-branch-scc':dir.startsWith('then')?'intrinsic-then-scc':'intrinsic-promise-scc',namespaces:true})))
  const opts = {functionPort:true,settledAwait:true}
  const fn = lowerPause("export async function run(cell){try{observe(cell); false && await Promise.reject(99); cell = cell + await Promise.resolve(2); observe(cell); return await Promise.reject(8);}catch{observe(cell + 10); return cell;}finally{observe(await pause('cleanup')); observe(cell + await Promise.resolve(1));}}", opts)
  const thenFn=lowerPause("export async function run(cell){try{ cell = await Promise.resolve(cell + await pause('input')).then(x => x + 2); observe(cell); return await Promise.reject(8).then(x => x + 4); } catch { observe(cell + 10); return cell; } finally { observe(await Promise.resolve(1).then(x => x + 5)); }}",opts)
  const catchFn=lowerPause("export async function run(cell){try{return await Promise.reject(5).catch(x => x + 1);}finally{observe(await pause('cleanup'));}}",opts)
  const throwFn=lowerPause("export async function run(cell){try{return await Promise.resolve(3).then(x => {throw 6;}, x => x + 7);}finally{observe(await pause('cleanup'));}}",opts)
  const dormant = copy(throwFn)
  dormant.instructions.find(([op])=>op==='awaitThenSettled')[3].op='external'
  const dormantModule=copy(modules[4])
  dormantModule.modules.find(({url})=>url==='./m1.js').steps.find(([op])=>op==='promise-branch-await')[4]=['call',1]
  const chainFn=lowerPause("export async function run(cell){try {cell = await Promise.resolve(await pause('input')).then(x => {throw x;}).catch(x => x + 2); observe(cell); return cell === 7;} finally {observe(await pause('cleanup'));}}",opts)
  const threeFn=lowerPause("export async function run(cell){try{return await Promise.resolve(await pause('input')).then(x => {throw x;}).then(x => x + 999999).catch(x => x + 3);}finally{observe(await pause('cleanup'));}}",opts)
  const invalidFn=copy(threeFn), overFn=copy(threeFn)
  invalidFn.instructions.find(([op])=>op==='awaitSettledChain')[2][1][0].op='unknown'
  overFn.instructions.find(([op])=>op==='awaitSettledChain')[2].push(...Array.from({length:2},()=>[{op:'value',literal:1}]))
  const invalidModule=copy(modules[9]), overModule=copy(modules[9])
  const chainRows=(m)=>m.modules.find(({url})=>url==='./m1.js').steps.find(([op])=>op==='promise-chain-await')[3]
  chainRows(invalidModule)[2][0]=['call',1]
  chainRows(overModule).push(...chainRows(overModule).slice(0,2))
  const adoptFn=lowerPause("export async function run(cell){try{return await Promise.reject(await pause('input')).catch(x => Promise.resolve(x + 2)).then(x => x + 3);}finally{observe(await pause('cleanup'));}}",opts)
  const rejectFn=lowerPause("export async function run(cell){return await Promise.resolve(cell).then(x => Promise.reject(x + 2)).catch(x => x + 3);}",opts)
  const throwControl=lowerPause("export async function run(cell){return await Promise.resolve(cell).then(x => {throw 5;}).catch(x => x + 3);}",opts)
  const badMode=copy(modules[12])
  const adoption=chainRows(badMode).flat().find((recipe)=>recipe?.[0]==='adopt-reject-add')
  adoption[0]='adopt-unknown'
  const badFunction=copy(rejectFn)
  badFunction.instructions.find(([op])=>op==='awaitSettledChain')[2].flat().find((r)=>r?.op==='adopt-reject-add').op='adopt-unknown'
  const replace = lowerPause("export async function run(cell){try{return await Promise.resolve(null);}finally{return await Promise.reject(false);}}",opts)
  assert.throws(()=>lowerPause('export async function run(cell){return await Promise.resolve({ then(){} });}',opts),/Outside/)
  const bad = copy(fn)
  bad.instructions.find(([op])=>op==='awaitSettled')[1]='host'
  const published=[]
  class Endpoint extends RpcTarget {
    capabilities(){return [moduleCap,thenCap,branchCap,chainCap,boundedCap,adoptCap,outcomeCap,functionCap]}
    module(version, plan, ...replies) {
      assert([moduleCap,thenCap,branchCap].includes(version))
      assert.equal(describe(plan).capability,version)
      assert.equal(replies.length,0,'intrinsic reaction cannot accept host reply')
      const m=moduleStepper(plan,{exportRead:port}), jobs=[]
      for(let job=m.step();job;job=m.step()) jobs.push({...job.job, transitions:job.transitions,pending:job.after.records.find(({id})=>id==='./m0.js').pending})
      const result=m.result()
      published.push(['module',result])
      return {jobs,result}
    }
    moduleChain(plan, stale, version = chainCap, ...host) {
      assert.equal(host.length,0,'intrinsic reaction cannot accept host reply')
      assert.equal(describe(plan).capability,version)
      const m=moduleStepper(plan), jobs=[]
      for(let job=m.step();job;job=m.step()) jobs.push(job)
      if(typeof stale==='number') return replay(plan,{format:linkedReplayWitnessFormat,envelope:plan,
        prefix:[...jobs.slice(0,stale),jobs[stale-1]]})
      if(stale) return replay(plan,{format:linkedReplayWitnessFormat,envelope:plan,prefix:[jobs[0],jobs[1],jobs[1]]})
      const result=m.result()
      published.push(['chain',result])
      return {jobs,result}
    }
    function(version,plan,override) {
      assert.equal(version,functionCap)
      let state=start(plan,3), hostReply, reactions=[], labels=[], reactionKinds=[], phases=[], firstReaction
      for(let n=0;n<100;n++) {
        if(override?.target===state.frame?.reaction?.kind && override?.target) {
          if(override.stale) {
            const forged=copy(state)
            forged.frame.reaction=firstReaction
            step(plan,forged)
          } else step(plan,state,{kind:'resolve',value:0,step:0})
          assert.fail('invalid adoption advancement accepted')
        }
        if(override==='stale' && state.frame?.reaction?.phase===1) {
          const forged=copy(state)
          forged.frame.reaction=firstReaction
          step(plan,forged)
          assert.fail('stale reaction accepted')
        }
        const current=step(plan,state,state.frame?.reaction && override && override!=='stale' && !override.target ? override : hostReply)
        hostReply=undefined
        if(current.kind==='pause') {
          labels.push(current.label)
          hostReply={kind:'resolve',step:current.step,value:current.label==='input'?5:plan.instructions.some(([op])=>op==='awaitSettledChain')?9:7}
          state=current.state
        } else if(current.kind==='complete') {
          const {result,observations}=current.state.outcome
          published.push(['function',result,observations])
          return {result,observations,reactions,labels,reactionKinds,...(phases.length?{phases}:{})}
        } else {
          state=current.state
          if(state.frame?.reaction) {
            if(state.frame.reaction.phase!==undefined && plan.instructions.some(([op])=>op==='awaitSettledChain')) {
              phases.push(state.frame.reaction.phase)
              firstReaction??=copy(state.frame.reaction)
            }
            reactions.push(state.frame.reaction.settled)
            reactionKinds.push(state.frame.reaction.kind)
          }
        }
      }
      assert.fail('fixture step budget')
    }
  }
  const saved=globalThis.fetch, endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>newHttpBatchRpcResponse(new Request(url,init),endpoint)
  try {
    const rpc=RPC(http('https://fixture.invalid/owned-intrinsic'))
    assert.deepEqual(await rpc.capabilities(),[moduleCap,thenCap,branchCap,chainCap,boundedCap,adoptCap,outcomeCap,functionCap])
    await assert.rejects(async()=>rpc.module(moduleCap,modules[0],{fulfilled:true}),/cannot accept host reply/)
    await assert.rejects(async()=>rpc.function(functionCap,fn,{kind:'resolve',step:0,value:7}),/Outside/)
    await assert.rejects(async()=>rpc.function(functionCap,bad),/Outside/)
    await assert.rejects(async()=>rpc.module(thenCap,modules[2],{fulfilled:true}),/cannot accept host reply/)
    await assert.rejects(async()=>rpc.function(functionCap,thenFn,{kind:'resolve',step:0,value:7}),/Outside/)
    await assert.rejects(async()=>rpc.module(branchCap,dormantModule),/Invalid linked intrinsic branch await/)
    await assert.rejects(async()=>rpc.function(functionCap,dormant),/Outside/)
    await assert.rejects(async()=>rpc.function(functionCap,catchFn,{kind:'resolve',step:0,value:7}),/Outside/)
    await assert.rejects(async()=>rpc.moduleChain(modules[7],true),/prefix mismatch/)
    await assert.rejects(async()=>rpc.function(functionCap,chainFn,'stale'),/Outside/)
    for(const plan of [invalidModule,overModule])
      await assert.rejects(async()=>rpc.moduleChain(plan,false,boundedCap),/Invalid linked intrinsic chain await/)
    for(const plan of [invalidFn,overFn])
      await assert.rejects(async()=>rpc.function(functionCap,plan),/Outside/)
    await assert.rejects(async()=>rpc.moduleChain(modules[9],false,chainCap))
    await assert.rejects(async()=>rpc.function(functionCap,threeFn,{kind:'resolve',step:0,value:7}),/Outside/)
    for(const job of [2,3])
      await assert.rejects(async()=>rpc.moduleChain(modules[10],job,adoptCap),/prefix mismatch/)
    await assert.rejects(async()=>rpc.moduleChain(modules[10],false,adoptCap,{kind:'resolve',value:42}),/cannot accept host reply/)
    for(const target of ['adopt-promise','forward-adoption']) for(const stale of [false,true])
      await assert.rejects(async()=>rpc.function(functionCap,adoptFn,{target,stale}),/Outside/)
    await assert.rejects(async()=>rpc.moduleChain(badMode,false,outcomeCap),/Invalid linked intrinsic chain await/)
    await assert.rejects(async()=>rpc.function(functionCap,badFunction),/Outside/)
    await assert.rejects(async()=>rpc.moduleChain(modules[12],false,adoptCap))
    for(const stage of [2,3]) await assert.rejects(async()=>rpc.moduleChain(modules[12],stage,outcomeCap),/prefix mismatch/)
    for(const target of ['adopt-promise','forward-adoption']) for(const stale of [false,true])
      await assert.rejects(async()=>rpc.function(functionCap,rejectFn,{target,stale}),/Outside/)
    assert.deepEqual(published,[])
    const [ok,reject,thenOk,thenReject,fulfill,recover,throws,normal,abrupt,thenOutcome,caught,throwOutcome,chainOk,chainReject,chainOutcome,threeModule,threeOutcome,adopted,scalar,adoptOutcome,rejected,direct,rejectedFn,directFn]=await Promise.all([
      ...modules.slice(0,7).map((m,i)=>rpc.module(i<2?moduleCap:i<4?thenCap:branchCap,m)),rpc.function(functionCap,fn),rpc.function(functionCap,replace),rpc.function(functionCap,thenFn),rpc.function(functionCap,catchFn),rpc.function(functionCap,throwFn),rpc.moduleChain(modules[7],false),rpc.moduleChain(modules[8],false),rpc.function(functionCap,chainFn),
        rpc.moduleChain(modules[9],false,boundedCap),rpc.function(functionCap,threeFn),
        rpc.moduleChain(modules[10],false,adoptCap),rpc.moduleChain(modules[11],false,boundedCap),rpc.function(functionCap,adoptFn),
        rpc.moduleChain(modules[12],false,outcomeCap),rpc.moduleChain(modules[13],false,boundedCap),
        rpc.function(functionCap,rejectFn),rpc.function(functionCap,throwControl)])
    for(const [i,{jobs,result}] of [ok,reject,thenOk,thenReject,fulfill,recover,throws].entries()) {
      assert.deepEqual(jobs.map(({kind})=>kind),i<2?['start','resume','settle']:['start','then','resume','settle'])
      assert.equal(jobs[1].scalar,42)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-intrinsic-promise.mjs'),names[i]],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const {trace,output,...completion}=result
      const {reactionScalar,...nativeResult}=native
      assert.deepEqual({...completion,observed:trace.map(([,n])=>n)},nativeResult)
      if(i>=2) assert.equal(jobs[2].scalar,reactionScalar??nativeResult.rejection)
      if(i<4) assert.deepEqual(output,i%2===0?{...port,value:8}:undefined)
      else {
        assert.deepEqual(jobs[1].transitions,[['select-handler','./m1.js',i===5?'reject':'fulfill',i===6?'throw':'add']])
        assert.deepEqual(jobs.slice(0,3).map((j)=>j.pending),[1,1,1])
        assert.equal(jobs[3].transitions.some(([tag])=>tag==='release'),i!==6)
      }
    }
    const observations=[]
    const nativeFunction=async(cell)=>{
      try { observations.push(cell); cell+=await Promise.resolve(2); observations.push(cell);return await Promise.reject(8) }
      catch { observations.push(cell+10);return cell }
      finally { observations.push(await Promise.resolve(7),cell+await Promise.resolve(1)) }
    }
    assert.deepEqual(normal,{result:{kind:'return',value:await nativeFunction(3)},observations,
      reactions:[{kind:'resolve',value:2},{kind:'reject',value:8},{kind:'resolve',value:1}],labels:['cleanup'],reactionKinds:Array(3).fill('resume-await')})
    assert.deepEqual(abrupt,{result:{kind:'throw',value:false},observations:[],
      reactions:[{kind:'resolve',value:null},{kind:'reject',value:false}],labels:[],reactionKinds:Array(2).fill('resume-await')})
    const nativeThenTape=[]
    const nativeThen=async(cell)=>{
      try {cell=await Promise.resolve(cell+await Promise.resolve(5)).then(x=>x+2);nativeThenTape.push(cell)
        return await Promise.reject(8).then(x=>x+4)
      } catch {nativeThenTape.push(cell+10);return cell}
      finally {nativeThenTape.push(await Promise.resolve(1).then(x=>x+5))}
    }
    assert.deepEqual(thenOutcome,{result:{kind:'return',value:await nativeThen(3)},observations:nativeThenTape,
      reactions:[{kind:'resolve',value:8},{kind:'resolve',value:10},{kind:'reject',value:8},
        {kind:'reject',value:8},{kind:'resolve',value:1},{kind:'resolve',value:6}],
      labels:['input'],reactionKinds:['then','resume-await','then','resume-await','then','resume-await']})
    assert.deepEqual(caught,{result:{kind:'return',value:6},observations:[7],
      reactions:[{kind:'reject',value:5},{kind:'resolve',value:6}],labels:['cleanup'],reactionKinds:['then','resume-await']})
    assert.deepEqual(throwOutcome,{result:{kind:'throw',value:6},observations:[7],
      reactions:[{kind:'resolve',value:3},{kind:'reject',value:6}],labels:['cleanup'],reactionKinds:['then','resume-await']})
    for(const [i,{jobs,result}] of [chainOk,chainReject].entries()) {
      assert.deepEqual(jobs.map(({job})=>job.kind),['start','then','then','resume','settle'])
      assert.deepEqual(jobs.slice(1,3).map(({job})=>job.stage),[1,2])
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-intrinsic-promise.mjs'),names[7+i]],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const {reactionScalar,...expected}=native
      const {trace,...completion}=result
      assert.deepEqual({...completion,observed:trace.map(([,v])=>v)},expected)
      assert.equal(jobs[3].job.scalar,reactionScalar??expected.rejection)
    }
    assert.deepEqual(chainOutcome,{result:{kind:'return',value:true},observations:[7,9],labels:['input','cleanup'],
      reactions:[{kind:'resolve',value:5},{kind:'reject',value:5},{kind:'resolve',value:7}],
      reactionKinds:['then','then','resume-await'],phases:[0,1,2]})
    assert.deepEqual(threeModule.jobs.map(({job})=>job.kind),['start','then','then','then','resume','settle'])
    for(const job of threeModule.jobs.slice(0,-1))
      assert.equal(job.after.records.find(({id})=>id==='./m0.js').pending,1)
    assert(threeModule.jobs.at(-1).transitions.some(([tag,id])=>tag==='release'&&id==='./m0.js'))
    const nativeThree=JSON.parse(execFileSync('node',['--max-old-space-size=32',
      resolve(root,'two-chord/ring-esm-fixtures/native-intrinsic-promise.mjs'),'chain-three','adopt-ok','adopt-control'],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    assert.deepEqual({status:threeModule.result.status,observed:threeModule.result.trace.map(([,n])=>n),
      reactionScalar:threeModule.jobs[4].job.scalar},nativeThree)
    const expected=await Promise.resolve(5).then(x=>{throw x}).then(x=>x+999999).catch(x=>x+3)
    assert.deepEqual(threeOutcome,{result:{kind:'return',value:expected},observations:[9],labels:['input','cleanup'],
      reactions:[{kind:'resolve',value:5},{kind:'reject',value:5},{kind:'reject',value:5},{kind:'resolve',value:8}],
      reactionKinds:['then','then','then','resume-await'],phases:[0,1,2,3]})
    assert.deepEqual(adopted.jobs.map(({job})=>job.kind),['start','then','adopt','forward','then','resume','settle'])
    assert.deepEqual(adopted.result,scalar.result)
    for (const job of adopted.jobs.slice(0,-1))
      assert.equal(job.after.records.find(({id})=>id==='./m0.js').pending,1)
    const nativeAdopt=(mode)=>JSON.parse(execFileSync('node',['--max-old-space-size=32',
      resolve(root,'two-chord/ring-esm-fixtures/native-intrinsic-adoption.mjs'),mode],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    const adoptedNative=nativeAdopt('adopt'), scalarNative=nativeAdopt('scalar')
    assert.equal(adoptedNative.bodyAt-scalarNative.bodyAt,2)
    assert.deepEqual(adopted.result.trace.map(([,v])=>v),adoptedNative.observed)
    assert.equal(adopted.jobs[5].job.scalar,adoptedNative.scalar)
    const value=await Promise.reject(5).catch(x=>Promise.resolve(x+2)).then(x=>x+3)
    assert.deepEqual(adoptOutcome.reactionKinds,['then','adopt-promise','forward-adoption','then','resume-await'])
    assert.deepEqual([adoptOutcome.result,adoptOutcome.observations,adoptOutcome.labels],
      [{kind:'return',value},[9],['input','cleanup']])
    assert.deepEqual(rejected.jobs.map(({job})=>job.kind),['start','then','adopt','forward','then','resume','settle'])
    assert.deepEqual(rejected.jobs.slice(2,5).map(({job})=>[job.outcome,job.scalar]),[[false,12],[false,12],[false,12]])
    assert.deepEqual(rejected.jobs[4].transitions,[['select-handler','./m1.js','reject','add']])
    assert.deepEqual(rejected.result,direct.result)
    const rejectedNative=nativeAdopt('reject'), directNative=nativeAdopt('throw')
    assert.equal(rejectedNative.bodyAt-directNative.bodyAt,2)
    assert.deepEqual(rejected.result.trace.map(([,v])=>v),rejectedNative.observed)
    assert.equal(rejected.jobs[5].job.scalar,rejectedNative.scalar)
    const timings=[]
    for(const adopted of [true,false]) {
      let tick=0,first,next
      const pulse=()=>{if(++tick<16)queueMicrotask(pulse)}
      queueMicrotask(pulse)
      const result=await Promise.resolve(3).then(x=>{first=tick;if(adopted)return Promise.reject(x+2);throw 5})
       .catch(x=>{next=tick;return x+3})
      timings.push(next-first)
      assert.deepEqual((adopted?rejectedFn:directFn).result,{kind:'return',value:result})
    }
    assert.deepEqual(timings,[3,1])
    assert.deepEqual(rejectedFn.reactionKinds,['then','adopt-promise','forward-adoption','then','resume-await'])
    assert.deepEqual(directFn.reactionKinds,['then','then','resume-await'])
    assert.equal(published.length,24)
  } finally {globalThis.fetch=saved}
})

test('bounded Promise.finally preserves or replaces settlement across both readers', async () => {
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile}=await load('two-chord/static-esm-graph.mjs')
  const {linkedIntrinsicFinallyFormat: cap,lowerLinkedModuleEnvelope:lower,createLinkedModuleStepper:stepper,
    describeLinkedModuleCapability:describe,replayLinkedModulePrefix:replay,linkedReplayWitnessFormat}=await load('two-chord/linked-module-envelope.mjs')
  const {lowerPause}=await load('stepped-function/portable-pause.mjs')
  const {startExplicitState:start,stepExplicitState:step}=await load('stepped-function/portable-step-state.mjs')
  const names=['finally-ok','finally-reject','finally-throw']
  const plans=names.map((dir)=>lower(compile(Object.fromEntries(
    ['c','watch','sibling','m0','m1','m2','m3'].map((m)=>['./'+m+'.js',
      readFileSync(resolve(root,'two-chord/ring-esm-fixtures',dir,m+'.js'),'utf8')])),
    './c.js',{asyncDag:'intrinsic-finally-scc',namespaces:true})))
  const fns=names.map((_,i)=>lowerPause('export async function run(cell){return await Promise.'+
    (i===1?'reject':'resolve')+'(cell).finally('+(i===2?'() => {throw 7;}':'() => 99')+
    ').then(x => x + 1, x => x + 2);}',{functionPort:true,settledAwait:true}))
  const published=[]
  class Endpoint extends RpcTarget {
    capabilities(){return [cap,'fixture-function-finally/1']}
    module(plan,mode) {
      assert.equal(describe(plan).capability,cap)
      assert.notEqual(mode,'host','cleanup is owned')
      const m=stepper(plan), jobs=[]
      for(let job=m.step();job;job=m.step()) jobs.push(job)
      if(mode==='forged'||mode==='reorder') {
        const bad=copy(jobs[1])
        bad.job.scalar=999
        if(mode==='reorder') {bad.job.scalar=jobs[1].job.scalar;bad.after.queue.reverse()}
        replay(plan,{format:linkedReplayWitnessFormat,envelope:plan,prefix:[jobs[0],bad]})
        assert.fail('forged cleanup accepted')
      }
      const result=m.result()
      published.push(result)
      return {jobs,result}
    }
    fn(plan,mode) {
      let state=start(plan,4)
      const kinds=[], frontiers=[]
      for(let n=0;n<50&&!state.outcome;n++) {
        const r=state.frame.reaction
        if(r){
          kinds.push(r.kind)
          if(r.kind==='finally-frontier') frontiers.push(r.frontier)
          if(mode&&r.kind==='finally-frontier') {
            if(mode==='host') step(plan,state,{kind:'resolve',step:0,value:999})
            const bad=copy(state)
            if(mode==='reorder') bad.frame.reaction.frontier.reverse()
            else bad.frame.reaction.frontier[0].settlement.value=999
            step(plan,bad)
            assert.fail('forged cleanup accepted')
          }
        }
        state=step(plan,state).state
      }
      assert(state.outcome)
      published.push(state.outcome)
      return {outcome:state.outcome,kinds,frontiers}
    }
  }
  const saved=globalThis.fetch, endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>newHttpBatchRpcResponse(new Request(url,init),endpoint)
  try {
    const rpc=RPC(http('https://fixture.invalid/intrinsic-finally'))
    assert.deepEqual(await rpc.capabilities(),[cap,'fixture-function-finally/1'])
    for(const mode of ['host','forged','reorder']){
      await assert.rejects(async()=>rpc.module(plans[0],mode),/cleanup is owned|prefix mismatch/)
      await assert.rejects(async()=>rpc.fn(fns[0],mode),/Outside/)
    }
    assert.deepEqual(published,[])
    const results=await Promise.all([...plans.map((p)=>rpc.module(p)),...fns.map((p)=>rpc.fn(p))])
    for(const [i,{jobs,result}] of results.slice(0,3).entries()){
      assert.deepEqual(jobs.map(({job})=>job.kind),i===2?['start','finally','resume','settle']:
        ['start','finally','cleanup-thunk','adopt-cleanup','forward','resume','settle'])
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-intrinsic-finally.mjs'),names[i]],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.equal(result.status,native.status)
      assert.equal(result.rejection,native.rejection)
      assert.deepEqual(result.trace.map(([,v])=>v),native.observed)
      assert.equal(jobs.at(-2).job.scalar,native.scalar??native.rejection)
      if(i!==2) assert.deepEqual(jobs[1].after.queue.map(({kind})=>kind),['cleanup-thunk','adopt-cleanup'])
    }
    for(const [i,actual] of results.slice(3).entries()){
      const initial=i===1?Promise.reject(4):Promise.resolve(4)
      let pulse=0, inputTurn, resultTurn
      const tick=()=>{if(++pulse<20)queueMicrotask(tick)}
      queueMicrotask(tick)
      const value=await initial.finally(()=>{inputTurn=pulse;if(i===2)throw 7;return 99})
        .then(x=>{resultTurn=pulse;return x+1},x=>{resultTurn=pulse;return x+2})
      assert.equal(resultTurn-inputTurn,i===2?1:3)
      assert.deepEqual(actual.frontiers,i===2?[]:[[{kind:'restore-original',settlement:{kind:i===1?'reject':'resolve',value:4}},
        {kind:'adopt-promise'}]])
      assert.deepEqual(actual.outcome,{result:{kind:'return',value},observations:[]})
      assert.deepEqual(actual.kinds,i===2?['then','then','resume-await']:
        ['then','finally-frontier','forward-adoption','then','resume-await'])
    }
    assert.equal(published.length,6)
  }finally{globalThis.fetch=saved}
})

test('Promise.all wire profiles own input jobs and preserve first rejection', async () => {
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile}=await load('two-chord/static-esm-graph.mjs')
  const {linkedIntrinsicAllFormat:cap,linkedIntrinsicRaceFormat:raceCap,linkedIntrinsicAllSettledFormat:settledCap, linkedIntrinsicAnyFormat:anyCap,lowerLinkedModuleEnvelope:lower,createLinkedModuleStepper:stepper,
    describeLinkedModuleCapability:describe,replayLinkedModulePrefix:replay,linkedReplayWitnessFormat}=await load('two-chord/linked-module-envelope.mjs')
  const {lowerPause}=await load('stepped-function/portable-pause.mjs')
  const {startExplicitState:start,stepExplicitState:step}=await load('stepped-function/portable-step-state.mjs')
  const {reduceSettledAggregate: moduleReduce, settledAggregateMode}=await load('two-chord/settled-aggregate.mjs')
  const {reduceSettledAggregate: functionReduce}=await load('stepped-function/settled-aggregate.mjs')
  const names=['all-ok','all-early','all-late','race-ok','race-reject','settled-mixed','settled-both','any-first','any-second','any-reject']
  const modules=names.map((dir)=>lower(compile(Object.fromEntries(
    ['c','watch','sibling','m0','m1','m2','m3'].map((m)=>['./'+m+'.js',
      readFileSync(resolve(root,'two-chord/ring-esm-fixtures',dir,m+'.js'),'utf8')])),
    './c.js',{asyncDag:dir.startsWith('any')?'intrinsic-any-scc':dir.startsWith('settled')?'intrinsic-all-settled-scc':dir.startsWith('race')?'intrinsic-race-scc':'intrinsic-all-scc',namespaces:true})))
  const methods=[['resolve','resolve'],['reject','reject'],['resolve','reject']]
  const fns=methods.map(([a,b])=>lowerPause("export async function run(cell){try{return (await Promise.all([Promise."+a+
    "(cell=cell+1),Promise."+b+"(cell=cell*2)]))[1];}finally{observe(cell);observe(await pause('cleanup'));}}",
    {functionPort:true,settledAwait:true}))
  const races=[['resolve','reject'],['reject','resolve']].map(([a,b])=>lowerPause(
    "export async function run(cell){try{return await Promise.race([Promise."+a+
    "(cell=cell+1),Promise."+b+"(cell=cell*2)]);}finally{observe(cell);observe(await pause('cleanup'));}}",
    {functionPort:true,settledAwait:true}))
  const wrongMode={...modules[3],format:cap}
  const settledFns=['status','reason'].map((field)=>lowerPause(
    "export async function run(cell){try{return (await Promise.allSettled([Promise.reject(null),Promise.reject(6)]))[0]."+field+
    ";}finally{observe(cell);observe(await pause('cleanup'));}}",{functionPort:true,settledAwait:true}))
  const anyMethods=[['resolve','reject'],['reject','resolve'],['reject','reject']]
  const anyFns=anyMethods.map(([a,b])=>lowerPause("export async function run(cell){try{return await Promise.any([Promise."+a+
    "(null),Promise."+b+"(6)]);}finally{observe(await pause('cleanup'));}}",{functionPort:true,settledAwait:true}))
  const port={module:'./c.js',export:'latest',cell:'./m1.js:val',type:'number'}
  const invalid=copy(modules[0])
  invalid.format='unsupported'
  const published=[]
  class Endpoint extends RpcTarget {
    capabilities(){return [cap,raceCap,settledCap,anyCap,'fixture-function-all/1','fixture-function-race/1','fixture-function-all-settled/1','fixture-function-any/1']}
    prefixes(plan,version) {
      assert.equal(describe(plan).capability,version)
      const row=plan.modules.find(({url})=>url==='./m1.js').steps.find(([op])=>settledAggregateMode(op))
      const descriptor={mode:settledAggregateMode(row[0]),inputs:row[1]}, original=copy(descriptor)
      const m=stepper(plan), observed=[]
      for(let n=0;n<3;n++) observed.push(m.step().after.records.find(({id})=>id==='./m1.js').aggregate)
      const prefixes=[0,1,2].map((n)=>moduleReduce(descriptor,n))
      assert.deepEqual(observed,prefixes.map((p)=>p.state))
      assert.deepEqual([0,1,2].map((n)=>functionReduce(descriptor,n,{functionScalars:true})),prefixes)
      assert.deepEqual(descriptor,original)
      const final=prefixes.find((p)=>p.completion).completion
      if(Array.isArray(final.payload)){
        const edited=moduleReduce(descriptor,2)
        edited.completion.payload.reverse()
        assert.deepEqual(moduleReduce(descriptor,2),prefixes[2])
      }
      return {descriptor,prefixes}
    }
    module(plan,forged,version=cap){
      assert.equal(describe(plan).capability,version)
      const options=version===anyCap?{exportRead:port}:undefined
      const m=stepper(plan,options), jobs=[]
      for(let job=m.step();job;job=m.step()) jobs.push(job)
      if(forged){
        const wrong=copy(jobs[forged==='loser'||forged==='record'||forged==='sequence'?2:1])
        if(forged==='loser') wrong.after.queue[0].scalar=999
        else if(forged==='record') wrong.after.queue[0].payload[0].reason=999
        else if(forged==='sequence') wrong.after.queue[0].scalar.errors.reverse()
        else wrong.job.url='./m2.js'
        replay(plan,{format:linkedReplayWitnessFormat,envelope:plan,
          prefix:forged==='loser'||forged==='record'||forged==='sequence'?[jobs[0],jobs[1],wrong]:[jobs[0],wrong]},options)
        assert.fail('wrong owner accepted')
      }
      const result=m.result()
      published.push(result)
      return {jobs,result}
    }
    fn(plan,external){
      let state=start(plan,2), reply
      const jobs=[]
      for(let n=0;n<80&&!state.outcome;n++){
        const r=state.frame.reaction
        if(r){
          jobs.push(r)
          if(external==='loser'&&r.kind==='race-input'&&r.winner) {
            const bad=copy(state);bad.frame.reaction.winner.value=999
            step(plan,bad);assert.fail('forged loser accepted')
          } else if(external===true) step(plan,state,{kind:'resolve',step:0,value:999})
        }
        const next=step(plan,state,reply)
        state=next.state
        if(external==='sequence'&&next.kind==='pause') state.pending.errors.reverse()
        reply=next.kind==='pause'?{kind:'resolve',step:next.step,value:8}:undefined
      }
      assert(state.outcome)
      published.push(state.outcome)
      return {jobs,outcome:state.outcome}
    }
  }
  const saved=globalThis.fetch, endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>newHttpBatchRpcResponse(new Request(url,init),endpoint)
  try{
    const rpc=RPC(http('https://fixture.invalid/intrinsic-all'))
    assert.deepEqual(await rpc.capabilities(),[cap,raceCap,settledCap,anyCap,'fixture-function-all/1','fixture-function-race/1','fixture-function-all-settled/1','fixture-function-any/1'])
    await assert.rejects(async()=>rpc.module(invalid,false))
    await assert.rejects(async()=>rpc.module(modules[0],true),/prefix mismatch/)
    await assert.rejects(async()=>rpc.fn(fns[0],true),/Outside/)
    await assert.rejects(async()=>rpc.module(wrongMode,false,cap),/Invalid linked intrinsic all await/)
    await assert.rejects(async()=>rpc.module(modules[3],'loser',raceCap),/prefix mismatch/)
    await assert.rejects(async()=>rpc.fn(races[0],'loser'),/Outside/)
    await assert.rejects(async()=>rpc.module({...modules[6],format:cap},false,cap),/Invalid linked intrinsic all await/)
    await assert.rejects(async()=>rpc.module(modules[6],'record',settledCap),/prefix mismatch/)
    await assert.rejects(async()=>rpc.fn(settledFns[0],true),/Outside/)
    await assert.rejects(async()=>rpc.module(modules[9],'sequence',anyCap),/prefix mismatch/)
    await assert.rejects(async()=>rpc.fn(anyFns[2],'sequence'),/Outside/)
    await assert.rejects(async()=>rpc.module({...modules[9],format:settledCap},false,settledCap),/Invalid linked intrinsic all await/)
    assert.deepEqual(published,[])
    const results=await Promise.all([...modules.map((m,i)=>rpc.module(m,false,i<3?cap:i<5?raceCap:i<7?settledCap:anyCap)),...[...fns,...races,...settledFns,...anyFns].map((f)=>rpc.fn(f,false))])
    for(const [i,{jobs,result}] of results.slice(0,3).entries()){
      assert.deepEqual(jobs.map(({job})=>job.kind),['start','aggregate-input','aggregate-input','resume','settle'])
      assert.deepEqual(jobs.slice(1,3).map(({job})=>job.inputIndex),[0,1])
      assert.deepEqual(jobs[1].after.queue.map(({kind})=>kind),i===1?['aggregate-input','resume']:['aggregate-input'])
      assert.deepEqual(jobs[2].after.queue.map(({kind})=>kind),['resume'])
      for(const entry of jobs.slice(0,4)) assert.equal(entry.after.records.find(({id})=>id==='./m0.js').pending,1)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-intrinsic-all.mjs'),names[i]],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const {payload,...control}=native
      const {trace,...completion}=result
      assert.deepEqual({...completion,observed:trace.map(([,v])=>v)},control)
      assert.deepEqual(jobs[3].job.payload,payload)
      assert.equal(jobs[3].job.scalar,control.rejection)
    }
    for(const [i,{jobs,outcome}] of results.slice(10,13).entries()){
      assert.deepEqual(jobs.map(({kind,phase})=>[kind,phase]),[['all-input',0],['all-input',1],['resume-await',2]])
      let cell=2
      const [a,b]=methods[i]
      const result=await Promise.all([Promise[a](cell=cell+1),Promise[b](cell=cell*2)])
        .then(v=>({kind:'return',value:v[1]}),value=>({kind:'throw',value}))
      assert.deepEqual(outcome,{result,observations:[cell,8]})
    }
    for(const [i,{jobs,result}] of results.slice(3,5).entries()) {
      assert.deepEqual(jobs.map(({job})=>job.kind),['start','aggregate-input','aggregate-input','resume','settle'])
      assert.deepEqual(jobs[2].after.queue,[jobs[1].after.queue[1]])
      for(const item of jobs.slice(0,4))assert.equal(item.after.records.find(({id})=>id==='./m0.js').pending,1)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-intrinsic-race.mjs'),names[3+i]],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const {payload,...control}=native
      const {trace,...completion}=result
      assert.deepEqual({...completion,observed:trace.map(([,v])=>v)},control)
      assert.equal(jobs[3].job.scalar,payload??control.rejection)
    }
    assert.equal(results[3].result.status,'ok')
    assert.equal(results[2].result.status,'PromiseRejection')
    for(const [i,{jobs,outcome}] of results.slice(13,15).entries()){
      assert.deepEqual(jobs.map(({kind})=>kind),['race-input','race-input','resume-await'])
      assert.deepEqual(jobs[2].settled,jobs[1].winner)
      const promises=i===0?[Promise.resolve(3),Promise.reject(6)]:[Promise.reject(3),Promise.resolve(6)]
      const result=await Promise.race(promises).then(value=>({kind:'return',value}),value=>({kind:'throw',value}))
      assert.deepEqual(outcome,{result,observations:[6,8]})
    }
    for(const [i,{jobs,result}] of results.slice(5,7).entries()){
      assert.deepEqual(jobs.map(({job})=>job.kind),['start','aggregate-input','aggregate-input','resume','settle'])
      assert.deepEqual(jobs[1].after.queue.map(({kind})=>kind),['aggregate-input'])
      assert.equal(jobs[3].job.outcome,true)
      for(const item of jobs.slice(0,4))assert.equal(item.after.records.find(({id})=>id==='./m0.js').pending,1)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-intrinsic-all-settled.mjs'),names[5+i]],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const {trace,...completion}=result
      assert.deepEqual({...completion,observed:trace.map(([,v])=>v),payload:jobs[3].job.payload},native)
    }
    const [record]=await Promise.allSettled([Promise.reject(null),Promise.reject(6)])
    for(const [i,{jobs,outcome}] of results.slice(15,17).entries()){
      const value=record[i===0?'status':'reason']
      assert.deepEqual(jobs.map(({kind})=>kind),['all-settled-input','all-settled-input','resume-await'])
      assert.deepEqual(jobs[2].settled,{kind:'resolve',value})
      assert.deepEqual(outcome,{result:{kind:'return',value},observations:[2,8]})
    }
    for(const [i,{jobs,result}] of results.slice(7,10).entries()){
      assert.deepEqual(jobs.map(({job})=>job.kind),['start','aggregate-input','aggregate-input','resume','settle'])
      assert.deepEqual(jobs[1].after.queue.map(({kind})=>kind),i===0?['aggregate-input','resume']:['aggregate-input'])
      for(const item of jobs.slice(0,4))assert.equal(item.after.records.find(({id})=>id==='./m0.js').pending,1)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-intrinsic-any.mjs'),names[7+i]],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const {payload,...control}=native, {trace,output,...completion}=result
      assert.deepEqual({...completion,observed:trace.map(([,v])=>v)},control)
      assert.deepEqual(jobs[3].job.scalar,payload??control.rejection)
      assert.deepEqual(output,i===2?undefined:{...port,value:8})
    }
    for(const [i,{jobs,outcome}] of results.slice(17).entries()){
      const [a,b]=anyMethods[i]
      const result=await Promise.any([Promise[a](null),Promise[b](6)]).then(
        value=>({kind:'return',value}),error=>({kind:'throw',value:null,error:error.name,errors:error.errors}))
      assert.deepEqual(jobs.map(({kind})=>kind),['any-input','any-input','resume-await'])
      assert.deepEqual(outcome,{result,observations:[8]})
    }
    const prefixPins=[0,2,3,6,8,9]
    const wires=await Promise.all(prefixPins.map((i)=>rpc.prefixes(modules[i],i<3?cap:i<5?raceCap:i<7?settledCap:anyCap)))
    for(const {descriptor,prefixes} of wires){
      const native=await Promise[descriptor.mode](descriptor.inputs.map(([ok,v])=>ok?Promise.resolve(v):Promise.reject(v)))
        .then(payload=>({fulfilled:true,payload}),e=>({fulfilled:false,payload:e instanceof AggregateError?{name:e.name,errors:e.errors}:e}))
      assert.deepEqual(prefixes.map(({state})=>state.remaining),[2,1,0])
      assert.equal(prefixes.filter((p)=>p.completion).length,1)
      assert.deepEqual(prefixes.find((p)=>p.completion).completion,native)
    }
    assert.equal(published.length,20)
  }finally{globalThis.fetch=saved}
})

test('pending race preserves arrival ownership across distinct Module and Function lifetimes',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile}=await load('two-chord/static-esm-graph.mjs')
  const {linkedPendingRaceFormat:cap,linkedPendingAnyFormat:anyCap,linkedPendingAllFormat:allCap,linkedPendingAllSettledFormat:settledCap,linkedPendingBoundedFormat:boundedCap,linkedPendingSequenceFormat:sequenceCap,linkedPendingGroupsFormat:groupsCap,linkedPendingOverlapRejectionFormat:rejectCap,
    replayLinkedModulePrefix:replay,linkedReplayWitnessFormat,describeLinkedModuleCapability:describe,lowerLinkedModuleEnvelope:lower,
    createLinkedModuleStepper:stepper}=await load('two-chord/linked-module-envelope.mjs')
  const {reducePendingAggregate: moduleReduce}=await load('two-chord/settled-aggregate.mjs')
  const {reducePendingAggregate: functionReduce}=await load('stepped-function/settled-aggregate.mjs')
  const {lowerPause}=await load('stepped-function/portable-pause.mjs')
  const {startSteppedPauseFunction:start,resumeSteppedPauseFunction:resume,stepExplicitState:step,startExplicitState,startDetachedRaceDrain}=
    await load('stepped-function/portable-step-state.mjs')
  const modulePlan=(mode)=>lower(compile(Object.fromEntries(
    ['c','watch','sibling','m0','m1','m2','m3'].map((m)=>['./'+m+'.js',
      readFileSync(resolve(root,'two-chord/ring-esm-fixtures/pending-'+(mode==='overlap-rejection'?'groups':mode),m+'.js'),'utf8')])),
    './c.js',{asyncDag:mode.startsWith('three-')?'fixture-pending-bounded-scc':'fixture-pending-'+mode+'-scc',namespaces:true}))
  const mp=modulePlan('race'), anyMp=modulePlan('any'), allMp=modulePlan('all'), settledMp=modulePlan('all-settled'), threeMp=['all','any'].map((m)=>modulePlan('three-'+m))
  const fp=lowerPause("export async function run(cell){try{return await Promise.race([pause('a'),pause('b')]);}finally{observe(await pause('cleanup'));}}",
    {functionPort:true,settledAwait:true})
  const anyFp=lowerPause("export async function run(cell){try{return await Promise.any([pause('a'),pause('b')]);}finally{observe(await pause('cleanup'));}}",
    {functionPort:true,settledAwait:true})
  const allFps=[0,1].map((index)=>lowerPause("export async function run(cell){try{return (await Promise.all([pause('a'),pause('b')]))["+index+"];}finally{observe(await pause('cleanup'));}}",{functionPort:true,settledAwait:true}))
  const settledSource=(index,field)=>"export async function run(cell){return (await Promise.allSettled([pause('a'),pause('b')]))["+index+"]."+field+";}"
  const settledFps=[0,1].map((i)=>lowerPause(settledSource(i,'status'),{functionPort:true,settledAwait:true}))
  assert.throws(()=>lowerPause(settledSource(0,'reason'),{functionPort:true,settledAwait:true}),/Outside/)
  const threeFp=['all','any'].map((mode)=>{
    const chain="await Promise."+mode+"([pause('a'),pause('b'),pause('c')])"
    return lowerPause("export async function run(cell){return "+(mode==='all'?'('+chain+')[2]':chain)+";}",{functionPort:true,settledAwait:true})
  })
  const seqMp=modulePlan('sequence'),groupsMp=modulePlan('groups'), rejectedMp=modulePlan('overlap-rejection')
  const seqPort={module:'./c.js',export:'latest',cell:'./m1.js:val',type:'number'}
  const seqReplies=[[1,1,7],[1,0,42],[2,1,13],[2,0,99]].map(([occurrence,inputIndex,value])=>
    ({owner:'./m1.js',occurrence,inputIndex,value,fulfilled:true}))
  const sequencePlan=lowerPause("export async function run(cell){try {cell = await Promise.race([pause('a'),pause('b')]); observe(cell); return cell + (await Promise.all([pause('a'),pause('b')]))[1];}finally{observe(await pause('cleanup'));}}",{functionPort:true,settledAwait:true})
  const overlapPlan=lowerPause("export async function run(cell){try{const a=Promise.race([pause('x'),pause('y')]), b=Promise.race([pause('x'),pause('y')]);cell = await a; observe(cell); return cell + await b;}finally{observe(await pause('cleanup'));}}",{functionPort:true,settledAwait:true})
  const rejectOverlap=lowerPause("export async function run(cell){try{const a=Promise.race([pause('x'),pause('y')]), b=Promise.race([pause('x'),pause('y')]);cell = await a; observe(cell); return cell + await b;}catch{observe(cell + 10);return cell + 20;}finally{observe(await pause('cleanup'));}}",{functionPort:true,settledAwait:true})
  const published=[]
  let supervised, overlap
  let sequence
  let drain, ownerTerminal
  const owner='fixture-audit-invocation'
  const runToEdge=(state)=>{
    for(let i=0;i<64;i++){
      const next=step(fp,state)
      if(next.kind!=='continue')return next
      state=next.state
    }
    assert.fail('fixture step budget')
  }
  const spec=(inputIndex,fulfilled=true)=>({owner:'./m1.js',occurrence:1,inputIndex,fulfilled,value:inputIndex?7:42})
  class Endpoint extends RpcTarget{
    capabilities(){return [cap,anyCap,allCap,settledCap,boundedCap,sequenceCap,groupsCap,rejectCap,'fixture-function-pending-race/1','fixture-function-pending-any/1','fixture-function-pending-all/1','fixture-function-pending-all-settled/1','fixture-terminal-race-audit/1']}
    moduleSequence(plan,pendingReplies,forged=false,version=sequenceCap) {
      const descriptor=describe(plan)
      assert.equal(descriptor.capability,version)
      const options={pendingReplies,exportRead:seqPort},m=stepper(plan,options),jobs=[]
      for(let job=m.step();job;job=m.step())jobs.push(job)
      if(forged) {
        const prefix=copy(jobs.slice(0,7))
        if(version===groupsCap) {
          const owner=prefix[4].after.records.find(({id})=>id==='./m1.js')
          owner.pendingSequence[0].waiting=false
          owner.pendingSequence[1].waiting=true
        } else prefix[6].job.occurrence=1
        return replay(plan,{format:linkedReplayWitnessFormat,envelope:plan,prefix},options)
      }
      const result=m.result()
      published.push(result)
      return {sites:descriptor.pendingSites,jobs,result}
    }
    startSupervised() {
      supervised=start(rejectOverlap,1)
      return copy(supervised)
    }
    resumeSupervised(reply) {
      supervised=resume(rejectOverlap,copy(supervised.checkpoint),reply)
      if(supervised.kind!=='pause')published.push(supervised)
      return copy(supervised)
    }
    consumeSupervised(reply) {
      let state=step(rejectOverlap,copy(supervised.checkpoint),reply).state
      let reason, beforeCatch
      for(let n=0;n<50;n++){
        if(state.frame.reaction?.settled.kind==='reject') {
          reason=state.frame.reaction.settled.value
          beforeCatch=copy(state.tape)
          assert.throws(()=>step(rejectOverlap,copy(state),reply),/Outside/)
        }
        const next=step(rejectOverlap,state)
        if(next.kind==='pause'){
          supervised={...next,checkpoint:next.state}
          return {reason,beforeCatch,edge:supervised}
        }
        state=next.state
      }
      assert.fail('fixture step budget')
    }
    startOverlap() {
      assert(!overlap)
      overlap=start(overlapPlan,1)
      return copy(overlap)
    }
    resumeOverlap(reply,witness) {
      assert.equal(overlap?.kind,'pause')
      const next=resume(overlapPlan,copy(witness??overlap.checkpoint),reply)
      if(witness)assert.fail('unowned snapshot accepted')
      overlap=next
      if(next.kind!=='pause')published.push(next)
      return copy(next)
    }
    startSequence() {
      assert(!sequence)
      sequence=start(sequencePlan,0,{raceOwner:'two-groups'})
      return copy(sequence)
    }
    resumeSequence(reply,witness) {
      assert.equal(sequence?.kind,'pause')
      const next=resume(sequencePlan,copy(witness??sequence.checkpoint),reply)
      if(witness)assert.fail('unowned checkpoint accepted')
      sequence=next
      if(next.kind!=='pause')published.push(next)
      return copy(next)
    }
    prefix(mode, journal) {
      const original=copy(journal)
      const m=moduleReduce(mode,journal)
      assert.deepEqual(functionReduce(mode,journal,2,{functionReplies:true}),m)
      assert.deepEqual(journal,original)
      return m
    }
    module(plan,pendingReplies,version=cap,swap=false){
      const described=describe(plan)
      assert.equal(described.capability,version)
      const options={pendingReplies}
      const m=stepper(plan,options),jobs=[]
      for(let job=m.step();job;job=m.step())jobs.push(job)
      if(swap){
        const changed=copy(jobs.slice(0,2))
        changed[1].job.inputIndex=0
        return replay(plan,{format:linkedReplayWitnessFormat,envelope:plan,prefix:changed},options)
      }
      const mode=new Map([[cap,'race'],[anyCap,'any'],[allCap,'all'],[settledCap,'allSettled']]).get(version)??described.pendingPlan?.mode
      const count=described.pendingPlan?.count??2
      assert(mode)
      const reactionJobs=jobs.filter(({job})=>job.kind==='pending-input-reaction')
      const journal=[]
      for(const [i,{after}] of reactionJobs.entries()){
        const {inputIndex,fulfilled,value}=pendingReplies[i]
        journal.push([inputIndex,fulfilled,value])
        const actual=after.records.find(({id})=>id==='./m1.js').pendingRace.aggregate
        assert.deepEqual(actual,moduleReduce(mode,journal,count).state)
        assert.deepEqual(actual,functionReduce(mode,journal,count,{functionReplies:true}).state)
      }
      const result=m.result()
      published.push(result)
      return {jobs,result}
    }
    three(plan,mode,invalid) {
      let edge=start(plan,0)
      const requests=edge.requests
      const remaining=[]
      for(const index of [2,0,1]){
        const reply={step:requests[index].step,kind:mode==='all'?'resolve':'reject',value:mode==='all'?[42,7,13][index]:'slot-'+index}
        edge=resume(plan,copy(edge.checkpoint),reply)
        remaining.push(edge.requests?.map(({label})=>label)??[])
        if(index===2&&invalid==='stale')return resume(plan,copy(edge.checkpoint),reply)
        if(index===2&&invalid==='count'){
          const altered=copy(plan)
          altered.instructions.find(([op])=>op.endsWith('Requests'))[1].push('extra')
          return resume(altered,copy(edge.checkpoint),{...reply,step:requests[0].step})
        }
        if(index===2&&invalid==='index') return resume(plan,copy(edge.checkpoint),{...reply,step:requests[2].step+1})
      }
      published.push(edge)
      return {edge,remaining}
    }
    settled(plan,both,invalid) {
      const first=start(plan,0)
      const right={kind:'reject',value:'right',step:first.requests[1].step}
      const second=resume(plan,copy(first.checkpoint),right)
      if(invalid)return resume(plan,copy(second.checkpoint),right)
      const result=resume(plan,copy(second.checkpoint),{kind:both?'reject':'resolve',value:both?'left':3,step:second.requests[0].step})
      published.push(result)
      return {remaining:second.requests.map(({label})=>label),result}
    }
    all(plan,denied,invalid) {
      const first=start(plan,0), right={kind:denied?'reject':'resolve',value:denied?'stop':6,step:first.requests[1].step}
      let edge=resume(plan,copy(first.checkpoint),right)
      const remaining=edge.requests??[]
      if(denied) assert.throws(()=>resume(plan,copy(edge.checkpoint),{kind:'resolve',value:3,step:first.requests[0].step}),/Outside/)
      else {
        const last={kind:'resolve',value:3,step:remaining[0].step}
        const snapshot=copy(edge.checkpoint)
        if(invalid) {
          snapshot.requestRace.received[0].value=999
          return resume(plan,snapshot,last)
        }
        edge=resume(plan,snapshot,last)
      }
      const statuses=edge.checkpoint.requestRace.requests.map((r)=>r.status)
      const result=resume(plan,copy(edge.checkpoint),{kind:'resolve',value:8,step:edge.step})
      published.push(result)
      return {remaining,statuses,result}
    }
    any(plan,lastKind,invalid){
      const first=start(plan,0)
      const rejected={kind:'reject',value:'slot-1',step:first.requests[1].step}
      const next=resume(plan,copy(first.checkpoint),rejected)
      const second={kind:lastKind,value:lastKind==='resolve'?9:'slot-0',step:next.requests[0].step}
      const unchanged=copy(next.checkpoint)
      assert.throws(()=>resume(plan,next.checkpoint,rejected),/Outside/)
      assert.deepEqual(next.checkpoint,unchanged)
      if(invalid) {
        const forged=copy(unchanged)
        forged.requestRace.received[0].step=second.step
        return resume(plan,forged,second)
      }
      const cleanup=resume(plan,copy(next.checkpoint),second)
      const result=resume(plan,copy(cleanup.checkpoint),{kind:'resolve',value:8,step:cleanup.step})
      published.push(result)
      return {first:first.requests,remaining:next.requests,result}
    }
    startAudit() {
      assert(!drain)
      const first=runToEdge(startExplicitState(fp,0,{raceOwner:owner}))
      const [loser,winner]=first.requests
      const edge=runToEdge(step(fp,copy(first.state),{kind:'resolve',step:winner.step,value:7}).state)
      assert.throws(()=>startDetachedRaceDrain(fp,copy(edge.state)),/Outside/)
      ownerTerminal=runToEdge(step(fp,copy(edge.state),{kind:'resolve',step:edge.step,value:3}).state).state
      drain=startDetachedRaceDrain(fp,ownerTerminal)
      published.push(ownerTerminal.outcome)
      return {winner:winner.step,loser:loser.step,result:ownerTerminal.outcome}
    }
    audit(delivery,...extra) {
      assert.equal(extra.length,0,'no caller custody')
      assert(drain,'no owned audit lane')
      const original=copy(ownerTerminal)
      const record=drain.deliver(delivery)
      assert.deepEqual(ownerTerminal,original)
      return record
    }
    fn(plan,index,kind,invalid){
      const first=start(plan,0),req=first.requests[index],other=first.requests[1-index]
      const reply={kind,value:kind==='reject'?'failed':7,step:req.step}
      if(invalid==='owner')return resume(plan,copy(first.checkpoint),{...reply,step:first.step})
      const internal=step(plan,copy(first.checkpoint),reply).state
      assert.equal(internal.frame.reaction.kind,'resume-await')
      if(invalid==='internal')return step(plan,copy(internal),reply)
      const cleanup=resume(plan,copy(first.checkpoint),reply)
      assert.equal(cleanup.label,'cleanup')
      if(invalid==='loser')return resume(plan,copy(cleanup.checkpoint),{...reply,step:other.step})
      const result=resume(plan,copy(cleanup.checkpoint),{kind:'resolve',value:3,step:cleanup.step})
      published.push(result)
      return {requests:first.requests,statuses:cleanup.checkpoint.requestRace.requests.map((r)=>r.status),result}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>newHttpBatchRpcResponse(new Request(url,init),endpoint)
  try{
    const rpc=RPC(http('https://fixture.invalid/pending-race'))
    assert.deepEqual(await rpc.capabilities(),[cap,anyCap,allCap,settledCap,boundedCap,sequenceCap,groupsCap,rejectCap,'fixture-function-pending-race/1','fixture-function-pending-any/1','fixture-function-pending-all/1','fixture-function-pending-all-settled/1','fixture-terminal-race-audit/1'])
    for(const wrong of [{occurrence:2},{owner:'./watch.js'},{inputIndex:1}])
      await assert.rejects(async()=>rpc.module(mp,[spec(1),{...spec(0),...wrong}]),/Invalid pending input reply sequence/)
    for(const invalid of ['owner','internal','loser'])
      await assert.rejects(async()=>rpc.fn(fp,1,'resolve',invalid),/Outside/)
    assert.deepEqual(published,[])
    const results=await Promise.all([rpc.module(mp,[spec(1),spec(0)]),rpc.module(mp,[spec(1,false),spec(0)]),
      rpc.fn(fp,1,'resolve',null),rpc.fn(fp,1,'reject',null)])
    for(const [i,{jobs,result}] of results.slice(0,2).entries()){
      assert.deepEqual(jobs.map(({job})=>job.kind),['start','fixture-input','pending-input-reaction','resume','settle','fixture-input','pending-input-reaction'])
      const arrived=(j)=>j.after.records.find(({id})=>id==='./m1.js').pendingRace.aggregate.arrived
      assert.deepEqual(arrived(jobs[1]),[])
      assert.deepEqual(arrived(jobs[2]),[1])
      assert.deepEqual(arrived(jobs[6]),[1,0])
      assert.equal(jobs[3].job.scalar,7)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-pending-race.mjs'),i===0?'reverse-ok':'reverse-reject'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const seen=(xs)=>xs.flatMap(({signals})=>signals.filter(({kind})=>kind==='observe').map(({value})=>value.value))
      const {trace,...completion}=result
      assert.deepEqual({...completion,observed:trace.map(([,n])=>n),beforeDelivery:seen(jobs.slice(0,1)),beforeLoser:seen(jobs.slice(0,5))},native)
    }
    for(const [i,{requests,statuses,result}] of results.slice(2).entries()){
      assert.deepEqual(requests.map(({label})=>label),['a','b'])
      assert.notEqual(requests[0].step,requests[1].step)
      assert.deepEqual(statuses,['detached','settled'])
      let resolveA, settleB
      const a=new Promise(r=>{resolveA=r}), b=new Promise((r,j)=>{settleB=i===0?r:j})
      const native=Promise.race([a,b]).then(value=>({kind:'return',value}),value=>({kind:'throw',value}))
      settleB(i===0?7:'failed')
      await Promise.resolve()
      resolveA(42)
      assert.deepEqual(result,{result:await native,observations:[3]})
    }
    assert.equal(published.length,4)
    await assert.rejects(async()=>rpc.audit({owner,step:0,kind:'reject',value:'late'}),/no owned audit lane/)
    const opened=await rpc.startAudit()
    assert.deepEqual(opened.result,{result:{kind:'return',value:7},observations:[3]})
    const delivery={owner,step:opened.loser,kind:'reject',value:'late'}
    await assert.rejects(async()=>rpc.audit(delivery,opened),/no caller custody/)
    await assert.rejects(async()=>rpc.audit({...delivery,owner:'wrong-owner'}),/Outside/)
    await assert.rejects(async()=>rpc.audit({...delivery,step:opened.winner}),/Outside/)
    assert.deepEqual(await rpc.audit(delivery),
      {kind:'detached-race-delivery',owner,step:opened.loser,settled:{kind:'reject',value:'late'}})
    await assert.rejects(async()=>rpc.audit(delivery),/Outside/)
    assert.equal(published.length,5)
    await assert.rejects(async()=>rpc.any(anyFp,'resolve',true),/Outside/)
    await assert.rejects(async()=>rpc.module(anyMp,[spec(1,false),spec(1)],anyCap),/Invalid pending input reply sequence/)
    assert.equal(published.length,5)
    const mixed=await Promise.all([rpc.module(anyMp,[spec(1,false),spec(0)],anyCap),
      rpc.module(anyMp,[spec(1,false),spec(0,false)],anyCap),rpc.any(anyFp,'resolve',false),rpc.any(anyFp,'reject',false)])
    for(const [i,{jobs,result}] of mixed.slice(0,2).entries()){
      assert.deepEqual(jobs.map(({job})=>job.kind),['start','fixture-input','pending-input-reaction','fixture-input','pending-input-reaction','resume','settle'])
      assert.deepEqual(jobs[2].after.queue,[])
      assert.equal(jobs[2].after.records.find(({id})=>id==='./m1.js').pendingRace.aggregate.settled,false)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-pending-any.mjs'),i===0?'recover':'reject'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const {trace,...completion}=result
      const beforeLast=jobs.slice(0,3).flatMap(({signals})=>signals.filter(({kind})=>kind==='observe').map(({value})=>value.value))
      assert.deepEqual({...completion,beforeLast,observed:trace.map(([,n])=>n)},native)
      assert.deepEqual(jobs[5].job.scalar,native.rejection??42)
    }
    for(const [i,{first,remaining,result}] of mixed.slice(2).entries()){
      assert.deepEqual(remaining,[first[0]])
      let settleA,rejectA,rejectB
      const a=new Promise((r,j)=>{settleA=r;rejectA=j}),b=new Promise((_,j)=>{rejectB=j})
      const native=Promise.any([a,b]).then(value=>({kind:'return',value}),
        error=>({kind:'throw',value:null,error:error.name,errors:error.errors}))
      rejectB('slot-1')
      await Promise.resolve()
      if(i===0)settleA(9);else rejectA('slot-0')
      assert.deepEqual(result,{result:await native,observations:[8]})
    }
    assert.equal(published.length,9)
    await assert.rejects(async()=>rpc.all(allFps[0],false,true),/Outside/)
    await assert.rejects(async()=>rpc.module(allMp,[spec(1),{...spec(0),occurrence:2}],allCap),/Invalid pending input reply sequence/)
    assert.equal(published.length,9)
    const joined=await Promise.all([rpc.module(allMp,[spec(1),spec(0)],allCap),
      rpc.module(allMp,[spec(1,false),spec(0)],allCap),
      rpc.all(allFps[0],false,false),rpc.all(allFps[1],false,false),rpc.all(allFps[0],true,false)])
    for(const [i,{jobs,result}] of joined.slice(0,2).entries()){
      const kinds=jobs.map(({job})=>job.kind)
      assert.deepEqual(kinds,i===0?['start','fixture-input','pending-input-reaction','fixture-input','pending-input-reaction','resume','settle']:
        ['start','fixture-input','pending-input-reaction','resume','settle','fixture-input','pending-input-reaction'])
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-pending-all.mjs'),i===0?'success':'reject'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const {trace,output,...completion}=result
      const last=kinds.lastIndexOf('fixture-input')
      const beforeLast=jobs.slice(0,last).flatMap(({signals})=>signals.filter(({kind})=>kind==='observe').map(({value})=>value.value))
      const body=jobs.find(({job})=>job.kind==='resume')
      assert.deepEqual({...completion,beforeLast,observed:trace.map(([,n])=>n),...(i===0?{payload:body.job.payload}:{})},native)
      if(i===0)assert.deepEqual(body.job.payload,[42,7])
    }
    for(const [i,{remaining,statuses,result}] of joined.slice(2).entries()){
      const denied=i===2
      let settleA,settleB
      const a=new Promise(r=>{settleA=r}),b=new Promise((r,j)=>{settleB=denied?j:r})
      const native=Promise.all([a,b]).then(values=>({kind:'return',value:values[i]}),value=>({kind:'throw',value}))
      settleB(denied?'stop':6)
      await Promise.resolve()
      settleA(3)
      assert.deepEqual(statuses,denied?['detached','settled']:['settled','settled'])
      assert.deepEqual(remaining.map(({label})=>label),denied?[]:['a'])
      assert.deepEqual(result,{result:await native,observations:[8]})
    }
    assert.equal(published.length,14)
    await assert.rejects(async()=>rpc.module(settledMp,[spec(1,false),spec(1)],settledCap),/Invalid pending input reply sequence/)
    await assert.rejects(async()=>rpc.module(settledMp,[spec(1,false),spec(0)],settledCap,true),/prefix mismatch/)
    await assert.rejects(async()=>rpc.settled(settledFps[0],true,true),/Outside/)
    assert.equal(published.length,14)
    const settled=await Promise.all([rpc.module(settledMp,[spec(1,false),spec(0)],settledCap),
      rpc.module(settledMp,[spec(1,false),spec(0,false)],settledCap),
      ...[false,true].flatMap((both)=>settledFps.map((p)=>rpc.settled(p,both,false)))])
    for(const [i,{jobs,result}] of settled.slice(0,2).entries()){
      assert.deepEqual(jobs.map(({job})=>job.kind),['start','fixture-input','pending-input-reaction','fixture-input','pending-input-reaction','resume','settle'])
      assert.deepEqual(jobs[2].after.queue,[])
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-pending-all-settled.mjs'),i===0?'mixed':'both'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const {trace,...completion}=result
      assert.deepEqual({...completion,beforeLast:trace.slice(0,jobs[2].after.observationCount).map(([,n])=>n),
        observed:trace.map(([,n])=>n),payload:jobs[5].job.payload},native)
      assert.equal(result.status,'ok')
    }
    for(const [i,{remaining,result}] of settled.slice(2).entries()){
      let settleA,rejectB
      const a=new Promise((r,j)=>{settleA=i>=2?j:r}),b=new Promise((_,j)=>{rejectB=j})
      const native=Promise.allSettled([a,b])
      rejectB('right');await Promise.resolve();settleA(i>=2?'left':3)
      assert.deepEqual(remaining,['a'])
      assert.deepEqual(result,{result:{kind:'return',value:(await native)[i%2].status},observations:[]})
    }
    const descriptors=['race','any','all','allSettled'].map((mode)=>({mode,
      journal:[[1,mode==='race'||mode==='all',7],[0,mode==='all'||mode==='any',42]]}))
    for(const {mode,journal} of descriptors){
      const prefixes=await Promise.all([0,1,2].map(n=>rpc.prefix(mode,journal.slice(0,n))))
      const deliver=[]
      const promises=[0,1].map(i=>new Promise((resolve,reject)=>{deliver[i]={resolve,reject}}))
      const native=Promise[mode](promises).then(payload=>({fulfilled:true,payload}),
        error=>({fulfilled:false,payload:error instanceof AggregateError?{name:error.name,errors:error.errors}:error}))
      for(const [i,fulfilled,value] of journal){
        deliver[i][fulfilled?'resolve':'reject'](value)
        await Promise.resolve()
      }
      assert.deepEqual(prefixes.map(({state})=>state.arrived),[[],[1],[1,0]])
      assert.deepEqual(prefixes.filter((p)=>p.completion).map((p)=>p.completion),[await native])
    }
    await assert.rejects(async()=>rpc.prefix('race',[[1,true,7],[1,false,42]]),/Invalid/)
    assert.equal(published.length,20)
    const replies3=(ok)=>[2,0,1].map((inputIndex)=>({...spec(inputIndex,ok),value:[42,7,13][inputIndex]}))
    for(const bad of ['stale','count','index'])await assert.rejects(async()=>rpc.three(threeFp[0],'all',bad),/Outside/)
    await assert.rejects(async()=>rpc.module(threeMp[0],replies3(true).slice(0,2),boundedCap),/Invalid pending input reply sequence/)
    await assert.rejects(async()=>rpc.module({...threeMp[0],format:anyCap},replies3(true),anyCap),/Invalid linked bounded pending aggregate await/)
    assert.equal(published.length,20)
    const triples=await Promise.all([rpc.module(threeMp[0],replies3(true),boundedCap),rpc.module(threeMp[1],replies3(false),boundedCap),
      rpc.three(threeFp[0],'all',null),rpc.three(threeFp[1],'any',null)])
    for(const [i,{jobs,result}] of triples.slice(0,2).entries()){
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-pending-three.mjs'),i===0?'all':'any'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const {trace,...completion}=result, observed=trace.map(([,v])=>v)
      const prefixes=[0,2,4,6].map(n=>jobs[n].after.records.find(({id})=>id==='./m1.js').pendingRace.aggregate.arrived)
      assert.deepEqual(prefixes,[[],[2],[2,0],[2,0,1]])
      assert.deepEqual({...completion,observed,before:[0,2,4].map(n=>observed.slice(0,jobs[n].after.observationCount)),
        ...(i===0?{payload:jobs[7].job.payload}:{})},native)
    }
    for(const [i,{edge,remaining}] of triples.slice(2).entries()){
      const send=[]
      const promises=[0,1,2].map((n)=>new Promise((r,j)=>{send[n]=i===0?()=>r([42,7,13][n]):()=>j('slot-'+n)}))
      const native=Promise[i===0?'all':'any'](promises).then(v=>({kind:'return',value:v[2]}),
        error=>({kind:'throw',value:null,error:error.name,errors:error.errors}))
      for(const index of [2,0,1]){send[index]();await Promise.resolve()}
      assert.deepEqual(remaining,[['a','b'],['b'],[]])
      assert.deepEqual(edge,{result:await native,observations:[]})
    }
    assert.equal(published.length,24)
    await assert.rejects(async()=>rpc.moduleSequence(seqMp,[seqReplies[2],seqReplies[0],seqReplies[1],seqReplies[3]]),/inactive or busy owner/)
    await assert.rejects(async()=>rpc.moduleSequence(seqMp,seqReplies,true),/prefix mismatch/)
    assert.equal(published.length,24)
    const [first,moduleSequence]=await Promise.all([rpc.startSequence(),rpc.moduleSequence(seqMp,seqReplies)])
    assert.deepEqual(moduleSequence.sites,[{owner:'./m1.js',occurrence:1,mode:'race',count:2},
      {owner:'./m1.js',occurrence:2,mode:'all',count:2}])
    const {jobs:seqJobs,result:seqResult}=moduleSequence
    const sequenceOwner=(i)=>seqJobs[i].after.records.find(({id})=>id==='./m1.js')
    assert.deepEqual(sequenceOwner(5).pendingSequence.map(({aggregate})=>aggregate.arrived),[[1,0],[]])
    assert.deepEqual(sequenceOwner(7).pendingSequence.map(({aggregate})=>aggregate.arrived),[[1,0],[1]])
    assert.deepEqual(seqJobs[10].job.payload,[99,13])
    for(const job of seqJobs.slice(0,-1))assert.equal(job.after.records.find(({id})=>id==='./m0.js').pending,1)
    const nativeModule=JSON.parse(execFileSync('node',['--max-old-space-size=32',
      resolve(root,'two-chord/ring-esm-fixtures/native-pending-sequence.mjs')],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    const observed=seqResult.trace.map(([,v])=>v),until=(i)=>observed.slice(0,seqJobs[i].after.observationCount)
    assert.deepEqual({before:until(0),between:until(3),afterLoser:until(5),halfSecond:until(7),observed,latest:seqResult.output.value},nativeModule)
    const firstReply={kind:'resolve',step:first.requests[1].step,value:5}
    const second=await rpc.resumeSequence(firstReply)
    assert.deepEqual(second.requests.map(({label})=>label),first.requests.map(({label})=>label))
    assert.equal(new Set([...first.requests,...second.requests].map(({step})=>step)).size,4)
    for(const req of first.requests)
      await assert.rejects(async()=>rpc.resumeSequence({...firstReply,step:req.step}),/Outside/)
    const remaining=await rpc.resumeSequence({kind:'resolve',step:second.requests[1].step,value:7})
    assert.equal(remaining.checkpoint.requestRaceHistory[0].winner,firstReply.step)
    const late={kind:'resolve',step:remaining.requests[0].step,value:4}
    const forged=copy(remaining.checkpoint)
    forged.requestRaceHistory[0].winner=late.step
    await assert.rejects(async()=>rpc.resumeSequence(late,forged),/Outside/)
    assert.equal(published.length,25)
    const cleanup=await rpc.resumeSequence(late)
    assert.equal(cleanup.label,'cleanup')
    const result=await rpc.resumeSequence({kind:'resolve',step:cleanup.step,value:9})
    const tape=[], requests=[]
    const pause=(label)=>new Promise(resolve=>requests.push({label,resolve}))
    const native=async()=>{
      try { const cell=await Promise.race([pause('a'),pause('b')]);tape.push(cell)
        return cell+(await Promise.all([pause('a'),pause('b')]))[1]
      }finally{tape.push(await pause('cleanup'))}
    }
    const completion=native()
    requests[1].resolve(5)
    for(let n=0;requests.length<4&&n<8;n++) await Promise.resolve()
    requests[3].resolve(7);requests[2].resolve(4)
    for(let n=0;requests.length<5&&n<8;n++) await Promise.resolve()
    requests[4].resolve(9)
    assert.deepEqual(result,{result:{kind:'return',value:await completion},observations:tape})
    assert.deepEqual(result,{result:{kind:'return',value:12},observations:[5,9]})
    assert.equal(published.length,26)
    const arrivals=[seqReplies[2],seqReplies[3],seqReplies[0],seqReplies[1]]
    await assert.rejects(async()=>rpc.moduleSequence(groupsMp,arrivals,true,groupsCap),/prefix mismatch/)
    await assert.rejects(async()=>rpc.moduleSequence(groupsMp,[{...arrivals[0],fulfilled:false},...arrivals.slice(1)],false,groupsCap),/only fulfillment fixtures/)
    assert.equal(published.length,26)
    const [initialOverlap,groups]=await Promise.all([rpc.startOverlap(),rpc.moduleSequence(groupsMp,arrivals,false,groupsCap)])
    assert.deepEqual(groups.sites.map(({label,occurrence})=>[label,occurrence]),[['a',1],['b',2]])
    const moduleGroup=(n)=>groups.jobs[n].after.records.find(({id})=>id==='./m1.js').pendingSequence
    assert.deepEqual(moduleGroup(4).map(({aggregate,waiting})=>[aggregate.settled,waiting]),[[false,true],[true,false]])
    assert.deepEqual(groups.jobs[4].after.queue,[])
    assert.deepEqual(groups.jobs.slice(9).map(({job})=>[job.kind,job.payload]),
      [['resume',[42,7]],['resume',[99,13]],['settle',undefined]])
    for(const job of groups.jobs.slice(0,-1))assert.equal(job.after.records.find(({id})=>id==='./m0.js').pending,1)
    const moduleObserved=groups.result.trace.map(([,v])=>v)
    const moduleUntil=(i)=>moduleObserved.slice(0,groups.jobs[i].after.observationCount)
    const nativeGroups=JSON.parse(execFileSync('node',['--max-old-space-size=32',
      resolve(root,'two-chord/ring-esm-fixtures/native-pending-groups.mjs')],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    assert.deepEqual({before:moduleUntil(0),afterB:moduleUntil(4),halfA:moduleUntil(6),
      observed:moduleObserved,latest:groups.result.output.value},nativeGroups)
    assert.deepEqual(initialOverlap.requests.map(({label,group})=>[label,group]),[['x',0],['y',0],['x',1],['y',1]])
    const incoming={step:initialOverlap.requests[3].step,kind:'resolve',value:7}
    const deferred=await rpc.resumeOverlap(incoming)
    assert.equal(deferred.step,initialOverlap.step)
    assert.equal(deferred.checkpoint.frame.pc,initialOverlap.checkpoint.frame.pc)
    assert.deepEqual(deferred.requests,initialOverlap.requests.slice(0,2))
    assert.deepEqual(deferred.checkpoint.overlap[1].settled,incoming)
    assert.deepEqual(deferred.checkpoint.cells,{entry:1})
    assert.deepEqual(deferred.checkpoint.tape,[])
    await assert.rejects(async()=>rpc.resumeOverlap(incoming),/Outside/)
    const swapped=copy(deferred.checkpoint)
    swapped.overlap.reverse()
    const current={step:deferred.requests[0].step,kind:'resolve',value:5}
    await assert.rejects(async()=>rpc.resumeOverlap(current,swapped),/Outside/)
    assert.equal(published.length,27)
    const afterOverlap=await rpc.resumeOverlap(current)
    assert.equal(afterOverlap.label,'cleanup')
    const completed=await rpc.resumeOverlap({step:afterOverlap.step,kind:'resolve',value:9})
    const overlapRequests=[],overlapTape=[]
    const delay=()=>new Promise(r=>overlapRequests.push(r))
    const nativeOverlap=async()=>{
      try{
        const a=Promise.race([delay(),delay()]),b=Promise.race([delay(),delay()])
        const cell=await a;overlapTape.push(cell);return cell+await b
      }finally{overlapTape.push(await delay())}
    }
    const nativeCompletion=nativeOverlap()
    overlapRequests[3](7);await Promise.resolve()
    overlapRequests[0](5)
    for(let n=0;overlapRequests.length<5&&n<10;n++)await Promise.resolve()
    overlapRequests[4](9)
    assert.deepEqual(completed,{result:{kind:'return',value:await nativeCompletion},observations:overlapTape})
    assert.equal(published.length,28)
    await assert.rejects(async()=>rpc.moduleSequence(rejectedMp,arrivals,false,rejectCap),/Expected supervised B rejection/)
    const rejection=[{...arrivals[0],fulfilled:false},...arrivals.slice(1)]
    const [startRejected,rejectedModule]=await Promise.all([rpc.startSupervised(),
      rpc.moduleSequence(rejectedMp,rejection,false,rejectCap)])
    const afterB=rejectedModule.jobs[4]
    assert.deepEqual(afterB.after.records.find(({id})=>id==='./m1.js').pendingSequence.map(({waiting,completion})=>[waiting,completion]),
      [[true,null],[false,{fulfilled:false,payload:13}]])
    assert.deepEqual(afterB.after.queue,[])
    assert.deepEqual(rejectedModule.jobs[9].job.payload,[42,7])
    assert.equal(rejectedModule.jobs[10].job.scalar,13)
    assert.equal(rejectedModule.jobs[10].job.outcome,false)
    assert.equal(rejectedModule.jobs[11].transitions.some(([tag])=>tag==='release'),false)
    assert.equal(rejectedModule.result.output,undefined)
    const nativeRejected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--unhandled-rejections=strict',
      resolve(root,'two-chord/ring-esm-fixtures/native-pending-groups-rejection.mjs')],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    const {trace: rTrace,...rResult}=rejectedModule.result
    const rObserved=rTrace.map(([,v])=>v),rUntil=(i)=>rObserved.slice(0,rejectedModule.jobs[i].after.observationCount)
    assert.deepEqual({...rResult,before:rUntil(0),afterB:rUntil(4),halfA:rUntil(6),observed:rObserved},nativeRejected)
    const futureFailure={kind:'reject',step:startRejected.requests[3].step,value:'future'}
    const deferredFailure=await rpc.resumeSupervised(futureFailure)
    assert.equal(deferredFailure.step,startRejected.step)
    assert.equal(deferredFailure.checkpoint.frame.pc,startRejected.checkpoint.frame.pc)
    assert.deepEqual(deferredFailure.checkpoint.tape,[])
    await assert.rejects(async()=>rpc.resumeSupervised(futureFailure),/Outside/)
    const {reason,beforeCatch,edge}=await rpc.consumeSupervised({kind:'resolve',step:deferredFailure.requests[0].step,value:5})
    assert.deepEqual([reason,beforeCatch,edge.label,edge.checkpoint.tape],['future',[5],'cleanup',[5,15]])
    const outcome=await rpc.resumeSupervised({kind:'resolve',step:edge.step,value:9})
    const nativeTape=[],nativeRequests=[]
    const delayRejected=()=>new Promise((r,j)=>nativeRequests.push({r,j}))
    const testNative=async()=>{
      let cell=1
      try{
        const a=Promise.race([delayRejected(),delayRejected()]),b=Promise.race([delayRejected(),delayRejected()])
        void b.catch(()=>{})
        cell=await a;nativeTape.push(cell);return cell+await b
      } catch(e){assert.equal(e,'future');nativeTape.push(cell+10);return cell+20}
      finally{nativeTape.push(await delayRejected())}
    }
    const nativeOutcome=testNative()
    nativeRequests[3].j('future');await Promise.resolve()
    nativeRequests[0].r(5)
    for(let n=0;nativeRequests.length<5&&n<15;n++)await Promise.resolve()
    nativeRequests[4].r(9)
    assert.deepEqual(outcome,{result:{kind:'return',value:await nativeOutcome},observations:nativeTape})
    assert.equal(published.length,30)
  }finally{globalThis.fetch=saved}
})

for(const mode of ['alias','reference','cycle','computed','adopt-computed','array']) test(`bounded heap identity survives wire pause: ${mode}`,async()=>{
  const array=mode==='array'
  const cycle=mode==='cycle',reference=mode==='reference',adopt=mode==='adopt-computed',computed=mode==='computed'||adopt
  const {lowerPause}=await load('stepped-function/portable-pause.mjs')
  const {startSteppedPauseFunction:start,stepExplicitState:step}=await load('stepped-function/portable-step-state.mjs')
  const source=array
    ? "export async function run(cell){try{const a=[null,cell], b=a; observe(0 in a); observe(delete b[0]); observe(0 in a); b[0]=await pause('fill'); observe(0 in a); observe(a.length); return a[0]+a[1];}finally{observe(cell);}}"
    : computed
    ? "export async function run(cell){try{const a={score:cell}, b=a; b[(cell = cell + 1) < 10 ? 'score' : 'missing'] = cell + await pause('delta'); return a['score'];}finally{observe(cell);}}"
    : cycle
    ? "export async function run(cell){try{const a={score:cell}, b={score:cell,link:a}, c=b; a.link=b; observe(a.link.link===a); observe(c.link.link===c); a.link.link.score = await pause('delta'); return a.score + c.score;}finally{observe(cell);}}"
    : reference
    ? "export async function run(cell){try{const a={score:cell}, b={score:cell,link:a}, c=b; observe(a.score === b.score); observe(a === b); observe(c===b); observe(c.link===a); c.link.score = a.score + await pause('delta'); return a.score + b.score;}finally{observe(cell);}}"
    : "export async function run(cell){try{const a={score:cell}, b=a; observe(a === b); b.score = b.score + await pause('delta'); return a.score;}finally{observe(cell);}}"
  const options={functionPort:true,settledAwait:true}
  const plan=lowerPause(adopt?source.replace('< 10','< 60'):source,options)
  const cap='fixture-function-heap-alias/1'
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile}=await load('two-chord/static-esm-graph.mjs')
  const {linkedIntrinsicBindFormat:bindCap,linkedIntrinsicBindChainFormat:chainCap,linkedIntrinsicBindAdoptionFormat:adoptCap,linkedIntrinsicPromiseFormat:oldCap,lowerLinkedModuleEnvelope:lower,
    createLinkedModuleStepper:stepper,describeLinkedModuleCapability:describe}=await load('two-chord/linked-module-envelope.mjs')
  const names=adopt?['bind-adopt-init','bind-adopt-recover','bind-adopt-reject']:cycle?['bind-chain-init','bind-chain-recover','bind-chain-throw']:
    ['bind-init-ok','bind-init-reject','bind-write-ok','bind-write-reject']
  const plans=reference||cycle||adopt?names.map((dir)=>lower(compile(Object.fromEntries(
    ['c','watch','sibling','m0','m1','m2','m3'].map((m)=>['./'+m+'.js',
      readFileSync(resolve(root,'two-chord/ring-esm-fixtures',dir,m+'.js'),'utf8')])),
    './c.js',{asyncDag:adopt?'intrinsic-bind-adoption-scc':cycle?'intrinsic-bind-chain-scc':'intrinsic-bind-scc',namespaces:true}))):[]
  const port={module:'./c.js',export:'latest',cell:'./m1.js:val',type:'number'}
  const published=[]
  if(array)assert.throws(()=>lowerPause(source.replace('a[0]+a[1]','a'),options),/Outside/)
  if(!array)for(const unsupported of [source.replace('score:cell','get score(){return cell;}'),
    computed?source.replace("a['score']","a['__proto__']"):cycle?source.replace('return a.score + c.score','return a'):reference?source.replace('link:a','link:b'):source.replace('return a.score','return a')])assert.throws(()=>lowerPause(unsupported,options),/Outside/)
  let owner, declaredInput
  class Endpoint extends RpcTarget{
    capabilities(){return [cap,bindCap,chainCap,adoptCap]}
    module(plan){
      assert.equal(describe(plan).capability,adopt?adoptCap:cycle?chainCap:bindCap)
      const m=stepper(plan,{exportRead:port}),jobs=[]
      for(let job=m.step();job;job=m.step())jobs.push(job)
      const result=m.result()
      if((cycle||adopt)&&result.output?.value===49)declaredInput=result.output
      published.push(result)
      return {jobs,result}
    }
    startDeclared(version,...supplied) {
      assert.equal(version,cap)
      assert.equal(supplied.length,0,'caller cannot supply declared input')
      assert.deepEqual(declaredInput,{...port,value:49})
      assert(!owner)
      owner=start(plan,declaredInput.value)
      return copy(owner)
    }
    start(version,input){
      assert.equal(version,cap)
      assert(!owner)
      owner=start(plan,input)
      return copy(owner)
    }
    resume(version,snapshot,reply){
      assert.equal(version,cap)
      assert(owner,'no active owner')
      let current=step(plan,snapshot,reply)
      assert.deepEqual(snapshot,owner.checkpoint,'not the owned checkpoint')
      for(let n=0;n<30&&current.kind==='continue';n++)current=step(plan,current.state)
      assert.equal(current.kind,'complete')
      owner=null
      published.push(current.state.outcome)
      return {heap:current.state.heap,outcome:current.state.outcome}
    }
  }
  const saved=globalThis.fetch, endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>newHttpBatchRpcResponse(new Request(url,init),endpoint)
  try{
    const rpc=RPC(http('https://fixture.invalid/heap-alias'))
    assert.deepEqual(await rpc.capabilities(),[cap,bindCap,chainCap,adoptCap])
    await assert.rejects(async()=>rpc.start(cap,{score:4}),/Outside/)
    if(computed)await assert.rejects(async()=>rpc.start(cap,adopt?60:10),/Outside/)
    let chainResults=[]
    if(cycle||adopt) {
      await assert.rejects(async()=>rpc.startDeclared(cap,4),/caller cannot supply/)
      await assert.rejects(async()=>rpc.module({...plans[0],format:adopt?chainCap:bindCap}),/Invalid linked intrinsic awaited binding/)
      assert.deepEqual(published,[])
      chainResults=await Promise.all(plans.map((m)=>rpc.module(m)))
      for(const [i,{jobs,result}] of chainResults.entries()){
        const stages=i===0?2:1, before=i===0?{kind:'uninitialized'}:{kind:'number',value:1}
        const read=(j)=>j.after.cells.find(({id})=>id===port.cell).contents
        assert.deepEqual(jobs.map(({job})=>job.kind),adopt?
          ['start','then','adopt','forward',...(i===1?['then']:[]),'resume','settle']:
          ['start',...Array(stages).fill('then'),'resume','settle'])
        if(adopt) {
          const sites=new Set(jobs.slice(1,-1).map(({job})=>job.bindingInstruction))
          assert.equal(sites.size,1)
          assert(Number.isInteger([...sites][0]))
        }
        for(const j of jobs.slice(0,-2))assert.deepEqual(read(j),before)
        assert.deepEqual(read(jobs.at(-2)),i===2?before:{kind:'number',value:[49,47][i]})
        assert.equal(jobs.at(-2).after.records.find(({id})=>id==='./m0.js').pending,1)
        const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
          resolve(root,'two-chord/ring-esm-fixtures',adopt?'native-await-adoption-binding.mjs':'native-await-binding.mjs'),names[i]],
          {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
        const {trace,output,...completion}=result
        const {bodyAt,...expected}=native
        assert.deepEqual({...completion,observed:trace.map(([,n])=>n),...(output?{latest:output.value}:{})},expected)
        if(i===2)assert.equal(output,undefined)
      }
    }
    const prior=chainResults.map(({result})=>result)
    const input=cycle||adopt?49:array?3:4
    const edge=cycle||adopt?await rpc.startDeclared(cap):await rpc.start(cap,input)
    assert.equal(edge.label,array?'fill':'delta')
    const heap=(value)=>array ? {bindings:[0,0],objects:[{id:0,kind:'array',length:2,
      slots:[value===null?{present:false}:{present:true,value},{present:true,value:input}]}]} : reference||cycle ? {bindings:[0,1,1],objects:[
      {id:0,field:'score',value,...(cycle?{reference:{field:'link',target:1}}:{})},{id:1,field:'score',value:input,reference:{field:'link',target:0}},
    ]} : {bindings:[0,0],objects:[{id:0,field:'score',value}]}
    assert.deepEqual(edge.checkpoint.heap,heap(array?null:input))
    assert.deepEqual(edge.checkpoint.frame.operands,cycle||array?[]:[computed?input+1:4])
    assert.deepEqual(edge.checkpoint.tape,array?[true,true,false]:computed?[]:cycle?[true,true]:reference?[true,false,true,true]:[true])
    const reply={kind:'resolve',value:cycle?9:reference?3:7,step:edge.step}
    if(computed){
      assert.deepEqual(edge.checkpoint.frame.heapTarget,{id:0,key:'score'})
      assert.deepEqual(edge.checkpoint.cells,{entry:input+1})
      for(const target of [{id:1,key:'score'},{id:0,key:'missing'}]){
        const bad=copy(edge.checkpoint);bad.frame.heapTarget=target
        await assert.rejects(async()=>rpc.resume(cap,bad,reply),/Outside/)
      }
    }
    const mutations=array?[(h)=>{h.objects[0].length=1},(h)=>{h.objects[0].slots[0]={present:true,value:null}}]:cycle?[(h)=>{h.objects[0].reference.target=0},(h)=>{h.objects[0].reference.target=2}]:reference?[(h)=>{h.objects[1].reference.target=1},(h)=>{h.bindings[2]=0}]:
      [(h)=>{h.bindings[1]=1},(h)=>{h.objects[0].id=1},(h)=>{h.objects[0].value=99}]
    for(const mutate of mutations){
      const forged=copy(edge.checkpoint)
      mutate(forged.heap)
      await assert.rejects(async()=>rpc.resume(cap,forged,reply),/Outside/)
      assert.deepEqual(published,prior)
    }
    const observations=[]
    const native=async(cell)=>{
      if(array){
        try{
          const a=[null,cell],b=a
          observations.push(0 in a,delete b[0],0 in a)
          b[0]=await Promise.resolve(7)
          observations.push(0 in a,a.length)
          return a[0]+a[1]
        }finally{observations.push(cell)}
      }
      if(computed){
        try{
          const a={score:cell},b=a
          b[(cell=cell+1)<(adopt?60:10)?'score':'missing']=cell+await Promise.resolve(7)
          return a.score
        }finally{observations.push(cell)}
      }
      if(cycle){
        try{const a={score:cell},b={score:cell,link:a},c=b;a.link=b
          observations.push(a.link.link===a,c.link.link===c)
          a.link.link.score=await Promise.resolve(9)
          return a.score+c.score
        }finally{observations.push(cell)}
      }
      if(reference) {
        try{const a={score:cell},b={score:cell,link:a},c=b
          observations.push(a.score===b.score,a===b,c===b,c.link===a)
          c.link.score=a.score+await Promise.resolve(3)
          return a.score+b.score
        }finally{observations.push(cell)}
      }
      try{const a={score:cell},b=a;observations.push(a===b);b.score=b.score+await Promise.resolve(7);return a.score}
      finally{observations.push(cell)}
    }
    const expected={result:{kind:'return',value:await native(input)},observations}
    if(reference)await assert.rejects(async()=>rpc.module({...plans[0],format:oldCap}),/Invalid linked intrinsic awaited binding/)
    assert.deepEqual(published,prior)
    const [heapResult,...bindings]=await Promise.all([rpc.resume(cap,copy(edge.checkpoint),reply),...(reference?plans:[]).map((m)=>rpc.module(m))])
    assert.deepEqual(heapResult,{heap:heap(array?7:computed?input+8:cycle?9:reference?7:11),outcome:expected})
    for(const [i,{jobs,result}] of bindings.entries()){
      const before=i<2?{kind:'uninitialized'}:{kind:'number',value:1}
      const read=(j)=>j.after.cells.find(({id})=>id===port.cell).contents
      assert.deepEqual(jobs.map(({job})=>job.kind),['start','resume','settle'])
      assert.deepEqual(read(jobs[0]),before)
      assert.deepEqual(read(jobs[1]),i%2===0?{kind:'number',value:42}:before)
      assert.equal(jobs[1].after.records.find(({id})=>id==='./m0.js').pending,1)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-await-binding.mjs'),names[i]],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const {trace,output,...completion}=result
      assert.deepEqual({...completion,observed:trace.map(([,v])=>v),...(output?{latest:output.value}:{})},native)
    }
    await assert.rejects(async()=>rpc.resume(cap,copy(edge.checkpoint),reply),/no active owner/)
    assert.deepEqual(published,[...prior,expected,...bindings.map(({result})=>result)])
  }finally{globalThis.fetch=saved}
})

test('declared aggregate projection feeds deletion and paused recreation without early publication',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile}=await load('two-chord/static-esm-graph.mjs')
  const {linkedIntrinsicBindProjectionFormat:cap,linkedIntrinsicBindStatusFormat:statusCap,lowerLinkedModuleEnvelope:lower,createLinkedModuleStepper:stepper,
    describeLinkedModuleCapability:describe}=await load('two-chord/linked-module-envelope.mjs')
  const {lowerPause}=await load('stepped-function/portable-pause.mjs')
  const {startSteppedPauseFunction:start,stepExplicitState:step,booleanReplyFormat}=await load('stepped-function/portable-step-state.mjs')
  const names=['bind-all-first','bind-all-second','bind-all-reject','bind-settled-value','bind-settled-reason','bind-status-value','bind-status-reason','bind-boolean-value','bind-boolean-reason']
  const modules=names.map((dir)=>lower(compile(Object.fromEntries(
    ['c','watch','sibling','m0','m1','m2','m3'].map((m)=>['./'+m+'.js',
      readFileSync(resolve(root,'two-chord/ring-esm-fixtures',dir,m+'.js'),'utf8')])),
    './c.js',{asyncDag:/^bind-(status|boolean)-/.test(dir)?'intrinsic-bind-status-scc':'intrinsic-bind-projection-scc',namespaces:true})))
  const fns=[false,true].map((computed)=>lowerPause("export async function run(cell){try{const a={score:cell},b=a; delete a.score; "+
    (computed?"b['score'] = await pause('rhs')":"b.score = await pause('rhs') && null")+
    "; observe('score' in a); observe(a.score); await pause('after'); return a.score;}catch{return 99;}finally{observe(cell);}}",
    {functionPort:true,settledAwait:true}))
  const array=lowerPause("export async function run(cell){try{const a=[null,cell], b=a; observe(0 in a); observe(delete b[0]); observe(0 in a); b[0]=await pause('fill'); observe(0 in a); observe(a.length); return a[0]+a[1];}finally{observe(cell);}}",{functionPort:true,settledAwait:true})
  const port={module:'./c.js',export:'latest',cell:'./m1.js:val',type:'number'}
  const published=[],outputs=new Map()
  const {lowerValues,runValuesFunction}=await load('portable-values-v6.mjs')
  const statusFn=lowerValues("export function run(status){observe(status);return status === 'rejected';}",{functionPort:true})
  const boolFn=lowerValues("export function run(flag){observe(flag);observe(flag === 1);return flag === true;}",{functionPort:true})
  const rawBool=lowerPause("export async function run(cell){try{const a=[cell,null,8], b=a; cell = (b.length = await pauseBoolean('rhs')); observe(b.length); await pause('check'); return cell;}finally{observe(cell);}}",
    {functionPort:true,settledAwait:true})
  const nullLength=lowerPause("export async function run(cell){try{const a=[cell,null,8], b=a; observe(b.length = null); await pause('check'); return a.length;}finally{observe(cell);}}",
    {functionPort:true,settledAwait:true})
  const statusPorts=new Map()
  let current,settledReason
  class Endpoint extends RpcTarget{
    capabilities(){return [cap,statusCap,'fixture-delete-recreate/1','fixture-string-values/1']}
    module(plan,numeric=false){
      const actual=describe(plan).capability
      assert([cap,statusCap].includes(actual))
      const status=actual===statusCap
      const boolean=modules.slice(7).some((candidate)=>JSON.stringify(plan)===JSON.stringify(candidate))
      const m=stepper(plan,{exportRead:{...port,type:numeric? (numeric==='string'?'string':'number'):
        boolean?'boolean':status?'string':'number'}}),jobs=[]
      for(let job=m.step();job;job=m.step())jobs.push(job)
      const result=m.result()
      if(status&&result.output)statusPorts.set(plan.entry+':'+JSON.stringify(plan),result.output)
      if(!status&&result.output)outputs.set(result.output.value,result.output)
      if(!status&&jobs.at(-2).job.payload?.every((x)=>x?.status==='rejected'))settledReason=result.output
      published.push(result)
      return {jobs,result}
    }
    consumeStatus(plan,...supplied){
      assert.equal(supplied.length,0,'no caller scalar')
      const output=statusPorts.get(plan.entry+':'+JSON.stringify(plan))
      assert(output&&['string','boolean'].includes(output.type),'no declared status')
      const result=runValuesFunction(output.type==='boolean'?boolFn:statusFn,output.value)
      published.push(result)
      return result
    }
    startCoercion(modulePlan,...supplied) {
      assert.equal(supplied.length,0,'no caller scalar')
      const output=modulePlan===null?null:statusPorts.get(modulePlan.entry+':'+JSON.stringify(modulePlan))
      assert(modulePlan===null||output?.type==='boolean','no declared Boolean')
      const plan=output===null?nullLength:rawBool
      const edge=start(plan,4)
      current={plan,state:edge.checkpoint,output}
      return edge
    }
    deliverBoolean(snapshot,...supplied){
      assert.equal(supplied.length,0,'no caller Boolean')
      assert.equal(current?.plan,rawBool)
      assert.deepEqual(snapshot,current.state,'not the owned state')
      assert.equal(current.output?.type,'boolean')
      const edge=step(rawBool,snapshot)
      assert.equal(edge.label,'rhs')
      assert.equal(edge.replyFormat,booleanReplyFormat)
      const reply={format:booleanReplyFormat,kind:'resolve',step:edge.step,value:current.output.value}
      return this.resume(snapshot,reply)
    }
    startArray(...supplied){
      assert.equal(supplied.length,0,'no caller scalar')
      assert.deepEqual(settledReason,{...port,value:7})
      const edge=start(array,settledReason.value)
      current={plan:array,state:edge.checkpoint}
      return edge
    }
    startValue(value,computed){
      assert(outputs.has(value),'no declared Module value')
      const selected=outputs.get(value)
      assert.deepEqual(selected,{...port,value})
      const plan=fns[Number(computed)],edge=start(plan,selected.value)
      current={plan,state:edge.checkpoint}
      return edge
    }
    resume(snapshot,reply){
      assert(current)
      const {plan,state,output}=current
      if(plan===rawBool&&step(plan,state).replyFormat===booleanReplyFormat)
        assert.deepEqual(reply,{format:booleanReplyFormat,kind:'resolve',step:step(plan,state).step,value:output.value},'not declared Boolean reply')
      let front=step(plan,snapshot,reply)
      assert.deepEqual(snapshot,state,'not the owned state')
      for(let n=0;n<60&&front.kind==='continue';n++)front=step(plan,front.state)
      if(front.kind==='complete'){
        current=null
        published.push(front.state.outcome)
        return {heap:front.state.heap,result:front.state.outcome}
      }
      assert.equal(front.kind,'pause')
      current.state=front.state
      return {...front,checkpoint:front.state}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>newHttpBatchRpcResponse(new Request(url,init),endpoint)
  try{
    const rpc=RPC(http('https://fixture.invalid/project-delete-recreate'))
    assert.deepEqual(await rpc.capabilities(),[cap,statusCap,'fixture-delete-recreate/1','fixture-string-values/1'])
    const malformed=copy(modules[0])
    malformed.modules.find(({url})=>url==='./m1.js').steps.find(([tag])=>tag==='promise-bind-projection-await')[4]=2
    await assert.rejects(async()=>rpc.module(malformed),/Invalid linked intrinsic awaited binding/)
    const wrong=copy(modules[4])
    wrong.modules.find(({url})=>url==='./m1.js').steps.find(([tag])=>tag==='promise-bind-projection-await')[4][1]='value'
    await assert.rejects(async()=>rpc.module(wrong),/Invalid linked intrinsic awaited binding/)
    await assert.rejects(async()=>rpc.module(modules[5],true),/scalar type mismatch/)
    await assert.rejects(async()=>rpc.module({...modules[5],format:cap}),/Invalid linked intrinsic awaited binding/)
    await assert.rejects(async()=>rpc.module(modules[7],true),/scalar type mismatch/)
    await assert.rejects(async()=>rpc.module(modules[8],'string'),/scalar type mismatch/)
    assert.deepEqual(published,[])
    const results=await Promise.all(modules.map((p)=>rpc.module(p)))
    for(const [i,{jobs,result}] of results.entries()){
      const before=i===0||i>=3?{kind:'uninitialized'}:{kind:'number',value:1}
      const read=(j)=>j.after.cells.find(({id})=>id===port.cell).contents
      assert.deepEqual(jobs.map(({job})=>job.kind),['start','aggregate-input','aggregate-input','resume','settle'])
      for(const j of jobs.slice(0,3))assert.deepEqual(read(j),before)
      assert.deepEqual(read(jobs[3]),i===2?before:{kind:i>=7?'boolean':i>=5?'string':'number',value:[42,7,null,42,7,'fulfilled','rejected',true,false][i]})
      assert.deepEqual(jobs[3].job.payload,i===2?undefined:i<3?[42,7]:[
        (i===3||i===5||i===7)?{status:'fulfilled',value:42}:{status:'rejected',reason:42},{status:'rejected',reason:7}])
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-await-binding.mjs'),names[i]],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const {trace,output,...completion}=result
      assert.deepEqual({...completion,observed:trace.map(([,v])=>v),...(output?{latest:output.value}:{})},native)
    }
    await assert.rejects(async()=>rpc.consumeStatus(modules[5],'fulfilled'),/no caller scalar/)
    for(const [i,plan] of modules.slice(5,7).entries()) {
      const [left,right]=await Promise.allSettled([i===0?Promise.resolve(42):Promise.reject(42),Promise.reject(7)])
      const status=(i===0?left:right).status
      assert.deepEqual(await rpc.consumeStatus(plan),{result:{kind:'return',value:status==='rejected'},observations:[status]})
    }
    for(const [i,plan] of modules.slice(7).entries()){
      const tags=await Promise.allSettled([i===0?Promise.resolve(42):Promise.reject(42),Promise.reject(7)])
      const value=i===0?tags[0].status==='fulfilled':tags[1].status==='fulfilled'
      assert.deepEqual(await rpc.consumeStatus(plan),{result:{kind:'return',value:value===true},observations:[value,value===1]})
    }
    await assert.rejects(async()=>rpc.startValue(1,false),/no declared Module value/)
    const absent={id:0,field:'score',present:false}
    for(const [i,input,computed,denied] of [[0,42,false,false],[1,7,true,false],[2,7,true,true]]){
      const edge=await rpc.startValue(input,computed)
      assert.equal(edge.label,'rhs')
      assert.deepEqual(edge.checkpoint.heap.objects[0],absent)
      assert.deepEqual(edge.checkpoint.cells,{entry:input})
      const reply={kind:denied?'reject':'resolve',value:denied?'failure':7,step:edge.step}
      const forged=copy(edge.checkpoint)
      forged.heap.objects[0]={id:0,field:'score',value:null}
      await assert.rejects(async()=>rpc.resume(forged,reply),/Outside/)
      assert.equal(published.length,13+i)
      let result=await rpc.resume(copy(edge.checkpoint),reply)
      const expectedRecord=denied?absent:{id:0,field:'score',value:computed?7:null}
      if(!denied){
        assert.equal(result.label,'after')
        assert.deepEqual(result.checkpoint.heap.objects[0],expectedRecord)
        result=await rpc.resume(copy(result.checkpoint),{kind:'resolve',value:1,step:result.step})
      }
      const observations=[]
      const native=async()=>{
        try{
          const a={score:input},b=a;delete a.score
          if(computed)b['score']=await (denied?Promise.reject('failure'):Promise.resolve(7))
          else b.score=await Promise.resolve(7)&&null
          observations.push('score' in a,a.score)
          return a.score
        }catch{return 99}
        finally{observations.push(input)}
      }
      assert.deepEqual(result.heap.objects[0],expectedRecord)
      assert.deepEqual(result.result,{result:{kind:'return',value:await native()},observations})
    }
    assert.equal(published.length,16)
    await assert.rejects(async()=>rpc.startArray(7),/no caller scalar/)
    const edge=await rpc.startArray()
    assert.equal(edge.label,'fill')
    const heapObjects=(present)=>[{id:0,kind:'array',length:2,
      slots:[present?{present:true,value:9}:{present:false},{present:true,value:7}]}]
    assert.deepEqual(edge.checkpoint.heap,{bindings:[0,0],objects:heapObjects(false)})
    const observations=[]
    const native=async(cell)=>{
      try{const a=[null,cell],b=a;observations.push(0 in a,delete b[0],0 in a)
        b[0]=await Promise.resolve(9);observations.push(0 in a,a.length);return a[0]+a[1]}
      finally{observations.push(cell)}
    }
    const result=await rpc.resume(copy(edge.checkpoint),{kind:'resolve',step:edge.step,value:9})
    assert.deepEqual(result,{heap:{bindings:[0,0],objects:heapObjects(true)},
      result:{result:{kind:'return',value:await native(7)},observations}})
    assert.equal(published.length,17)
    await assert.rejects(async()=>rpc.startCoercion(modules[7],true),/no caller scalar/)
    await assert.rejects(async()=>rpc.startCoercion(modules[5]),/no declared Boolean/)
    for(const [i,modulePlan] of [modules[7],modules[8],null].entries()){
      let edge=await rpc.startCoercion(modulePlan)
      if(i<2){
        assert.equal(edge.label,'rhs')
        assert.equal(edge.replyFormat,booleanReplyFormat)
        assert.equal(edge.checkpoint.heap.objects[0].length,3)
        const bool=i===0
        await assert.rejects(async()=>rpc.deliverBoolean(edge.checkpoint,!bool),/no caller Boolean/)
        await assert.rejects(async()=>rpc.resume(edge.checkpoint,{kind:'resolve',step:edge.step,value:1}),/not declared Boolean reply/)
        const bad=copy(edge.checkpoint);bad.heap.objects[0].length=1
        await assert.rejects(async()=>rpc.deliverBoolean(bad),/not the owned state/)
        edge=await rpc.deliverBoolean(edge.checkpoint)
        assert.deepEqual(edge.checkpoint.replies,[{format:booleanReplyFormat,kind:'resolve',step:edge.checkpoint.replies[0].step,value:bool}])
        for(const falsified of [!bool,bool?1:0]){
          const altered=copy(edge.checkpoint)
          altered.replies[0].value=falsified
          await assert.rejects(async()=>rpc.resume(altered,{kind:'resolve',step:edge.step,value:8}),/Outside/)
        }
      }
      const native=[4,null,8], value=[true,false,null][i]
      const assignment=(native.length=value)
      assert.equal(edge.label,'check')
      assert.deepEqual(edge.checkpoint.heap.bindings,[0,0])
      assert.deepEqual(edge.checkpoint.tape,i<2?[native.length]:[assignment])
      assert.equal(edge.checkpoint.heap.objects[0].length,native.length)
      const outcome=await rpc.resume(edge.checkpoint,{kind:'resolve',step:edge.step,value:8})
      assert.deepEqual(outcome.result,i<2?{result:{kind:'return',value:assignment},observations:[native.length,assignment]}:
        {result:{kind:'return',value:native.length},observations:[assignment,4]})
    }
    assert.equal(published.length,20)
  }finally{globalThis.fetch=saved}
})

test('array trim and regrowth preserve alias identity without resurrecting discarded slots',async()=>{
  const {lowerPause}=await load('stepped-function/portable-pause.mjs')
  const {startSteppedPauseFunction:start,resumeSteppedPauseFunction:resume}=
    await load('stepped-function/portable-step-state.mjs')
  const source="export async function run(cell){try{const a=[cell,null,8], b=a; observe(b.length=1); await pause('short'); b.length=3; observe(2 in a); await pause('grown'); return a.length;}finally{observe(cell);}}"
  const plan=lowerPause(source,{functionPort:true,settledAwait:true})
  const published=[]
  let edge
  class Endpoint extends RpcTarget{
    start(){assert(!edge);edge=start(plan,4);return copy(edge)}
    length(input){
      const dynamic=lowerPause("export async function run(cell){try{const a=[cell,null,8], b=a; b.length = await pause('length'); return a.length;}catch{return 77;}finally{observe(await pause('cleanup'));}}",{functionPort:true,settledAwait:true})
      const first=start(dynamic,4)
      const cleanup=resume(dynamic,copy(first.checkpoint),{kind:'resolve',step:first.step,value:input})
      const outcome=resume(dynamic,copy(cleanup.checkpoint),{kind:'resolve',step:cleanup.step,value:9})
      published.push(outcome)
      return {heap:cleanup.checkpoint.heap,outcome}
    }
    resume(snapshot,reply){
      assert.equal(edge?.kind,'pause')
      const result=resume(plan,snapshot,reply)
      assert.deepEqual(snapshot,edge.checkpoint,'not the owned snapshot')
      edge=result
      if(result.kind!=='pause')published.push(result)
      return copy(result)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>newHttpBatchRpcResponse(new Request(url,init),endpoint)
  try{
    const rpc=RPC(http('https://fixture.invalid/array-trim-regrow'))
    const short=await rpc.start()
    const first={id:0,kind:'array',length:1,slots:[{present:true,value:4}]}
    assert.equal(short.label,'short')
    assert.deepEqual(short.checkpoint.heap,{bindings:[0,0],objects:[first]})
    const grown=await rpc.resume(short.checkpoint,{kind:'resolve',step:short.step,value:1})
    assert.equal(grown.label,'grown')
    assert.deepEqual(grown.checkpoint.heap,{bindings:[0,0],objects:[
      {...first,length:3,slots:[...first.slots,{present:false},{present:false}]},
    ]})
    const forged=copy(grown.checkpoint)
    forged.heap.objects[0].slots[2]={present:true,value:8}
    const reply={kind:'resolve',step:grown.step,value:1}
    await assert.rejects(async()=>rpc.resume(forged,reply),/Outside/)
    assert.deepEqual(published,[])
    const observations=[]
    const native=async(cell)=>{
      try{const a=[cell,null,8],b=a;observations.push(b.length=1)
        await Promise.resolve(1);b.length=3;observations.push(2 in a);await Promise.resolve(1);return a.length}
      finally{observations.push(cell)}
    }
    const expected={result:{kind:'return',value:await native(4)},observations}
    assert.deepEqual(await rpc.resume(grown.checkpoint,reply),expected)
    assert.deepEqual(published,[expected])
    await assert.rejects(async()=>rpc.length(4),/Outside/)
    assert.deepEqual(published,[expected])
    for(const n of [2,-1]){
      const slots=[4,null,8]
      let value
      try{slots.length=n;value=slots.length}
      catch(e){assert(e instanceof RangeError);value=77}
      const result=await rpc.length(n)
      assert.deepEqual(result.heap.objects[0],{id:0,kind:'array',length:slots.length,
        slots:slots.map((value)=>({present:true,value}))})
      assert.deepEqual(result.outcome,{result:{kind:'return',value},observations:[9]})
    }
  }finally{globalThis.fetch=saved}
})

test('declared fulfilled null reaches synchronous Values, while rejected null exports nothing',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile}=await load('two-chord/static-esm-graph.mjs')
  const {linkedIntrinsicBindNullFormat:cap,linkedIntrinsicBindFormat:oldCap,lowerLinkedModuleEnvelope:lower,
    createLinkedModuleStepper:stepper,describeLinkedModuleCapability:describe}=await load('two-chord/linked-module-envelope.mjs')
  const {lowerValues,runValuesFunction}=await load('portable-values-v6.mjs')
  const valuePlan=lowerValues('export function run(value){observe(value);return value === null;}',{functionPort:true})
  const {lowerPause}=await load('stepped-function/portable-pause.mjs')
  const {startSteppedPauseFunction:start,resumeSteppedPauseFunction:resume}=await load('stepped-function/portable-step-state.mjs')
  const plan=lowerPause("export async function run(cell){try{const a=[cell,null,8], b=a; cell = (b.length = await pauseScalar('rhs')); observe(a.length); await pause('check'); return cell;}finally{observe(cell);}}",{functionPort:true,settledAwait:true})
  const names=['bind-null-ok','bind-null-reject']
  const plans=names.map((dir)=>lower(compile(Object.fromEntries(
    ['c','watch','sibling','m0','m1','m2','m3'].map((m)=>['./'+m+'.js',
      readFileSync(resolve(root,'two-chord/ring-esm-fixtures',dir,m+'.js'),'utf8')])),
    './c.js',{asyncDag:'intrinsic-bind-null-scc',namespaces:true})))
  const port={module:'./c.js',export:'latest',cell:'./m1.js:val',type:'null'}
  const published=[]
  const outputs=new Map()
  let current
  class Endpoint extends RpcTarget{
    capabilities(){return [cap,'fixture-sync-null-values/1']}
    module(plan,type='null'){
      assert.equal(describe(plan).capability,cap)
      const m=stepper(plan,{exportRead:{...port,type}}),jobs=[]
      for(let job=m.step();job;job=m.step())jobs.push(job)
      const result=m.result()
      if(result.output)outputs.set(JSON.stringify(plan),result.output)
      published.push(result)
      return {jobs,result}
    }
    open(modulePlan,...supplied) {
      assert.equal(supplied.length,0,'no caller scalar')
      const output=outputs.get(JSON.stringify(modulePlan))
      assert(output,'no declared Module value')
      const edge=start(plan,4)
      current={output,edge}
      return copy(edge)
    }
    deliver(snapshot,...supplied) {
      assert.equal(supplied.length,0,'no caller scalar')
      assert.deepEqual(snapshot,current.edge.checkpoint,'not the owned snapshot')
      const {type,value}=current.output
      assert.equal(type,'null')
      const next=resume(plan,snapshot,{format:'portable-scalar-reply/1',kind:'resolve',step:current.edge.step,type,value})
      current.edge=next
      return copy(next)
    }
    finish(snapshot,reply){
      const result=resume(plan,snapshot,reply)
      assert.deepEqual(snapshot,current.edge.checkpoint,'not the owned snapshot')
      published.push(result)
      return result
    }
    consume(plan,...supplied){
      assert.equal(supplied.length,0,'no caller scalar')
      const selected=outputs.get(JSON.stringify(plan))
      assert(selected,'no declared Module value')
      assert.deepEqual(selected,{...port,value:null})
      const result=runValuesFunction(valuePlan,selected.value)
      published.push(result)
      return result
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>newHttpBatchRpcResponse(new Request(url,init),endpoint)
  try{
    const rpc=RPC(http('https://fixture.invalid/typed-null-export'))
    assert.deepEqual(await rpc.capabilities(),[cap,'fixture-sync-null-values/1'])
    await assert.rejects(async()=>rpc.module(plans[0],'number'),/scalar type mismatch/)
    await assert.rejects(async()=>rpc.module({...plans[0],format:oldCap}),/Invalid linked intrinsic awaited binding/)
    assert.deepEqual(published,[])
    const results=await Promise.all(plans.map((p)=>rpc.module(p)))
    for(const [i,{jobs,result}] of results.entries()){
      const read=(j)=>j.after.cells.find(({id})=>id===port.cell).contents
      assert.deepEqual(jobs.map(({job})=>job.kind),['start','resume','settle'])
      assert.deepEqual(read(jobs[0]),{kind:'uninitialized'})
      assert.equal(jobs[1].job.scalar,null)
      assert.deepEqual(read(jobs[1]),i===0?{kind:'null',value:null}:{kind:'uninitialized'})
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'two-chord/ring-esm-fixtures/native-await-binding.mjs'),names[i]],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const {trace,output,...completion}=result
      assert.deepEqual({...completion,observed:trace.map(([,v])=>v),...(output?{latest:output.value}:{})},native)
      assert.deepEqual(output,i===0?{...port,value:null}:undefined)
    }
    await assert.rejects(async()=>rpc.consume(plans[1]),/no declared Module value/)
    await assert.rejects(async()=>rpc.consume(plans[0],null),/no caller scalar/)
    assert.equal(published.length,2)
    assert.deepEqual(await rpc.consume(plans[0]),{result:{kind:'return',value:true},observations:[null]})
    assert.equal(published.length,3)
    await assert.rejects(async()=>rpc.open(plans[1]),/no declared Module value/)
    const rhs=await rpc.open(plans[0])
    assert.equal(rhs.replyFormat,'portable-scalar-reply/1')
    assert.equal(rhs.checkpoint.heap.objects[0].length,3)
    await assert.rejects(async()=>rpc.deliver(rhs.checkpoint,0),/no caller scalar/)
    const check=await rpc.deliver(rhs.checkpoint)
    assert.equal(check.checkpoint.heap.objects[0].length,0)
    assert.deepEqual(check.checkpoint.replies,[{format:'portable-scalar-reply/1',kind:'resolve',step:rhs.step,type:'null',value:null}])
    const bad=copy(check.checkpoint)
    bad.replies[0].value=0
    await assert.rejects(async()=>rpc.finish(bad,{kind:'resolve',step:check.step,value:8}),/Outside/)
    assert.equal(published.length,3)
    const native=[4,null,8], assignment=(native.length=null)
    assert.deepEqual(await rpc.finish(check.checkpoint,{kind:'resolve',step:check.step,value:8}),
      {result:{kind:'return',value:assignment},observations:[native.length,assignment]})
    assert.equal(published.length,4)
  }finally{globalThis.fetch=saved}
})

test('open SCC wire sessions isolate serial tail and root ownership across a mixed batch',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile}=await load('open-linked/static-esm-graph.mjs')
  const {describeLinkedModuleCapability:describe, lowerLinkedModuleEnvelope:lower,
    createLinkedModuleStepper:stepper}=await load('open-linked/linked-module-envelope.mjs')
  const cap='portable-linked-module-two-await-open-scc/1'
  const siblingCap='portable-linked-module-two-await-open-sibling/1'
  const dagCap='portable-linked-module-open-scc-async-dag/1'
  const dependentCap='portable-linked-module-open-scc-dependent-dag/1'
  const old='portable-linked-module-one-await-open-scc/1'
  const names=[...['ok','tailreject','rootreject'].map((name)=>'async-open-two-'+name),
    'async-open-sibling-ok','async-open-sibling-ok','async-open-sibling-reject']
  const grants=[undefined,undefined,undefined,...[false,true,false].map((reverse,i)=>{
    const ordered=[{owner:'./tail.js',fulfilled:i!==2},{owner:'./sibling.js',fulfilled:true}]
    return reverse?ordered.reverse():ordered
  })]
  const plans=names.map((dir)=>lower(compile(Object.fromEntries(
    ['c','root','tail','leaf','sibling'].map((m)=>['./'+m+'.js',
      readFileSync(resolve(root,'open-linked/ring-esm-fixtures',dir,m+'.js'),'utf8')])),
    './c.js',{asyncDag:dir.includes('sibling')?'async-open-sibling-scc':'async-open-two-scc',namespaces:true})))
  const dagSource=Object.fromEntries(['c','root','tail','leaf','sibling','branch','stage','boot'].map((m)=>['./'+m+'.js',
    readFileSync(resolve(root,'open-linked/ring-esm-fixtures/async-open-dag',m+'.js'),'utf8')]))
  const alternate={...dagSource,'./stage.js':dagSource['./stage.js'].replace("'./boot.js'","'./relay.js'"),
    './relay.js':"import { boot as upstream } from './boot.js'; export const boot = upstream; observe(44);"}
  for(const source of [dagSource,alternate])plans.push(lower(compile(source,'./c.js',{asyncDag:'async-open-dag-scc',namespaces:true})))
  grants.push(['./stage.js','./tail.js','./sibling.js'].map((owner)=>({owner,fulfilled:true})),
    ['./stage.js','./sibling.js','./tail.js'].map((owner)=>({owner,fulfilled:true})))
  const dependent=Object.fromEntries(['c','root','tail','leaf','sibling','branch','stage'].map((m)=>['./'+m+'.js',
    readFileSync(resolve(root,'open-linked/ring-esm-fixtures/async-open-dependent',m+'.js'),'utf8')]))
  const dependentPlan=lower(compile(dependent,'./c.js',{asyncDag:'async-open-dependent-scc',namespaces:true}))
  const dependentOwners=['./tail.js','./sibling.js','./stage.js']
  const relay={...dependent,'./stage.js':dependent['./stage.js'].replace("'./sibling.js'","'./relay.js'"),
    './relay.js':"import { side as ready } from './sibling.js'; export const side = ready; observe(44);"}
  plans.push(dependentPlan,dependentPlan,dependentPlan,
    lower(compile(relay,'./c.js',{asyncDag:'async-open-dependent-scc',namespaces:true})))
  grants.push(...[[0,1,2],[1,2,0],[1,0],[1,2,0]].map((order,i)=>order.map((n)=>({owner:dependentOwners[n],fulfilled:i!==2||n!==1}))))
  const capability=(index)=>index<3?cap:index<6?siblingCap:index<8?dagCap:dependentCap
  const port={module:'./c.js',export:'latest',cell:'./tail.js:val',type:'number'}
  const owners=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    capabilities(){return [cap,siblingCap,dagCap,dependentCap]}
    start(version,plan,index,...supplied){
      assert.equal(supplied.length,0,'only owner can set delivery grant')
      assert.equal(version,capability(index))
      assert.equal(describe(plan).capability,version)
      assert.deepEqual(plan,plans[index],'plan not admitted for owner')
      assert(!owners.has(index))
      const machine=stepper(plan,{exportRead:port,...(grants[index]?{fixtureReplies:grants[index]}:{})})
      owners.set(index,{machine,next:0})
      return {index,initial:machine.snapshot()}
    }
    advance(index,job,...extra){
      assert.equal(extra.length,0,'cannot submit a snapshot as authority')
      const owner=owners.get(index)
      assert(owner&&!owner.closed,'no live owner')
      assert.equal(job,owner.next,'wrong owned transition')
      const transition=owner.machine.step()
      if(transition){
        owner.next++
        return {transition}
      }
      owner.closed=true
      const result=owner.machine.result()
      published.push([index,result])
      return {result}
    }
    sibling(){return 17}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/open-two-await-scc'))
    assert.deepEqual(await rpc.capabilities(),[cap,siblingCap,dagCap,dependentCap])
    await assert.rejects(async()=>rpc.start(old,plans[0],0))
    await assert.rejects(async()=>rpc.start(cap,{...plans[0],format:old},0),/requires one await/)
    const wrong=copy(plans[0]),rootModule=wrong.modules.find(({url})=>url==='./root.js')
    const [pause]=rootModule.steps.splice(rootModule.steps.findIndex(([tag])=>tag==='pause'),1)
    wrong.modules.find(({url})=>url==='./sibling.js').steps.push(pause)
    await assert.rejects(async()=>rpc.start(cap,wrong,0),/distinct DFS tail and root/)
    const coupled=copy(plans[3])
    coupled.modules.find(({url})=>url==='./sibling.js').requests.push('./root.js')
    await assert.rejects(async()=>rpc.start(siblingCap,coupled,3),/independently awaiting entry sibling/)
    await assert.rejects(async()=>rpc.start(siblingCap,plans[3],3,grants[4]),/only owner can set delivery grant/)
    await assert.rejects(async()=>rpc.start(siblingCap,plans[6],6))
    await assert.rejects(async()=>rpc.start(dagCap,plans[6],6,[...grants[6].slice(0,2),{owner:'./boot.js',fulfilled:true}]),/only owner can set delivery grant/)
    assert.throws(()=>stepper(plans[6],{exportRead:port,fixtureReplies:[...grants[6].slice(0,2),{owner:'./boot.js',fulfilled:true}]}),
      /Invalid fixture reply sequence/)
    assert.deepEqual(published,[])
    const early=[grants[8][2],...grants[8].slice(0,2)]
    await assert.rejects(async()=>rpc.start(dagCap,plans[8],8))
    await assert.rejects(async()=>rpc.start(dependentCap,plans[8],8,early),/only owner can set delivery grant/)
    assert.throws(()=>stepper(plans[8],{exportRead:port,fixtureReplies:early}),/inactive or duplicate owner/)
    assert.throws(()=>stepper(plans[10],{exportRead:port,fixtureReplies:[...grants[10],grants[8][2]]}),/inactive or duplicate owner/)
    assert.deepEqual(published,[])
    assert.equal(owners.size,0)
    const before=requests
    const started=await Promise.all([...plans.map((p,i)=>rpc.start(capability(i),p,i)),rpc.sibling()])
    assert.equal(requests-before,1)
    assert.equal(started[plans.length],17)
    await assert.rejects(async()=>rpc.advance(0,0,started[1].initial),/cannot submit a snapshot/)
    await assert.rejects(async()=>rpc.advance(1,1),/wrong owned transition/)
    const histories=plans.map(()=>[]),results=[]
    for(let tick=0;tick<14&&results.filter(Boolean).length<plans.length;tick++){
      const live=plans.map((_,i)=>i).filter((i)=>!results[i])
      const batch=await Promise.all([...live.map((i)=>rpc.advance(i,histories[i].length)),rpc.sibling()])
      assert.equal(batch.pop(),17)
      for(const [k,edge] of batch.entries()){
        const index=live[k]
        if(edge.transition)histories[index].push(edge.transition)
        else results[index]=edge.result
      }
    }
    assert.equal(results.filter(Boolean).length,plans.length)
    for(const [i,prefix] of histories.entries()){
      if(i>=8){
        const observations=[],prefixes=[]
        for(const [k,item] of prefix.entries()){
          if(item.job.kind==='resume')prefixes.push({pending:prefix[k-1].after.queue.filter(({kind})=>kind==='resume')
            .map(({url})=>dependentOwners.indexOf(url)).sort(),trace:[...observations]})
          observations.push(...item.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value))
        }
        assert.deepEqual(prefixes[0].pending,[0,1])
        const sibling=prefix.findIndex(({job})=>job.kind==='resume'&&job.url==='./sibling.js')
        const stage=prefix.findIndex(({job})=>job.kind==='resume'&&job.url==='./stage.js')
        assert(sibling>=0)
        assert(prefix.slice(0,sibling).every(({after})=>after.queue.every(({url})=>url!=='./stage.js')))
        assert(i===10?stage===-1:stage>sibling)
        if(i===10)assert(prefix.slice(sibling+1).some(({job})=>job.kind==='resume'&&job.url==='./tail.js'))
        const {trace,status,output}=results[i]
        assert.deepEqual(trace.map(([,v])=>v),observations)
        assert.deepEqual(output,i===10?undefined:{...port,value:8})
        if(i===11){
          assert(!prefixes[0].trace.includes(44))
          assert(prefixes[1].trace.includes(44))
          assert.deepEqual(prefixes.map(({pending})=>pending),[[0,1],[0,2],[0]])
          continue
        }
        const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
          resolve(root,'open-linked/ring-esm-fixtures/native-async-open-dependent.mjs'),['tailfirst','leaffirst','reject'][i-8]],
          {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
        assert.deepEqual({prefixes,trace:observations,...(status==='ok'?{latest:output.value}:{reason:'fixture'})},native)
        continue
      }
      if(i>=6){
        assert.deepEqual(prefix[0].after.queue.filter(({kind})=>kind==='resume').map(({url})=>url),
          ['./tail.js','./sibling.js','./stage.js'])
        const resumes=prefix.filter(({job})=>job.kind==='resume')
        assert.deepEqual(resumes.map(({job})=>job.url),grants[i].map(({owner})=>owner))
        const observations=[], prefixes=[]
        for(const item of prefix){
          if(item.job.kind==='resume')prefixes.push([...observations])
          observations.push(...item.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value))
        }
        const {trace,output,status}=results[i]
        assert.equal(status,'ok')
        assert.deepEqual(output,{...port,value:8})
        assert.deepEqual(trace.map(([,v])=>v),observations)
        const beforeStage=prefix.findIndex(({job})=>job.kind==='resume'&&job.url==='./stage.js')
        assert(!prefix.slice(0,beforeStage).some(({signals})=>signals.some(({kind,module})=>kind==='observe'&&module==='./branch.js')))
        assert(prefix.slice(beforeStage+1).some(({signals})=>signals.some(({kind,module})=>kind==='observe'&&module==='./branch.js')))
        if(i===6){
          const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
            resolve(root,'open-linked/ring-esm-fixtures/native-async-open-dag.mjs')],
            {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
          assert.deepEqual({prefixes,trace:observations,latest:output.value},native)
        }else{
          assert(prefixes[0].includes(44),'new synchronous prerequisite ran before stage awaited')
          assert.deepEqual(prefixes[1].slice(-2),[9,9])
          assert.equal(prefixes[2].at(-1),6)
        }
        continue
      }
      if(i>=3){
        const resolved=prefix.filter(({job})=>job.kind==='resume')
        assert.deepEqual(resolved.map(({job})=>job.url),grants[i].map(({owner})=>owner))
        assert.deepEqual(prefix[0].after.queue.filter(({kind})=>kind==='resume').map(({url})=>url),['./tail.js','./sibling.js'])
        assert.equal(prefix[0].after.records.find(({id})=>id==='./root.js').pending,1)
        const observations=[], waits=[]
        for(const item of prefix){
          if(item.job.kind==='resume'&&item.job.url===grants[i][1].owner)waits.push([...observations])
          observations.push(...item.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value))
          if(item.job.kind==='start')waits.push([...observations])
        }
        if(i===5) {
          assert.equal(resolved[0].job.outcome,false)
          assert.equal(resolved[1].job.outcome,true)
          assert(resolved[1].signals.some(({kind,module})=>kind==='observe'&&module==='./sibling.js'))
        }
        const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
          resolve(root,'open-linked/ring-esm-fixtures/native-async-open.mjs'),names[i],i===4?'reverse':'forward'],
          {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
        const {trace,output,status}=results[i]
        assert.deepEqual({waits,trace:trace.map(([,v])=>v),...(status==='ok'?{latest:output.value}:{reason:'fixture'})},native)
        assert.deepEqual(output,i===5?undefined:{...port,value:8})
        continue
      }
      const seen=[], ownersSeen=[], waits=[]
      for(const item of prefix){
        seen.push(...item.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value))
        const resume=item.after.queue.find(({kind})=>kind==='resume')
        if(resume&&!ownersSeen.includes(resume.url)){
          ownersSeen.push(resume.url);waits.push([...seen])
          assert.equal(item.after.cells.find(({id})=>id==='./root.js:val').contents.kind,
            resume.url==='./tail.js'?'uninitialized':'number')
        }
      }
      assert.deepEqual(ownersSeen,i===1?['./tail.js']:['./tail.js','./root.js'])
      assert(waits[0].includes(3),'unrelated sibling progresses during the tail wait')
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'open-linked/ring-esm-fixtures/native-async-open.mjs'),names[i]],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const {trace,output,status}=results[i]
      assert.deepEqual({waits,trace:trace.map(([,v])=>v),...(i===0?{latest:output.value}:{reason:'fixture'})},native)
      assert.equal(status,i===0?'ok':'FixtureRejection')
      assert.deepEqual(output,i===0?{...port,value:8}:undefined)
      await assert.rejects(async()=>rpc.advance(i,prefix.length),/no live owner/)
    }
    assert.equal(published.length,plans.length)
  }finally{globalThis.fetch=saved}
})

test('caught bundle evaluation preserves failure and namespace identity in a mixed wire batch',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile}=await load('open-linked/static-esm-graph.mjs')
  const {linkedDynamicCatchFormat:caught,requiredLinkedEnvelopeCapability:required,lowerLinkedModuleEnvelope:lower,
    createLinkedModuleStepper:stepper,replayLinkedModulePrefix:replay,linkedReplayWitnessFormat:witness}=await load('open-linked/linked-module-envelope.mjs')
  const sources=Object.fromEntries(['entry','bad','other','good'].map((n)=>['./'+n+'.mjs',
    readFileSync(resolve(root,'open-linked/dynamic-esm-fixtures/evaluation-cache',n+'.mjs'),'utf8')]))
  const plan=lower(compile(sources,'./entry.mjs',{dynamic:'caught'}))
  const ordinary=lower(compile({'./entry.mjs':'observe(40);'},'./entry.mjs',{dynamic:true}))
  const plain=required(ordinary)
  const joinedSource=Object.fromEntries(['entry','target'].map((n)=>['./'+n+'.mjs',
    readFileSync(resolve(root,'open-linked/dynamic-esm-fixtures/joined',n+'.mjs'),'utf8')]))
  const joinedPlan=lower(compile(joinedSource,'./entry.mjs',{dynamic:'joined'}))
  const joined='portable-linked-module-joined-import/1'
  const options=(fulfilled)=>({fixtureReply:{module:'./target.mjs',fulfilled}})
  const branches='portable-linked-module-two-importers/1'
  const branchesSource=Object.fromEntries(['entry','target','left','right'].map((n)=>['./'+n+'.mjs',
    readFileSync(resolve(root,'open-linked/dynamic-esm-fixtures/two-importers',n+'.mjs'),'utf8')]))
  const branchesPlan=lower(compile(branchesSource,'./entry.mjs',{dynamic:'branches'}))
  const authenticRegistration=stepper(branchesPlan,options(true)).step()
  const swapped=copy(authenticRegistration)
  const [left,right]=swapped.after.importerContinuations
  ;[left.url,right.url]=[right.url,left.url]
  assert.throws(()=>replay(branchesPlan,{format:witness,envelope:branchesPlan,prefix:[swapped]},options(true)))

  const entries={catchA:{plan,profile:caught},catchB:{plan,profile:caught},plain:{plan:ordinary,profile:plain},
    joinA:{plan:joinedPlan,profile:joined,options:options(true)},joinB:{plan:joinedPlan,profile:joined,options:options(false)},
    branchA:{plan:branchesPlan,profile:branches,options:options(true)},branchB:{plan:branchesPlan,profile:branches,options:options(false)}}
  const running=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    capabilities(){return [plain,caught,joined,branches]}
    start(owner,reader,submitted,...extras){
      assert.equal(extras.length,0,'no caller fixture target')
      const assigned=entries[owner]
      assert(assigned&&!running.has(owner),'invalid owner')
      assert.equal(reader,assigned.profile,'wrong reader')
      assert.equal(required(submitted),reader)
      assert.deepEqual(submitted,assigned.plan,'unassigned operation')
      running.set(owner,{machine:stepper(submitted,assigned.options),cursor:0})
      return {owner,cursor:0}
    }
    advance(owner,ticket,...extras){
      const scoped=running.get(owner)
      assert(scoped&&!scoped.closed,'invalid owner')
      assert.equal(extras.length,0,'no external outcome token')
      assert.deepEqual(ticket,{owner,cursor:scoped.cursor},'wrong operation ticket')
      const transition=scoped.machine.step()
      if(transition){
        // Inspection returns only public job class; neither receiver nor Error objects cross the wire.
        return {ticket:{owner,cursor:++scoped.cursor},kind:transition.job.kind,
          ...(entries[owner].profile===branches?{registrations:transition.after.importerContinuations,
            entry:transition.after.modules.find(({url})=>url==='./entry.mjs').status,
            right:transition.after.cells.find(({id})=>id==='./right.mjs:val').contents.kind,
            observations:transition.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}:{}),
          ...(entries[owner].profile===joined?{states:transition.after.joinedImports.requests.map(({state})=>state),
            count:transition.after.observationCount,
            ...(transition.job.kind==='start'?{pending:transition.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}:{})}:{})}
      }
      scoped.closed=true
      const result=scoped.machine.result()
      published.push(owner)
      return {result}
    }
  }
  const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
    resolve(root,'open-linked/dynamic-esm-fixtures/native.mjs'),'evaluation-cache'],
    {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/caught-import'))
    assert.deepEqual(await rpc.capabilities(),[plain,caught,joined,branches])
    await assert.rejects(async()=>rpc.start('catchA',plain,plan),/wrong reader/)
    await assert.rejects(async()=>rpc.start('catchA',caught,ordinary))
    const forged=copy(plan)
    forged.modules.find((m)=>m.url==='./entry.mjs').steps.find((step)=>JSON.stringify(step).includes('./bad.mjs'))[2]='node:fs'
    await assert.rejects(async()=>rpc.start('catchA',caught,forged))
    assert.throws(()=>compile({...sources,'./entry.mjs':sources['./entry.mjs'].replace('./bad.mjs','node:fs')},
      './entry.mjs',{dynamic:'caught'}))
    assert.deepEqual(published,[])
    const wrongTarget={fixtureReply:{module:'./entry.mjs',fulfilled:true}}
    assert.throws(()=>stepper(joinedPlan,wrongTarget),/target-scoped/)
    await assert.rejects(async()=>rpc.start('joinA',joined,joinedPlan,wrongTarget),/no caller fixture target/)
    await assert.rejects(async()=>rpc.start('joinA',caught,joinedPlan),/wrong reader/)
    const before=requests
    const [a,b,p,j,k,l,r]=await Promise.all([rpc.start('catchA',caught,plan),rpc.start('catchB',caught,plan),rpc.start('plain',plain,ordinary),
      rpc.start('joinA',joined,joinedPlan),rpc.start('joinB',joined,joinedPlan),rpc.start('branchA',branches,branchesPlan),rpc.start('branchB',branches,branchesPlan)])
    assert.equal(requests-before,1)
    await assert.rejects(async()=>rpc.advance('catchA',b),/wrong operation ticket/)
    await assert.rejects(async()=>rpc.advance('catchA',a,{kind:'ReferenceError',id:1}),/no external outcome token/)
    await assert.rejects(async()=>rpc.advance('unknown',a),/invalid owner/)
    assert.deepEqual(published,[])
    await assert.rejects(async()=>rpc.advance('joinA',k),/wrong operation ticket/)
    await assert.rejects(async()=>rpc.advance('joinA',{owner:'joinA',cursor:5}),/wrong operation ticket/)
    assert.deepEqual(published,[])
    await assert.rejects(async()=>rpc.advance('branchA',r),/wrong operation ticket/)
    await assert.rejects(async()=>rpc.advance('branchA',l,swapped),/no external outcome token/)
    assert.deepEqual(published,[])
    const states=[a,b,p,j,k,l,r].map((ticket)=>({ticket,jobs:[],edges:[]}))
    for(let tick=0;tick<32&&states.some((x)=>!x.result);tick++){
      const active=states.filter((x)=>!x.result)
      const replies=await Promise.all(active.map(({ticket})=>rpc.advance(ticket.owner,ticket)))
      for(const [i,reply] of replies.entries()){
        if(reply.result)active[i].result=reply.result
        else {active[i].ticket=reply.ticket;active[i].jobs.push(reply.kind);active[i].edges.push(reply)}
      }
    }
    const expected={status:'ok',trace:[['./bad.mjs',2],['./other.mjs',5],['./entry.mjs',true],['./entry.mjs',false],
      ['./good.mjs',7],['./entry.mjs',true]]}
    assert.deepEqual(native,{status:'ok',observed:expected.trace.map(([,value])=>value)})
    for(const state of states.slice(0,2)){
      assert.deepEqual(state.result,expected)
      assert.equal(state.jobs.filter((kind)=>kind==='import-catch').length,5)
    }
    assert.deepEqual(states[2].result,{status:'ok',trace:[['./entry.mjs',40]]})
    for(const [i,state] of states.slice(3,5).entries()){
      assert.deepEqual(state.jobs,['start','fixture-delivery','pause','import-complete','import-complete',
        'import-catch','import-catch','import-join-complete'])
      assert.deepEqual(state.edges[0].states,['pending','pending'])
      assert.deepEqual(state.edges[5].states,['settled','queued'])
      assert.deepEqual(state.edges[6].states,['settled','settled'])
      assert.equal(state.edges[5].count,i===0?3:2)
      assert.equal(state.edges[6].count,state.edges[5].count)
      assert(state.edges[7].count>state.edges[6].count,'downstream starts only at the join job')
      const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'open-linked/dynamic-esm-fixtures/native-joined.mjs'),i===0?'resolve':'reject'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({pending:state.edges[0].pending,trace:state.result.trace.map(([,value])=>value)},expected)
    }
    for(const [i,state] of states.slice(5).entries()){
      assert.deepEqual(state.jobs,['start','import-start','fixture-delivery','pause','import-complete','import-complete','import-catch','import-catch'])
      assert.deepEqual(state.edges[0].registrations.map(({url,alias,state})=>[url,alias,state]),
        [['./left.mjs','same','pending'],['./right.mjs','same','pending']])
      assert.equal(state.edges[6].entry,'waiting')
      assert.equal(state.edges[6].right,'uninitialized')
      assert.deepEqual(state.edges[6].registrations.map(({url,state})=>[url,state]),
        [['./left.mjs','settled'],['./right.mjs','queued']])
      assert.deepEqual(state.edges[7].registrations.map(({state})=>state),['settled','settled'])
      assert.equal(state.result.trace.filter(([url])=>url==='./target.mjs').length,i===0?2:1)
      const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,'open-linked/dynamic-esm-fixtures/native-joined.mjs'),i===0?'resolve':'reject','branches'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({pending:state.edges.slice(0,2).flatMap(({observations})=>observations),trace:state.result.trace.map(([,v])=>v)},expected)
    }
    assert.deepEqual(published.sort(),['branchA','branchB','catchA','catchB','joinA','joinB','plain'])
  }finally{globalThis.fetch=saved}
})

test('scoped namespace enumeration and rejected mutation coexist with the legacy reader over wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile,runStaticGraph:run,namespaceGraphFormat:plain,
    namespaceReflectionGraphFormat:reflection}=await load('reflection/static-esm-graph.mjs')
  const fixture=(dir,names)=>Object.fromEntries(names.map((n)=>['./'+n+'.mjs',
    readFileSync(resolve(root,'reflection/namespace-esm-fixtures',dir,n+'.mjs'),'utf8')]))
  const reflect=compile(fixture('reflection',['source','other','barrel','entry']),'./entry.mjs',{namespaceReflection:true})
  const tdz=compile(fixture('reflection-tdz',['entry','reader']),'./entry.mjs',{namespaceReflection:true})
  const prior=compile({'./entry.mjs':"import * as n from './source.mjs'; observe(n.value);",
    './source.mjs':'export const value = 71;'},'./entry.mjs',{namespaces:true})
  const forged=copy(reflect)
  forged.modules.find(({url})=>url==='./entry.mjs').steps.find(([tag])=>tag==='namespace-write-catch')[1]='zebra'
  const relabeled=copy(reflect);relabeled.format=plain
  const requestsByOwner=[]
  let requests=0
  class Endpoint extends RpcTarget{
    capabilities(){return [plain,reflection]}
    check(reader,program){
      assert([plain,reflection].includes(reader)&&reader===program.format,'wrong namespace reader')
      const result=run(program)
      requestsByOwner.push(result)
      return result
    }
  }
  const invokeNative=(...args)=>JSON.parse(execFileSync('node',['--max-old-space-size=32',
    resolve(root,'reflection/namespace-esm-fixtures/native-reflection.mjs'),...args],
    {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/namespace-reflection'))
    assert.deepEqual(await rpc.capabilities(),[plain,reflection])
    await assert.rejects(async()=>rpc.check(plain,reflect),/wrong namespace reader/)
    await assert.rejects(async()=>rpc.check(plain,relabeled))
    await assert.rejects(async()=>rpc.check(reflection,forged),/Invalid caught namespace assignment/)
    assert.deepEqual(requestsByOwner,[])
    const before=requests
    const [good,t,p]=await Promise.all([rpc.check(reflection,reflect),rpc.check(reflection,tdz),rpc.check(plain,prior)])
    assert.equal(requests-before,1)
    assert.deepEqual(good,{status:'ok',trace:[['./source.mjs',2],
      ...['alpha,beta,default,zebra',8,true,true,8,'alpha,beta,default,zebra'].map((v)=>['./entry.mjs',v])]})
    assert.deepEqual(good.trace.map(([,v])=>v),invokeNative())
    assert.deepEqual(t,invokeNative('tdz'))
    assert.deepEqual(p,{status:'ok',trace:[['./entry.mjs',71]]})
    assert.equal(requestsByOwner.length,3)
  }finally{globalThis.fetch=saved}
})

test('owned JSON bytes and import metadata negotiate separate readers in one local batch',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileJsonImportBundle:compileJson,runJsonImportBundle:runJson,jsonImportFormat:json}=await load('bundle-policy/json-import.mjs')
  const {compileStaticGraph:compile,runStaticGraph:run,namespaceGraphFormat:plain}=await load('bundle-policy/static-esm-graph.mjs')
  const {linkedImportMetaFormat:meta,lowerLinkedModuleEnvelope:lower,runLinkedModuleEnvelope:runMeta}=await load('bundle-policy/linked-module-envelope.mjs')
  const fixture=(dir,names)=>Object.fromEntries(names.map((n)=>['./'+n,readFileSync(resolve(root,'bundle-policy',dir,n),'utf8')]))
  const jsonDir='json-import-fixtures',metaDir='import-meta-fixtures'
  const js=fixture(jsonDir,['entry.mjs','data.json','other.json'])
  const metadata=lower(compile(fixture(metaDir,['entry.mjs','dep.mjs']),'./entry.mjs',{importMeta:true}))
  const data=compileJson(js,'./entry.mjs')
  const {linkedJsonHostFormat:linkedJson,linkedJsonPolicy,describeLinkedModuleCapability:describeJson,
    lowerLinkedModuleEnvelope:lowerJson,createLinkedModuleStepper:stepJson}=await load('linked-json/linked-module-envelope.mjs')
  const {compileJsonImportBundle:compileCurrentJson}=await load('linked-json/json-import.mjs')
  const linked=lowerJson(compileCurrentJson(js,'./entry.mjs'))
  const alternate=lowerJson(compileCurrentJson({...js,'./data.json':'{"count":37}'},'./entry.mjs'))
  assert.equal(describeJson(linked).hostPolicy,linkedJsonPolicy)
  assert.equal(describeJson(linked).deferredImports,0)
  let linkedRuns=0
  const runLinkedJson=(plan)=>{
    linkedRuns++
    const machine=stepJson(plan)
    const first=machine.step()
    assert.equal(first.job.kind,'start')
    assert.equal(machine.step(),null)
    const result=machine.result()
    assert.deepEqual(first.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value),
      result.trace.map(([,value])=>value))
    return result
  }
  const prior=compile({'./entry.mjs':"import * as n from './src.mjs'; observe(n.count);",
    './src.mjs':'export const count = 2;'},'./entry.mjs',{namespaces:true})
  const policies=new Map([[json,runJson],[linkedJson,runLinkedJson],[meta,runMeta],[plain,run]])
  const registrations=createRegisteredArtifacts([{owner:'json-fixture',profile:linkedJson,artifact:linked,run:runLinkedJson}])
  assert.equal(js['./data.json'],js['./other.json'])
  const retarget=copy(linked)
  const second=retarget.host.imports.find((request)=>request[3]==='second')
  assert.equal(second[0],'./data.json')
  second[0]='./other.json'
  assert.equal(describeJson(retarget).capability,linkedJson,'retarget is still a valid artifact for the unpinned reader')
  const published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    check(reader,program,...extras){
      assert.equal(extras.length,0,'no caller bundle owner')
      assert(policies.has(reader)&&reader===program.format,'wrong bundle reader')
      const result=policies.get(reader)(program)
      published.push(reader)
      return result
    }
    checkRegistered(owner,reader,program,...extras){
      assert.equal(extras.length,0,'cannot alter receiver registration')
      const result=registrations.run(owner,reader,program)
      published.push('registered:'+reader)
      return result
    }
  }
  const native=(dir,...args)=>JSON.parse(execFileSync('node',['--max-old-space-size=32',
    resolve(root,'bundle-policy',dir,'native.mjs'),...args],{timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
  for(const [mode,code] of [['missing','ERR_IMPORT_ATTRIBUTE_MISSING'],['invalid','ERR_IMPORT_ATTRIBUTE_UNSUPPORTED']]){
    assert.deepEqual(native(jsonDir,mode),{status:code,trace:[]})
    assert.throws(()=>compileJson({...js,'./entry.mjs':
      fixture(jsonDir,[mode+'.mjs'])['./'+mode+'.mjs']},'./entry.mjs'),/requires exactly/)
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/bundle-policy'))
    const attr=copy(data);attr.imports[1][1]='javascript'
    const outside=copy(data);outside.imports[1][0]='../data.json'
    const badPolicy=copy(linked);badPolicy.host.policy='ambient-loader'
    const misplaced=copy(linked);misplaced.host.imports[0][1]='javascript'
    const misplacedOperand=copy(linked);misplacedOperand.modules[0].steps[0][1][1]=['count','foreign']
    await assert.rejects(async()=>rpc.check(linkedJson,badPolicy),/closed JSON host policy/)
    await assert.rejects(async()=>rpc.check(linkedJson,misplaced),/JSON import\/attribute/)
    await assert.rejects(async()=>rpc.check(linkedJson,misplacedOperand),/JSON scalar observation/)
    await assert.rejects(async()=>rpc.check(json,linked),/wrong bundle reader/)
    const forgedMeta=copy(metadata);forgedMeta.modules[0].steps[0][1].push('file:///outside.mjs')
    await assert.rejects(async()=>rpc.check(json,attr),/JSON import\/attribute/)
    await assert.rejects(async()=>rpc.check(json,outside))
    await assert.rejects(async()=>rpc.check(meta,forgedMeta),/Invalid linked import.meta/)
    await assert.rejects(async()=>rpc.check(json,data,'./other.json'),/no caller bundle owner/)
    await assert.rejects(async()=>rpc.check(plain,data),/wrong bundle reader/)
    await assert.rejects(async()=>rpc.check(json,{...metadata,format:json}))
    assert.deepEqual(published,[])
    assert.equal(linkedRuns,3,'three invalid unpinned attempts were dispatched before their interpreters refused')
    const beforePinned=linkedRuns
    await assert.rejects(async()=>rpc.checkRegistered('json-fixture',linkedJson,retarget),/artifact differs/)
    await assert.rejects(async()=>rpc.checkRegistered('json-fixture',linkedJson,alternate),/artifact differs/)
    await assert.rejects(async()=>rpc.checkRegistered('another-owner',linkedJson,linked),/unregistered artifact owner/)
    await assert.rejects(async()=>rpc.checkRegistered('json-fixture',json,linked),/unregistered artifact owner or profile/)
    assert.equal(linkedRuns,beforePinned)
    assert.deepEqual(published,[])
    const before=requests
    const [d,l,a,m,p,registered,unregisteredRetarget]=await Promise.all([rpc.check(json,data),
      rpc.check(linkedJson,linked),rpc.check(linkedJson,alternate),rpc.check(meta,metadata),rpc.check(plain,prior),
      rpc.checkRegistered('json-fixture',linkedJson,linked),rpc.check(linkedJson,retarget)])
    assert.equal(requests-before,1)
    assert.deepEqual(d,{status:'ok',trace:[8,true,true,true,false,false].map((v)=>['./entry.mjs',v])})
    assert.deepEqual(l,d)
    assert.deepEqual(registered,d)
    assert.deepEqual(unregisteredRetarget,{status:'ok',trace:[8,false,true,true,false,false].map((v)=>['./entry.mjs',v])})
    assert.deepEqual(a,{status:'ok',trace:[37,true,true,true,false,false].map((v)=>['./entry.mjs',v])})
    assert.deepEqual({status:d.status,trace:d.trace.map(([,v])=>v)},native(jsonDir,'valid'))
    assert.deepEqual(m,{status:'ok',trace:[['./dep.mjs','bundle:/dep.mjs'],['./dep.mjs',true],['./entry.mjs','bundle:/entry.mjs'],
      ['./entry.mjs',true],['./entry.mjs','bundle:/entry.mjs']]})
    assert.deepEqual(m.trace.map(([,v])=>v),native(metaDir))
    assert.deepEqual(p,{status:'ok',trace:[['./entry.mjs',2]]})
    assert.deepEqual(published.sort(),[json,linkedJson,linkedJson,linkedJson,meta,plain,'registered:'+linkedJson].sort())
  }finally{globalThis.fetch=saved}
})

test('blocked dynamic top-level import is a diagnostic, not a terminal wire publication',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile,runStaticGraph:run,namespaceGraphFormat:prior}=await load('wait-cycle/static-esm-graph.mjs')
  const {lowerLinkedModuleEnvelope:lower,createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required,
    replayLinkedModulePrefix:replay,linkedReplayWitnessFormat:witness}=await load('wait-cycle/linked-module-envelope.mjs')
  const dir=resolve(root,'wait-cycle/dynamic-esm-fixtures')
  const source=Object.fromEntries(['entry','target','checkpoint','relay','control'].map((n)=>['./'+n+'.mjs',
    readFileSync(resolve(dir,'wait-cycle',n+'.mjs'),'utf8')]))
  const blocked=lower(compile(source,'./entry.mjs',{dynamic:'blocked'}))
  const good=lower(compile({...source,'./relay.mjs':'observe(3);'},'./entry.mjs',{dynamic:true}))
  const ordinary=compile({'./entry.mjs':"import * as n from './src.mjs'; observe(n.v);",
    './src.mjs':'export const v = 7;'},'./entry.mjs',{namespaces:true})
  const blockedCap=required(blocked),successCap=required(good)
  assert.equal(blockedCap,'portable-linked-module-dynamic-wait-cycle/1')
  const published=[]
  let requests=0
  const admission=new Map([['blocked',{profile:blockedCap,plan:blocked}],
    ['resolve',{profile:successCap,plan:good}],['prior',{profile:prior,plan:ordinary}]])
  class Endpoint extends RpcTarget{
    execute(owner,profile,plan,...extras){
      assert.equal(extras.length,0,'witness cannot authorize execution')
      const registration=admission.get(owner)
      assert(registration&&profile===registration.profile,'wrong wait-cycle owner or reader')
      assert.deepEqual(plan,registration.plan,'unassigned wait-cycle request')
      if(profile===prior){
        const outcome=run(plan)
        published.push(owner)
        return {outcome}
      }
      assert.equal(required(plan),profile)
      const machine=stepper(plan),prefix=[]
      for(let edge;(edge=machine.step());)prefix.push(edge)
      const result=machine.result()
      if(result.status==='BlockedModuleCycle'){
        const inspection={format:witness,envelope:plan,prefix}
        const checked=replay(plan,inspection)
        assert.equal(checked.next,null)
        assert.deepEqual(checked.result,result)
        return {diagnostic:result,inspection}
      }
      published.push(owner)
      return {outcome:result}
    }
    inspect(owner,inspection){
      assert.equal(owner,'blocked','wrong witness owner')
      return replay(admission.get(owner).plan,inspection)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/wait-cycle'))
    await assert.rejects(async()=>rpc.execute('blocked',successCap,blocked),/wrong wait-cycle owner or reader/)
    await assert.rejects(async()=>rpc.execute('blocked',blockedCap,good),/unassigned wait-cycle request/)
    assert.deepEqual(published,[])
    const before=requests
    const [b,g,p]=await Promise.all([rpc.execute('blocked',blockedCap,blocked),rpc.execute('resolve',successCap,good),
      rpc.execute('prior',prior,ordinary)])
    assert.equal(requests-before,1)
    assert.deepEqual(published.sort(),['prior','resolve'])
    assert.deepEqual(Object.keys(b).sort(),['diagnostic','inspection'])
    assert.deepEqual(b.diagnostic,{status:'BlockedModuleCycle',trace:[['./entry.mjs',1],['./checkpoint.mjs',2]],
      waitCycle:[{kind:'await-import',from:'./entry.mjs',to:'./target.mjs'},
        {kind:'static-module',from:'./target.mjs',to:'./relay.mjs'},{kind:'static-module',from:'./relay.mjs',to:'./entry.mjs'}]})
    assert.deepEqual(b.inspection.prefix.map(({job})=>job.kind),['start','import-start'])
    assert.deepEqual((await rpc.inspect('blocked',b.inspection)).result,b.diagnostic)
    await assert.rejects(async()=>rpc.inspect('resolve',b.inspection),/wrong witness owner/)
    const wrong=copy(b.inspection);wrong.prefix[1].after.blockedWaitCycle.pop()
    await assert.rejects(async()=>rpc.inspect('blocked',wrong),/prefix mismatch/)
    await assert.rejects(async()=>rpc.execute('blocked',blockedCap,blocked,b.inspection),/witness cannot authorize/)
    assert.deepEqual(g.outcome.trace.map(([,v])=>v),[1,2,3,8,8])
    assert.equal(g.outcome.status,'ok')
    assert.deepEqual(p.outcome,{status:'ok',trace:[['./entry.mjs',7]]})
    const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(dir,'native-wait-cycle.mjs')],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    assert.deepEqual(native,{outcome:'pending',trace:[...b.diagnostic.trace.map(([,v])=>v),9]})
    assert.deepEqual(published.sort(),['prior','resolve'])
  }finally{globalThis.fetch=saved}
})

test('default declarations, default expressions, and link refusal stay distinct on the local wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile,runStaticGraph:run,defaultCallableGraphFormat:callable}=await load('default-callable/static-esm-graph.mjs')
  const {compileStaticGraph:priorCompile}=await load('wait-cycle/static-esm-graph.mjs')
  const {lowerLinkedModuleEnvelope:lower,runLinkedModuleEnvelope:runPrior,requiredLinkedEnvelopeCapability:required}=
    await load('wait-cycle/linked-module-envelope.mjs')
  const dir=resolve(root,'default-callable/default-callable-fixtures')
  const source=(variant)=>Object.fromEntries((variant==='late'?['entry','callable']:['entry','consumer','barrel'])
    .map((name)=>['./'+name+'.mjs',readFileSync(resolve(dir,variant,name+'.mjs'),'utf8')]))
  const build=(src)=>compile(src,'./entry.mjs',{defaultCallable:true})
  const variants=['hoisted','lexical','late']
  const plans=variants.map((v)=>build(source(v)))
  const {compileStaticGraph:compileCanonical}=await load('linked-callable/static-esm-graph.mjs')
  const {lowerLinkedModuleEnvelope:lowerCanonical,createLinkedModuleStepper:stepCanonical,
    linkedDefaultCallableFormat:linkedCallable,requiredLinkedEnvelopeCapability:requiredCanonical}=await load('linked-callable/linked-module-envelope.mjs')
  const linked=variants.map((v)=>lowerCanonical(compileCanonical(source(v),'./entry.mjs',{defaultCallable:true})))
  const expectations=[
    {status:'ok',trace:[['./consumer.mjs',2],['./consumer.mjs',7],['./entry.mjs',3],['./entry.mjs',4]]},
    {status:'ReferenceError',trace:[['./consumer.mjs',2]]},
    {status:'ok',trace:[['./callable.mjs',3],['./callable.mjs',4],['./entry.mjs',2],['./entry.mjs',7]]},
  ]
  const prior=lower(priorCompile({'./entry.mjs':"observe(1); const x=await import('./target.mjs'); observe(x.n);",
    './target.mjs':'export const n = 12; observe(n);'},'./entry.mjs',{dynamic:true}))
  const priorFormat=required(prior)
  const native=(variant)=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(dir,'native.mjs'),variant],
    {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
  const published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    check(reader,plan){
      assert.equal(reader,reader===priorFormat?required(plan):plan.format)
      assert(reader===priorFormat||reader===callable,'wrong callable reader')
      const result=reader===priorFormat?runPrior(plan):run(plan)
      published.push(result)
      return result
    }
    linked(reader,plan){
      assert.equal(reader,linkedCallable,'wrong canonical callable reader')
      assert.equal(requiredCanonical(plan),reader)
      const machine=stepCanonical(plan)
      const initial=machine.snapshot()
      const initialCells=initial.cells.filter(({id})=>id.endsWith(':default')).map(({id,contents})=>({
        id,kind:contents.kind,state:initial.modules.find(({url})=>id===url+':default').status,
      }))
      const jobs=[]
      for(let edge;(edge=machine.step());)jobs.push(edge.job.kind)
      const result=machine.result()
      published.push(result)
      return {initialCells,jobs,result}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/default-callable'))
    assert.throws(()=>build(source('duplicate')),/Duplicate explicit export/)
    assert.deepEqual(native('duplicate'),{status:'SyntaxError',observed:[]})
    assert.equal(requests,0,'source link refusal must never be submitted')
    const forged=copy(plans[0])
    const barrel=forged.modules.find(({url})=>url==='./barrel.mjs')
    barrel.exports.push([...barrel.exports[0]])
    await assert.rejects(async()=>rpc.check(callable,forged),/Duplicate explicit export/)
    await assert.rejects(async()=>rpc.check(callable,prior))
    assert.deepEqual(published,[])
    const wrongAlias=copy(linked[0])
    const importer=wrongAlias.modules.find(({url})=>url==='./consumer.mjs')
    importer.steps.find(([tag,operand])=>tag==='observe'&&operand?.[0]==='call-default')[1][1]='./consumer.mjs:default'
    await assert.rejects(async()=>rpc.linked(linkedCallable,wrongAlias),/Expected linked imported default callable/)
    await assert.rejects(async()=>rpc.linked(callable,linked[0]),/wrong canonical callable reader/)
    assert.deepEqual(published,[])
    const before=requests
    const [hoisted,lexical,late,dynamic,...canonical]=await Promise.all([...plans.map((plan)=>rpc.check(callable,plan)),
      rpc.check(priorFormat,prior),...linked.map((plan)=>rpc.linked(linkedCallable,plan))])
    assert.equal(requests-before,1)
    assert.deepEqual([hoisted,lexical,late],expectations)
    for(const [i,scenario] of ['hoisted','lexical','late'].entries()){
      const {status,trace}=expectations[i]
      assert.deepEqual(native(scenario),{status,observed:trace.map(([,v])=>v)})
    }
    assert.deepEqual(dynamic,{status:'ok',trace:[['./entry.mjs',1],['./target.mjs',12],['./entry.mjs',12]]})
    assert.equal(published.length,7)
    for(const [i,{initialCells,jobs,result}] of canonical.entries()){
      const id=(i===2?'./callable.mjs':'./entry.mjs')+':default'
      assert.deepEqual(initialCells.find((cell)=>cell.id===id),{id,
        kind:i===0?'default-callable':'uninitialized',state:'unstarted'})
      assert.deepEqual(jobs,['start'])
      assert.deepEqual(result,expectations[i])
    }
  }finally{globalThis.fetch=saved}
})

test('owned wire generator runs typed yield, caught throw and active return without accepting replay state',async()=>{
  const {controlFormat,lowerGenerator,startGenerator,stepGenerator}=await load('generator-wire/portable-generator.mjs')
  const {emitTypeScriptModuleArtifact}=await load('generator-wire/portable-ts.mjs')
  const typed=`
    import type {Count} from './types.js';
    declare function observe(value: Count): void;
    export function* run(cell: Count): Generator<Count, Count, Count> {
      try { cell = yield cell; return cell; }
      catch (error: unknown) { cell = yield (error as Count); return cell; }
      finally { observe(cell); }
    }`
  const {entry,javascript}=emitTypeScriptModuleArtifact({'./state.ts':'export {};',
    './types.ts':'export type Count = number;','./entry.ts':typed}).moduleArtifact
  assert.deepEqual(Object.keys(javascript),[entry])
  const compiled=lowerGenerator(javascript[entry])
  const delegated=await load('delegate-wire/portable-generator.mjs')
  const profile='portable-generator-owned-fixture/1'
  const delegation='portable-generator-owned-delegate-fixture/1'
  const handler='catch(error){cell=yield error;return cell+2;}'
  const makeDelegate=(inner,outer)=>delegated.lowerGenerator('export function* run(cell){function* inner(cell){try{yield cell;return cell;}'+
    (inner?handler:'')+'finally{observe(cell);}}try{cell=yield* inner(cell);return cell+1;}'+(outer?handler:'')+'finally{observe(cell);}}')
  const delegatedPlans=new Map([['inner',makeDelegate(true,false)],['outer',makeDelegate(false,true)],
    ['forced',makeDelegate(false,false)],['normal',makeDelegate(false,false)]])
  const runs=new Map(),observed=[]
  let requests=0
  class Endpoint extends RpcTarget{
    start(reader,owner,plan,input,...extras){
      assert.equal(extras.length,0,'no caller checkpoint')
      const registered=delegatedPlans.get(owner)
      assert.equal(reader,registered?delegation:profile,'wrong generator reader')
      assert((registered||['a','b','c'].includes(owner))&&!runs.has(owner),'wrong generator owner')
      const authorized=registered??compiled
      assert.deepEqual(plan,authorized,'wrong generator plan')
      const engine=registered?delegated:{startGenerator,stepGenerator,controlFormat}
      runs.set(owner,{state:engine.startGenerator(authorized,input),plan:authorized,engine,cursor:0})
      return {owner,cursor:0}
    }
    step(owner,ticket,kind,value,...extras){
      assert.equal(extras.length,0,'no caller checkpoint')
      const active=runs.get(owner)
      assert(active,'wrong generator owner')
      assert.deepEqual(ticket,{owner,cursor:active.cursor},'wrong generator ticket')
      const next=active.engine.stepGenerator(active.plan,active.state,{format:active.engine.controlFormat,kind,value,step:active.state.journal.length})
      const delta=next.state.observations.slice(active.state.observations.length)
      active.state=next.state
      active.cursor++
      observed.push(...delta.map((v)=>[owner,v]))
      return {result:next.result,delta,ticket:{owner,cursor:active.cursor}}
    }
    sibling(){return 17}
  }
  function native(input,tape){
    function* model(cell){
      try{cell=yield cell;return cell}
      catch(error){cell=yield error;return cell}
      finally{tape.push(cell)}
    }
    return model(input)
  }
  function nativeDelegate(input,tape,innerCatch,outerCatch){
    function* inner(cell){
      try{yield cell;return cell}
      catch(error){if(!innerCatch)throw error;cell=yield error;return cell+2}
      finally{tape.push(cell)}
    }
    function* outer(cell){
      try{cell=yield* inner(cell);return cell+1}
      catch(error){if(!outerCatch)throw error;cell=yield error;return cell+2}
      finally{tape.push(cell)}
    }
    return outer(input)
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-generator'))
    await assert.rejects(async()=>rpc.start('unrecognized','a',compiled,4),/wrong generator reader/)
    const before=requests
    const names=[...delegatedPlans.keys()]
    const [a,b,c,p,...delegateTickets]=await Promise.all([rpc.start(profile,'a',compiled,4),rpc.start(profile,'b',compiled,10),
      rpc.start(profile,'c',compiled,40),rpc.sibling(),...names.map((owner)=>rpc.start(delegation,owner,delegatedPlans.get(owner),4))])
    assert.equal(requests-before,1)
    assert.equal(p,17)
    const witnesses=[4,10,40].map((input)=>{const tape=[];return {machine:native(input,tape),tape,tapeIndex:0}})
    for(const [i] of names.entries()){
      const tape=[]
      witnesses.push({machine:nativeDelegate(4,tape,i===0,i===1),tape,tapeIndex:0})
    }
    function expected(index,kind,value){
      const w=witnesses[index]
      let result
      try{
        result=w.machine[kind](value)
        if(result.value===undefined)result.value={kind:'undefined'}
      }catch(error){result={done:true,throw:error}}
      const delta=w.tape.slice(w.tapeIndex)
      w.tapeIndex=w.tape.length
      return {result,delta}
    }
    function check(reply,index,kind,value){
      const {ticket,...projection}=reply
      assert.deepEqual(projection,expected(index,kind,value))
      return ticket
    }
    const [a1,b1,c1]=await Promise.all([rpc.step('a',a,'next',99),rpc.step('b',b,'next',81),rpc.step('c',c,'throw',40)])
    const at=check(a1,0,'next',99),bt=check(b1,1,'next',81)
    check(c1,2,'throw',40)
    assert.deepEqual(observed,[])
    await assert.rejects(async()=>rpc.step('a',bt,'throw',6),/wrong generator ticket/)
    await assert.rejects(async()=>rpc.step('a',a,'throw',6),/wrong generator ticket/)
    await assert.rejects(async()=>rpc.step('a',at,'throw',6,runs.get('a').state),/no caller checkpoint/)
    const [a2,b2]=await Promise.all([rpc.step('a',at,'throw',6),rpc.step('b',bt,'return',7)])
    const afterCatch=check(a2,0,'throw',6),afterReturn=check(b2,1,'return',7)
    assert.deepEqual(a2.result,{done:false,value:6})
    assert.deepEqual(observed,[['b',10]])
    const [a3,b3]=await Promise.all([rpc.step('a',afterCatch,'next',9),rpc.step('b',afterReturn,'next',8)])
    check(a3,0,'next',9)
    check(b3,1,'next',8)
    assert.deepEqual(observed,[['b',10],['a',9]])
    const allSuspended=await Promise.all(delegateTickets.map((ticket)=>rpc.step(ticket.owner,ticket,'next',99)))
    const cursors=allSuspended.map((reply,i)=>check(reply,i+3,'next',99))
    const bad=copy(runs.get('inner').state);bad.frame.delegate.frame.cell=17
    await assert.rejects(async()=>rpc.step('inner',cursors[0],'throw',6,bad),/no caller checkpoint/)
    await assert.rejects(async()=>rpc.step('inner',cursors[1],'throw',6),/wrong generator ticket/)
    const controls=[['throw',6],['throw',6],['return',7],['next',8]]
    const advanced=await Promise.all(cursors.map((ticket,i)=>rpc.step(ticket.owner,ticket,...controls[i])))
    const current=advanced.map((reply,i)=>check(reply,i+3,...controls[i]))
    assert.deepEqual(advanced.map(({delta})=>delta),[[],[4],[4,4],[4,4]])
    const endings=await Promise.all(current.slice(0,2).map((ticket)=>rpc.step(ticket.owner,ticket,'next',9)))
    endings.forEach((reply,i)=>check(reply,i+3,'next',9))
    assert.deepEqual(endings.map(({result,delta})=>[result,delta]),[
      [{done:true,value:12},[9,11]],[{done:true,value:11},[9]],
    ])
  }finally{globalThis.fetch=saved}
})

test('canonical namespace re-export routes share only the actual defining namespace in a mixed batch',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile,runStaticGraph:run,namespaceExportsGraphFormat:standalone,namespaceGraphFormat:prior}
    =await load('linked-ns-export/static-esm-graph.mjs')
  const {lowerLinkedModuleEnvelope:lower,linkedNamespaceExportsFormat:canonical,requiredLinkedEnvelopeCapability:required,
    createLinkedModuleStepper:stepper}=await load('linked-ns-export/linked-module-envelope.mjs')
  const dir=resolve(root,'linked-ns-export/exported-namespace-fixtures')
  const source=Object.fromEntries(['core','barrel','forward','entry','mirror'].map((n)=>['./'+n+'.js',
    readFileSync(resolve(dir,n+'.js'),'utf8')]))
  const original=compile(source,'./entry.js',{namespaceExports:true}),linked=lower(original)
  const old=compile({'./entry.js':"import * as n from './src.js'; observe(n.v);",
    './src.js':'export const v = 13;'},'./entry.js',{namespaces:true})
  const runners=new Map([[standalone,run],[prior,run],[canonical,(data)=>{
    assert.equal(required(data),canonical)
    const machine=stepper(data)
    while(machine.step()){}
    return machine.result()
  }]])
  let requests=0
  const published=[]
  class Endpoint extends RpcTarget{
    check(reader,plan){
      assert(runners.has(reader)&&reader===plan.format,'wrong namespace export reader')
      const result=runners.get(reader)(plan)
      published.push(reader)
      return result
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/exported-namespace'))
    assert.equal(required(linked),canonical)
    const barrel=linked.modules.find(({url})=>url==='./barrel.js')
    assert.deepEqual(barrel.exports,[['default',['namespace','./core.js']],['ns',['namespace','./core.js']]])
    const badTarget=copy(linked)
    badTarget.modules.find(({url})=>url==='./barrel.js').exports[0][1][1]='./absent.js'
    const badRoute=copy(linked)
    badRoute.modules.find(({url})=>url==='./entry.js').steps.push(['observe',['namespace-path',['outer','ns','unknown']]])
    await assert.rejects(async()=>rpc.check(canonical,badTarget))
    await assert.rejects(async()=>rpc.check(canonical,badRoute),/Absent linked namespace export/)
    await assert.rejects(async()=>rpc.check(prior,linked),/wrong namespace export reader/)
    assert.deepEqual(published,[])
    const before=requests
    const [out,s,p]=await Promise.all([rpc.check(canonical,linked),rpc.check(standalone,original),rpc.check(prior,old)])
    assert.equal(requests-before,1)
    const expected={status:'ok',trace:[['./core.js',8],...[8,1,true,true,true,8,false,8].map((v)=>['./entry.js',v])]}
    assert.deepEqual(out,expected)
    assert.deepEqual(s,out)
    assert.deepEqual(p,{status:'ok',trace:[['./entry.js',13]]})
    const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(dir,'native.mjs')],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    assert.deepEqual(native,out.trace.map(([,value])=>value))
    assert.deepEqual(published.sort(),[canonical,standalone,prior].sort())
  }finally{globalThis.fetch=saved}
})

test('decoded quoted export identity coexists with ordinary namespace routes on local wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile,runStaticGraph:run,quotedNamespaceExportsGraphFormat:standalone,namespaceGraphFormat:prior}
    =await load('quoted-ns/static-esm-graph.mjs')
  const {lowerLinkedModuleEnvelope:lower,linkedQuotedNamespaceExportsFormat:quoted,requiredLinkedEnvelopeCapability:required,
    runLinkedModuleEnvelope:runLinked}=await load('quoted-ns/linked-module-envelope.mjs')
  const dir=resolve(root,'quoted-ns/quoted-export-fixtures')
  const source=(kind)=>Object.fromEntries(['entry','barrel','core'].map((n)=>['./'+n+'.mjs',
    readFileSync(resolve(dir,kind,n+'.mjs'),'utf8')]))
  const build=(src)=>compile(src,'./entry.mjs',{quotedNamespaceExports:true})
  const src=source('valid'),legacy=build(src),plan=lower(legacy)
  const escaped=lower(build({...src,'./entry.mjs':src['./entry.mjs'].replaceAll("'x-y'","'x\\u002dy'")}))
  assert.deepEqual(escaped,plan,'equivalent spelled exports lower to the same decoded identity')
  const retarget=lower(build({...src,'./entry.mjs':src['./entry.mjs'].replace("outer['x-y']","outer['plain']")}))
  assert.notDeepEqual(retarget,plan)
  assert.equal(required(retarget),quoted,'explicit existing name is admitted as a different operation')
  const old=compile({'./entry.mjs':"import * as n from './core.mjs'; observe(n.v);",
    './core.mjs':'export const v = 13;'},'./entry.mjs',{namespaces:true})
  const port={module:'./barrel.mjs',export:'x-y',cell:'./core.mjs:value',type:'number'}
  const registration=createRegisteredArtifacts([{owner:'quoted-fixture',profile:quoted,artifact:plan,
    run:(data)=>runLinked(data,{exportRead:port})}])
  const policies=new Map([[quoted,runLinked],[standalone,run],[prior,run]])
  const published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    check(reader,data){
      assert(policies.has(reader)&&reader===data.format,'wrong quoted namespace reader')
      const result=policies.get(reader)(data)
      published.push(reader)
      return result
    }
    registered(owner,reader,data){
      const result=registration.run(owner,reader,data)
      published.push('registered')
      return result
    }
  }
  const native=(kind)=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(dir,'native.mjs'),kind],
    {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/quoted-names'))
    assert.throws(()=>build(source('duplicate')),/Duplicate explicit export/)
    assert.deepEqual(native('duplicate'),{status:'SyntaxError',trace:[]})
    assert.equal(requests,0)
    const wrong=copy(plan)
    wrong.modules.find(({url})=>url==='./entry.mjs').steps.push(['observe',['namespace-path',['outer','absent-name']]])
    await assert.rejects(async()=>rpc.check(quoted,wrong),/Absent linked namespace export/)
    await assert.rejects(async()=>rpc.check(prior,plan),/wrong quoted namespace reader/)
    await assert.rejects(async()=>rpc.registered('quoted-fixture',quoted,retarget),/artifact differs/)
    assert.deepEqual(published,[])
    const before=requests
    const [a,b,c,d,e]=await Promise.all([rpc.check(quoted,plan),rpc.check(standalone,legacy),rpc.check(prior,old),
      rpc.registered('quoted-fixture',quoted,escaped),rpc.check(quoted,retarget)])
    assert.equal(requests-before,1)
    const expected={status:'ok',trace:[8,8,1,8,8,true].map((v)=>['./entry.mjs',v])}
    assert.deepEqual({status:a.status,trace:a.trace.map(([,v])=>v)},native('valid'))
    assert.deepEqual(a,expected);assert.deepEqual(b,expected);assert.deepEqual(e,expected)
    assert.deepEqual(c,{status:'ok',trace:[['./entry.mjs',13]]})
    assert.deepEqual(d,{...expected,output:{...port,value:8}})
    assert.equal(published.length,5)
  }finally{globalThis.fetch=saved}
})

test('owned async generator queues two wire requests until its own fixture settles',async()=>{
  const {eventFormat,lowerAsyncGenerator:lower,startAsyncGenerator:start,stepAsyncGenerator:step}
    =await load('async-generator-wire/portable-async-generator.mjs')
  const {emitTypeScriptModuleArtifact}=await load('async-generator-wire/portable-ts.mjs')
  const previous=await load('generator-wire/portable-generator.mjs')
  const priorPlan=previous.lowerGenerator('export function* run(cell){try{yield cell;return cell;}finally{observe(cell);}}')
  const typed=`
    import type {Count} from './types.js';
    declare function observe(value: Count): void;
    declare function pause(label: "load"): Promise<Count>;
    export async function* run(cell: Count): AsyncGenerator<Count, Count, Count> {
      try { cell = await pause("load"); yield cell; cell = yield cell + 1; return cell; }
      finally { observe(cell); }
    }`
  const {entry,javascript}=emitTypeScriptModuleArtifact({'./state.ts':'export {};',
    './types.ts':'export type Count = number;','./entry.ts':typed}).moduleArtifact
  assert.deepEqual(Object.keys(javascript),[entry])
  const plan=lower(javascript[entry])
  const reader='portable-owned-async-generator-fixture/1'
  const ownerValues=new Map([['left',5],['right',15]])
  const active=new Map(),journal=[]
  let requests=0
  const advance=(owner,ticket,event)=>{
    const session=active.get(owner)
    assert(session,'unknown async generator owner')
    assert.deepEqual(ticket,{owner,cursor:session.cursor},'wrong async generator cursor')
    const next=step(plan,session.state,{format:eventFormat,...event})
    const results=next.state.results.slice(session.state.results.length)
    const delta=next.state.observations.slice(session.state.observations.length)
    session.state=next.state;session.cursor++
    if(next.request)session.receipt={owner,step:next.request.step,label:next.request.label}
    if(event.kind==='fixture-resolve')session.receipt=undefined
    journal.push(...results.map((result)=>[owner,result]))
    return {ticket:{owner,cursor:session.cursor},results,delta,...(next.request?{receipt:session.receipt}:{})}
  }
  class Endpoint extends RpcTarget{
    open(version,owner,submitted){
      assert.equal(version,reader,'wrong async generator reader')
      assert(ownerValues.has(owner)&&!active.has(owner),'unknown async generator owner')
      assert.deepEqual(submitted,plan,'wrong async generator plan')
      active.set(owner,{state:start(plan,1),cursor:0})
      return {owner,cursor:0}
    }
    next(owner,ticket,id,value){return advance(owner,ticket,{kind:'next',id,value})}
    tick(owner,ticket){return advance(owner,ticket,{kind:'tick'})}
    deliver(owner,ticket,receipt,...extras){
      assert.equal(extras.length,0,'external reply cannot override fixture')
      const expected=active.get(owner)?.receipt
      assert(expected,'no pending owned await')
      assert.deepEqual(receipt,expected,'wrong async generator receipt')
      return advance(owner,ticket,{kind:'fixture-resolve',step:expected.step,value:ownerValues.get(owner)})
    }
    previous(){
      return previous.stepGenerator(priorPlan,previous.startGenerator(priorPlan,22),
        {format:previous.controlFormat,kind:'next',value:0,step:0}).result
    }
  }
  const native=()=>{
    let release
    const wait=new Promise((resolve)=>{release=resolve}),tape=[]
    async function* model(cell){try{cell=await wait;yield cell;cell=yield cell+1;return cell}finally{tape.push(cell)}}
    const machine=model(1),results=[]
    const promises=[90,91].map((v,id)=>machine.next(v).then((outcome)=>results.push({id,...outcome})))
    return {machine,tape,results,release,promises}
  }
  const references=[native(),native()]
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/async-generator'))
    await assert.rejects(async()=>rpc.open('wrong','left',plan),/wrong async generator reader/)
    const before=requests
    const [left,right,old]=await Promise.all([rpc.open(reader,'left',plan),rpc.open(reader,'right',plan),rpc.previous()])
    assert.equal(requests-before,1)
    assert.deepEqual(old,{done:false,value:22})
    let edges=await Promise.all([left,right].map((t)=>rpc.next(t.owner,t,0,90)))
    edges=await Promise.all(edges.map(({ticket:t})=>rpc.tick(t.owner,t)))
    const receipts=edges.map(({receipt})=>receipt)
    edges=await Promise.all(edges.map(({ticket:t})=>rpc.next(t.owner,t,1,91)))
    assert.deepEqual(edges.map(({results})=>results),[[],[]])
    assert.deepEqual(references.map(({results})=>results),[[],[]])
    const lt=edges[0].ticket,rt=edges[1].ticket
    await assert.rejects(async()=>rpc.deliver('left',lt,receipts[1]),/wrong async generator receipt/)
    await assert.rejects(async()=>rpc.deliver('left',rt,receipts[0]),/wrong async generator cursor/)
    await assert.rejects(async()=>rpc.deliver('left',lt,receipts[0],1000),/external reply/)
    assert.deepEqual(journal,[])
    const drain=async(initial)=>{
      const all=[],tape=[]
      let edge=initial
      for(let i=0;i<16;i++){
        all.push(...edge.results);tape.push(...edge.delta)
        if(!active.get(edge.ticket.owner).state.jobs.length)return {edge,all,tape}
        edge=await rpc.tick(edge.ticket.owner,edge.ticket)
      }
      assert.fail('fixture scheduler did not quiesce')
    }
    const deliveredLeft=await rpc.deliver('left',lt,receipts[0])
    assert.deepEqual(deliveredLeft.results,[])
    await assert.rejects(async()=>rpc.deliver('left',deliveredLeft.ticket,receipts[0]),/no pending owned await/)
    const a=await drain(deliveredLeft)
    const A=references[0],B=references[1]
    A.release(5);await Promise.all(A.promises)
    assert.deepEqual(a.all,A.results)
    assert.deepEqual(a.all,[{id:0,done:false,value:5},{id:1,done:false,value:6}])
    assert.deepEqual(B.results,[])
    assert(journal.every(([owner])=>owner==='left'))
    const b=await drain(await rpc.deliver('right',rt,receipts[1]))
    B.release(15);await Promise.all(B.promises)
    assert.deepEqual(b.all,B.results)
    assert.deepEqual(b.all,[{id:0,done:false,value:15},{id:1,done:false,value:16}])
    const ending=await Promise.all([a,b].map(({edge:{ticket:t}},i)=>rpc.next(t.owner,t,2,7+i)))
    for(const [i,edge] of ending.entries()){
      const end=await drain(edge)
      const ref=references[i]
      assert.deepEqual(end.all,[{id:2,...await ref.machine.next(7+i)}])
      assert.deepEqual(end.tape,ref.tape)
    }
  }finally{globalThis.fetch=saved}
})

test('Unicode quoted namespace keeps code units, legacy profiles and exact receiver identity',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile}=await load('unicode-ns/static-esm-graph.mjs')
  const {lowerLinkedModuleEnvelope:lower,linkedUnicodeNamespaceExportsFormat:unicode,linkedQuotedNamespaceExportsFormat:ascii,
    requiredLinkedEnvelopeCapability:required,runLinkedModuleEnvelope:runLinked}
    =await load('unicode-ns/linked-module-envelope.mjs')
  const earlierCompiler=await load('quoted-ns/static-esm-graph.mjs')
  const earlier=await load('quoted-ns/linked-module-envelope.mjs')
  const dir=resolve(root,'unicode-ns/quoted-export-fixtures')
  const source=(kind,files=['entry','core'])=>Object.fromEntries(files.map((n)=>['./'+n+'.mjs',
    readFileSync(resolve(dir,kind,n+'.mjs'),'utf8')]))
  const build=(src)=>lower(compile(src,'./entry.mjs',{quotedNamespaceExports:'unicode'}))
  const src=source('unicode'),plan=build(src)
  const old=earlier.lowerLinkedModuleEnvelope(earlierCompiler.compileStaticGraph(source('valid',['entry','core','barrel']),
    './entry.mjs',{quotedNamespaceExports:true}))
  const escaped=build({...src,'./core.mjs':src['./core.mjs'].replace("'é'","'\\u00e9'")})
  const retarget=build({...src,'./entry.mjs':src['./entry.mjs'].replace("ns['é']","ns['é']")})
  assert.deepEqual(escaped,plan)
  assert.notDeepEqual(retarget,plan)
  assert.equal(required(retarget),unicode)
  const keys=['10-x','2-x','a','a!','e\u0301','\u00e9','🌍','\uE000']
  assert.deepEqual(plan.modules.find(({url})=>url==='./core.mjs').exports.map(([name])=>name),keys)
  const expected=(n)=>({status:'ok',trace:[3,4,5,3,n,keys.join(',')].map((v)=>['./entry.mjs',v])})
  const registration=createRegisteredArtifacts([{owner:'unicode-owner',profile:unicode,artifact:plan,run:runLinked}])
  const published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    check(reader,data){
      assert([unicode,ascii].includes(reader)&&reader===data.format,'wrong Unicode namespace reader')
      assert.equal(required(data),reader)
      const result=runLinked(data)
      published.push(reader)
      return result
    }
    pinned(owner,reader,data){
      const result=registration.run(owner,reader,data)
      published.push('pinned')
      return result
    }
  }
  const native=(kind)=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(dir,'native.mjs'),kind],
    {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/unicode-export'))
    assert.throws(()=>build(source('surrogate')),/ill-formed Unicode/)
    assert.deepEqual(native('surrogate'),{status:'SyntaxError',trace:[]})
    assert.equal(requests,0,'malformed decoded text must fail before possible codec substitution')
    await assert.rejects(async()=>rpc.check(ascii,plan),/wrong Unicode namespace reader/)
    await assert.rejects(async()=>rpc.check(ascii,{...plan,format:ascii}))
    await assert.rejects(async()=>rpc.pinned('unicode-owner',unicode,retarget),/artifact differs/)
    assert.deepEqual(published,[])
    const before=requests
    const [u,p,t,a]=await Promise.all([rpc.check(unicode,plan),rpc.pinned('unicode-owner',unicode,escaped),
      rpc.check(unicode,retarget),rpc.check(ascii,old)])
    assert.equal(requests-before,1)
    assert.deepEqual(u,expected(4));assert.deepEqual(p,u);assert.deepEqual(t,expected(3))
    assert.deepEqual(native('unicode'),{status:'ok',trace:u.trace.map(([,value])=>value)})
    assert.deepEqual(a,earlier.runLinkedModuleEnvelope(old))
    assert.deepEqual(a.trace.map(([,value])=>value),[8,8,1,8,8,true])
    assert.equal(published.length,4)
  }finally{globalThis.fetch=saved}
})

test('one receiver-owned graph combines namespace identity and live callable rebinding on local wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile,runStaticGraph:run,namespaceCallableGraphFormat:standalone}=await load('composed-ns/static-esm-graph.mjs')
  const {lowerLinkedModuleEnvelope:lower,createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required,
    linkedNamespaceCallableFormat:composed}=await load('composed-ns/linked-module-envelope.mjs')
  const oldCallCompiler=await load('linked-callable/static-esm-graph.mjs'),oldCall=await load('linked-callable/linked-module-envelope.mjs')
  const oldNsCompiler=await load('linked-ns-export/static-esm-graph.mjs'),oldNs=await load('linked-ns-export/linked-module-envelope.mjs')
  const source=(dir,names,ext)=>Object.fromEntries(names.map((n)=>['./'+n+ext,readFileSync(resolve(root,dir,n+ext),'utf8')]))
  const dir='composed-ns/namespace-callable-fixtures'
  const authored=compile(source(dir,['entry','owner','early','barrel','mirror'],'.mjs'),'./entry.mjs',{namespaceCallable:true})
  const plan=lower(authored)
  const plainCall=oldCall.lowerLinkedModuleEnvelope(oldCallCompiler.compileStaticGraph(
    source('default-callable/default-callable-fixtures/hoisted',['entry','consumer','barrel'],'.mjs'),
    './entry.mjs',{defaultCallable:true}))
  const plainNamespace=oldNs.lowerLinkedModuleEnvelope(oldNsCompiler.compileStaticGraph(
    source('linked-ns-export/exported-namespace-fixtures',['core','barrel','forward','entry','mirror'],'.js'),
    './entry.js',{namespaceExports:true}))
  const observe=(actual)=>{
    const machine=stepper(actual), initial=machine.snapshot()
    const cell='./owner.mjs:work'
    const ready={cell,kind:initial.cells.find(({id})=>id===cell).contents.kind,
      owner:initial.modules.find(({url})=>url==='./owner.mjs').status}
    const writes=[]
    for(let edge;(edge=machine.step());){
      for(const event of edge.signals)if(event.kind==='write-default-callable')writes.push(event)
    }
    assert.equal(writes.length,1)
    return {ready,result:machine.result()}
  }
  const registration=createRegisteredArtifacts([{owner:'graph-owner',profile:composed,artifact:plan,run:observe}])
  const other=new Map([[standalone,run],[plainCall.format,oldCall.runLinkedModuleEnvelope],
    [plainNamespace.format,oldNs.runLinkedModuleEnvelope]])
  const published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    check(reader,data){
      assert(other.has(reader)&&reader===data.format,'wrong legacy composed graph reader')
      const outcome=other.get(reader)(data)
      published.push(reader)
      return outcome
    }
    registered(owner,reader,data){
      const outcome=registration.run(owner,reader,data)
      published.push(reader)
      return outcome
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/composed-namespace'))
    assert.equal(required(plan),composed)
    const forged=copy(plan)
    forged.modules.find(({url})=>url==='./early.mjs').steps.push(['write-default-callable','./owner.mjs:work',12])
    assert.throws(()=>stepper(forged),/Invalid defining-module callable write/)
    await assert.rejects(async()=>rpc.registered('graph-owner',composed,forged),/artifact differs/)
    await assert.rejects(async()=>rpc.registered('other-owner',composed,plan),/unregistered artifact owner/)
    await assert.rejects(async()=>rpc.check(plainNamespace.format,plan),/wrong legacy composed graph reader/)
    await assert.rejects(async()=>rpc.check(plainCall.format,{...plan,format:plainCall.format}))
    assert.deepEqual(published,[])
    const before=requests
    const [c,s,f,n]=await Promise.all([rpc.registered('graph-owner',composed,plan),rpc.check(standalone,authored),
      rpc.check(plainCall.format,plainCall),rpc.check(plainNamespace.format,plainNamespace)])
    assert.equal(requests-before,1)
    const expected={status:'ok',trace:[['./early.mjs',7],['./owner.mjs',7],['./owner.mjs',11],['./entry.mjs',true],
      ['./entry.mjs',false],['./entry.mjs',11],['./entry.mjs',11]]}
    assert.deepEqual(c,{ready:{cell:'./owner.mjs:work',kind:'default-callable',owner:'unstarted'},result:expected})
    assert.deepEqual(s,expected)
    assert.deepEqual(f,oldCall.runLinkedModuleEnvelope(plainCall))
    assert.deepEqual(n,oldNs.runLinkedModuleEnvelope(plainNamespace))
    const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs')],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    assert.deepEqual(native,c.result.trace.map(([,value])=>value))
    assert.deepEqual(published.sort(),[composed,standalone,plainCall.format,plainNamespace.format].sort())
  }finally{globalThis.fetch=saved}
})

test('owned async generator catch distinguishes host rejection from queued language throw over wire',async()=>{
  const modern=await load('async-catch-wire/portable-async-generator.mjs')
  const prior=await load('async-generator-wire/portable-async-generator.mjs')
  const {emitTypeScriptModuleArtifact}=await load('async-catch-wire/portable-ts.mjs')
  const typed=`
    import type { Count, Yield } from './types.js';
    declare function observe(value: Count): void;
    declare function pause(label: "load"): Promise<Count>;
    export async function* run(cell: Count): AsyncGenerator<Yield, Count, Count> {
      try { cell = await pause("load"); yield cell; cell = yield cell + 1; return cell; }
      catch (error: unknown) { cell = yield error as Yield; return cell + 1; }
      finally { observe(cell); }
    }`
  const {entry,javascript}=emitTypeScriptModuleArtifact({'./state.ts':'export {};',
    './types.ts':'export type Count = number; export type Yield = Count | string;',
    './entry.ts':typed}).moduleArtifact
  const circuit=modern.lowerAsyncGenerator(javascript[entry])
  const basic=prior.lowerAsyncGenerator("export async function* run(cell){try{cell=await pause('load'); yield cell; cell=yield cell+1; return cell;}finally{observe(cell);}}")
  const v1='portable-owned-async-generator-fixture/1',v2='portable-owned-async-generator-catch-fixture/1'
  const fixtures=new Map([
    ['fixture',{profile:v2,plan:circuit,engine:modern,kind:'fixture-reject',value:'fixture'}],
    ['queued',{profile:v2,plan:circuit,engine:modern,kind:'fixture-resolve',value:5}],
    ['legacy',{profile:v1,plan:basic,engine:prior,kind:'fixture-resolve',value:2}],
  ])
  const active=new Map()
  const tick=(owner,ticket,event)=>{
    assert(event&&fixtures.has(owner),'invalid async generator owner')
    const state=active.get(owner),fixture=fixtures.get(owner)
    assert.deepEqual(ticket,{owner,cursor:state.cursor},'wrong async control cursor')
    const next=fixture.engine.stepAsyncGenerator(fixture.plan,state.snapshot,{format:fixture.engine.eventFormat,...event})
    const results=next.state.results.slice(state.snapshot.results.length)
    const delta=next.state.observations.slice(state.snapshot.observations.length)
    state.snapshot=next.state;state.cursor++
    state.receipt=next.request?{owner,step:next.request.step,label:next.request.label}:null
    return {ticket:{owner,cursor:state.cursor},results,delta,receipt:state.receipt,jobCount:state.snapshot.jobs.length}
  }
  class Endpoint extends RpcTarget{
    open(owner,profile,plan){
      const fixture=fixtures.get(owner)
      assert(fixture&&fixture.profile===profile&&!active.has(owner),'wrong async catch reader or owner')
      assert.deepEqual(plan,fixture.plan,'wrong async catch artifact')
      active.set(owner,{snapshot:fixture.engine.startAsyncGenerator(plan,4),cursor:0})
      return {owner,cursor:0}
    }
    control(owner,ticket,kind,id,value){
      assert(['next','tick','throw'].includes(kind),'fixture delivery is not source control')
      assert(kind!=='throw'||fixtures.get(owner)?.profile===v2,'prior reader has no queued throw')
      return tick(owner,ticket,kind==='tick'?{kind}:{kind,id,value})
    }
    deliver(owner,ticket,receipt,...extras){
      const expected=active.get(owner)?.receipt
      assert.equal(extras.length,0,'no caller supplied outcome')
      assert(expected,'no pending receipt')
      assert.deepEqual(receipt,expected,'foreign fixture receipt')
      const {kind,value}=fixtures.get(owner)
      return tick(owner,ticket,{kind,step:expected.step,value})
    }
  }
  const native=(origin)=>{
    let resolve,reject
    const wait=new Promise((yes,no)=>{resolve=yes;reject=no})
    const tape=[],settled=[]
    async function* model(cell){
      try{cell=await wait;yield cell;cell=yield cell+1;return cell}
      catch(error){cell=yield error;return cell+1}
      finally{tape.push(cell)}
    }
    const machine=model(4),first=machine.next(0).then((r)=>settled.push({id:0,...r}))
    const second=(origin==='fixture'?machine.next(8):machine.throw('injected')).then((r)=>settled.push({id:1,...r}))
    return {resolve,reject,tape,settled,machine,both:Promise.all([first,second])}
  }
  let count=0
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{count++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/async-catch-generator'))
    await assert.rejects(async()=>rpc.open('fixture',v1,circuit),/wrong async catch reader/)
    const before=count
    const owners=await Promise.all([...fixtures].map(([owner,{profile,plan}])=>rpc.open(owner,profile,plan)))
    assert.equal(count-before,1)
    let edges=await Promise.all(owners.map((t)=>rpc.control(t.owner,t,'next',0,0)))
    edges=await Promise.all(edges.map(({ticket:t})=>rpc.control(t.owner,t,'tick')))
    edges=await Promise.all(edges.map(({ticket:t},i)=>i===1?rpc.control(t.owner,t,'throw',1,'injected'):rpc.control(t.owner,t,'next',1,8)))
    assert.deepEqual(edges.map(({results,delta})=>[results,delta]),[[[],[]],[[],[]],[[],[]]])
    const [f,q]=edges
    await assert.rejects(async()=>rpc.control('fixture',f.ticket,'fixture-reject',0,'fake'),/not source control/)
    await assert.rejects(async()=>rpc.deliver('fixture',f.ticket,q.receipt),/foreign fixture receipt/)
    await assert.rejects(async()=>rpc.deliver('queued',q.ticket,q.receipt,'fake'),/no caller supplied outcome/)
    const refs=[native('fixture'),native('queued')]
    await Promise.resolve()
    assert.deepEqual(refs.map(({settled})=>settled),[[],[]])
    const drain=async(initial)=>{
      const results=[],delta=[]
      let edge=initial
      for(let i=0;i<16;i++){
        results.push(...edge.results);delta.push(...edge.delta)
        if(!edge.jobCount)return {results,delta,ticket:edge.ticket}
        edge=await rpc.control(edge.ticket.owner,edge.ticket,'tick')
      }
      assert.fail('fixture did not quiesce')
    }
    const delivered=await Promise.all(edges.map(({ticket,receipt})=>rpc.deliver(ticket.owner,ticket,receipt)))
    assert.deepEqual(delivered.map(({results})=>results),[[],[],[]])
    const [f1,q1,old]=await Promise.all(delivered.map(drain))
    refs[0].reject('fixture');refs[1].resolve(5)
    await Promise.all(refs.map(({both})=>both))
    assert.deepEqual(f1.results,refs[0].settled)
    assert.deepEqual(f1.results,[{id:0,done:false,value:'fixture'},{id:1,done:true,value:9}])
    assert.deepEqual(f1.delta,refs[0].tape)
    assert.deepEqual(q1.results,refs[1].settled)
    assert.deepEqual(q1.results,[{id:0,done:false,value:5},{id:1,done:false,value:'injected'}])
    assert.deepEqual(q1.delta,[])
    assert.deepEqual(old.results,[{id:0,done:false,value:2},{id:1,done:false,value:3}])
    const terminal=await drain(await rpc.control('queued',q1.ticket,'next',2,8))
    assert.deepEqual(terminal.results,[{id:2,...await refs[1].machine.next(8)}])
    assert.deepEqual(terminal.delta,refs[1].tape)
    assert.deepEqual(terminal.delta,[8])
  }finally{globalThis.fetch=saved}
})

test('owned async namespace exposes typed publication only after successful producer resume',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile}=await load('async-ns/static-esm-graph.mjs')
  const {lowerLinkedModuleEnvelope:lower,linkedNamespaceAsyncFormat:profile,requiredLinkedEnvelopeCapability:required,
    createLinkedModuleStepper:stepper}=await load('async-ns/linked-module-envelope.mjs')
  const priorCompiler=await load('wait-cycle/static-esm-graph.mjs'),priorReader=await load('wait-cycle/linked-module-envelope.mjs')
  const prior=priorReader.lowerLinkedModuleEnvelope(priorCompiler.compileStaticGraph({
    './entry.mjs':"const m=await import('./reading.mjs'); observe(m.v);",
    './reading.mjs':'export const v=17;'},'./entry.mjs',{dynamic:true}))
  const dir=resolve(root,'async-ns/namespace-async-fixtures')
  const src=Object.fromEntries(['entry','producer','barrel','side'].map((n)=>['./'+n+'.mjs',readFileSync(resolve(dir,n+'.mjs'),'utf8')]))
  const make=(content)=>lower(compile(content,'./entry.mjs',{namespaceAsync:true}))
  const authorized=new Map([['resolve',make(src)],['reject',make({...src,'./producer.mjs':src['./producer.mjs'].replace('pause(1)','pause(0)')})]])
  const port={module:'./entry.mjs',export:'latest',cell:'./producer.mjs:count',type:'number'}
  const sessions=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,plan){
      assert.equal(reader,profile,'wrong async namespace reader')
      assert(authorized.has(owner)&&!sessions.has(owner),'unknown producer owner')
      assert.deepEqual(plan,authorized.get(owner),'wrong producer artifact')
      assert.equal(required(plan),reader)
      sessions.set(owner,{machine:stepper(plan,{exportRead:port}),cursor:0})
      return {owner,cursor:0}
    }
    advance(owner,ticket,...extras){
      assert.equal(extras.length,0,'inspection snapshot is not a resume')
      const session=sessions.get(owner)
      assert(session,'unknown producer owner')
      assert.deepEqual(ticket,{owner,cursor:session.cursor},'wrong producer cursor')
      const transition=session.machine.step()
      assert(transition,'no owned producer step')
      session.cursor++
      const cell=transition.after.cells.find(({id})=>id===port.cell).contents
      const producer=transition.after.modules.find(({url})=>url==='./producer.mjs').status
      const entry=transition.after.modules.find(({url})=>url===port.module).status
      return {ticket:{owner,cursor:session.cursor},kind:transition.job.kind,cell,producer,entry,
        observed:transition.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    read(owner,observer,requested){
      const session=sessions.get(owner)
      assert(session&&observer==='product','wrong export observer')
      assert.deepEqual(requested,port,'wrong typed live port')
      const result=session.machine.result()
      if(result.output)published.push([owner,result.output.value])
      return result
    }
    previous(){return priorReader.runLinkedModuleEnvelope(prior)}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/async-namespace'))
    const before=requests
    const [ok,no,p]=await Promise.all([rpc.open('resolve',profile,authorized.get('resolve')),
      rpc.open('reject',profile,authorized.get('reject')),rpc.previous()])
    assert.equal(requests-before,1)
    assert.deepEqual(p,{status:'ok',trace:[['./entry.mjs',17]]})
    const [a,b]=await Promise.all([rpc.advance('resolve',ok),rpc.advance('reject',no)])
    for(const step of [a,b]){
      assert.equal(step.kind,'start')
      assert.equal(step.producer,'paused')
      assert.equal(step.entry,'waiting')
      assert.deepEqual(step.cell,{kind:'number',value:1})
      assert.deepEqual(step.observed,[1,3])
    }
    await assert.rejects(async()=>rpc.read('resolve','product',port),/queued jobs/)
    await assert.rejects(async()=>rpc.read('reject','product',port),/queued jobs/)
    await assert.rejects(async()=>rpc.read('resolve','producer-local',port),/wrong export observer/)
    await assert.rejects(async()=>rpc.read('resolve','product',{...port,cell:'./side.mjs:count'}),/wrong typed live port/)
    await assert.rejects(async()=>rpc.advance('resolve',b.ticket),/wrong producer cursor/)
    await assert.rejects(async()=>rpc.advance('resolve',a.ticket,b),/snapshot is not a resume/)
    assert.deepEqual(published,[])
    const [resumed,rejected]=await Promise.all([rpc.advance('resolve',a.ticket),rpc.advance('reject',b.ticket)])
    assert.equal(resumed.kind,'pause');assert.equal(rejected.kind,'pause')
    assert.deepEqual(resumed.cell,{kind:'number',value:8});assert.deepEqual(rejected.cell,{kind:'number',value:1})
    assert.notEqual(resumed.producer,rejected.producer)
    const [pass,fail]=await Promise.all([rpc.read('resolve','product',port),rpc.read('reject','product',port)])
    assert.deepEqual(pass.output,{...port,value:8})
    assert.equal(fail.status,'FixtureRejection')
    assert(!Object.hasOwn(fail,'output'))
    assert.deepEqual(published,[['resolve',8]])
    for(const [index,result] of [pass,fail].entries()){
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(dir,'native.mjs'),index?'reject':'resolve'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({pending:[a,b][index].observed,trace:result.trace.map(([,v])=>v),
        ...(index?{reason:'fixture'}:{latest:result.output.value})},native)
    }
  }finally{globalThis.fetch=saved}
})

test('owned for-await requests gate serial next, body and awaited close on local wire',async()=>{
  const {lowerForAwait:lower,replayForAwait:replay}=await load('for-await-wire/current.mjs')
  const {replayForAwait:legacyReplay}=await load('for-await-wire/prior.mjs')
  const {emitTypeScriptModuleArtifact}=await load('for-await-wire/portable-ts.mjs')
  const typed=`
    import type { Count } from "./types.js";
    declare function fixture(): AsyncIterable<Count>;
    declare function pause(item: Count): Promise<Count>;
    export async function run(): Promise<Count> {
      let sum: Count = 0;
      for await (const item of fixture()) {
        const reply: Count = await pause(item);
        if (reply === 0) break;
        sum = sum + reply;
      }
      return sum;
    }`
  const {entry,javascript}=emitTypeScriptModuleArtifact({'./state.ts':'export {};',
    './types.ts':'export type Count = number;','./entry.ts':typed}).moduleArtifact
  const plan=lower(javascript[entry])
  const reader='portable-owned-for-await/2',prior='portable-owned-for-await/1'
  const fixture=new Map([
    ['break',[[null,0,null],reader]],['close',[[null,0,'close error'],reader]],
    ['body',[[null,'body error','close error'],reader]],['next',[['next error'],reader]],
    ['old',[[null,5,null,8,null],prior]],
  ])
  const owners=new Map(),completed=[]
  let requests=0
  const grant=(owner,state)=>state.request?{...state.request,owner}:null
  class Endpoint extends RpcTarget{
    open(owner,profile,artifact){
      const binding=fixture.get(owner)
      assert(binding&&binding[1]===profile&&!owners.has(owner),'wrong iterator owner or reader')
      assert.deepEqual(artifact,plan,'wrong iterator artifact')
      const replayBound=profile===prior?legacyReplay:replay
      const state=replayBound(plan,[])
      owners.set(owner,{journal:[],state,replayBound})
      return {grant:grant(owner,state),trace:state.trace}
    }
    deliver(owner,presented,...extras){
      assert.equal(extras.length,0,'no caller reply or replay journal')
      const active=owners.get(owner)
      assert(active?.state.request,'no owned iterator request pending')
      assert.deepEqual(presented,grant(owner,active.state),'wrong iterator operation receipt')
      const [answers]=fixture.get(owner)
      const id=active.state.request.id
      assert(id<answers.length,'no owned reply for request')
      const answer=answers[id]
      const row=typeof answer==='string'?{id,reject:answer}:{id,value:answer}
      const journal=[...active.journal,row]
      const state=active.replayBound(plan,journal)
      active.journal=journal;active.state=state
      if(state.request)return {grant:grant(owner,state),trace:state.trace}
      const {request,...outcome}=state
      completed.push([owner,outcome])
      return {grant:null,outcome}
    }
  }
  const native=async(answers)=>{
    let cursor=0
    const trace=[]
    const pick=()=>{assert(cursor<answers.length);const v=answers[cursor++];if(typeof v==='string')throw v;return v}
    let n=0
    const create=()=>({[Symbol.asyncIterator](){return this},async next(){trace.push('next');pick();return n<2?{value:++n,done:false}:{done:true}},
      async return(){trace.push('close');pick();return {done:true}}})
    const pause=async(item)=>{trace.push(['body',item]);return pick()}
    try{
      let total=0
      for await(const item of create()){const value=await pause(item);if(value===0)break;total+=value}
      assert.equal(cursor,answers.length)
      return {result:total,trace}
    }catch(error){assert.equal(cursor,answers.length);return {result:null,error,trace}}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-for-await'))
    await assert.rejects(async()=>rpc.open('break',prior,plan),/wrong iterator owner or reader/)
    const before=requests
    const names=[...fixture.keys()]
    const initial=await Promise.all(names.map((owner)=>rpc.open(owner,fixture.get(owner)[1],plan)))
    assert.equal(requests-before,1)
    assert(initial.every(({grant,trace})=>grant.kind==='next'&&trace.length===1))
    await assert.rejects(async()=>rpc.deliver('break',initial[1].grant),/wrong iterator operation receipt/)
    await assert.rejects(async()=>rpc.deliver('break',{...initial[0].grant,kind:'close'}),/wrong iterator operation receipt/)
    await assert.rejects(async()=>rpc.deliver('break',initial[0].grant,{id:0,value:1}),/no caller reply/)
    let progress=await Promise.all(initial.map(({grant})=>rpc.deliver(grant.owner,grant)))
    assert.deepEqual(progress.map(({grant})=>grant?.kind),['body','body','body',undefined,'body'])
    assert.deepEqual(progress[3].outcome,{result:null,error:'next error',trace:['next']})
    for(let tick=0;tick<5&&progress.some(({grant})=>grant);tick++){
      if(tick===1){
        assert(progress.slice(0,3).every(({grant,outcome})=>grant.kind==='close'&&!outcome))
        assert.deepEqual(completed.map(([owner])=>owner),['next'])
        await assert.rejects(async()=>rpc.deliver('break',initial[0].grant),/wrong iterator operation receipt/)
        await assert.rejects(async()=>rpc.deliver('break',progress[2].grant),/wrong iterator operation receipt/)
      }
      progress=await Promise.all(progress.map((edge)=>edge.grant?rpc.deliver(edge.grant.owner,edge.grant):edge))
    }
    assert.deepEqual(progress.map(({outcome})=>outcome),await Promise.all(names.map((owner)=>native(fixture.get(owner)[0]))))
    assert.deepEqual(progress.map(({outcome})=>outcome.error??outcome.result),[0,'close error','body error','next error',13])
    assert.equal(completed.length,5)
    await assert.rejects(async()=>rpc.deliver('break',initial[0].grant),/no owned iterator request pending/)
  }finally{globalThis.fetch=saved}
})

test('shared namespace descriptor gates async publication and preserves a zero-await graph in one batch',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile}=await load('shared-ns/static-esm-graph.mjs')
  const {lowerLinkedModuleEnvelope:lower,linkedNamespaceGraphFormat:profile,linkedNamespaceAsyncFormat:older,
    describeLinkedModuleCapability:describe,createLinkedModuleStepper:stepper}=await load('shared-ns/linked-module-envelope.mjs')
  const {compileStaticGraph:priorCompile}=await load('async-ns/static-esm-graph.mjs')
  const {lowerLinkedModuleEnvelope:priorLower,runLinkedModuleEnvelope:priorRun}=await load('async-ns/linked-module-envelope.mjs')
  const read=(dir,names)=>Object.fromEntries(names.map((n)=>['./'+n+'.mjs',readFileSync(resolve(root,dir,n+'.mjs'),'utf8')]))
  const source=read('shared-ns/namespace-async-fixtures/typed',['entry','barrel','priced','rated','side'])
  const build=(src)=>lower(compile(src,'./entry.mjs',{namespaceGraph:true}))
  const asyncGraph=build(source),syncGraph=build({...source,'./priced.mjs':source['./priced.mjs'].replace('await pause(1);','')})
  const plans=new Map([['async',asyncGraph],['sync',syncGraph]])
  const priorPlan=priorLower(priorCompile(read('async-ns/namespace-async-fixtures',['entry','producer','barrel','side']),
    './entry.mjs',{namespaceAsync:true}))
  const oldPort={module:'./entry.mjs',export:'latest',cell:'./producer.mjs:count',type:'number'}
  const port={module:'./entry.mjs',export:'latest-price',cell:'./priced.mjs:price',type:'number'}
  const keys=['é','é','🌍','']
  const published=[],live=new Map()
  let requests=0,started=0
  class Endpoint extends RpcTarget{
    open(owner,reader,descriptor,plan){
      assert.equal(reader,profile,'wrong shared namespace version')
      assert(plans.has(owner)&&!live.has(owner),'unknown registered graph owner')
      const registered=plans.get(owner)
      assert.deepEqual(descriptor,describe(registered),'descriptor differs from receiver registration')
      assert.deepEqual(plan,registered,'plan differs from receiver registration')
      const machine=stepper(registered,{exportRead:port})
      live.set(owner,{machine,cursor:0})
      started++
      return {owner,cursor:0}
    }
    advance(owner,ticket){
      const opened=live.get(owner)
      assert(opened,'unknown registered graph owner')
      assert.deepEqual(ticket,{owner,cursor:opened.cursor},'wrong shared graph cursor')
      const transition=opened.machine.step()
      assert(transition,'graph has no owned step')
      return {ticket:{owner,cursor:++opened.cursor},pending:transition.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value),
        entry:transition.after.modules.find(({url})=>url==='./entry.mjs').status,
        cells:transition.after.cells.filter(({id})=>[port.cell,'./rated.mjs:rating'].includes(id)).map(({id,contents})=>[id,contents.value])}
    }
    read(owner){
      const result=live.get(owner).machine.result()
      assert(result.output,'no typed graph output')
      published.push([owner,result.output.value])
      return result
    }
    previous(){return priorRun(priorPlan,{exportRead:oldPort})}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/shared-namespace'))
    const a=describe(asyncGraph),s=describe(syncGraph)
    assert.equal(a.capability,profile);assert.equal(s.capability,profile)
    assert.deepEqual(a.namespaceFeatures,{names:'utf16-well-formed',ownKeys:true,suspension:'owned-single-await'})
    assert.deepEqual(s.namespaceFeatures,{...a.namespaceFeatures,suspension:'none'})
    assert.deepEqual(a.namespaceConsumers,[{consumer:'./entry.mjs',producer:'./priced.mjs',cell:port.cell}])
    assert.deepEqual(s.namespaceConsumers,[])
    await assert.rejects(async()=>rpc.open('async',older,a,asyncGraph),/wrong shared namespace version/)
    await assert.rejects(async()=>rpc.open('sync',profile,a,syncGraph),/descriptor differs/)
    await assert.rejects(async()=>rpc.open('async',profile,a,syncGraph),/plan differs/)
    assert.equal(started,0);assert.deepEqual(published,[])
    const before=requests
    const [aa,ss,old]=await Promise.all([rpc.open('async',profile,a,asyncGraph),rpc.open('sync',profile,s,syncGraph),rpc.previous()])
    assert.equal(requests-before,1)
    assert.deepEqual(old.output,{...oldPort,value:8})
    const [ap,sp]=await Promise.all([rpc.advance('async',aa),rpc.advance('sync',ss)])
    assert.equal(ap.entry,'waiting')
    assert.deepEqual(ap.pending,[1,6,3])
    assert.deepEqual(Object.fromEntries(ap.cells),{[port.cell]:1,'./rated.mjs:rating':6})
    assert.deepEqual(Object.fromEntries(sp.cells),{[port.cell]:8,'./rated.mjs:rating':6})
    await assert.rejects(async()=>rpc.read('async'),/queued jobs/)
    await assert.rejects(async()=>rpc.advance('async',sp.ticket),/wrong shared graph cursor/)
    assert.deepEqual(published,[])
    const sr=await rpc.read('sync')
    assert.deepEqual(sr.output,{...port,value:8})
    assert.deepEqual(sr.trace.map(([,v])=>v),[1,8,6,3,8,6,keys.join(',')])
    const done=await rpc.advance('async',ap.ticket)
    assert.deepEqual(Object.fromEntries(done.cells),{[port.cell]:8,'./rated.mjs:rating':6})
    const ar=await rpc.read('async')
    const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
      resolve(root,'shared-ns/namespace-async-fixtures/native.mjs'),'resolve','typed'],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    assert.deepEqual({pending:ap.pending,trace:ar.trace.map(([,v])=>v),latest:ar.output.value},native)
    assert.equal(ar.trace.at(-1)[1],keys.join(','))
    assert.deepEqual(ar.output,{...port,value:8})
    assert.deepEqual(published,[['sync',8],['async',8]])
  }finally{globalThis.fetch=saved}
})

test('owned class argument must settle before allocation and only scalar receiver observations cross wire',async()=>{
  const {lowerClass:lower,beginClass:begin,finishClass:finish}=await load('class-wire/portable-class.mjs')
  const {emitTypeScriptModuleArtifact}=await load('class-wire/portable-ts.mjs')
  const earlier=await load('generator-wire/portable-generator.mjs')
  const priorPlan=earlier.lowerGenerator('export function* run(cell){try{yield cell;return cell;}finally{observe(cell);}}')
  const typed=`
    import type { Count, Readings } from "./types.js";
    declare function pause(label: "delta"): Promise<Count>;
    export async function run(): Promise<Readings> {
      class Counter {
        public value: Count = 3;
        constructor(delta: Count) { this.value = this.value + delta; }
        public read(): Count { return this.value; }
      }
      const a = new Counter(await pause("delta"));
      const b = new Counter(8);
      return [a.read(), b.read(), a === b];
    }`
  const {entry,javascript}=emitTypeScriptModuleArtifact({'./state.ts':'export {};',
    './types.ts':'export type Count = number; export type Readings = [Count, Count, boolean];',
    './entry.ts':typed}).moduleArtifact
  const plan=lower(javascript[entry]),profile='portable-owned-class-argument/1'
  const derived=await load('derived-wire/portable-class.mjs')
  const {emitTypeScriptModuleArtifact:emitDerived}=await load('derived-wire/portable-ts.mjs')
  const typedDerived=`
    import type { Count, Fields } from "./types.js";
    declare function pause(label: "delta"): Promise<Count>;
    export async function run(): Promise<Fields> {
      class Base {
        public base: Count = 3;
        constructor(delta: Count) { this.base = this.base + delta; }
      }
      class Derived extends Base {
        public derived: Count = this.base + 7;
        constructor(delta: Count) { super(delta + 2); this.derived = this.derived + 5; }
      }
      const obj = new Derived(await pause("delta"));
      return [obj.base, obj.derived];
    }`
  const compileDerived=(source)=>{
    const {entry:which,javascript:emission}=emitDerived({'./state.ts':'export {};',
      './types.ts':'export type Count = number; export type Fields = [Count, Count];','./entry.ts':source}).moduleArtifact
    return derived.lowerDerivedClass(emission[which])
  }
  const standard=compileDerived(typedDerived),shifted=compileDerived(typedDerived.replace('super(delta + 2)','super(delta + 4)'))
  const privateReader=await load('private-wire/portable-class.mjs')
  const {emitTypeScriptModuleArtifact:emitPrivate}=await load('private-wire/portable-ts.mjs')
  const typedPrivate=(first,second)=>`
    import type { Count } from "./types.js";
    export function run(): (Count | boolean)[] {
      class A { #x: Count = ${first}; static read(o: A): Count { return o.#x; } }
      class B { #x: Count = ${second}; static read(o: B): Count { return o.#x; } }
      const a = new A(), b = new B();
      const out: (Count | boolean)[] = [A.read(a), B.read(b)];
      try { A.read(b as unknown as A); } catch (error: unknown) { out.push(error instanceof TypeError); }
      return out;
    }`
  const compilePrivate=(first,second)=>{
    const {entry:which,javascript:emission}=emitPrivate({'./state.ts':'export {};',
      './types.ts':'export type Count = number;','./entry.ts':typedPrivate(first,second)}).moduleArtifact
    assert.match(emission[which],/A\.read\(b\);/)
    return privateReader.lowerPrivateClass(emission[which])
  }
  const sameBrandValues=compilePrivate(4,4),changedBrandValues=compilePrivate(9,7)
  const privateProfile=sameBrandValues.format,brandRuns=[]
  const runBrand=(plan)=>{
    const {heap,result}=privateReader.runPrivateClass(plan)
    assert.equal(heap.length,2)
    assert.notEqual(heap[0].brand,heap[1].brand)
    brandRuns.push(result)
    return {reads:result.slice(0,2),caughtBrandMismatch:result[2]}
  }
  const brandRegistration=createRegisteredArtifacts([
    {owner:'private-same',profile:privateProfile,artifact:sameBrandValues,run:runBrand},
    {owner:'private-alt',profile:privateProfile,artifact:changedBrandValues,run:runBrand},
  ])
  const inheritedReader=await load('private-inherit-wire/portable-class.mjs')
  const {emitTypeScriptModuleArtifact:emitInherited}=await load('private-inherit-wire/portable-ts.mjs')
  const typedInherited=(arg,offset)=>`
    import type { Count, Pair } from "./types.js";
    export function run(): Pair {
      class A {
        #x: Count = 3;
        constructor(n: Count) { this.#x = this.#x + n; }
        read(): Count | Pair { return this.#x; }
      }
      class B extends A {
        #x: Count = 7;
        constructor(n: Count) { super(n + ${offset}); this.#x = this.#x + n; }
        override read(): Pair { return [super.read() as Count, this.#x]; }
      }
      const o = new B(${arg});
      return o.read();
    }`
  const compileInherited=(arg,offset)=>{
    const {entry:which,javascript:emission}=emitInherited({'./state.ts':'export {};',
      './types.ts':'export type Count = number; export type Pair = [Count, Count];',
      './entry.ts':typedInherited(arg,offset)}).moduleArtifact
    assert.match(emission[which],/return \[super\.read\(\), this\.#x\];/)
    return inheritedReader.lowerPrivateInheritance(emission[which])
  }
  const inheritance=compileInherited(4,2),shiftedInheritance=compileInherited(0,4)
  const inheritedProfile=inheritance.format,inheritedRuns=[]
  const runInherited=(plan)=>{
    const {heap,result,trace}=inheritedReader.runPrivateInheritance(plan)
    assert.equal(heap.length,1)
    assert.equal(heap[0].slots.length,2)
    assert.notEqual(heap[0].slots[0].brand,heap[0].slots[1].brand)
    inheritedRuns.push(result)
    return {reads:result,trace:trace.map(([event,slot,...payload])=>[event,slot===0?'base':'derived',...payload])}
  }
  const inheritanceRegistration=createRegisteredArtifacts([
    {owner:'inherited',profile:inheritedProfile,artifact:inheritance,run:runInherited},
    {owner:'inherited-shift',profile:inheritedProfile,artifact:shiftedInheritance,run:runInherited},
  ])
  const staticReader=await load('static-class-wire/portable-class.mjs')
  const {emitTypeScriptModuleArtifact:emitStatic}=await load('static-class-wire/portable-ts.mjs')
  const typedStatic=`
    import type { Count } from "./types.js";
    declare function observe(value: Count): Count;
    declare function external(value: Count): Count;
    export function run(fail: boolean): boolean | Count {
      try {
        class A {
          static first: Count = observe(3);
          static { if (fail) throw 17; observe(this.first + 2); }
          static second: Count = observe(this.first + 4);
          own: Count = observe(7);
          constructor() { observe(this.own + 8); }
        }
        const a = new A(), b = new A();
        return a === b;
      } catch (error: unknown) { return error as Count; }
    }`
  const compileStaticClass=(source)=>{
    const {entry:which,javascript:emission}=emitStatic({'./state.ts':'export {};',
      './types.ts':'export type Count = number;','./entry.ts':source}).moduleArtifact
    return staticReader.lowerStaticClass(emission[which])
  }
  const staticPlan=compileStaticClass(typedStatic),staticProfile=staticPlan.format,staticPublications=[],staticAllocations=[]
  assert.throws(()=>compileStaticClass(typedStatic.replace('observe(this.first + 2)','external(this.first + 2)')),/Outside/)
  const staticRegistration=createRegisteredArtifacts([false,true].map((fail)=>({
    owner:fail?'static-abrupt':'static-normal',profile:staticProfile,artifact:staticPlan,
    run:(plan)=>{
      const {result,trace,heap,classState}=staticReader.runStaticClass(plan,fail)
      staticAllocations.push(heap.length)
      if(classState!==null)staticPublications.push('static-normal')
      return {result,trace}
    },
  })))
  const superRunner=await load('super-wire/portable-class.mjs')
  const {emitTypeScriptModuleArtifact:emitSuper}=await load('super-wire/portable-ts.mjs')
  const typedSuper=typedDerived
    .replace('this.base + delta; }','this.base + delta; } read(): Count { return this.base; }')
    .replace('this.derived + 5; }','this.derived + 5; } override read(): Count { return super.read() + this.derived; }')
    .replace('obj.base, obj.derived','obj.base, obj.read()')
  const compileSuper=(source)=>{
    const {entry:which,javascript:emission}=emitSuper({'./state.ts':'export {};',
      './types.ts':'export type Count = number; export type Fields = [Count, Count];','./entry.ts':source}).moduleArtifact
    return emission[which]
  }
  const method=superRunner.lowerDerivedClass(compileSuper(typedSuper))
  assert.throws(()=>superRunner.lowerDerivedClass(compileSuper(typedSuper.replace('super.read()','this.read()'))),/Outside/)
  const superProfile='portable-owned-super-method/1'
  const superOwners=new Set(['super-zero','super-six'])
  const newer='portable-owned-derived-class-argument/1'
  const derivedPlans=new Map([['derived',standard],['shifted',shifted],['derived-reject',standard]])
  const owners=['different','same','reject',...derivedPlans.keys(),...superOwners]
  const fixtures=new Map([['different',4],['same',8],['reject','unavailable'],
    ['derived',4],['shifted',4],['derived-reject','unavailable'],['super-zero',0],['super-six',6]])
  const active=new Map(),allocations=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,submitted){
      const adopted=derivedPlans.get(owner)
      const methodOwner=superOwners.has(owner)
      assert(reader===(methodOwner?superProfile:adopted?newer:profile)&&fixtures.has(owner)&&!active.has(owner),'wrong constructor reader or owner')
      assert.deepEqual(submitted,methodOwner?method:adopted??plan,'unregistered class artifact')
      const frame=methodOwner?superRunner.beginDerivedClass(method):adopted?derived.beginDerivedClass(adopted):begin(plan)
      active.set(owner,frame)
      allocations.set(owner,frame.heap.length)
      return {receipt:{owner,...frame.request},phase:'waiting',allocationCount:frame.heap.length}
    }
    deliver(owner,receipt,...extra){
      const frame=active.get(owner)
      assert(frame,'no owned constructor argument')
      assert.equal(extra.length,0,'cannot supply an argument or heap')
      assert.deepEqual(receipt,{owner,...frame.request},'wrong constructor argument receipt')
      const value=fixtures.get(owner)
      if(typeof value==='string'){
        // Host fixture rejected before constructor entry; no language heap exists.
        active.delete(owner)
        return {status:'argument-rejected',reason:value,allocationCount:allocations.get(owner)}
      }
      const adopted=derivedPlans.get(owner)
      const payload={id:frame.request.id,value}
      const {heap,result,trace}=superOwners.has(owner)?superRunner.finishDerivedClass(method,payload):
        adopted?derived.finishDerivedClass(adopted,payload):finish(plan,payload)
      allocations.set(owner,heap.length)
      active.delete(owner)
      published.push(owner)
      return {status:'ok',observations:result,...(trace?{trace}:{})}
    }
    privateBrand(owner,reader,artifact,...extras){
      assert.equal(extras.length,0,'no external private brand descriptor')
      return brandRegistration.run(owner,reader,artifact)
    }
    inherited(owner,reader,artifact,...extras){
      assert.equal(extras.length,0,'no external inherited brand descriptor')
      return inheritanceRegistration.run(owner,reader,artifact)
    }
    staticClass(owner,reader,artifact,...extras){
      assert.equal(extras.length,0,'no external static callback or selector')
      return staticRegistration.run(owner,reader,artifact)
    }
    earlier(){
      return earlier.stepGenerator(priorPlan,earlier.startGenerator(priorPlan,22),
        {format:earlier.controlFormat,kind:'next',step:0,value:0}).result
    }
  }
  const native=()=>{
    let resolve,reject
    const gate=new Promise((yes,no)=>{resolve=yes;reject=no})
    const tape=[]
    async function reference(){
      class Counter{
        value=(tape.push('field'),3)
        constructor(delta){tape.push(['ctor',delta]);this.value+=delta}
        read(){return this.value}
      }
      const a=new Counter(await gate),b=new Counter(8)
      return [a.read(),b.read(),a===b]
    }
    const result=reference().then((observations)=>({status:'ok',observations}),reason=>({status:'argument-rejected',reason,allocationCount:0}))
    return {resolve,reject,tape,result}
  }
  const nativeDerived=(shift,withMethod=false)=>{
    let resolve,reject
    const gate=new Promise((yes,no)=>{resolve=yes;reject=no}),trace=[]
    async function reference(){
      class Base{
        base=(trace.push('base-field'),3)
        constructor(delta){trace.push('base-body');this.base+=delta}
        read(){trace.push('base-method');return this.base}
      }
      class Derived extends Base{
        derived=(trace.push('derived-field'),this.base+7)
        constructor(delta){super(delta+shift);trace.push('derived-body');this.derived+=5}
        read(){trace.push('derived-method');return super.read()+this.derived}
      }
      const obj=new Derived(await gate)
      return [obj.base,withMethod?obj.read():obj.derived]
    }
    const result=reference().then((observations)=>({status:'ok',observations,trace}),reason=>({status:'argument-rejected',reason,allocationCount:0}))
    return {resolve,reject,tape:trace,result}
  }
  const refs=[native(),native(),native(),nativeDerived(2),nativeDerived(4),nativeDerived(2),nativeDerived(2,true),nativeDerived(2,true)]
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-class-argument'))
    await assert.rejects(async()=>rpc.open('same','wrong',plan),/wrong constructor reader/)
    await assert.rejects(async()=>rpc.open('derived',newer,shifted),/unregistered class artifact/)
    await assert.rejects(async()=>rpc.open('derived',profile,standard),/wrong constructor reader/)
    const forgedBrand={...sameBrandValues,brands:[0,0]}
    assert.throws(()=>privateReader.runPrivateClass(forgedBrand),/Outside/)
    await assert.rejects(async()=>rpc.privateBrand('private-same',privateProfile,forgedBrand),/artifact differs/)
    await assert.rejects(async()=>rpc.privateBrand('private-same',privateProfile,changedBrandValues),/artifact differs/)
    await assert.rejects(async()=>rpc.privateBrand('private-same',newer,sameBrandValues),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.privateBrand('private-same',privateProfile,sameBrandValues,{brands:[0,0]}),/no external private brand descriptor/)
    assert.deepEqual(brandRuns,[])
    await assert.rejects(async()=>rpc.open('super-zero',newer,method),/wrong constructor reader/)
    await assert.rejects(async()=>rpc.open('super-zero',superProfile,standard),/unregistered class artifact/)
    await assert.rejects(async()=>rpc.inherited('inherited',inheritedProfile,shiftedInheritance),/artifact differs/)
    await assert.rejects(async()=>rpc.inherited('inherited-shift',inheritedProfile,inheritance),/artifact differs/)
    await assert.rejects(async()=>rpc.inherited('inherited',privateProfile,inheritance),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.inherited('inherited',inheritedProfile,inheritance,{brands:[0,0]}),/no external inherited brand descriptor/)
    assert.deepEqual(inheritedRuns,[])
    await assert.rejects(async()=>rpc.staticClass('static-abrupt',staticProfile,staticPlan,false),/no external static callback or selector/)
    await assert.rejects(async()=>rpc.staticClass('static-normal',newer,staticPlan),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.staticClass('static-abrupt',staticProfile,{...staticPlan,callback:'external'}),/artifact differs/)
    assert.deepEqual(staticAllocations,[]);assert.deepEqual(staticPublications,[])
    const startRequests=requests
    const [a,b,c,d,e,f,g,h,p,brandSame,brandAlt,own,ownShift,staticOK,staticFail]=await Promise.all([...owners.map((owner)=>rpc.open(owner,
      superOwners.has(owner)?superProfile:derivedPlans.has(owner)?newer:profile,
      superOwners.has(owner)?method:derivedPlans.get(owner)??plan)),rpc.earlier(),rpc.privateBrand('private-same',privateProfile,sameBrandValues),
      rpc.privateBrand('private-alt',privateProfile,changedBrandValues),rpc.inherited('inherited',inheritedProfile,inheritance),
      rpc.inherited('inherited-shift',inheritedProfile,shiftedInheritance),
      rpc.staticClass('static-normal',staticProfile,staticPlan),rpc.staticClass('static-abrupt',staticProfile,staticPlan)])
    assert.equal(requests-startRequests,1)
    function nativeStatic(fail){
      const trace=[]
      const observe=(x)=>{trace.push(x);return x}
      try{
        class A{
          static first=observe(3)
          static{if(fail)throw 17;observe(this.first+2)}
          static second=observe(this.first+4)
          own=observe(7)
          constructor(){observe(this.own+8)}
        }
        const a=new A(),b=new A()
        return {result:a===b,trace}
      }catch(error){return {result:error,trace}}
    }
    assert.deepEqual([staticOK,staticFail],[nativeStatic(false),nativeStatic(true)])
    assert.deepEqual(staticOK,{result:false,trace:[3,5,7,7,15,7,15]})
    assert.deepEqual(staticFail,{result:17,trace:[3]})
    assert.deepEqual(staticAllocations,[2,0]);assert.deepEqual(staticPublications,['static-normal'])
    function nativeInherited(arg,offset){
      const trace=[]
      class A{
        #x=(trace.push(['initialize','base']),3)
        constructor(n){this.#x+=n;trace.push(['write','base',this.#x])}
        read(){trace.push(['read','base']);return this.#x}
      }
      class B extends A{
        #x=(trace.push(['initialize','derived']),7)
        constructor(n){super(n+offset);this.#x+=n;trace.push(['write','derived',this.#x])}
        read(){const a=super.read();trace.push(['read','derived']);return [a,this.#x]}
      }
      return {reads:new B(arg).read(),trace}
    }
    assert.deepEqual([own,ownShift],[nativeInherited(4,2),nativeInherited(0,4)])
    assert.deepEqual(inheritedRuns,[[9,11],[7,7]])
    function nativeBrand(first,second){
      class A { #x=first; static read(o){return o.#x} }
      class B { #x=second; static read(o){return o.#x} }
      const a=new A(),b=new B()
      let caughtBrandMismatch=false
      try{A.read(b)}catch(error){caughtBrandMismatch=error instanceof TypeError}
      return {reads:[A.read(a),B.read(b)],caughtBrandMismatch}
    }
    assert.deepEqual([brandSame,brandAlt],[nativeBrand(4,4),nativeBrand(9,7)])
    assert.deepEqual([brandSame,brandAlt],[{reads:[4,4],caughtBrandMismatch:true},{reads:[9,7],caughtBrandMismatch:true}])
    assert.deepEqual(brandRuns,[[4,4,true],[9,7,true]])
    assert.deepEqual(p,{done:false,value:22})
    assert([a,b,c,d,e,f,g,h].every((x)=>x.phase==='waiting'&&x.allocationCount===0))
    assert(refs.every(({tape})=>tape.length===0))
    await assert.rejects(async()=>rpc.deliver('same',a.receipt),/wrong constructor argument receipt/)
    await assert.rejects(async()=>rpc.deliver('different',a.receipt,8),/cannot supply/)
    await assert.rejects(async()=>rpc.deliver('derived',e.receipt),/wrong constructor argument receipt/)
    await assert.rejects(async()=>rpc.deliver('super-zero',d.receipt),/wrong constructor argument receipt/)
    assert.deepEqual([...allocations.values()],[0,0,0,0,0,0,0,0]);assert.deepEqual(published,[])
    const responses=await Promise.all([a,b,c,d,e,f,g,h].map(({receipt})=>rpc.deliver(receipt.owner,receipt)))
    refs[0].resolve(4);refs[1].resolve(8);refs[2].reject('unavailable')
    refs[3].resolve(4);refs[4].resolve(4);refs[5].reject('unavailable');refs[6].resolve(0);refs[7].resolve(6)
    assert.deepEqual(responses,await Promise.all(refs.map(({result})=>result)))
    assert.deepEqual(responses.slice(0,2).map(({observations})=>observations),[[7,11,false],[11,11,false]])
    assert.deepEqual(responses.slice(3,5).map(({observations})=>observations),[[9,21],[11,23]])
    const order=['base-field','base-body','derived-field','derived-body']
    const methodOrder=[...order,'derived-method','base-method']
    assert.deepEqual(responses.slice(6),[
      {status:'ok',observations:[5,22],trace:methodOrder},{status:'ok',observations:[11,34],trace:methodOrder},
    ])
    assert.deepEqual(refs.map(({tape})=>tape),[
      ['field',['ctor',4],'field',['ctor',8]],['field',['ctor',8],'field',['ctor',8]],[],order,order,[],methodOrder,methodOrder,
    ])
    assert.deepEqual([...allocations.values()],[2,2,0,1,1,0,1,1])
    assert.deepEqual(published,['different','same','derived','shifted','super-zero','super-six'])
    await assert.rejects(async()=>rpc.deliver('different',a.receipt),/no owned constructor argument/)
  }finally{globalThis.fetch=saved}
})

test('parallel namespace owners settle in either order and preserve a sibling write after entry rejection',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile}=await load('parallel-ns/static-esm-graph.mjs')
  const {lowerLinkedModuleEnvelope:lower,linkedNamespaceGraphFormat:profile,
    describeLinkedModuleCapability:describe,createLinkedModuleStepper:stepper}=await load('parallel-ns/linked-module-envelope.mjs')
  const priorCompiler=await load('shared-ns/static-esm-graph.mjs'),priorReader=await load('shared-ns/linked-module-envelope.mjs')
  const fixture=(dir,files)=>Object.fromEntries(files.map((n)=>['./'+n+'.mjs',readFileSync(resolve(root,dir,n+'.mjs'),'utf8')]))
  const build=(compiler,lowerer,src)=>lowerer(compiler(src,'./entry.mjs',{namespaceGraph:true}))
  const plan=build(compile,lower,fixture('parallel-ns/namespace-async-fixtures/parallel',['entry','priced','rated','left','right','side']))
  const descriptor=describe(plan)
  const dependent=build(compile,lower,fixture('parallel-ns/namespace-async-fixtures/dependent',['entry','priced','rated','left','right','side']))
  const dependentDescriptor=describe(dependent)
  const legacySrc=fixture('shared-ns/namespace-async-fixtures/typed',['entry','barrel','priced','rated','side'])
  for(const src of [legacySrc,{...legacySrc,'./priced.mjs':legacySrc['./priced.mjs'].replace('await pause(1);','')}])
    assert.deepEqual(describe(build(compile,lower,src)),priorReader.describeLinkedModuleCapability(
      build(priorCompiler.compileStaticGraph,priorReader.lowerLinkedModuleEnvelope,src)))
  const legacy=build(priorCompiler.compileStaticGraph,priorReader.lowerLinkedModuleEnvelope,legacySrc)
  const oldPort={module:'./entry.mjs',export:'latest-price',cell:'./priced.mjs:price',type:'number'}
  const port={module:'./entry.mjs',export:'latest-price',cell:'./left.mjs:price',type:'number'}
  const owners=['./priced.mjs','./rated.mjs'],scenarios=['forward','reverse','reject']
  const dependents=['resolve','reject-first','reject-second']
  const names=[...scenarios,...dependents]
  assert.equal(dependentDescriptor.capability,profile)
  assert.equal(dependentDescriptor.namespaceFeatures.suspension,'owned-dependent-awaits')
  assert.deepEqual(dependentDescriptor.namespaceFeatures.dependency,{owner:owners[1],after:owners[0]})
  assert.deepEqual(descriptor.namespaceFeatures,{names:'utf16-well-formed',ownKeys:false,suspension:'owned-parallel-awaits',owners})
  const options=(name)=>({exportRead:port,fixtureReplies:(name==='reverse'?[1,0]:name==='reject-first'?[0]:[0,1]).map((i)=>({
    owner:owners[i],occurrence:1,fulfilled:!(i===0&&['reject','reject-first'].includes(name)||i===1&&name==='reject-second'),
  }))})
  const stale=options('forward');stale.fixtureReplies[0].occurrence=2
  assert.throws(()=>stepper(plan,stale),/Invalid owned namespace fixture replies/)
  const early=options('resolve');early.fixtureReplies.reverse()
  assert.throws(()=>stepper(dependent,early),/inactive or stale owner/)
  const forbidden=options('reject-first');forbidden.fixtureReplies.push(options('resolve').fixtureReplies[1])
  assert.throws(()=>stepper(dependent,forbidden),/inactive or stale owner/)
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(name,reader,program,info,...extras){
      assert.equal(extras.length,0,'caller cannot select deliveries')
      assert(reader===profile&&names.includes(name)&&!live.has(name),'wrong parallel owner or profile')
      const expected=dependents.includes(name)?dependent:plan
      assert.deepEqual(info,describe(expected),'wrong parallel descriptor')
      assert.deepEqual(program,expected,'wrong registered parallel graph')
      live.set(name,{machine:stepper(expected,options(name)),cursor:0})
      return {name,cursor:0}
    }
    advance(name,ticket){
      const state=live.get(name)
      assert(state,'wrong parallel owner')
      assert.deepEqual(ticket,{name,cursor:state.cursor},'wrong parallel cursor')
      const step=state.machine.step()
      assert(step,'no admitted parallel job')
      return {ticket:{name,cursor:++state.cursor},job:step.job,
        suspended:step.after.suspendedAwaits,entry:step.after.modules.find(({url})=>url==='./entry.mjs').status,
        pending:step.after.queue.length,cells:step.after.cells.filter(({id})=>id===port.cell||id==='./right.mjs:rating'),
        observed:step.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(name){
      const result=live.get(name).machine.result()
      if(result.output)published.push(name)
      return result
    }
    previous(){return priorReader.runLinkedModuleEnvelope(legacy,{exportRead:oldPort})}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/parallel-namespace'))
    await assert.rejects(async()=>rpc.open('forward',profile,plan,descriptor,stale),/cannot select deliveries/)
    await assert.rejects(async()=>rpc.open('forward',profile,plan,priorReader.describeLinkedModuleCapability(legacy)),/wrong parallel descriptor/)
    await assert.rejects(async()=>rpc.open('resolve',profile,dependent,dependentDescriptor,early),/cannot select deliveries/)
    await assert.rejects(async()=>rpc.open('resolve',profile,dependent,descriptor),/wrong parallel descriptor/)
    const before=requests
    const all=await Promise.all([...names.map((n)=>rpc.open(n,profile,dependents.includes(n)?dependent:plan,
      dependents.includes(n)?dependentDescriptor:descriptor)),rpc.previous()])
    assert.equal(requests-before,1)
    assert.deepEqual(all.pop().output,{...oldPort,value:8})
    let edges=await Promise.all(all.map((t)=>rpc.advance(t.name,t)))
    for(const e of edges){
      assert.deepEqual(e.suspended,(dependents.includes(e.ticket.name)?owners.slice(0,1):owners).map((owner)=>({owner,occurrence:1})))
      assert.equal(e.pending,0)
      await assert.rejects(async()=>rpc.result(e.ticket.name),/suspended owners/)
    }
    await assert.rejects(async()=>rpc.advance('forward',edges[1].ticket),/wrong parallel cursor/)
    const history=edges.map((e)=>[e])
    for(let i=0;i<4;i++){
      edges=await Promise.all(edges.map((e)=>e.ticket.name==='reject-first'&&i>=2?e:rpc.advance(e.ticket.name,e.ticket)))
      for(const [j,e] of edges.entries())if(e.ticket.name!=='reject-first'||i<2)history[j].push(e)
      if(i===1){
        assert.equal(edges[2].entry,'FixtureRejection')
        assert.deepEqual(edges[2].suspended,[{owner:owners[1],occurrence:1}])
        await assert.rejects(async()=>rpc.result('reject'),/suspended owners/)
        for(const e of edges.slice(3)){
          assert.deepEqual(e.suspended,e.ticket.name==='reject-first'?[]:[{owner:owners[1],occurrence:1}])
          if(e.ticket.name!=='reject-first')await assert.rejects(async()=>rpc.result(e.ticket.name),/suspended owners/)
        }
        assert.deepEqual(published,[])
      }
    }
    const results=await Promise.all(names.map((n)=>rpc.result(n)))
    const native=(name)=>JSON.parse(execFileSync('node',['--max-old-space-size=32',
      resolve(root,'parallel-ns/namespace-async-fixtures',dependents.includes(name)?'native-dependent.mjs':'native-parallel.mjs'),name],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    for(const [i,steps] of history.entries()){
      const trace=[],checkpoints=[]
      for(const {job,observed} of steps){
        if(job.kind==='deliver-namespace-fixture'){checkpoints.push([...trace]);assert.deepEqual(observed,[])}
        trace.push(...observed)
      }
      assert.deepEqual(steps.filter(({job})=>job.kind==='pause').map(({job})=>job.url),
        i===1?[...owners].reverse():names[i]==='reject-first'?owners.slice(0,1):owners)
      const {output}=results[i]
      assert.deepEqual({checkpoints,trace,...(output?{latest:output.value}:{reason:'fixture'})},native(names[i]))
      assert.deepEqual(results[i].trace.map(([,v])=>v),trace)
    }
    assert.equal(results[2].status,'FixtureRejection')
    assert(!Object.hasOwn(results[2],'output'))
    const rejected=edges[2]
    assert.equal(rejected.entry,'FixtureRejection')
    assert.deepEqual(rejected.cells.find(({id})=>id==='./right.mjs:rating').contents,{kind:'number',value:6})
    assert.deepEqual(rejected.cells.find(({id})=>id===port.cell).contents,{kind:'uninitialized'})
    assert.deepEqual(results.slice(3).map(({status})=>status),['ok','FixtureRejection','FixtureRejection'])
    assert.deepEqual(results[3].output,{...port,value:8})
    assert(results.slice(4).every((outcome)=>!Object.hasOwn(outcome,'output')))
    assert.deepEqual(published.sort(),['forward','resolve','reverse'])
  }finally{globalThis.fetch=saved}
})

test('registered typed numeric artifacts preserve BigInt precision and exceptional Number tags on wire',async()=>{
  const {lowerNumeric:lower,runNumeric:run}=await load('numeric-wire/portable-numeric.mjs')
  const {emitTypeScriptModuleArtifact}=await load('numeric-wire/portable-ts.mjs')
  const earlier=await load('generator-wire/portable-generator.mjs')
  const old=earlier.lowerGenerator('export function* run(cell){try{yield cell;return cell;}finally{observe(cell);}}')
  const typed=(expression,annotation='Numeric')=>{
    const {entry,javascript}=emitTypeScriptModuleArtifact({'./state.ts':'export {};',
      './types.ts':'export type Numeric = bigint | number;','./entry.ts':`import type {Numeric} from "./types.js";
      export function run(): ${annotation} { return ${expression}; }`}).moduleArtifact
    assert.deepEqual(Object.keys(javascript),[entry])
    return javascript[entry]
  }
  const cases=[
    ['exact','9007199254740993n + 4n',()=>9007199254740993n+4n],
    ['divide','-7n / 2n',()=>-7n/2n],
    ['negative-zero','-0',()=>-0],
    ['nan','0 / 0',()=>0/0],
    ['negative-infinity','1 / -0',()=>1/-0],
    ['positive-infinity','1 / 0',()=>1/0],
    ['mixed','1n + (2 as unknown as bigint)',()=>1n+2],
    ['zero-divisor','1n / 0n',()=>1n/0n],
  ]
  const plans=new Map(cases.map(([name,expr])=>[name,lower(typed(expr))]))
  const profile=plans.get('exact').format,observed=[]
  const compare=await load('comparison-wire/portable-numeric.mjs')
  const {emitTypeScriptModuleArtifact:emitCompare}=await load('comparison-wire/portable-ts.mjs')
  const comparisonSource=(expr)=>{
    const {entry,javascript}=emitCompare({'./state.ts':'export {};',
      './types.ts':'export type Numeric = bigint | number | string;','./entry.ts':`import type {Numeric} from "./types.js";
      export function run(): boolean { return ${expr}; }`}).moduleArtifact
    return javascript[entry]
  }
  const pairs=[
    ['exact-number','9007199254740993n','==','9007199254740993',()=>9007199254740993n==9007199254740993],
    ['ordered-number','9007199254740993n','>','9007199254740993',()=>9007199254740993n>9007199254740993],
    ['exact-decimal','9007199254740993n','==','"9007199254740993"',()=>9007199254740993n=="9007199254740993"],
    ['ordered-decimal','9007199254740993n','<','"9007199254740994"',()=>9007199254740993n<"9007199254740994"],
    ['big-fraction','2n','<','"2.5"',()=>2n<"2.5"],['number-fraction','2','<','"2.5"',()=>2<"2.5"],
    ['lexical','"10"','<','"2"',()=>"10"<"2"],
  ]
  const comparisons=new Map(pairs.map(([owner,left,op,right])=>{
    const expression=owner==='lexical'?`${left} ${op} ${right}`:op==='=='
      ?`(${left} as Numeric) ${op} (${right} as Numeric)`
      :`(${left} as unknown as number) ${op} (${right} as unknown as number)`
    return [owner,compare.lowerNumeric(comparisonSource(expression))]
  }))
  const comparisonProfile='portable-numeric/2'
  assert([...comparisons.values()].every(({format})=>format===comparisonProfile))
  const comparisonRuns=[]
  const comparisonRegistry=createRegisteredArtifacts([...comparisons].map(([owner,artifact])=>({owner,profile:comparisonProfile,artifact,
    run:(operation)=>{const result=compare.runNumeric(operation);comparisonRuns.push(owner);return result},
  })))
  const registry=createRegisteredArtifacts([...plans].map(([owner,artifact])=>({owner,profile,artifact,
    run:(plan)=>{
      const result=run(plan)
      observed.push(owner)
      return result
    },
  })))
  let requests=0
  class Endpoint extends RpcTarget{
    numeric(owner,reader,artifact,...extras){
      assert.equal(extras.length,0,'no caller operation extension')
      return reader===comparisonProfile?comparisonRegistry.run(owner,reader,artifact):registry.run(owner,reader,artifact)
    }
    previous(){return earlier.stepGenerator(old,earlier.startGenerator(old,31),
      {format:earlier.controlFormat,kind:'next',step:0,value:0}).result}
  }
  const asNative=(f)=>{
    try{
      const value=f()
      return {kind:'normal',value:{type:typeof value,value:Object.is(value,-0)?'-0':String(value)}}
    }catch(error){return {kind:'throw',name:error.name}}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/tagged-numeric'))
    assert.throws(()=>typed('1n + 2'),(error)=>error.phase==='typecheck'&&error.codes.includes(2365))
    assert.throws(()=>lower(typed('1n ** 200n')),/Outside/)
    const forged={format:profile,code:['bigint','01']}
    assert.throws(()=>run(forged),/Outside/)
    assert.throws(()=>comparisonSource('9007199254740993n == 9007199254740993'),
      (error)=>error.phase==='typecheck'&&error.codes.includes(2367))
    for(const expr of ['1n < {}','+"2"','"2" + 3','(2<3)<4'])
      assert.throws(()=>compare.lowerNumeric(`export function run(){return ${expr};}`),/Outside/)
    const mismarked={...comparisons.get('ordered-number'),format:profile}
    assert.throws(()=>compare.runNumeric(mismarked),/Outside/)
    assert.equal(requests,0)
    await assert.rejects(async()=>rpc.numeric('ordered-number',profile,mismarked),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.numeric('exact-number',comparisonProfile,comparisons.get('ordered-number')),/artifact differs/)
    await assert.rejects(async()=>rpc.numeric('exact-number',comparisonProfile,
      {...comparisons.get('exact-number'),code:['==',['object',{}],['number','0']]}),/artifact differs/)
    assert.deepEqual(comparisonRuns,[])
    await assert.rejects(async()=>rpc.numeric('exact',profile,forged),/artifact differs/)
    await assert.rejects(async()=>rpc.numeric('exact',profile,plans.get('negative-zero')),/artifact differs/)
    await assert.rejects(async()=>rpc.numeric('exact',old.format,plans.get('exact')),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.numeric('mixed',profile,plans.get('mixed'),{coerce:true}),/no caller operation extension/)
    assert.deepEqual(observed,[])
    const before=requests
    const all=await Promise.all([...plans].map(([owner,plan])=>rpc.numeric(owner,profile,plan)).concat(
      [...comparisons].map(([owner,plan])=>rpc.numeric(owner,comparisonProfile,plan)),rpc.previous()))
    assert.equal(requests-before,1)
    assert.deepEqual(all.pop(),{done:false,value:31})
    const outcomes=all.splice(cases.length)
    assert.deepEqual(outcomes,pairs.map(([, , , ,native])=>({kind:'normal',value:{type:'boolean',value:native()}})))
    assert.deepEqual(outcomes.map(({value})=>value.value),[false,true,true,true,false,true,true])
    assert.deepEqual(comparisonRuns,pairs.map(([owner])=>owner))
    assert.deepEqual(all,cases.map(([, ,native])=>asNative(native)))
    assert.deepEqual(all.slice(0,6).map(({value})=>value.value),['9007199254740997','-3','-0','NaN','-Infinity','Infinity'])
    assert.deepEqual(all.slice(6),[{kind:'throw',name:'TypeError'},{kind:'throw',name:'RangeError'}])
    assert.deepEqual(observed,cases.map(([owner])=>owner))
  }finally{globalThis.fetch=saved}
})

test('transitive scoped JSON imports feed registered async namespace publication in a mixed batch',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileStaticGraph:compile}=await load('async-json-ns/static-esm-graph.mjs')
  const {lowerLinkedModuleEnvelope:lower,linkedNamespaceJsonCapability:profile,linkedNamespaceGraphFormat:plain,
    describeLinkedModuleCapability:describe,createLinkedModuleStepper:stepper}=await load('async-json-ns/linked-module-envelope.mjs')
  const old=await load('bundle-policy/json-import.mjs')
  const files=(dir,names)=>Object.fromEntries(names.map((n)=>['./'+n,readFileSync(resolve(root,dir,n),'utf8')]))
  const dir='async-json-ns/namespace-async-fixtures'
  const source=files(dir+'/json',['entry.mjs','barrel.mjs','priced.mjs','rated.mjs','side.mjs','settings.json'])
  const build=(src)=>lower(compile(src,'./entry.mjs',{namespaceGraph:true}))
  const good=build(source),reject=build({...source,'./priced.mjs':source['./priced.mjs'].replace('pause(1)','pause(0)')})
  const alt=build({...source,'./settings.json':'{"count":7}'})
  assert.equal(describe(alt).capability,profile)
  assert.equal(good.format,plain)
  assert.deepEqual(good.host.imports,[['./priced.mjs','./settings.json','json','cfg'],['./rated.mjs','./settings.json','json','cfg']])
  assert.deepEqual(good.host.modules,[['./settings.json','{"count":4}\n']])
  const prior=old.compileJsonImportBundle(files('bundle-policy/json-import-fixtures',['entry.mjs','data.json','other.json']),'./entry.mjs')
  const port={module:'./entry.mjs',export:'latest-price',cell:'./priced.mjs:price',type:'number'}
  const plans=new Map([['resolve',good],['reject',reject],['alternate',alt]]),live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,descriptor,...extras){
      assert.equal(extras.length,0,'caller cannot provide JSON bytes or grant')
      assert(reader===profile&&plans.has(owner)&&!live.has(owner),'unregistered JSON graph owner or capability')
      const plan=plans.get(owner)
      assert.deepEqual(descriptor,describe(plan),'wrong registered JSON descriptor')
      assert.deepEqual(artifact,plan,'wrong registered JSON graph artifact')
      live.set(owner,{machine:stepper(plan,{exportRead:port}),step:0})
      return {owner,step:0}
    }
    advance(owner,ticket){
      const session=live.get(owner)
      assert(session,'no owned JSON module session')
      assert.deepEqual(ticket,{owner,step:session.step},'foreign JSON graph cursor')
      const transition=session.machine.step()
      assert(transition,'no owned JSON step')
      return {ticket:{owner,step:++session.step},entry:transition.after.modules.find(({url})=>url==='./entry.mjs').status,
        observed:transition.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value),
        price:transition.after.cells.find(({id})=>id===port.cell).contents.value}
    }
    read(owner){
      const result=live.get(owner).machine.result()
      if(result.output)published.push([owner,result.output.value])
      return result
    }
    standalone(reader,artifact){
      assert.equal(reader,old.jsonImportFormat)
      assert.deepEqual(artifact,prior)
      return old.runJsonImportBundle(prior)
    }
  }
  const descriptor=describe(good)
  assert.equal(descriptor.capability,profile)
  assert.equal(descriptor.hostPolicy,'closed-json-scalar-dependencies/1')
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/namespace-scoped-json'))
    assert.throws(()=>build({...source,'./priced.mjs':source['./priced.mjs'].replace(" with { type: 'json' }",'')}),/exactly type json/)
    assert.throws(()=>build({...source,'./settings.json':'{"count":4,"extra":1}'}),/Invalid JSON fixture bytes/)
    const forged=copy(good);forged.host.imports[0][0]='./entry.mjs'
    assert.throws(()=>stepper(forged),/Unbound scoped JSON alias/)
    await assert.rejects(async()=>rpc.open('resolve',profile,forged,descriptor),/wrong registered JSON graph artifact/)
    await assert.rejects(async()=>rpc.open('resolve',profile,alt,descriptor),/wrong registered JSON graph artifact/)
    await assert.rejects(async()=>rpc.open('resolve',plain,good,descriptor),/unregistered JSON graph/)
    await assert.rejects(async()=>rpc.open('resolve',profile,good,descriptor,'{"count":9}'),/cannot provide JSON bytes/)
    assert.deepEqual(published,[])
    const before=requests
    const batch=await Promise.all([...plans].map(([owner,plan])=>rpc.open(owner,profile,plan,describe(plan)))
      .concat(rpc.standalone(old.jsonImportFormat,prior)))
    assert.equal(requests-before,1)
    assert.deepEqual(batch.pop().trace.map(([,v])=>v),[8,true,true,true,false,false])
    const started=await Promise.all(batch.map((t)=>rpc.advance(t.owner,t)))
    assert(started.every(({entry})=>entry==='waiting'))
    assert.deepEqual(started.map(({price,observed})=>[price,observed]),[[4,[4,4,6,3]],[4,[4,4,6,3]],[7,[7,7,6,3]]])
    for(const {ticket} of started)await assert.rejects(async()=>rpc.read(ticket.owner),/queued jobs/)
    await assert.rejects(async()=>rpc.advance('resolve',started[1].ticket),/foreign JSON graph cursor/)
    assert.deepEqual(published,[])
    await Promise.all(started.map(({ticket})=>rpc.advance(ticket.owner,ticket)))
    const results=await Promise.all([...plans.keys()].map((n)=>rpc.read(n)))
    for(const [i,result] of results.slice(0,2).entries()){
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),i?'reject':'resolve','json'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({pending:started[i].observed,trace:result.trace.map(([,v])=>v),
        ...(i?{reason:'fixture'}:{latest:result.output.value})},native)
    }
    assert.equal(results[1].status,'FixtureRejection')
    assert(!Object.hasOwn(results[1],'output'))
    assert.deepEqual(published,[['resolve',results[0].output.value],['alternate',results[2].output.value]])
    assert.deepEqual(results.map(({output})=>output?.value),[8,undefined,8])
  }finally{globalThis.fetch=saved}
})

test('out-of-band source mapping proves correspondence but cannot grant receiver-owned namespace authority',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile,verifyNamespaceSourceMapping:verify}=await load('source-map-wire/linked-source-manifest.mjs')
  const {runLinkedModuleEnvelope:run,linkedNamespaceJsonCapability:profile,describeLinkedModuleCapability:describe}
    =await load('source-map-wire/linked-module-envelope.mjs')
  const dir=resolve(root,'source-map-wire/namespace-async-fixtures')
  const files=['entry.mjs','barrel.mjs','priced.mjs','rated.mjs','side.mjs','settings.json']
  const source=Object.fromEntries(files.map((n)=>['./'+n,readFileSync(resolve(dir,'manifest',n),'utf8')]))
  const entry='./entry.mjs',candidate=compile(source,entry)
  const alternateSource={...source,'./settings.json':'{"count":5}'},alternate=compile(alternateSource,entry)
  assert.deepEqual(verify(source,entry,candidate),candidate.manifest)
  assert.deepEqual(verify(alternateSource,entry,alternate),alternate.manifest)
  assert.throws(()=>verify(source,entry,alternate),/envelope mismatch/)
  const forged=copy(candidate)
  forged.manifest.sites.find(({kind})=>kind==='await').owner='./side.mjs'
  assert.throws(()=>verify(source,entry,forged),/site mismatch/)
  assert.throws(()=>verify(source,entry,{...candidate,trace:[['./side.mjs',99]]}),/Invalid source mapping pair/)
  const shifted=compile({...source,'./priced.mjs':'// move tracked offset\n'+source['./priced.mjs']},entry)
  assert.deepEqual(shifted.envelope,candidate.envelope)
  assert.throws(()=>verify(source,entry,shifted),/site mismatch/)
  assert.equal(describe(candidate.envelope).capability,profile)
  assert.equal(describe(alternate.envelope).capability,profile)
  assert.throws(()=>run(candidate.envelope,{manifest:candidate.manifest}),/Invalid owned namespace fixture replies/)
  const exportRead={module:entry,export:'latest-price',cell:'./priced.mjs:price',type:'number'}
  const fixtureReplies=['./rated.mjs','./priced.mjs'].map((owner)=>({owner,occurrence:1,fulfilled:true}))
  const publications=[]
  const records=createRegisteredArtifacts([['original',candidate],['alternate',alternate]].map(([owner,{envelope}])=>({
    owner,profile:envelope.format,artifact:envelope,
    run:(artifact)=>{
      const result=run(artifact,{exportRead,fixtureReplies})
      publications.push(owner)
      return result
    },
  })))
  let requests=0
  class Endpoint extends RpcTarget{
    execute(owner,capability,envelope,...evidence){
      assert.equal(evidence.length,0,'source evidence cannot authorize receiver execution')
      assert.equal(capability,profile,'wrong source-mapped capability')
      // Registration is of the exact envelope, not the verifier's metadata.
      return records.run(owner,envelope.format,envelope)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/registered-source-mapping'))
    await assert.rejects(async()=>rpc.execute('unregistered',profile,candidate.envelope),/unregistered artifact owner/)
    await assert.rejects(async()=>rpc.execute('unregistered',profile,candidate.envelope,candidate.manifest),/source evidence cannot authorize/)
    await assert.rejects(async()=>rpc.execute('original',profile,alternate.envelope),/artifact differs/)
    await assert.rejects(async()=>rpc.execute('original',profile,candidate.envelope,forged.manifest),/source evidence cannot authorize/)
    await assert.rejects(async()=>rpc.execute('original',profile,{...candidate.envelope,trace:[['./side.mjs',99]]}),/artifact differs/)
    assert.deepEqual(publications,[])
    const before=requests
    const [a,b]=await Promise.all([rpc.execute('original',profile,candidate.envelope),rpc.execute('alternate',profile,alternate.envelope)])
    assert.equal(requests-before,1)
    const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(dir,'native-parallel.mjs'),'reverse','manifest'],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    assert.deepEqual({trace:a.trace.map(([,value])=>value),latest:a.output.value},{trace:native.trace,latest:native.latest})
    assert.notDeepEqual(a.trace,b.trace)
    assert.deepEqual(a.output,b.output)
    assert.deepEqual(Object.keys(a).sort(),['output','status','trace'])
    assert.deepEqual(Object.keys(b).sort(),['output','status','trace'])
    assert.deepEqual(publications,['original','alternate'])
  }finally{globalThis.fetch=saved}
})

test('registered Symbol runs project local identity and keyFor without exporting a Symbol or registry',async()=>{
  const {lowerSymbol:lower,runSymbol:run}=await load('symbol-wire/portable-symbol.mjs')
  const {emitTypeScriptModuleArtifact}=await load('symbol-wire/portable-ts.mjs')
  const numeric=await load('numeric-wire/portable-numeric.mjs')
  const old=numeric.lowerNumeric('export function run(){return 1+2;}')
  const typed=(key)=>`
    import type { Result } from "./types.js";
    export function run(): Result {
      const a: symbol = Symbol("typed-fixture"), b: symbol = Symbol("typed-fixture"),
        c: symbol = Symbol.for("typed-fixture"), d: symbol = Symbol.for("${key}");
      return [a === b, c === d, a === c, Symbol.keyFor(a), Symbol.keyFor(c)];
    }`
  const compile=(source)=>{
    const {entry,javascript}=emitTypeScriptModuleArtifact({'./state.ts':'export {};',
      './types.ts':'export type Result = [boolean, boolean, boolean, string | undefined, string | undefined];',
      './entry.ts':source}).moduleArtifact
    return lower(javascript[entry])
  }
  const same=compile(typed('typed-fixture')),other=compile(typed('typed-other'))
  const profile=same.format,calls=[]
  const runs=createRegisteredArtifacts([['first-session',same],['second-session',other]].map(([owner,artifact])=>({
    owner,profile,artifact,
    run:(data)=>{
      const values=run(data)
      assert.deepEqual(values.slice(0,3).map((v)=>typeof v),['boolean','boolean','boolean'])
      assert.deepEqual(values[3],{kind:'undefined'})
      assert.equal(typeof values[4],'string')
      calls.push(owner)
      return {comparisons:values.slice(0,3),keys:values.slice(3)}
    },
  })))
  let requests=0
  class Endpoint extends RpcTarget{
    compare(owner,reader,plan,...externals){
      assert.equal(externals.length,0,'no caller Symbol registry or handle')
      return runs.run(owner,reader,plan)
    }
    previous(){return numeric.runNumeric(old)}
  }
  const native=(key)=>{
    const a=Symbol('typed-fixture'),b=Symbol('typed-fixture')
    const c=Symbol.for('typed-fixture'),d=Symbol.for(key)
    const tag=(value)=>value===undefined?{kind:'undefined'}:value
    return {comparisons:[a===b,c===d,a===c],keys:[tag(Symbol.keyFor(a)),tag(Symbol.keyFor(c))]}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/registered-symbols'))
    assert.throws(()=>compile(typed('typed-fixture').replaceAll(': symbol','')),(error)=>error.phase==='typecheck'&&error.codes.includes(2367))
    assert.throws(()=>compile(typed('typed-fixture').replace('a === b','a == b')),/Outside/)
    const malformed=copy(same);malformed.decls[0][1]={name:'typed-fixture'}
    assert.throws(()=>run(malformed),/Outside/)
    await assert.rejects(async()=>rpc.compare('first-session',profile,malformed),/artifact differs/)
    await assert.rejects(async()=>rpc.compare('first-session',profile,other),/artifact differs/)
    await assert.rejects(async()=>rpc.compare('second-session',profile,same),/artifact differs/)
    await assert.rejects(async()=>rpc.compare('first-session',profile,same,{key:'typed-fixture'}),/no caller Symbol registry/)
    assert.deepEqual(calls,[])
    const before=requests
    const [a,b,prior]=await Promise.all([rpc.compare('first-session',profile,same),rpc.compare('second-session',profile,other),rpc.previous()])
    assert.equal(requests-before,1)
    assert.deepEqual(copy(prior),{kind:'normal',value:{type:'number',value:3}})
    assert.deepEqual(copy(a),native('typed-fixture'));assert.deepEqual(copy(b),native('typed-other'))
    assert.deepEqual(copy(a.comparisons),[false,true,false]);assert.deepEqual(copy(b.comparisons),[false,false,false])
    assert.deepEqual(copy(a.keys),copy(b.keys))
    assert.deepEqual(calls,['first-session','second-session'])
  }finally{globalThis.fetch=saved}
})

test('owned lexical callables capture distinct live cells and decline caller source evidence',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile,verifyNamespaceSourceMapping:verify}=await load('lexical-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('lexical-wire/linked-module-envelope.mjs')
  const olderCompiler=await load('linked-callable/static-esm-graph.mjs'),olderReader=await load('linked-callable/linked-module-envelope.mjs')
  const dir=resolve(root,'lexical-wire/lexical-callable-fixtures')
  const source=Object.fromEntries(['entry','a','b'].map((n)=>['./'+n+'.mjs',readFileSync(resolve(dir,n+'.mjs'),'utf8')]))
  const entry='./entry.mjs',pair=compile(source,entry),plan=pair.envelope,profile=required(plan)
  assert.match(profile,/\+lexical-callable$/)
  const altered=compile({...source,'./b.mjs':source['./b.mjs'].replace('11','13')},entry)
  assert.equal(required(altered.envelope),profile)
  assert.deepEqual(verify(source,entry,pair).sites.filter(({kind})=>kind==='callable-capture').map(({capture})=>capture),
    ['./a.mjs:closed','./b.mjs:closed'])
  assert.throws(()=>compile({...source,'./a.mjs':source['./a.mjs'].replace('const','let')},entry),/immutable scalar capture/)
  const wrong=copy(plan)
  wrong.modules.find(({url})=>url==='./a.mjs').steps.find(([tag])=>tag==='eval-default-callable')[2][1]='./b.mjs:closed'
  assert.throws(()=>stepper(wrong),/Invalid linked defining/)
  const legacySources=Object.fromEntries(['entry','consumer','barrel'].map((n)=>['./'+n+'.mjs',
    readFileSync(resolve(root,'default-callable/default-callable-fixtures/hoisted',n+'.mjs'),'utf8')]))
  const legacy=olderReader.lowerLinkedModuleEnvelope(olderCompiler.compileStaticGraph(legacySources,entry,{defaultCallable:true}))
  const port={module:entry,export:'answer',type:'number',cell:entry+':answer'}
  const run=(artifact)=>{
    const b=artifact.modules.find(({url})=>url==='./b.mjs')
    assert(b.steps.findIndex(([tag])=>tag==='eval-default-callable')<b.steps.findIndex(([tag,key])=>tag==='init'&&key==='./b.mjs:closed'))
    const machine=stepper(artifact,{exportRead:port}),initial=machine.snapshot()
    const before=initial.cells.filter(({id})=>['./a.mjs:closed','./b.mjs:closed'].includes(id))
      .map(({id,contents})=>[id,contents.kind])
    assert.deepEqual(before,[['./a.mjs:closed','uninitialized'],['./b.mjs:closed','uninitialized']])
    while(machine.step()){}
    return {initial:before,...machine.result()}
  }
  // The source mapping is verified locally, never added to the receiver registry.
  const runtime=createRegisteredArtifacts([['lexical',plan],['alternate',altered.envelope]].map(([owner,artifact])=>({
    owner,profile:artifact.format,artifact,run,
  })))
  const sent=[]
  let requests=0
  class Endpoint extends RpcTarget{
    evaluate(owner,capability,artifact,...extras){
      assert.equal(extras.length,0,'source mapping cannot grant execution')
      assert.equal(capability,profile,'wrong lexical callable capability')
      const result=runtime.run(owner,artifact.format,artifact)
      sent.push(owner)
      return result
    }
    previous(){return olderReader.runLinkedModuleEnvelope(legacy)}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-lexical-callable'))
    await assert.rejects(async()=>rpc.evaluate('lexical',profile,wrong),/artifact differs/)
    await assert.rejects(async()=>rpc.evaluate('lexical',profile,altered.envelope),/artifact differs/)
    await assert.rejects(async()=>rpc.evaluate('lexical',legacy.format,plan),/wrong lexical callable capability/)
    await assert.rejects(async()=>rpc.evaluate('lexical',profile,plan,pair.manifest),/source mapping cannot grant/)
    await assert.rejects(async()=>rpc.evaluate('unregistered',profile,plan),/unregistered artifact owner/)
    assert.deepEqual(sent,[])
    const before=requests
    const [a,b,c]=await Promise.all([rpc.evaluate('lexical',profile,plan),rpc.evaluate('alternate',profile,altered.envelope),rpc.previous()])
    assert.equal(requests-before,1)
    const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(dir,'native.mjs')],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    assert.deepEqual(native,{trace:[7,11,7],answer:11})
    assert.deepEqual({trace:a.trace.map(([,v])=>v),answer:a.output.value},native)
    assert.deepEqual({trace:b.trace.map(([,v])=>v),answer:b.output.value},{trace:[7,13,7],answer:13})
    assert.deepEqual(a.initial,b.initial)
    assert.deepEqual(Object.keys(a).sort(),['initial','output','status','trace'])
    assert.deepEqual(c.trace.map(([,v])=>v),[2,7,3,4])
    assert.deepEqual(sent,['lexical','alternate'])
  }finally{globalThis.fetch=saved}
})

test('registered parameter factory creates fresh closures for repeated arguments and preserves aliases',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile,verifyNamespaceSourceMapping:verify}=await load('factory-wire/linked-source-manifest.mjs')
  const {runLinkedModuleEnvelope:run,requiredLinkedEnvelopeCapability:required}=await load('factory-wire/linked-module-envelope.mjs')
  const previousCompiler=await load('lexical-wire/linked-source-manifest.mjs')
  const previousReader=await load('lexical-wire/linked-module-envelope.mjs')
  const repoFixture=(dir,names)=>Object.fromEntries(names.map((n)=>['./'+n+'.mjs',readFileSync(resolve(root,dir,n+'.mjs'),'utf8')]))
  const dir='factory-wire/lexical-callable-fixtures',entry='./entry.mjs'
  const source=repoFixture(dir+'/factory',['entry','maker','bridge'])
  const pair=compile(source,entry),profile=required(pair.envelope)
  assert.match(profile,/\+parameter-factory$/)
  assert.deepEqual(verify(source,entry,pair).sites.filter(({kind})=>kind==='factory-call').map(({factory})=>factory),
    Array(3).fill('./maker.mjs:make'))
  const changed=compile({...source,'./maker.mjs':source['./maker.mjs'].replace('make(11)','make(13)')},entry)
  const tdz=compile(repoFixture(dir+'/tdz',['entry']),entry)
  const previous=previousCompiler.compileNamespaceSourceMapping(repoFixture('lexical-wire/lexical-callable-fixtures',['entry','a','b']),entry)
  const port={module:entry,export:'answer',type:'number',cell:entry+':answer'}
  const fixtures=[['factory',pair],['alternate',changed],['tdz',tdz]]
  const published=[]
  const registry=createRegisteredArtifacts(fixtures.map(([owner,{envelope}])=>({
    owner,profile:envelope.format,artifact:envelope,
    run:(data)=>{
      const result=owner==='tdz'?run(data):run(data,{exportRead:port})
      if(result.output)published.push(owner)
      return result
    },
  })))
  const forged=copy(pair.envelope)
  const ops=forged.modules.find(({url})=>url==='./maker.mjs').steps
  ;[ops[0],ops[1]]=[ops[1],ops[0]]
  assert.throws(()=>run(forged),/previously initialized owned linked factory/)
  class Endpoint extends RpcTarget{
    call(owner,reader,artifact,...extras){
      assert.equal(extras.length,0,'cannot attach closure or source mapping')
      const fixture=fixtures.find(([name])=>name===owner)
      assert(fixture&&reader===required(fixture[1].envelope),'incorrect parameter factory owner or reader')
      return registry.run(owner,artifact.format,artifact)
    }
    legacy(){return previousReader.runLinkedModuleEnvelope(previous.envelope,{exportRead:port})}
  }
  const native=(fixture)=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,fixture,'native.mjs')],
    {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
  const saved=globalThis.fetch,endpoint=new Endpoint()
  let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/parameter-factory'))
    await assert.rejects(async()=>rpc.call('factory',profile,forged),/artifact differs/)
    await assert.rejects(async()=>rpc.call('factory',profile,changed.envelope),/artifact differs/)
    await assert.rejects(async()=>rpc.call('factory',previousReader.requiredLinkedEnvelopeCapability(previous.envelope),pair.envelope),
      /incorrect parameter factory owner or reader/)
    await assert.rejects(async()=>rpc.call('factory',profile,pair.envelope,pair.manifest),/cannot attach closure or source mapping/)
    assert.deepEqual(published,[])
    const before=requests
    const [a,b,c,d]=await Promise.all([...fixtures.map(([owner,{envelope}])=>rpc.call(owner,required(envelope),envelope)),rpc.legacy()])
    assert.equal(requests-before,1)
    assert.deepEqual({trace:a.trace.map(([,v])=>v),answer:a.output.value},native('factory'))
    assert.deepEqual(a.trace.map(([,v])=>v),[true,true,false,7,11,7])
    assert.deepEqual(b.trace.map(([,v])=>v),[true,true,false,7,13,7])
    assert.deepEqual(a.output,b.output)
    assert.deepEqual({trace:c.trace,error:c.status},native('tdz'))
    assert.equal(c.status,'ReferenceError')
    assert(!Object.hasOwn(c,'output'))
    assert.deepEqual(d.trace.map(([,v])=>v),[7,11,7])
    assert.deepEqual(published,['factory','alternate'])
  }finally{globalThis.fetch=saved}
})

test('owned mutable closure factories preserve distinct cells at equal values without exposing mutation controls',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile,verifyNamespaceSourceMapping:verify}=await load('mutable-factory/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required,replayLinkedModulePrefix:replay,
    linkedReplayWitnessFormat:witnessFormat}=await load('mutable-factory/linked-module-envelope.mjs')
  const oldCompiler=await load('factory-wire/linked-source-manifest.mjs'),oldReader=await load('factory-wire/linked-module-envelope.mjs')
  const immutableCompiler=await load('lexical-wire/linked-source-manifest.mjs'),immutableReader=await load('lexical-wire/linked-module-envelope.mjs')
  const dir='mutable-factory/lexical-callable-fixtures/mutable',entry='./entry.mjs'
  const fixture=(path,names)=>Object.fromEntries(names.map((n)=>['./'+n+'.mjs',readFileSync(resolve(root,path,n+'.mjs'),'utf8')]))
  const source=fixture(dir,['entry','maker','bridge']),base=compile(source,entry)
  const shifted=compile({...source,'./maker.mjs':source['./maker.mjs'].replace('x += 3','x += 4')},entry)
  assert.notDeepEqual(shifted.envelope,base.envelope)
  const profile=required(base.envelope)
  assert.match(profile,/\+mutable-parameter-factory$/)
  const evidence=verify(source,entry,base)
  assert.deepEqual(evidence.sites.find(({kind})=>kind==='factory-create').captureWrite,{operation:'add',delta:3})
  const port={module:entry,export:'answer',type:'number',cell:entry+':answer'}
  const binding={exportRead:port}
  const checkpoint=stepper(base.envelope,binding),first=checkpoint.step()
  const proof={format:witnessFormat,envelope:base.envelope,prefix:[first]}
  assert.deepEqual(replay(base.envelope,proof,binding).result,checkpoint.result())
  const wronglyOwned=copy(proof)
  const equal=wronglyOwned.prefix[0].signals.filter(({kind})=>kind==='write-parameter-cell')
  ;[equal[0].closure,equal[1].closure]=[equal[1].closure,equal[0].closure]
  assert.throws(()=>replay(base.envelope,wronglyOwned,binding),/prefix mismatch/)
  const prior=oldCompiler.compileNamespaceSourceMapping(fixture('factory-wire/lexical-callable-fixtures/factory',['entry','maker','bridge']),entry)
  const legacy=immutableCompiler.compileNamespaceSourceMapping(fixture('lexical-wire/lexical-callable-fixtures',['entry','a','b']),entry)
  const executions=[]
  const registry=createRegisteredArtifacts([['original',base],['alternate',shifted]].map(([owner,{envelope}],i)=>({
    owner,profile:envelope.format,artifact:envelope,
    run:(data)=>{
      const machine=stepper(data,binding),step=machine.step()
      const delta=3+i
      assert.deepEqual(step.signals.filter(({kind})=>kind==='write-parameter-cell').map(({closure,before,after})=>[closure,before,after]),
        [['./maker.mjs:first',7,7+delta],['./maker.mjs:second',7,7+delta],
         ['./maker.mjs:first',7+delta,7+2*delta],['./maker.mjs:second',7+delta,7+2*delta]])
      executions.push(owner)
      return machine.result()
    },
  })))
  const saved=globalThis.fetch
  let requests=0
  class Endpoint extends RpcTarget{
    mutable(owner,reader,data,...extras){
      assert.equal(extras.length,0,'no caller mutation or closure witness')
      assert.equal(reader,profile,'wrong mutable factory reader')
      return registry.run(owner,data.format,data)
    }
    prior(){return oldReader.runLinkedModuleEnvelope(prior.envelope,binding)}
    legacy(){return immutableReader.runLinkedModuleEnvelope(legacy.envelope,binding)}
  }
  const endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/mutable-parameter-factory'))
    await assert.rejects(async()=>rpc.mutable('original',profile,shifted.envelope),/artifact differs/)
    await assert.rejects(async()=>rpc.mutable('alternate',profile,base.envelope),/artifact differs/)
    await assert.rejects(async()=>rpc.mutable('original',profile,base.envelope,wronglyOwned),/no caller mutation/)
    await assert.rejects(async()=>rpc.mutable('original',oldReader.requiredLinkedEnvelopeCapability(prior.envelope),base.envelope),/wrong mutable factory reader/)
    assert.deepEqual(executions,[])
    const before=requests
    const [a,b,c,d]=await Promise.all([rpc.mutable('original',profile,base.envelope),rpc.mutable('alternate',profile,shifted.envelope),
      rpc.prior(),rpc.legacy()])
    assert.equal(requests-before,1)
    const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs')],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    assert.deepEqual(native,{trace:[10,10,13],answer:13})
    assert.deepEqual({trace:a.trace.map(([,v])=>v),answer:a.output.value},native)
    assert.deepEqual({trace:b.trace.map(([,v])=>v),answer:b.output.value},{trace:[11,11,15],answer:15})
    assert.deepEqual(c.trace.map(([,v])=>v),[true,true,false,7,11,7])
    assert.deepEqual(d.trace.map(([,v])=>v),[7,11,7])
    assert.deepEqual(Object.keys(a).sort(),['output','status','trace'])
    assert.deepEqual(executions,['original','alternate'])
  }finally{globalThis.fetch=saved}
})

test('registered RegExp runs preserve alias state and allocate fresh cases without returning regex objects',async()=>{
  const {lowerRegExp:lower,runRegExp:run}=await load('regexp-wire/portable-regexp.mjs')
  const {emitTypeScriptModuleArtifact}=await load('regexp-wire/portable-ts.mjs')
  const numeric=await load('numeric-wire/portable-numeric.mjs')
  const prior=numeric.lowerNumeric('export function run(){return 3+4;}')
  const typed=(pattern,input)=>`
    import type { Result } from "./types.js";
    export function run(): Result {
      const a: RegExp = ${pattern}, alias: RegExp = a, fresh: RegExp = ${pattern};
      return [a.test("${input}"), alias.lastIndex, alias.test("${input}"), a.lastIndex,
        fresh.lastIndex, fresh.test("no"), alias.test("${input}"), a.lastIndex];
    }`
  const build=(source)=>{
    const {entry,javascript}=emitTypeScriptModuleArtifact({'./state.ts':'export {};',
      './types.ts':'export type Result = [boolean, number, boolean, number, number, boolean, boolean, number];',
      './entry.ts':source}).moduleArtifact
    assert.match(javascript[entry],/alias = a, fresh = \//)
    return lower(javascript[entry])
  }
  const global=build(typed('/ab/g','zabab')),sticky=build(typed('/ab/y','abab')),
    miss=build(typed('/ab/y','zabab')),partial=build(typed('/ab/g','zaab'))
  const readers=[['global-first',global],['global-second',global],['sticky',sticky],['miss',miss],['partial',partial]]
  const profile=global.format,calls=[]
  const registration=createRegisteredArtifacts(readers.map(([owner,artifact])=>({owner,profile,artifact,
    run:(plan)=>{
      const result=run(plan)
      assert(result.every((v)=>typeof v==='number'||typeof v==='boolean'))
      calls.push(owner)
      return {observations:result}
    },
  })))
  let requests=0
  class Endpoint extends RpcTarget{
    check(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller regex callback or object')
      return registration.run(owner,reader,artifact)
    }
    old(){return numeric.runNumeric(prior)}
  }
  const native=(a,fresh,input)=>{
    const alias=a
    return [a.test(input),alias.lastIndex,alias.test(input),a.lastIndex,fresh.lastIndex,fresh.test('no'),alias.test(input),a.lastIndex]
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/bounded-regexp'))
    assert.throws(()=>build(typed('/a[b]/y','ab')),/Outside/)
    assert.throws(()=>build(typed('/ab/g','abab').replace('a.test("abab")','a.test(3)')),
      (error)=>error.phase==='typecheck'&&error.codes.includes(2345))
    const unknown=copy(global);unknown.bindings[0]=['alias',1]
    assert.throws(()=>run(unknown),/Outside/)
    assert.equal(requests,0)
    await assert.rejects(async()=>rpc.check('global-first',profile,unknown),/artifact differs/)
    await assert.rejects(async()=>rpc.check('global-first',profile,partial),/artifact differs/)
    await assert.rejects(async()=>rpc.check('global-first',prior.format,global),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.check('global-first',profile,global,{lastIndex:9}),/no caller regex callback or object/)
    assert.deepEqual(calls,[])
    const before=requests
    const outputs=await Promise.all(readers.map(([owner,artifact])=>rpc.check(owner,profile,artifact)).concat(rpc.old()))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(outputs.pop()),{kind:'normal',value:{type:'number',value:7}})
    assert.deepEqual(outputs.map(({observations})=>observations),[
      native(/ab/g,/ab/g,'zabab'),native(/ab/g,/ab/g,'zabab'),native(/ab/y,/ab/y,'abab'),native(/ab/y,/ab/y,'zabab'),
      native(/ab/g,/ab/g,'zaab'),
    ])
    assert.deepEqual(outputs[0].observations,[true,3,true,5,0,false,false,0])
    assert.deepEqual(outputs[0].observations,outputs[1].observations)
    assert.deepEqual(calls,readers.map(([owner])=>owner))
  }finally{globalThis.fetch=saved}
})

test('owned closure activations persist through module await without exposing a handle or early port',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('suspended-factory/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('suspended-factory/linked-module-envelope.mjs')
  const oldCompiler=await load('mutable-factory/linked-source-manifest.mjs'),oldReader=await load('mutable-factory/linked-module-envelope.mjs')
  const dir='suspended-factory/lexical-callable-fixtures/suspended',entry='./entry.mjs'
  const fixture=(path,names)=>Object.fromEntries(names.map((n)=>['./'+n+'.mjs',readFileSync(resolve(root,path,n+'.mjs'),'utf8')]))
  const source=fixture(dir,['entry','producer','barrel','side'])
  const good=compile(source,entry).envelope
  const fail=compile({...source,'./producer.mjs':source['./producer.mjs'].replace('pause(1)','pause(0)')},entry).envelope
  const profile=required(good)
  assert.match(profile,/\+mutable-parameter-factory\+capture-checkpoint$/)
  const earlier=oldCompiler.compileNamespaceSourceMapping(fixture('mutable-factory/lexical-callable-fixtures/mutable',['entry','maker','bridge']),entry)
  const port={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const priorPort={module:entry,export:'answer',type:'number',cell:entry+':answer'}
  const registered=new Map([['resolve',good],['reject',fail]]),live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact){
      assert(reader===profile&&registered.has(owner)&&!live.has(owner),'wrong capture owner or reader')
      const plan=registered.get(owner)
      assert.deepEqual(artifact,plan,'incorrect registered capture artifact')
      live.set(owner,{machine:stepper(plan,{exportRead:port}),cursor:0})
      return {owner,cursor:0}
    }
    advance(owner,receipt,...extras){
      assert.equal(extras.length,0,'caller snapshot cannot resume closure')
      const state=live.get(owner)
      assert(state,'wrong capture owner')
      assert.deepEqual(receipt,{owner,cursor:state.cursor},'wrong capture receipt')
      const transition=state.machine.step()
      assert(transition,'no owned capture step')
      const captures=transition.after.capturedParameters
      assert.deepEqual(captures.map(({closure})=>closure),['./producer.mjs:work','./producer.mjs:peer'])
      return {receipt:{owner,cursor:++state.cursor},
        allocations:{distinct:new Set(captures.map(({closure})=>closure)).size,values:captures.map(({value})=>value)},
        entry:transition.after.modules.find(({url})=>url===entry).status,
        exportState:transition.after.cells.find(({id})=>id===port.cell).contents.kind,
        observations:transition.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    read(owner){
      const result=live.get(owner).machine.result()
      if(result.output)published.push([owner,result.output.value])
      return result
    }
    previous(){return oldReader.runLinkedModuleEnvelope(earlier.envelope,{exportRead:priorPort})}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-suspended-capture'))
    await assert.rejects(async()=>rpc.open('resolve',profile,fail),/incorrect registered capture artifact/)
    await assert.rejects(async()=>rpc.open('resolve',oldReader.requiredLinkedEnvelopeCapability(earlier.envelope),good),/wrong capture owner or reader/)
    const before=requests
    const [a,b,old]=await Promise.all([rpc.open('resolve',profile,good),rpc.open('reject',profile,fail),rpc.previous()])
    assert.equal(requests-before,1)
    assert.deepEqual(old.trace.map(([,v])=>v),[10,10,13])
    const start=await Promise.all([a,b].map((ticket)=>rpc.advance(ticket.owner,ticket)))
    for(const update of start){
      assert.deepEqual(update.allocations,{distinct:2,values:[10,7]})
      assert.equal(update.entry,'waiting')
      assert.equal(update.exportState,'uninitialized')
      await assert.rejects(async()=>rpc.read(update.receipt.owner),/queued jobs/)
    }
    await assert.rejects(async()=>rpc.advance('resolve',start[1].receipt),/wrong capture receipt/)
    await assert.rejects(async()=>rpc.advance('resolve',start[0].receipt,start[1]),/caller snapshot cannot resume/)
    assert.deepEqual(published,[])
    const after=await Promise.all(start.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
    assert.deepEqual(after.map(({allocations})=>allocations),[{distinct:2,values:[16,10]},{distinct:2,values:[10,7]}])
    assert.equal(after[1].entry,'FixtureRejection')
    assert.equal(after[1].exportState,'uninitialized')
    const results=await Promise.all([rpc.read('resolve'),rpc.read('reject')])
    for(const [i,result] of results.entries()){
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),i?'reject':'resolve'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({pending:start[i].observations,trace:result.trace.map(([,v])=>v),
        ...(i?{reason:'fixture'}:{latest:result.output.value})},native)
    }
    assert.deepEqual(published,[['resolve',results[0].output.value]])
    assert(!Object.hasOwn(results[1],'output'))
  }finally{globalThis.fetch=saved}
})

test('owned accessor wire orders getter, RHS, and success-only setter without exposing heap handles',async()=>{
  const {lowerAccessor:lower,beginAccessor:begin,finishAccessor:finish}=await load('accessor-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('accessor-wire/portable-ts.mjs')
  const prior=await load('numeric-wire/portable-numeric.mjs')
  const old=prior.lowerNumeric('export function run(){return 3+6;}')
  const typed=`
    import type { Count } from "./types.js";
    declare function pause(label: "rhs"): Promise<Count>;
    export async function run(fail: boolean): Promise<Count> {
      const target = {
        v: 4,
        get p(): Count { if (fail) throw 12; return this.v; },
        set p(n: Count) { this.v = n; }
      };
      try { target.p += await pause("rhs"); return target.v; }
      catch (error: unknown) { return error as Count; }
    }`
  const emit=(source)=>{
    const {entry,javascript}=emitTypeScriptModuleArtifact({'./state.ts':'export {};',
      './types.ts':'export type Count = number;','./entry.ts':source}).moduleArtifact
    return javascript[entry]
  }
  const plan=lower(emit(typed)),profile=plan.format
  assert.throws(()=>lower(emit(typed.replace('target.p +=','target["p"] +='))),/Outside/)
  const alternate=lower(emit(typed.replace('v: 4','v: 8')))
  const fixtures=new Map([['success',{fail:false,reply:{id:0,value:5}}],
    ['rhs-rejection',{fail:false,reply:{id:0,reject:42}}],['getter-throw',{fail:true}]])
  const logical=await load('logical-accessor/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact:emitLogical}=await load('logical-accessor/portable-ts.mjs')
  const logicalCases=[
    ['nullish-false','??=',false,7,false],['nullish-zero','??=',0,7,false],['nullish-null','??=',null,false,true],
    ['or-false','||=',false,null,true],['or-seven','||=',7,false,false],['and-false','&&=',false,null,false],
    ['and-seven','&&=',7,null,true],
  ]
  for(const [owner,op,value,replacement] of logicalCases){
    const input=typed.replace('v: 4',`v: ${value} as Count`).replace('+=',op)
    const {entry,javascript}=emitLogical({'./state.ts':'export {};',
      './types.ts':'export type Count = number | boolean | null;','./entry.ts':input}).moduleArtifact
    const artifact=logical.lowerAccessor(javascript[entry])
    fixtures.set(owner,{artifact,engine:logical,fail:false,reply:{id:0,value:replacement}})
  }
  const active=new Map(),writes=[],grants=[]
  let requests=0
  const project=(frame)=>({result:frame.result,trace:frame.trace,stored:frame.heap[0].v})
  class Endpoint extends RpcTarget{
    open(owner,reader,submitted,...extras){
      const fixture=fixtures.get(owner)
      assert.equal(extras.length,0,'no caller getter or RHS selector')
      const artifact=fixture?.artifact??plan
      assert(fixture&&reader===artifact.format&&!active.has(owner),'unregistered accessor owner or reader')
      assert.deepEqual(submitted,artifact,'wrong registered accessor artifact')
      const engine=fixture.engine??{beginAccessor:begin,finishAccessor:finish}
      const frame=engine.beginAccessor(artifact,fixture.fail)
      active.set(owner,{engine,artifact,frame,receipt:frame.request?{owner,...frame.request}:null})
      if(frame.request)grants.push(owner)
      return {...project(frame),receipt:active.get(owner).receipt}
    }
    resume(owner,receipt,...extras){
      assert.equal(extras.length,0,'no caller RHS or continuation')
      const owned=active.get(owner)
      assert(owned?.receipt,'no owned RHS grant')
      assert.deepEqual(receipt,owned.receipt,'foreign RHS grant')
      const result=owned.engine.finishAccessor(owned.artifact,owned.frame,fixtures.get(owner).reply)
      owned.receipt=null
      if(result.trace.includes('set'))writes.push(owner)
      return project(result)
    }
    previous(){return prior.runNumeric(old)}
  }
  const native=(fail,reject)=>{
    const trace=[]
    const target={v:4,get p(){trace.push('get');if(fail)throw 12;return this.v},
      set p(n){trace.push('set');this.v=n}}
    let release
    const gate=new Promise((resolve)=>{release=resolve})
    const pause=async()=>{trace.push('rhs');await gate;if(reject)throw 42;return 5}
    const result=(async()=>{try{target.p+=await pause();return target.v}catch(error){return error}})()
    return {release,reference:()=>({trace:[...trace],stored:target.v}),result}
  }
  const refs=[native(false,false),native(false,true),native(true,false)]
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-accessor'))
    await assert.rejects(async()=>rpc.open('success',profile,alternate),/wrong registered accessor artifact/)
    await assert.rejects(async()=>rpc.open('success',old.format,plan),/unregistered accessor owner or reader/)
    await assert.rejects(async()=>rpc.open('getter-throw',profile,plan,false),/no caller getter or RHS selector/)
    await assert.rejects(async()=>rpc.open('nullish-null',profile,fixtures.get('nullish-null').artifact),/unregistered accessor owner or reader/)
    assert.equal(active.size,0)
    const before=requests
    const all=await Promise.all([...fixtures].map(([owner,fixture])=>rpc.open(owner,(fixture.artifact??plan).format,fixture.artifact??plan))
      .concat(rpc.previous()))
    const p=all.pop(),[a,b,c,...openLogical]=all
    assert.equal(requests-before,1)
    assert.deepEqual(copy(p),{kind:'normal',value:{type:'number',value:9}})
    for(const [i,outcome] of [a,b,c].entries())assert.deepEqual({trace:outcome.trace,stored:outcome.stored},refs[i].reference())
    assert.deepEqual([a.receipt,b.receipt,c.receipt],[{owner:'success',id:0,label:'rhs'},{owner:'rhs-rejection',id:0,label:'rhs'},null])
    assert.equal(c.result,12)
    assert.deepEqual(grants,['success','rhs-rejection','nullish-null','or-false','and-seven'])
    for(const [i,[owner, ,value, ,shouldRequest]] of logicalCases.entries()){
      const opened=openLogical[i]
      assert.equal(opened.stored,value)
      assert.deepEqual(opened.trace,shouldRequest?['get','rhs']:['get'])
      assert.deepEqual(opened.receipt,shouldRequest?{owner,id:0,label:'rhs'}:null)
    }
    await assert.rejects(async()=>rpc.resume('nullish-false',a.receipt),/no owned RHS grant/)
    await assert.rejects(async()=>rpc.resume('nullish-zero',openLogical[2].receipt),/no owned RHS grant/)
    await assert.rejects(async()=>rpc.resume('nullish-null',a.receipt),/foreign RHS grant/)
    await assert.rejects(async()=>rpc.resume('getter-throw',a.receipt),/no owned RHS grant/)
    await assert.rejects(async()=>rpc.resume('success',b.receipt),/foreign RHS grant/)
    const forged=copy(active.get('success').frame);forged.prior=8
    assert.throws(()=>finish(plan,forged,{id:0,value:5}),/Outside/)
    await assert.rejects(async()=>rpc.resume('success',a.receipt,forged),/no caller RHS or continuation/)
    assert.deepEqual(writes,[])
    const outputs=await Promise.all([rpc.resume('success',a.receipt),rpc.resume('rhs-rejection',b.receipt)])
    refs.forEach(({release})=>release())
    assert.deepEqual(outputs,await Promise.all(refs.slice(0,2).map(async({result,reference})=>({result:await result,...reference()}))))
    assert.equal(c.result,await refs[2].result)
    assert.deepEqual(outputs,[{result:9,trace:['get','rhs','set'],stored:9},{result:42,trace:['get','rhs'],stored:4}])
    assert.deepEqual(writes,['success'])
    const logicalFinished=await Promise.all(openLogical.map((opened,i)=>opened.receipt?
      rpc.resume(logicalCases[i][0],opened.receipt):{result:opened.result,trace:opened.trace,stored:opened.stored}))
    async function nativeLogical(op,value,replacement){
      const trace=[]
      const target={v:value,get p(){trace.push('get');return this.v},set p(n){trace.push('set');this.v=n}}
      const pause=async()=>{trace.push('rhs');return replacement}
      if(op==='??=')target.p??=await pause()
      if(op==='||=')target.p||=await pause()
      if(op==='&&=')target.p&&=await pause()
      return {result:target.v,trace,stored:target.v}
    }
    assert.deepEqual(logicalFinished,await Promise.all(logicalCases.map(([,op,value,replacement])=>nativeLogical(op,value,replacement))))
    assert.deepEqual(logicalFinished.map(({result})=>result),[false,0,false,null,7,false,null])
    assert.deepEqual(writes,['success','nullish-null','or-false','and-seven'])
    await assert.rejects(async()=>rpc.resume('success',a.receipt),/no owned RHS grant/)
  }finally{globalThis.fetch=saved}
})

test('async closure body changes its capture before the separate caller continuation can publish',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('async-body-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('async-body-wire/linked-module-envelope.mjs')
  const priorCompiler=await load('suspended-factory/linked-source-manifest.mjs'),priorReader=await load('suspended-factory/linked-module-envelope.mjs')
  const fixture=(path,names)=>Object.fromEntries(names.map((n)=>['./'+n+'.mjs',readFileSync(resolve(root,path,n+'.mjs'),'utf8')]))
  const dir='async-body-wire/lexical-callable-fixtures/async-body',entry='./entry.mjs',producer='./producer.mjs'
  const source=fixture(dir,['entry','producer','barrel','side'])
  const good=compile(source,entry).envelope
  const no=compile({...source,[producer]:source[producer].replace('pause(1)','pause(0)')},entry).envelope
  const profile=required(good)
  assert.match(profile,/\+async-closure$/)
  const old=priorCompiler.compileNamespaceSourceMapping(fixture('suspended-factory/lexical-callable-fixtures/suspended',['entry','producer','barrel','side']),entry).envelope
  assert.throws(()=>compile({...source,[producer]:source[producer].replace('(x)','(pause)').replace('x += 3','pause += 3')},entry),
    /bounded lexical factory/)
  const forged=copy(good)
  forged.modules.find(({url})=>url===producer).steps.find(([, ,spec])=>spec?.[0]==='factory-create')[2][1]='pause'
  assert.throws(()=>stepper(forged),/defining callable/)
  const port={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const registry=new Map([['success',good],['reject',no]]),active=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,plan){
      assert(reader===profile&&registry.has(owner)&&!active.has(owner),'wrong async closure owner or reader')
      assert.deepEqual(plan,registry.get(owner),'wrong registered async closure')
      active.set(owner,{machine:stepper(registry.get(owner),{exportRead:port}),cursor:0})
      return {owner,cursor:0}
    }
    advance(owner,ticket,...extras){
      assert.equal(extras.length,0,'no caller continuation')
      const run=active.get(owner)
      assert(run,'unknown async closure owner')
      assert.deepEqual(ticket,{owner,cursor:run.cursor},'foreign async closure cursor')
      const transition=run.machine.step()
      assert(transition,'no owned async closure step')
      return {ticket:{owner,cursor:++run.cursor},job:transition.job.kind,
        phases:transition.after.asyncClosureFrames.map(({phase})=>phase),
        capture:transition.after.capturedParameters[0].value,
        sequence:transition.after.cells.find(({id})=>id===producer+':sequence').contents.value,
        outputKind:transition.after.cells.find(({id})=>id===port.cell).contents.kind,
        trace:transition.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    read(owner){
      const result=active.get(owner).machine.result()
      if(result.output)published.push([owner,result.output.value])
      return result
    }
    previous(){return priorReader.runLinkedModuleEnvelope(old,{exportRead:port})}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/async-closure-body'))
    await assert.rejects(async()=>rpc.open('success',profile,forged),/wrong registered async closure/)
    await assert.rejects(async()=>rpc.open('success',priorReader.requiredLinkedEnvelopeCapability(old),good),/wrong async closure owner or reader/)
    const before=requests
    const [a,b,p]=await Promise.all([rpc.open('success',profile,good),rpc.open('reject',profile,no),rpc.previous()])
    assert.equal(requests-before,1)
    assert.equal(p.output.value,13)
    const first=await Promise.all([a,b].map((ticket)=>rpc.advance(ticket.owner,ticket)))
    assert.deepEqual(first.map(({job,phases,capture,outputKind})=>[job,phases,capture,outputKind]),
      [['start',['waiting-body'],7,'uninitialized'],['start',['waiting-body'],7,'uninitialized']])
    const body=await Promise.all(first.map(({ticket})=>rpc.advance(ticket.owner,ticket)))
    assert.deepEqual(body.map(({job,phases,capture,sequence,outputKind})=>[job,phases,capture,sequence,outputKind]),[
      ['resume-async-closure',['fulfilled'],10,4,'uninitialized'],['resume-async-closure',['rejected'],7,4,'uninitialized'],
    ])
    await assert.rejects(async()=>rpc.read('success'),/queued jobs/)
    await assert.rejects(async()=>rpc.read('reject'),/queued jobs/)
    await assert.rejects(async()=>rpc.advance('success',body[1].ticket),/foreign async closure cursor/)
    await assert.rejects(async()=>rpc.advance('success',body[0].ticket,body[1]),/no caller continuation/)
    assert.deepEqual(published,[])
    const caller=await Promise.all(body.map(({ticket})=>rpc.advance(ticket.owner,ticket)))
    assert.deepEqual(caller.map(({job,phases})=>[job,phases]),[['resume-async-closure-caller',[]],['resume-async-closure-caller',[]]])
    const results=await Promise.all([rpc.read('success'),rpc.read('reject')])
    for(const [i,result] of results.entries()){
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),i?'reject':'resolve'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({pending:first[i].trace,trace:result.trace.map(([,v])=>v),
        ...(i?{reason:'fixture'}:{latest:result.output.value})},native)
    }
    assert.equal(results[1].status,'FixtureRejection')
    assert(!Object.hasOwn(results[1],'output'))
    assert.deepEqual(published,[['success',results[0].output.value]])
  }finally{globalThis.fetch=saved}
})

test('parallel async closure bodies honor owned order and publish only successful caller completion',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('parallel-closure/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('parallel-closure/linked-module-envelope.mjs')
  const priorCompiler=await load('async-body-wire/linked-source-manifest.mjs'),priorReader=await load('async-body-wire/linked-module-envelope.mjs')
  const fixture=(path,names)=>Object.fromEntries(names.map((n)=>['./'+n+'.mjs',readFileSync(resolve(root,path,n+'.mjs'),'utf8')]))
  const dir='parallel-closure/lexical-callable-fixtures/parallel',entry='./entry.mjs'
  const plan=compile(fixture(dir,['entry','left','right']),entry).envelope,profile=required(plan)
  assert.match(profile,/\+async-closure\+parallel-owned$/)
  const prior=priorCompiler.compileNamespaceSourceMapping(fixture('async-body-wire/lexical-callable-fixtures/async-body',
    ['entry','producer','barrel','side']),entry).envelope
  const port={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const left='./left.mjs',right='./right.mjs'
  const scenarios=new Map([['forward',['forward',false]],['reverse',['reverse',false]],['reject-right',['reject-right',false]],
    ['same-forward',['forward',true]],['same-reverse',['reverse',true]],['same-reject',['reject-right',true]]])
  const names=[...scenarios.keys()]
  const options=(lane)=>{
    const [which,batch]=scenarios.get(lane)
    return {exportRead:port,[batch?'fixtureReplyBatch':'fixtureReplies']:(which==='forward'?[left,right]:[right,left]).map((owner)=>({
      owner,occurrence:1,fulfilled:which!=='reject-right'||owner!==right,
    }))}
  }
  const dependent=compile(fixture('parallel-ns/namespace-async-fixtures/dependent',['entry','left','priced','rated','right','side']),entry).envelope
  assert.throws(()=>stepper(dependent,{fixtureReplyBatch:options('same-forward').fixtureReplyBatch}),/independent async closure owners/)
  const duplicate=options('forward');duplicate.fixtureReplies[1]=duplicate.fixtureReplies[0]
  assert.throws(()=>stepper(plan,duplicate),/stale owner/)
  const owners=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(lane,reader,artifact,...extras){
      assert.equal(extras.length,0,'no caller delivery schedule')
      assert(reader===profile&&names.includes(lane)&&!owners.has(lane),'unregistered parallel closure')
      assert.deepEqual(artifact,plan,'wrong registered parallel closure artifact')
      const machine=stepper(plan,options(lane))
      owners.set(lane,{machine,receipt:{lane,cursor:0,occurrence:0}})
      return owners.get(lane).receipt
    }
    advance(lane,receipt){
      const session=owners.get(lane)
      assert(session,'unknown parallel closure lane')
      assert.deepEqual(receipt,session.receipt,'foreign or stale closure occurrence receipt')
      const transition=session.machine.step()
      assert(transition,'no owned parallel closure step')
      const isDelivery=transition.job.kind==='deliver-namespace-fixture'
      const occurrence=receipt.occurrence+(isDelivery?1:0)
      session.receipt={lane,cursor:receipt.cursor+1,occurrence}
      return {receipt:session.receipt,kind:transition.job.kind,
        phases:transition.after.asyncClosureFrames.map(({phase})=>phase),
        captures:transition.after.capturedParameters.map(({value})=>value),
        sequences:[left,right].map((owner)=>transition.after.cells.find(({id})=>id===owner+':sequence').contents.value),
        entry:transition.after.modules.find(({url})=>url===entry).status,
        observations:transition.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    read(lane){
      const result=owners.get(lane).machine.result()
      if(result.output)published.push(lane)
      return result
    }
    prior(){return priorReader.runLinkedModuleEnvelope(prior,{exportRead:port})}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/parallel-closure'))
    await assert.rejects(async()=>rpc.open('forward',profile,plan,duplicate),/no caller delivery schedule/)
    await assert.rejects(async()=>rpc.open('forward',priorReader.requiredLinkedEnvelopeCapability(prior),plan),/unregistered parallel closure/)
    const before=requests
    const opened=await Promise.all(names.map((lane)=>rpc.open(lane,profile,plan)).concat(rpc.prior()))
    assert.equal(requests-before,1)
    assert.equal(opened.pop().output.value,10)
    let edges=await Promise.all(opened.map((receipt)=>rpc.advance(receipt.lane,receipt)))
    const records=edges.map((edge)=>[edge])
    assert(edges.every(({phases})=>phases.join()==='waiting-body,waiting-body'))
    await assert.rejects(async()=>rpc.advance('forward',edges[1].receipt),/foreign or stale/)
    for(let step=0;step<6;step++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.lane,receipt)))
      for(const [i,edge] of edges.entries())records[i].push(edge)
      if(step===2){
        assert.equal(edges[2].entry,'FixtureRejection')
        assert.deepEqual(edges[2].captures,[7,11])
        await assert.rejects(async()=>rpc.read('reject-right'),/suspended owners|queued jobs/)
      }
      if(step===3){
        // This receipt genuinely advanced the same lane earlier but belongs
        // to the already-completed first delivery, not the second.
        await assert.rejects(async()=>rpc.advance('reject-right',records[2][1].receipt),/foreign or stale closure occurrence/)
        assert.deepEqual(edges.map(({receipt})=>receipt.occurrence),[2,2,2,2,2,2])
      }
    }
    const results=await Promise.all(names.map((lane)=>rpc.read(lane)))
    for(const [i,history] of records.entries()){
      const [which,batch]=scenarios.get(names[i])
      assert.deepEqual(history.map(({kind})=>kind),batch?['start','deliver-namespace-fixture','deliver-namespace-fixture',
        'resume-async-closure','resume-async-closure','resume-async-closure-caller','resume-async-closure-caller']:
        ['start',...Array(2).fill(['deliver-namespace-fixture','resume-async-closure','resume-async-closure-caller']).flat()])
      if(batch){
        assert.deepEqual(history[4].sequences,[4,8])
        assert.deepEqual(history[4].captures,which==='reject-right'?[10,11]:[10,14])
      }
      const trace=[],checkpoints=[]
      let firstMicrotask
      for(const [k,edge] of history.entries()){
        if(edge.kind==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.observations)
        if(batch&&k===4)firstMicrotask=[...trace]
      }
      const result=results[i]
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),which,...(batch?['same-turn']:[])],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({checkpoints,...(batch?{firstMicrotask}:{}),trace,...(result.output?{latest:result.output.value}:{reason:'fixture'})},native)
      assert.deepEqual(result.trace.map(([,v])=>v),trace)
    }
    assert.deepEqual(edges.map(({captures})=>captures),[[10,14],[10,14],[10,11],[10,14],[10,14],[10,11]])
    for(const rejected of [results[2],results[5]]){
      assert.equal(rejected.status,'FixtureRejection');assert(!Object.hasOwn(rejected,'output'))
    }
    assert.deepEqual(published,['forward','reverse','same-forward','same-reverse'])
  }finally{globalThis.fetch=saved}
})

test('registered computed compound writes retain one converted property reference across their own RHS',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {lowerPropertyKey:lower,beginPropertyKey:begin,finishPropertyKey:finish}=await load('computed-write/portable-accessor.mjs')
  const previous=await load('computed-write/prior-read.mjs'),priorAdd=await load('accessor-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('computed-write/portable-ts.mjs')
  const typed=`
    import type { Count } from "./types.js";
    declare function observe(label: string): void;
    declare function pause(label: "rhs"): Promise<Count>;
    export async function run(fail: boolean): Promise<Count> {
      const key = { [Symbol.toPrimitive](hint: string): "p" {
        observe(hint); if (fail) throw 12; return "p";
      } };
      const target = {
        v: 4, get p(): Count { observe("get"); return this.v; },
        set p(n: Count) { observe("set"); this.v = n; }
      };
      try { target[key as unknown as "p"] += await pause("rhs"); return target.v; }
      catch (error: unknown) { return error as Count; }
    }`
  const emit=(source)=>{
    const {entry,javascript}=emitTypeScriptModuleArtifact({'./state.ts':'export {};',
      './types.ts':'export type Count = number;','./entry.ts':source}).moduleArtifact
    return javascript[entry]
  }
  const plan=lower(emit(typed))
  const other=lower(emit(typed.replace('v: 4','v: 8')))
  const prior=previous.lowerPropertyKey(emit(typed.replace(',\n        set p(n: Count) { observe("set"); this.v = n; }','')
    .replace('target[key as unknown as "p"] += await pause("rhs"); return target.v;',
      'return target[key as unknown as "p"] + await pause("rhs");')))
  const added=priorAdd.lowerAccessor("export async function run(fail){const target={v:4,get p(){if(fail)throw 12;return this.v;},set p(n){this.v=n;}};try{target.p+=await pause('rhs');return target.v;}catch(error){return error;}}")
  assert.equal(new Set([plan.format,prior.format,added.format]).size,3)
  const lanes=new Map([['write',{plan,begin,finish,fail:false,reply:{id:0,value:5}}],
    ['reject',{plan,begin,finish,fail:false,reply:{id:0,reject:42}}],['conversion-throw',{plan,begin,finish,fail:true}],
    ['read',{plan:prior,begin:previous.beginPropertyKey,finish:previous.finishPropertyKey,fail:false,reply:{id:0,value:5}}],
    ['plain-add',{plan:added,begin:priorAdd.beginAccessor,finish:priorAdd.finishAccessor,fail:false,reply:{id:0,value:5}}]])
  const waiting=new Map(),writes=[]
  const project=(state)=>({result:state.result,trace:state.trace,...(state.heap?{stored:state.heap[0].v}:{})})
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extras){
      const entry=lanes.get(owner)
      assert.equal(extras.length,0,'no caller property reference')
      assert(entry&&reader===entry.plan.format&&!waiting.has(owner),'wrong property reader')
      assert.deepEqual(artifact,entry.plan,'wrong registered property artifact')
      const state=entry.begin(entry.plan,entry.fail)
      if([ 'write','reject' ].includes(owner))assert.deepEqual(state.reference,{receiver:0,key:'p'})
      const receipt=state.request?{owner,...state.request}:null
      waiting.set(owner,{state,receipt})
      return {...project(state),receipt}
    }
    resume(owner,receipt,...extras){
      assert.equal(extras.length,0,'no caller key, receiver or RHS')
      const wait=waiting.get(owner)
      assert(wait?.receipt,'no owned property grant')
      assert.deepEqual(receipt,wait.receipt,'foreign property grant')
      const entry=lanes.get(owner)
      const result=entry.finish(entry.plan,wait.state,entry.reply)
      wait.receipt=null
      if(result.trace.includes('set'))writes.push(owner)
      return project(result)
    }
  }
  const control=resolve(root,'computed-write/native.mjs')
  const native=JSON.parse(execFileSync(process.execPath,[control,'write'],
    {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
  const nodeVersion=execFileSync('node',['--version'],{timeout:2000,encoding:'utf8'}).trim()
  if(nodeVersion==='v26.9.0'){
    const diagnostic=JSON.parse(execFileSync('node',[control,'write'],{timeout:2000,maxBuffer:8192,encoding:'utf8'}))
    assert.deepEqual(diagnostic[0].trace,['string','get','rhs','string','set'])
    assert.deepEqual(diagnostic.slice(1),native.slice(1))
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/computed-compound-reference'))
    await assert.rejects(async()=>rpc.open('write',prior.format,plan),/wrong property reader/)
    await assert.rejects(async()=>rpc.open('write',plan.format,other),/wrong registered property artifact/)
    await assert.rejects(async()=>rpc.open('write',plan.format,plan,{key:'v'}),/no caller property reference/)
    assert.equal(waiting.size,0)
    const before=requests
    const [a,b,c,d,e]=await Promise.all([...lanes].map(([owner,{plan}])=>rpc.open(owner,plan.format,plan)))
    assert.equal(requests-before,1)
    for(const outcome of [a,b]){
      assert.deepEqual(outcome.trace,['string','get','rhs'])
      assert.equal(outcome.stored,4)
      assert.deepEqual(Object.keys(outcome).sort(),['receipt','result','stored','trace'])
    }
    const bad={...waiting.get('write').state,reference:{receiver:0,key:'v'}}
    assert.throws(()=>finish(plan,bad,{id:0,value:5}),/Outside/)
    await assert.rejects(async()=>rpc.resume('write',a.receipt,bad),/no caller key, receiver or RHS/)
    await assert.rejects(async()=>rpc.resume('write',b.receipt),/foreign property grant/)
    await assert.rejects(async()=>rpc.resume('conversion-throw',a.receipt),/no owned property grant/)
    assert.deepEqual(writes,[])
    const [write,reject,read,plain]=await Promise.all([a,b,d,e].map(({receipt})=>rpc.resume(receipt.owner,receipt)))
    assert.deepEqual([write,reject,{result:c.result,trace:c.trace,stored:c.stored}],
      native.map(({result,trace,heap})=>({result,trace,stored:heap[0].v})))
    assert.deepEqual(write,{result:9,trace:['string','get','rhs','set'],stored:9})
    assert.deepEqual(read,{result:9,trace:['string','get','rhs']})
    assert.deepEqual(plain,{result:9,trace:['get','rhs','set'],stored:9})
    assert.deepEqual(writes,['write','plain-add'])
  }finally{globalThis.fetch=saved}
})

test('held scalar closure arguments keep their call scope through shared same-turn wire transitions',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('argument-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('argument-wire/linked-module-envelope.mjs')
  const {stepClosureAddition:propose}=await load('argument-wire/closure-transition.mjs')
  const previousCompiler=await load('parallel-closure/linked-source-manifest.mjs'),previousReader=await load('parallel-closure/linked-module-envelope.mjs')
  const fixture=(path,names)=>Object.fromEntries(names.map((n)=>['./'+n+'.mjs',readFileSync(resolve(root,path,n+'.mjs'),'utf8')]))
  const dir='argument-wire/lexical-callable-fixtures/argument',entry='./entry.mjs',files=['entry','left','right']
  const source=fixture(dir,files),plan=compile(source,entry).envelope,profile=required(plan)
  const changed=compile({...source,'./left.mjs':source['./left.mjs'].replace('work(2)','work(5)')},entry).envelope
  assert.notDeepEqual(changed,plan);assert.equal(required(changed),profile)
  assert.match(profile,/\+scalar-call-frame$/)
  const old=previousCompiler.compileNamespaceSourceMapping(fixture('parallel-closure/lexical-callable-fixtures/parallel',files),entry).envelope
  const port={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const left='./left.mjs',right='./right.mjs',names=['reverse','reject-right']
  const opts=(name)=>({exportRead:port,fixtureReplyBatch:[right,left].map((owner)=>({
    owner,occurrence:1,fulfilled:name!=='reject-right'||owner!==right,
  }))})
  const states=new Map(),pub=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(name,reader,artifact){
      assert(names.includes(name)&&reader===profile&&!states.has(name),'wrong registered argument owner or reader')
      assert.deepEqual(artifact,plan,'wrong registered argument source plan')
      const session={machine:stepper(plan,opts(name)),receipt:{name,cursor:0,arguments:[2,5]}}
      states.set(name,session)
      return session.receipt
    }
    advance(name,receipt,...extras){
      const session=states.get(name)
      assert.equal(extras.length,0,'caller frame has no authority')
      assert(session,'unknown argument lane')
      assert.deepEqual(receipt,session.receipt,'argument receipt differs from held call scope')
      const record=session.machine.step()
      assert(record,'no owned argument job')
      session.receipt={...session.receipt,cursor:receipt.cursor+1}
      return {receipt:session.receipt,kind:record.job.kind,
        args:record.after.asyncClosureFrames.map(({argument})=>argument),
        writes:record.signals.filter(({kind})=>kind==='write-parameter-cell').map(({before,after})=>({before,after})),
        observed:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(name){
      const result=states.get(name).machine.result()
      if(result.output)pub.push(name)
      return result
    }
    previous(){return previousReader.runLinkedModuleEnvelope(old,opts('reverse'))}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/scalar-closure-arguments'))
    await assert.rejects(async()=>rpc.open('reverse',profile,changed),/wrong registered argument source plan/)
    await assert.rejects(async()=>rpc.open('reverse',previousReader.requiredLinkedEnvelopeCapability(old),plan),/wrong registered argument owner or reader/)
    const before=requests
    const [a,b,p]=await Promise.all([rpc.open('reverse',profile,plan),rpc.open('reject-right',profile,plan),rpc.previous()])
    assert.equal(requests-before,1)
    assert.equal(p.output.value,14)
    const started=await Promise.all([a,b].map((receipt)=>rpc.advance(receipt.name,receipt)))
    assert.deepEqual(started.map(({args})=>args),[[2,5],[2,5]])
    await assert.rejects(async()=>rpc.advance('reverse',{...started[0].receipt,arguments:[5,2]}),/receipt differs/)
    await assert.rejects(async()=>rpc.advance('reverse',started[1].receipt),/receipt differs/)
    await assert.rejects(async()=>rpc.advance('reverse',started[0].receipt,{argument:5}),/frame has no authority/)
    const history=started.map((v)=>[v])
    let edges=started
    for(let i=0;i<6;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.name,receipt)))
      edges.forEach((edge,j)=>history[j].push(edge))
      if(i===3){
        await assert.rejects(async()=>rpc.result('reverse'),/queued jobs/)
        assert.deepEqual(pub,[])
      }
    }
    const results=await Promise.all(names.map((n)=>rpc.result(n)))
    for(const [i,steps] of history.entries()){
      assert.deepEqual(steps.map(({kind})=>kind),['start','deliver-namespace-fixture','deliver-namespace-fixture',
        'resume-async-closure','resume-async-closure','resume-async-closure-caller','resume-async-closure-caller'])
      const checkpoints=[],trace=[]
      let firstMicrotask
      for(const [k,{kind,observed}] of steps.entries()){
        if(kind==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...observed)
        if(k===4)firstMicrotask=[...trace]
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,dir,'native.mjs'),names[i],'same-turn'],{timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const result=results[i]
      assert.deepEqual({checkpoints,firstMicrotask,trace,...(result.output?{latest:result.output.value}:{reason:'fixture'})},native)
      const expected=(i?[[7,2]]:[[11,5],[7,2]]).map(([before,arg])=>propose(['argument','delta'],before,arg,'fulfill').write)
      assert.deepEqual(steps.flatMap(({writes})=>writes),expected)
    }
    assert.deepEqual(pub,['reverse'])
    assert(!Object.hasOwn(results[1],'output'))
  }finally{globalThis.fetch=saved}
})

test('registered own descriptor combinations report strict failures without invoking getter over wire',async()=>{
  const {lowerDescriptor:lower,runDescriptor:run}=await load('descriptor-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('descriptor-wire/portable-ts.mjs')
  const older=await load('accessor-wire/portable-accessor.mjs')
  const prior=older.lowerAccessor("export async function run(fail){const target={v:4,get p(){if(fail)throw 12;return this.v;},set p(n){this.v=n;}};try{target.p+=await pause('rhs');return target.v;}catch(error){return error;}}")
  const typed=(w,c,e)=>`
    import type { Result, Shape } from "./types.js";
    declare function observe(label: "called"): void;
    export function run(): Result {
      const o = { get q(): number { observe("called"); return 0; } } as Shape;
      Object.defineProperty(o, "p", { value: 4, writable: ${w}, configurable: ${c}, enumerable: ${e} });
      let write: boolean = false, drop: boolean = false;
      try { o.p = 9; } catch (error) { write = error instanceof TypeError; }
      const d = Object.getOwnPropertyDescriptor(o, "p")!, q = Object.getOwnPropertyDescriptor(o, "q")!;
      const count = Object.keys(o).length;
      try { delete o.p; } catch (error) { drop = error instanceof TypeError; }
      return [write, drop, count, d.value, d.writable, d.configurable, d.enumerable, typeof q.get, Object.hasOwn(o, "p")];
    }`
  const build=(source)=>{
    const {entry,javascript}=emitTypeScriptModuleArtifact({'./state.ts':'export {};',
      './types.ts':'export type Result = (number | boolean | string | undefined)[]; export interface Shape { q: number; p?: number }',
      './entry.ts':source}).moduleArtifact
    return lower(javascript[entry])
  }
  const fixtures=[]
  for(const w of [false,true])for(const c of [false,true])for(const e of [false,true]){
    const artifact=build(typed(w,c,e))
    fixtures.push({owner:'descriptor-'+fixtures.length,profile:artifact.format,artifact,flags:[w,c,e]})
  }
  const [first,alternate]=fixtures,observed=[]
  const registry=createRegisteredArtifacts(fixtures.map((item)=>({...item,run:(artifact)=>{
    const out=run(artifact)
    assert(out.result.every((v)=>['number','string','boolean'].includes(typeof v)))
    observed.push(item.owner)
    return out
  }})))
  function native(w,c,e){
    const trace=[]
    const o={get q(){trace.push('called');return 0}}
    Object.defineProperty(o,'p',{value:4,writable:w,configurable:c,enumerable:e})
    let write=false,drop=false
    try{o.p=9}catch(error){write=error instanceof TypeError}
    const d=Object.getOwnPropertyDescriptor(o,'p'),q=Object.getOwnPropertyDescriptor(o,'q')
    const count=Object.keys(o).length
    try{delete o.p}catch(error){drop=error instanceof TypeError}
    return {result:[write,drop,count,d.value,d.writable,d.configurable,d.enumerable,typeof q.get,Object.hasOwn(o,'p')],trace}
  }
  let requests=0
  class Endpoint extends RpcTarget{
    inspect(owner,reader,data,...extra){
      assert.equal(extra.length,0,'no caller descriptor or getter authority')
      return registry.run(owner,reader,data)
    }
    prior(){
      const {result,trace}=older.finishAccessor(prior,older.beginAccessor(prior,false),{id:0,value:5})
      return {result,trace}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/bounded-own-descriptor'))
    assert.throws(()=>build(typed(true,true,true).replace('typeof q.get','q.get!()')),/Outside/)
    const malformed={...first.artifact,writable:1}
    assert.throws(()=>run(malformed),/Outside/)
    assert.equal(requests,0)
    await assert.rejects(async()=>rpc.inspect(first.owner,first.profile,malformed),/artifact differs/)
    await assert.rejects(async()=>rpc.inspect(first.owner,first.profile,alternate.artifact),/artifact differs/)
    await assert.rejects(async()=>rpc.inspect(first.owner,prior.format,first.artifact),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.inspect(first.owner,first.profile,first.artifact,{get:'call'}),/no caller descriptor or getter authority/)
    assert.deepEqual(observed,[])
    const before=requests
    const outputs=await Promise.all(fixtures.map(({owner,profile,artifact})=>rpc.inspect(owner,profile,artifact)).concat(rpc.prior()))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(outputs.pop()),{result:9,trace:['get','rhs','set']})
    assert.deepEqual(outputs.map(copy),fixtures.map(({flags})=>native(...flags)))
    assert.deepEqual(outputs.map(({trace})=>trace),Array.from({length:8},()=>[]))
    assert.deepEqual(outputs.map(({result})=>result),fixtures.map(({flags:[w,c,e]})=>[!w,!c,e?2:1,w?9:4,w,c,e,'function',!c]))
    assert.deepEqual(observed,fixtures.map(({owner})=>owner))
  }finally{globalThis.fetch=saved}
})

test('owned scalar fixture replies join immutable closure arguments without granting caller mutation',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('reply-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('reply-wire/linked-module-envelope.mjs')
  const {stepClosureAddition:propose}=await load('reply-wire/closure-transition.mjs')
  const priorCompiler=await load('argument-wire/linked-source-manifest.mjs'),priorReader=await load('argument-wire/linked-module-envelope.mjs')
  const dir='reply-wire/lexical-callable-fixtures/reply',entry='./entry.mjs',files=['entry','left','right']
  const fixture=(path)=>Object.fromEntries(files.map((n)=>['./'+n+'.mjs',readFileSync(resolve(root,path,n+'.mjs'),'utf8')]))
  const source=fixture(dir),plan=compile(source,entry).envelope,profile=required(plan)
  assert.match(profile,/\+scalar-fixture-reply$/)
  const prior=priorCompiler.compileNamespaceSourceMapping(fixture('argument-wire/lexical-callable-fixtures/argument'),entry).envelope
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const left='./left.mjs',right='./right.mjs'
  const own=(name)=>({exportRead,fixtureReplyBatch:[
    name==='reject-right'?{owner:right,occurrence:1,fulfilled:false}:{owner:right,occurrence:1,fulfilled:true,value:9},
    {owner:left,occurrence:1,fulfilled:true,value:4},
  ]})
  for(const invalid of [null,'4',Infinity,10000]){
    const malformed=own('reverse');malformed.fixtureReplyBatch[1].value=invalid
    assert.throws(()=>stepper(plan,malformed),/inactive or stale/)
  }
  assert.throws(()=>compile({...source,[left]:source[left].replace('const reply','let reply')},entry),/bounded lexical factory/)
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller reply schedule')
      assert(reader===profile&&['reverse','reject-right'].includes(owner)&&!live.has(owner),'wrong scalar fixture reader or owner')
      assert.deepEqual(artifact,plan,'wrong scalar fixture artifact')
      live.set(owner,{machine:stepper(plan,own(owner)),receipt:{owner,cursor:0}})
      return live.get(owner).receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller scalar reply')
      const state=live.get(owner)
      assert(state,'unknown scalar fixture owner')
      assert.deepEqual(receipt,state.receipt,'foreign scalar fixture receipt')
      const transition=state.machine.step()
      assert(transition,'missing owned scalar job')
      state.receipt={owner,cursor:receipt.cursor+1}
      return {receipt:state.receipt,kind:transition.job.kind,
        captures:transition.after.capturedParameters.map(({value})=>value),
        writes:transition.signals.filter(({kind})=>kind==='write-parameter-cell').map(({before,after})=>({before,after})),
        observed:transition.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    previous(){return priorReader.runLinkedModuleEnvelope(prior,{exportRead,fixtureReplyBatch:[right,left].map((owner)=>({
      owner,occurrence:1,fulfilled:true,
    }))})}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-scalar-await-replies'))
    await assert.rejects(async()=>rpc.open('reverse',profile,plan,own('reverse')),/no caller reply schedule/)
    await assert.rejects(async()=>rpc.open('reverse',profile,prior),/wrong scalar fixture artifact/)
    const before=requests
    const [a,b,p]=await Promise.all([rpc.open('reverse',profile,plan),rpc.open('reject-right',profile,plan),rpc.previous()])
    assert.equal(requests-before,1);assert.equal(p.output.value,16)
    let edges=await Promise.all([a,b].map((receipt)=>rpc.advance(receipt.owner,receipt)))
    const records=edges.map((edge)=>[edge])
    for(let i=0;i<6;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((e,n)=>records[n].push(e))
      if(i===1){
        for(const edge of edges){
          assert.deepEqual(edge.captures,[7,11]);assert.deepEqual(edge.writes,[])
          await assert.rejects(async()=>rpc.result(edge.receipt.owner),/queued jobs/)
        }
        await assert.rejects(async()=>rpc.advance('reverse',edges[1].receipt),/foreign scalar fixture receipt/)
        await assert.rejects(async()=>rpc.advance('reverse',edges[0].receipt,{value:'9'}),/no caller scalar reply/)
      }
      if(i===3){
        assert.deepEqual(edges.map(({captures})=>captures),[[13,25],[13,11]])
        await assert.rejects(async()=>rpc.result('reverse'),/queued jobs/)
        assert.deepEqual(published,[])
      }
    }
    const [good,bad]=await Promise.all([rpc.result('reverse'),rpc.result('reject-right')])
    assert.deepEqual(good.output,{...exportRead,value:25})
    assert.equal(bad.status,'FixtureRejection')
    assert(!Object.hasOwn(bad,'output'))
    assert.deepEqual(published,['reverse'])
    for(const [i,result] of [good,bad].entries()){
      const trace=[],checkpoints=[]
      let firstMicrotask
      for(const [k,edge] of records[i].entries()){
        if(edge.kind==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.observed)
        if(k===4)firstMicrotask=[...trace]
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,dir,'native.mjs'),i?'reject-right':'reverse','same-turn'],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({checkpoints,firstMicrotask,trace,...(i?{reason:'fixture'}:{latest:result.output.value})},native)
      const expected=(i?[[7,2,4]]:[[11,5,9],[7,2,4]]).map(([before,arg,reply])=>
        propose(['argument-reply','delta','reply'],before,arg,'fulfill',reply).write)
      assert.deepEqual(records[i].flatMap(({writes})=>writes),expected)
    }
  }finally{globalThis.fetch=saved}
})

test('registered strict object integrity modes coexist with earlier own descriptors over wire',async()=>{
  const {lowerIntegrity:lower,runIntegrity:run}=await load('integrity-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('integrity-wire/portable-ts.mjs')
  const descriptor=await load('descriptor-wire/portable-accessor.mjs')
    const typed = mode => `
      import type { Shape } from "./types.js";
      export function run(): unknown[] {
        const o = { p: 3 } as Shape;
        Object.${mode}(o);
        let write: boolean = false, add: boolean = false, drop: boolean = false;
        try { o.p = 8; } catch (error) { write = error instanceof TypeError; }
        try { o.q = 5; } catch (error) { add = error instanceof TypeError; }
        const status = [Object.isExtensible(o), Object.isSealed(o), Object.isFrozen(o)];
        const value = o.p;
        try { delete o.p; } catch (error) { drop = error instanceof TypeError; }
        return [write, add, drop, status, value, Object.keys(o), Object.hasOwn(o, "q")];
      }`
    const emit = (source, shape = 'export interface Shape { p?: number; q?: number }') => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': shape, './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /try \{\s*delete o\.p;/)
      assert.doesNotMatch(javascript[entry], /import|declare|Shape| as /)
      return javascript[entry]
    }
    const native = mode => {
      const o = { p: 3 }
      Object[mode](o)
      let write = false, add = false, drop = false
      try { o.p = 8 } catch (e) { write = e instanceof TypeError }
      try { o.q = 5 } catch (e) { add = e instanceof TypeError }
      const status = [Object.isExtensible(o), Object.isSealed(o), Object.isFrozen(o)]
      const value = o.p
      try { delete o.p } catch (e) { drop = e instanceof TypeError }
      return [write, add, drop, status, value, Object.keys(o), Object.hasOwn(o, 'q')]
    }

  const {execFileSync}=await import('node:child_process')
  const cases=['preventExtensions','seal','freeze'].map(mode=>({owner:mode,artifact:lower(emit(typed(mode)))}))
  const [previous]=cases
  const source=emit(typed('seal')).replace('Object.seal(o);','Object.setPrototypeOf(o);')
  assert.throws(()=>lower(source),/Outside/)
  const old=descriptor.lowerDescriptor(`export function run(){
    const o = { get q() { observe('called'); return 0; } };
    Object.defineProperty(o,'p',{value:4,writable:true,configurable:false,enumerable:true});
    let write=false,drop=false;
    try{o.p = 9;}catch(error){write=error instanceof TypeError;}
    const d=Object.getOwnPropertyDescriptor(o,'p'),q=Object.getOwnPropertyDescriptor(o,'q');
    const count=Object.keys(o).length;
    try{delete o.p;}catch(error){drop=error instanceof TypeError;}
    return [write,drop,count,d.value,d.writable,d.configurable,d.enumerable,typeof q.get,Object.hasOwn(o,'p')];
  }`)
  const observed=[]
  const registered=createRegisteredArtifacts([...cases.map(({owner,artifact})=>({
    owner,profile:artifact.format,artifact,run(a){const out=run(a);observed.push(owner);return out},
  })),{owner:'descriptor',profile:old.format,artifact:old,run:descriptor.runDescriptor}])
  let requests=0
  class Endpoint extends RpcTarget {
    open(owner,profile,artifact,...state){
      assert.equal(state.length,0,'caller integrity state refused')
      return registered.run(owner,profile,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/strict-object-integrity'))
    const profile=previous.artifact.format
    await assert.rejects(async()=>rpc.open(previous.owner,profile,cases[1].artifact),/artifact differs/)
    await assert.rejects(async()=>rpc.open(previous.owner,profile,{...previous.artifact,extensible:true}),/artifact differs/)
    await assert.rejects(async()=>rpc.open(previous.owner,profile,previous.artifact,{extensible:true}),/caller integrity state refused/)
    await assert.rejects(async()=>rpc.open(previous.owner,old.format,previous.artifact),/unregistered artifact owner or profile/)
    assert.deepEqual(observed,[])
    const before=requests
    const results=await Promise.all(cases.map(({owner,artifact})=>rpc.open(owner,profile,artifact))
      .concat(rpc.open('descriptor',old.format,old)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(results.pop()),{result:[false,true,2,9,true,false,true,'function',true],trace:[]})
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify(["preventExtensions","seal","freeze"].map('+native.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(results),expected)
    assert.deepEqual(copy(results),[
      [false,true,false,[false,false,false],8,[],false],
      [false,true,true,[false,true,false],8,['p'],false],
      [true,true,true,[false,true,true],3,['p'],false],
    ])
    assert.deepEqual(observed,cases.map(({owner})=>owner))
  }finally{globalThis.fetch=saved}
})

test('registered grouped closure expression trees use the same owned transport with exact artifact identity',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('expression-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('expression-wire/linked-module-envelope.mjs')
  const {stepClosureAddition:propose}=await load('expression-wire/closure-transition.mjs')
  const priorCompiler=await load('argument-wire/linked-source-manifest.mjs'),priorReader=await load('argument-wire/linked-module-envelope.mjs')
  const dir='expression-wire/lexical-callable-fixtures/expression',entry='./entry.mjs',files=['entry','left','right']
  const fixture=(path)=>Object.fromEntries(files.map((n)=>['./'+n+'.mjs',readFileSync(resolve(root,path,n+'.mjs'),'utf8')]))
  const source=fixture(dir),plan=compile(source,entry).envelope,profile=required(plan)
  const trees=compile(source,entry).manifest.sites.filter(site=>site.kind==='factory-create').map(site=>site.captureWrite.expression)
  const subject=['read','argument'],settled=['read','reply']
  assert.deepEqual(trees,[
    ['add',subject,['add',settled,['number',3]]],
    ['add',['add',['number',5],settled],subject],
  ])
  const regrouped=compile({...source,'./left.mjs':source['./left.mjs'].replace('delta + (reply + 3)','(delta + reply) + 3')},entry).envelope
  assert.equal(required(regrouped),profile)
  assert.notDeepEqual(regrouped,plan)
  const malformed=structuredClone(plan)
  malformed.modules.find(({url})=>url==='./left.mjs').steps.find(([, ,op])=>op?.[0]==='factory-create')[2][2][3][0]='subtract'
  assert.match(profile,/\+scalar-fixture-reply\+numeric-expression$/)
  const prior=priorCompiler.compileNamespaceSourceMapping(fixture('argument-wire/lexical-callable-fixtures/argument'),entry).envelope
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const left='./left.mjs',right='./right.mjs'
  const own=(name)=>({exportRead,fixtureReplyBatch:[
    name==='reject-right'?{owner:right,occurrence:1,fulfilled:false}:{owner:right,occurrence:1,fulfilled:true,value:9},
    {owner:left,occurrence:1,fulfilled:true,value:4},
  ]})
  assert.throws(()=>stepper(malformed,own('reverse')),/defining callable/)
  const altern=stepper(regrouped,own('reverse'))
  while(altern.step()){}
  assert.deepEqual(altern.result().output,{...exportRead,value:30})
  const replyCompiler=await load('reply-wire/linked-source-manifest.mjs'),replyReader=await load('reply-wire/linked-module-envelope.mjs')
  const constantCompiler=await load('parallel-closure/linked-source-manifest.mjs'),constantReader=await load('parallel-closure/linked-module-envelope.mjs')
  const constant=constantCompiler.compileNamespaceSourceMapping(fixture('parallel-closure/lexical-callable-fixtures/parallel'),entry).envelope
  const reply=replyCompiler.compileNamespaceSourceMapping(fixture('reply-wire/lexical-callable-fixtures/reply'),entry).envelope
  for(const invalid of [null,'4',Infinity,10000]){
    const malformed=own('reverse');malformed.fixtureReplyBatch[1].value=invalid
    assert.throws(()=>stepper(plan,malformed),/inactive or stale/)
  }
  assert.throws(()=>compile({...source,[left]:source[left].replace('const reply','let reply')},entry),/bounded lexical factory/)
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller reply schedule')
      assert(reader===profile&&['reverse','reject-right'].includes(owner)&&!live.has(owner),'wrong scalar fixture reader or owner')
      assert.deepEqual(artifact,plan,'wrong scalar fixture artifact')
      live.set(owner,{machine:stepper(plan,own(owner)),receipt:{owner,cursor:0}})
      return live.get(owner).receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller scalar reply')
      const state=live.get(owner)
      assert(state,'unknown scalar fixture owner')
      assert.deepEqual(receipt,state.receipt,'foreign scalar fixture receipt')
      const transition=state.machine.step()
      assert(transition,'missing owned scalar job')
      state.receipt={owner,cursor:receipt.cursor+1}
      return {receipt:state.receipt,kind:transition.job.kind,
        captures:transition.after.capturedParameters.map(({value})=>value),
        writes:transition.signals.filter(({kind})=>kind==='write-parameter-cell').map(({before,after})=>({before,after})),
        observed:transition.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    previousConstant(){return constantReader.runLinkedModuleEnvelope(constant,{exportRead,fixtureReplyBatch:[right,left].map(owner=>({
      owner,occurrence:1,fulfilled:true,
    }))})}
    previousReply(){return replyReader.runLinkedModuleEnvelope(reply,own('reverse'))}
    previous(){return priorReader.runLinkedModuleEnvelope(prior,{exportRead,fixtureReplyBatch:[right,left].map((owner)=>({
      owner,occurrence:1,fulfilled:true,
    }))})}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-grouped-await-expression'))
    await assert.rejects(async()=>rpc.open('reverse',profile,plan,own('reverse')),/no caller reply schedule/)
    await assert.rejects(async()=>rpc.open('reverse',profile,prior),/wrong scalar fixture artifact/)
    await assert.rejects(async()=>rpc.open('reverse',profile,regrouped),/wrong scalar fixture artifact/)
    await assert.rejects(async()=>rpc.open('reverse',profile,malformed),/wrong scalar fixture artifact/)
    const before=requests
    const [a,b,p,r,c]=await Promise.all([rpc.open('reverse',profile,plan),rpc.open('reject-right',profile,plan),rpc.previous(),rpc.previousReply(),rpc.previousConstant()])
    assert.equal(requests-before,1);assert.equal(p.output.value,16);assert.equal(r.output.value,25);assert.equal(c.output.value,14)
    let edges=await Promise.all([a,b].map((receipt)=>rpc.advance(receipt.owner,receipt)))
    const records=edges.map((edge)=>[edge])
    for(let i=0;i<6;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((e,n)=>records[n].push(e))
      if(i===1){
        for(const edge of edges){
          assert.deepEqual(edge.captures,[7,11]);assert.deepEqual(edge.writes,[])
          await assert.rejects(async()=>rpc.result(edge.receipt.owner),/queued jobs/)
        }
        await assert.rejects(async()=>rpc.advance('reverse',edges[1].receipt),/foreign scalar fixture receipt/)
        await assert.rejects(async()=>rpc.advance('reverse',edges[0].receipt,{value:'9'}),/no caller scalar reply/)
      }
      if(i===3){
        assert.deepEqual(edges.map(({captures})=>captures),[[16,30],[16,11]])
        await assert.rejects(async()=>rpc.result('reverse'),/queued jobs/)
        assert.deepEqual(published,[])
      }
    }
    const [good,bad]=await Promise.all([rpc.result('reverse'),rpc.result('reject-right')])
    assert.deepEqual(good.output,{...exportRead,value:30})
    assert.equal(bad.status,'FixtureRejection')
    assert(!Object.hasOwn(bad,'output'))
    assert.deepEqual(published,['reverse'])
    for(const [i,result] of [good,bad].entries()){
      const trace=[],checkpoints=[]
      let firstMicrotask
      for(const [k,edge] of records[i].entries()){
        if(edge.kind==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.observed)
        if(k===4)firstMicrotask=[...trace]
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
        resolve(root,dir,'native.mjs'),i?'reject-right':'reverse','same-turn'],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({checkpoints,firstMicrotask,trace,...(i?{reason:'fixture'}:{latest:result.output.value})},native)
      const expected=(i?[[7,2,4,0]]:[[11,5,9,1],[7,2,4,0]]).map(([before,arg,reply,index])=>
        propose(['numeric-expression','delta','reply',trees[index]],before,arg,'fulfill',reply).write)
      assert.deepEqual(records[i].flatMap(({writes})=>writes),expected)
    }
  }finally{globalThis.fetch=saved}
})

test('composed descriptor and integrity preserve property identity while context controls write on wire',async()=>{
  const {lowerIntegrity:lower,runIntegrity:run}=await load('integrity-composed-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('integrity-composed-wire/portable-ts.mjs')
  const legacy=await load('integrity-wire/portable-accessor.mjs')
  const descriptor=await load('descriptor-wire/portable-accessor.mjs')
    const typed = (mode, composed=true) => `
      import type { Shape } from "./types.js";
      export function run(): unknown[] {
        const o = ${composed ? '{}' : '{ p: 3 }'} as Shape;
        ${composed ? 'Object.defineProperty(o, "p", { value: 3, writable: true, configurable: true, enumerable: false });' : ''}
        Object.${mode}(o);
        let write: boolean = false, add: boolean = false, drop: boolean = false;
        try { o.p = 8; } catch (error) { write = error instanceof TypeError; }
        try { o.q = 5; } catch (error) { add = error instanceof TypeError; }
        const status = [Object.isExtensible(o), Object.isSealed(o), Object.isFrozen(o)];
        const value = o.p;
        try { delete o.p; } catch (error) { drop = error instanceof TypeError; }
        return [write, add, drop, status, value, Object.keys(o), Object.hasOwn(o, "q")];
      }`
    const emit = (source, shape = 'export interface Shape { p?: number; q?: number }') => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': shape, './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /try \{\s*delete o\.p;/)
      assert.doesNotMatch(javascript[entry], /import|declare|Shape| as /)
      return javascript[entry]
    }
    const native = mode => {
      const o = {}
      Object.defineProperty(o,'p',{value:3,writable:true,configurable:true,enumerable:false})
      Object[mode](o)
      let write = false, add = false, drop = false
      try { o.p = 8 } catch (e) { write = e instanceof TypeError }
      try { o.q = 5 } catch (e) { add = e instanceof TypeError }
      const status = [Object.isExtensible(o), Object.isSealed(o), Object.isFrozen(o)]
      const value = o.p
      try { delete o.p } catch (e) { drop = e instanceof TypeError }
      return [write, add, drop, status, value, Object.keys(o), Object.hasOwn(o, 'q')]
    }

  const {execFileSync}=await import('node:child_process')
  const cases=['seal','freeze'].map(mode=>({owner:mode,artifact:lower(emit(typed(mode)))}))
  const [previous]=cases
  const oldIntegrity=legacy.lowerIntegrity(emit(typed('seal',false)))
  assert.notEqual(previous.artifact.format,oldIntegrity.format)
  const source=emit(typed('seal')).replace('Object.seal(o);','Object.setPrototypeOf(o);')
  assert.throws(()=>lower(source),/Outside/)
  const old=descriptor.lowerDescriptor(`export function run(){
    const o = { get q() { observe('called'); return 0; } };
    Object.defineProperty(o,'p',{value:4,writable:true,configurable:false,enumerable:true});
    let write=false,drop=false;
    try{o.p = 9;}catch(error){write=error instanceof TypeError;}
    const d=Object.getOwnPropertyDescriptor(o,'p'),q=Object.getOwnPropertyDescriptor(o,'q');
    const count=Object.keys(o).length;
    try{delete o.p;}catch(error){drop=error instanceof TypeError;}
    return [write,drop,count,d.value,d.writable,d.configurable,d.enumerable,typeof q.get,Object.hasOwn(o,'p')];
  }`)
  const observed=[]
  const registered=createRegisteredArtifacts([...cases.map(({owner,artifact})=>({
    owner,profile:artifact.format,artifact,run(a){const out=run(a);observed.push(owner);return out},
  })),{owner:'descriptor',profile:old.format,artifact:old,run:descriptor.runDescriptor},
    {owner:'legacy-integrity',profile:oldIntegrity.format,artifact:oldIntegrity,run:legacy.runIntegrity}])
  let requests=0
  class Endpoint extends RpcTarget {
    open(owner,profile,artifact,...state){
      assert.equal(state.length,0,'caller integrity state refused')
      return registered.run(owner,profile,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/strict-object-integrity'))
    const profile=previous.artifact.format
    await assert.rejects(async()=>rpc.open(previous.owner,profile,cases[1].artifact),/artifact differs/)
    const forged={...previous.artifact,enumerable:0}
    assert.throws(()=>run(forged),/Outside/)
    await assert.rejects(async()=>rpc.open(previous.owner,profile,forged),/artifact differs/)
    await assert.rejects(async()=>rpc.open(previous.owner,oldIntegrity.format,oldIntegrity),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.open(previous.owner,profile,previous.artifact,{extensible:true}),/caller integrity state refused/)
    await assert.rejects(async()=>rpc.open(previous.owner,old.format,previous.artifact),/unregistered artifact owner or profile/)
    assert.deepEqual(observed,[])
    const before=requests
    const results=await Promise.all(cases.map(({owner,artifact})=>rpc.open(owner,profile,artifact))
      .concat(rpc.open('descriptor',old.format,old),rpc.open('legacy-integrity',oldIntegrity.format,oldIntegrity)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(results.pop()),[false,true,true,[false,true,false],8,['p'],false])
    assert.deepEqual(copy(results.pop()),{result:[false,true,2,9,true,false,true,'function',true],trace:[]})
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify(["seal","freeze"].map('+native.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(results),expected)
    assert.deepEqual(copy(results),[
      [false,true,true,[false,true,false],8,[],false],
      [true,true,true,[false,true,true],3,[],false],
    ])
    assert.deepEqual(observed,cases.map(({owner})=>owner))
  }finally{globalThis.fetch=saved}
})

test('registered conditional closure selects one runtime arm while admitting all arms',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('conditional-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('conditional-wire/linked-module-envelope.mjs')
  const olderCompiler=await load('expression-wire/linked-source-manifest.mjs')
  const olderReader=await load('expression-wire/linked-module-envelope.mjs')
  const dir='conditional-wire/lexical-callable-fixtures/conditional'
  const entry='./entry.mjs',left='./left.mjs',right='./right.mjs'
  const sources=dir=>Object.fromEntries([entry,left,right].map(name=>[name,readFileSync(resolve(root,dir,name),'utf8')]))
  const source=sources(dir),{envelope:plan,manifest}=compile(source,entry),profile=required(plan)
  const old=olderCompiler.compileNamespaceSourceMapping(sources('expression-wire/lexical-callable-fixtures/expression'),entry).envelope
  const previous=olderReader.requiredLinkedEnvelopeCapability(old)
  const argument=['read','argument'],reply=['read','reply']
  const [treeLeft,treeRight]=manifest.sites.filter(site=>site.kind==='factory-create').map(site=>site.captureWrite.expression)
  assert.deepEqual(treeLeft,['choose',['less',argument,reply],['add',argument,['number',1]],['add',reply,['number',10]]])
  assert.deepEqual(treeRight,['choose',['less',reply,argument],['add',reply,['number',1]],['add',argument,['number',10]]])
  assert.equal(profile,previous+'+conditional-expression')
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const options={exportRead,fixtureReplyBatch:[{owner:right,occurrence:1,fulfilled:true,value:9},{owner:left,occurrence:1,fulfilled:true,value:4}]}
  const malformed=structuredClone(plan)
  malformed.modules.find(({url})=>url===left).steps.find(([, ,op])=>op?.[0]==='factory-create')[2][2][3][3]=['less',reply,['number',10]]
  assert.throws(()=>stepper(malformed,options),/defining callable/)
  assert.throws(()=>compile({...source,[left]:source[left].replace('reply + 10','outside(reply)')},entry),/bounded lexical factory/)
  const edited=compile({...source,[left]:source[left].replace('reply + 10','reply + 20')},entry).envelope
  assert.equal(required(edited),profile)
  const observed=[]
  const registry=createRegisteredArtifacts([
    {owner:'conditional',profile:plan.format,artifact:plan,run(artifact){
      const machine=stepper(artifact,options),writes=[],deliveries=[]
      for(let event;(event=machine.step());){
        if(event.job.kind==='deliver-namespace-fixture')deliveries.push(event.signals.filter(signal=>signal.kind==='write-parameter-cell').length)
        for(const signal of event.signals)if(signal.kind==='write-parameter-cell')writes.push([signal.before,signal.after,signal.reads])
      }
      const result=machine.result()
      observed.push('conditional')
      return {trace:result.trace.map(([,value])=>value),latest:result.output.value,writes,deliveries}
    }},
    {owner:'grouped',profile:old.format,artifact:old,run(artifact){return olderReader.runLinkedModuleEnvelope(artifact,options)}},
  ])
  let requests=0
  class Endpoint extends RpcTarget{
    run(owner,reader,data,...extra){
      assert.equal(extra.length,0,'no caller branch or reply authority')
      const route=owner==='conditional'?{reader:profile,format:plan.format}:owner==='grouped'?{reader:previous,format:old.format}:null
      assert(route?.reader===reader,'unregistered artifact owner or profile')
      return registry.run(owner,route.format,data)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-conditional-closure-expression'))
    await assert.rejects(async()=>rpc.run('conditional',previous,plan),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.run('grouped',profile,old),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.run('conditional',profile,malformed),/artifact differs/)
    await assert.rejects(async()=>rpc.run('conditional',profile,edited),/artifact differs/)
    await assert.rejects(async()=>rpc.run('conditional',profile,plan,{branch:'then',reply:100}),/no caller branch or reply authority/)
    assert.deepEqual(observed,[])
    const before=requests
    const [out,prior]=await Promise.all([rpc.run('conditional',profile,plan),rpc.run('grouped',previous,old)])
    assert.equal(requests-before,1)
    assert.equal(prior.output.value,30)
    const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),'reverse','same-turn'],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    assert.deepEqual({trace:out.trace,latest:out.latest},{trace:native.trace,latest:native.latest})
    assert.deepEqual(out.writes,[[11,26,['reply','argument','argument']],[7,10,['argument','reply','argument']]])
    assert.deepEqual(out.deliveries,[0,0])
    assert.deepEqual(observed,['conditional'])
  }finally{globalThis.fetch=saved}
})

test('frozen accessor retains receiver-bound lexical writes on the registered wire',async()=>{
  const {lowerFrozenAccessor:lower,runFrozenAccessor:run}=await load('frozen-accessor-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('frozen-accessor-wire/portable-ts.mjs')
  const data=await load('integrity-wire/portable-accessor.mjs'), composed=await load('integrity-composed-wire/portable-accessor.mjs')
    const typed = input => `
      import type { Count } from "./types.js";
      export function run(): unknown[] {
        let captured: Count = 2;
        const o = { p: 4, get q(): Count { return captured; },
          set q(n: Count) { captured = n + this.p; } };
        Object.freeze(o);
        let blocked: boolean = false;
        try { o.p = 5; } catch (error) { blocked = error instanceof TypeError; }
        o.q = ${input};
        const d = Object.getOwnPropertyDescriptor(o, "q")!;
        return [blocked, o.p, o.q, d.configurable, typeof d.set, Object.isFrozen(o)];
      }`
    const emit = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Count = number;', './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /set q\(n\) \{ captured = n \+ this\.p; \}/)
      assert.doesNotMatch(javascript[entry], /import|Count|!/)
      return javascript[entry]
    }
    const native = input => {
      let captured = 2
      const o = { p: 4, get q() { return captured }, set q(n) { captured = n + this.p } }
      Object.freeze(o)
      let blocked = false
      try { o.p = 5 } catch (error) { blocked = error instanceof TypeError }
      o.q = input
      const d = Object.getOwnPropertyDescriptor(o, 'q')
      return [blocked, o.p, o.q, d.configurable, typeof d.set, Object.isFrozen(o)]
    }
    const oldTyped = (mode, composed=true) => `
      import type { Shape } from "./types.js";
      export function run(): unknown[] {
        const o = ${composed ? '{}' : '{ p: 3 }'} as Shape;
        ${composed ? 'Object.defineProperty(o, "p", { value: 3, writable: true, configurable: true, enumerable: false });' : ''}
        Object.${mode}(o);
        let write: boolean = false, add: boolean = false, drop: boolean = false;
        try { o.p = 8; } catch (error) { write = error instanceof TypeError; }
        try { o.q = 5; } catch (error) { add = error instanceof TypeError; }
        const status = [Object.isExtensible(o), Object.isSealed(o), Object.isFrozen(o)];
        const value = o.p;
        try { delete o.p; } catch (error) { drop = error instanceof TypeError; }
        return [write, add, drop, status, value, Object.keys(o), Object.hasOwn(o, "q")];
      }`

  const lowerPrior=(api,useDescriptor)=>{
    const {entry,javascript}=emitTypeScriptModuleArtifact({
      './state.ts':'export {};','./types.ts':'export interface Shape {p?:number;q?:number}',
      './entry.ts':oldTyped('freeze',useDescriptor),
    }).moduleArtifact
    return api.lowerIntegrity(javascript[entry])
  }
  const plain=lowerPrior(data,false), composite=lowerPrior(composed,true)
  const cases=[8,3].map(input=>({owner:'accessor-'+input, input, artifact:lower(emit(typed(input)))}))
  const [first,other]=cases
  const observed=[]
  const registry=createRegisteredArtifacts([...cases.map(({owner,artifact})=>({
    owner,profile:artifact.format,artifact,run(a){
      const result=run(a)
      assert(result.every(value=>['boolean','number','string'].includes(typeof value)))
      observed.push(owner)
      return result
    },
  })),{owner:'simple-data',profile:plain.format,artifact:plain,run:data.runIntegrity},
    {owner:'descriptor-data',profile:composite.format,artifact:composite,run:composed.runIntegrity}])
  let requests=0
  class Endpoint extends RpcTarget {
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller accessor receiver or callback')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/frozen-own-accessor'))
    const profile=first.artifact.format
    const forged={...first.artifact,ordinary:'4'}
    assert.throws(()=>run(forged),/Outside/)
    await assert.rejects(async()=>rpc.open(first.owner,profile,forged),/artifact differs/)
    await assert.rejects(async()=>rpc.open(first.owner,profile,other.artifact),/artifact differs/)
    await assert.rejects(async()=>rpc.open(first.owner,composite.format,composite),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.open('simple-data',profile,first.artifact),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.open(first.owner,profile,first.artifact,{receiver:{p:999},set:'other'}),/no caller accessor receiver or callback/)
    assert.deepEqual(observed,[])
    const before=requests
    const results=await Promise.all(cases.map(({owner,artifact})=>rpc.open(owner,profile,artifact))
      .concat(rpc.open('simple-data',plain.format,plain),rpc.open('descriptor-data',composite.format,composite)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(results.pop()),[true,true,true,[false,true,true],3,[],false])
    assert.deepEqual(copy(results.pop()),[true,true,true,[false,true,true],3,['p'],false])
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify([8,3].map('+native.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(results),expected)
    assert.deepEqual(copy(results),[[true,4,12,false,'function',true],[true,4,7,false,'function',true]])
    assert.deepEqual(observed,cases.map(({owner})=>owner))
  }finally{globalThis.fetch=saved}
})

test('scoped lexical init and conditional assignment stay within their owned closure over wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('scoped-local-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('scoped-local-wire/linked-module-envelope.mjs')
  const dir='scoped-local-wire/lexical-callable-fixtures/local'
  const entry='./entry.mjs',left='./left.mjs',right='./right.mjs'
  const sources=path=>Object.fromEntries([entry,left,right].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const source=sources(dir),{envelope:plan,manifest}=compile(source,entry),profile=required(plan)
  assert.match(profile,/\+scoped-local-program$/)
  assert.deepEqual(manifest.sites.filter(site=>site.kind==='factory-create').map(site=>site.captureWrite.local),['next','next'])
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const options=reject=>({exportRead,fixtureReplyBatch:[reject?{owner:right,occurrence:1,fulfilled:false}:
    {owner:right,occurrence:1,fulfilled:true,value:9},{owner:left,occurrence:1,fulfilled:true,value:4}]})
  const run=(artifact,reject)=>{
    const machine=stepper(artifact,options(reject)),writes=[]
    for(let event;(event=machine.step());){
      for(const {kind,before,after,localWrites} of event.signals)
        if(kind==='write-parameter-cell')writes.push([before,after,localWrites])
    }
    const result=machine.result()
    return {trace:result.trace.map(([,value])=>value),writes,...(result.output?{latest:result.output.value}:{status:result.status})}
  }
  const altered=compile({...source,[right]:source[right].replace('next + delta','next + (delta + 1)')},entry).envelope
  assert.equal(required(altered),profile)
  assert.notDeepEqual(altered,plan)
  assert.deepEqual(run(altered,false),run(plan,false))
  assert.throws(()=>compile({...source,[right]:source[right].replace('next + delta','outside(delta)')},entry),/bounded lexical factory/)
  const older=[]
  for(const [outer,inner] of [['expression','expression'],['conditional','conditional']]){
    const {compileNamespaceSourceMapping:oldCompile}=await load(outer+'-wire/linked-source-manifest.mjs')
    const reader=await load(outer+'-wire/linked-module-envelope.mjs')
    const artifact=oldCompile(sources(outer+'-wire/lexical-callable-fixtures/'+inner),entry).envelope
    older.push({owner:outer,reader:reader.requiredLinkedEnvelopeCapability(artifact),artifact,
      run:a=>reader.runLinkedModuleEnvelope(a,options(false))})
  }
  const observed=[]
  const owned=[...older,...['good','reject'].map(owner=>({owner,reader:profile,artifact:plan,
    run(a){const out=run(a,owner==='reject');observed.push(owner);return out}}))]
  const registry=createRegisteredArtifacts(owned.map(reg=>({...reg,profile:reg.artifact.format})))
  let requests=0
  class Endpoint extends RpcTarget{
    run(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller local frame or branch authority')
      const route=owned.find(candidate=>candidate.owner===owner&&candidate.reader===reader)
      assert(route,'wrong owned lexical reader')
      return registry.run(owner,route.artifact.format,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/scoped-local-closure'))
    await assert.rejects(async()=>rpc.run('good',profile,altered),/artifact differs/)
    await assert.rejects(async()=>rpc.run('good',older[1].reader,plan),/wrong owned lexical reader/)
    await assert.rejects(async()=>rpc.run('conditional',profile,older[1].artifact),/wrong owned lexical reader/)
    await assert.rejects(async()=>rpc.run('good',profile,plan,{next:99,branch:'taken'}),/no caller local frame or branch authority/)
    assert.deepEqual(observed,[])
    const before=requests
    const [good,bad,expression,conditional]=await Promise.all(owned.slice(2).concat(older).map(({owner,reader,artifact})=>rpc.run(owner,reader,artifact)))
    assert.equal(requests-before,1)
    assert.equal(expression.output.value,30);assert.equal(conditional.output.value,26)
    const leftWrite=[7,13,[{kind:'let',value:2},{kind:'set',value:6}]]
    assert.deepEqual(good.writes,[[11,20,[{kind:'let',value:9}]],leftWrite])
    assert.deepEqual(bad.writes,[leftWrite])
    assert.equal(bad.status,'FixtureRejection');assert(!Object.hasOwn(bad,'latest'))
    for(const [i,out] of [good,bad].entries()){
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),i?'reject-right':'reverse','same-turn'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace:out.trace,...(i?{reason:'fixture'}:{latest:out.latest})},
        {trace:native.trace,...(i?{reason:native.reason}:{latest:native.latest})})
    }
    assert.deepEqual(observed,['good','reject'])
  }finally{globalThis.fetch=saved}
})

test('owned wire retains pre-await lexical locals without replay or foreign cursor authority',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('retained-local-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('retained-local-wire/linked-module-envelope.mjs')
  const earlierCompiler=await load('scoped-local-wire/linked-source-manifest.mjs')
  const earlier=await load('scoped-local-wire/linked-module-envelope.mjs')
  const dir='retained-local-wire/lexical-callable-fixtures/retained'
  const entry='./entry.mjs',left='./left.mjs',right='./right.mjs'
  const sources=path=>Object.fromEntries([entry,left,right].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const source=sources(dir),{envelope:plan,manifest}=compile(source,entry),profile=required(plan)
  const old=earlierCompiler.compileNamespaceSourceMapping(sources('scoped-local-wire/lexical-callable-fixtures/local'),entry).envelope
  const previous=earlier.requiredLinkedEnvelopeCapability(old)
  assert.equal(profile,previous+'+retained-local')
  assert.deepEqual(manifest.sites.filter(site=>site.kind==='factory-create').map(site=>site.captureWrite.initialized),
    ['before-await','before-await'])
  assert.throws(()=>compile({...source,[left]:source[left].replace('let next = delta + 1','let next = reply')},entry),/bounded lexical factory/)
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const options=reject=>({exportRead,fixtureReplyBatch:[reject?{owner:right,occurrence:1,fulfilled:false}:
    {owner:right,occurrence:1,fulfilled:true,value:9},{owner:left,occurrence:1,fulfilled:true,value:4}]})
  let requests=0
  const live=new Map(),published=[]
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact){
      assert(['good','reject'].includes(owner)&&reader===profile&&!live.has(owner),'wrong retained reader or owner')
      assert.deepEqual(artifact,plan,'wrong retained artifact')
      const receipt={owner,cursor:0}
      live.set(owner,{machine:stepper(plan,options(owner==='reject')),receipt})
      return receipt
    }
    advance(owner,receipt,...frame){
      assert.equal(frame.length,0,'caller frame has no authority')
      const state=live.get(owner)
      assert(state,'unknown retained owner')
      assert.deepEqual(receipt,state.receipt,'foreign or stale retained cursor')
      const record=state.machine.step()
      assert(record,'no retained job')
      state.receipt={owner,cursor:receipt.cursor+1}
      return {receipt:state.receipt,job:record.job.kind,
        locals:record.after.asyncClosureFrames.map(({local})=>local.value),
        captures:record.after.capturedParameters.map(({value})=>value),
        inits:record.signals.filter(({kind})=>kind==='initialize-closure-local').length,
        writes:record.signals.filter(({kind})=>kind==='write-parameter-cell').map(({before,after,localWrites})=>[before,after,localWrites])}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    prior(){return earlier.runLinkedModuleEnvelope(old,options(false))}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/retained-closure-lexical'))
    await assert.rejects(async()=>rpc.open('good',previous,plan),/wrong retained reader or owner/)
    await assert.rejects(async()=>rpc.open('good',profile,old),/wrong retained artifact/)
    const before=requests
    const [a,b,p]=await Promise.all([rpc.open('good',profile,plan),rpc.open('reject',profile,plan),rpc.prior()])
    assert.equal(requests-before,1);assert.equal(p.output.value,20)
    const started=await Promise.all([a,b].map(receipt=>rpc.advance(receipt.owner,receipt)))
    assert.deepEqual(started.map(({locals,captures,inits})=>[locals,captures,inits]),[[[3,7],[7,11],2],[[3,7],[7,11],2]])
    await assert.rejects(async()=>rpc.advance('good',started[1].receipt),/foreign or stale retained cursor/)
    await assert.rejects(async()=>rpc.advance('good',a),/foreign or stale retained cursor/)
    await assert.rejects(async()=>rpc.advance('good',started[0].receipt,started[1].locals),/caller frame has no authority/)
    await assert.rejects(async()=>rpc.result('good'),/queued jobs/)
    let edges=started
    const records=started.map(edge=>[edge])
    for(let i=0;i<6;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>records[n].push(edge))
    }
    const terminal=await Promise.all([rpc.result('good'),rpc.result('reject')])
    assert.deepEqual(terminal[0].output,{...exportRead,value:18})
    assert.equal(terminal[1].status,'FixtureRejection');assert(!Object.hasOwn(terminal[1],'output'))
    assert.deepEqual(published,['good'])
    for(const [i,out] of terminal.entries()){
      const sequence=records[i]
      assert.deepEqual(sequence.slice(1,3).map(({captures,writes})=>[captures,writes]),[[[7,11],[]],[[7,11],[]]])
      assert.deepEqual(sequence[4].locals,[7,7])
      assert.deepEqual(sequence[4].captures,i?[14,11]:[14,18])
      assert.deepEqual(sequence[6].locals,[])
      assert.deepEqual(sequence.slice(1).map(({inits})=>inits),[0,0,0,0,0,0])
      const writes=sequence.flatMap(edge=>edge.writes)
      assert(writes.every(([, ,localWrites])=>!localWrites.some(({kind})=>kind==='let')))
      assert.deepEqual(writes.map(([,after])=>after),i?[14]:[18,14])
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),i?'reject-right':'reverse','same-turn'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace:out.trace.map(([,value])=>value),...(i?{reason:'fixture'}:{latest:out.output.value})},
        {trace:native.trace,...(i?{reason:native.reason}:{latest:native.latest})})
    }
  }finally{globalThis.fetch=saved}
})

test('owned retained frozen setter resumes only on its own RHS and exports scalar summaries',async()=>{
  const {lowerFrozenAccessor,beginFrozenAccessor,finishFrozenAccessor}=await load('frozen-computed-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('frozen-computed-wire/portable-ts.mjs')
  const old=await load('computed-write/portable-accessor.mjs')
    const source = `
      import type { Count } from "./types.js";
      declare function observe(hint: string): void;
      declare function pause(label: "rhs"): Promise<Count>;
      export async function run(fail: boolean): Promise<unknown[]> {
        let captured: Count = 2;
        const o = { p: 4, get q(): Count { return captured; },
          set q(n: Count) { captured = n + this.p; } };
        Object.freeze(o);
        let blocked: boolean = false;
        try { o.p = 5; } catch (error) { blocked = error instanceof TypeError; }
        const key = { [Symbol.toPrimitive](hint: string): "q" {
          observe(hint); if (fail) throw 17; return "q";
        } };
        let errorCode: Count = 0;
        try { o[key as unknown as "q"] += await pause("rhs"); }
        catch (error: unknown) { errorCode = error as Count; }
        const d = Object.getOwnPropertyDescriptor(o, "q")!;
        return [blocked, o.p, o.q, d.configurable, typeof d.set, Object.isFrozen(o), errorCode];
      }`
    const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
      './state.ts': 'export {};', './types.ts': 'export type Count = number;', './entry.ts': source,
    }).moduleArtifact)
    assert.deepEqual(Object.keys(javascript), ['./entry.js'])
    assert.match(javascript[entry], /o\[key\] \+= await pause\("rhs"\);/)
    assert.doesNotMatch(javascript[entry], /import|declare|Count|unknown| as |!/)
    const plan = copy(lowerFrozenAccessor(javascript[entry]))
    // A controlled Bun native comparison. The separately measured Node
    // double-coercion on successful writes is not this portable contract.
    const reference = async (fail, reject) => {
      const trace = []
      let captured = 2
      const o = { p: 4, get q() { trace.push('get'); return captured },
        set q(n) { trace.push('set'); captured = n + this.p } }
      Object.freeze(o)
      let blocked = false
      try { o.p = 5 } catch (error) { blocked = error instanceof TypeError }
      const key = { [Symbol.toPrimitive](hint) { trace.push(hint); if (fail) throw 17; return 'q' } }
      const pause = async () => { trace.push('rhs'); if (reject) throw 9; return 8 }
      let errorCode = 0
      try { o[key] += await pause() } catch (error) { errorCode = error }
      const d = Object.getOwnPropertyDescriptor(o, 'q')
      return { result: [blocked, o.p, o.q, d.configurable, typeof d.set, Object.isFrozen(o), errorCode], trace }
    }
  const oldTyped=`
    import type { Count } from "./types.js";
    declare function observe(label: string): void;
    declare function pause(label: "rhs"): Promise<Count>;
    export async function run(fail: boolean): Promise<Count> {
      const key = { [Symbol.toPrimitive](hint: string): "p" {
        observe(hint); if (fail) throw 12; return "p";
      } };
      const target = {
        v: 4, get p(): Count { observe("get"); return this.v; },
        set p(n: Count) { observe("set"); this.v = n; }
      };
      try { target[key as unknown as "p"] += await pause("rhs"); return target.v; }
      catch (error: unknown) { return error as Count; }
    }`
  const emit=(source)=>{
    const {entry,javascript}=emitTypeScriptModuleArtifact({'./state.ts':'export {};',
      './types.ts':'export type Count = number;','./entry.ts':source}).moduleArtifact
    return javascript[entry]
  }

  const prior=old.lowerPropertyKey(emit(oldTyped))
  const alternate=lowerFrozenAccessor(emit(source.replace('captured: Count = 2','captured: Count = 3')))
  assert.equal(alternate.format,plan.format)
  assert.notDeepEqual(alternate,plan)
  const lanes=new Map([
    ['main',{plan,begin:beginFrozenAccessor,finish:finishFrozenAccessor,fail:false,reply:{id:0,value:8}}],
    ['reject',{plan,begin:beginFrozenAccessor,finish:finishFrozenAccessor,fail:false,reply:{id:0,reject:9}}],
    ['coercion-throw',{plan,begin:beginFrozenAccessor,fail:true}],
    ['prior',{plan:prior,begin:old.beginPropertyKey,finish:old.finishPropertyKey,fail:false,reply:{id:0,value:5}}],
  ])
  let requests=0
  const waiting=new Map(),writes=[]
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact){
      const route=lanes.get(owner)
      assert(route?.plan.format===reader&&!waiting.has(owner),'wrong frozen accessor reader')
      assert.deepEqual(artifact,route.plan,'wrong frozen accessor artifact')
      const owned=route.begin(route.plan,route.fail)
      const receipt=owned.request?{owner,reader,...owned.request}:null
      waiting.set(owner,{owned,receipt})
      return {receipt,result:owned.result,trace:owned.trace,
        ...(receipt&&reader===plan.format?{scalars:[owned.prior,owned.captured,route.plan.ordinary]}:{})}
    }
    resume(owner,receipt,...input){
      const wait=waiting.get(owner),route=lanes.get(owner)
      assert.equal(input.length,0,'caller cannot supply receiver, state or RHS')
      assert(wait?.receipt,'no owned RHS request')
      assert.deepEqual(receipt,wait.receipt,'foreign frozen setter receipt')
      const {result,trace}=route.finish(route.plan,wait.owned,route.reply)
      wait.receipt=null
      if(trace.includes('set'))writes.push(owner)
      return {result,trace}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/frozen-computed-setter'))
    await assert.rejects(async()=>rpc.open('main',prior.format,plan),/wrong frozen accessor reader/)
    await assert.rejects(async()=>rpc.open('main',plan.format,alternate),/wrong frozen accessor artifact/)
    assert.equal(waiting.size,0)
    const before=requests
    const [main,reject,thrown,other]=await Promise.all([...lanes].map(([owner,route])=>rpc.open(owner,route.plan.format,route.plan)))
    assert.equal(requests-before,1)
    for(const start of [main,reject]){
      assert.deepEqual(start.scalars,[2,2,4])
      assert.deepEqual(start.trace,['string','get','rhs'])
      assert.equal(start.result,null)
      assert.deepEqual(Object.keys(start).sort(),['receipt','result','scalars','trace'])
    }
    assert.equal(thrown.receipt,null)
    const held=waiting.get('main').owned
    assert.throws(()=>finishFrozenAccessor(plan,{...held,captured:3},{id:0,value:8}),/Outside/)
    await assert.rejects(async()=>rpc.resume('main',other.receipt),/foreign frozen setter receipt/)
    await assert.rejects(async()=>rpc.resume('main',reject.receipt),/foreign frozen setter receipt/)
    await assert.rejects(async()=>rpc.resume('main',main.receipt,{reference:held.reference,value:8}),/caller cannot supply receiver, state or RHS/)
    await assert.rejects(async()=>rpc.resume('coercion-throw',main.receipt),/no owned RHS request/)
    assert.deepEqual(writes,[])
    const [good,bad,legacy]=await Promise.all([main,reject,other].map(({receipt})=>rpc.resume(receipt.owner,receipt)))
    assert.deepEqual(good,await reference(false,false))
    assert.deepEqual(bad,await reference(false,true))
    assert.deepEqual({result:thrown.result,trace:thrown.trace},await reference(true,false))
    assert.deepEqual(good,{result:[true,4,14,false,'function',true,0],trace:['string','get','rhs','set','get']})
    assert.equal(bad.result[2],2);assert.equal(thrown.result[2],2)
    assert.deepEqual(legacy,{result:9,trace:['string','get','rhs','set']})
    assert.deepEqual(writes,['main','prior'])
  }finally{globalThis.fetch=saved}
})

test('same owned closure stages a fresh second await without premature output',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('staged-closure-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('staged-closure-wire/linked-module-envelope.mjs')
  const oldCompiler=await load('retained-local-wire/linked-source-manifest.mjs')
  const oldReader=await load('retained-local-wire/linked-module-envelope.mjs')
  const dir='staged-closure-wire/lexical-callable-fixtures/staged'
  const entry='./entry.mjs',producer='./producer.mjs',left='./left.mjs',right='./right.mjs'
  const sources=(path,names)=>Object.fromEntries(names.map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const source=sources(dir,[entry,producer,'./barrel.mjs','./side.mjs'])
  const {envelope:plan,manifest}=compile(source,entry),profile=required(plan)
  assert.match(profile,/\+sequential-closure$/)
  const site=manifest.sites.find(site=>site.kind==='factory-create')
  assert.deepEqual(site.captureWrite.intermediate,['first',['add',['read','local'],['read','reply']]])
  assert.equal(site.captureWrite.occurrences,2)
  const old=oldCompiler.compileNamespaceSourceMapping(sources('retained-local-wire/lexical-callable-fixtures/retained',[entry,left,right]),entry).envelope
  const legacy=oldReader.requiredLinkedEnvelopeCapability(old)
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const first={owner:producer,occurrence:1,fulfilled:true,value:4},second={owner:producer,occurrence:2,fulfilled:true,value:2}
  const options=n=>({exportRead,fixtureReplies:n===1?[{owner:producer,occurrence:1,fulfilled:false}]:
    [first,n===2?{owner:producer,occurrence:2,fulfilled:false}:second]})
  assert.throws(()=>stepper(plan,{exportRead,fixtureReplies:[first,first]}),/fixture replies/)
  const modes=new Map([['good',0],['reject-first',1],['reject-second',2]])
  let requests=0
  const live=new Map(),pub=[]
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller occurrence schedule')
      assert(modes.has(owner)&&reader===profile&&!live.has(owner),'wrong staged closure owner or reader')
      assert.deepEqual(artifact,plan,'wrong staged closure artifact')
      const receipt={owner,cursor:0,occurrence:0}
      live.set(owner,{machine:stepper(plan,options(modes.get(owner))),receipt})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller frame or settlement authority')
      const state=live.get(owner)
      assert(state?.receipt,'no active staged closure')
      assert.deepEqual(receipt,state.receipt,'foreign or stale staged closure permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      const frames=record.after.asyncClosureFrames.map(({occurrence,local})=>[occurrence,local.value])
      state.receipt={owner,cursor:receipt.cursor+1,occurrence:frames[0]?.[0]??0}
      return {receipt:state.receipt,job:record.job.kind,frames,capture:record.after.capturedParameters[0]?.value,
        visible:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)pub.push(owner)
      return out
    }
    prior(reader,artifact){
      assert.equal(reader,legacy)
      assert.deepEqual(artifact,old)
      return oldReader.runLinkedModuleEnvelope(old,{exportRead,fixtureReplyBatch:[
        {owner:right,occurrence:1,fulfilled:true,value:9},{owner:left,occurrence:1,fulfilled:true,value:4},
      ]})
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/staged-owned-closure'))
    await assert.rejects(async()=>rpc.open('good',legacy,plan),/wrong staged closure owner or reader/)
    await assert.rejects(async()=>rpc.open('good',profile,old),/wrong staged closure artifact/)
    await assert.rejects(async()=>rpc.open('good',profile,plan,options(0)),/no caller occurrence schedule/)
    const before=requests
    const receipts=await Promise.all([...modes.keys()].map(owner=>rpc.open(owner,profile,plan)).concat(rpc.prior(legacy,old)))
    assert.equal(requests-before,1);assert.equal(receipts.pop().output.value,18)
    const begin=await Promise.all(receipts.map(receipt=>rpc.advance(receipt.owner,receipt)))
    const histories=begin.map(edge=>[edge])
    for(const edge of begin){assert.deepEqual(edge.frames,[[1,3]]);assert.equal(edge.capture,7)}
    let edges=begin
    for(let i=0;i<2;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(edges.map(edge=>edge.frames),[[[2,7]],[[1,3]],[[2,7]]])
    assert.deepEqual(edges.map(edge=>edge.capture),[7,7,7])
    const validFirst=begin[0].receipt
    await assert.rejects(async()=>rpc.advance('good',validFirst),/foreign or stale staged closure permit/)
    await assert.rejects(async()=>rpc.advance('good',edges[2].receipt),/foreign or stale staged closure permit/)
    await assert.rejects(async()=>rpc.advance('good',edges[0].receipt,{occurrence:2,value:100}),/no caller frame or settlement authority/)
    await assert.rejects(async()=>rpc.result('good'),/queued jobs/)
    assert.deepEqual(pub,[])
    for(const [i,edge] of edges.entries()){
      let next=edge
      for(let count=0;count<8;count++){
        next=await rpc.advance(next.receipt.owner,next.receipt)
        if(next.done)break
        histories[i].push(next)
      }
      assert.equal(next.done,true)
    }
    const terminal=await Promise.all([...modes.keys()].map(owner=>rpc.result(owner)))
    assert.deepEqual(pub,['good'])
    for(const [i,result] of terminal.entries()){
      const sequence=histories[i],trace=[],checkpoints=[]
      for(const edge of sequence){
        if(edge.job==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      assert.equal(checkpoints.length,i===1?1:2)
      assert.equal(sequence.at(-1).capture,i?7:16)
      assert.equal(sequence.filter(edge=>edge.job==='resume-async-closure-caller').length,1)
      if(i){assert.equal(result.status,'FixtureRejection');assert(!Object.hasOwn(result,'output'))}
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),String(i)],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,...(i?{reason:'fixture'}:{latest:result.output.value})},native)
    }
  }finally{globalThis.fetch=saved}
})

test('registered own-key projection preserves index and insertion order without raw symbols',async()=>{
  const {lowerOwnKeys:lower,runOwnKeys:run}=await load('own-keys-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('own-keys-wire/portable-ts.mjs')
  const descriptor=await load('descriptor-wire/portable-accessor.mjs')
    const typed = key => `
      import type { Result } from "./types.js";
      export function run(): Result {
        const a: symbol = Symbol("same"), b: symbol = Symbol("same"),
          c: symbol = Symbol.for("same"), d: symbol = Symbol.for("${key}");
        const o: object = {};
        Object.defineProperty(o, "z", { value: 0, enumerable: true });
        Object.defineProperty(o, a, { value: 0, enumerable: true });
        Object.defineProperty(o, "10", { value: 0, enumerable: true });
        Object.defineProperty(o, "01", { value: 0, enumerable: true });
        Object.defineProperty(o, b, { value: 0, enumerable: true });
        Object.defineProperty(o, "2", { value: 0, enumerable: false });
        Object.defineProperty(o, c, { value: 0, enumerable: true });
        Object.defineProperty(o, "4294967295", { value: 0, enumerable: true });
        Object.defineProperty(o, "4294967294", { value: 0, enumerable: true });
        return [Object.getOwnPropertyNames(o), Object.keys(o),
          Reflect.ownKeys(o).map(k => k === a ? "a" : k === b ? "b" : k === c ? "c" : k), c === d];
      }`
    const emit = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};',
        './types.ts': 'export type Result = [string[], string[], (string | symbol)[], boolean];',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Reflect\.ownKeys\(o\)\.map/)
      assert.doesNotMatch(javascript[entry], /import|Result|: symbol|: object/)
      return javascript[entry]
    }
    const native = key => {
      const a = Symbol('same'), b = Symbol('same'), c = Symbol.for('same'), d = Symbol.for(key)
      const o = {}
      for (const [name, enumerable] of [['z', true], [a, true], ['10', true], ['01', true], [b, true],
        ['2', false], [c, true], ['4294967295', true], ['4294967294', true]]) {
        Object.defineProperty(o, name, { value: 0, enumerable })
      }
      return [Object.getOwnPropertyNames(o), Object.keys(o),
        Reflect.ownKeys(o).map(k => k === a ? 'a' : k === b ? 'b' : k === c ? 'c' : k), c === d]
    }
  const old=descriptor.lowerDescriptor(`export function run(){
    const o = { get q() { observe('called'); return 0; } };
    Object.defineProperty(o,'p',{value:4,writable:true,configurable:false,enumerable:true});
    let write=false,drop=false;
    try{o.p = 9;}catch(error){write=error instanceof TypeError;}
    const d=Object.getOwnPropertyDescriptor(o,'p'),q=Object.getOwnPropertyDescriptor(o,'q');
    const count=Object.keys(o).length;
    try{delete o.p;}catch(error){drop=error instanceof TypeError;}
    return [write,drop,count,d.value,d.writable,d.configurable,d.enumerable,typeof q.get,Object.hasOwn(o,'p')];
  }`)

  const cases=['same','other'].map(owner=>({owner,artifact:lower(emit(typed(owner)))}))
  const changed=lower(emit(typed('same').replace('o, "01"','o, "1"')))
  assert.equal(changed.format,cases[0].artifact.format)
  assert.deepEqual(run(changed)[1][0],'1')
  assert.throws(()=>lower(emit(typed('same').replace('o, "01"','o, "10"'))),/Outside/)
  const observed=[]
  const registry=createRegisteredArtifacts([...cases.map(({owner,artifact})=>({
    owner,artifact,profile:artifact.format,run(a){
      const out=run(a)
      assert(out.slice(0,3).every(list=>list.every(key=>typeof key==='string'))&&typeof out[3]==='boolean')
      observed.push(owner)
      return out
    },
  })),{owner:'descriptor',artifact:old,profile:old.format,run:descriptor.runDescriptor}])
  let requests=0
  class Endpoint extends RpcTarget{
    keys(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller key mapper or Symbol')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/own-key-order'))
    const [a,b]=cases,profile=a.artifact.format
    await assert.rejects(async()=>rpc.keys(a.owner,profile,b.artifact),/artifact differs/)
    await assert.rejects(async()=>rpc.keys(a.owner,profile,changed),/artifact differs/)
    await assert.rejects(async()=>rpc.keys(a.owner,old.format,old),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.keys(a.owner,profile,a.artifact,{symbol:'a'}),/no caller key mapper or Symbol/)
    assert.deepEqual(observed,[])
    const before=requests
    const results=await Promise.all(cases.map(({owner,artifact})=>rpc.keys(owner,profile,artifact))
      .concat(rpc.keys('descriptor',old.format,old)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(results.pop()),{result:[false,true,2,9,true,false,true,'function',true],trace:[]})
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify(["same","other"].map('+native.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(results),expected)
    for(const [i,out] of results.entries())assert.deepEqual(copy(out),[
      ['2','10','4294967294','z','01','4294967295'],
      ['10','4294967294','z','01','4294967295'],
      ['2','10','4294967294','z','01','4294967295','a','b','c'],i===0,
    ])
    assert.deepEqual(observed,['same','other'])
  }finally{globalThis.fetch=saved}
})

test('registered SameValue transition preserves signed zero and NaN without using raw wire numbers',async()=>{
  const {lowerRedefinition:lower,runRedefinition:run}=await load('same-value-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('same-value-wire/portable-ts.mjs')
  const descriptor=await load('descriptor-wire/portable-accessor.mjs'),keys=await load('own-keys-wire/portable-accessor.mjs')
    const typed = (first, next, writable) => `
      import type { Result } from "./types.js";
      export function run(): Result {
        const o: object = {};
        Object.defineProperty(o, "p", { value: ${first}, writable: ${writable}, configurable: false });
        let threw: boolean = false;
        try { Object.defineProperty(o, "p", { value: ${next} }); }
        catch (error: unknown) { threw = error instanceof TypeError; }
        const locked: boolean = Reflect.defineProperty(o, "p", { writable: false });
        const unlocked: boolean = Reflect.defineProperty(o, "p", { writable: true });
        const d = Object.getOwnPropertyDescriptor(o, "p")!;
        return [threw, locked, unlocked, Object.is(d.value, NaN), Object.is(d.value, -0), d.writable];
      }`
    const emit = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Result = (boolean | undefined)[];',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Object\.is\(d\.value, -0\)/)
      assert.doesNotMatch(javascript[entry], /import|Result|: boolean|: unknown|!/)
      return javascript[entry]
    }
    const reference = (first, next, writable) => {
      const o = {}
      Object.defineProperty(o, 'p', { value: first, writable, configurable: false })
      let threw = false
      try { Object.defineProperty(o, 'p', { value: next }) }
      catch (error) { threw = error instanceof TypeError }
      const locked = Reflect.defineProperty(o, 'p', { writable: false })
      const unlocked = Reflect.defineProperty(o, 'p', { writable: true })
      const d = Object.getOwnPropertyDescriptor(o, 'p')
      return [threw, locked, unlocked, Object.is(d.value, NaN), Object.is(d.value, -0), d.writable]
    }
    const typedKeys = key => `
      import type { Result } from "./types.js";
      export function run(): Result {
        const a: symbol = Symbol("same"), b: symbol = Symbol("same"),
          c: symbol = Symbol.for("same"), d: symbol = Symbol.for("${key}");
        const o: object = {};
        Object.defineProperty(o, "z", { value: 0, enumerable: true });
        Object.defineProperty(o, a, { value: 0, enumerable: true });
        Object.defineProperty(o, "10", { value: 0, enumerable: true });
        Object.defineProperty(o, "01", { value: 0, enumerable: true });
        Object.defineProperty(o, b, { value: 0, enumerable: true });
        Object.defineProperty(o, "2", { value: 0, enumerable: false });
        Object.defineProperty(o, c, { value: 0, enumerable: true });
        Object.defineProperty(o, "4294967295", { value: 0, enumerable: true });
        Object.defineProperty(o, "4294967294", { value: 0, enumerable: true });
        return [Object.getOwnPropertyNames(o), Object.keys(o),
          Reflect.ownKeys(o).map(k => k === a ? "a" : k === b ? "b" : k === c ? "c" : k), c === d];
      }`
    const emitKeys = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};',
        './types.ts': 'export type Result = [string[], string[], (string | symbol)[], boolean];',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Reflect\.ownKeys\(o\)\.map/)
      assert.doesNotMatch(javascript[entry], /import|Result|: symbol|: object/)
      return javascript[entry]
    }
  const old=descriptor.lowerDescriptor(`export function run(){
    const o = { get q() { observe('called'); return 0; } };
    Object.defineProperty(o,'p',{value:4,writable:true,configurable:false,enumerable:true});
    let write=false,drop=false;
    try{o.p = 9;}catch(error){write=error instanceof TypeError;}
    const d=Object.getOwnPropertyDescriptor(o,'p'),q=Object.getOwnPropertyDescriptor(o,'q');
    const count=Object.keys(o).length;
    try{delete o.p;}catch(error){drop=error instanceof TypeError;}
    return [write,drop,count,d.value,d.writable,d.configurable,d.enumerable,typeof q.get,Object.hasOwn(o,'p')];
  }`)


  const ownKeys=keys.lowerOwnKeys(emitKeys(typedKeys('same')))
  const inputs=[['NaN','NaN',false],['0','-0',false],['-0','0',false],['0','-0',true],['-0','-0',false]]
  const cases=inputs.map(([initial,next,writable],i)=>({owner:'redefine-'+i,artifact:lower(emit(typed(initial,next,writable)))}))
  const observed=[]
  const registry=createRegisteredArtifacts([...cases.map(({owner,artifact})=>({owner,profile:artifact.format,artifact,run(a){
    const result=run(a)
    assert(result.every(value=>typeof value==='boolean'))
    observed.push(owner)
    return result
  }})),{owner:'descriptor',profile:old.format,artifact:old,run:descriptor.runDescriptor},
    {owner:'keys',profile:ownKeys.format,artifact:ownKeys,run:keys.runOwnKeys}])
  let requests=0
  class Endpoint extends RpcTarget{
    read(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller descriptor or lock authority')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/same-value-descriptor'))
    const [a,b]=cases,profile=a.artifact.format
    const malformed={...a.artifact,initial:'unsupported'}
    assert.throws(()=>run(malformed),/Outside/)
    assert.throws(()=>run({...a.artifact,initial:NaN}),/Outside/)
    await assert.rejects(async()=>rpc.read(a.owner,profile,malformed),/artifact differs/)
    await assert.rejects(async()=>rpc.read(a.owner,profile,b.artifact),/artifact differs/)
    await assert.rejects(async()=>rpc.read(a.owner,old.format,old),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.read(a.owner,profile,a.artifact,{writable:true}),/no caller descriptor or lock authority/)
    assert.deepEqual(observed,[])
    const before=requests
    const results=await Promise.all(cases.map(({owner,artifact})=>rpc.read(owner,profile,artifact))
      .concat(rpc.read('descriptor',old.format,old),rpc.read('keys',ownKeys.format,ownKeys)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(results.pop())[0],['2','10','4294967294','z','01','4294967295'])
    assert.deepEqual(copy(results.pop()),{result:[false,true,2,9,true,false,true,'function',true],trace:[]})
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'const ref='+reference.toString()+'; console.log(JSON.stringify('+JSON.stringify(inputs)+
        '.map(([a,b,w])=>ref(Number(a),Number(b),w))))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(results),expected)
    assert.deepEqual(copy(results),[
      [false,true,false,true,false,false],[true,true,false,false,false,false],
      [true,true,false,false,true,false],[false,true,false,false,true,false],
      [false,true,false,false,true,false],
    ])
    assert.deepEqual(observed,cases.map(({owner})=>owner))
  }finally{globalThis.fetch=saved}
})

test('ordered three-stage closure requires successful second stage for fresh third permit',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('three-closure-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('three-closure-wire/linked-module-envelope.mjs')
  const oldCompiler=await load('staged-closure-wire/linked-source-manifest.mjs')
  const oldReader=await load('staged-closure-wire/linked-module-envelope.mjs')
  const dir='three-closure-wire/lexical-callable-fixtures/three'
  const entry='./entry.mjs',producer='./producer.mjs'
  const sources=(path,names)=>Object.fromEntries(names.map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const source=sources(dir,[entry,producer,'./barrel.mjs','./side.mjs'])
  const {envelope:plan,manifest}=compile(source,entry),profile=required(plan)
  assert.match(profile,/\+sequential-closure\+three-stages$/)
  const site=manifest.sites.find(site=>site.kind==='factory-create')
  assert.deepEqual(site.captureWrite.intermediate.map(([name])=>name),['first','second'])
  assert.equal(site.captureWrite.occurrences,3)
  const old=oldCompiler.compileNamespaceSourceMapping(sources('staged-closure-wire/lexical-callable-fixtures/staged',[entry,producer,'./barrel.mjs','./side.mjs']),entry).envelope
  const legacy=oldReader.requiredLinkedEnvelopeCapability(old)
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const first={owner:producer,occurrence:1,fulfilled:true,value:4},second={owner:producer,occurrence:2,fulfilled:true,value:2}
  const third={owner:producer,occurrence:3,fulfilled:true,value:5}
  const options=n=>({exportRead,fixtureReplies:n===2?[first,{owner:producer,occurrence:2,fulfilled:false}]:[first,second,third]})
  assert.throws(()=>stepper(plan,{exportRead,fixtureReplies:[first,first]}),/fixture replies/)
  const modes=new Map([['good',0],['reject-second',2]])
  assert.throws(()=>stepper(plan,{exportRead,fixtureReplies:[first,third,second]}),/fixture replies/)
  assert.equal(profile,legacy+'+three-stages')
  let requests=0
  const live=new Map(),pub=[]
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller occurrence schedule')
      assert(modes.has(owner)&&reader===profile&&!live.has(owner),'wrong staged closure owner or reader')
      assert.deepEqual(artifact,plan,'wrong staged closure artifact')
      const receipt={owner,cursor:0,occurrence:0}
      live.set(owner,{machine:stepper(plan,options(modes.get(owner))),receipt})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller frame or settlement authority')
      const state=live.get(owner)
      assert(state?.receipt,'no active staged closure')
      assert.deepEqual(receipt,state.receipt,'foreign or stale staged closure permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      const frames=record.after.asyncClosureFrames.map(({occurrence,local})=>[occurrence,local.value])
      state.receipt={owner,cursor:receipt.cursor+1,occurrence:frames[0]?.[0]??0}
      return {receipt:state.receipt,job:record.job.kind,frames,capture:record.after.capturedParameters[0]?.value,
        visible:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)pub.push(owner)
      return out
    }
    prior(reader,artifact){
      assert.equal(reader,legacy)
      assert.deepEqual(artifact,old)
      return oldReader.runLinkedModuleEnvelope(old,{exportRead,fixtureReplies:[first,second]})
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/three-stage-owned-closure'))
    await assert.rejects(async()=>rpc.open('good',legacy,plan),/wrong staged closure owner or reader/)
    await assert.rejects(async()=>rpc.open('good',profile,old),/wrong staged closure artifact/)
    await assert.rejects(async()=>rpc.open('good',profile,plan,options(0)),/no caller occurrence schedule/)
    const before=requests
    const receipts=await Promise.all([...modes.keys()].map(owner=>rpc.open(owner,profile,plan)).concat(rpc.prior(legacy,old)))
    assert.equal(requests-before,1);assert.equal(receipts.pop().output.value,16)
    const begin=await Promise.all(receipts.map(receipt=>rpc.advance(receipt.owner,receipt)))
    const histories=begin.map(edge=>[edge])
    for(const edge of begin){assert.deepEqual(edge.frames,[[1,3]]);assert.equal(edge.capture,7)}
    let edges=begin
    for(let i=0;i<2;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(edges.map(edge=>edge.frames),[[[2,7]],[[2,7]]])
    assert.deepEqual(edges.map(edge=>edge.capture),[7,7])
    const validFirst=begin[0].receipt
    await assert.rejects(async()=>rpc.advance('good',validFirst),/foreign or stale staged closure permit/)
    const legitimateSecond=edges[0].receipt
    await assert.rejects(async()=>rpc.advance('good',{...legitimateSecond,occurrence:3}),/foreign or stale staged closure permit/)
    for(let i=0;i<2;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(edges.map(edge=>edge.frames),[[[3,10]],[[2,7]]])
    assert.deepEqual(edges.map(edge=>edge.capture),[7,7])
    await assert.rejects(async()=>rpc.advance('good',legitimateSecond),/foreign or stale staged closure permit/)
    await assert.rejects(async()=>rpc.advance('reject-second',edges[0].receipt),/foreign or stale staged closure permit/)
    await assert.rejects(async()=>rpc.advance('good',edges[0].receipt,{occurrence:3,value:100}),/no caller frame or settlement authority/)
    await assert.rejects(async()=>rpc.result('good'),/queued jobs/)
    assert.deepEqual(pub,[])
    for(const [i,edge] of edges.entries()){
      let next=edge
      for(let count=0;count<8;count++){
        next=await rpc.advance(next.receipt.owner,next.receipt)
        if(next.done)break
        histories[i].push(next)
      }
      assert.equal(next.done,true)
    }
    const terminal=await Promise.all([...modes.keys()].map(owner=>rpc.result(owner)))
    assert.deepEqual(pub,['good'])
    for(const [i,result] of terminal.entries()){
      const sequence=histories[i],trace=[],checkpoints=[]
      for(const edge of sequence){
        if(edge.job==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      assert.equal(checkpoints.length,i?2:3)
      assert.equal(sequence.at(-1).capture,i?7:22)
      assert.equal(sequence.filter(edge=>edge.job==='resume-async-closure-caller').length,1)
      if(i){assert.equal(result.status,'FixtureRejection');assert(!Object.hasOwn(result,'output'))}
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),String(i?2:0)],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,...(i?{reason:'fixture'}:{latest:result.output.value})},native)
    }
  }finally{globalThis.fetch=saved}
})

test('guarded closure admits the second wire occurrence only on the selected source edge',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('guarded-closure-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('guarded-closure-wire/linked-module-envelope.mjs')
  const dir='guarded-closure-wire/lexical-callable-fixtures/branch-await'
  const entry='./entry.mjs',producer='./producer.mjs'
  const sources=path=>Object.fromEntries([entry,producer,'./barrel.mjs','./side.mjs'].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const source=sources(dir),{envelope:plan,manifest}=compile(source,entry),profile=required(plan)
  assert.match(profile,/\+guarded-await$/)
  const site=manifest.sites.find(({kind})=>kind==='factory-create')
  assert.deepEqual(site.captureWrite.branch,['await-if',['less',['read','reply'],['read','local']],'second'])
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const second={owner:producer,occurrence:2,fulfilled:true,value:5}
  const options=mode=>{
    const first={owner:producer,occurrence:1,fulfilled:true,value:mode==='skip'?4:2}
    return {exportRead,fixtureReplies:mode==='skip'?[first]:[first,mode==='reject'?
      {owner:producer,occurrence:2,fulfilled:false}:second]}
  }
  assert.throws(()=>stepper(plan,{exportRead,fixtureReplies:[...options('skip').fixtureReplies,second]}),/inactive or stale/)
  assert.throws(()=>stepper(plan,{exportRead,fixtureReplies:options('take').fixtureReplies.slice(0,1)}),/missing eligible owner/)
  const previous=[]
  for(const [path,fixture,values] of [['staged','staged',[4,2]],['three','three',[4,2,5]]]){
    const olderCompiler=await load(path+'-closure-wire/linked-source-manifest.mjs')
    const olderReader=await load(path+'-closure-wire/linked-module-envelope.mjs')
    const artifact=olderCompiler.compileNamespaceSourceMapping(sources(path+'-closure-wire/lexical-callable-fixtures/'+fixture),entry).envelope
    previous.push({path,artifact,profile:olderReader.requiredLinkedEnvelopeCapability(artifact),
      run:()=>olderReader.runLinkedModuleEnvelope(artifact,{exportRead,fixtureReplies:values.map((value,index)=>({
        owner:producer,occurrence:index+1,fulfilled:true,value,
      }))})})
  }
  const modes=['skip','take','reject'],live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller branch or replies')
      assert(modes.includes(owner)&&reader===profile&&!live.has(owner),'wrong guarded reader or owner')
      assert.deepEqual(artifact,plan,'wrong guarded source artifact')
      const receipt={owner,cursor:0,occurrence:0}
      live.set(owner,{machine:stepper(plan,options(owner)),receipt})
      return receipt
    }
    advance(owner,receipt,...args){
      assert.equal(args.length,0,'no caller branch or replies')
      const state=live.get(owner)
      assert(state?.receipt,'no active guarded execution')
      assert.deepEqual(receipt,state.receipt,'foreign or stale guarded permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      const awaits=record.after.suspendedAwaits
      state.receipt={owner,cursor:receipt.cursor+1,occurrence:awaits[0]?.occurrence??0}
      return {receipt:state.receipt,job:record.job.kind,awaits,
        capture:record.after.capturedParameters[0]?.value,
        selected:record.signals.find(({kind})=>kind==='guarded-closure-edge')?.selected,
        visible:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    old(path,reader,artifact){
      const route=previous.find(candidate=>candidate.path===path)
      assert(route?.profile===reader,'wrong linear reader')
      assert.deepEqual(artifact,route.artifact,'wrong linear artifact')
      return route.run()
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/guarded-owned-closure'))
    await assert.rejects(async()=>rpc.open('skip',previous[0].profile,plan),/wrong guarded reader or owner/)
    await assert.rejects(async()=>rpc.open('take',profile,previous[0].artifact),/wrong guarded source artifact/)
    await assert.rejects(async()=>rpc.open('skip',profile,plan,options('take')),/no caller branch or replies/)
    const before=requests
    const all=await Promise.all(modes.map(owner=>rpc.open(owner,profile,plan)).concat(
      previous.map(item=>rpc.old(item.path,item.profile,item.artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(all.splice(3).map(out=>out.output.value),[16,22])
    let edges=all.map(receipt=>({receipt})),histories=modes.map(()=>[])
    for(let i=0;i<3;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(edges.map(edge=>edge.selected),['complete','suspend','suspend'])
    assert.deepEqual(edges.map(edge=>edge.awaits),[[],[{owner:producer,occurrence:2}],[{owner:producer,occurrence:2}]])
    assert.deepEqual(edges.map(edge=>edge.capture),[10,7,7])
    assert.deepEqual(edges.map(edge=>edge.receipt.occurrence),[0,2,2])
    const [skip,take]=edges
    await assert.rejects(async()=>rpc.advance('skip',take.receipt),/foreign or stale guarded permit/)
    await assert.rejects(async()=>rpc.advance('skip',{...skip.receipt,occurrence:2}),/foreign or stale guarded permit/)
    await assert.rejects(async()=>rpc.advance('skip',skip.receipt,{branch:'take'}),/no caller branch or replies/)
    await assert.rejects(async()=>rpc.result('take'),/queued jobs/)
    assert.deepEqual(published,[])
    for(const [i,edge] of edges.entries()){
      let next=edge
      for(let count=0;count<8;count++){
        next=await rpc.advance(next.receipt.owner,next.receipt)
        if(next.done)break
        histories[i].push(next)
      }
      assert.equal(next.done,true)
    }
    const terminals=await Promise.all(modes.map(owner=>rpc.result(owner)))
    assert.deepEqual(terminals.map(out=>out.output?.value),[10,15,undefined])
    assert.equal(terminals[2].status,'FixtureRejection');assert.deepEqual(published,['skip','take'])
    for(const [i,mode] of modes.entries()){
      const sequence=histories[i],trace=[],checkpoints=[]
      for(const edge of sequence){
        if(edge.job==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,awaits:checkpoints.length,...(i===2?{reason:'fixture'}:{latest:terminals[i].output.value})},native)
      assert.equal(sequence.at(-1).capture,[10,15,7][i])
    }
  }finally{globalThis.fetch=saved}
})

test('registered inherited setter uses its actual receiver without exporting prototype authority',async()=>{
  const {lowerInheritedSet:lower,runInheritedSet:run}=await load('inherited-set-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('inherited-set-wire/portable-ts.mjs')
  const descriptor=await load('descriptor-wire/portable-accessor.mjs')
  const frozen=await load('frozen-accessor-wire/portable-accessor.mjs')
    const typed = value => `
      import type { Model } from "./types.js";
      export function run(): unknown[] {
        const proto: Model = { data: 2, set via(n: number) { this.own = n + this.data; } };
        Object.defineProperty(proto, "locked", { value: 4, writable: false });
        const o = Object.create(proto) as Model;
        o.data = ${value};
        o.via = 5;
        let blocked: boolean = false;
        try { o.locked = 9; } catch (error) { blocked = error instanceof TypeError; }
        return [o.own, o.data, o.locked, proto.data, proto.locked, Object.hasOwn(proto, "own"), Object.keys(o), blocked];
      }`
    const emit = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};',
        './types.ts': 'export interface Model { data: number; via: number; own?: number; locked?: number }',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Object\.create\(proto\);/)
      assert.doesNotMatch(javascript[entry], /import|Model| as |: number/)
      return javascript[entry]
    }
    const native = value => {
      const proto = { data: 2, set via(n) { this.own = n + this.data } }
      Object.defineProperty(proto, 'locked', { value: 4, writable: false })
      const o = Object.create(proto)
      o.data = value
      o.via = 5
      let blocked = false
      try { o.locked = 9 } catch (error) { blocked = error instanceof TypeError }
      return [o.own, o.data, o.locked, proto.data, proto.locked, Object.hasOwn(proto, 'own'), Object.keys(o), blocked]
    }
  const old=descriptor.lowerDescriptor(`export function run(){
    const o = { get q() { observe('called'); return 0; } };
    Object.defineProperty(o,'p',{value:4,writable:true,configurable:false,enumerable:true});
    let write=false,drop=false;
    try{o.p = 9;}catch(error){write=error instanceof TypeError;}
    const d=Object.getOwnPropertyDescriptor(o,'p'),q=Object.getOwnPropertyDescriptor(o,'q');
    const count=Object.keys(o).length;
    try{delete o.p;}catch(error){drop=error instanceof TypeError;}
    return [write,drop,count,d.value,d.writable,d.configurable,d.enumerable,typeof q.get,Object.hasOwn(o,'p')];
  }`)


  const frozenPlan=frozen.lowerFrozenAccessor(`export function run(){
    let captured=2;
    const o={p:4,get q(){return captured;},set q(n){captured=n+this.p;}};
    Object.freeze(o);
    let blocked=false;
    try{o.p=5;}catch(error){blocked=error instanceof TypeError;}
    o.q=8;
    const d=Object.getOwnPropertyDescriptor(o,'q');
    return [blocked,o.p,o.q,d.configurable,typeof d.set,Object.isFrozen(o)];
  }`)
  const cases=[0,8].map(value=>({owner:'receiver-'+value,artifact:lower(emit(typed(value)))}))
  const [a,b]=cases
  const malformed={...a.artifact,parent:0}
  assert.throws(()=>run(malformed),/Outside/)
  assert.throws(()=>lower(emit(typed(8).replace('this.own = n + this.data','proto.own = n + this.data'))),/Outside/)
  const observed=[]
  const registry=createRegisteredArtifacts([...cases.map(({owner,artifact})=>({owner,artifact,profile:artifact.format,run(p){
    const out=run(p)
    assert(out.every(value=>['boolean','number','string'].includes(typeof value)||
      (Array.isArray(value)&&value.every(key=>typeof key==='string'))))
    observed.push(owner)
    return out
  }})),{owner:'descriptor',artifact:old,profile:old.format,run:descriptor.runDescriptor},
    {owner:'frozen',artifact:frozenPlan,profile:frozenPlan.format,run:frozen.runFrozenAccessor}])
  let requests=0
  class Endpoint extends RpcTarget{
    set(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller receiver or prototype')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/inherited-receiver-set'))
    const profile=a.artifact.format
    await assert.rejects(async()=>rpc.set(a.owner,profile,b.artifact),/artifact differs/)
    await assert.rejects(async()=>rpc.set(a.owner,profile,malformed),/artifact differs/)
    await assert.rejects(async()=>rpc.set(a.owner,frozenPlan.format,frozenPlan),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.set(a.owner,profile,a.artifact,{receiver:{data:8},parent:{data:2}}),/no caller receiver or prototype/)
    assert.deepEqual(observed,[])
    const before=requests
    const results=await Promise.all(cases.map(({owner,artifact})=>rpc.set(owner,profile,artifact))
      .concat(rpc.set('descriptor',old.format,old),rpc.set('frozen',frozenPlan.format,frozenPlan)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(results.pop()),[true,4,12,false,'function',true])
    assert.deepEqual(copy(results.pop()),{result:[false,true,2,9,true,false,true,'function',true],trace:[]})
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify([0,8].map('+native.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(results),expected)
    assert.deepEqual(copy(results),[[5,0,4,2,4,false,['data','own'],true],[13,8,4,2,4,false,['data','own'],true]])
    assert.deepEqual(observed,cases.map(({owner})=>owner))
  }finally{globalThis.fetch=saved}
})

test('owned joined closure wire requires both source site and dynamic occurrence',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('joined-closure-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('joined-closure-wire/linked-module-envelope.mjs')
  const dir='joined-closure-wire/lexical-callable-fixtures/join-await'
  const entry='./entry.mjs',producer='./producer.mjs'
  const sources=path=>Object.fromEntries([entry,producer,'./barrel.mjs','./side.mjs'].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const source=sources(dir),{envelope:plan,manifest}=compile(source,entry),profile=required(plan)
  assert.match(profile,/\+site-join\+guarded-await$/)
  const site=manifest.sites.find(({kind})=>kind==='factory-create')
  assert.deepEqual(site.captureWrite.sites,[[1,'first'],[2,'second'],[3,'final']])
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const second={owner:producer,occurrence:2,site:2,fulfilled:true,value:5}
  const options=mode=>{
    const first={owner:producer,occurrence:1,site:1,fulfilled:true,value:mode==='skip'?4:2}
    const final={owner:producer,occurrence:mode==='skip'?2:3,site:3,fulfilled:true,value:1}
    return {exportRead,fixtureReplies:mode==='skip'?[first,final]:mode==='reject'?
      [first,{owner:producer,occurrence:2,site:2,fulfilled:false}]:[first,second,final]}
  }
  assert.throws(()=>stepper(plan,{exportRead,fixtureReplies:[options('skip').fixtureReplies[0],second]}),/inactive or stale/)
  assert.throws(()=>stepper(plan,{exportRead,fixtureReplies:options('take').fixtureReplies.slice(0,1)}),/missing eligible owner/)
  const previous=[]
  for(const [path,fixture,values] of [['staged','staged',[4,2]],['guarded','branch-await',[2,5]]]){
    const olderCompiler=await load(path+'-closure-wire/linked-source-manifest.mjs')
    const olderReader=await load(path+'-closure-wire/linked-module-envelope.mjs')
    const artifact=olderCompiler.compileNamespaceSourceMapping(sources(path+'-closure-wire/lexical-callable-fixtures/'+fixture),entry).envelope
    previous.push({path,artifact,profile:olderReader.requiredLinkedEnvelopeCapability(artifact),
      run:()=>olderReader.runLinkedModuleEnvelope(artifact,{exportRead,fixtureReplies:values.map((value,index)=>({
        owner:producer,occurrence:index+1,fulfilled:true,value,
      }))})})
  }
  const modes=['skip','take','reject'],live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller branch or replies')
      assert(modes.includes(owner)&&reader===profile&&!live.has(owner),'wrong guarded reader or owner')
      assert.deepEqual(artifact,plan,'wrong guarded source artifact')
      const receipt={owner,cursor:0,occurrence:0,site:0}
      live.set(owner,{machine:stepper(plan,options(owner)),receipt})
      return receipt
    }
    advance(owner,receipt,...args){
      assert.equal(args.length,0,'no caller branch or replies')
      const state=live.get(owner)
      assert(state?.receipt,'no active guarded execution')
      assert.deepEqual(receipt,state.receipt,'foreign or stale guarded permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      const awaits=record.after.suspendedAwaits.map(wait=>({...wait,site:record.after.asyncClosureFrames
        .find(frame=>frame.module===wait.owner&&frame.occurrence===wait.occurrence)?.site}))
      state.receipt={owner,cursor:receipt.cursor+1,occurrence:awaits[0]?.occurrence??0,site:awaits[0]?.site??0}
      return {receipt:state.receipt,job:record.job.kind,at:[record.job.occurrence,record.job.site],awaits,
        capture:record.after.capturedParameters[0]?.value,
        selected:record.signals.find(({kind})=>kind==='guarded-closure-edge')?.selected,
        visible:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    old(path,reader,artifact){
      const route=previous.find(candidate=>candidate.path===path)
      assert(route?.profile===reader,'wrong linear reader')
      assert.deepEqual(artifact,route.artifact,'wrong linear artifact')
      return route.run()
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/joined-owned-closure'))
    await assert.rejects(async()=>rpc.open('skip',previous[0].profile,plan),/wrong guarded reader or owner/)
    await assert.rejects(async()=>rpc.open('take',profile,previous[0].artifact),/wrong guarded source artifact/)
    await assert.rejects(async()=>rpc.open('skip',profile,plan,options('take')),/no caller branch or replies/)
    const before=requests
    const all=await Promise.all(modes.map(owner=>rpc.open(owner,profile,plan)).concat(
      previous.map(item=>rpc.old(item.path,item.profile,item.artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(all.splice(3).map(out=>out.output.value),[16,15])
    let edges=all.map(receipt=>({receipt})),histories=modes.map(()=>[])
    for(let i=0;i<3;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(edges.map(edge=>edge.awaits),[3,2,2].map(site=>[{owner:producer,occurrence:2,site}]))
    assert.deepEqual(edges.map(edge=>edge.capture),[7,7,7])
    assert.deepEqual(edges.map(edge=>[edge.receipt.occurrence,edge.receipt.site]),[[2,3],[2,2],[2,2]])
    const [skip,take]=edges
    await assert.rejects(async()=>rpc.advance('skip',take.receipt),/foreign or stale guarded permit/)
    await assert.rejects(async()=>rpc.advance('skip',{...skip.receipt,site:2}),/foreign or stale guarded permit/)
    await assert.rejects(async()=>rpc.advance('skip',skip.receipt,{branch:'take'}),/no caller branch or replies/)
    await assert.rejects(async()=>rpc.result('take'),/queued jobs/)
    assert.deepEqual(published,[])
    for(const [i,edge] of edges.entries()){
      let next=edge
      for(let count=0;count<8;count++){
        next=await rpc.advance(next.receipt.owner,next.receipt)
        if(next.done)break
        histories[i].push(next)
      }
      assert.equal(next.done,true)
    }
    const terminals=await Promise.all(modes.map(owner=>rpc.result(owner)))
    assert.deepEqual(terminals.map(out=>out.output?.value),[11,16,undefined])
    assert.equal(terminals[2].status,'FixtureRejection');assert.deepEqual(published,['skip','take'])
    for(const [i,mode] of modes.entries()){
      const sequence=histories[i],trace=[],checkpoints=[]
      assert.deepEqual(sequence.filter(edge=>edge.job==='deliver-namespace-fixture').map(edge=>edge.at),
        [[[1,1],[2,3]],[[1,1],[2,2],[3,3]],[[1,1],[2,2]]][i])
      for(const edge of sequence){
        if(edge.job==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,awaits:checkpoints.length,...(i===2?{reason:'fixture'}:{latest:terminals[i].output.value})},native)
      assert.equal(sequence.at(-1).capture,[11,16,7][i])
    }
  }finally{globalThis.fetch=saved}
})

test('registered two-hop lookup separates descriptor origin and explicit getter receiver',async()=>{
  const {lowerReflectGet:lower,runReflectGet:run}=await load('reflect-get-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('reflect-get-wire/portable-ts.mjs')
  const descriptor=await load('descriptor-wire/portable-accessor.mjs')
  const inherited=await load('inherited-set-wire/portable-accessor.mjs')
    const typed = value => `
      import type { Model } from "./types.js";
      export function run(): unknown[] {
        const base: Model = { data: 2, get view(): number { return this.data; } };
        const mid = Object.create(base) as Model;
        mid.data = 5;
        const leaf = Object.create(mid) as Model;
        const other: { data: number } = { data: ${value} };
        const before = [leaf.view, Reflect.get(leaf, "view", other), Reflect.get(leaf, "data", other)];
        leaf.data = 7;
        return [before, leaf.view, mid.view, base.view, Object.keys(leaf), Object.keys(mid)];
      }`
    const emit = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export interface Model { data: number; readonly view: number }',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /const leaf = Object\.create\(mid\);/)
      assert.doesNotMatch(javascript[entry], /import|Model| as |: number/)
      return javascript[entry]
    }
    const native = value => {
      const base = { data: 2, get view() { return this.data } }
      const mid = Object.create(base)
      mid.data = 5
      const leaf = Object.create(mid), other = { data: value }
      const before = [leaf.view, Reflect.get(leaf, 'view', other), Reflect.get(leaf, 'data', other)]
      leaf.data = 7
      return [before, leaf.view, mid.view, base.view, Object.keys(leaf), Object.keys(mid)]
    }
  const old=descriptor.lowerDescriptor(`export function run(){
    const o = { get q() { observe('called'); return 0; } };
    Object.defineProperty(o,'p',{value:4,writable:true,configurable:false,enumerable:true});
    let write=false,drop=false;
    try{o.p = 9;}catch(error){write=error instanceof TypeError;}
    const d=Object.getOwnPropertyDescriptor(o,'p'),q=Object.getOwnPropertyDescriptor(o,'q');
    const count=Object.keys(o).length;
    try{delete o.p;}catch(error){drop=error instanceof TypeError;}
    return [write,drop,count,d.value,d.writable,d.configurable,d.enumerable,typeof q.get,Object.hasOwn(o,'p')];
  }`)


  const prior=inherited.lowerInheritedSet(`export function run(){
    const proto={data:2,set via(n){this.own=n+this.data;}};
    Object.defineProperty(proto,'locked',{value:4,writable:false});
    const o=Object.create(proto);
    o.data=8;
    o.via=5;
    let blocked=false;
    try{o.locked=9;}catch(error){blocked=error instanceof TypeError;}
    return [o.own,o.data,o.locked,proto.data,proto.locked,Object.hasOwn(proto,'own'),Object.keys(o),blocked];
  }`)
  const cases=[9,0].map(value=>({owner:'get-'+value,artifact:lower(emit(typed(value)))}))
  const [a,b]=cases, malformed={...a.artifact,receiver:'host'}
  assert.throws(()=>run(malformed),/Outside/)
  assert.throws(()=>lower(emit(typed(9).replace('Reflect.get(leaf, "view", other)','Reflect.get(leaf, "view", base)'))),/Outside/)
  const observed=[]
  const registry=createRegisteredArtifacts([...cases.map(({owner,artifact})=>({owner,artifact,profile:artifact.format,run(p){
    const out=run(p)
    assert(out.flat().every(value=>['number','string'].includes(typeof value)))
    observed.push(owner)
    return out
  }})),{owner:'descriptor',artifact:old,profile:old.format,run:descriptor.runDescriptor},
    {owner:'inherited-set',artifact:prior,profile:prior.format,run:inherited.runInheritedSet}])
  let requests=0
  class Endpoint extends RpcTarget{
    get(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller receiver or lookup origin')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/reflect-get-owned'))
    const profile=a.artifact.format
    await assert.rejects(async()=>rpc.get(a.owner,profile,b.artifact),/artifact differs/)
    await assert.rejects(async()=>rpc.get(a.owner,profile,malformed),/artifact differs/)
    await assert.rejects(async()=>rpc.get(a.owner,prior.format,prior),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.get(a.owner,profile,a.artifact,{receiver:{data:0},origin:'base'}),/no caller receiver or lookup origin/)
    assert.deepEqual(observed,[])
    const before=requests
    const results=await Promise.all(cases.map(({owner,artifact})=>rpc.get(owner,profile,artifact))
      .concat(rpc.get('descriptor',old.format,old),rpc.get('inherited-set',prior.format,prior)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(results.pop()),[13,8,4,2,4,false,['data','own'],true])
    assert.deepEqual(copy(results.pop()),{result:[false,true,2,9,true,false,true,'function',true],trace:[]})
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify([9,0].map('+native.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(results),expected)
    assert.deepEqual(copy(results),[[[5,9,5],7,5,2,['data'],['data']],[[5,0,5],7,5,2,['data'],['data']]])
    assert.deepEqual(observed,cases.map(({owner})=>owner))
  }finally{globalThis.fetch=saved}
})

test('bounded closure backedge reuses source site but never reuses a wire permit',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('loop-closure-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('loop-closure-wire/linked-module-envelope.mjs')
  const dir='loop-closure-wire/lexical-callable-fixtures/loop'
  const entry='./entry.mjs',producer='./producer.mjs'
  const sources=path=>Object.fromEntries([entry,producer,'./barrel.mjs','./side.mjs'].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const source=sources(dir),{envelope:plan,manifest}=compile(source,entry),profile=required(plan)
  const producerTwo=readFileSync(resolve(root,dir,'producer-two.mjs'),'utf8')
  const two=compile({...source,[producer]:producerTwo},entry)
  assert.match(profile,/\+bounded-loop$/)
  assert.equal(required(two.envelope),profile)
  const loopSpec=m=>m.sites.find(({kind})=>kind==='factory-create').captureWrite.repeat
  assert.deepEqual(loopSpec(manifest),['repeat',3,'i'])
  assert.deepEqual(loopSpec(two.manifest),['repeat',2,'i'])
  assert.throws(()=>compile({...source,[producer]:source[producer].replace('i < 3','i < 4')},entry),/bounded lexical factory/)
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const specs=new Map([['two',{bound:2,reject:0,artifact:two.envelope}],['three',{bound:3,reject:0,artifact:plan}],
    ['reject',{bound:3,reject:2,artifact:plan}]])
  const options=({bound,reject})=>({exportRead,fixtureReplies:[2,5,1].slice(0,reject||bound).map((value,index)=>({
    owner:producer,site:1,occurrence:index+1,fulfilled:index+1!==reject,...(index+1!==reject?{value}:{}),
  }))})
  const rejected=options(specs.get('reject'))
  assert.throws(()=>stepper(plan,{exportRead,fixtureReplies:[...rejected.fixtureReplies,
    {owner:producer,site:1,occurrence:3,fulfilled:true,value:1}]}),/inactive or stale/)
  const previous=[]
  for(const [path,fixture,values] of [['staged','staged',[4,2]],['guarded','branch-await',[2,5]]]){
    const olderCompiler=await load(path+'-closure-wire/linked-source-manifest.mjs')
    const olderReader=await load(path+'-closure-wire/linked-module-envelope.mjs')
    const artifact=olderCompiler.compileNamespaceSourceMapping(sources(path+'-closure-wire/lexical-callable-fixtures/'+fixture),entry).envelope
    previous.push({path,artifact,profile:olderReader.requiredLinkedEnvelopeCapability(artifact),
      run:()=>olderReader.runLinkedModuleEnvelope(artifact,{exportRead,fixtureReplies:values.map((value,index)=>({
        owner:producer,occurrence:index+1,fulfilled:true,value,
      }))})})
  }
  const modes=[...specs.keys()],live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller branch or replies')
      assert(modes.includes(owner)&&reader===profile&&!live.has(owner),'wrong guarded reader or owner')
      const chosen=specs.get(owner)
      assert.deepEqual(artifact,chosen.artifact,'wrong guarded source artifact')
      const receipt={owner,cursor:0,occurrence:0,site:0}
      live.set(owner,{machine:stepper(chosen.artifact,options(chosen)),receipt})
      return receipt
    }
    advance(owner,receipt,...args){
      assert.equal(args.length,0,'no caller branch or replies')
      const state=live.get(owner)
      assert(state?.receipt,'no active guarded execution')
      assert.deepEqual(receipt,state.receipt,'foreign or stale guarded permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      const awaits=record.after.suspendedAwaits.map(wait=>({...wait,site:record.after.asyncClosureFrames
        .find(frame=>frame.module===wait.owner&&frame.occurrence===wait.occurrence)?.site}))
      state.receipt={owner,cursor:receipt.cursor+1,occurrence:awaits[0]?.occurrence??0,site:awaits[0]?.site??0}
      return {receipt:state.receipt,job:record.job.kind,at:[record.job.occurrence,record.job.site],awaits,
        capture:record.after.capturedParameters[0]?.value,
        loop:record.signals.filter(({kind})=>kind==='closure-loop-backedge').map(({occurrence,fuelRemaining})=>[occurrence,fuelRemaining]),
        visible:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    old(path,reader,artifact){
      const route=previous.find(candidate=>candidate.path===path)
      assert(route?.profile===reader,'wrong linear reader')
      assert.deepEqual(artifact,route.artifact,'wrong linear artifact')
      return route.run()
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/bounded-loop-owned-closure'))
    await assert.rejects(async()=>rpc.open('three',previous[0].profile,plan),/wrong guarded reader or owner/)
    await assert.rejects(async()=>rpc.open('three',profile,two.envelope),/wrong guarded source artifact/)
    await assert.rejects(async()=>rpc.open('three',profile,plan,options(specs.get('two'))),/no caller branch or replies/)
    const before=requests
    const all=await Promise.all(modes.map(owner=>rpc.open(owner,profile,specs.get(owner).artifact)).concat(
      previous.map(item=>rpc.old(item.path,item.profile,item.artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(all.splice(3).map(out=>out.output.value),[16,15])
    let edges=all.map(receipt=>({receipt})),histories=modes.map(()=>[])
    for(let i=0;i<3;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(edges.map(edge=>edge.awaits),modes.map(()=>[{owner:producer,site:1,occurrence:2}]))
    assert.deepEqual(edges.map(edge=>edge.capture),[7,7,7])
    const secondPermits=edges.map(edge=>edge.receipt)
    const firstPermit=histories[1][0].receipt
    await assert.rejects(async()=>rpc.advance('three',firstPermit),/foreign or stale guarded permit/)
    await assert.rejects(async()=>rpc.advance('three',secondPermits[0]),/foreign or stale guarded permit/)
    await assert.rejects(async()=>rpc.advance('three',{...secondPermits[1],site:2}),/foreign or stale guarded permit/)
    await assert.rejects(async()=>rpc.advance('three',secondPermits[1],{value:99}),/no caller branch or replies/)
    await assert.rejects(async()=>rpc.result('three'),/queued jobs/)
    for(let i=0;i<2;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(edges.map(edge=>edge.awaits),[[],[{owner:producer,site:1,occurrence:3}],[]])
    await assert.rejects(async()=>rpc.advance('three',secondPermits[1]),/foreign or stale guarded permit/)
    await assert.rejects(async()=>rpc.advance('reject',edges[1].receipt),/foreign or stale guarded permit/)
    assert.deepEqual(published,[])
    for(const [i,edge] of edges.entries()){
      let next=edge
      for(let count=0;count<8;count++){
        next=await rpc.advance(next.receipt.owner,next.receipt)
        if(next.done)break
        histories[i].push(next)
      }
      assert.equal(next.done,true)
    }
    const terminals=await Promise.all(modes.map(owner=>rpc.result(owner)))
    assert.deepEqual(terminals.map(out=>out.output?.value),[17,18,undefined])
    assert.equal(terminals[2].status,'FixtureRejection');assert.deepEqual(published,['two','three'])
    for(const [i,mode] of modes.entries()){
      const sequence=histories[i],trace=[],checkpoints=[]
      assert.deepEqual(sequence.filter(edge=>edge.job==='deliver-namespace-fixture').map(edge=>edge.at),
        [[[1,1],[2,1]],[[1,1],[2,1],[3,1]],[[1,1],[2,1]]][i])
      assert.deepEqual(sequence.flatMap(edge=>edge.loop),[[[2,1]],[[2,2],[3,1]],[[2,2]]][i])
      await assert.rejects(async()=>rpc.advance(mode,sequence.at(-1).receipt),/no active guarded execution/)
      for(const edge of sequence){
        if(edge.job==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),String(specs.get(mode).bound),String(specs.get(mode).reject)],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,awaits:checkpoints.length,...(i===2?{reason:'fixture'}:{latest:terminals[i].output.value})},native)
      assert.equal(sequence.at(-1).capture,[17,18,7][i])
    }
  }finally{globalThis.fetch=saved}
})

test('owned Reflect.set separates explicit receiver refusal from language throw over wire',async()=>{
  const {lowerReflectSet:lower,runReflectSet:run}=await load('reflect-set-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('reflect-set-wire/portable-ts.mjs')
  const descriptor=await load('descriptor-wire/portable-accessor.mjs')
  const getter=await load('reflect-get-wire/portable-accessor.mjs')
    const typed = `
      import type { Shape } from "./types.js";
      export function run(): unknown[] {
        const base: Shape = { data: 2, set via(n: number) { this.own = n + this.data; } };
        const leaf = Object.create(base) as Shape, other: Shape = { data: 9 };
        const setter = Reflect.set(leaf, "via", 4, other);
        const shadow = Reflect.set(leaf, "data", 6, other);
        const fixed = Object.create(base) as Shape;
        Object.preventExtensions(fixed);
        const noAdd = Reflect.set(leaf, "data", 7, fixed);
        let threw: boolean = false;
        try { fixed.data = 7; } catch (error) { threw = error instanceof TypeError; }
        const locked = {} as Shape;
        Object.defineProperty(locked, "data", { value: 11, writable: false });
        const noWrite = Reflect.set(leaf, "data", 8, locked);
        return [setter, shadow, noAdd, threw, noWrite, other.own, other.data, base.data,
          Object.hasOwn(leaf, "own"), Object.hasOwn(fixed, "data"), locked.data];
      }`
    const emit = (source, shape = 'export interface Shape { data: number; via?: number; own?: number }') => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': shape, './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Object\.create\(base\), other = \{ data: 9 \}/)
      assert.doesNotMatch(javascript[entry], /import|Shape| as |: number/)
      return javascript[entry]
    }
    const reference = () => {
      const base = { data: 2, set via(n) { this.own = n + this.data } }
      const leaf = Object.create(base), other = { data: 9 }
      const setter = Reflect.set(leaf, 'via', 4, other), shadow = Reflect.set(leaf, 'data', 6, other)
      const fixed = Object.create(base)
      Object.preventExtensions(fixed)
      const noAdd = Reflect.set(leaf, 'data', 7, fixed)
      let threw = false
      try { fixed.data = 7 } catch (error) { threw = error instanceof TypeError }
      const locked = {}
      Object.defineProperty(locked, 'data', { value: 11, writable: false })
      const noWrite = Reflect.set(leaf, 'data', 8, locked)
      return [setter, shadow, noAdd, threw, noWrite, other.own, other.data, base.data,
        Object.hasOwn(leaf, 'own'), Object.hasOwn(fixed, 'data'), locked.data]
    }
  const old=descriptor.lowerDescriptor(`export function run(){
    const o = { get q() { observe('called'); return 0; } };
    Object.defineProperty(o,'p',{value:4,writable:true,configurable:false,enumerable:true});
    let write=false,drop=false;
    try{o.p = 9;}catch(error){write=error instanceof TypeError;}
    const d=Object.getOwnPropertyDescriptor(o,'p'),q=Object.getOwnPropertyDescriptor(o,'q');
    const count=Object.keys(o).length;
    try{delete o.p;}catch(error){drop=error instanceof TypeError;}
    return [write,drop,count,d.value,d.writable,d.configurable,d.enumerable,typeof q.get,Object.hasOwn(o,'p')];
  }`)


  const getPlan=getter.lowerReflectGet(`export function run(){
    const base={data:2,get view(){return this.data;}};
    const mid=Object.create(base);
    mid.data=5;
    const leaf=Object.create(mid);
    const other={data:9};
    const before=[leaf.view,Reflect.get(leaf,'view',other),Reflect.get(leaf,'data',other)];
    leaf.data=7;
    return [before,leaf.view,mid.view,base.view,Object.keys(leaf),Object.keys(mid)];
  }`)
  const plan=lower(emit(typed)),alt=lower(emit(typed.replace('Reflect.set(leaf, "via", 4, other)','Reflect.set(leaf, "via", 3, other)')))
  assert.equal(alt.format,plan.format);assert.notDeepEqual(alt,plan);assert.equal(run(alt)[5],12)
  const malformed={...plan,receiver:null}
  assert.throws(()=>run(malformed),/Outside/)
  assert.throws(()=>lower(emit(typed.replace('Reflect.set(leaf, "via", 4, other)','Reflect.set(leaf, "via", 4, leaf)'))),/Outside/)
  const observed=[]
  const registry=createRegisteredArtifacts([
    {owner:'reflect-set',artifact:plan,profile:plan.format,run(p){
      const result=run(p)
      assert(result.every(value=>['number','boolean'].includes(typeof value)))
      observed.push('reflect-set')
      return result
    }},{owner:'descriptor',artifact:old,profile:old.format,run:descriptor.runDescriptor},
    {owner:'reflect-get',artifact:getPlan,profile:getPlan.format,run:getter.runReflectGet},
  ])
  let requests=0
  class Endpoint extends RpcTarget{
    reflect(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller receiver or property authority')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/reflect-set-owned'))
    const profile=plan.format
    await assert.rejects(async()=>rpc.reflect('reflect-set',profile,alt),/artifact differs/)
    await assert.rejects(async()=>rpc.reflect('reflect-set',profile,malformed),/artifact differs/)
    await assert.rejects(async()=>rpc.reflect('reflect-set',getPlan.format,getPlan),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.reflect('reflect-get',profile,plan),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.reflect('reflect-set',profile,plan,{receiver:{data:9},key:'via'}),/no caller receiver or property authority/)
    assert.deepEqual(observed,[])
    const before=requests
    const [out,d,g]=await Promise.all([rpc.reflect('reflect-set',profile,plan),rpc.reflect('descriptor',old.format,old),
      rpc.reflect('reflect-get',getPlan.format,getPlan)])
    assert.equal(requests-before,1)
    assert.deepEqual(copy(d),{result:[false,true,2,9,true,false,true,'function',true],trace:[]})
    assert.deepEqual(copy(g),[[5,9,5],7,5,2,['data'],['data']])
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify(('+reference.toString()+')()))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(out),expected)
    assert.deepEqual(copy(out),[true,true,false,true,false,13,6,2,false,false,11])
    assert.deepEqual(observed,['reflect-set'])
  }finally{globalThis.fetch=saved}
})

test('owned loop control separates break continue and rejection across the same source-site permit',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('loop-control-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('loop-control-wire/linked-module-envelope.mjs')
  const dir='loop-control-wire/lexical-callable-fixtures/loop-control'
  const entry='./entry.mjs',producer='./producer.mjs'
  const sources=path=>Object.fromEntries([entry,producer,'./barrel.mjs','./side.mjs'].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const source=sources(dir),{envelope:plan,manifest}=compile(source,entry),profile=required(plan)
  const producerContinue=readFileSync(resolve(root,dir,'producer-continue.mjs'),'utf8')
  const continued=compile({...source,[producer]:producerContinue},entry)
  assert.match(profile,/\+bounded-loop\+loop-control$/)
  assert.equal(required(continued.envelope),profile)
  const loopSpec=m=>m.sites.find(({kind})=>kind==='factory-create').captureWrite.repeat
  const condition=['less',['read','reply'],['read','argument']]
  assert.deepEqual(loopSpec(manifest),['repeat',3,'i',['break',condition]])
  assert.deepEqual(loopSpec(continued.manifest),['repeat',3,'i',['continue',condition]])
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const specs=new Map([['break',{count:2,reject:0,artifact:plan}],['continue',{count:3,reject:0,artifact:continued.envelope}],
    ['reject',{count:2,reject:2,artifact:continued.envelope}]])
  const options=({count,reject})=>({exportRead,fixtureReplies:[2,1,5].slice(0,count).map((value,index)=>({
    owner:producer,site:1,occurrence:index+1,fulfilled:index+1!==reject,...(index+1!==reject?{value}:{}),
  }))})
  for(const mode of ['break','reject']){
    const spec=specs.get(mode)
    assert.throws(()=>stepper(spec.artifact,{exportRead,fixtureReplies:[...options(spec).fixtureReplies,
      {owner:producer,site:1,occurrence:3,fulfilled:true,value:5}]}),/inactive or stale/)
  }
  const previous=[]
  for(const [path,fixture,values] of [['staged','staged',[4,2]],['guarded','branch-await',[2,5]],['loop','loop',[2,5,1]]]){
    const olderCompiler=await load(path+'-closure-wire/linked-source-manifest.mjs')
    const olderReader=await load(path+'-closure-wire/linked-module-envelope.mjs')
    const artifact=olderCompiler.compileNamespaceSourceMapping(sources(path+'-closure-wire/lexical-callable-fixtures/'+fixture),entry).envelope
    previous.push({path,artifact,profile:olderReader.requiredLinkedEnvelopeCapability(artifact),
      run:()=>olderReader.runLinkedModuleEnvelope(artifact,{exportRead,fixtureReplies:values.map((value,index)=>({
        owner:producer,occurrence:index+1,fulfilled:true,value,...(path==='loop'?{site:1}:{}),
      }))})})
  }
  const modes=[...specs.keys()],live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller branch or replies')
      assert(modes.includes(owner)&&reader===profile&&!live.has(owner),'wrong guarded reader or owner')
      const chosen=specs.get(owner)
      assert.deepEqual(artifact,chosen.artifact,'wrong guarded source artifact')
      const receipt={owner,cursor:0,occurrence:0,site:0}
      live.set(owner,{machine:stepper(chosen.artifact,options(chosen)),receipt})
      return receipt
    }
    advance(owner,receipt,...args){
      assert.equal(args.length,0,'no caller branch or replies')
      const state=live.get(owner)
      assert(state?.receipt,'no active guarded execution')
      assert.deepEqual(receipt,state.receipt,'foreign or stale guarded permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      const awaits=record.after.suspendedAwaits.map(wait=>({...wait,site:record.after.asyncClosureFrames
        .find(frame=>frame.module===wait.owner&&frame.occurrence===wait.occurrence)?.site}))
      state.receipt={owner,cursor:receipt.cursor+1,occurrence:awaits[0]?.occurrence??0,site:awaits[0]?.site??0}
      return {receipt:state.receipt,job:record.job.kind,at:[record.job.occurrence,record.job.site],awaits,
        capture:record.after.capturedParameters[0]?.value,
        control:record.signals.filter(({kind})=>kind==='closure-loop-control').map(({action,before,after})=>[action,before,after]),
        visible:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    old(path,reader,artifact){
      const route=previous.find(candidate=>candidate.path===path)
      assert(route?.profile===reader,'wrong linear reader')
      assert.deepEqual(artifact,route.artifact,'wrong linear artifact')
      return route.run()
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/bounded-loop-control'))
    await assert.rejects(async()=>rpc.open('continue',previous[0].profile,continued.envelope),/wrong guarded reader or owner/)
    await assert.rejects(async()=>rpc.open('continue',profile,plan),/wrong guarded source artifact/)
    await assert.rejects(async()=>rpc.open('continue',profile,continued.envelope,options(specs.get('break'))),/no caller branch or replies/)
    const before=requests
    const all=await Promise.all(modes.map(owner=>rpc.open(owner,profile,specs.get(owner).artifact)).concat(
      previous.map(item=>rpc.old(item.path,item.profile,item.artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(all.splice(3).map(out=>out.output.value),[16,15,18])
    let edges=all.map(receipt=>({receipt})),histories=modes.map(()=>[])
    for(let i=0;i<3;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(edges.map(edge=>edge.awaits),modes.map(()=>[{owner:producer,site:1,occurrence:2}]))
    assert.deepEqual(edges.map(edge=>edge.capture),[7,7,7])
    const secondPermits=edges.map(edge=>edge.receipt)
    const firstPermit=histories[1][0].receipt
    await assert.rejects(async()=>rpc.advance('continue',firstPermit),/foreign or stale guarded permit/)
    await assert.rejects(async()=>rpc.advance('continue',secondPermits[0]),/foreign or stale guarded permit/)
    await assert.rejects(async()=>rpc.advance('continue',{...secondPermits[1],site:2}),/foreign or stale guarded permit/)
    await assert.rejects(async()=>rpc.advance('continue',secondPermits[1],{value:99}),/no caller branch or replies/)
    await assert.rejects(async()=>rpc.result('continue'),/queued jobs/)
    for(let i=0;i<2;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(edges.map(edge=>edge.awaits),[[],[{owner:producer,site:1,occurrence:3}],[]])
    await assert.rejects(async()=>rpc.advance('continue',secondPermits[1]),/foreign or stale guarded permit/)
    await assert.rejects(async()=>rpc.advance('reject',edges[1].receipt),/foreign or stale guarded permit/)
    assert.deepEqual(published,[])
    for(const [i,edge] of edges.entries()){
      let next=edge
      for(let count=0;count<8;count++){
        next=await rpc.advance(next.receipt.owner,next.receipt)
        if(next.done)break
        histories[i].push(next)
      }
      assert.equal(next.done,true)
    }
    const terminals=await Promise.all(modes.map(owner=>rpc.result(owner)))
    assert.deepEqual(terminals.map(out=>out.output?.value),[12,17,undefined])
    assert.equal(terminals[2].status,'FixtureRejection');assert.deepEqual(published,['break','continue'])
    for(const [i,mode] of modes.entries()){
      const sequence=histories[i],trace=[],checkpoints=[]
      assert.deepEqual(sequence.filter(edge=>edge.job==='deliver-namespace-fixture').map(edge=>edge.at),
        [[[1,1],[2,1]],[[1,1],[2,1],[3,1]],[[1,1],[2,1]]][i])
      assert.deepEqual(sequence.flatMap(edge=>edge.control),[
        [['set',3,5],['break',5,5]],[['set',3,5],['continue',5,5],['set',5,10]],[['set',3,5]],
      ][i])
      await assert.rejects(async()=>rpc.advance(mode,sequence.at(-1).receipt),/no active guarded execution/)
      for(const edge of sequence){
        if(edge.job==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,awaits:checkpoints.length,...(i===2?{reason:'fixture'}:{latest:terminals[i].output.value})},native)
      assert.equal(sequence.at(-1).capture,[12,17,7][i])
    }
  }finally{globalThis.fetch=saved}
})

test('owned awaited cleanup retains the pending body cause and can supersede it over wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('closure-finally-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('closure-finally-wire/linked-module-envelope.mjs')
  const dir='closure-finally-wire/lexical-callable-fixtures/finally'
  const entry='./entry.mjs',producer='./producer.mjs'
  const sources=path=>Object.fromEntries([entry,producer,'./barrel.mjs','./side.mjs'].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const {envelope:plan,manifest}=compile(sources(dir),entry),profile=required(plan)
  assert.match(profile,/\+owned-finally$/)
  assert.deepEqual(manifest.sites.find(({kind})=>kind==='factory-create').captureWrite.sites,[[1,'reply'],[2,'cleanup']])
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const options=mode=>({exportRead,fixtureReplies:[1,2].map(site=>{
    const fulfilled=mode!=='both'&&mode!==(site===1?'body':'cleanup')
    return {owner:producer,site,occurrence:site,fulfilled,...(fulfilled?{value:site===1?4:2}:{})}
  })})
  const rejected=options('body').fixtureReplies
  assert.throws(()=>stepper(plan,{exportRead,fixtureReplies:rejected.slice(0,1)}),/missing eligible owner/)
  assert.throws(()=>stepper(plan,{exportRead,fixtureReplies:[rejected[0],{...rejected[1],site:1}]}),/inactive or stale/)
  const oldCompiler=await load('loop-closure-wire/linked-source-manifest.mjs')
  const oldReader=await load('loop-closure-wire/linked-module-envelope.mjs')
  const old=oldCompiler.compileNamespaceSourceMapping(sources('loop-closure-wire/lexical-callable-fixtures/loop'),entry).envelope
  const legacy=oldReader.requiredLinkedEnvelopeCapability(old)
  const modes=['ok','body','cleanup','both'],live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller cleanup policy')
      assert(modes.includes(owner)&&reader===profile&&!live.has(owner),'wrong cleanup reader or owner')
      assert.deepEqual(artifact,plan,'wrong cleanup artifact')
      const receipt={owner,cursor:0,occurrence:0,site:0}
      live.set(owner,{machine:stepper(plan,options(owner)),receipt})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller cleanup state or result')
      const state=live.get(owner)
      assert(state?.receipt,'no owned cleanup continuation')
      assert.deepEqual(receipt,state.receipt,'foreign or stale cleanup permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      const wait=record.after.suspendedAwaits[0],frame=record.after.asyncClosureFrames[0]
      state.receipt={owner,cursor:receipt.cursor+1,occurrence:wait?.occurrence??0,site:wait?frame?.site??0:0}
      return {receipt:state.receipt,job:record.job.kind,at:[record.job.occurrence,record.job.site],
        pending:frame?.bodyCompletion??null,capture:record.after.capturedParameters[0]?.value,
        visible:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    earlier(){return oldReader.runLinkedModuleEnvelope(old,{exportRead,
      fixtureReplies:[2,5,1].map((value,index)=>({owner:producer,site:1,occurrence:index+1,fulfilled:true,value}))})}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-finally-cleanup'))
    await assert.rejects(async()=>rpc.open('ok',legacy,plan),/wrong cleanup reader or owner/)
    await assert.rejects(async()=>rpc.open('ok',profile,old),/wrong cleanup artifact/)
    await assert.rejects(async()=>rpc.open('ok',profile,plan,options('both')),/no caller cleanup policy/)
    const before=requests
    const opened=await Promise.all(modes.map(owner=>rpc.open(owner,profile,plan)).concat(rpc.earlier()))
    assert.equal(requests-before,1);assert.equal(opened.pop().output.value,18)
    let edges=opened.map(receipt=>({receipt})),histories=modes.map(()=>[])
    for(let i=0;i<3;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(edges.map(edge=>[edge.receipt.site,edge.receipt.occurrence,edge.capture]),modes.map(()=>[2,2,7]))
    const causes=[{kind:'normal'},{kind:'fixture-rejection',site:1},{kind:'normal'},{kind:'fixture-rejection',site:1}]
    assert.deepEqual(edges.map(edge=>copy(edge.pending)),causes)
    const pending=edges[1]
    await assert.rejects(async()=>rpc.advance('body',edges[3].receipt),/foreign or stale cleanup permit/)
    await assert.rejects(async()=>rpc.advance('body',histories[1][0].receipt),/foreign or stale cleanup permit/)
    await assert.rejects(async()=>rpc.advance('body',pending.receipt,{kind:'fixture-rejection',site:2}),/no caller cleanup state or result/)
    await assert.rejects(async()=>rpc.result('body'),/queued jobs/)
    assert.deepEqual(published,[])
    for(const [i,edge] of edges.entries()){
      let next=edge
      for(let count=0;count<8;count++){
        next=await rpc.advance(next.receipt.owner,next.receipt)
        if(next.done)break
        histories[i].push(next)
      }
      assert.equal(next.done,true)
    }
    const terminals=await Promise.all(modes.map(owner=>rpc.result(owner)))
    assert.deepEqual(terminals.map(out=>out.output?.value),[16,undefined,undefined,undefined])
    assert.deepEqual(terminals.slice(1).map(out=>out.completion.site),[1,2,2])
    assert.deepEqual(published,['ok'])
    for(const [i,mode] of modes.entries()){
      const sequence=histories[i],trace=[],checkpoints=[]
      const deliveries=sequence.filter(edge=>edge.job==='deliver-namespace-fixture')
      assert.deepEqual(deliveries.map(edge=>edge.at),[[1,1],[2,2]])
      assert.deepEqual(copy(deliveries[1].pending),causes[i])
      assert.equal(sequence.filter(edge=>edge.job==='resume-async-closure-caller').length,1)
      for(const edge of sequence){
        if(edge.job==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,awaits:2,...(i?{reason:terminals[i].completion.site===1?'body':'cleanup'}:{latest:terminals[i].output.value})},native)
      assert.equal(sequence.at(-1).capture,i?7:16)
    }
  }finally{globalThis.fetch=saved}
})

test('registered prototype replacement uses object identity even for equal values over wire',async()=>{
  const {lowerPrototypeChange:lower,runPrototypeChange:run}=await load('prototype-change-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('prototype-change-wire/portable-ts.mjs')
  const descriptor=await load('descriptor-wire/portable-accessor.mjs')
  const getter=await load('reflect-get-wire/portable-accessor.mjs')
    const typed = (value, baseValue) => `
      import type { Shape } from "./types.js";
      export function run(): unknown[] {
        const base: Shape = { p: ${baseValue} }, alt: Shape = { p: 4 }, leaf = Object.create(base) as Shape;
        const before: number = leaf.p;
        const changed = Reflect.setPrototypeOf(leaf, alt);
        const inherited: number = leaf.p;
        leaf.p = ${value};
        let cycle: boolean = false;
        try { Object.setPrototypeOf(alt, leaf); }
        catch (error: unknown) { cycle = error instanceof TypeError; }
        Object.preventExtensions(leaf);
        const same = Object.setPrototypeOf(leaf, alt) === leaf;
        const refused = Reflect.setPrototypeOf(leaf, base);
        return [before, changed, inherited, leaf.p, base.p, alt.p, cycle, same, refused, Object.getPrototypeOf(leaf) === alt];
      }`
    const emit = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export interface Shape { p: number }',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /Reflect\.setPrototypeOf\(leaf, alt\)/)
      assert.doesNotMatch(javascript[entry], /import|Shape| as |: number|: unknown/)
      return javascript[entry]
    }
    const reference = ([value,baseValue]) => {
      const base = { p: baseValue }, alt = { p: 4 }, leaf = Object.create(base)
      const before = leaf.p, changed = Reflect.setPrototypeOf(leaf, alt), inherited = leaf.p
      leaf.p = value
      let cycle = false
      try { Object.setPrototypeOf(alt, leaf) } catch (error) { cycle = error instanceof TypeError }
      Object.preventExtensions(leaf)
      const same = Object.setPrototypeOf(leaf, alt) === leaf
      const refused = Reflect.setPrototypeOf(leaf, base)
      return [before, changed, inherited, leaf.p, base.p, alt.p, cycle, same, refused, Object.getPrototypeOf(leaf) === alt]
    }
  const old=descriptor.lowerDescriptor(`export function run(){
    const o = { get q() { observe('called'); return 0; } };
    Object.defineProperty(o,'p',{value:4,writable:true,configurable:false,enumerable:true});
    let write=false,drop=false;
    try{o.p = 9;}catch(error){write=error instanceof TypeError;}
    const d=Object.getOwnPropertyDescriptor(o,'p'),q=Object.getOwnPropertyDescriptor(o,'q');
    const count=Object.keys(o).length;
    try{delete o.p;}catch(error){drop=error instanceof TypeError;}
    return [write,drop,count,d.value,d.writable,d.configurable,d.enumerable,typeof q.get,Object.hasOwn(o,'p')];
  }`)


  const getPlan=getter.lowerReflectGet(`export function run(){
    const base={data:2,get view(){return this.data;}};
    const mid=Object.create(base);
    mid.data=5;
    const leaf=Object.create(mid);
    const other={data:9};
    const before=[leaf.view,Reflect.get(leaf,'view',other),Reflect.get(leaf,'data',other)];
    leaf.data=7;
    return [before,leaf.view,mid.view,base.view,Object.keys(leaf),Object.keys(mid)];
  }`)

  const inputs=[[0,2],[8,4]]
  const cases=inputs.map(([value,baseValue],i)=>({owner:'prototype-'+i,artifact:lower(emit(typed(value,baseValue)))}))
  const [a,b]=cases,forged={...a.artifact,newPrototype:0}
  assert.throws(()=>run(forged),/Outside/)
  assert.throws(()=>lower(emit(typed(8,4).replace('Reflect.setPrototypeOf(leaf, base)','Reflect.setPrototypeOf(leaf, null)'))),/Outside/)
  const observed=[]
  const registry=createRegisteredArtifacts([...cases.map(({owner,artifact})=>({owner,artifact,profile:artifact.format,run(p){
    const result=run(p)
    assert(result.every(value=>['number','boolean'].includes(typeof value)))
    observed.push(owner)
    return result
  }})),{owner:'descriptor',artifact:old,profile:old.format,run:descriptor.runDescriptor},
    {owner:'reflect-get',artifact:getPlan,profile:getPlan.format,run:getter.runReflectGet}])
  let requests=0
  class Endpoint extends RpcTarget{
    prototypeCase(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller prototype or object handle')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/prototype-change-owned'))
    const profile=a.artifact.format
    await assert.rejects(async()=>rpc.prototypeCase(a.owner,profile,b.artifact),/artifact differs/)
    await assert.rejects(async()=>rpc.prototypeCase(a.owner,profile,forged),/artifact differs/)
    await assert.rejects(async()=>rpc.prototypeCase(a.owner,getPlan.format,getPlan),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.prototypeCase(a.owner,profile,a.artifact,{prototype:{p:4}}),/no caller prototype or object handle/)
    assert.deepEqual(observed,[])
    const before=requests
    const results=await Promise.all(cases.map(({owner,artifact})=>rpc.prototypeCase(owner,profile,artifact))
      .concat(rpc.prototypeCase('descriptor',old.format,old),rpc.prototypeCase('reflect-get',getPlan.format,getPlan)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(results.pop()),[[5,9,5],7,5,2,['data'],['data']])
    assert.deepEqual(copy(results.pop()),{result:[false,true,2,9,true,false,true,'function',true],trace:[]})
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify('+JSON.stringify(inputs)+'.map('+reference.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(results),expected)
    assert.deepEqual(copy(results),[
      [2,true,4,0,2,4,true,true,false,true],
      [4,true,4,8,4,4,true,true,false,true],
    ])
    assert.deepEqual(observed,cases.map(({owner})=>owner))
  }finally{globalThis.fetch=saved}
})

test('owned cleanup preserves or overrides a pending source return over wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('closure-return-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('closure-return-wire/linked-module-envelope.mjs')
  const dir='closure-return-wire/lexical-callable-fixtures/finally-return'
  const entry='./entry.mjs',producer='./producer.mjs'
  const sources=path=>Object.fromEntries([entry,producer,'./barrel.mjs','./side.mjs'].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const original=sources(dir)
  const {envelope:plan,manifest}=compile(original,entry),profile=required(plan)
  assert.match(profile,/\+owned-finally\+pending-return$/)
  const override=compile({...original,[producer]:readFileSync(resolve(root,dir,'producer-override.mjs'),'utf8')},entry)
  assert.equal(required(override.envelope),profile)
  for(const [m,style] of [[manifest,'finally'],[override.manifest,'finally-return']]){
    const mapped=m.sites.find(({kind})=>kind==='factory-create')
    assert.deepEqual(mapped.completion.pending,['return',['add',['read','local'],['read','reply']]])
    assert.equal(mapped.completion.cleanup[0],style)
  }
  const modes=['preserve-ok','preserve-body','preserve-cleanup','override-ok','override-body','override-both']
  const lane=(name)=>{
    const [style,mode]=name.split('-')
    return {style,mode,artifact:style==='preserve'?plan:override.envelope}
  }
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const options=mode=>({exportRead,fixtureReplies:[1,2].map(site=>{
    const fulfilled=mode!=='both'&&mode!==(site===1?'body':'cleanup')
    return {owner:producer,site,occurrence:site,fulfilled,...(fulfilled?{value:site===1?4:2}:{})}
  })})
  assert.throws(()=>stepper(plan,{exportRead,fixtureReplies:options('body').fixtureReplies.slice(0,1)}),/missing eligible owner/)
  assert.throws(()=>compile({...original,[producer]:original[producer].replace('next + cleanup','missing(cleanup)')},entry),/bounded returning cleanup/)
  const oldCompiler=await load('closure-finally-wire/linked-source-manifest.mjs')
  const oldReader=await load('closure-finally-wire/linked-module-envelope.mjs')
  const old=oldCompiler.compileNamespaceSourceMapping(sources('closure-finally-wire/lexical-callable-fixtures/finally'),entry).envelope
  const legacy=oldReader.requiredLinkedEnvelopeCapability(old)
  assert.equal(profile,legacy+'+pending-return')
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller cleanup policy')
      assert(modes.includes(owner)&&reader===profile&&!live.has(owner),'wrong cleanup reader or owner')
      const configured=lane(owner)
      assert.deepEqual(artifact,configured.artifact,'wrong cleanup artifact')
      const receipt={owner,cursor:0,occurrence:0,site:0}
      live.set(owner,{machine:stepper(configured.artifact,options(configured.mode)),receipt})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller cleanup state or result')
      const state=live.get(owner)
      assert(state?.receipt,'no owned cleanup continuation')
      assert.deepEqual(receipt,state.receipt,'foreign or stale cleanup permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      const wait=record.after.suspendedAwaits[0],frame=record.after.asyncClosureFrames[0]
      state.receipt={owner,cursor:receipt.cursor+1,occurrence:wait?.occurrence??0,site:wait?frame?.site??0:0}
      return {receipt:state.receipt,job:record.job.kind,at:[record.job.occurrence,record.job.site],
        pending:frame?.bodyCompletion??null,capture:record.after.capturedParameters[0]?.value,
        port:record.after.cells.find(({id})=>id===exportRead.cell).contents.kind,
        visible:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    earlier(){return oldReader.runLinkedModuleEnvelope(old,{exportRead,
      fixtureReplies:options('ok').fixtureReplies})}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-finally-return'))
    await assert.rejects(async()=>rpc.open('preserve-ok',legacy,plan),/wrong cleanup reader or owner/)
    await assert.rejects(async()=>rpc.open('preserve-ok',profile,override.envelope),/wrong cleanup artifact/)
    await assert.rejects(async()=>rpc.open('preserve-ok',profile,plan,options('both')),/no caller cleanup policy/)
    const before=requests
    const opened=await Promise.all(modes.map(owner=>rpc.open(owner,profile,lane(owner).artifact)).concat(rpc.earlier()))
    assert.equal(requests-before,1);assert.equal(opened.pop().output.value,16)
    let edges=opened.map(receipt=>({receipt})),histories=modes.map(()=>[])
    for(let i=0;i<3;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(edges.map(edge=>[edge.receipt.site,edge.receipt.occurrence,edge.capture,edge.port]),modes.map(()=>[2,2,7,'uninitialized']))
    const causes=modes.map(owner=>options(lane(owner).mode).fixtureReplies[0].fulfilled?
      {kind:'return',value:7}:{kind:'fixture-rejection',site:1})
    assert.deepEqual(edges.map(edge=>copy(edge.pending)),causes)
    const pending=edges[0]
    await assert.rejects(async()=>rpc.advance('preserve-ok',edges[3].receipt),/foreign or stale cleanup permit/)
    await assert.rejects(async()=>rpc.advance('preserve-ok',histories[0][0].receipt),/foreign or stale cleanup permit/)
    await assert.rejects(async()=>rpc.advance('preserve-ok',pending.receipt,{kind:'return',value:19}),/no caller cleanup state or result/)
    await assert.rejects(async()=>rpc.result('preserve-ok'),/queued jobs/)
    assert.deepEqual(published,[])
    for(const [i,edge] of edges.entries()){
      let next=edge
      for(let count=0;count<8;count++){
        next=await rpc.advance(next.receipt.owner,next.receipt)
        if(next.done)break
        histories[i].push(next)
      }
      assert.equal(next.done,true)
    }
    const terminals=await Promise.all(modes.map(owner=>rpc.result(owner)))
    assert.deepEqual(terminals.map(out=>out.output?.value),[7,undefined,undefined,5,5,undefined])
    assert.deepEqual(terminals.map(out=>out.completion?.site),[undefined,1,2,undefined,undefined,2])
    assert.deepEqual(published,['preserve-ok','override-ok','override-body'])
    for(const [i,mode] of modes.entries()){
      const sequence=histories[i],trace=[],checkpoints=[]
      const deliveries=sequence.filter(edge=>edge.job==='deliver-namespace-fixture')
      assert.deepEqual(deliveries.map(edge=>edge.at),[[1,1],[2,2]])
      assert.deepEqual(copy(deliveries[1].pending),causes[i])
      assert.equal(sequence.filter(edge=>edge.job==='resume-async-closure-caller').length,1)
      for(const edge of sequence){
        if(edge.job==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),lane(mode).mode,lane(mode).style],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,awaits:2,...(terminals[i].output?{latest:terminals[i].output.value}:{reason:terminals[i].completion.site===1?'body':'cleanup'})},native)
      assert.equal(sequence.at(-1).capture,7)
    }
  }finally{globalThis.fetch=saved}
})

test('registered Map returns SameValueZero tags and ordered keys without a live iterator',async()=>{
  const {lowerMap:lower,runMap:run}=await load('map-wire/portable-map.mjs')
  const {emitTypeScriptModuleArtifact}=await load('map-wire/portable-ts.mjs')
  const numeric=await load('numeric-wire/portable-numeric.mjs')
    const typed = `
      import type { Key } from "./types.js";
      export function run(): unknown[] {
        const m = new Map<Key, string>();
        m.set(NaN, "first");
        m.set(-0, "zero");
        m.set("0", "string");
        m.set(7, "tail");
        m.set(0, "updated");
        m.set(NaN, "second");
        m.delete("0");
        m.set("0", "reinserted");
        return [m.size, m.get(-0), m.get(NaN), m.has("0"), m.get("missing"), Array.from(m.keys())];
      }`
    const emit = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Key = number | string;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /new Map\(/)
      assert.doesNotMatch(javascript[entry], /import|Map</)
      return javascript[entry]
    }

  const main=lower(emit(typed))
  const retained=lower(emit(typed.replace('m.delete("0");','')))
  assert.equal(main.format,retained.format)
  assert.deepEqual(run(retained)[5],[{kind:'nan'},0,'0',7])
  const forged=structuredClone(main)
  forged.writes[0][1]=['number','invalid']
  assert.throws(()=>run(forged),/Outside/)
  assert.throws(()=>lower(emit(typed.replace('m.set(NaN, "first")','m.set({}, "first")').replace('new Map<Key, string>()','new Map<object | Key, string>()'))),/Outside/)
  assert.throws(()=>lower(emit(typed.replace('new Map<Key, string>()','new Map<Key, string>([["initial", "ignored"]])'))),/Outside/)
  const priorCases=[['zero','-0'],['nan','0/0'],['big','9007199254740993n+4n']].map(([owner,expr])=>({
    owner,artifact:numeric.lowerNumeric('export function run(){return '+expr+';}'),
  }))
  const observed=[]
  const registry=createRegisteredArtifacts([
    {owner:'map',artifact:main,profile:main.format,run(a){const result=run(a);observed.push('map');return result}},
    {owner:'retained',artifact:retained,profile:retained.format,run(a){const result=run(a);observed.push('retained');return result}},
    ...priorCases.map(({owner,artifact})=>({owner,artifact,profile:artifact.format,run:numeric.runNumeric})),
  ])
  const native=remove=>{
    const map=new Map()
    for(const [key,value] of [[NaN,'first'],[-0,'zero'],['0','string'],[7,'tail'],[0,'updated'],[NaN,'second']])map.set(key,value)
    if(remove)map.delete('0')
    map.set('0','reinserted')
    const keys=Array.from(map.keys())
    if(!Object.is(keys[1],0))throw Error('Native stored key should be positive zero')
    const tag=value=>Number.isNaN(value)?{kind:'nan'}:value===undefined?{kind:'undefined'}:value
    return [map.size,map.get(-0),map.get(NaN),map.has('0'),tag(map.get('missing')),keys.map(tag)]
  }
  let requests=0
  class Endpoint extends RpcTarget{
    read(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller Map or iterator authority')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-map-same-value-zero'))
    await assert.rejects(async()=>rpc.read('map',main.format,retained),/artifact differs/)
    await assert.rejects(async()=>rpc.read('map',main.format,forged),/artifact differs/)
    await assert.rejects(async()=>rpc.read('map',priorCases[0].artifact.format,main),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.read('map',main.format,main,{iterator:'caller'}),/no caller Map or iterator authority/)
    assert.deepEqual(observed,[])
    const before=requests
    const all=await Promise.all([rpc.read('map',main.format,main),rpc.read('retained',retained.format,retained),
      ...priorCases.map(({owner,artifact})=>rpc.read(owner,artifact.format,artifact))])
    assert.equal(requests-before,1)
    assert.deepEqual(copy(all.slice(2)),[['number','-0'],['number','NaN'],['bigint','9007199254740997']].map(([type,value])=>({
      kind:'normal',value:{type,value},
    })))
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify([true,false].map('+native.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(all.slice(0,2)),expected)
    assert.deepEqual(copy(all[0]),[4,'updated','second',true,{kind:'undefined'},[{kind:'nan'},0,7,'0']])
    assert.equal(Object.is(all[0][5][1],0),true)
    assert.deepEqual(observed,['map','retained'])
  }finally{globalThis.fetch=saved}
})

test('owned source throw and equal numeric return retain distinct completion origins on wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('closure-throw-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('closure-throw-wire/linked-module-envelope.mjs')
  const dir='closure-throw-wire/lexical-callable-fixtures/finally-throw'
  const entry='./entry.mjs',producer='./producer.mjs'
  const sources=path=>Object.fromEntries([entry,producer,'./barrel.mjs','./side.mjs'].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const original=sources(dir)
  const profiles=new Map(['return','throw','recover','replace'].map(style=>{
    const source=style==='throw'?original:{...original,[producer]:readFileSync(resolve(root,dir,'producer-'+style+'.mjs'),'utf8')}
    const {envelope:artifact,manifest}=compile(source,entry),reader=required(artifact)
    assert.equal(reader.endsWith('+source-throw'),style!=='return')
    assert.equal(manifest.sites.find(({kind})=>kind==='factory-create').completion.pending[0], style==='return'?'return':'throw')
    return [style,{artifact,reader}]
  }))
  const modes=['return-ok','throw-ok','recover-ok','replace-ok','throw-cleanup','throw-body','replace-body']
  const lane=name=>{
    const [style,mode]=name.split('-')
    return {style,mode,...profiles.get(style)}
  }
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const options=mode=>({exportRead,fixtureReplies:[1,2].map(site=>{
    const fulfilled=mode!==(site===1?'body':'cleanup')
    return {owner:producer,site,occurrence:site,fulfilled,...(fulfilled?{value:site===1?4:2}:{})}
  })})
  const oldCompiler=await load('closure-return-wire/linked-source-manifest.mjs')
  const oldReader=await load('closure-return-wire/linked-module-envelope.mjs')
  const old=oldCompiler.compileNamespaceSourceMapping(sources('closure-return-wire/lexical-callable-fixtures/finally-return'),entry).envelope
  assert.equal(oldReader.requiredLinkedEnvelopeCapability(old),profiles.get('return').reader)
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller cleanup policy')
      const configured=lane(owner)
      assert(modes.includes(owner)&&reader===configured.reader&&!live.has(owner),'wrong cleanup reader or owner')
      assert.deepEqual(artifact,configured.artifact,'wrong cleanup artifact')
      const receipt={owner,cursor:0,occurrence:0,site:0}
      live.set(owner,{machine:stepper(configured.artifact,options(configured.mode)),receipt})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller cleanup state or result')
      const state=live.get(owner)
      assert(state?.receipt,'no owned cleanup continuation')
      assert.deepEqual(receipt,state.receipt,'foreign or stale cleanup permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      const wait=record.after.suspendedAwaits[0],frame=record.after.asyncClosureFrames[0]
      state.receipt={owner,cursor:receipt.cursor+1,occurrence:wait?.occurrence??0,site:wait?frame?.site??0:0}
      return {receipt:state.receipt,job:record.job.kind,at:[record.job.occurrence,record.job.site],
        pending:frame?.bodyCompletion??null,capture:record.after.capturedParameters[0]?.value,
        port:record.after.cells.find(({id})=>id===exportRead.cell).contents.kind,
        visible:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    earlier(){return oldReader.runLinkedModuleEnvelope(old,{exportRead,
      fixtureReplies:options('ok').fixtureReplies})}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-finally-source-throw'))
    const ret=profiles.get('return'),thrown=profiles.get('throw')
    await assert.rejects(async()=>rpc.open('return-ok',thrown.reader,ret.artifact),/wrong cleanup reader or owner/)
    await assert.rejects(async()=>rpc.open('throw-ok',thrown.reader,profiles.get('replace').artifact),/wrong cleanup artifact/)
    await assert.rejects(async()=>rpc.open('throw-ok',thrown.reader,thrown.artifact,options('cleanup')),/no caller cleanup policy/)
    const before=requests
    const opened=await Promise.all(modes.map(owner=>{
      const {reader,artifact}=lane(owner)
      return rpc.open(owner,reader,artifact)
    }).concat(rpc.earlier()))
    assert.equal(requests-before,1);assert.equal(opened.pop().output.value,7)
    let edges=opened.map(receipt=>({receipt})),histories=modes.map(()=>[])
    for(let i=0;i<3;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(edges.map(edge=>[edge.receipt.site,edge.receipt.occurrence,edge.capture,edge.port]),modes.map(()=>[2,2,7,'uninitialized']))
    const causes=modes.map(name=>{
      const {style,mode}=lane(name)
      return mode==='body'?{kind:'fixture-rejection',site:1}:style==='return'?{kind:'return',value:7}:
        {kind:'throw',value:7,origin:{kind:'source',site:1}}
    })
    assert.deepEqual(edges.map(edge=>copy(edge.pending)),causes)
    const pending=edges[1]
    await assert.rejects(async()=>rpc.advance('throw-ok',edges[0].receipt),/foreign or stale cleanup permit/)
    await assert.rejects(async()=>rpc.advance('throw-ok',histories[1][0].receipt),/foreign or stale cleanup permit/)
    await assert.rejects(async()=>rpc.advance('throw-ok',pending.receipt,{kind:'return',value:7}),/no caller cleanup state or result/)
    await assert.rejects(async()=>rpc.result('throw-ok'),/queued jobs/)
    assert.deepEqual(published,[])
    for(const [i,edge] of edges.entries()){
      let next=edge
      for(let count=0;count<8;count++){
        next=await rpc.advance(next.receipt.owner,next.receipt)
        if(next.done)break
        histories[i].push(next)
      }
      assert.equal(next.done,true)
    }
    const terminals=await Promise.all(modes.map(owner=>rpc.result(owner)))
    assert.deepEqual(terminals.map(out=>out.status),['ok','SourceThrow','ok','SourceThrow','FixtureRejection','FixtureRejection','SourceThrow'])
    assert.deepEqual(terminals.map(out=>out.output?.value),[7,undefined,5,undefined,undefined,undefined,undefined])
    for(const [i,site,value] of [[1,1,7],[3,2,5],[6,2,5]]){
      assert.deepEqual(copy(terminals[i].completion),{kind:'throw',value,origin:{kind:'source',site}})
    }
    for(const [i,site] of [[4,2],[5,1]]){
      assert.deepEqual(copy(terminals[i].completion),{kind:'fixture-rejection',site})
    }
    assert.deepEqual(published,['return-ok','recover-ok'])
    for(const [i,mode] of modes.entries()){
      const sequence=histories[i],trace=[],checkpoints=[]
      const deliveries=sequence.filter(edge=>edge.job==='deliver-namespace-fixture')
      assert.deepEqual(deliveries.map(edge=>edge.at),[[1,1],[2,2]])
      assert.deepEqual(copy(deliveries[1].pending),causes[i])
      assert.equal(sequence.filter(edge=>edge.job==='resume-async-closure-caller').length,1)
      for(const edge of sequence){
        if(edge.job==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),lane(mode).mode,lane(mode).style],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,awaits:2,...(terminals[i].output?{latest:terminals[i].output.value}:{reason:terminals[i].completion.kind==='throw'?terminals[i].completion.value:terminals[i].completion.site===1?'body':'cleanup'})},native)
      assert.equal(sequence.at(-1).capture,7)
    }
  }finally{globalThis.fetch=saved}
})

test('registered object Map keys project per-run identity labels without granting handles',async()=>{
  const {lowerMap:lower,runMap:run}=await load('map-identity-wire/portable-map.mjs')
  const {emitTypeScriptModuleArtifact}=await load('map-identity-wire/portable-ts.mjs')
  const scalar=await load('map-wire/portable-map.mjs'),numeric=await load('numeric-wire/portable-numeric.mjs')
    const typed = `
      import type { Key } from "./types.js";
      export function run(): unknown[] {
        const m = new Map<Key, string>();
        const a: Key = { n: 4 }, b: Key = { n: 4 }, alias: Key = a;
        m.set(a, "a");
        m.set(b, "b");
        m.set(alias, "update");
        return [m.size, m.get(a), m.get(b), m.get(alias), m.has(alias), Array.from(m.keys())];
      }`
    const emit = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export interface Key { n: number }',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /new Map\(\)/)
      assert.match(javascript[entry], /alias = [ab];/)
      assert.doesNotMatch(javascript[entry], /import|Map<|: Key/)
      return javascript[entry]
    }

  const plan=lower(emit(typed)),alternate=lower(emit(typed.replace('alias: Key = a','alias: Key = b')))
  assert.equal(plan.format,alternate.format);assert.notDeepEqual(plan,alternate)
  const legacy=scalar.lowerMap('export function run(){const m=new Map();m.set(-0,"first");m.set(0,"updated");m.set("0","string");return [m.size,m.get(-0),Array.from(m.keys())];}')
  const tagged=numeric.lowerNumeric('export function run(){return -0;}')
  const invalid=structuredClone(plan)
  invalid.writes[0][1]=['ref',20]
  assert.throws(()=>run(invalid),/Outside/)
  assert.throws(()=>lower(emit(typed.replace('Map<Key, string>','Map<Key, Key | string>').replace('m.set(a, "a")','m.set(a, b)'))),/Outside/)
  const observed=[]
  const registry=createRegisteredArtifacts([
    ...[['left',plan],['right',alternate],['fresh-again',plan]].map(([owner,artifact])=>({
      owner,artifact,profile:artifact.format,run(p){
        const out=run(p)
        assert(out.at(-1).every(label=>Object.keys(label).sort().join(',')==='id,kind'&&label.kind==='object-key'))
        observed.push(owner)
        return out
      },
    })),
    {owner:'scalar',artifact:legacy,profile:legacy.format,run:scalar.runMap},
    {owner:'number',artifact:tagged,profile:tagged.format,run:numeric.runNumeric},
  ])
  const native=chooseB=>{
    const a={n:4},b={n:4},alias=chooseB?b:a,map=new Map()
    map.set(a,'a');map.set(b,'b');map.set(alias,'update')
    return [map.size,map.get(a),map.get(b),map.get(alias),map.has(alias),
      Array.from(map.keys(),key=>({kind:'object-key',id:key===a?0:1}))]
  }
  let requests=0
  class Endpoint extends RpcTarget{
    run(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller Map identity or object handle')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-map-key-identities'))
    await assert.rejects(async()=>rpc.run('left',plan.format,alternate),/artifact differs/)
    await assert.rejects(async()=>rpc.run('left',plan.format,invalid),/artifact differs/)
    await assert.rejects(async()=>rpc.run('scalar',plan.format,plan),/unregistered artifact owner or profile/)
    assert.deepEqual(observed,[])
    const before=requests
    const [left,right,fresh,old,n]=await Promise.all([
      rpc.run('left',plan.format,plan),rpc.run('right',alternate.format,alternate),rpc.run('fresh-again',plan.format,plan),
      rpc.run('scalar',legacy.format,legacy),rpc.run('number',tagged.format,tagged),
    ])
    assert.equal(requests-before,1)
    assert.deepEqual(copy(n),{kind:'normal',value:{type:'number',value:'-0'}})
    assert.deepEqual(copy(old),[2,'updated',[0,'0']])
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify([false,true].map('+native.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual([copy(left),copy(right)],expected)
    assert.deepEqual(copy(left).slice(0,5),[2,'update','b','update',true])
    assert.deepEqual(copy(right).slice(0,5),[2,'a','update','update',true])
    assert.deepEqual(copy(fresh),expected[0])
    const label=copy(fresh).at(-1)[0]
    const injected=structuredClone(plan);injected.writes[0][1]=label
    assert.throws(()=>run(injected),/Outside/)
    await assert.rejects(async()=>rpc.run('left',plan.format,injected),/artifact differs/)
    await assert.rejects(async()=>rpc.run('left',plan.format,plan,label),/no caller Map identity or object handle/)
    assert.deepEqual(observed,['left','right','fresh-again'])
  }finally{globalThis.fetch=saved}
})

test('owned source catch admits its awaiting grant only for caught language completion',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('closure-catch-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('closure-catch-wire/linked-module-envelope.mjs')
  const dir='closure-catch-wire/lexical-callable-fixtures/catch'
  const entry='./entry.mjs',producer='./producer.mjs'
  const sources=path=>Object.fromEntries([entry,producer,'./barrel.mjs','./side.mjs'].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const original=sources(dir)
  const catchThrow=compile(original,entry)
  const catchReturn=compile({...original,[producer]:readFileSync(resolve(root,dir,'producer-return.mjs'),'utf8')},entry)
  const modes=['return','throw','fixture','reject']
  const lane=name=>{
    const {envelope:artifact,manifest}=name==='return'?catchReturn:catchThrow
    return {artifact,manifest,reader:required(artifact)}
  }
  for(const name of ['return','throw']){
    const {manifest,reader}=lane(name)
    assert.match(reader,/\+owned-catch$/)
    assert.deepEqual(manifest.sites.find(({kind})=>kind==='factory-create').completion.handler,
      ['catch-return','error','transform',['add',['read','caught'],['read','reply']]])
  }
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const body=mode=>({owner:producer,site:1,occurrence:1,fulfilled:mode!=='fixture',value:mode==='fixture'?7:4})
  const handler=mode=>({owner:producer,site:2,occurrence:2,fulfilled:mode!=='reject',...(mode==='reject'?{}:{value:2})})
  const options=mode=>({exportRead,fixtureReplies:mode==='return'?[body(mode)]:[body(mode),handler(mode)]})
  assert.throws(()=>stepper(catchReturn.envelope,{exportRead,fixtureReplies:[body('return'),handler('throw')]}),/inactive or stale/)
  assert.throws(()=>stepper(catchThrow.envelope,{exportRead,fixtureReplies:[{...body('throw'),value:'invalid'},handler('throw')]}),/inactive or stale/)
  const previous=[]
  for(const [path,fixture] of [['closure-finally-wire','finally'],['closure-throw-wire','finally-throw']]){
    const oldCompiler=await load(path+'/linked-source-manifest.mjs')
    const oldReader=await load(path+'/linked-module-envelope.mjs')
    const old=oldCompiler.compileNamespaceSourceMapping(sources(path+'/lexical-callable-fixtures/'+fixture),entry).envelope
    previous.push({artifact:old,reader:oldReader.requiredLinkedEnvelopeCapability(old),run:()=>oldReader.runLinkedModuleEnvelope(old,options('throw'))})
  }
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller cleanup policy')
      const configured=lane(owner)
      assert(modes.includes(owner)&&reader===configured.reader&&!live.has(owner),'wrong cleanup reader or owner')
      assert.deepEqual(artifact,configured.artifact,'wrong cleanup artifact')
      const receipt={owner,cursor:0,occurrence:0,site:0}
      live.set(owner,{machine:stepper(configured.artifact,options(owner)),receipt})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller cleanup state or result')
      const state=live.get(owner)
      assert(state?.receipt,'no owned cleanup continuation')
      assert.deepEqual(receipt,state.receipt,'foreign or stale cleanup permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      const wait=record.after.suspendedAwaits[0],frame=record.after.asyncClosureFrames[0]
      state.receipt={owner,cursor:receipt.cursor+1,occurrence:wait?.occurrence??0,site:wait?frame?.site??0:0}
      return {receipt:state.receipt,job:record.job.kind,at:[record.job.occurrence,record.job.site],
        pending:frame?.bodyCompletion??null,capture:record.after.capturedParameters[0]?.value,
        port:record.after.cells.find(({id})=>id===exportRead.cell).contents.kind,
        visible:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    earlier(index){return previous[index].run()}
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-catch-source'))
    const ret=lane('return'),thrown=lane('throw')
    await assert.rejects(async()=>rpc.open('return',previous[0].reader,ret.artifact),/wrong cleanup reader or owner/)
    await assert.rejects(async()=>rpc.open('throw',thrown.reader,ret.artifact),/wrong cleanup artifact/)
    await assert.rejects(async()=>rpc.open('throw',thrown.reader,thrown.artifact,{fixtureReplies:[{...body('throw'),value:'invalid'}]}),/no caller cleanup policy/)
    const before=requests
    const opened=await Promise.all(modes.map(owner=>{
      const {reader,artifact}=lane(owner)
      return rpc.open(owner,reader,artifact)
    }).concat(rpc.earlier(0),rpc.earlier(1)))
    assert.equal(requests-before,1)
    const [priorFinally,priorThrow]=opened.splice(4)
    assert.equal(priorFinally.output.value,16)
    assert.deepEqual(copy(priorThrow.completion),{kind:'throw',value:7,origin:{kind:'source',site:1}})
    let edges=opened.map(receipt=>({receipt})),histories=modes.map(()=>[])
    for(let i=0;i<3;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(edges.map(edge=>[edge.receipt.site,edge.receipt.occurrence,edge.capture,edge.port]),
      [[0,0,7,'uninitialized'],...[1,2,3].map(()=>[2,2,7,'uninitialized'])])
    const sourceThrow={kind:'throw',value:7,origin:{kind:'source',site:1}}
    const causes=[null,sourceThrow,{kind:'fixture-rejection',site:1,value:7},sourceThrow]
    assert.deepEqual(edges.map(edge=>copy(edge.pending)),causes)
    await assert.rejects(async()=>rpc.advance('return',edges[1].receipt),/foreign or stale cleanup permit/)
    await assert.rejects(async()=>rpc.advance('return',{...edges[0].receipt,site:2,occurrence:2}),/foreign or stale cleanup permit/)
    await assert.rejects(async()=>rpc.advance('fixture',edges[2].receipt,{kind:'throw',value:7}),/no caller cleanup state or result/)
    await assert.rejects(async()=>rpc.result('fixture'),/queued jobs/)
    assert.deepEqual(published,[])
    for(const [i,edge] of edges.entries()){
      let next=edge
      for(let count=0;count<8;count++){
        next=await rpc.advance(next.receipt.owner,next.receipt)
        if(next.done)break
        histories[i].push(next)
      }
      assert.equal(next.done,true)
    }
    const terminals=await Promise.all(modes.map(owner=>rpc.result(owner)))
    assert.deepEqual(terminals.map(out=>out.status),['ok','ok','ok','FixtureRejection'])
    assert.deepEqual(terminals.map(out=>out.output?.value),[7,9,9,undefined])
    assert.deepEqual(copy(terminals[3].completion),{kind:'fixture-rejection',site:2})
    assert.deepEqual(published,['return','throw','fixture'])
    for(const [i,mode] of modes.entries()){
      const sequence=histories[i],trace=[],checkpoints=[]
      const deliveries=sequence.filter(edge=>edge.job==='deliver-namespace-fixture')
      assert.deepEqual(deliveries.map(edge=>edge.at),i?[[1,1],[2,2]]:[[1,1]])
      if(i)assert.deepEqual(copy(deliveries[1].pending),causes[i])
      assert.equal(sequence.filter(edge=>edge.job==='resume-async-closure-caller').length,1)
      for(const edge of sequence){
        if(edge.job==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,awaits:checkpoints.length,...(terminals[i].output?{latest:terminals[i].output.value}:{reason:'catch-await'})},native)
      assert.equal(sequence.at(-1).capture,7)
    }
  }finally{globalThis.fetch=saved}
})

test('owned Map iterator pause keeps live queue state and refuses foreign or stale permits',async()=>{
  const {lowerMapIterator:lower,beginMapIterator:begin,finishMapIterator:finish}=await load('map-iterator-wire/portable-map.mjs')
  const {emitTypeScriptModuleArtifact}=await load('map-iterator-wire/portable-ts.mjs')
  const scalar=await load('map-wire/portable-map.mjs'),objects=await load('map-identity-wire/portable-map.mjs')
    const typed = `
      import type { Key } from "./types.js";
      declare function pause(label: "append"): Promise<Key>;
      export async function run(): Promise<unknown[]> {
        const m = new Map<Key, number>();
        m.set("a", 1); m.set("b", 2); m.set("c", 3);
        const it = m.keys();
        const first: Key | undefined = it.next().value;
        const key: Key = await pause("append");
        m.delete("b");
        m.set("b", 4);
        m.set(key, 5);
        return [first, it.next().value, it.next().value, it.next().value, it.next().done];
      }`
    const emit = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Key = string | number;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /const key = await pause\("append"\);/)
      assert.doesNotMatch(javascript[entry], /import|declare|Map<|: Key/)
      return javascript[entry]
    }

  const plan=lower(emit(typed)),changed=lower(emit(typed.replace('m.set(key, 5)','m.set(key, 9)')))
  assert.equal(changed.format,plan.format);assert.notDeepEqual(changed,plan)
  assert.throws(()=>lower(emit(typed.replace('return [first, it.next().value, it.next().value, it.next().value, it.next().done];','return [it];'))),/Outside/)
  const scalarPlan=scalar.lowerMap('export function run(){const m=new Map();m.set(-0,"zero");m.set("0","string");return [m.size,Array.from(m.keys())];}')
  const objectPlan=objects.lowerMap('export function run(){const m=new Map();const a={n:4},b={n:4},alias=a;m.set(a,"a");m.set(b,"b");m.set(alias,"updated");return [m.size,m.get(a),m.get(b),Array.from(m.keys())];}')
  const routes=new Map([['nine',9],['seventeen',17]]),waiting=new Map(),completed=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...fixture){
      assert.equal(fixture.length,0,'no caller Map fixture')
      assert(routes.has(owner)&&reader===plan.format&&!waiting.has(owner),'wrong Map iterator reader or owner')
      assert.deepEqual(artifact,plan,'wrong registered Map iterator artifact')
      const frame=begin(artifact),receipt={owner,reader,...frame.request}
      waiting.set(owner,{frame,receipt})
      return {receipt,first:frame.first,cursor:frame.cursor,keys:frame.entries.map(({key})=>key)}
    }
    resume(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller iterator state or reply')
      const held=waiting.get(owner)
      assert(held?.receipt,'no active owned iterator request')
      assert.deepEqual(receipt,held.receipt,'foreign Map iterator permit')
      const result=finish(plan,held.frame,{id:held.receipt.id,value:routes.get(owner)})
      held.receipt=null
      completed.push(owner)
      return result
    }
    previous(reader){
      if(reader===scalarPlan.format)return scalar.runMap(scalarPlan)
      assert.equal(reader,objectPlan.format)
      return objects.runMap(objectPlan)
    }
  }
  const native=async value=>{
    let release,settled
    const wait=new Promise(resolve=>{release=resolve})
    async function consume(){
      const m=new Map([['a',1],['b',2],['c',3]])
      const it=m.keys(),first=it.next().value,key=await wait
      m.delete('b');m.set('b',4);m.set(key,5)
      return [first,it.next().value,it.next().value,it.next().value,it.next().done]
    }
    const pending=consume().then(result=>{settled=result})
    await Promise.resolve()
    if(settled!==undefined)throw Error('Native iterator finished before its reply')
    release(value)
    await pending
    return settled
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-live-map-iterator'))
    await assert.rejects(async()=>rpc.open('nine',scalarPlan.format,plan),/wrong Map iterator reader or owner/)
    await assert.rejects(async()=>rpc.open('nine',plan.format,changed),/wrong registered Map iterator artifact/)
    await assert.rejects(async()=>rpc.open('nine',plan.format,plan,{id:0,value:9}),/no caller Map fixture/)
    const before=requests
    const [a,b,old,identity]=await Promise.all([rpc.open('nine',plan.format,plan),rpc.open('seventeen',plan.format,plan),
      rpc.previous(scalarPlan.format),rpc.previous(objectPlan.format)])
    assert.equal(requests-before,1)
    assert.deepEqual(copy(old),[2,[0,'0']])
    assert.deepEqual(copy(identity),[2,'updated','b',[{kind:'object-key',id:0},{kind:'object-key',id:1}]])
    for(const start of [a,b]){
      assert.deepEqual(Object.keys(start).sort(),['cursor','first','keys','receipt'])
      assert.deepEqual(copy([start.first,start.cursor,start.keys]),['a',1,['a','b','c']])
      assert.deepEqual(copy([start.receipt.id,start.receipt.label]),[0,'append'])
    }
    const checkpoint=waiting.get('nine').frame
    assert.throws(()=>finish(plan,{...checkpoint,cursor:0},{id:0,value:9}),/Outside/)
    assert.throws(()=>finish(plan,checkpoint,{id:1,value:9}),/Outside/)
    assert.throws(()=>finish(changed,checkpoint,{id:0,value:9}),/Outside/)
    await assert.rejects(async()=>rpc.resume('nine',b.receipt),/foreign Map iterator permit/)
    await assert.rejects(async()=>rpc.resume('nine',{...a.receipt,id:1}),/foreign Map iterator permit/)
    await assert.rejects(async()=>rpc.resume('nine',a.receipt,{cursor:0,value:17}),/no caller iterator state or reply/)
    assert.deepEqual(completed,[])
    const [nine,seventeen]=await Promise.all([rpc.resume('nine',a.receipt),rpc.resume('seventeen',b.receipt)])
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify(await Promise.all([9,17].map('+native.toString()+'))))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy([nine,seventeen]),expected)
    assert.deepEqual(copy([nine,seventeen]),[['a','c','b',9,true],['a','c','b',17,true]])
    await assert.rejects(async()=>rpc.resume('nine',a.receipt),/no active owned iterator request/)
    assert.deepEqual(completed,['nine','seventeen'])
  }finally{globalThis.fetch=saved}
})

test('owned catch and finally share stable cleanup site without confusing runtime ordinals',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('closure-catch-finally-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('closure-catch-finally-wire/linked-module-envelope.mjs')
  const dir='closure-catch-finally-wire/lexical-callable-fixtures/catch-finally'
  const entry='./entry.mjs',producer='./producer.mjs'
  const sources=path=>Object.fromEntries([entry,producer,'./barrel.mjs','./side.mjs'].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const original=sources(dir),modes=['return','throw','fixture','catch-reject','cleanup-reject','override']
  const cases=new Map(modes.map(mode=>{
    const source=['return','override'].includes(mode)?{...original,[producer]:readFileSync(resolve(root,dir,'producer-'+mode+'.mjs'),'utf8')}:original
    const {envelope:artifact,manifest}=compile(source,entry),reader=required(artifact)
    assert.match(reader,/\+owned-catch\+owned-finally-join$/)
    assert.deepEqual(manifest.sites.find(site=>site.kind==='factory-create').completion.sites,[[1,'reply'],[2,'transform'],[3,'cleanup']])
    return [mode,{artifact,reader}]
  }))
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const fixtures=name=>(name==='return'?[1,3]:[1,2,3]).map((site,index)=>{
    const fulfilled=!(name==='fixture'&&site===1||['catch-reject','override'].includes(name)&&site===2||name==='cleanup-reject'&&site===3)
    return {owner:producer,site,occurrence:index+1,fulfilled,...(fulfilled?{value:[4,2,5][site-1]}:site===1?{value:7}:{})}
  })
  const legacy=[]
  for(const [path,fixture] of [['closure-finally-wire','finally'],['closure-catch-wire','catch']]){
    const compiler=await load(path+'/linked-source-manifest.mjs'),runner=await load(path+'/linked-module-envelope.mjs')
    const artifact=compiler.compileNamespaceSourceMapping(sources(path+'/lexical-callable-fixtures/'+fixture),entry).envelope
    legacy.push({artifact,reader:runner.requiredLinkedEnvelopeCapability(artifact),run:()=>runner.runLinkedModuleEnvelope(artifact,{
      exportRead,fixtureReplies:fixtures('throw').slice(0,2),
    })})
  }
  const oldSchedule=fixtures('return')
  assert.throws(()=>stepper(cases.get('return').artifact,{exportRead,
    fixtureReplies:[oldSchedule[0],{...oldSchedule[1],site:2}]}),/inactive or stale/)
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      const route=cases.get(owner)
      assert.equal(extra.length,0,'no caller schedule or completion authority')
      assert(route?.reader===reader&&!live.has(owner),'wrong catch finally reader or owner')
      assert.deepEqual(artifact,route.artifact,'wrong catch finally artifact')
      const receipt={owner,cursor:0,occurrence:0,site:0}
      live.set(owner,{machine:stepper(artifact,{exportRead,fixtureReplies:fixtures(owner)}),receipt})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller schedule or completion authority')
      const state=live.get(owner)
      assert(state?.receipt,'no live catch finally permit')
      assert.deepEqual(receipt,state.receipt,'foreign or stale catch finally permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      const wait=record.after.suspendedAwaits[0],frame=record.after.asyncClosureFrames[0]
      state.receipt={owner,cursor:receipt.cursor+1,occurrence:wait?.occurrence??0,site:wait?frame?.site??0:0}
      return {receipt:state.receipt,job:record.job.kind,at:record.job.kind==='deliver-namespace-fixture'?[record.job.occurrence,record.job.site]:null,
        port:record.after.cells.find(({id})=>id===exportRead.cell).contents.kind,
        writes:record.signals.filter(({kind})=>kind==='write-async-closure-result').length,
        cleanup:record.signals.some(({kind})=>kind==='enter-closure-finally'),
        visible:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    old(index,reader,artifact){
      const route=legacy[index]
      assert.equal(reader,route.reader)
      assert.deepEqual(artifact,route.artifact)
      return route.run()
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-catch-finally-join'))
    const ret=cases.get('return'),thrown=cases.get('throw')
    await assert.rejects(async()=>rpc.open('return',legacy[1].reader,ret.artifact),/wrong catch finally reader or owner/)
    await assert.rejects(async()=>rpc.open('throw',thrown.reader,cases.get('override').artifact),/wrong catch finally artifact/)
    await assert.rejects(async()=>rpc.open('return',ret.reader,ret.artifact,{fixtures:oldSchedule}),/no caller schedule or completion authority/)
    const before=requests
    const open=await Promise.all(modes.map(owner=>rpc.open(owner,cases.get(owner).reader,cases.get(owner).artifact))
      .concat(legacy.map(({reader,artifact},i)=>rpc.old(i,reader,artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(open.splice(6).map(result=>result.output.value),[16,9])
    let edges=open.map(receipt=>({receipt})),histories=modes.map(()=>[])
    const tick=async(indices)=>{
      await Promise.all(indices.map(async i=>{
        edges[i]=await rpc.advance(modes[i],edges[i].receipt)
        if(!edges[i].done)histories[i].push(edges[i])
      }))
    }
    for(let n=0;n<3;n++)await tick([0,1,2,3,4,5])
    const [skip,take]=edges
    assert.deepEqual([skip.receipt.occurrence,skip.receipt.site,skip.cleanup],[2,3,true])
    assert.deepEqual([take.receipt.occurrence,take.receipt.site,take.cleanup],[2,2,false])
    await assert.rejects(async()=>rpc.advance('return',take.receipt),/foreign or stale catch finally permit/)
    await assert.rejects(async()=>rpc.advance('return',{...skip.receipt,site:2}),/foreign or stale catch finally permit/)
    await assert.rejects(async()=>rpc.advance('return',skip.receipt,{kind:'return',value:100}),/no caller schedule or completion authority/)
    for(let n=0;n<2;n++)await tick([1,2,3,4,5])
    for(const [i,edge] of edges.entries()){
      assert(edge.cleanup)
      assert.deepEqual([edge.receipt.site,edge.receipt.occurrence,edge.port],[3,i?3:2,'uninitialized'])
      assert(histories[i].every(step=>step.writes===0))
      await assert.rejects(async()=>rpc.result(modes[i]),/queued jobs/)
    }
    assert.deepEqual(published,[])
    for(let n=0;n<8&&edges.some(edge=>!edge.done);n++)await tick(edges.flatMap((edge,i)=>edge.done?[]:[i]))
    assert(edges.every(edge=>edge.done))
    const terminals=await Promise.all(modes.map(owner=>rpc.result(owner)))
    assert.deepEqual(terminals.map(out=>out.output?.value),[7,9,9,undefined,undefined,8])
    assert.deepEqual(terminals.map(out=>out.completion?.site),[undefined,undefined,undefined,2,3,undefined])
    assert.deepEqual(published,['return','throw','fixture','override'])
    for(const [i,mode] of modes.entries()){
      const trace=[],checkpoints=[],history=histories[i],result=terminals[i]
      assert.deepEqual(history.filter(edge=>edge.at).map(edge=>edge.at),fixtures(mode).map(({site,occurrence})=>[occurrence,site]))
      for(const edge of history){
        if(edge.at)checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,awaits:checkpoints.length,...(result.output?{latest:result.output.value}:
        {reason:result.completion.site===3?'cleanup-await':'catch-await'})},native)
    }
  }finally{globalThis.fetch=saved}
})

test('registered overlapping byte views project bytes and out-of-bounds tag without buffer authority',async()=>{
  const {lowerByteView:lower,runByteView:run}=await load('byte-view-wire/portable-byte-view.mjs')
  const {emitTypeScriptModuleArtifact}=await load('byte-view-wire/portable-ts.mjs')
  const numeric=await load('numeric-wire/portable-numeric.mjs')
    const typed = value => `
      import type { Reading } from "./types.js";
      export function run(): Reading[] {
        const buffer: ArrayBuffer = new ArrayBuffer(4),
          whole: Uint8Array<ArrayBuffer> = new Uint8Array(buffer),
          sub: Uint8Array<ArrayBuffer> = new Uint8Array(buffer, 1, 2);
        whole[1] = ${value};
        sub[1] = -1;
        sub[2] = 13;
        return [whole[1], whole[2], whole[3], sub[0], sub[1], sub[2], sub.byteOffset, sub.length];
      }`
    const emit = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Reading = number | undefined;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /const buffer = new ArrayBuffer\(4\), whole = new Uint8Array\(buffer\), sub = new Uint8Array\(buffer, \d+, 2\)/)
      assert.doesNotMatch(javascript[entry], /import|Reading|Uint8Array</)
      return javascript[entry]
    }

  const cases=[257,-257].map(value=>({owner:'view-'+value,artifact:lower(emit(typed(value)))}))
  const [a,b]=cases,malformed=structuredClone(a.artifact)
  malformed.writes[0][0]=-1
  assert.throws(()=>run(malformed),/Outside/)
  assert.throws(()=>lower(emit(typed(257).replace('buffer, 1, 2','buffer, 3, 2'))),/Outside/)
  const prior=[['negative-zero','-0'],['bigint','9007199254740993n+4n']].map(([owner,expr])=>({
    owner,artifact:numeric.lowerNumeric('export function run(){return '+expr+';}'),
  }))
  const observed=[]
  const registry=createRegisteredArtifacts([...cases.map(({owner,artifact})=>({owner,artifact,profile:artifact.format,run(p){
    const output=run(p)
    assert(output.bytes.every(value=>Number.isInteger(value)&&value>=0&&value<=255))
    assert(output.result.every(value=>typeof value==='number'||value?.kind==='undefined'))
    observed.push(owner)
    return output
  }})),...prior.map(({owner,artifact})=>({owner,artifact,profile:artifact.format,run:numeric.runNumeric}))])
  const native=value=>{
    const buffer=new ArrayBuffer(4),whole=new Uint8Array(buffer),sub=new Uint8Array(buffer,1,2)
    whole[1]=value;sub[1]=-1;sub[2]=13
    return {bytes:Array.from(whole),result:[whole[1],whole[2],whole[3],sub[0],sub[1],
      sub[2]===undefined?{kind:'undefined'}:sub[2],sub.byteOffset,sub.length]}
  }
  let requests=0
  class Endpoint extends RpcTarget{
    read(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller buffer or view')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-byte-view-overlap'))
    await assert.rejects(async()=>rpc.read(a.owner,a.artifact.format,b.artifact),/artifact differs/)
    await assert.rejects(async()=>rpc.read(a.owner,a.artifact.format,malformed),/artifact differs/)
    await assert.rejects(async()=>rpc.read(a.owner,prior[0].artifact.format,a.artifact),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.read(a.owner,a.artifact.format,a.artifact,{bytes:[1,1],offset:0}),/no caller buffer or view/)
    assert.deepEqual(observed,[])
    const before=requests
    const results=await Promise.all([...cases,...prior].map(({owner,artifact})=>rpc.read(owner,artifact.format,artifact)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(results.splice(2)),[{kind:'normal',value:{type:'number',value:'-0'}},
      {kind:'normal',value:{type:'bigint',value:'9007199254740997'}}])
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify([257,-257].map('+native.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(results),expected)
    assert.deepEqual(copy(results),[1,255].map(first=>({bytes:[0,first,255,0],
      result:[first,255,0,first,255,{kind:'undefined'},1,2]})))
    assert.deepEqual(observed,cases.map(({owner})=>owner))
  }finally{globalThis.fetch=saved}
})

test('owned nested handler stack unwinds inner cleanup before the separate outer catch grant',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('closure-nested-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required,replayLinkedModulePrefix:replay,linkedReplayWitnessFormat}=await load('closure-nested-wire/linked-module-envelope.mjs')
  const dir='closure-nested-wire/lexical-callable-fixtures/nested'
  const entry='./entry.mjs',producer='./producer.mjs'
  const sources=path=>Object.fromEntries([entry,producer,'./barrel.mjs','./side.mjs'].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const original=sources(dir),modes=['return','throw','body-reject','cleanup-reject','override','catch-reject']
  const cases=new Map(modes.map(mode=>{
    const source=['return','override'].includes(mode)?{...original,[producer]:readFileSync(resolve(root,dir,'producer-'+mode+'.mjs'),'utf8')}:original
    const {envelope:artifact,manifest}=compile(source,entry),reader=required(artifact)
    assert.match(reader,/\+owned-catch\+nested-handlers$/)
    assert.deepEqual(manifest.sites.find(site=>site.kind==='factory-create').completion.sites,[[1,'reply'],[2,'cleanup'],[3,'recovery']])
    return [mode,{artifact,reader}]
  }))
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const fixtures=name=>(['return','override'].includes(name)?[1,2]:[1,2,3]).map((site,index)=>{
    const fulfilled=!(name==='body-reject'&&site===1||name==='cleanup-reject'&&site===2||name==='catch-reject'&&site===3)
    return {owner:producer,site,occurrence:index+1,fulfilled,...(fulfilled?{value:[4,5,2][site-1]}:
      site===1?{value:13}:site===2?{value:11}:{})}
  })
  const baselineCompiler=await load('closure-catch-finally-wire/linked-source-manifest.mjs')
  const baselineRunner=await load('closure-catch-finally-wire/linked-module-envelope.mjs')
  const baselineDir='closure-catch-finally-wire/lexical-callable-fixtures/catch-finally'
  const baseSources=sources(baselineDir)
  const baseline=baselineCompiler.compileNamespaceSourceMapping({...baseSources,[producer]:
    readFileSync(resolve(root,baselineDir,'producer-return.mjs'),'utf8')},entry).envelope
  const legacy=baselineRunner.requiredLinkedEnvelopeCapability(baseline)
  const oldSchedule=fixtures('return')
  assert.throws(()=>stepper(cases.get('return').artifact,{exportRead,
    fixtureReplies:[oldSchedule[0],{...oldSchedule[1],site:3}]}),/inactive or stale/)
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      const route=cases.get(owner)
      assert.equal(extra.length,0,'no caller schedule or completion authority')
      assert(route?.reader===reader&&!live.has(owner),'wrong catch finally reader or owner')
      assert.deepEqual(artifact,route.artifact,'wrong catch finally artifact')
      const receipt={owner,cursor:0,occurrence:0,site:0}
      const options={exportRead,fixtureReplies:fixtures(owner)}
      live.set(owner,{machine:stepper(artifact,options),receipt,options,artifact,prefix:[]})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller schedule or completion authority')
      const state=live.get(owner)
      assert(state?.receipt,'no live catch finally permit')
      assert.deepEqual(receipt,state.receipt,'foreign or stale catch finally permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      state.prefix.push(record)
      const wait=record.after.suspendedAwaits[0],frame=record.after.asyncClosureFrames[0]
      state.receipt={owner,cursor:receipt.cursor+1,occurrence:wait?.occurrence??0,site:wait?frame?.site??0:0}
      return {receipt:state.receipt,job:record.job.kind,at:record.job.kind==='deliver-namespace-fixture'?[record.job.occurrence,record.job.site]:null,
        port:record.after.cells.find(({id})=>id===exportRead.cell).contents.kind,
        writes:record.signals.filter(({kind})=>kind==='write-async-closure-result').length,
        handlers:frame?.handlers??[],caught:record.signals.find(({kind})=>kind==='enter-closure-catch')?.caught??null,
        visible:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    audit(owner,...extra){
      assert.equal(extra.length,0,'no caller replay witness')
      const state=live.get(owner)
      assert.equal(state.prefix.length,3,'wrong nested audit frontier')
      const {next}=replay(state.artifact,{format:linkedReplayWitnessFormat,envelope:state.artifact,prefix:state.prefix},state.options)
      return {kind:next.job.kind,site:next.job.site,occurrence:next.job.occurrence}
    }
    old(reader,artifact){
      assert.equal(reader,legacy);assert.deepEqual(artifact,baseline)
      return baselineRunner.runLinkedModuleEnvelope(baseline,{exportRead,fixtureReplies:[
        {owner:producer,site:1,occurrence:1,fulfilled:true,value:4},
        {owner:producer,site:3,occurrence:2,fulfilled:true,value:5},
      ]})
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-nested-handler-stack'))
    const ret=cases.get('return'),thrown=cases.get('throw')
    await assert.rejects(async()=>rpc.open('return',legacy,ret.artifact),/wrong catch finally reader or owner/)
    await assert.rejects(async()=>rpc.open('throw',thrown.reader,cases.get('override').artifact),/wrong catch finally artifact/)
    await assert.rejects(async()=>rpc.open('return',ret.reader,ret.artifact,{fixtures:oldSchedule}),/no caller schedule or completion authority/)
    const before=requests
    const open=await Promise.all(modes.map(owner=>rpc.open(owner,cases.get(owner).reader,cases.get(owner).artifact))
      .concat(rpc.old(legacy,baseline)))
    assert.equal(requests-before,1)
    assert.equal(open.pop().output.value,7)
    let edges=open.map(receipt=>({receipt})),histories=modes.map(()=>[])
    const tick=async(indices)=>{
      await Promise.all(indices.map(async i=>{
        edges[i]=await rpc.advance(modes[i],edges[i].receipt)
        if(!edges[i].done)histories[i].push(edges[i])
      }))
    }
    for(let n=0;n<3;n++)await tick([0,1,2,3,4,5])
    assert(histories.every(history=>JSON.stringify(history[0].handlers)===JSON.stringify(['outer-catch','inner-finally'])))
    for(const edge of edges)assert.deepEqual([edge.handlers,edge.receipt.site,edge.receipt.occurrence,edge.port],
      [['outer-catch'],2,2,'uninitialized'])
    const inner=edges[1].receipt
    const witness=await rpc.audit('throw')
    assert.deepEqual(copy(witness),{kind:'deliver-namespace-fixture',site:2,occurrence:2})
    await assert.rejects(async()=>rpc.advance('throw',witness),/foreign or stale catch finally permit/)
    await assert.rejects(async()=>rpc.audit('throw',{handlers:['inner-finally','outer-catch']}),/no caller replay witness/)
    await assert.rejects(async()=>rpc.advance('throw',inner,{kind:'return',value:100}),/no caller schedule or completion authority/)
    for(let n=0;n<2;n++)await tick([0,1,2,3,4,5])
    const origin={kind:'throw',value:7,origin:{kind:'source',site:1}}
    const catches=[null,origin,{kind:'fixture-rejection',site:1,value:13},{kind:'fixture-rejection',site:2,value:11},null,origin]
    for(const [i,edge] of edges.entries()){
      const caught=Boolean(catches[i])
      assert.deepEqual(copy(edge.caught),catches[i])
      assert.equal(edge.receipt.site,caught?3:0)
      assert.equal(edge.receipt.occurrence,caught?3:0)
      if(caught)assert.deepEqual(edge.handlers,[])
      assert.equal(edge.port,'uninitialized')
      assert(histories[i].every(step=>step.writes===0))
      await assert.rejects(async()=>rpc.result(modes[i]),/queued jobs/)
    }
    await assert.rejects(async()=>rpc.advance('throw',inner),/foreign or stale catch finally permit/)
    await assert.rejects(async()=>rpc.advance('return',edges[1].receipt),/foreign or stale catch finally permit/)
    assert.deepEqual(published,[])
    for(let n=0;n<8&&edges.some(edge=>!edge.done);n++)await tick(edges.flatMap((edge,i)=>edge.done?[]:[i]))
    assert(edges.every(edge=>edge.done))
    const terminals=await Promise.all(modes.map(owner=>rpc.result(owner)))
    assert.deepEqual(terminals.map(out=>out.output?.value),[7,9,15,13,8,undefined])
    assert.deepEqual(terminals.map(out=>out.completion?.site),[undefined,undefined,undefined,undefined,undefined,3])
    assert.deepEqual(published,['return','throw','body-reject','cleanup-reject','override'])
    await assert.rejects(async()=>rpc.advance('return',histories[0].at(-1).receipt),/no live catch finally permit/)
    for(const [i,mode] of modes.entries()){
      const trace=[],checkpoints=[],history=histories[i],result=terminals[i]
      assert.deepEqual(history.filter(edge=>edge.at).map(edge=>edge.at),fixtures(mode).map(({site,occurrence})=>[occurrence,site]))
      for(const edge of history){
        if(edge.at)checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,awaits:checkpoints.length,...(result.output?{latest:result.output.value}:
        {reason:'outer-await'})},native)
    }
  }finally{globalThis.fetch=saved}
})

test('owned DataView projects endian operations and checked bounds without buffer transfer',async()=>{
  const {lowerDataView:lower,runDataView:run}=await load('data-view-wire/portable-byte-view.mjs')
  const {emitTypeScriptModuleArtifact}=await load('data-view-wire/portable-ts.mjs')
  const uint8=await load('byte-view-wire/portable-byte-view.mjs')
    const typed = (endian, offset) => `
      import type { Reading } from "./types.js";
      export function run(): Reading[] {
        const buffer: ArrayBuffer = new ArrayBuffer(5),
          whole: Uint8Array<ArrayBuffer> = new Uint8Array(buffer),
          view: DataView<ArrayBuffer> = new DataView(buffer, 1, 3);
        view.setUint16(0, 4660, ${endian});
        const little: number = view.getUint16(0, true), big: number = view.getUint16(0, false);
        let readFailed: boolean = false, writeFailed: boolean = false;
        try { view.getUint16(${offset}, false); }
        catch (error: unknown) { readFailed = error instanceof RangeError; }
        try { view.setUint16(${offset}, 999, false); }
        catch (error: unknown) { writeFailed = error instanceof RangeError; }
        return [little, big, whole[1], whole[2], whole[5], readFailed, writeFailed, view.byteOffset, view.byteLength];
      }`
    const emit = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Reading = number | boolean | undefined;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /new DataView\(buffer, 1, 3\)/)
      assert.doesNotMatch(javascript[entry], /import|Reading|DataView<|Uint8Array<|: unknown/)
      return javascript[entry]
    }

  const u8=uint8.lowerByteView(`export function run(){
    const buffer=new ArrayBuffer(4),whole=new Uint8Array(buffer),sub=new Uint8Array(buffer,1,2);
    whole[1]=257;sub[1]=-1;sub[2]=13;
    return [whole[1],whole[2],whole[3],sub[0],sub[1],sub[2],sub.byteOffset,sub.length];
  }`)
  const cases=[[true,2],[false,2],[true,1]].map(([little,offset],i)=>({owner:'data-'+i,artifact:lower(emit(typed(little,offset)))}))
  const [a,b]=cases,bad={...a.artifact,write:[0,10,1]}
  assert.throws(()=>run(bad),/Outside/)
  assert.throws(()=>lower(emit(typed(true,2)).replace('const little =','buffer.transfer(); const little =')),/Outside/)
  const observed=[]
  const registry=createRegisteredArtifacts([...cases.map(({owner,artifact})=>({owner,artifact,profile:artifact.format,run(p){
    const out=run(p)
    assert(out.bytes.every(value=>Number.isInteger(value)&&value>=0&&value<=255))
    assert(out.result.every(value=>['number','boolean'].includes(typeof value)||value?.kind==='undefined'))
    observed.push(owner)
    return out
  }})),{owner:'uint8',artifact:u8,profile:u8.format,run:uint8.runByteView}])
  const native=([littleEndian,offset])=>{
    const buffer=new ArrayBuffer(5),whole=new Uint8Array(buffer),view=new DataView(buffer,1,3)
    view.setUint16(0,4660,littleEndian)
    const little=view.getUint16(0,true),big=view.getUint16(0,false)
    let readFailed=false,writeFailed=false
    try{view.getUint16(offset,false)}catch(error){readFailed=error instanceof RangeError}
    try{view.setUint16(offset,999,false)}catch(error){writeFailed=error instanceof RangeError}
    return {bytes:Array.from(whole),result:[little,big,whole[1],whole[2],whole[5]===undefined?{kind:'undefined'}:whole[5],
      readFailed,writeFailed,view.byteOffset,view.byteLength]}
  }
  let requests=0
  class Endpoint extends RpcTarget{
    bytes(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller buffer, view or transfer authority')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-data-view-endian'))
    await assert.rejects(async()=>rpc.bytes(a.owner,a.artifact.format,b.artifact),/artifact differs/)
    await assert.rejects(async()=>rpc.bytes(a.owner,a.artifact.format,bad),/artifact differs/)
    await assert.rejects(async()=>rpc.bytes(a.owner,u8.format,u8),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.bytes(a.owner,a.artifact.format,a.artifact,{buffer:[0,0,0,0,0],transfer:true}),/no caller buffer, view or transfer authority/)
    assert.deepEqual(observed,[])
    const before=requests
    const all=await Promise.all([...cases,{owner:'uint8',artifact:u8}].map(({owner,artifact})=>rpc.bytes(owner,artifact.format,artifact)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(all.pop()),{bytes:[0,1,255,0],result:[1,255,0,1,255,{kind:'undefined'},1,2]})
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify([[true,2],[false,2],[true,1]].map('+native.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(all),expected)
    assert.deepEqual(copy(all).map(out=>[out.bytes,out.result.slice(0,2),out.result.slice(5,7)]),[
      [[0,52,18,0,0],[4660,13330],[true,true]],
      [[0,18,52,0,0],[13330,4660],[true,true]],
      [[0,52,3,231,0],[4660,13330],[false,false]],
    ])
    assert.deepEqual(observed,cases.map(({owner})=>owner))
  }finally{globalThis.fetch=saved}
})

test('shared owned handler stack unwinds two finally sites before publication on wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('closure-stacked-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required,replayLinkedModulePrefix:replay,linkedReplayWitnessFormat}=await load('closure-stacked-wire/linked-module-envelope.mjs')
  const dir='closure-stacked-wire/lexical-callable-fixtures/nested-finally'
  const entry='./entry.mjs',producer='./producer.mjs'
  const sources=path=>Object.fromEntries([entry,producer,'./barrel.mjs','./side.mjs'].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const original=sources(dir),modes=['throw','inner-reject','outer-reject','both','return']
  const cases=new Map(modes.map(mode=>{
    const source=mode==='return'?{...original,[producer]:readFileSync(resolve(root,dir,'producer-'+mode+'.mjs'),'utf8')}:original
    const {envelope:artifact,manifest}=compile(source,entry),reader=required(artifact)
    assert.match(reader,/\+nested-handlers\+outer-finally$/)
    assert.deepEqual(manifest.sites.find(site=>site.kind==='factory-create').completion.sites,[[1,'reply'],[2,'inner'],[3,'outer']])
    return [mode,{artifact,reader}]
  }))
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const fixtures=name=>[1,2,3].map(site=>{
    const fulfilled=!(['inner-reject','both'].includes(name)&&site===2||['outer-reject','both'].includes(name)&&site===3)
    return {owner:producer,site,occurrence:site,fulfilled,value:fulfilled?[4,5,2][site-1]:site===2?11:13}
  })
  const earlierDir='closure-nested-wire/lexical-callable-fixtures/nested'
  const earlierCompiler=await load('closure-nested-wire/linked-source-manifest.mjs')
  const earlierRunner=await load('closure-nested-wire/linked-module-envelope.mjs')
  const registrations=[
    {artifact:compile(sources(earlierDir),entry).envelope,runner:{requiredLinkedEnvelopeCapability:required,
      runLinkedModuleEnvelope:(plan,options)=>{const session=stepper(plan,options);while(session.step()){}return session.result()}}},
    {artifact:earlierCompiler.compileNamespaceSourceMapping(sources(earlierDir),entry).envelope,runner:earlierRunner},
  ]
  assert.throws(()=>stepper(cases.get('throw').artifact,{exportRead,fixtureReplies:fixtures('throw').map((item,i)=>
    i===1?{...item,site:3}:item)}),/inactive or stale/)
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      const route=cases.get(owner)
      assert.equal(extra.length,0,'no caller schedule or completion authority')
      assert(route?.reader===reader&&!live.has(owner),'wrong catch finally reader or owner')
      assert.deepEqual(artifact,route.artifact,'wrong catch finally artifact')
      const receipt={owner,cursor:0,occurrence:0,site:0}
      const options={exportRead,fixtureReplies:fixtures(owner)}
      live.set(owner,{machine:stepper(artifact,options),receipt,options,artifact,prefix:[]})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller schedule or completion authority')
      const state=live.get(owner)
      assert(state?.receipt,'no live catch finally permit')
      assert.deepEqual(receipt,state.receipt,'foreign or stale catch finally permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      state.prefix.push(record)
      const wait=record.after.suspendedAwaits[0],frame=record.after.asyncClosureFrames[0]
      state.receipt={owner,cursor:receipt.cursor+1,occurrence:wait?.occurrence??0,site:wait?frame?.site??0:0}
      return {receipt:state.receipt,job:record.job.kind,at:record.job.kind==='deliver-namespace-fixture'?[record.job.occurrence,record.job.site]:null,
        port:record.after.cells.find(({id})=>id===exportRead.cell).contents.kind,
        writes:record.signals.filter(({kind})=>kind==='write-async-closure-result').length,
        handlers:frame?.handlers??[],pending:frame?.bodyCompletion??null,
        visible:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    audit(owner,...extra){
      assert.equal(extra.length,0,'no caller replay witness')
      const state=live.get(owner)
      assert.equal(state.prefix.length,5,'wrong nested audit frontier')
      const {next}=replay(state.artifact,{format:linkedReplayWitnessFormat,envelope:state.artifact,prefix:state.prefix},state.options)
      return {kind:next.job.kind,site:next.job.site,occurrence:next.job.occurrence}
    }
    old(index,reader,artifact){
      const chosen=registrations[index]
      assert.equal(reader,chosen.runner.requiredLinkedEnvelopeCapability(chosen.artifact))
      assert.deepEqual(artifact,chosen.artifact)
      return chosen.runner.runLinkedModuleEnvelope(artifact,{exportRead,fixtureReplies:fixtures('throw')})
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-stacked-finally'))
    const ret=cases.get('return'),thrown=cases.get('throw')
    const [{artifact,runner}]=registrations
    await assert.rejects(async()=>rpc.open('return',runner.requiredLinkedEnvelopeCapability(artifact),ret.artifact),/wrong catch finally reader or owner/)
    await assert.rejects(async()=>rpc.open('throw',thrown.reader,ret.artifact),/wrong catch finally artifact/)
    await assert.rejects(async()=>rpc.open('return',ret.reader,ret.artifact,{fixtures:fixtures('return')}),/no caller schedule or completion authority/)
    const before=requests
    const open=await Promise.all(modes.map(owner=>rpc.open(owner,cases.get(owner).reader,cases.get(owner).artifact))
      .concat(registrations.map(({artifact,runner},i)=>rpc.old(i,runner.requiredLinkedEnvelopeCapability(artifact),artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(open.splice(modes.length).map(out=>out.output.value),[9,9])
    let edges=open.map(receipt=>({receipt})),histories=modes.map(()=>[])
    const tick=async(indices)=>{
      await Promise.all(indices.map(async i=>{
        edges[i]=await rpc.advance(modes[i],edges[i].receipt)
        if(!edges[i].done)histories[i].push(edges[i])
      }))
    }
    const allModes=modes.map((_,i)=>i)
    for(let n=0;n<3;n++)await tick(allModes)
    for(const history of histories)assert.deepEqual(copy(history[0].handlers),['outer-finally','inner-finally'])
    for(const edge of edges)assert.deepEqual(copy([edge.handlers,edge.receipt.site,edge.receipt.occurrence,edge.port]),
      [['outer-finally'],2,2,'uninitialized'])
    const inner=edges[0].receipt
    await assert.rejects(async()=>rpc.advance('throw',inner,{kind:'return',value:100}),/no caller schedule or completion authority/)
    for(let n=0;n<2;n++)await tick(allModes)
    for(const [i,edge] of edges.entries()){
      assert.deepEqual(copy([edge.handlers,edge.receipt.site,edge.receipt.occurrence,edge.port]),[[],3,3,'uninitialized'])
      assert(histories[i].every(step=>step.writes===0))
      await assert.rejects(async()=>rpc.result(modes[i]),/queued jobs/)
    }
    assert.deepEqual(copy(edges[1].pending),{kind:'fixture-rejection',site:2,value:11})
    assert.deepEqual(copy(edges[0].pending),{kind:'throw',value:7,origin:{kind:'source',site:1}})
    const witness=await rpc.audit('throw')
    assert.deepEqual(copy(witness),{kind:'deliver-namespace-fixture',site:3,occurrence:3})
    await assert.rejects(async()=>rpc.advance('throw',witness),/foreign or stale catch finally permit/)
    await assert.rejects(async()=>rpc.audit('throw',{handlers:['inner-finally']}),/no caller replay witness/)
    await assert.rejects(async()=>rpc.advance('throw',inner),/foreign or stale catch finally permit/)
    await assert.rejects(async()=>rpc.advance('throw',edges[2].receipt),/foreign or stale catch finally permit/)
    assert.deepEqual(published,[])
    for(let n=0;n<8&&edges.some(edge=>!edge.done);n++)await tick(edges.flatMap((edge,i)=>edge.done?[]:[i]))
    assert(edges.every(edge=>edge.done))
    const terminals=await Promise.all(modes.map(owner=>rpc.result(owner)))
    assert.deepEqual(terminals.map(out=>out.output?.value),[undefined,undefined,undefined,undefined,10])
    assert.deepEqual(terminals.map(out=>out.completion?.site),[undefined,2,3,3,undefined])
    assert.deepEqual(published,['return'])
    await assert.rejects(async()=>rpc.advance('return',histories[4].at(-1).receipt),/no live catch finally permit/)
    for(const [i,mode] of modes.entries()){
      const trace=[],checkpoints=[],history=histories[i],result=terminals[i]
      assert.deepEqual(history.filter(edge=>edge.at).map(edge=>edge.at),fixtures(mode).map(({site,occurrence})=>[occurrence,site]))
      for(const edge of history){
        if(edge.at)checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,awaits:checkpoints.length,...(result.output?{latest:result.output.value}:
        {reason:result.completion.value})},native)
    }
  }finally{globalThis.fetch=saved}
})

test('registered resizable buffer projects fixed and tracking semantics without checker sidecar authority',async()=>{
  const {lowerResizableView:lower,runResizableView:run}=await load('resize-view-wire/portable-byte-view.mjs')
  const {emitTypeScriptModuleArtifact,resizableBufferLibProfile}=await load('resize-view-wire/portable-ts.mjs')
  const uint8=await load('byte-view-wire/portable-byte-view.mjs')
  const legacyData=await load('data-view-wire/portable-byte-view.mjs')
    const typed = `
      import type { Row } from "./types.js";
      export function run(): Row[] {
        const buffer: ArrayBuffer = new ArrayBuffer(4, { maxByteLength: 8 });
        const whole: Uint8Array<ArrayBuffer> = new Uint8Array(buffer),
          fixed: Uint8Array<ArrayBuffer> = new Uint8Array(buffer, 1, 3),
          tracking: Uint8Array<ArrayBuffer> = new Uint8Array(buffer, 1);
        whole[1] = 7; whole[3] = 99;
        const before: Row = [fixed.length, fixed.byteOffset, fixed[0], tracking.length, tracking[0]];
        buffer.resize(2);
        const shrunk: Row = [fixed.length, fixed.byteOffset, fixed[0], tracking.length, tracking[0]];
        fixed[0] = 9; tracking[0] = 8;
        buffer.resize(4);
        return [before, shrunk, [fixed.length, fixed.byteOffset, fixed[0], fixed[2], tracking.length, tracking[0], tracking[2]]];
      }`
    const sources = source => ({
      './state.ts': 'export {};', './types.ts': 'export type Row = (number | undefined)[];', './entry.ts': source,
    })
    assert.throws(() => emitTypeScriptModuleArtifact(sources(typed)),
      error => error.phase === 'typecheck' && error.codes.includes(2550) && error.codes.includes(2554))
    assert.throws(() => emitTypeScriptModuleArtifact(sources(typed), { libProfile: 'esnext' }),
      error => error.phase === 'compiler-input')
    const emit = source => {
      const { moduleArtifact, checkerGraph } = emitTypeScriptModuleArtifact(sources(source), {
        libProfile: resizableBufferLibProfile,
      })
      const { entry, javascript } = copy(moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.ok(checkerGraph.semanticInputs.bundledDeclarations.includes('lib.es2024.arraybuffer.d.ts'))
      assert.match(javascript[entry], /new ArrayBuffer\(4, \{ maxByteLength: 8 \}\)/)
      assert.doesNotMatch(javascript[entry], /import|: Row|Uint8Array<|__/)
      return {js:javascript[entry],checkerGraph,moduleArtifact}
    }
    const olderTyped = (endian, offset) => `
      import type { Reading } from "./types.js";
      export function run(): Reading[] {
        const buffer: ArrayBuffer = new ArrayBuffer(5),
          whole: Uint8Array<ArrayBuffer> = new Uint8Array(buffer),
          view: DataView<ArrayBuffer> = new DataView(buffer, 1, 3);
        view.setUint16(0, 4660, ${endian});
        const little: number = view.getUint16(0, true), big: number = view.getUint16(0, false);
        let readFailed: boolean = false, writeFailed: boolean = false;
        try { view.getUint16(${offset}, false); }
        catch (error: unknown) { readFailed = error instanceof RangeError; }
        try { view.setUint16(${offset}, 999, false); }
        catch (error: unknown) { writeFailed = error instanceof RangeError; }
        return [little, big, whole[1], whole[2], whole[5], readFailed, writeFailed, view.byteOffset, view.byteLength];
      }`
    const emitOlder = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Reading = number | boolean | undefined;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /new DataView\(buffer, 1, 3\)/)
      assert.doesNotMatch(javascript[entry], /import|Reading|DataView<|Uint8Array<|: unknown/)
      return javascript[entry]
    }

  const u8=uint8.lowerByteView(`export function run(){
    const buffer=new ArrayBuffer(4),whole=new Uint8Array(buffer),sub=new Uint8Array(buffer,1,2);
    whole[1]=257;sub[1]=-1;sub[2]=13;
    return [whole[1],whole[2],whole[3],sub[0],sub[1],sub[2],sub.byteOffset,sub.length];
  }`)

  const authored=emit(typed),plan=lower(authored.js)
  const noShrink=lower(emit(typed.replace('buffer.resize(2)','buffer.resize(4)')).js)
  assert.equal(plan.format,noShrink.format);assert.notDeepEqual(plan,noShrink)
  assert(!Object.hasOwn(authored.moduleArtifact,'checkerGraph'))
  assert.doesNotMatch(JSON.stringify(plan),/lib\.es2024|checkerGraph/)
  assert.throws(()=>lower(emit(typed.replace('resize(2)','transfer(2)')).js),/Outside/)
  const bad={...plan,shrink:9}
  assert.throws(()=>run(bad),/Outside/)
  const data=legacyData.lowerDataView(emitOlder(olderTyped(true,2)))
  const observed=[]
  const registry=createRegisteredArtifacts([
    ...[['shrink',plan],['no-shrink',noShrink]].map(([owner,artifact])=>({owner,artifact,profile:artifact.format,run(p){
      const out=run(p)
      assert(out.bytes.every(value=>Number.isInteger(value)&&value>=0&&value<=255))
      observed.push(owner)
      return out
    }})),{owner:'uint8',artifact:u8,profile:u8.format,run:uint8.runByteView},
    {owner:'data',artifact:data,profile:data.format,run:legacyData.runDataView},
  ])
  const native=shrink=>{
    const buffer=new ArrayBuffer(4,{maxByteLength:8})
    const whole=new Uint8Array(buffer),fixed=new Uint8Array(buffer,1,3),tracking=new Uint8Array(buffer,1)
    whole[1]=7;whole[3]=99
    const before=[fixed.length,fixed.byteOffset,fixed[0],tracking.length,tracking[0]]
    buffer.resize(shrink)
    const shrunk=[fixed.length,fixed.byteOffset,fixed[0],tracking.length,tracking[0]]
    fixed[0]=9;tracking[0]=8
    buffer.resize(4)
    const grown=[fixed.length,fixed.byteOffset,fixed[0],fixed[2],tracking.length,tracking[0],tracking[2]]
    return {bytes:Array.from(whole),result:[before,shrunk,grown].map(row=>row.map(v=>v===undefined?{kind:'undefined'}:v))}
  }
  let requests=0
  class Endpoint extends RpcTarget{
    observe(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no declaration, buffer or transfer authority')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-resizable-buffer'))
    await assert.rejects(async()=>rpc.observe('shrink',plan.format,noShrink),/artifact differs/)
    await assert.rejects(async()=>rpc.observe('shrink',plan.format,bad),/artifact differs/)
    await assert.rejects(async()=>rpc.observe('shrink',data.format,data),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.observe('shrink',plan.format,plan,authored.checkerGraph),/no declaration, buffer or transfer authority/)
    assert.deepEqual(observed,[])
    const before=requests
    const rows=await Promise.all([['shrink',plan],['no-shrink',noShrink],['uint8',u8],['data',data]].map(([owner,artifact])=>
      rpc.observe(owner,artifact.format,artifact)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(rows.pop()).bytes,[0,52,18,0,0])
    assert.deepEqual(copy(rows.pop()).bytes,[0,1,255,0])
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify([2,4].map('+native.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(rows),expected)
    assert.deepEqual(copy(rows[0]),{bytes:[0,8,0,0],result:[
      [3,1,7,3,7],[0,0,{kind:'undefined'},1,7],[3,1,8,0,3,8,0],
    ]})
    assert.deepEqual(copy(rows[1]).bytes,[0,8,0,99])
    assert.deepEqual(observed,['shrink','no-shrink'])
  }finally{globalThis.fetch=saved}
})

test('owned loop cleanup holds pending control before issuing the next iteration wire permit',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('loop-finally-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required,replayLinkedModulePrefix:replay,linkedReplayWitnessFormat}=await load('loop-finally-wire/linked-module-envelope.mjs')
  const dir='loop-finally-wire/lexical-callable-fixtures/loop-finally'
  const entry='./entry.mjs',producer='./producer.mjs'
  const sources=path=>Object.fromEntries([entry,producer,'./barrel.mjs','./side.mjs'].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const original=sources(dir),modes=['break','continue','body-reject','cleanup-reject']
  const cases=new Map(modes.map(mode=>{
    const source=mode==='continue'?{...original,[producer]:readFileSync(resolve(root,dir,'producer-'+mode+'.mjs'),'utf8')}:original
    const {envelope:artifact,manifest}=compile(source,entry),reader=required(artifact)
    assert.match(reader,/\+bounded-loop\+loop-finally$/)
    assert.deepEqual(manifest.sites.find(site=>site.kind==='factory-create').captureWrite.sites,[[1,'reply'],[2,'cleanup']])
    return [mode,{artifact,reader}]
  }))
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const fixtures=name=>[2,3,1,4,5,6].slice(0,name==='continue'?6:4).map((value,index)=>{
    const fulfilled=!(name==='body-reject'&&index===2||name==='cleanup-reject'&&index===3)
    return {owner:producer,site:index%2+1,occurrence:index+1,fulfilled,...(fulfilled?{value}:{})}
  })
  const earlierDir='loop-control-wire/lexical-callable-fixtures/loop-control'
  const earlierCompiler=await load('loop-control-wire/linked-source-manifest.mjs')
  const earlierRunner=await load('loop-control-wire/linked-module-envelope.mjs')
  const artifact=earlierCompiler.compileNamespaceSourceMapping(sources(earlierDir),entry).envelope
  const legacy=earlierRunner.requiredLinkedEnvelopeCapability(artifact)
  const normal=fixtures('break')
  assert.throws(()=>stepper(cases.get('break').artifact,{exportRead,fixtureReplies:[...normal,
    {owner:producer,site:1,occurrence:5,fulfilled:true,value:5}]}),/inactive or stale/)
  const scheduled=fixtures('continue')
  assert.throws(()=>stepper(cases.get('continue').artifact,{exportRead,fixtureReplies:
    [...scheduled.slice(0,3),{...scheduled[3],site:1},...scheduled.slice(4)]}),/inactive or stale/)
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      const route=cases.get(owner)
      assert.equal(extra.length,0,'no caller schedule or completion authority')
      assert(route?.reader===reader&&!live.has(owner),'wrong catch finally reader or owner')
      assert.deepEqual(artifact,route.artifact,'wrong catch finally artifact')
      const receipt={owner,cursor:0,occurrence:0,site:0}
      const options={exportRead,fixtureReplies:fixtures(owner)}
      live.set(owner,{machine:stepper(artifact,options),receipt,options,artifact,prefix:[]})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller schedule or completion authority')
      const state=live.get(owner)
      assert(state?.receipt,'no live catch finally permit')
      assert.deepEqual(receipt,state.receipt,'foreign or stale catch finally permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      state.prefix.push(record)
      const wait=record.after.suspendedAwaits[0],frame=record.after.asyncClosureFrames[0]
      state.receipt={owner,cursor:receipt.cursor+1,occurrence:wait?.occurrence??0,site:wait?frame?.site??0:0}
      return {receipt:state.receipt,job:record.job.kind,at:record.job.kind==='deliver-namespace-fixture'?[record.job.occurrence,record.job.site]:null,
        port:record.after.cells.find(({id})=>id===exportRead.cell).contents.kind,
        writes:record.signals.filter(({kind})=>kind==='write-async-closure-result').length,
        pending:frame?.bodyCompletion??null,iteration:frame?.iteration??null,capture:record.after.capturedParameters[0]?.value,
        visible:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value)}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    audit(owner,...extra){
      assert.equal(extra.length,0,'no caller replay witness')
      const state=live.get(owner)
      assert.equal(state.prefix.length,7,'wrong loop cleanup audit frontier')
      const {next}=replay(state.artifact,{format:linkedReplayWitnessFormat,envelope:state.artifact,prefix:state.prefix},state.options)
      return {kind:next.job.kind,site:next.job.site,occurrence:next.job.occurrence}
    }
    old(reader,plan){
      assert.equal(reader,legacy);assert.deepEqual(plan,artifact)
      return earlierRunner.runLinkedModuleEnvelope(plan,{exportRead,
        fixtureReplies:[2,1].map((value,index)=>({owner:producer,site:1,occurrence:index+1,fulfilled:true,value}))})
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-loop-finally'))
    const br=cases.get('break'),cont=cases.get('continue')
    await assert.rejects(async()=>rpc.open('continue',legacy,cont.artifact),/wrong catch finally reader or owner/)
    await assert.rejects(async()=>rpc.open('continue',cont.reader,br.artifact),/wrong catch finally artifact/)
    await assert.rejects(async()=>rpc.open('continue',cont.reader,cont.artifact,{fixtures:fixtures('break')}),/no caller schedule or completion authority/)
    const before=requests
    const open=await Promise.all(modes.map(owner=>rpc.open(owner,cases.get(owner).reader,cases.get(owner).artifact))
      .concat(rpc.old(legacy,artifact)))
    assert.equal(requests-before,1)
    assert.equal(open.pop().output.value,12)
    let edges=open.map(receipt=>({receipt})),histories=modes.map(()=>[])
    const tick=async(indices)=>{
      await Promise.all(indices.map(async i=>{
        edges[i]=await rpc.advance(modes[i],edges[i].receipt)
        if(!edges[i].done)histories[i].push(edges[i])
      }))
    }
    const allModes=modes.map((_,i)=>i)
    for(let n=0;n<7;n++)await tick(allModes)
    assert.deepEqual(edges.map(edge=>edge.pending.kind),['break','continue','fixture-rejection','break'])
    for(const edge of edges)assert.deepEqual([edge.receipt.site,edge.receipt.occurrence,edge.iteration,edge.capture,edge.port],
      [2,4,2,7,'uninitialized'])
    const cleanupPermit=edges[1].receipt
    const witness=await rpc.audit('continue')
    assert.deepEqual(copy(witness),{kind:'deliver-namespace-fixture',site:2,occurrence:4})
    await assert.rejects(async()=>rpc.advance('continue',witness),/foreign or stale catch finally permit/)
    await assert.rejects(async()=>rpc.advance('continue',{...cleanupPermit,site:1,occurrence:5}),/foreign or stale catch finally permit/)
    await assert.rejects(async()=>rpc.advance('continue',cleanupPermit,{kind:'continue',iteration:3}),/no caller schedule or completion authority/)
    await assert.rejects(async()=>rpc.result('continue'),/queued jobs/)
    for(let n=0;n<2;n++)await tick(allModes)
    assert.deepEqual(edges.map(edge=>[edge.receipt.occurrence,edge.receipt.site]),[[0,0],[5,1],[0,0],[0,0]])
    assert.equal(edges[1].port,'uninitialized')
    assert(histories[1].every(step=>step.writes===0))
    await assert.rejects(async()=>rpc.advance('continue',cleanupPermit),/foreign or stale catch finally permit/)
    await assert.rejects(async()=>rpc.advance('cleanup-reject',edges[1].receipt),/foreign or stale catch finally permit/)
    assert.deepEqual(published,[])
    for(let n=0;n<8&&edges.some(edge=>!edge.done);n++)await tick(edges.flatMap((edge,i)=>edge.done?[]:[i]))
    assert(edges.every(edge=>edge.done))
    const terminals=await Promise.all(modes.map(owner=>rpc.result(owner)))
    assert.deepEqual(terminals.map(out=>out.output?.value),[19,30,undefined,undefined])
    assert.deepEqual(terminals.map(out=>out.completion?.site),[undefined,undefined,1,2])
    assert.deepEqual(published,['break','continue'])
    await assert.rejects(async()=>rpc.advance('break',histories[0].at(-1).receipt),/no live catch finally permit/)
    for(const [i,mode] of modes.entries()){
      const trace=[],checkpoints=[],history=histories[i],result=terminals[i]
      assert.deepEqual(history.filter(edge=>edge.at).map(edge=>edge.at),fixtures(mode).map(({site,occurrence})=>[occurrence,site]))
      for(const edge of history){
        if(edge.at)checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,awaits:checkpoints.length,...(result.output?{latest:result.output.value}:
        {reason:result.completion.site===1?'body':'cleanup'})},native)
    }
  }finally{globalThis.fetch=saved}
})

test('normalized closure control interoperates with exact predecessor plans without new wire fields',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('normalized-closure-wire/linked-source-manifest.mjs')
  const {closureControlGraph,stepClosureControl}=await load('normalized-closure-wire/closure-transition.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required,
    replayLinkedModulePrefix:replay,linkedReplayWitnessFormat}=await load('normalized-closure-wire/linked-module-envelope.mjs')
  const {compileNamespaceSourceMapping:oldCompile}=await load('loop-finally-wire/linked-source-manifest.mjs')
  const old=await load('loop-finally-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',producer='./producer.mjs'
  const dir='normalized-closure-wire/lexical-callable-fixtures/normalized',priorDir='loop-finally-wire/lexical-callable-fixtures/loop-finally'
  const sources=path=>Object.fromEntries([entry,producer,'./barrel.mjs','./side.mjs'].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const oldSource={...sources(priorDir),[producer]:readFileSync(resolve(root,priorDir,'producer-continue.mjs'),'utf8')}
  const artifact=compile(sources(dir),entry).envelope,pinned=oldCompile(oldSource,entry).envelope
  assert.deepEqual(compile(oldSource,entry).envelope,pinned)
  assert.equal(required(pinned),old.requiredLinkedEnvelopeCapability(pinned))
  const delta=artifact.modules.find(({url})=>url===producer).steps.find(([, ,op])=>op?.[0]==='factory-create')[2][2]
  const graph=closureControlGraph(delta)
  assert.deepEqual({version:graph.version,entry:graph.entry,budget:graph.budget,edges:graph.sites.map(s=>[s.id,s.yes.target,s.no.target])},
    {version:1,entry:1,budget:3,edges:[[1,1,1]]})
  assert.throws(()=>stepClosureControl(delta,{site:1,occurrence:4,argument:2,local:12,fulfilled:true,reply:1}),/graph step/)
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const options=(values,repeatSingle)=>({exportRead,fixtureReplies:values.map((value,i)=>({
    owner:producer,occurrence:i+1,site:repeatSingle?1:i%2+1,fulfilled:true,value,
  }))})
  const make=(artifact,options)=>({artifact,reader:required(artifact),options})
  const lanes=new Map([['normalized',make(artifact,options([2,1,5],true))],
    ['older-shape',make(pinned,options([2,3,1,4,5,6],false))]])
  const oldOptions=lanes.get('older-shape').options
  const oracle=old.createLinkedModuleStepper(pinned,oldOptions),priorRecords=[]
  for(let record;(record=oracle.step());)priorRecords.push(record)
  const oldOutput=oracle.result()
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact){
      const route=lanes.get(owner)
      assert(route?.reader===reader&&!live.has(owner),'wrong control graph reader')
      assert.deepEqual(artifact,route.artifact,'wrong registered control artifact')
      const receipt={owner,cursor:0}
      live.set(owner,{receipt,machine:stepper(route.artifact,route.options),route,prefix:[]})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'caller graph state has no authority')
      const held=live.get(owner)
      assert(held?.receipt,'no owned control state')
      assert.deepEqual(receipt,held.receipt,'wrong control graph receipt')
      const record=held.machine.step()
      if(!record){held.receipt=null;return {done:true}}
      held.prefix.push(record)
      held.receipt={...receipt,cursor:receipt.cursor+1}
      return {receipt:held.receipt,job:record.job.kind,
        controls:record.signals.filter(s=>s.kind==='closure-loop-control').map(s=>[s.action,s.before,s.after]),
        tape:record.signals.filter(s=>s.kind==='observe').map(s=>s.value.value)}
    }
    audit(owner){
      const {route,prefix}=live.get(owner)
      const {next}=replay(route.artifact,{format:linkedReplayWitnessFormat,envelope:route.artifact,prefix},route.options)
      return {job:next.job.kind,site:next.job.site,occurrence:next.job.occurrence}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    prior(reader,artifact){
      assert.equal(reader,old.requiredLinkedEnvelopeCapability(pinned))
      assert.deepEqual(artifact,pinned)
      return old.runLinkedModuleEnvelope(pinned,oldOptions)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/normalized-closure-control'))
    const newer=lanes.get('normalized'),older=lanes.get('older-shape')
    await assert.rejects(async()=>rpc.open('normalized',older.reader,artifact),/wrong control graph reader/)
    await assert.rejects(async()=>rpc.open('older-shape',older.reader,artifact),/wrong registered control artifact/)
    const before=requests
    const entries=await Promise.all([rpc.open('normalized',newer.reader,artifact),rpc.open('older-shape',older.reader,pinned),rpc.prior(older.reader,pinned)])
    assert.equal(requests-before,1)
    assert.deepEqual(copy(entries.pop()),copy(oldOutput))
    const histories=[]
    for(const [i,initial] of entries.entries()){
      const owner=initial.owner,cut=i?7:5,history=[]
      let receipt=initial
      for(let step=0;step<cut;step++){
        const edge=await rpc.advance(owner,receipt)
        history.push(edge)
        receipt=edge.receipt
      }
      const inspection=await rpc.audit(owner)
      assert.deepEqual(copy(inspection),i?{job:'deliver-namespace-fixture',site:2,occurrence:4}:
        {job:'deliver-namespace-fixture',site:1,occurrence:3})
      if(i)assert.deepEqual(copy(inspection),{job:priorRecords[cut].job.kind,site:priorRecords[cut].job.site,occurrence:priorRecords[cut].job.occurrence})
      await assert.rejects(async()=>rpc.advance(owner,inspection),/wrong control graph receipt/)
      await assert.rejects(async()=>rpc.advance(owner,receipt,inspection),/caller graph state has no authority/)
      await assert.rejects(async()=>rpc.result(owner),/queued jobs/)
      let done=false
      for(let step=0;step<10;step++){
        const edge=await rpc.advance(owner,receipt)
        if(edge.done){done=true;break}
        if(step===0)assert.equal(edge.job,inspection.job)
        history.push(edge)
        receipt=edge.receipt
      }
      assert(done)
      histories.push(history)
    }
    assert.deepEqual(published,[])
    assert.deepEqual(histories[0].flatMap(edge=>edge.controls),[['set',3,7],['continue',7,7],['set',7,12]])
    const [newOut,oldOut]=await Promise.all(entries.map(({owner})=>rpc.result(owner)))
    assert.deepEqual(copy(oldOut),copy(oldOutput))
    assert.deepEqual(published,['normalized','older-shape'])
    for(const [i,out] of [newOut,oldOut].entries()){
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,i?priorDir:dir,'native.mjs'),'continue'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace:histories[i].flatMap(edge=>edge.tape),latest:out.output.value},{trace:native.trace,latest:native.latest})
    }
    assert.deepEqual([newOut.output.value,oldOut.output.value],[19,30])
  }finally{globalThis.fetch=saved}
})

test('registered own object spread reads the source getter once without invoking the target setter',async()=>{
  const {lowerObjectSpread:lower,runObjectSpread:run}=await load('object-spread-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('object-spread-wire/portable-ts.mjs')
  const descriptor=await load('descriptor-wire/portable-accessor.mjs')
  const frozen=await load('frozen-accessor-wire/portable-accessor.mjs')
    const typed = `
      import type { Reading } from "./types.js";
      declare function observe(label: "get" | "set"): void;
      export function run(): Reading[] {
        const source = { z: 3, "10": 4, get x(): number { observe("get"); return 7; }, "2": 5 };
        Object.defineProperty(source, "hidden", { value: 9 });
        const target = { set x(n: number) { observe("set"); }, first: 1, ...source, z: 8 };
        const d = Object.getOwnPropertyDescriptor(target, "x")!;
        return [Object.keys(target), target.z, d.value, d.writable, d.enumerable, d.configurable, Object.hasOwn(target, "hidden")];
      }`
    const emit = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Reading = string[] | number | boolean | undefined;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /set x\(n\) \{ observe\("set"\); \}/)
      assert.doesNotMatch(javascript[entry], /import|declare|Reading|: number|!/)
      return javascript[entry]
    }
  const old=descriptor.lowerDescriptor(`export function run(){
    const o = { get q() { observe('called'); return 0; } };
    Object.defineProperty(o,'p',{value:4,writable:true,configurable:false,enumerable:true});
    let write=false,drop=false;
    try{o.p = 9;}catch(error){write=error instanceof TypeError;}
    const d=Object.getOwnPropertyDescriptor(o,'p'),q=Object.getOwnPropertyDescriptor(o,'q');
    const count=Object.keys(o).length;
    try{delete o.p;}catch(error){drop=error instanceof TypeError;}
    return [write,drop,count,d.value,d.writable,d.configurable,d.enumerable,typeof q.get,Object.hasOwn(o,'p')];
  }`)


  const frozenPlan=frozen.lowerFrozenAccessor(`export function run(){
    let captured=2;
    const o={p:4,get q(){return captured;},set q(n){captured=n+this.p;}};
    Object.freeze(o);
    let blocked=false;
    try{o.p=5;}catch(error){blocked=error instanceof TypeError;}
    o.q=8;
    const d=Object.getOwnPropertyDescriptor(o,'q');
    return [blocked,o.p,o.q,d.configurable,typeof d.set,Object.isFrozen(o)];
  }`)

  const actual=lower(emit(typed)),alternate=lower(emit(typed.replace('return 7;', 'return 0;')))
  assert.equal(actual.format,alternate.format)
  assert.notDeepEqual(actual,alternate)
  assert.throws(()=>lower(emit(typed.replace('...source, z: 8','...source, extra: 10, z: 8'))),/Outside/)
  const observed=[]
  const registry=createRegisteredArtifacts([
    ...[['spread',actual],['alternate',alternate]].map(([owner,artifact])=>({owner,artifact,profile:artifact.format,run(a){
      const out=run(a)
      assert(out.result.flat().every(v=>['number','boolean','string'].includes(typeof v)))
      observed.push(owner)
      return out
    }})),{owner:'descriptor',artifact:old,profile:old.format,run:descriptor.runDescriptor},
    {owner:'frozen',artifact:frozenPlan,profile:frozenPlan.format,run:frozen.runFrozenAccessor},
  ])
  const native=value=>{
    const trace=[]
    const source={z:3,'10':4,get x(){trace.push('get');return value},'2':5}
    Object.defineProperty(source,'hidden',{value:9})
    const target={set x(n){trace.push('set')},first:1,...source,z:8}
    const d=Object.getOwnPropertyDescriptor(target,'x')
    return {trace,result:[Object.keys(target),target.z,d.value,d.writable,d.enumerable,d.configurable,Object.hasOwn(target,'hidden')]}
  }
  let requests=0
  class Endpoint extends RpcTarget{
    spread(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller objects, getters, setters or descriptors')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-object-spread'))
    await assert.rejects(async()=>rpc.spread('spread',actual.format,alternate),/artifact differs/)
    await assert.rejects(async()=>rpc.spread('spread',old.format,old),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.spread('spread',actual.format,actual,{getter:'call',setter:'call'}),/no caller objects, getters, setters or descriptors/)
    assert.deepEqual(observed,[])
    const before=requests
    const results=await Promise.all([['spread',actual],['alternate',alternate],['descriptor',old],['frozen',frozenPlan]].map(([owner,artifact])=>
      rpc.spread(owner,artifact.format,artifact)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(results.pop()),[true,4,12,false,'function',true])
    assert.deepEqual(copy(results.pop()),{result:[false,true,2,9,true,false,true,'function',true],trace:[]})
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify([7,0].map('+native.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(results),expected)
    assert.deepEqual(copy(results),[7,0].map(value=>({trace:['get'],result:[['2','10','x','first','z'],8,value,true,true,true,false]})))
    assert.deepEqual(observed,['spread','alternate'])
  }finally{globalThis.fetch=saved}
})

test('unified continuation graph keeps exact legacy nested and loop cleanup wire envelopes',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('handler-composition-wire/linked-source-manifest.mjs')
  const {closureContinuationGraph,stepClosureContinuation,closureHandlerStack}=await load('handler-composition-wire/closure-transition.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required,
    replayLinkedModulePrefix:replay,linkedReplayWitnessFormat}=await load('handler-composition-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',producer='./producer.mjs'
  const dir='handler-composition-wire/lexical-callable-fixtures/handler-composition'
  const sources=path=>Object.fromEntries([entry,producer,'./barrel.mjs','./side.mjs'].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const artifact=compile(sources(dir),entry).envelope,profile=required(artifact)
  const extract=plan=>plan.modules.find(({url})=>url===producer).steps.find(([, ,op])=>op?.[0]==='factory-create')[2][2]
  const delta=extract(artifact)
  assert.deepEqual(closureContinuationGraph(delta),{version:1,family:'nested-handlers',entry:1,budget:3,maximumHandlerDepth:2,
    sites:[{id:1,successors:[2]},{id:2,successors:[3,null]},{id:3,successors:[null]}]})
  const reversed=closureHandlerStack(delta).reverse()
  assert.throws(()=>stepClosureContinuation(delta,{site:1,occurrence:1,argument:2,local:3,fulfilled:true,reply:4,stack:reversed}),
    /handler graph state/)
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const fixtures=mode=>[1,2,3].map(site=>{
    const fulfilled=!(mode==='inner-reject'&&site===2||mode==='outer-reject'&&site===3)
    return {owner:producer,occurrence:site,site,fulfilled,value:fulfilled?[4,5,2][site-1]:site===2?11:13}
  })
  const cases=['throw','inner-reject','outer-reject']
  const olds=[]
  for(const [path,fixture,variant,values,loop] of [
    ['closure-stacked-wire','nested-finally','return',[4,5,2],false],
    ['loop-finally-wire','loop-finally','continue',[2,3,1,4,5,6],true],
  ]){
    const compiler=await load(path+'/linked-source-manifest.mjs'),runner=await load(path+'/linked-module-envelope.mjs')
    const oldDir=path+'/lexical-callable-fixtures/'+fixture
    const source={...sources(oldDir),[producer]:readFileSync(resolve(root,oldDir,'producer-'+variant+'.mjs'),'utf8')}
    const plan=compiler.compileNamespaceSourceMapping(source,entry).envelope
    assert.equal(JSON.stringify(compile(source,entry).envelope),JSON.stringify(plan))
    assert.equal(required(plan),runner.requiredLinkedEnvelopeCapability(plan))
    const options={exportRead,fixtureReplies:values.map((value,i)=>({owner:producer,occurrence:i+1,site:loop?i%2+1:i+1,fulfilled:true,value}))}
    assert(closureContinuationGraph(extract(plan)))
    olds.push({plan,options,runner,profile:required(plan)})
  }
  let requests=0
  const live=new Map(),published=[]
  class Endpoint extends RpcTarget{
    open(owner,reader,plan,...extra){
      assert.equal(extra.length,0,'no caller graph state')
      assert(cases.includes(owner)&&reader===profile&&!live.has(owner),'wrong unified handler reader')
      assert.deepEqual(plan,artifact,'wrong unified handler artifact')
      const options={exportRead,fixtureReplies:fixtures(owner)},receipt={owner,cursor:0,site:0}
      live.set(owner,{options,receipt,machine:stepper(plan,options),prefix:[]})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller graph state')
      const state=live.get(owner)
      assert(state?.receipt,'no owned graph step')
      assert.deepEqual(receipt,state.receipt,'wrong owned graph permit')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      state.prefix.push(record)
      const frame=record.after.asyncClosureFrames[0]
      const hasWait=record.after.suspendedAwaits.length>0
      state.receipt={owner,cursor:receipt.cursor+1,site:hasWait?frame?.site??0:0}
      return {receipt:state.receipt,internal:frame?.bodyCompletion??null,job:record.job.kind,
        port:record.after.cells.find(({id})=>id===exportRead.cell).contents.kind,
        writes:record.signals.filter(s=>s.kind==='write-async-closure-result').length,
        tape:record.signals.filter(s=>s.kind==='observe').map(s=>s.value.value)}
    }
    audit(owner){
      const {options,prefix}=live.get(owner)
      assert.equal(prefix.length,5)
      const {next}=replay(artifact,{format:linkedReplayWitnessFormat,envelope:artifact,prefix},options)
      return {kind:next.job.kind,occurrence:next.job.occurrence,site:next.job.site}
    }
    result(owner){
      const outcome=live.get(owner).machine.result()
      if(outcome.output)published.push(owner)
      return outcome
    }
    previous(index,reader,artifact){
      const old=olds[index]
      assert.equal(old.profile,reader)
      assert.deepEqual(old.plan,artifact)
      const normalized=stepper(artifact,old.options)
      while(normalized.step()){}
      return {before:old.runner.runLinkedModuleEnvelope(artifact,old.options),after:normalized.result()}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/unified-owned-handler-graph'))
    await assert.rejects(async()=>rpc.open('throw',profile,olds[0].plan),/wrong unified handler artifact/)
    await assert.rejects(async()=>rpc.open('throw',olds[1].profile,artifact),/wrong unified handler reader/)
    const before=requests
    let edges=await Promise.all(cases.map(owner=>rpc.open(owner,profile,artifact))
      .concat(olds.map(({profile,plan},i)=>rpc.previous(i,profile,plan))))
    assert.equal(requests-before,1)
    const previous=edges.splice(3)
    for(const [i,old] of previous.entries()){
      assert.deepEqual(copy(old.before),copy(old.after))
      assert.equal(old.after.output.value,[10,30][i])
    }
    edges=edges.map(receipt=>({receipt}))
    const histories=cases.map(()=>[])
    for(let i=0;i<5;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((e,n)=>histories[n].push(e))
    }
    assert.deepEqual(edges.map(edge=>copy(edge.internal)),
      [{kind:'return',value:8},{kind:'fixture-rejection',site:2,value:11},{kind:'return',value:8}])
    for(const [i,edge] of edges.entries()){
      assert.equal(edge.receipt.site,3);assert.equal(edge.port,'uninitialized')
      assert(histories[i].every(record=>record.writes===0))
      const inspection=await rpc.audit(edge.receipt.owner)
      assert.deepEqual(copy(inspection),{kind:'deliver-namespace-fixture',occurrence:3,site:3})
      await assert.rejects(async()=>rpc.advance(edge.receipt.owner,inspection),/wrong owned graph permit/)
      await assert.rejects(async()=>rpc.result(edge.receipt.owner),/queued jobs/)
    }
    await assert.rejects(async()=>rpc.advance('throw',histories[0][2].receipt),/wrong owned graph permit/)
    await assert.rejects(async()=>rpc.advance('throw',edges[0].receipt,reversed),/no caller graph state/)
    assert.deepEqual(published,[])
    for(const [i,edge] of edges.entries()){
      let next=edge
      for(let count=0;count<8;count++){
        next=await rpc.advance(cases[i],next.receipt)
        if(next.done)break
        histories[i].push(next)
      }
      assert.equal(next.done,true)
    }
    const terminals=await Promise.all(cases.map(owner=>rpc.result(owner)))
    assert.deepEqual(terminals.map(out=>out.output?.value),[6,6,undefined])
    assert.deepEqual(copy(terminals[2].completion),{kind:'fixture-rejection',site:3,value:13})
    assert.deepEqual(published,['throw','inner-reject'])
    for(const [i,mode] of cases.entries()){
      const trace=[],checkpoints=[],result=terminals[i]
      for(const edge of histories[i]){
        if(edge.job==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.tape)
      }
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({trace,checkpoints,awaits:checkpoints.length,...(result.output?{latest:result.output.value}:{reason:result.completion.value})},native)
    }
  }finally{globalThis.fetch=saved}
})

test('registered array spread densifies holes while exposing only shallow identity booleans',async()=>{
  const {lowerArraySpread:lower,runArraySpread:run}=await load('array-spread-wire/portable-array-spread.mjs')
  const {emitTypeScriptModuleArtifact}=await load('array-spread-wire/portable-ts.mjs')
  const {lowerObjectSpread,runObjectSpread}=await load('object-spread-wire/portable-accessor.mjs')
  const {lowerPause}=await load('stepped-function/portable-pause.mjs')
  const {startSteppedPauseFunction:start,resumeSteppedPauseFunction:resume}=await load('stepped-function/portable-step-state.mjs')
    const typed = `
      import type { Child, Slot } from "./types.js";
      export function run(): unknown[] {
        const child: Child = { n: 3 };
        const source: Slot[] = [, null, child], alias: Slot[] = source;
        alias.push(child);
        const copy = [...source];
        child.n = 7;
        source[1] = 8 as unknown as null;
        return [0 in source, 0 in copy, copy[0] === undefined, copy[1] === null, source.length, copy.length,
          copy[2] === copy[3], copy[2] === child, copy[2]!.n, source === copy, source[1], copy[1]];
      }`
    const emit = code => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};',
        './types.ts': 'export interface Child { n: number } export type Slot = Child | null | undefined;',
        './entry.ts': code,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /source = \[, null, child\], alias = source;/)
      assert.doesNotMatch(javascript[entry], /import|Child|Slot| as |!/)
      return javascript[entry]
    }
    const typedObject = `
      import type { Reading } from "./types.js";
      declare function observe(label: "get" | "set"): void;
      export function run(): Reading[] {
        const source = { z: 3, "10": 4, get x(): number { observe("get"); return 7; }, "2": 5 };
        Object.defineProperty(source, "hidden", { value: 9 });
        const target = { set x(n: number) { observe("set"); }, first: 1, ...source, z: 8 };
        const d = Object.getOwnPropertyDescriptor(target, "x")!;
        return [Object.keys(target), target.z, d.value, d.writable, d.enumerable, d.configurable, Object.hasOwn(target, "hidden")];
      }`
    const emitObject = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Reading = string[] | number | boolean | undefined;',
        './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /set x\(n\) \{ observe\("set"\); \}/)
      assert.doesNotMatch(javascript[entry], /import|declare|Reading|: number|!/)
      return javascript[entry]
    }

  const plan=lower(emit(typed))
  const alternate=lower(emit(typed.replace('child.n = 7','child.n = 0').replace('source[1] = 8','source[1] = 6')))
  assert.equal(plan.format,alternate.format);assert.notDeepEqual(plan,alternate)
  const forged={...plan,next:-1}
  assert.throws(()=>run(forged),/Outside/)
  assert.throws(()=>lower(emit(typed.replace('[...source]','[...source.values()]'))),/Outside/)
  const objectPlan=lowerObjectSpread(emitObject(typedObject))
  const oldArray=lowerPause("export async function run(cell){try{const a=[cell,null,8], b=a; observe(b.length=1); await pause('short'); b.length=3; observe(2 in a); await pause('grown'); return a.length;}finally{observe(cell);}}",
    {functionPort:true,settledAwait:true})
  const observed=[]
  const registry=createRegisteredArtifacts([
    ...[['spread',plan],['alternate',alternate]].map(([owner,artifact])=>({owner,artifact,profile:artifact.format,run(p){
      const out=run(p)
      assert(out.every(v=>v===null||typeof v==='boolean'||typeof v==='number'))
      observed.push(owner)
      return out
    }})),{owner:'object-spread',artifact:objectPlan,profile:objectPlan.format,run:runObjectSpread},
    {owner:'array-length',artifact:oldArray,profile:oldArray.format,run(p){
      let edge=start(p,4)
      for(const value of [1,1])edge=resume(p,copy(edge.checkpoint),{kind:'resolve',step:edge.step,value})
      return edge
    }},
  ])
  const native=([updated,replaced])=>{
    const child={n:3},source=[,null,child],alias=source
    alias.push(child)
    const copy=[...source]
    child.n=updated;source[1]=replaced
    return [0 in source,0 in copy,copy[0]===undefined,copy[1]===null,source.length,copy.length,
      copy[2]===copy[3],copy[2]===child,copy[2].n,source===copy,source[1],copy[1]]
  }
  let requests=0
  class Endpoint extends RpcTarget{
    spread(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller array, object, or iterator authority')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-sparse-array-spread'))
    await assert.rejects(async()=>rpc.spread('spread',plan.format,alternate),/artifact differs/)
    await assert.rejects(async()=>rpc.spread('spread',plan.format,forged),/artifact differs/)
    await assert.rejects(async()=>rpc.spread('spread',objectPlan.format,objectPlan),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.spread('spread',plan.format,plan,{cursor:0,source:[null]}),/no caller array, object, or iterator authority/)
    assert.deepEqual(observed,[])
    const before=requests
    const all=await Promise.all([['spread',plan],['alternate',alternate],['object-spread',objectPlan],['array-length',oldArray]].map(([owner,artifact])=>
      rpc.spread(owner,artifact.format,artifact)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(all.pop()).result,{kind:'return',value:3})
    assert.deepEqual(copy(all.pop()),{trace:['get'],result:[['2','10','x','first','z'],8,7,true,true,true,false]})
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify([[7,8],[0,6]].map('+native.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(all),expected)
    assert.deepEqual(copy(all),[[false,true,true,true,4,4,true,true,7,false,8,null],
      [false,true,true,true,4,4,true,true,0,false,6,null]])
    assert.deepEqual(observed,['spread','alternate'])
  }finally{globalThis.fetch=saved}
})

test('unified staged continuation readers preserve all prior family artifacts in one local batch',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('legacy-graph-wire/linked-source-manifest.mjs')
  const {closureContinuationGraph,stepClosureContinuation}=await load('legacy-graph-wire/closure-transition.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('legacy-graph-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',producer='./producer.mjs',left='./left.mjs',right='./right.mjs'
  const names=[entry,producer,'./barrel.mjs','./side.mjs']
  const sources=(path,names)=>Object.fromEntries(names.map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const path=(prefix,fixture)=>prefix+'/lexical-callable-fixtures/'+fixture
  const extract=(artifact,module)=>artifact.modules.find(({url})=>url===module).steps.find(([, ,op])=>op?.[0]==='factory-create')[2][2]
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const reply=(site,i,value)=>({owner:producer,occurrence:i+1,site,fulfilled:true,value})
  const rows=[
    ['three-closure-wire','three','local-control',[[1,4],[2,2],[3,5]],22,false],
    ['guarded-closure-wire','branch-await','local-control',[[1,2],[2,5]],15,false],
    ['joined-closure-wire','join-await','local-control',[[1,4],[3,1]],11,true],
    ['loop-closure-wire','loop','local-control',[[1,2],[1,5],[1,1]],18,true],
    ['loop-finally-wire','loop-finally','loop-handlers',[[1,2],[2,3],[1,1],[2,4]],19,true],
    ['closure-finally-wire','finally','finally-only',[[1,4],[2,2]],16,true],
    ['closure-return-wire','finally-return','finally-only',[[1,4],[2,2]],7,true],
    ['closure-catch-wire','catch','catch-only',[[1,4],[2,2]],9,true],
    ['closure-catch-finally-wire','catch-finally','catch-finally',[[1,4],[2,2],[3,5]],9,true],
    ['closure-nested-wire','nested','nested-handlers',[[1,4],[2,5],[3,2]],9,true],
  ]
  const prior=[]
  for(const [prefix,fixture,family,inputs,expected,explicitSite] of rows){
    const oldCompiler=await load(prefix+'/linked-source-manifest.mjs')
    const old=await load(prefix+'/linked-module-envelope.mjs')
    const source=sources(path(prefix,fixture),names)
    const artifact=oldCompiler.compileNamespaceSourceMapping(source,entry).envelope
    assert.equal(JSON.stringify(compile(source,entry).envelope),JSON.stringify(artifact),fixture)
    const graph=closureContinuationGraph(extract(artifact,producer)),profile=required(artifact)
    assert.equal(graph.family,family,fixture)
    assert.equal(profile,old.requiredLinkedEnvelopeCapability(artifact))
    const options={exportRead,fixtureReplies:inputs.map(([site,value],i)=>explicitSite?reply(site,i,value):
      {owner:producer,occurrence:i+1,fulfilled:true,value})}
    prior.push({owner:fixture,expected,old,artifact,profile,options})
  }
  const oldCompiler=await load('reply-wire/linked-source-manifest.mjs'),oneShotReader=await load('reply-wire/linked-module-envelope.mjs')
  const oldSource=sources(path('reply-wire','reply'),[entry,left,right])
  const oneShot=oldCompiler.compileNamespaceSourceMapping(oldSource,entry).envelope
  assert.equal(JSON.stringify(compile(oldSource,entry).envelope),JSON.stringify(oneShot))
  assert.equal(closureContinuationGraph(extract(oneShot,left)),null)
  const oneOptions={exportRead,fixtureReplyBatch:[{owner:right,occurrence:1,fulfilled:true,value:9},
    {owner:left,occurrence:1,fulfilled:true,value:4}]}
  prior.push({owner:'one-shot',expected:25,old:oneShotReader,artifact:oneShot,profile:required(oneShot),options:oneOptions})
  const dir=path('legacy-graph-wire','legacy-graph')
  const artifact=compile(sources(dir,names),entry).envelope,profile=required(artifact),delta=extract(artifact,producer)
  assert.deepEqual(closureContinuationGraph(delta),{version:1,family:'catch-only',entry:1,budget:2,maximumHandlerDepth:1,
    sites:[{id:1,successors:[2,null]},{id:2,successors:[null]}]})
  const options={exportRead,fixtureReplies:[{...reply(1,0,7),fulfilled:false},reply(2,1,2)]}
  assert.throws(()=>stepClosureContinuation(delta,{site:2,occurrence:3,argument:2,local:3,fulfilled:true,reply:2,
    caught:{kind:'fixture-rejection',site:1,value:7}}),/graph step/)
  let requests=0,runs=0
  class Endpoint extends RpcTarget{
    run(owner,reader,submitted,...state){
      assert.equal(state.length,0,'no caller continuation graph or completion')
      const route=owner==='new-catch'?{artifact,profile,options}:prior.find(item=>item.owner===owner)
      assert(route?.profile===reader,'wrong continuation reader')
      assert.deepEqual(submitted,route.artifact,'wrong exact legacy or catch artifact')
      const machine=stepper(route.artifact,route.options),checkpoints=[],trace=[]
      for(let event;(event=machine.step());){
        if(event.job.kind==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...event.signals.filter(s=>s.kind==='observe').map(s=>s.value.value))
      }
      const latest=machine.result()
      runs++
      if(route.old)return {latest,earlier:route.old.runLinkedModuleEnvelope(route.artifact,route.options)}
      return {latest,checkpoints,trace}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/common-staged-continuation-graph'))
    const oldCatch=prior.find(item=>item.owner==='catch')
    await assert.rejects(async()=>rpc.run('new-catch',profile,oldCatch.artifact),/wrong exact legacy or catch artifact/)
    await assert.rejects(async()=>rpc.run('new-catch',prior[0].profile,artifact),/wrong continuation reader/)
    await assert.rejects(async()=>rpc.run('new-catch',profile,artifact,closureContinuationGraph(delta)),/no caller continuation graph or completion/)
    assert.equal(runs,0)
    const before=requests
    const [next,...results]=await Promise.all([rpc.run('new-catch',profile,artifact),
      ...prior.map(lane=>rpc.run(lane.owner,lane.profile,lane.artifact))])
    assert.equal(requests-before,1)
    for(const [i,result] of results.entries()){
      assert.deepEqual(copy(result.latest),copy(result.earlier),prior[i].owner)
      assert.equal(result.latest.output.value,prior[i].expected,prior[i].owner)
    }
    const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),'fixture'],
      {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
    assert.deepEqual({trace:next.trace,checkpoints:next.checkpoints,latest:next.latest.output.value,awaits:next.checkpoints.length},native)
    assert.equal(next.latest.output.value,10)
  }finally{globalThis.fetch=saved}
})

test('direct and staged closures share graph admission without changing prior source maps or native timing',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('direct-graph-wire/linked-source-manifest.mjs')
  const {closureContinuationGraph,stepClosureContinuation}=await load('direct-graph-wire/closure-transition.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('direct-graph-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',producer='./producer.mjs',left='./left.mjs',right='./right.mjs'
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const names=[entry,producer,'./barrel.mjs','./side.mjs']
  const fixture=(path,names)=>Object.fromEntries(names.map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const directory=(prefix,fixture)=>prefix+'/lexical-callable-fixtures/'+fixture
  const extract=(artifact,owner)=>artifact.modules.find(({url})=>url===owner).steps.find(([, ,op])=>op?.[0]==='factory-create')[2][2]
  const directGraph={version:1,family:'direct-closure',entry:1,budget:1,maximumHandlerDepth:0,sites:[{id:1,successors:[null]}]}
  const originals=[]
  for(const [prefix,example,isStaged] of [['parallel-closure','parallel',false],['argument-wire','argument',false],
    ['reply-wire','reply',false],['conditional-wire','conditional',false],['retained-local-wire','retained',false],
    ['legacy-graph-wire','legacy-graph',true]]){
    const originalCompiler=await load(prefix+'/linked-source-manifest.mjs'),originalReader=await load(prefix+'/linked-module-envelope.mjs')
    const dir=directory(prefix,example),source=fixture(dir,isStaged?names:[entry,left,right])
    const paired=originalCompiler.compileNamespaceSourceMapping(source,entry)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(paired),example)
    assert.equal(required(paired.envelope),originalReader.requiredLinkedEnvelopeCapability(paired.envelope))
    if(isStaged)assert.equal(closureContinuationGraph(extract(paired.envelope,producer)).family,'catch-only')
    else for(const owner of [left,right])assert.deepEqual(closureContinuationGraph(extract(paired.envelope,owner)),directGraph)
    originals.push({example,dir,artifact:paired.envelope,reader:originalReader,profile:required(paired.envelope)})
  }
  const routes=new Map()
  for(const turn of ['same','separate'])for(const ordering of ['forward','reverse','reject-right']){
    const items=(ordering==='forward'?[left,right]:[right,left]).map(owner=>({owner,occurrence:1,fulfilled:ordering!=='reject-right'||owner!==right}))
    routes.set(turn+'-'+ordering,{...originals[0],native:[ordering,...(turn==='same'?['same-turn']:[])],batch:turn==='same',
      options:{exportRead,[turn==='same'?'fixtureReplyBatch':'fixtureReplies']:items}})
  }
  for(const original of originals.slice(1)){
    const {example}=original
    const fixtureReplyBatch=[right,left].map((owner,i)=>({owner,occurrence:1,fulfilled:true,
      ...(['reply','conditional','retained'].includes(example)?{value:[9,4][i]}:{})}))
    routes.set(example,{...original,options:example==='legacy-graph'?
      {exportRead,fixtureReplies:[{owner:producer,site:1,occurrence:1,fulfilled:false,value:7},
        {owner:producer,site:2,occurrence:2,fulfilled:true,value:2}]}:{exportRead,fixtureReplyBatch}})
  }
  const dir=directory('direct-graph-wire','direct-graph'),source=fixture(dir,names)
  for(const fulfilled of [true,false]){
    const artifact=compile({...source,[producer]:source[producer].replace('pause(1)',fulfilled?'pause(1)':'pause(0)')},entry).envelope
    const delta=extract(artifact,producer)
    assert.deepEqual(closureContinuationGraph(delta),directGraph)
    const input={site:1,occurrence:1,argument:9,captured:7,fulfilled}
    assert.deepEqual(stepClosureContinuation(delta,input),{kind:'complete',next:null,completion:fulfilled?
      {kind:'return',value:16,write:{before:7,after:16}}:{kind:'reject'}})
    assert.throws(()=>stepClosureContinuation(delta,{...input,occurrence:2}),/graph step/)
    assert.throws(()=>stepClosureContinuation(delta,{...input,reply:2}),/transition input/)
    routes.set(fulfilled?'resolve':'reject',{artifact,profile:required(artifact),options:{exportRead}})
  }
  let requests=0,runs=0
  class Endpoint extends RpcTarget{
    run(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller direct graph or reply')
      const route=routes.get(owner)
      assert(route?.profile===reader,'wrong direct closure profile')
      assert.deepEqual(artifact,route.artifact,'wrong exact direct closure artifact')
      const machine=stepper(route.artifact,route.options),history=[]
      for(let record;(record=machine.step());){
        history.push({
          job:record.job.kind,values:record.signals.filter(s=>s.kind==='observe').map(s=>s.value.value),
          captures:record.after.capturedParameters.map(({value})=>value),
          port:record.after.cells.find(({id})=>id===exportRead.cell).contents.kind,
        })
      }
      const outcome=machine.result()
      runs++
      return {history,outcome,...(route.reader?{earlier:route.reader.runLinkedModuleEnvelope(route.artifact,route.options)}:{})}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/direct-closure-graph'))
    const positive=routes.get('resolve'),negative=routes.get('reject')
    await assert.rejects(async()=>rpc.run('resolve',positive.profile,negative.artifact),/wrong exact direct closure artifact/)
    await assert.rejects(async()=>rpc.run('resolve',originals[0].profile,positive.artifact),/wrong direct closure profile/)
    await assert.rejects(async()=>rpc.run('resolve',positive.profile,positive.artifact,directGraph),/no caller direct graph or reply/)
    assert.equal(runs,0)
    const before=requests
    const entries=[...routes]
    const results=await Promise.all(entries.map(([owner,{profile,artifact}])=>rpc.run(owner,profile,artifact)))
    assert.equal(requests-before,1)
    for(const [i,[owner,route]] of entries.entries()){
      const {history,outcome,earlier}=results[i]
      if(earlier)assert.deepEqual(copy(outcome),copy(earlier),owner)
      if(route.native){
        const trace=[],checkpoints=[]
        let firstMicrotask
        for(const [k,edge] of history.entries()){
          if(edge.job==='deliver-namespace-fixture')checkpoints.push([...trace])
          trace.push(...edge.values)
          if(k===4&&route.batch)firstMicrotask=[...trace]
        }
        const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,route.dir,'native.mjs'),...route.native],
          {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
        assert.deepEqual({trace,checkpoints,...(route.batch?{firstMicrotask}:{}),...(outcome.output?{latest:outcome.output.value}:{reason:'fixture'})},
          native,owner)
      }
      if(['resolve','reject'].includes(owner)){
        assert.deepEqual(history.map(edge=>edge.job),['start','resume-async-closure','resume-async-closure-caller'])
        assert.equal(history[1].port,'uninitialized')
        assert.deepEqual(history[1].captures,[owner==='resolve'?16:7])
        const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),owner],
          {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
        assert.deepEqual({pending:history[0].values,trace:history.flatMap(edge=>edge.values),
          ...(outcome.output?{latest:outcome.output.value}:{reason:'fixture'})},native)
      }
    }
    assert.equal(runs,entries.length)
  }finally{globalThis.fetch=saved}
})

test('shared invocation keeps synchronous sibling progress distinct from a held async capture',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('mixed-graph-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('mixed-graph-wire/linked-module-envelope.mjs')
  const {closureContinuationGraph}=await load('mixed-graph-wire/closure-transition.mjs')
  const entry='./entry.mjs',producer='./producer.mjs'
  const names=[entry,producer,'./barrel.mjs','./side.mjs']
  const sources=(dir,names)=>Object.fromEntries(names.map(name=>[name,readFileSync(resolve(root,dir,name),'utf8')]))
  const dir='mixed-graph-wire/lexical-callable-fixtures/mixed-graph',mixed=sources(dir,names)
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const cases=new Map(['resolve','reject'].map(mode=>{
    const source=mode==='resolve'?mixed:{...mixed,[producer]:mixed[producer].replace('pause(1)','pause(0)')}
    const {envelope:artifact}=compile(source,entry)
    const delta=artifact.modules.find(({url})=>url===producer).steps.find(([, ,op])=>op?.[0]==='factory-create')[2][2]
    assert.deepEqual(closureContinuationGraph(delta),{version:1,family:'direct-closure',entry:1,budget:1,maximumHandlerDepth:0,
      sites:[{id:1,successors:[null]}]})
    return [mode,{artifact,profile:required(artifact)}]
  }))
  assert.equal(cases.get('resolve').profile,cases.get('reject').profile)
  const older=[]
  for(const [path,fixture,paths,port] of [
    ['direct-graph-wire','direct-graph',names,exportRead],
    ['mutable-factory','mutable',[entry,'./maker.mjs','./bridge.mjs'],{module:entry,export:'answer',type:'number',cell:entry+':answer'}],
  ]){
    const compiler=await load(path+'/linked-source-manifest.mjs'),reader=await load(path+'/linked-module-envelope.mjs')
    const source=sources(path+'/lexical-callable-fixtures/'+fixture,paths)
    const paired=compiler.compileNamespaceSourceMapping(source,entry),artifact=paired.envelope
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(paired))
    assert.equal(required(artifact),reader.requiredLinkedEnvelopeCapability(artifact))
    older.push({artifact,profile:required(artifact),reader,options:{exportRead:port}})
  }
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller callable identity or capture')
      const route=cases.get(owner)
      assert(route?.profile===reader&&!live.has(owner),'wrong mixed invocation reader or owner')
      assert.deepEqual(artifact,route.artifact,'wrong mixed invocation artifact')
      const receipt={owner,cursor:0},machine=stepper(artifact,{exportRead})
      live.set(owner,{machine,receipt})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller callable identity or capture')
      const held=live.get(owner)
      assert(held?.receipt,'no owned invocation')
      assert.deepEqual(receipt,held.receipt,'wrong invocation receipt')
      const record=held.machine.step()
      if(!record){held.receipt=null;return {done:true}}
      held.receipt={...receipt,cursor:receipt.cursor+1}
      return {receipt:held.receipt,job:record.job.kind,values:record.signals.filter(s=>s.kind==='observe').map(s=>s.value.value),
        captures:record.after.capturedParameters.map(({value})=>value),
        frames:record.after.asyncClosureFrames.map(({module,phase})=>[module,phase]),
        port:record.after.cells.find(({id})=>id===exportRead.cell).contents.kind}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    previous(index,reader,artifact){
      const old=older[index]
      assert.equal(reader,old.profile)
      assert.deepEqual(artifact,old.artifact)
      const current=stepper(artifact,old.options)
      while(current.step()){}
      return {old:old.reader.runLinkedModuleEnvelope(artifact,old.options),current:current.result()}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/mixed-graph-invocation'))
    const a=cases.get('resolve'),b=cases.get('reject')
    await assert.rejects(async()=>rpc.open('resolve',older[1].profile,a.artifact),/wrong mixed invocation reader or owner/)
    await assert.rejects(async()=>rpc.open('resolve',a.profile,b.artifact),/wrong mixed invocation artifact/)
    await assert.rejects(async()=>rpc.open('resolve',a.profile,a.artifact,{caller:'./side.mjs'}),/no caller callable identity or capture/)
    const before=requests
    const opened=await Promise.all([...cases].map(([owner,{profile,artifact}])=>rpc.open(owner,profile,artifact))
      .concat(older.map(({profile,artifact},i)=>rpc.previous(i,profile,artifact))))
    assert.equal(requests-before,1)
    const [oldDirect,oldSync]=opened.splice(2)
    assert.deepEqual(copy(oldDirect.current),copy(oldDirect.old))
    assert.deepEqual(copy(oldSync.current),copy(oldSync.old))
    const held=await Promise.all(opened.map(receipt=>rpc.advance(receipt.owner,receipt)))
    for(const step of held){
      assert.equal(step.job,'start');assert.deepEqual(copy(step.values),[4,3]);assert.deepEqual(copy(step.frames),[[producer,'waiting-body']])
      assert.deepEqual(copy(step.captures),[7]);assert.equal(step.port,'uninitialized')
    }
    await assert.rejects(async()=>rpc.advance('resolve',held[1].receipt),/wrong invocation receipt/)
    await assert.rejects(async()=>rpc.result('resolve'),/queued jobs/)
    const body=await Promise.all(held.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
    assert.deepEqual(copy(body.map(step=>step.captures)),[[16],[7]])
    for(const step of body){assert.equal(step.job,'resume-async-closure');assert.equal(step.port,'uninitialized')}
    assert.deepEqual(published,[])
    const caller=await Promise.all(body.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
    assert.deepEqual(caller.map(edge=>edge.job),['resume-async-closure-caller','resume-async-closure-caller'])
    for(const {receipt} of caller)assert.equal((await rpc.advance(receipt.owner,receipt)).done,true)
    await assert.rejects(async()=>rpc.advance('resolve',caller[0].receipt),/no owned invocation/)
    const terminals=await Promise.all(['resolve','reject'].map(owner=>rpc.result(owner)))
    for(const [i,mode] of ['resolve','reject'].entries()){
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const outcome=terminals[i]
      assert.deepEqual({pending:held[i].values,trace:outcome.trace.map(([,value])=>value),
        ...(outcome.output?{latest:outcome.output.value}:{reason:'fixture'})},native)
    }
    assert.equal(terminals[0].output.value,16);assert.equal(terminals[1].status,'FixtureRejection')
    assert.deepEqual(published,['resolve'])
  }finally{globalThis.fetch=saved}
})

test('source-owned closure choice writes only the selected cell until separate invocations run',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('choice-graph-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('choice-graph-wire/linked-module-envelope.mjs')
  const oldCompiler=await load('mixed-graph-wire/linked-source-manifest.mjs')
  const oldReader=await load('mixed-graph-wire/linked-module-envelope.mjs')
  const dir='choice-graph-wire/lexical-callable-fixtures/choice-graph'
  const path=(dir,names)=>Object.fromEntries(names.map(name=>['./'+name+'.mjs',readFileSync(resolve(root,dir,name+'.mjs'),'utf8')]))
  const cases=new Map()
  for(const [entry,side] of [['entry','side'],['alternate','right']]){
    const id='./'+entry+'.mjs',module='./'+side+'.mjs'
    const sources=path(dir,[entry,'producer','barrel',side])
    const {envelope:artifact,manifest}=compile(sources,id)
    const site=manifest.sites.find(({kind})=>kind==='closure-choice')
    assert.deepEqual([site.selector,site.threshold,site.whenTrue,site.whenFalse],
      [module+':selector',5,module+':left',module+':right'])
    const reader=required(artifact)
    assert.match(reader,/\+owned-closure-choice/)
    const options={exportRead:{module:id,export:'latest',type:'number',cell:id+':latest'}}
    const bad=structuredClone(artifact)
    const [,self,op]=bad.modules.find(({url})=>url===module).steps.find(([, ,op])=>op?.[0]==='closure-choice')
    op[3]=self
    assert.throws(()=>stepper(bad,options),/owned initialized scalar/)
    cases.set(side,{artifact,reader,options,module})
  }
  const oldSource=path('mixed-graph-wire/lexical-callable-fixtures/mixed-graph',['entry','producer','barrel','side'])
  const legacy=oldCompiler.compileNamespaceSourceMapping(oldSource,'./entry.mjs')
  assert.equal(JSON.stringify(compile(oldSource,'./entry.mjs')),JSON.stringify(legacy))
  const old=legacy.envelope,priorReader=oldReader.requiredLinkedEnvelopeCapability(old)
  assert.equal(required(old),priorReader)
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller selector, callable or grant')
      const route=cases.get(owner)
      assert(route?.reader===reader&&!live.has(owner),'wrong owned choice profile')
      assert.deepEqual(artifact,route.artifact,'wrong registered choice artifact')
      const receipt={owner,cursor:0}
      live.set(owner,{route,receipt,machine:stepper(artifact,route.options)})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller selector, callable or grant')
      const state=live.get(owner)
      assert(state?.receipt,'no live choice grant')
      assert.deepEqual(receipt,state.receipt,'foreign choice receipt')
      const record=state.machine.step()
      if(!record){state.receipt=null;return {done:true}}
      state.receipt={owner,cursor:receipt.cursor+1}
      return {receipt:state.receipt,kind:record.job.kind,
        trace:record.signals.filter(s=>s.kind==='observe').map(s=>s.value.value),
        writes:record.signals.filter(s=>s.kind==='write-parameter-cell').map(({closure,before,after})=>[closure,before,after]),
        port:record.after.cells.find(({id})=>id===state.route.options.exportRead.cell).contents.kind}
    }
    result(owner){
      const out=live.get(owner).machine.result()
      if(out.output)published.push(owner)
      return out
    }
    prior(reader,artifact){
      assert.equal(reader,priorReader);assert.deepEqual(artifact,old)
      const options={exportRead:{module:'./entry.mjs',export:'latest',type:'number',cell:'./entry.mjs:latest'}}
      const machine=stepper(old,options);while(machine.step()){}
      return {old:oldReader.runLinkedModuleEnvelope(old,options),current:machine.result()}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/scoped-dynamic-closure-choice'))
    const a=cases.get('side'),b=cases.get('right')
    await assert.rejects(async()=>rpc.open('side',priorReader,a.artifact),/wrong owned choice profile/)
    await assert.rejects(async()=>rpc.open('side',a.reader,b.artifact),/wrong registered choice artifact/)
    await assert.rejects(async()=>rpc.open('side',a.reader,a.artifact,{selector:7}),/no caller selector, callable or grant/)
    const before=requests
    const opened=await Promise.all([rpc.open('side',a.reader,a.artifact),rpc.open('right',b.reader,b.artifact),rpc.prior(priorReader,old)])
    assert.equal(requests-before,1)
    const prior=opened.pop()
    assert.deepEqual(copy(prior.old),copy(prior.current));assert.equal(prior.current.output.value,16)
    const starts=await Promise.all(opened.map(receipt=>rpc.advance(receipt.owner,receipt)))
    assert.deepEqual(copy(starts.map(s=>s.writes)),[
      [['./side.mjs:left',3,5],['./side.mjs:left',5,7],['./side.mjs:right',8,10]],
      [['./right.mjs:right',8,10],['./right.mjs:left',3,5],['./right.mjs:right',10,12]],
    ])
    assert.deepEqual(starts.map(s=>s.port),['uninitialized','uninitialized'])
    await assert.rejects(async()=>rpc.advance('side',starts[1].receipt),/foreign choice receipt/)
    await assert.rejects(async()=>rpc.result('side'),/queued jobs/)
    const bodies=await Promise.all(starts.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
    for(const step of bodies){assert.equal(step.kind,'resume-async-closure');assert.equal(step.port,'uninitialized')}
    assert.deepEqual(published,[])
    const callers=await Promise.all(bodies.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
    for(const step of callers){assert.equal(step.kind,'resume-async-closure-caller');assert.equal((await rpc.advance(step.receipt.owner,step.receipt)).done,true)}
    for(const [i,side] of ['side','right'].entries()){
      const out=await rpc.result(side)
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),'resolve',side],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      assert.deepEqual({pending:starts[i].trace,trace:out.trace.map(([,value])=>value),latest:out.output.value},native)
    }
    assert.deepEqual(published,['side','right'])
  }finally{globalThis.fetch=saved}
})

test('owned nested lexical allocation occurs only after its own successful same-turn reply',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('nested-reply-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('nested-reply-wire/linked-module-envelope.mjs')
  const oldCompiler=await load('reply-wire/linked-source-manifest.mjs'),oldReader=await load('reply-wire/linked-module-envelope.mjs')
  const dir='nested-reply-wire/lexical-callable-fixtures/nested-reply',entry='./entry.mjs',left='./left.mjs',right='./right.mjs'
  const sources=path=>Object.fromEntries([entry,left,right].map(name=>[name,readFileSync(resolve(root,path,name),'utf8')]))
  const {envelope:plan,manifest}=compile(sources(dir),entry),profile=required(plan)
  assert.match(profile,/\+nested-reply-call\+/)
  const sites=manifest.sites.filter(({kind})=>kind==='factory-create')
  assert.deepEqual(sites.map(({captureWrite})=>[captureWrite.nested,captureWrite.captures]),[['read','incoming'],['read','incoming']])
  const oldSource=sources('reply-wire/lexical-callable-fixtures/reply')
  const old=oldCompiler.compileNamespaceSourceMapping(oldSource,entry),legacy=oldReader.requiredLinkedEnvelopeCapability(old.envelope)
  assert.equal(JSON.stringify(compile(oldSource,entry)),JSON.stringify(old))
  assert.equal(required(old.envelope),legacy)
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const options=reject=>({exportRead,fixtureReplyBatch:[
    reject?{owner:right,occurrence:1,fulfilled:false}:{owner:right,occurrence:1,fulfilled:true,value:9},
    {owner:left,occurrence:1,fulfilled:true,value:4},
  ]})
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller nested handle or fixture')
      assert(['good','reject'].includes(owner)&&reader===profile&&!live.has(owner),'wrong nested reply owner or profile')
      assert.deepEqual(artifact,plan,'wrong nested reply artifact')
      const receipt={owner,cursor:0},machine=stepper(plan,options(owner==='reject'))
      live.set(owner,{machine,receipt})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller nested handle or fixture')
      const held=live.get(owner)
      assert(held?.receipt,'no owned lexical continuation')
      assert.deepEqual(receipt,held.receipt,'foreign or stale nested reply receipt')
      const record=held.machine.step()
      if(!record){held.receipt=null;return {done:true}}
      held.receipt={owner,cursor:receipt.cursor+1}
      return {receipt:held.receipt,job:record.job.kind,jobOwner:record.job.url,
        trace:record.signals.filter(({kind})=>kind==='observe').map(({value})=>value.value),
        allocated:record.signals.filter(({kind})=>kind==='allocate-nested-callable').map(({module,occurrence,name})=>[module,occurrence,name]),
        writes:record.signals.filter(({kind})=>kind==='write-parameter-cell').map(({module,before,after})=>[module,before,after]),
        captures:record.after.capturedParameters.map(({value})=>value),
        port:record.after.cells.find(({id})=>id===exportRead.cell).contents.kind}
    }
    result(owner){
      const result=live.get(owner).machine.result()
      if(result.output)published.push(owner)
      return result
    }
    prior(reader,artifact){
      assert.equal(reader,legacy);assert.deepEqual(artifact,old.envelope)
      const current=stepper(artifact,options(false));while(current.step()){}
      return {old:oldReader.runLinkedModuleEnvelope(artifact,options(false)),current:current.result()}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-nested-lexical-reply'))
    await assert.rejects(async()=>rpc.open('good',legacy,plan),/wrong nested reply owner or profile/)
    await assert.rejects(async()=>rpc.open('good',profile,old.envelope),/wrong nested reply artifact/)
    await assert.rejects(async()=>rpc.open('good',profile,plan,options(true)),/no caller nested handle or fixture/)
    const before=requests
    const opened=await Promise.all([rpc.open('good',profile,plan),rpc.open('reject',profile,plan),rpc.prior(legacy,old.envelope)])
    assert.equal(requests-before,1)
    const previous=opened.pop();assert.deepEqual(copy(previous.old),copy(previous.current));assert.equal(previous.current.output.value,25)
    let edges=opened.map(receipt=>({receipt})),histories=[[],[]]
    for(let i=0;i<3;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert(histories.every(history=>history.every(record=>!record.allocated.length&&!record.writes.length)))
    assert.deepEqual(copy(edges.map(edge=>edge.captures)),[[7,11],[7,11]])
    await assert.rejects(async()=>rpc.advance('good',edges[1].receipt),/foreign or stale nested reply receipt/)
    await assert.rejects(async()=>rpc.advance('good',edges[0].receipt,{name:'read',reply:4}),/no caller nested handle or fixture/)
    await assert.rejects(async()=>rpc.result('good'),/queued jobs/)
    for(let i=0;i<4;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(published,[])
    const results=await Promise.all(['good','reject'].map(owner=>rpc.result(owner)))
    assert.equal(results[0].output.value,20)
    assert.equal(results[1].status,'FixtureRejection');assert(!Object.hasOwn(results[1],'output'))
    assert.deepEqual(published,['good'])
    for(const [i,history] of histories.entries()){
      const allocation=history.flatMap(edge=>edge.allocated.map(label=>{
        assert.equal(edge.job,'resume-async-closure');assert.equal(edge.jobOwner,label[0]);assert.equal(edge.port,'uninitialized')
        assert.equal(label.length,3);return label
      }))
      assert.deepEqual(copy(allocation),i?[[left,1,'read']]:[[right,1,'read'],[left,1,'read']])
      assert.deepEqual(copy(history.flatMap(edge=>edge.writes)),i?[[left,7,11]]:[[right,11,20],[left,7,11]])
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),i?'reject-right':'reverse','same-turn'],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const trace=[],checkpoints=[]
      let firstMicrotask
      for(const [k,edge] of history.entries()){
        if(edge.job==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.trace)
        if(k===4)firstMicrotask=[...trace]
      }
      assert.deepEqual({checkpoints,firstMicrotask,trace,...(i?{reason:'fixture'}:{latest:results[i].output.value})},native)
    }
  }finally{globalThis.fetch=saved}
})

test('owned nested callable stays encapsulated across a second authorized wire await',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('retained-callable-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('retained-callable-wire/linked-module-envelope.mjs')
  const oldCompiler=await load('nested-reply-wire/linked-source-manifest.mjs'),oldReader=await load('nested-reply-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',producer='./producer.mjs',left='./left.mjs',right='./right.mjs'
  const sources=(dir,names)=>Object.fromEntries(names.map(name=>[name,readFileSync(resolve(root,dir,name),'utf8')]))
  const dir='retained-callable-wire/lexical-callable-fixtures/retained-reply'
  const artifact=compile(sources(dir,[entry,producer,'./barrel.mjs','./side.mjs']),entry).envelope,profile=required(artifact)
  assert.match(profile,/\+retained-reply-call$/)
  const original=sources('nested-reply-wire/lexical-callable-fixtures/nested-reply',[entry,left,right])
  const old=oldCompiler.compileNamespaceSourceMapping(original,entry),legacy=oldReader.requiredLinkedEnvelopeCapability(old.envelope)
  assert.equal(JSON.stringify(compile(original,entry)),JSON.stringify(old))
  assert.equal(required(old.envelope),legacy)
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const first={owner:producer,occurrence:1,site:1,fulfilled:true,value:2}
  const options=reject=>({exportRead,fixtureReplies:[first,reject?{owner:producer,occurrence:2,site:2,fulfilled:false}:
    {owner:producer,occurrence:2,site:2,fulfilled:true,value:1}]})
  const legacyOptions={exportRead,fixtureReplyBatch:[
    {owner:right,occurrence:1,fulfilled:true,value:9},{owner:left,occurrence:1,fulfilled:true,value:4},
  ]}
  assert.throws(()=>stepper(artifact,{exportRead,fixtureReplies:[first,{...options(false).fixtureReplies[1],site:1}]}),/inactive or stale/)
  const live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,plan,...extra){
      assert.equal(extra.length,0,'no caller retained lexical state')
      assert(['fulfill','reject'].includes(owner)&&reader===profile&&!live.has(owner),'wrong retained callable profile or owner')
      assert.deepEqual(plan,artifact,'wrong retained callable artifact')
      const receipt={owner,cursor:0,occurrence:0,site:0},machine=stepper(plan,options(owner==='reject'))
      live.set(owner,{machine,receipt})
      return receipt
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller retained lexical state')
      const held=live.get(owner)
      assert(held?.receipt,'no owned retained continuation')
      assert.deepEqual(receipt,held.receipt,'wrong retained callable permit')
      const record=held.machine.step()
      if(!record){held.receipt=null;return {done:true}}
      const frame=record.after.asyncClosureFrames[0],wait=record.after.suspendedAwaits[0]
      held.receipt={owner,cursor:receipt.cursor+1,occurrence:wait?.occurrence??0,site:wait?frame?.site??0:0}
      return {receipt:held.receipt,
        job:record.job.kind,site:record.job.site??0,
        visible:record.signals.filter(signal=>signal.kind==='observe').map(signal=>signal.value.value),
        nestedCount:record.after.asyncClosureFrames.filter(frame=>frame.nested!==undefined).length,
        allocationCount:record.signals.filter(signal=>signal.kind==='allocate-nested-callable').length,
        captures:record.after.capturedParameters.map(({value})=>value),
        writes:record.signals.filter(signal=>signal.kind==='write-parameter-cell').map(({before,after})=>[before,after]),
        port:record.after.cells.find(({id})=>id===exportRead.cell).contents.kind}
    }
    result(owner){
      const result=live.get(owner).machine.result()
      if(result.output)published.push(owner)
      return result
    }
    previous(reader,plan){
      assert.equal(reader,legacy);assert.deepEqual(plan,old.envelope)
      const current=stepper(plan,legacyOptions);while(current.step()){}
      return {old:oldReader.runLinkedModuleEnvelope(plan,legacyOptions),current:current.result()}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/retained-nested-callable'))
    await assert.rejects(async()=>rpc.open('fulfill',legacy,artifact),/wrong retained callable profile or owner/)
    await assert.rejects(async()=>rpc.open('fulfill',profile,old.envelope),/wrong retained callable artifact/)
    await assert.rejects(async()=>rpc.open('fulfill',profile,artifact,options(false)),/no caller retained lexical state/)
    const before=requests
    const opened=await Promise.all([rpc.open('fulfill',profile,artifact),rpc.open('reject',profile,artifact),rpc.previous(legacy,old.envelope)])
    assert.equal(requests-before,1)
    const legacyResult=opened.pop();assert.deepEqual(copy(legacyResult.old),copy(legacyResult.current));assert.equal(legacyResult.current.output.value,20)
    let edges=opened.map(receipt=>({receipt}))
    const histories=[[],[]]
    for(let i=0;i<3;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    assert.deepEqual(histories.map(history=>history.map(({nestedCount,allocationCount})=>[nestedCount,allocationCount])),
      [[[0,0],[0,0],[1,1]],[[0,0],[0,0],[1,1]]])
    for(const edge of edges){
      assert.deepEqual([edge.receipt.occurrence,edge.receipt.site,edge.port],[2,2,'uninitialized'])
      assert.deepEqual(edge.captures,[7]);assert.deepEqual(edge.writes,[])
      assert.deepEqual(Object.keys(edge).sort(),['allocationCount','captures','job','nestedCount','port','receipt','site','visible','writes'])
    }
    await assert.rejects(async()=>rpc.advance('fulfill',edges[1].receipt),/wrong retained callable permit/)
    await assert.rejects(async()=>rpc.advance('fulfill',histories[0][0].receipt),/wrong retained callable permit/)
    await assert.rejects(async()=>rpc.advance('fulfill',{...edges[0].receipt,site:1}),/wrong retained callable permit/)
    await assert.rejects(async()=>rpc.advance('fulfill',edges[0].receipt,{nestedCount:1}),/no caller retained lexical state/)
    await assert.rejects(async()=>rpc.result('fulfill'),/queued jobs/)
    for(let i=0;i<3;i++){
      edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
      edges.forEach((edge,n)=>histories[n].push(edge))
    }
    const secondBodies=histories.map(history=>history.find(edge=>edge.job==='resume-async-closure'&&edge.site===2))
    assert.deepEqual(copy(secondBodies.map(edge=>[edge.nestedCount,edge.captures,edge.writes,edge.port])),
      [[0,[10],[[7,10]],'uninitialized'],[0,[7],[],'uninitialized']])
    assert.deepEqual(published,[])
    const terminal=await Promise.all(['fulfill','reject'].map(owner=>rpc.result(owner)))
    assert.equal(terminal[0].output.value,10)
    assert.equal(terminal[1].status,'FixtureRejection');assert(!Object.hasOwn(terminal[1],'output'))
    for(const [i,mode] of ['fulfill','reject'].entries()){
      const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),mode],
        {timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}))
      const out=terminal[i]
      const trace=[],checkpoints=[]
      for(const edge of histories[i]){
        if(edge.job==='deliver-namespace-fixture')checkpoints.push([...trace])
        trace.push(...edge.visible)
      }
      assert.deepEqual({trace,checkpoints,awaits:checkpoints.length,...(out.output?{latest:out.output.value}:{reason:'fixture'})},native)
    }
    assert.deepEqual(published,['fulfill'])
  }finally{globalThis.fetch=saved}
})

test('registered Symbol spread emits distinct local labels and registered alias data without keys',async()=>{
  const {lowerSymbolSpread:lower,runSymbolSpread:run}=await load('symbol-spread-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('symbol-spread-wire/portable-ts.mjs')
  const object=await load('object-spread-wire/portable-accessor.mjs')
    const typed = key => `
      import type { SymbolData } from "./types.js";
      export function run(): unknown[] {
        const local: symbol = Symbol("same"), other: symbol = Symbol("same"),
          reg: symbol = Symbol.for("shared"), alias: symbol = Symbol.for("${key}"), hidden: symbol = Symbol("same");
        const source: SymbolData = {};
        Object.defineProperty(source, local, { value: 2, enumerable: true });
        Object.defineProperty(source, reg, { value: 3, enumerable: true });
        Object.defineProperty(source, other, { value: 4, enumerable: true });
        Object.defineProperty(source, hidden, { value: 5 });
        const copy: SymbolData = { ...source };
        const d = Object.getOwnPropertyDescriptor(copy, local)!;
        return [copy[local], copy[other], copy[alias], Object.hasOwn(copy, hidden), Object.keys(copy).length,
          Reflect.ownKeys(copy).map(k => k === local ? "local" : k === reg ? "reg" : k === other ? "other" : "unknown"),
          d.writable, d.enumerable, d.configurable];
      }`
    const emit = (source, shape = 'export type SymbolData = Record<symbol, number | undefined>;') => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': shape, './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /const copy = \{ \.\.\.source \};/)
      assert.doesNotMatch(javascript[entry], /import|SymbolData|: symbol|!/)
      return javascript[entry]
    }
    const native=key=>{
      const local = Symbol('same'), other = Symbol('same'), reg = Symbol.for('shared')
      const alias = Symbol.for(key), hidden = Symbol('same'), source = {}
      Object.defineProperty(source, local, { value: 2, enumerable: true })
      Object.defineProperty(source, reg, { value: 3, enumerable: true })
      Object.defineProperty(source, other, { value: 4, enumerable: true })
      Object.defineProperty(source, hidden, { value: 5 })
      const copy = { ...source }
      const d = Object.getOwnPropertyDescriptor(copy, local)
      return [copy[local], copy[other], copy[alias] ?? { kind: 'undefined' },
        Object.hasOwn(copy, hidden), Object.keys(copy).length,
        Reflect.ownKeys(copy).map(k => k === local ? 'local' : k === reg ? 'reg' : k === other ? 'other' : 'unknown'),
        d.writable, d.enumerable, d.configurable]
    }
  const old=object.lowerObjectSpread(`export function run(){
    const source={z:3,'10':4,get x(){observe('get');return 7;},'2':5};
    Object.defineProperty(source,'hidden',{value:9});
    const target={set x(n){observe('set');},first:1,...source,z:8};
    const d=Object.getOwnPropertyDescriptor(target,'x');
    return [Object.keys(target),target.z,d.value,d.writable,d.enumerable,d.configurable,Object.hasOwn(target,'hidden')];
  }`)
  const variants=['shared','different'].map(key=>({owner:key,artifact:lower(emit(typed(key)))}))
  const [a,b]=variants,forged={...a.artifact,symbols:['a','b',{},'c','d']}
  assert.throws(()=>run(forged),/Outside/)
  assert.throws(()=>lower(emit(typed('shared').replace(/\.map\(k => [^\n]+\),/,','))),/Outside/)
  const observed=[]
  const registry=createRegisteredArtifacts([...variants.map(({owner,artifact})=>({owner,artifact,profile:artifact.format,run(p){
    const out=run(p)
    assert(out.flat().every(v=>['number','boolean','string'].includes(typeof v)||v?.kind==='undefined'))
    observed.push(owner)
    return out
  }})),{owner:'ordinary',artifact:old,profile:old.format,run:object.runObjectSpread}])
  let requests=0
  class Endpoint extends RpcTarget{
    spread(owner,reader,artifact,...extra){
      assert.equal(extra.length,0,'no caller Symbol, registry or object')
      return registry.run(owner,reader,artifact)
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-symbol-spread'))
    await assert.rejects(async()=>rpc.spread(a.owner,a.artifact.format,b.artifact),/artifact differs/)
    await assert.rejects(async()=>rpc.spread(a.owner,a.artifact.format,forged),/artifact differs/)
    await assert.rejects(async()=>rpc.spread(a.owner,old.format,old),/unregistered artifact owner or profile/)
    await assert.rejects(async()=>rpc.spread(a.owner,a.artifact.format,a.artifact,{key:'local',registry:'shared'}),/no caller Symbol, registry or object/)
    assert.deepEqual(observed,[])
    const before=requests
    const results=await Promise.all([...variants,{owner:'ordinary',artifact:old}].map(({owner,artifact})=>
      rpc.spread(owner,artifact.format,artifact)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(results.pop()),{trace:['get'],result:[['2','10','x','first','z'],8,7,true,true,true,false]})
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify(["shared","different"].map('+native.toString()+')))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(results),expected)
    assert.deepEqual(copy(results),[3,{kind:'undefined'}].map(alias=>[
      2,4,alias,false,0,['local','reg','other'],true,true,true,
    ]))
    assert.deepEqual(observed,['shared','different'])
  }finally{globalThis.fetch=saved}
})

test('bounded recursive wire calls report native scalars and separate modeled frame order',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('recursion-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('recursion-wire/linked-module-envelope.mjs')
  const dir='recursion-wire/lexical-callable-fixtures/recursive',entry='./entry.mjs'
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const sources=(path,names)=>Object.fromEntries(names.map(name=>['./'+name+'.mjs',readFileSync(resolve(root,path,name+'.mjs'),'utf8')]))
  const original=sources(dir,['entry','side']),{envelope:artifact,manifest}=compile(original,entry),profile=required(artifact)
  assert.equal(manifest.capability,profile)
  assert.match(profile,/\+bounded-recursion\+/)
  const alternate=compile({...original,[entry]:original[entry].replace('left(3)','left(2)')},entry).envelope
  assert.notDeepEqual(artifact,alternate);assert.equal(required(alternate),profile)
  assert.throws(()=>compile({...original,[entry]:original[entry].replace('left(3)','left(4)')},entry),/bounded named recursive call/)
  assert.throws(()=>compile({...original,[entry]:original[entry].replace('left(n - 1)','left(n - 0)')},entry),/unit recursive decrease/)
  const forged=structuredClone(artifact)
  forged.modules.find(module=>module.url===entry).steps.find(op=>op[1]?.[0]==='call-recursive')[1][2]=4
  assert.throws(()=>stepper(forged,{exportRead}),/Invalid linked recursive argument/)
  const previous=[]
  for(const [prefix,example,parts] of [
    ['mixed-graph-wire','mixed-graph',['entry','producer','barrel','side']],
    ['nested-reply-wire','nested-reply',['entry','left','right']],
  ]){
    const earlierCompiler=await load(prefix+'/linked-source-manifest.mjs')
    const earlierReader=await load(prefix+'/linked-module-envelope.mjs')
    const source=sources(prefix+'/lexical-callable-fixtures/'+example,parts)
    const old=earlierCompiler.compileNamespaceSourceMapping(source,entry)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(old))
    const options={exportRead,...(example==='nested-reply'?{fixtureReplyBatch:[
      {owner:'./right.mjs',occurrence:1,fulfilled:true,value:9},{owner:'./left.mjs',occurrence:1,fulfilled:true,value:4},
    ]}:{})}
    previous.push({old:old.envelope,options,reader:earlierReader.requiredLinkedEnvelopeCapability(old.envelope),earlierReader})
  }
  let requests=0
  const recorded=[]
  class Endpoint extends RpcTarget{
    run(owner,reader,submitted,...args){
      assert.equal(args.length,0,'no caller recursion budget, callable or argument')
      assert(['depth3','depth2'].includes(owner)&&reader===profile,'wrong recursive reader or owner')
      const allowed=owner==='depth3'?artifact:alternate
      assert.deepEqual(submitted,allowed,'wrong authored recursive artifact')
      const machine=stepper(allowed,{exportRead}),frames=[]
      for(let record;(record=machine.step());)
        for(const {kind,closure,events} of record.signals)if(kind==='bounded-recursive-call')frames.push({closure,events})
      const result=machine.result()
      recorded.push(owner)
      return {trace:result.trace.map(([,value])=>value),latest:result.output.value,frames}
    }
    older(index,reader,plan){
      const {old,options,reader:expected,earlierReader}=previous[index]
      assert.equal(reader,expected);assert.deepEqual(plan,old)
      const active=stepper(plan,options);while(active.step()){}
      return {old:earlierReader.runLinkedModuleEnvelope(plan,options),current:active.result()}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/bounded-recursive-calls'))
    await assert.rejects(async()=>rpc.run('depth3',profile,forged),/wrong authored recursive artifact/)
    await assert.rejects(async()=>rpc.run('depth3',profile,alternate),/wrong authored recursive artifact/)
    await assert.rejects(async()=>rpc.run('depth3',previous[0].reader,artifact),/wrong recursive reader or owner/)
    await assert.rejects(async()=>rpc.run('depth3',profile,artifact,{limit:4,n:4}),/no caller recursion budget, callable or argument/)
    assert.deepEqual(recorded,[])
    const before=requests
    const [full,short,...prior]=await Promise.all([rpc.run('depth3',profile,artifact),rpc.run('depth2',profile,alternate)]
      .concat(previous.map(({old,reader},i)=>rpc.older(i,reader,old))))
    assert.equal(requests-before,1)
    for(const [i,value] of prior.entries()){
      assert.deepEqual(copy(value.old),copy(value.current));assert.equal(value.current.output.value,[16,20][i])
    }
    const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
    const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs')],opts))
    const otherNative=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      "const left=n=>n===0?2:3+left(n-1),right=n=>n===0?5:right(n-1)+2;console.log(JSON.stringify({trace:[9,left(2),right(1)],latest:right(3)}))"],opts))
    assert.deepEqual(copy({trace:full.trace,latest:full.latest}),native)
    assert.deepEqual(copy({trace:short.trace,latest:short.latest}),otherNative)
    assert.deepEqual(full.frames.map(({closure})=>closure),[entry+':left',entry+':right',entry+':right'])
    assert.deepEqual(copy(full.frames[0].events),[['enter',3],['literal',3,3],['enter',2],['literal',2,3],
      ['enter',1],['literal',1,3],['enter',0],['return',0,2],['return',1,5],['return',2,8],['return',3,11]])
    assert.deepEqual(copy(full.frames[1].events),[['enter',1],['enter',0],['return',0,5],['literal',1,2],['return',1,7]])
    assert.deepEqual(copy(short.frames[0].events),[['enter',2],['literal',2,3],['enter',1],['literal',1,3],['enter',0],
      ['return',0,2],['return',1,5],['return',2,8]])
    assert.deepEqual(recorded,['depth3','depth2'])
  }finally{globalThis.fetch=saved}
})

test('bounded ordinary cross-calls project native results and separate internal frame order',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('ordinary-call-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('ordinary-call-wire/linked-module-envelope.mjs')
  const dir='ordinary-call-wire/lexical-callable-fixtures/ordinary',entry='./entry.mjs'
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const sources=(path,names)=>Object.fromEntries(names.map(name=>['./'+name+'.mjs',readFileSync(resolve(root,path,name+'.mjs'),'utf8')]))
  const original=sources(dir,['entry','side']),{envelope:artifact,manifest}=compile(original,entry),profile=required(artifact)
  assert.equal(manifest.capability,profile)
  assert.match(profile,/\+bounded-ordinary-call\+/)
  const alternate=compile({...original,[entry]:original[entry].replace('4 + g(n + 2)','6 + g(n + 2)')},entry).envelope
  assert.notDeepEqual(artifact,alternate);assert.equal(required(alternate),profile)
  assert.deepEqual(manifest.sites.filter(site=>site.kind==='ordinary-callable').map(site=>site.cell),
    [entry+':g',entry+':f',entry+':h'])
  const forged=structuredClone(artifact)
  forged.modules.find(module=>module.url===entry).steps.find(op=>op[2]?.[0]==='bounded-ordinary-caller')[2][1]=entry+':f'
  assert.throws(()=>stepper(forged,{exportRead}),/initialized linked ordinary leaf/)
  const earlierCompiler=await load('recursion-wire/linked-source-manifest.mjs')
  const earlierReader=await load('recursion-wire/linked-module-envelope.mjs')
  const source=sources('recursion-wire/lexical-callable-fixtures/recursive',['entry','side'])
  const old=earlierCompiler.compileNamespaceSourceMapping(source,entry)
  assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(old))
  const previous=[{old:old.envelope,options:{exportRead},reader:earlierReader.requiredLinkedEnvelopeCapability(old.envelope),earlierReader}]
  let requests=0
  const recorded=[]
  class Endpoint extends RpcTarget{
    run(owner,reader,submitted,...args){
      assert.equal(args.length,0,'no caller callee, frame or argument')
      assert(['ordinary','alternate'].includes(owner)&&reader===profile,'wrong ordinary reader or owner')
      const allowed=owner==='ordinary'?artifact:alternate
      assert.deepEqual(submitted,allowed,'wrong authored ordinary artifact')
      const machine=stepper(allowed,{exportRead}),frames=[]
      for(let record;(record=machine.step());)
        for(const {kind,closure,events} of record.signals)if(kind==='bounded-ordinary-call')frames.push({closure,events})
      const result=machine.result()
      recorded.push(owner)
      return {trace:result.trace.map(([,value])=>value),latest:result.output.value,frames}
    }
    older(index,reader,plan){
      const {old,options,reader:expected,earlierReader}=previous[index]
      assert.equal(reader,expected);assert.deepEqual(plan,old)
      const active=stepper(plan,options);while(active.step()){}
      return {old:earlierReader.runLinkedModuleEnvelope(plan,options),current:active.result()}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/bounded-ordinary-calls'))
    await assert.rejects(async()=>rpc.run('ordinary',profile,forged),/wrong authored ordinary artifact/)
    await assert.rejects(async()=>rpc.run('ordinary',profile,alternate),/wrong authored ordinary artifact/)
    await assert.rejects(async()=>rpc.run('ordinary',previous[0].reader,artifact),/wrong ordinary reader or owner/)
    await assert.rejects(async()=>rpc.run('ordinary',profile,artifact,{callee:'./entry.mjs:f',argument:4}),/no caller callee, frame or argument/)
    assert.deepEqual(recorded,[])
    const before=requests
    const [full,short,...prior]=await Promise.all([rpc.run('ordinary',profile,artifact),rpc.run('alternate',profile,alternate)]
      .concat(previous.map(({old,reader},i)=>rpc.older(i,reader,old))))
    assert.equal(requests-before,1)
    for(const [i,value] of prior.entries()){
      assert.deepEqual(copy(value.old),copy(value.current));assert.equal(value.current.output.value,[11][i])
    }
    const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
    const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs')],opts))
    const otherNative=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      "const g=n=>n+5,f=n=>6+g(n+2),h=n=>g(n+3)+9;console.log(JSON.stringify({trace:[9,f(3),h(2),g(0),f(1)],latest:f(2)}))"],opts))
    assert.deepEqual(copy({trace:full.trace,latest:full.latest}),native)
    assert.deepEqual(copy({trace:short.trace,latest:short.latest}),otherNative)
    const f=entry+':f',g=entry+':g',h=entry+':h'
    assert.deepEqual(copy(full.frames[0].events),[['enter',f,3],['literal',f,4],['argument',g,5],
      ['enter',g,5],['return',g,10],['return',f,14]])
    assert.deepEqual(copy(full.frames[1].events),[['enter',h,2],['argument',g,5],['enter',g,5],
      ['return',g,10],['literal',h,9],['return',h,19]])
    assert.deepEqual(copy(short.frames[0].events),[['enter',f,3],['literal',f,6],['argument',g,5],
      ['enter',g,5],['return',g,10],['return',f,16]])
    assert.deepEqual(recorded,['ordinary','alternate'])
  }finally{globalThis.fetch=saved}
})

test('owned live Array.values wire distinguishes holes from permanent exhaustion',async()=>{
  const {lowerLiveArrayIterator:lower,beginLiveArrayIterator:begin,finishLiveArrayIterator:finish}=await load('live-array-wire/portable-array-spread.mjs')
  const {emitTypeScriptModuleArtifact}=await load('live-array-wire/portable-ts.mjs')
  const spread=await load('array-spread-wire/portable-array-spread.mjs'),map=await load('map-wire/portable-map.mjs')
    const typed = `
      import type { Slot } from "./types.js";
      declare function pause(label: "length"): Promise<number>;
      export async function run(): Promise<unknown[]> {
        const source: Slot[] = [4, , 6], alias: Slot[] = source;
        const it: ArrayIterator<Slot> = source.values();
        const first = it.next().value;
        const length: number = await pause("length");
        alias.length = length;
        alias.push(9);
        const a = it.next(), b = it.next(), c = it.next();
        alias.push(8);
        const later = it.next();
        return [first, a.value, a.done, b.value, b.done, c.value, c.done, later.value, later.done];
      }`
    const emit = source => {
      const { entry, javascript } = copy(emitTypeScriptModuleArtifact({
        './state.ts': 'export {};', './types.ts': 'export type Slot = number | undefined;', './entry.ts': source,
      }).moduleArtifact)
      assert.deepEqual(Object.keys(javascript), ['./entry.js'])
      assert.match(javascript[entry], /const length = await pause\("length"\);/)
      assert.doesNotMatch(javascript[entry], /import|Slot|ArrayIterator<|declare/)
      return javascript[entry]
    }

  const artifact=lower(emit(typed)),alternate=lower(emit(typed.replace('alias.push(8)','alias.push(7)')))
  assert.equal(alternate.format,artifact.format);assert.notDeepEqual(alternate,artifact)
  const oldSpread=spread.lowerArraySpread(`export function run(){
    const child={n:3};
    const source=[,null,child],alias=source;
    alias.push(child);
    const copy=[...source];
    child.n=7;
    source[1]=8;
    return [0 in source,0 in copy,copy[0]===undefined,copy[1]===null,source.length,copy.length,
      copy[2]===copy[3],copy[2]===child,copy[2].n,source===copy,source[1],copy[1]];
  }`)
  const oldMap=map.lowerMap('export function run(){const m=new Map();m.set(-0,"zero");m.set("0","string");return [m.size,Array.from(m.keys())];}')
  assert.throws(()=>lower(emit(typed.replace('source.values()','source.keys()'))),/Outside/)
  const lanes=new Map([0,1,2,3,4].map(length=>['length-'+length,length])),live=new Map(),published=[]
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,reader,plan,...extra){
      assert.equal(extra.length,0,'no caller array or cursor authority')
      assert(lanes.has(owner)&&reader===artifact.format&&!live.has(owner),'wrong live-array reader or owner')
      assert.deepEqual(plan,artifact,'wrong registered array iterator artifact')
      const frame=begin(plan),receipt={owner,reader,...frame.request}
      live.set(owner,{frame,receipt})
      return {first:frame.first,index:frame.index,done:frame.done,receipt}
    }
    resume(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller resize or cursor state')
      const held=live.get(owner)
      assert(held?.receipt,'no owned array length request')
      assert.deepEqual(receipt,held.receipt,'wrong live array permit')
      const result=finish(artifact,held.frame,{id:held.receipt.id,value:lanes.get(owner)})
      held.receipt=null
      published.push(owner)
      return result
    }
    old(reader,plan){
      if(reader===oldSpread.format){
        assert.deepEqual(plan,oldSpread)
        return spread.runArraySpread(plan)
      }
      assert.equal(reader,oldMap.format)
      assert.deepEqual(plan,oldMap)
      return map.runMap(plan)
    }
  }
  const native=async value=>{
    let release,expected
    const wait=new Promise(resolve=>{release=resolve})
    const ref=async()=>{
      const source=[4,,6],alias=source,it=source.values(),first=it.next().value
      alias.length=await wait;alias.push(9)
      const a=it.next(),b=it.next(),c=it.next()
      alias.push(8)
      const later=it.next()
      return [first,a.value,a.done,b.value,b.done,c.value,c.done,later.value,later.done].map(slot=>slot===undefined?{kind:'undefined'}:slot)
    }
    const execution=ref().then(value=>{expected=value})
    await Promise.resolve()
    if(expected!==undefined)throw Error('Array result published before resize')
    release(value)
    await execution
    return expected
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/live-array-values-owned-pause'))
    await assert.rejects(async()=>rpc.open('length-2',oldSpread.format,artifact),/wrong live-array reader or owner/)
    await assert.rejects(async()=>rpc.open('length-2',artifact.format,alternate),/wrong registered array iterator artifact/)
    await assert.rejects(async()=>rpc.open('length-2',artifact.format,artifact,{value:5}),/no caller array or cursor authority/)
    const before=requests
    const opened=await Promise.all([...lanes.keys()].map(owner=>rpc.open(owner,artifact.format,artifact))
      .concat(rpc.old(oldSpread.format,oldSpread),rpc.old(oldMap.format,oldMap)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(opened.pop()),[2,[0,'0']])
    assert.deepEqual(copy(opened.pop()),[false,true,true,true,4,4,true,true,7,false,8,null])
    for(const edge of opened){
      assert.deepEqual(copy([edge.first,edge.index,edge.done,edge.receipt.id,edge.receipt.label]),[4,1,false,0,'length'])
      assert.deepEqual(Object.keys(edge).sort(),['done','first','index','receipt'])
    }
    const held=live.get('length-2').frame
    assert.throws(()=>finish(artifact,{...held,index:0},{id:0,value:2}),/Outside/)
    assert.throws(()=>finish(artifact,held,{id:0,value:5}),/Outside/)
    await assert.rejects(async()=>rpc.resume('length-2',opened[1].receipt),/wrong live array permit/)
    await assert.rejects(async()=>rpc.resume('length-2',{...opened[2].receipt,id:1}),/wrong live array permit/)
    await assert.rejects(async()=>rpc.resume('length-2',opened[2].receipt,{value:4,index:0}),/no caller resize or cursor state/)
    assert.deepEqual(published,[])
    const output=await Promise.all(opened.map(({receipt})=>rpc.resume(receipt.owner,receipt)))
    const {execFileSync}=await import('node:child_process')
    const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      'console.log(JSON.stringify(await Promise.all([0,1,2,3,4].map('+native.toString()+'))))'],
      {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
    assert.deepEqual(copy(output),expected)
    const missing={kind:'undefined'}
    assert.deepEqual(copy(output[2]),[4,missing,false,9,false,missing,true,missing,true])
    assert.deepEqual(copy(output[4]),[4,missing,false,6,false,missing,false,9,false])
    await assert.rejects(async()=>rpc.resume('length-2',opened[2].receipt),/no owned array length request/)
    assert.deepEqual(published,[...lanes.keys()])
  }finally{globalThis.fetch=saved}
})

test('admitted ordinary scalar observations match native operand and call order on wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('effect-call-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('effect-call-wire/linked-module-envelope.mjs')
  const dir='effect-call-wire/lexical-callable-fixtures/effect-call',entry='./entry.mjs'
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const sources=(path,names)=>Object.fromEntries(names.map(name=>['./'+name+'.mjs',readFileSync(resolve(root,path,name+'.mjs'),'utf8')]))
  const original=sources(dir,['entry','side']),{envelope:artifact,manifest}=compile(original,entry),profile=required(artifact)
  assert.equal(manifest.capability,profile)
  assert.match(profile,/\+call-observations\+bounded-ordinary-call\+/)
  const alternate=compile({...original,[entry]:original[entry].replaceAll('observe(40)','observe(41)')},entry).envelope
  assert.notDeepEqual(artifact,alternate);assert.equal(required(alternate),profile)
  const forged=structuredClone(artifact)
  forged.modules.find(module=>module.url===entry).steps.find(op=>op[2]?.[0]==='bounded-ordinary-caller')[2][5]='effect'
  assert.throws(()=>stepper(forged,{exportRead}),/linked defining callable declaration/)
  assert.throws(()=>compile({...original,[entry]:original[entry].replace('observe(50)','other(50)')},entry),/scalar observation sequence/)
  const previous=[]
  for(const [prefix,fixture] of [['ordinary-call-wire','ordinary'],['recursion-wire','recursive']]){
    const earlierCompiler=await load(prefix+'/linked-source-manifest.mjs')
    const earlierReader=await load(prefix+'/linked-module-envelope.mjs')
    const source=sources(prefix+'/lexical-callable-fixtures/'+fixture,['entry','side'])
    const old=earlierCompiler.compileNamespaceSourceMapping(source,entry)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(old))
    previous.push({old:old.envelope,options:{exportRead},reader:earlierReader.requiredLinkedEnvelopeCapability(old.envelope),earlierReader})
  }
  let requests=0
  const recorded=[]
  class Endpoint extends RpcTarget{
    run(owner,reader,submitted,...args){
      assert.equal(args.length,0,'no caller observation or host operation')
      assert(['ordinary','alternate'].includes(owner)&&reader===profile,'wrong observation reader or owner')
      const allowed=owner==='ordinary'?artifact:alternate
      assert.deepEqual(submitted,allowed,'wrong observation artifact')
      const machine=stepper(allowed,{exportRead}),frames=[]
      assert(machine.snapshot().cells.every(({contents})=>contents.kind==='uninitialized'))
      for(let record;(record=machine.step());)
        for(const {kind,closure,events} of record.signals)if(kind==='bounded-ordinary-call')frames.push({closure,events})
      const result=machine.result()
      recorded.push(owner)
      return {trace:result.trace.map(([,value])=>value),latest:result.output.value,frames}
    }
    older(index,reader,plan){
      const {old,options,reader:expected,earlierReader}=previous[index]
      assert.equal(reader,expected);assert.deepEqual(plan,old)
      const active=stepper(plan,options);while(active.step()){}
      return {old:earlierReader.runLinkedModuleEnvelope(plan,options),current:active.result()}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/ordinary-observation-order'))
    await assert.rejects(async()=>rpc.run('ordinary',profile,forged),/wrong observation artifact/)
    await assert.rejects(async()=>rpc.run('ordinary',profile,alternate),/wrong observation artifact/)
    await assert.rejects(async()=>rpc.run('ordinary',previous[0].reader,artifact),/wrong observation reader or owner/)
    await assert.rejects(async()=>rpc.run('ordinary',profile,artifact,{operation:'other',value:50}),/no caller observation or host operation/)
    assert.deepEqual(recorded,[])
    const before=requests
    const [full,short,...prior]=await Promise.all([rpc.run('ordinary',profile,artifact),rpc.run('alternate',profile,alternate)]
      .concat(previous.map(({old,reader},i)=>rpc.older(i,reader,old))))
    assert.equal(requests-before,1)
    for(const [i,value] of prior.entries()){
      assert.deepEqual(copy(value.old),copy(value.current));assert.equal(value.current.output.value,[13,11][i])
    }
    const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
    const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs')],opts))
    const otherNative=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      "const trace=[9],observe=x=>trace.push(x),g=n=>{observe(n);return n+5},f=n=>(observe(41),4)+g((observe(50),n+2)),h=n=>g((observe(60),n+3))+(observe(70),9);observe(f(3));observe(h(2));const latest=f(2);console.log(JSON.stringify({trace,latest}))"],opts))
    assert.deepEqual(copy({trace:full.trace,latest:full.latest}),native)
    assert.deepEqual(copy({trace:short.trace,latest:short.latest}),otherNative)
    assert.deepEqual(copy(full.trace),[9,40,50,5,14,60,5,70,19,40,50,4])
    assert.deepEqual(copy(short.trace),[9,41,50,5,14,60,5,70,19,41,50,4])
    assert.equal(full.latest,13);assert.equal(short.latest,13)
    assert.deepEqual(recorded,['ordinary','alternate'])
  }finally{globalThis.fetch=saved}
})

test('four-frame call DAG projects native scalar order and rejects a fifth frame before effects',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('call-dag-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper,requiredLinkedEnvelopeCapability:required}=await load('call-dag-wire/linked-module-envelope.mjs')
  const dir='call-dag-wire/lexical-callable-fixtures/call-dag',entry='./entry.mjs'
  const exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const sources=(path,names)=>Object.fromEntries(names.map(name=>['./'+name+'.mjs',readFileSync(resolve(root,path,name+'.mjs'),'utf8')]))
  const original=sources(dir,['entry','side']),{envelope:artifact,manifest}=compile(original,entry),profile=required(artifact)
  assert.equal(manifest.capability,profile)
  assert.match(profile,/\+bounded-ordinary-dag\+call-observations\+bounded-ordinary-call\+/)
  const alternate=compile({...original,[entry]:original[entry].replace('observe(80)','observe(81)')},entry).envelope
  assert.notDeepEqual(artifact,alternate);assert.equal(required(alternate),profile)
  const forged=structuredClone(artifact)
  forged.modules.find(module=>module.url===entry).steps.find(op=>op[1]===entry+':g')[2][1]=entry+':top'
  assert.throws(()=>stepper(forged,{exportRead}),/linked ordinary callee within depth 4/)
  assert.throws(()=>compile({...original,[entry]:original[entry].replace('observe(top(1))',
    'const extra = (n) => 3 + top(n + 1)\nobserve(extra(1))')},entry),/callee within depth 4/)
  const previous=[]
  for(const [prefix,fixture] of [['effect-call-wire','effect-call'],['ordinary-call-wire','ordinary']]){
    const earlierCompiler=await load(prefix+'/linked-source-manifest.mjs')
    const earlierReader=await load(prefix+'/linked-module-envelope.mjs')
    const source=sources(prefix+'/lexical-callable-fixtures/'+fixture,['entry','side'])
    const old=earlierCompiler.compileNamespaceSourceMapping(source,entry)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(old))
    previous.push({old:old.envelope,options:{exportRead},reader:earlierReader.requiredLinkedEnvelopeCapability(old.envelope),earlierReader})
  }
  let requests=0
  const recorded=[]
  class Endpoint extends RpcTarget{
    run(owner,reader,submitted,...args){
      assert.equal(args.length,0,'no caller observation or host operation')
      assert(['ordinary','alternate'].includes(owner)&&reader===profile,'wrong observation reader or owner')
      const allowed=owner==='ordinary'?artifact:alternate
      assert.deepEqual(submitted,allowed,'wrong observation artifact')
      const machine=stepper(allowed,{exportRead}),frames=[]
      assert(machine.snapshot().cells.every(({contents})=>contents.kind==='uninitialized'))
      for(let record;(record=machine.step());)
        for(const {kind,closure,events} of record.signals)if(kind==='bounded-ordinary-call')frames.push({closure,events})
      const result=machine.result()
      recorded.push(owner)
      return {trace:result.trace.map(([,value])=>value),latest:result.output.value,frames}
    }
    older(index,reader,plan){
      const {old,options,reader:expected,earlierReader}=previous[index]
      assert.equal(reader,expected);assert.deepEqual(plan,old)
      const active=stepper(plan,options);while(active.step()){}
      return {old:earlierReader.runLinkedModuleEnvelope(plan,options),current:active.result()}
    }
  }
  const saved=globalThis.fetch,endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/bounded-four-frame-call-dag'))
    await assert.rejects(async()=>rpc.run('ordinary',profile,forged),/wrong observation artifact/)
    await assert.rejects(async()=>rpc.run('ordinary',profile,alternate),/wrong observation artifact/)
    await assert.rejects(async()=>rpc.run('ordinary',previous[0].reader,artifact),/wrong observation reader or owner/)
    await assert.rejects(async()=>rpc.run('ordinary',profile,artifact,{operation:'other',value:50}),/no caller observation or host operation/)
    assert.deepEqual(recorded,[])
    const before=requests
    const [full,short,...prior]=await Promise.all([rpc.run('ordinary',profile,artifact),rpc.run('alternate',profile,alternate)]
      .concat(previous.map(({old,reader},i)=>rpc.older(i,reader,old))))
    assert.equal(requests-before,1)
    for(const [i,value] of prior.entries()){
      assert.deepEqual(copy(value.old),copy(value.current));assert.equal(value.current.output.value,[13,13][i])
    }
    const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
    const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs')],opts))
    const otherNative=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
      "const trace=[9],observe=x=>trace.push(x),leaf=n=>{observe(n);return n+5},g=n=>leaf((observe(60),n+3))+(observe(70),9),f=n=>(observe(40),4)+g((observe(50),n+2)),top=n=>f((observe(81),n+1))+(observe(90),2);observe(top(1));observe(g(0));const latest=f(2);console.log(JSON.stringify({trace,latest}))"],opts))
    assert.deepEqual(copy({trace:full.trace,latest:full.latest}),native)
    assert.deepEqual(copy({trace:short.trace,latest:short.latest}),otherNative)
    assert.deepEqual(copy(full.trace),[9,80,40,50,60,7,70,90,27,60,3,70,17,40,50,60,7,70])
    assert.deepEqual(copy(short.trace),[9,81,40,50,60,7,70,90,27,60,3,70,17,40,50,60,7,70])
    assert.deepEqual(full.frames[0].events.filter(([kind])=>kind==='enter').map(([,id])=>id),['top','f','g','leaf'].map(name=>entry+':'+name))
    assert.equal(full.latest,25);assert.equal(short.latest,25)
    assert.deepEqual(recorded,['ordinary','alternate'])
  }finally{globalThis.fetch=saved}
})

test('owned argument spread takes its snapshot between leading mutation and trailing push',async()=>{
  const reader=await load('argument-spread-wire/portable-array-spread.mjs')
  const legacy=await load('live-array-wire/portable-array-spread.mjs')
  const {emitTypeScriptModuleArtifact}=await load('argument-spread-wire/portable-ts.mjs')
  const typed=`import type { Slot } from "./types.js";
    declare function pause(label: "lead"): Promise<number>;
    export async function run(): Promise<unknown[]> {
      const collect = (...args: Slot[]): Slot[] => args;
      const source: Slot[] = [, null, 6], alias: Slot[] = source;
      const result = collect((alias[2] = await pause("lead")), ...source, (alias.push(8), 9));
      return [result.length, result[0], 1 in result, result[1] === undefined, result[2] === null,
        result[3], result[4], source.length, source[3]];
    }`
  const emit=source=>{
    const {entry,javascript}=emitTypeScriptModuleArtifact({
      './state.ts':'export {};','./types.ts':'export type Slot = number | null | undefined;','./entry.ts':source,
    }).moduleArtifact
    assert.deepEqual(Object.keys(javascript),['./entry.js'])
    return javascript[entry]
  }
  const artifact=reader.lowerArgumentSpread(emit(typed))
  const substitute=reader.lowerArgumentSpread(emit(typed.replace('alias.push(8)','alias.push(7)')))
  assert.equal(substitute.format,artifact.format)
  assert.notDeepEqual(substitute,artifact)
  assert.throws(()=>reader.lowerArgumentSpread(emit(typed.replace('...source,','...source.values(),'))),/Outside/)
  const priorSource=`export async function run(){
    const source = [4,,6], alias = source;
    const it = source.values();
    const first = it.next().value;
    const length = await pause("length");
    alias.length = length;
    alias.push(9);
    const a = it.next(), b = it.next(), c = it.next();
    alias.push(8);
    const later = it.next();
    return [first, a.value, a.done, b.value, b.done, c.value, c.done, later.value, later.done];
  }`
  const old=legacy.lowerLiveArrayIterator(priorSource)
  assert.deepEqual(reader.lowerLiveArrayIterator(priorSource),old)
  const held=new Map(),published=[],lanes=new Map([['zero',0],['fifteen',15]])
  let requests=0
  class Endpoint extends RpcTarget{
    open(owner,format,plan,...extra){
      assert.equal(extra.length,0,'no caller source or iterator state')
      assert(lanes.has(owner)&&format===artifact.format&&!held.has(owner),'wrong argument spread reader or owner')
      assert.deepEqual(plan,artifact,'wrong registered argument spread artifact')
      const frame=reader.beginArgumentSpread(artifact),receipt={owner,format,...frame.request}
      held.set(owner,{frame,receipt})
      return {receipt,initialThird:frame.initialThird}
    }
    resume(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller checkpoint or reply value')
      const active=held.get(owner)
      assert(active?.receipt,'no owned argument spread request')
      assert.deepEqual(receipt,active.receipt,'wrong argument spread receipt')
      const out=reader.finishArgumentSpread(artifact,active.frame,{id:receipt.id,value:lanes.get(owner)})
      active.receipt=null
      published.push(owner)
      return out
    }
    prior(format,plan){
      assert.equal(format,old.format)
      assert.deepEqual(plan,old)
      const frame=reader.beginLiveArrayIterator(old),reply={id:frame.request.id,value:2}
      const out=reader.finishLiveArrayIterator(old,frame,reply)
      assert.deepEqual(out,legacy.finishLiveArrayIterator(old,legacy.beginLiveArrayIterator(old),reply))
      return out
    }
  }
  const native=async value=>{
    let release
    const trace=[], source=[,null,6],alias=source
    const collect=(...args)=>{trace.push('collect');return args}
    const pause=()=>{trace.push('lead');return new Promise(resolve=>{release=resolve})}
    const pending=(async()=>collect((alias[2]=await pause()),...source,(trace.push('trailing'),alias.push(8),9)))()
    if(trace.join()!=='lead'||source.length!==3||source[2]!==6||0 in source)throw Error('effect before reply')
    release(value)
    const result=await pending
    return {trace,public:[result.length,result[0],1 in result,result[1]===undefined,result[2]===null,
      result[3],result[4],source.length,source[3]]}
  }
  const {execFileSync}=await import('node:child_process')
  const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
    'console.log(JSON.stringify(await Promise.all([0,15].map('+native.toString()+'))))'],
    {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
  for(const entry of expected)assert.deepEqual(entry.trace,['lead','trailing','collect'])
  const saved=globalThis.fetch, endpoint=new Endpoint()
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-argument-spread'))
    await assert.rejects(async()=>rpc.open('zero',old.format,artifact),/wrong argument spread reader or owner/)
    await assert.rejects(async()=>rpc.open('zero',artifact.format,substitute),/wrong registered argument spread artifact/)
    assert.equal(held.size,0)
    const before=requests
    const [zero,fifteen,prior]=await Promise.all([rpc.open('zero',artifact.format,artifact),
      rpc.open('fifteen',artifact.format,artifact),rpc.prior(old.format,old)])
    assert.equal(requests-before,1)
    assert.deepEqual(copy(prior),[4,{kind:'undefined'},false,9,false,{kind:'undefined'},true,{kind:'undefined'},true])
    for(const edge of [zero,fifteen]){
      assert.deepEqual(Object.keys(edge).sort(),['initialThird','receipt'])
      assert.equal(edge.initialThird,6)
      assert.equal(edge.receipt.label,'lead')
    }
    await assert.rejects(async()=>rpc.resume('zero',fifteen.receipt),/wrong argument spread receipt/)
    await assert.rejects(async()=>rpc.resume('zero',zero.receipt,{value:15}),/no caller checkpoint or reply value/)
    assert.deepEqual(published,[])
    const results=copy(await Promise.all([rpc.resume('zero',zero.receipt),rpc.resume('fifteen',fifteen.receipt)]))
    assert.deepEqual(results,expected.map(entry=>entry.public))
    assert.deepEqual(results,[[5,0,true,true,true,0,9,4,8],[5,15,true,true,true,15,9,4,8]])
    await assert.rejects(async()=>rpc.resume('zero',zero.receipt),/no owned argument spread request/)
    assert.deepEqual(published,['zero','fifteen'])
  }finally{globalThis.fetch=saved}
})

test('paired operand calls retain native ordering even when swapped operands give the same result',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('paired-call-wire/linked-source-manifest.mjs')
  const reader=await load('paired-call-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',exportRead={module:entry,export:'latest',cell:entry+':latest',type:'number'}
  const read=(prefix,fixture)=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,prefix,'lexical-callable-fixtures',fixture,name+'.mjs'),'utf8')]))
  const original=read('paired-call-wire','paired-calls')
  const swapped={...original,[entry]:original[entry].replace('g(n + 2) + h(n + 1)','h(n + 1) + g(n + 2)')}
  const lanes=new Map([['original',compile(original,entry).envelope],['swapped',compile(swapped,entry).envelope]])
  assert.notDeepEqual(lanes.get('original'),lanes.get('swapped'))
  const capability=reader.requiredLinkedEnvelopeCapability(lanes.get('original'))
  assert.match(capability,/\+bounded-paired-calls\+/)
  assert.equal(reader.requiredLinkedEnvelopeCapability(lanes.get('swapped')),capability)
  const legacy=new Map()
  for(const [prefix,fixture] of [['call-dag-wire','call-dag'],['effect-call-wire','effect-call']]){
    const old=await load(prefix+'/linked-module-envelope.mjs')
    const {compileNamespaceSourceMapping:oldCompile}=await load(prefix+'/linked-source-manifest.mjs')
    const source=read(prefix,fixture),compiled=oldCompile(source,entry)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(compiled))
    legacy.set(fixture,{artifact:compiled.envelope,capability:old.requiredLinkedEnvelopeCapability(compiled.envelope),
      expected:old.runLinkedModuleEnvelope(compiled.envelope,{exportRead})})
  }
  const published=[]
  class Endpoint extends RpcTarget{
    run(owner,requested,artifact,...extra){
      assert.equal(extra.length,0,'no caller callable or mode')
      const lane=legacy.get(owner)??{artifact:lanes.get(owner),capability}
      assert(lane.artifact&&requested===lane.capability,'wrong paired-call reader or owner')
      assert.deepEqual(artifact,lane.artifact,'wrong registered paired-call artifact')
      const output=reader.runLinkedModuleEnvelope(lane.artifact,{exportRead})
      published.push(owner)
      return {trace:output.trace.map(([,value])=>value),latest:output.output.value}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}},endpoint=new Endpoint()
  const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
    resolve(root,'paired-call-wire/lexical-callable-fixtures/paired-calls/native.mjs')],opts))
  const alternate=JSON.parse(execFileSync('node',['--max-old-space-size=32','-e',
    'const trace=[9],observe=x=>trace.push(x),g=n=>{observe(n);return n+5},h=n=>{observe(n);return n+9},f=n=>h(n+1)+g(n+2),pair=n=>f(n)+f(n+1);observe(f(3));observe(pair(0));console.log(JSON.stringify({trace,latest:pair(1)}))'],opts))
  assert.equal(native.latest,alternate.latest)
  assert.notDeepEqual(native.trace,alternate.trace)
  const save=globalThis.fetch;let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/paired-call-order'))
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('swapped')),/wrong registered paired-call artifact/)
    await assert.rejects(async()=>rpc.run('original',legacy.get('call-dag').capability,lanes.get('original')),/wrong paired-call reader/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('original'),{order:'reverse'}),/no caller callable or mode/)
    assert.deepEqual(published,[])
    const before=requests
    const received=copy(await Promise.all([...lanes].map(([name,plan])=>rpc.run(name,capability,plan))
      .concat([...legacy].map(([name,lane])=>rpc.run(name,lane.capability,lane.artifact)))))
    assert.equal(requests-before,1)
    assert.deepEqual(received,[native,alternate,...[...legacy.values()].map(({expected})=>({
      trace:expected.trace.map(([,value])=>value),latest:expected.output.value,
    }))])
    assert.deepEqual(received[0].trace.slice(0,3),[9,5,4])
    assert.deepEqual(received[1].trace.slice(0,3),[9,4,5])
    assert.deepEqual(published,['original','swapped','call-dag','effect-call'])
  }finally{globalThis.fetch=save}
})

test('conditional calls execute only the selected branch on the pinned wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('conditional-call-wire/linked-source-manifest.mjs')
  const reader=await load('conditional-call-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',exportRead={module:entry,export:'latest',cell:entry+':latest',type:'number'}
  const read=(prefix,fixture)=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,prefix,'lexical-callable-fixtures',fixture,name+'.mjs'),'utf8')]))
  const original=read('conditional-call-wire','conditional-call')
  const modified={...original,[entry]:original[entry].replace('both(n + 1)','both(n + 2)')}
  const lanes=new Map([['original',compile(original,entry).envelope],['modified',compile(modified,entry).envelope]])
  assert.notDeepEqual(lanes.get('original'),lanes.get('modified'))
  const capability=reader.requiredLinkedEnvelopeCapability(lanes.get('original'))
  assert.match(capability,/\+bounded-call-choice\+bounded-paired-calls\+/)
  assert.equal(reader.requiredLinkedEnvelopeCapability(lanes.get('modified')),capability)
  const legacy=new Map()
  for(const [prefix,fixture] of [['paired-call-wire','paired-calls'],['ordinary-call-wire','ordinary']]){
    const old=await load(prefix+'/linked-module-envelope.mjs')
    const {compileNamespaceSourceMapping:oldCompile}=await load(prefix+'/linked-source-manifest.mjs')
    const source=read(prefix,fixture),compiled=oldCompile(source,entry)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(compiled))
    legacy.set(fixture,{artifact:compiled.envelope,capability:old.requiredLinkedEnvelopeCapability(compiled.envelope),
      expected:old.runLinkedModuleEnvelope(compiled.envelope,{exportRead})})
  }
  const published=[]
  class Endpoint extends RpcTarget{
    run(owner,requested,artifact,...extra){
      assert.equal(extra.length,0,'no caller callable or mode')
      const lane=legacy.get(owner)??{artifact:lanes.get(owner),capability}
      assert(lane.artifact&&requested===lane.capability,'wrong conditional-call reader or owner')
      assert.deepEqual(artifact,lane.artifact,'wrong registered conditional-call artifact')
      const output=reader.runLinkedModuleEnvelope(lane.artifact,{exportRead})
      published.push(owner)
      return {trace:output.trace.map(([,value])=>value),latest:output.output.value}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}},endpoint=new Endpoint()
  const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
    resolve(root,'conditional-call-wire/lexical-callable-fixtures/conditional-call/native.mjs')],opts))
  const alternate=JSON.parse(execFileSync('node',['--max-old-space-size=32','-e',
    'const trace=[9],observe=x=>trace.push(x),g=n=>{observe(n);return n+5},h=n=>{observe(n);return n+9},both=n=>g(n+5)+h(n+7),f=n=>n<2?g(n+3):both(n+2);observe(f(1));observe(f(2));console.log(JSON.stringify({trace,latest:f(0)}))'],opts))
  assert.equal(native.latest,alternate.latest)
  assert.notDeepEqual(native.trace,alternate.trace)
  const save=globalThis.fetch;let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/conditional-call-order'))
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('modified')),/wrong registered conditional-call artifact/)
    await assert.rejects(async()=>rpc.run('original',legacy.get('paired-calls').capability,lanes.get('original')),/wrong conditional-call reader/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('original'),{order:'reverse'}),/no caller callable or mode/)
    assert.deepEqual(published,[])
    const before=requests
    const received=copy(await Promise.all([...lanes].map(([name,plan])=>rpc.run(name,capability,plan))
      .concat([...legacy].map(([name,lane])=>rpc.run(name,lane.capability,lane.artifact)))))
    assert.equal(requests-before,1)
    assert.deepEqual(received,[native,alternate,...[...legacy.values()].map(({expected})=>({
      trace:expected.trace.map(([,value])=>value),latest:expected.output.value,
    }))])
    assert.deepEqual(received[0].trace,[9,4,9,8,10,32,3])
    assert.deepEqual(received[1].trace,[9,4,9,9,11,34,3])
    assert.deepEqual(published,['original','modified','paired-calls','ordinary'])
  }finally{globalThis.fetch=save}
})

test('typed call trees compose lazy branches and nested call operands on the pinned wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('expression-call-wire/linked-source-manifest.mjs')
  const reader=await load('expression-call-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',exportRead={module:entry,export:'latest',cell:entry+':latest',type:'number'}
  const read=(prefix,fixture)=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,prefix,'lexical-callable-fixtures',fixture,name+'.mjs'),'utf8')]))
  const original=read('expression-call-wire','expression-call')
  const modified={...original,[entry]:original[entry].replace('g(h(n + 2))','g(h(n + 3))')}
  const lanes=new Map([['original',compile(original,entry).envelope],['modified',compile(modified,entry).envelope]])
  assert.notDeepEqual(lanes.get('original'),lanes.get('modified'))
  const capability=reader.requiredLinkedEnvelopeCapability(lanes.get('original'))
  assert.match(capability,/\+bounded-expression-tree\+/)
  assert.equal(reader.requiredLinkedEnvelopeCapability(lanes.get('modified')),capability)
  const forged=structuredClone(lanes.get('original'))
  const body=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':f')[2][1]
  body[3][2]=['less',['argument'],['number',4]]
  assert.throws(()=>reader.createLinkedModuleStepper(forged,{exportRead}),/linked defining callable declaration/)
  assert.throws(()=>compile({...original,[entry]:original[entry].replace('g(h(n + 2))','g(ambient(n + 2))')},entry),
    /linked|bounded|ordinary/i)
  const legacy=new Map()
  for(const [prefix,fixture] of [['conditional-call-wire','conditional-call'],['paired-call-wire','paired-calls'],['ordinary-call-wire','ordinary']]){
    const old=await load(prefix+'/linked-module-envelope.mjs')
    const {compileNamespaceSourceMapping:oldCompile}=await load(prefix+'/linked-source-manifest.mjs')
    const source=read(prefix,fixture),compiled=oldCompile(source,entry)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(compiled))
    legacy.set(fixture,{artifact:compiled.envelope,capability:old.requiredLinkedEnvelopeCapability(compiled.envelope),
      expected:old.runLinkedModuleEnvelope(compiled.envelope,{exportRead})})
  }
  const published=[]
  class Endpoint extends RpcTarget{
    run(owner,requested,artifact,...extra){
      assert.equal(extra.length,0,'no caller callable or mode')
      const lane=legacy.get(owner)??{artifact:lanes.get(owner),capability}
      assert(lane.artifact&&requested===lane.capability,'wrong expression-call reader or owner')
      assert.deepEqual(artifact,lane.artifact,'wrong registered expression-call artifact')
      const output=reader.runLinkedModuleEnvelope(lane.artifact,{exportRead})
      published.push(owner)
      return {trace:output.trace.map(([,value])=>value),latest:output.output.value}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}},endpoint=new Endpoint()
  const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
    resolve(root,'expression-call-wire/lexical-callable-fixtures/expression-call/native.mjs')],opts))
  const alternate=JSON.parse(execFileSync('node',['--max-old-space-size=32','-e',
    'const trace=[9],observe=x=>trace.push(x),g=n=>{observe(n);return n+5},h=n=>{observe(n);return n+9},f=n=>n<2?g(n+2)+h(n+1):g(h(n+3));observe(f(1));observe(f(2));console.log(JSON.stringify({trace,latest:f(0)}))'],opts))
  assert.equal(native.latest,alternate.latest)
  assert.notDeepEqual(native.trace,alternate.trace)
  const save=globalThis.fetch;let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/typed-call-expressions'))
    await assert.rejects(async()=>rpc.run('original',capability,forged),/wrong registered expression-call artifact/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('modified')),/wrong registered expression-call artifact/)
    await assert.rejects(async()=>rpc.run('original',legacy.get('paired-calls').capability,lanes.get('original')),/wrong expression-call reader/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('original'),{order:'reverse'}),/no caller callable or mode/)
    assert.deepEqual(published,[])
    const before=requests
    const received=copy(await Promise.all([...lanes].map(([name,plan])=>rpc.run(name,capability,plan))
      .concat([...legacy].map(([name,lane])=>rpc.run(name,lane.capability,lane.artifact)))))
    assert.equal(requests-before,1)
    assert.deepEqual(received,[native,alternate,...[...legacy.values()].map(({expected})=>({
      trace:expected.trace.map(([,value])=>value),latest:expected.output.value,
    }))])
    assert.deepEqual(received[0].trace,[9,3,2,19,4,13,18,2,1])
    assert.deepEqual(received[1].trace,[9,3,2,19,5,14,19,2,1])
    assert.deepEqual(published,['original','modified','conditional-call','paired-calls','ordinary'])
  }finally{globalThis.fetch=save}
})

test('strict argument spread applies defaults without mutating original argument slots over wire',async()=>{
  const runtime=await load('default-spread-wire/portable-array-spread.mjs')
  const older=await load('argument-spread-wire/portable-array-spread.mjs')
  const {emitTypeScriptModuleArtifact}=await load('default-spread-wire/portable-ts.mjs')
  const typed=`import type { Args, Slot } from "./types.js";
    export function run(): unknown[][] {
      function collect(a: Slot = 2, b: Slot = a as number + 3, ...tail: Slot[]): unknown[] {
        const prior = arguments[0];
        a = 8;
        return [prior, arguments[0], b, tail.length, 0 in tail, tail[0] === undefined,
          tail[1] === null, arguments.length, 0 in arguments, a];
      }
      const sparse: Args = [, , , null], nulls: Args = [null, null, , null];
      return [collect(...sparse), collect(...nulls), collect()];
    }`
  const emit=source=>{
    const {entry,javascript}=emitTypeScriptModuleArtifact({
      './state.ts':'export {};','./types.ts':'export type Slot = number | null | undefined; export type Args = [a?: Slot, b?: Slot, ...rest: Slot[]];',
      './entry.ts':source,
    }).moduleArtifact
    assert.deepEqual(Object.keys(javascript),['./entry.js'])
    return javascript[entry]
  }
  const plan=runtime.lowerDefaultsFromSpread(emit(typed))
  const alt=runtime.lowerDefaultsFromSpread(emit(typed.replace('a = 8','a = 9')))
  assert.notDeepEqual(plan,alt)
  assert.throws(()=>emit(typed.replace('a as number + 3','a + 3')),
    error=>error.phase==='typecheck'&&error.codes.includes(18047))
  assert.throws(()=>runtime.runDefaultsFromSpread({...plan,first:null}),/Outside/)
  const old=older.lowerArgumentSpread(`export async function run(){
    const collect=(...args)=>args;const source=[,null,6],alias=source;
    const result=collect((alias[2]=await pause('lead')),...source,(alias.push(8),9));
    return [result.length,result[0],1 in result,result[1]===undefined,result[2]===null,result[3],result[4],source.length,source[3]];
  }`)
  const iterator=older.lowerLiveArrayIterator(`export async function run(){
    const source=[4,,6],alias=source;const it=source.values();const first=it.next().value;
    const length=await pause("length");alias.length=length;alias.push(9);
    const a=it.next(),b=it.next(),c=it.next();alias.push(8);const later=it.next();
    return [first,a.value,a.done,b.value,b.done,c.value,c.done,later.value,later.done];
  }`)
  const registrations=new Map([['original',plan],['alternate',alt],['spread',old],['iterator',iterator]])
  const published=[]
  class Endpoint extends RpcTarget{
    run(owner,format,submitted,...extra){
      const artifact=registrations.get(owner)
      assert.equal(extra.length,0,'no caller arguments object or cursor')
      assert(artifact&&artifact.format===format,'wrong default spread reader')
      assert.deepEqual(submitted,artifact,'wrong registered default spread artifact')
      let output
      if(owner==='spread'){
        const frame=runtime.beginArgumentSpread(artifact),reply={id:frame.request.id,value:15}
        output=runtime.finishArgumentSpread(artifact,frame,reply)
        assert.deepEqual(output,older.finishArgumentSpread(artifact,older.beginArgumentSpread(artifact),reply))
      }else if(owner==='iterator'){
        const frame=runtime.beginLiveArrayIterator(artifact),reply={id:frame.request.id,value:2}
        output=runtime.finishLiveArrayIterator(artifact,frame,reply)
        assert.deepEqual(output,older.finishLiveArrayIterator(artifact,older.beginLiveArrayIterator(artifact),reply))
      }else output=runtime.runDefaultsFromSpread(artifact)
      published.push(owner)
      return output
    }
  }
  const {execFileSync}=await import('node:child_process')
  const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
    "function cases(write){function collect(a=2,b=a+3,...tail){const prior=arguments[0];a=write;return [prior,arguments[0],b,tail.length,0 in tail,tail[0]===undefined,tail[1]===null,arguments.length,0 in arguments,a]}return [collect(...[,,,null]),collect(...[null,null,,null]),collect()].map(row=>row.map(item=>item===undefined?{kind:'undefined'}:item))} console.log(JSON.stringify([cases(8),cases(9)]))"],
    {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/strict-sparse-defaults'))
    await assert.rejects(async()=>rpc.run('original',old.format,plan),/wrong default spread reader/)
    await assert.rejects(async()=>rpc.run('original',plan.format,alt),/wrong registered default spread artifact/)
    await assert.rejects(async()=>rpc.run('original',plan.format,plan,[null]),/no caller arguments object or cursor/)
    assert.deepEqual(published,[])
    const before=requests
    const result=copy(await Promise.all([...registrations].map(([name,artifact])=>rpc.run(name,artifact.format,artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(result.slice(0,2),expected)
    const undef={kind:'undefined'}
    assert.deepEqual(result[0],[
      [undef,undef,5,2,true,true,true,4,true,8],
      [null,null,null,2,true,true,true,4,true,8],
      [undef,undef,5,0,false,true,false,0,false,8],
    ])
    assert.deepEqual(result[2],[5,15,true,true,true,15,9,4,8])
    assert.deepEqual(result[3],[4,undef,false,9,false,undef,true,undef,true])
    assert.deepEqual(published,[...registrations.keys()])
  }finally{globalThis.fetch=saved}
})

test('typed lexical bindings initialize once per ordinary invocation on the pinned wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('local-call-wire/linked-source-manifest.mjs')
  const reader=await load('local-call-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',exportRead={module:entry,export:'latest',cell:entry+':latest',type:'number'}
  const read=(prefix,fixture)=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,prefix,'lexical-callable-fixtures',fixture,name+'.mjs'),'utf8')]))
  const original=read('local-call-wire','local-call')
  const modified={...original,[entry]:original[entry].replaceAll(/\bvalue\b/g,'held')}
  const lanes=new Map([['original',compile(original,entry).envelope],['modified',compile(modified,entry).envelope]])
  assert.notDeepEqual(lanes.get('original'),lanes.get('modified'))
  const capability=reader.requiredLinkedEnvelopeCapability(lanes.get('original'))
  assert.match(capability,/\+bounded-lexical-binding\+bounded-expression-tree\+/)
  assert.equal(reader.requiredLinkedEnvelopeCapability(lanes.get('modified')),capability)
  const forged=structuredClone(lanes.get('original'))
  const body=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':f')[2][1]
  body[2]=['local','value']
  assert.throws(()=>reader.createLinkedModuleStepper(forged,{exportRead}),/linked defining callable declaration/)
  assert.throws(()=>compile({...original,[entry]:original[entry].replace('g(n + 1)','g(next + 1)')},entry),
    /Local used before initialization/)
  const legacy=new Map()
  for(const [prefix,fixture] of [['expression-call-wire','expression-call'],['conditional-call-wire','conditional-call'],['ordinary-call-wire','ordinary']]){
    const old=await load(prefix+'/linked-module-envelope.mjs')
    const {compileNamespaceSourceMapping:oldCompile}=await load(prefix+'/linked-source-manifest.mjs')
    const source=read(prefix,fixture),compiled=oldCompile(source,entry)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(compiled))
    legacy.set(fixture,{artifact:compiled.envelope,capability:old.requiredLinkedEnvelopeCapability(compiled.envelope),
      expected:old.runLinkedModuleEnvelope(compiled.envelope,{exportRead})})
  }
  const published=[]
  class Endpoint extends RpcTarget{
    run(owner,requested,artifact,...extra){
      assert.equal(extra.length,0,'no caller callable or mode')
      const lane=legacy.get(owner)??{artifact:lanes.get(owner),capability}
      assert(lane.artifact&&requested===lane.capability,'wrong lexical-call reader or owner')
      assert.deepEqual(artifact,lane.artifact,'wrong registered lexical-call artifact')
      const machine=reader.createLinkedModuleStepper(lane.artifact,{exportRead}),initialized=[]
      for(let step;(step=machine.step());)
        for(const signal of step.signals)if(signal.kind==='bounded-ordinary-call')
          initialized.push(signal.events.filter(([kind])=>kind==='initialize-local').map(event=>event.slice(2)))
      if(lanes.has(owner)){
        const local=owner==='original'?'value':'held'
        assert.deepEqual(initialized,[[[local,7],['next',23]],[[local,8],['next',25]],[[local,6],['next',21]]])
      }
      const output=machine.result()
      published.push(owner)
      return {trace:output.trace.map(([,value])=>value),latest:output.output.value}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}},endpoint=new Endpoint()
  const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
    resolve(root,'local-call-wire/lexical-callable-fixtures/local-call/native.mjs')],opts))
  const alternate=JSON.parse(execFileSync('node',['--max-old-space-size=32','-e',
    'const trace=[9],observe=x=>trace.push(x),g=n=>{observe(n);return n+5},h=n=>{observe(n);return n+9},f=n=>{const held=g(n+1);let next=h(held+held);return next+held};observe(f(1));observe(f(2));console.log(JSON.stringify({trace,latest:f(0)}))'],opts))
  assert.equal(native.latest,alternate.latest)
  assert.deepEqual(native,alternate)
  const save=globalThis.fetch;let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/typed-lexical-call'))
    await assert.rejects(async()=>rpc.run('original',capability,forged),/wrong registered lexical-call artifact/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('modified')),/wrong registered lexical-call artifact/)
    await assert.rejects(async()=>rpc.run('original',legacy.get('expression-call').capability,lanes.get('original')),/wrong lexical-call reader/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('original'),{order:'reverse'}),/no caller callable or mode/)
    assert.deepEqual(published,[])
    const before=requests
    const received=copy(await Promise.all([...lanes].map(([name,plan])=>rpc.run(name,capability,plan))
      .concat([...legacy].map(([name,lane])=>rpc.run(name,lane.capability,lane.artifact)))))
    assert.equal(requests-before,1)
    assert.deepEqual(received,[native,alternate,...[...legacy.values()].map(({expected})=>({
      trace:expected.trace.map(([,value])=>value),latest:expected.output.value,
    }))])
    assert.deepEqual(received[0].trace,[9,2,14,30,3,16,33,1,12])
    assert.deepEqual(received[1].trace,[9,2,14,30,3,16,33,1,12])
    assert.deepEqual(published,['original','modified','expression-call','conditional-call','ordinary'])
  }finally{globalThis.fetch=save}
})

test('typed lexical assignment completes RHS effect before write and copied read',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('local-set-wire/linked-source-manifest.mjs')
  const reader=await load('local-set-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',exportRead={module:entry,export:'latest',cell:entry+':latest',type:'number'}
  const read=(prefix,fixture)=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,prefix,'lexical-callable-fixtures',fixture,name+'.mjs'),'utf8')]))
  const original=read('local-set-wire','local-set')
  const modified={...original,[entry]:original[entry].replaceAll(/\bvalue\b/g,'held')}
  const lanes=new Map([['original',compile(original,entry).envelope],['modified',compile(modified,entry).envelope]])
  assert.notDeepEqual(lanes.get('original'),lanes.get('modified'))
  const capability=reader.requiredLinkedEnvelopeCapability(lanes.get('original'))
  assert.match(capability,/\+bounded-local-write\+bounded-lexical-binding\+/)
  assert.equal(reader.requiredLinkedEnvelopeCapability(lanes.get('modified')),capability)
  const forged=structuredClone(lanes.get('original'))
  const body=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':f')[2][1]
  body[0]='let'
  assert.throws(()=>reader.createLinkedModuleStepper(forged,{exportRead}),/linked defining callable declaration/)
  assert.throws(()=>compile({...original,[entry]:original[entry].replace('let value','const value')},entry),/assignable let/)
  const legacy=new Map()
  for(const [prefix,fixture] of [['local-call-wire','local-call'],['expression-call-wire','expression-call'],['ordinary-call-wire','ordinary']]){
    const old=await load(prefix+'/linked-module-envelope.mjs')
    const {compileNamespaceSourceMapping:oldCompile}=await load(prefix+'/linked-source-manifest.mjs')
    const source=read(prefix,fixture),compiled=oldCompile(source,entry)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(compiled))
    legacy.set(fixture,{artifact:compiled.envelope,capability:old.requiredLinkedEnvelopeCapability(compiled.envelope),
      expected:old.runLinkedModuleEnvelope(compiled.envelope,{exportRead})})
  }
  const published=[]
  class Endpoint extends RpcTarget{
    run(owner,requested,artifact,...extra){
      assert.equal(extra.length,0,'no caller callable or mode')
      const lane=legacy.get(owner)??{artifact:lanes.get(owner),capability}
      assert(lane.artifact&&requested===lane.capability,'wrong local-set reader or owner')
      assert.deepEqual(artifact,lane.artifact,'wrong registered local-set artifact')
      const machine=reader.createLinkedModuleStepper(lane.artifact,{exportRead}),ordered=[]
      for(let step;(step=machine.step());)
        for(const signal of step.signals)if(signal.kind==='bounded-ordinary-call')
          ordered.push(signal.events.filter(([kind])=>['observe','set-local','initialize-local'].includes(kind))
            .map(([kind,owner,...rest])=>[kind,owner.split(':')[1],...rest]))
      if(lanes.has(owner)){
        const chosen=owner==='original'?'value':'held'
        assert.deepEqual(ordered,[1,2,0].map(n=>[
          ['observe','g',n+1],['initialize-local','f',chosen,n+6],['observe','h',n+2],
          ['set-local','f',chosen,n+6,n+15],['initialize-local','f','alias',n+15],
        ]))
      }
      const output=machine.result()
      published.push(owner)
      return {trace:output.trace.map(([,value])=>value),latest:output.output.value}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}},endpoint=new Endpoint()
  const native=JSON.parse(execFileSync('node',['--max-old-space-size=32',
    resolve(root,'local-set-wire/lexical-callable-fixtures/local-set/native.mjs')],opts))
  const alternate=JSON.parse(execFileSync('node',['--max-old-space-size=32','-e',
    'const trace=[9],observe=x=>trace.push(x),g=n=>{observe(n);return n+5},h=n=>{observe(n);return n+9},f=n=>{let held=g(n+1);held=4+h(n+2);const alias=held;return alias+held};observe(f(1));observe(f(2));console.log(JSON.stringify({trace,latest:f(0)}))'],opts))
  assert.equal(native.latest,alternate.latest)
  assert.deepEqual(native,alternate)
  const save=globalThis.fetch;let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/typed-local-set'))
    await assert.rejects(async()=>rpc.run('original',capability,forged),/wrong registered local-set artifact/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('modified')),/wrong registered local-set artifact/)
    await assert.rejects(async()=>rpc.run('original',legacy.get('expression-call').capability,lanes.get('original')),/wrong local-set reader/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('original'),{order:'reverse'}),/no caller callable or mode/)
    assert.deepEqual(published,[])
    const before=requests
    const received=copy(await Promise.all([...lanes].map(([name,plan])=>rpc.run(name,capability,plan))
      .concat([...legacy].map(([name,lane])=>rpc.run(name,lane.capability,lane.artifact)))))
    assert.equal(requests-before,1)
    assert.deepEqual(received,[native,alternate,...[...legacy.values()].map(({expected})=>({
      trace:expected.trace.map(([,value])=>value),latest:expected.output.value,
    }))])
    assert.deepEqual(received[0].trace,[9,2,3,32,3,4,34,1,2])
    assert.deepEqual(received[1].trace,[9,2,3,32,3,4,34,1,2])
    assert.deepEqual(published,['original','modified','local-call','expression-call','ordinary'])
  }finally{globalThis.fetch=save}
})

test('lexical shadow restores the outer cell and rejects unsupported TDZ before wire effects',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('local-shadow-wire/linked-source-manifest.mjs')
  const reader=await load('local-shadow-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',exportRead={module:entry,export:'latest',cell:entry+':latest',type:'number'}
  const read=(prefix,fixture)=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,prefix,'lexical-callable-fixtures',fixture,name+'.mjs'),'utf8')]))
  const original=read('local-shadow-wire','local-shadow')
  const modified={...original,[entry]:original[entry].replaceAll(/\bvalue\b/g,'held')}
  const lanes=new Map([['original',compile(original,entry).envelope],['modified',compile(modified,entry).envelope]])
  assert.notDeepEqual(lanes.get('original'),lanes.get('modified'))
  const capability=reader.requiredLinkedEnvelopeCapability(lanes.get('original'))
  assert.match(capability,/\+bounded-lexical-shadow\+bounded-lexical-binding\+/)
  assert.equal(reader.requiredLinkedEnvelopeCapability(lanes.get('modified')),capability)
  const forged=structuredClone(lanes.get('original'))
  const body=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':f')[2][1]
  body[3][1][2]=['local','value']
  assert.throws(()=>reader.createLinkedModuleStepper(forged,{exportRead}),/linked defining callable declaration/)
  const tdzSource=readFileSync(resolve(root,'local-shadow-wire/lexical-callable-fixtures/local-shadow/tdz.mjs'),'utf8')
  assert.throws(()=>compile({...original,[entry]:tdzSource},entry),/Shadowed local used before initialization/)
  const legacy=new Map()
  for(const [prefix,fixture] of [['local-set-wire','local-set'],['local-call-wire','local-call'],['expression-call-wire','expression-call']]){
    const old=await load(prefix+'/linked-module-envelope.mjs')
    const {compileNamespaceSourceMapping:oldCompile}=await load(prefix+'/linked-source-manifest.mjs')
    const source=read(prefix,fixture),compiled=oldCompile(source,entry)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(compiled))
    legacy.set(fixture,{artifact:compiled.envelope,capability:old.requiredLinkedEnvelopeCapability(compiled.envelope),
      expected:old.runLinkedModuleEnvelope(compiled.envelope,{exportRead})})
  }
  const published=[]
  class Endpoint extends RpcTarget{
    run(owner,requested,artifact,...extra){
      assert.equal(extra.length,0,'no caller callable or mode')
      const lane=legacy.get(owner)??{artifact:lanes.get(owner),capability}
      assert(lane.artifact&&requested===lane.capability,'wrong local-shadow reader or owner')
      assert.deepEqual(artifact,lane.artifact,'wrong registered local-shadow artifact')
      const machine=reader.createLinkedModuleStepper(lane.artifact,{exportRead}),ordered=[]
      for(let step;(step=machine.step());)
        for(const signal of step.signals)if(signal.kind==='bounded-ordinary-call')
          ordered.push(signal.events.filter(([kind])=>['observe','set-local','initialize-local'].includes(kind))
            .map(([kind,owner,...rest])=>[kind,owner.split(':')[1],...rest]))
      if(lanes.has(owner)){
        const chosen=owner==='original'?'value':'held'
        assert.deepEqual(ordered,[1,2,0].map(n=>[
          ['observe','g',n+1],['initialize-local','f',chosen,n+6],['observe','h',n+2],
          ['initialize-local','f',chosen,n+11],['observe','g',n+12],['observe','h',n+6],
        ]))
      }
      const output=machine.result()
      published.push(owner)
      return {trace:output.trace.map(([,value])=>value),latest:output.output.value}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}},endpoint=new Endpoint()
  const nativeRun=mode=>JSON.parse(execFileSync('node',['--max-old-space-size=32',
    resolve(root,'local-shadow-wire/lexical-callable-fixtures/local-shadow/native.mjs'),mode],opts))
  const native=nativeRun('ok')
  assert.deepEqual(nativeRun('tdz'),{error:'ReferenceError',trace:[9,2]})
  const alternate=JSON.parse(execFileSync('node',['--max-old-space-size=32','-e',
    'const trace=[9],observe=x=>trace.push(x),g=n=>{observe(n);return n+5},h=n=>{observe(n);return n+9},f=n=>{let held=g(n+1);{let held=h(n+2);g(held+1)}return h(held+0)};observe(f(1));observe(f(2));console.log(JSON.stringify({trace,latest:f(0)}))'],opts))
  assert.equal(native.latest,alternate.latest)
  assert.deepEqual(native,alternate)
  const save=globalThis.fetch;let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/typed-local-shadow'))
    await assert.rejects(async()=>rpc.run('original',capability,forged),/wrong registered local-shadow artifact/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('modified')),/wrong registered local-shadow artifact/)
    await assert.rejects(async()=>rpc.run('original',legacy.get('expression-call').capability,lanes.get('original')),/wrong local-shadow reader/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('original'),{order:'reverse'}),/no caller callable or mode/)
    assert.deepEqual(published,[])
    const before=requests
    const received=copy(await Promise.all([...lanes].map(([name,plan])=>rpc.run(name,capability,plan))
      .concat([...legacy].map(([name,lane])=>rpc.run(name,lane.capability,lane.artifact)))))
    assert.equal(requests-before,1)
    assert.deepEqual(received,[native,alternate,...[...legacy.values()].map(({expected})=>({
      trace:expected.trace.map(([,value])=>value),latest:expected.output.value,
    }))])
    assert.deepEqual(received[0].trace,[9,2,3,13,7,16,3,4,14,8,17,1,2,12,6])
    assert.deepEqual(received[1].trace,[9,2,3,13,7,16,3,4,14,8,17,1,2,12,6])
    assert.deepEqual(published,['original','modified','local-set','local-call','expression-call'])
  }finally{globalThis.fetch=save}
})

test('caught TDZ preserves earlier effects and resumes with the outer binding over wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('caught-tdz-wire/linked-source-manifest.mjs')
  const reader=await load('caught-tdz-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',exportRead={module:entry,export:'latest',cell:entry+':latest',type:'number'}
  const read=(prefix,fixture)=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,prefix,'lexical-callable-fixtures',fixture,name+'.mjs'),'utf8')]))
  const original=read('caught-tdz-wire','caught-tdz')
  const modified={...original,[entry]:original[entry].replaceAll(/\bvalue\b/g,'held')}
  const lanes=new Map([['original',compile(original,entry).envelope],['modified',compile(modified,entry).envelope]])
  assert.notDeepEqual(lanes.get('original'),lanes.get('modified'))
  const capability=reader.requiredLinkedEnvelopeCapability(lanes.get('original'))
  assert.match(capability,/\+bounded-caught-tdz\+bounded-lexical-shadow\+/)
  assert.equal(reader.requiredLinkedEnvelopeCapability(lanes.get('modified')),capability)
  const forged=structuredClone(lanes.get('original'))
  const body=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':f')[2][1]
  body[3][1][1][2][2][1][1]='absent'
  assert.throws(()=>reader.createLinkedModuleStepper(forged,{exportRead}),/linked defining callable declaration/)
  const tdzSource=readFileSync(resolve(root,'local-shadow-wire/lexical-callable-fixtures/local-shadow/tdz.mjs'),'utf8')
  const {compileNamespaceSourceMapping:oldCompile}=await load('local-shadow-wire/linked-source-manifest.mjs')
  assert.throws(()=>oldCompile({...original,[entry]:tdzSource},entry),/Shadowed local used before initialization/)
  const legacy=new Map()
  for(const [prefix,fixture] of [['local-shadow-wire','local-shadow'],['local-set-wire','local-set'],['expression-call-wire','expression-call']]){
    const old=await load(prefix+'/linked-module-envelope.mjs')
    const {compileNamespaceSourceMapping:oldCompile}=await load(prefix+'/linked-source-manifest.mjs')
    const source=read(prefix,fixture),compiled=oldCompile(source,entry)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(compiled))
    legacy.set(fixture,{artifact:compiled.envelope,capability:old.requiredLinkedEnvelopeCapability(compiled.envelope),
      expected:old.runLinkedModuleEnvelope(compiled.envelope,{exportRead})})
  }
  const published=[]
  class Endpoint extends RpcTarget{
    run(owner,requested,artifact,...extra){
      assert.equal(extra.length,0,'no caller callable or mode')
      const lane=legacy.get(owner)??{artifact:lanes.get(owner),capability}
      assert(lane.artifact&&requested===lane.capability,'wrong caught-tdz reader or owner')
      assert.deepEqual(artifact,lane.artifact,'wrong registered caught-tdz artifact')
      const machine=reader.createLinkedModuleStepper(lane.artifact,{exportRead}),ordered=[]
      for(let step;(step=machine.step());)
        for(const signal of step.signals)if(signal.kind==='bounded-ordinary-call')
          ordered.push(signal.events.filter(([kind])=>kind==='argument'||kind.includes('reference-error')))
      if(lanes.has(owner)){
        const chosen=owner==='original'?'value':'held'
        assert.deepEqual(ordered,[1,2,0].map(n=>[
          ['argument',entry+':g',n+1],['throw-reference-error',entry+':f',chosen],
          ['catch-reference-error',entry+':f'],['argument',entry+':h',n+6],
        ]))
      }
      const output=machine.result()
      published.push(owner)
      return {trace:output.trace.map(([,value])=>value),latest:output.output.value}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}},endpoint=new Endpoint()
  const nativeRun=mode=>JSON.parse(execFileSync('node',['--max-old-space-size=32',
    resolve(root,'caught-tdz-wire/lexical-callable-fixtures/caught-tdz/native.mjs'),mode],opts))
  const native=nativeRun('ok')

  const alternate=JSON.parse(execFileSync('node',['--max-old-space-size=32','-e',
    'const trace=[9],observe=x=>trace.push(x),g=n=>{observe(n);return n+5},h=n=>{observe(n);return n+9},f=n=>{let held=g(n+1);try{let held=h(held+2)}catch(error){if(!(error instanceof ReferenceError))throw error;observe(70)}return h(held+0)};observe(f(1));observe(f(2));console.log(JSON.stringify({trace,latest:f(0)}))'],opts))
  assert.equal(native.latest,alternate.latest)
  assert.deepEqual(native,alternate)
  const save=globalThis.fetch;let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/typed-caught-tdz'))
    await assert.rejects(async()=>rpc.run('original',capability,forged),/wrong registered caught-tdz artifact/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('modified')),/wrong registered caught-tdz artifact/)
    await assert.rejects(async()=>rpc.run('original',legacy.get('expression-call').capability,lanes.get('original')),/wrong caught-tdz reader/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('original'),{order:'reverse'}),/no caller callable or mode/)
    assert.deepEqual(published,[])
    const before=requests
    const received=copy(await Promise.all([...lanes].map(([name,plan])=>rpc.run(name,capability,plan))
      .concat([...legacy].map(([name,lane])=>rpc.run(name,lane.capability,lane.artifact)))))
    assert.equal(requests-before,1)
    assert.deepEqual(received,[native,alternate,...[...legacy.values()].map(({expected})=>({
      trace:expected.trace.map(([,value])=>value),latest:expected.output.value,
    }))])
    assert.deepEqual(received[0].trace,[9,2,70,7,16,3,70,8,17,1,70,6])
    assert.deepEqual(received[1].trace,[9,2,70,7,16,3,70,8,17,1,70,6])
    assert.deepEqual(published,['original','modified','local-shadow','local-set','expression-call'])
  }finally{globalThis.fetch=save}
})

test('nullish destructuring fails before defaults unlike absent own properties on wire',async()=>{
  const runtime=await load('destructure-source-wire/portable-accessor.mjs')
  const {emitTypeScriptModuleArtifact}=await load('destructure-source-wire/portable-ts.mjs')
  const oldSpread=await load('object-spread-wire/portable-accessor.mjs')
  const oldFrozen=await load('frozen-accessor-wire/portable-accessor.mjs')
  const typed=`import type { Shape, Slot } from "./types.js";
    declare function observe(label: "declare" | "assign"): void;
    export function run(mode: number): unknown[] {
      const source = mode === 0 ? null : mode === 1 ? undefined : mode === 2 ? {} : mode === 3 ? { p: null } : { p: 0 };
      let a: Slot = 9, inner: Slot;
      try {
        { let { p: a = (observe("declare"), 10) } = source as Shape; inner = a; }
        ({ p: a = (observe("assign"), 11) } = source as Shape);
        return [inner, a, false];
      } catch (error: unknown) { return [inner, a, error instanceof TypeError]; }
    }`
  const emit=source=>{
    const {entry,javascript}=emitTypeScriptModuleArtifact({
      './state.ts':'export {};','./types.ts':'export type Slot = number | null | undefined; export interface Shape { p?: Slot }',
      './entry.ts':source,
    }).moduleArtifact
    assert.deepEqual(Object.keys(javascript),['./entry.js'])
    return javascript[entry]
  }
  const plan=runtime.lowerDestructureSource(emit(typed))
  const alternate=runtime.lowerDestructureSource(emit(typed.replace('observe("assign"), 11','observe("assign"), 12')))
  assert.notDeepEqual(plan,alternate)
  assert.throws(()=>emit(typed.replaceAll('source as Shape','source')),
    error=>error.phase==='typecheck'&&error.codes.includes(2339))
  assert.throws(()=>runtime.runDestructureSource(plan,5),/Outside/)
  const spreadSource=`export function run() {
      const source = { z: 3, "10": 4, get x() { observe("get"); return 7; }, "2": 5 };
      Object.defineProperty(source, "hidden", { value: 9 });
      const target = { set x(n) { observe("set"); }, first: 1, ...source, z: 8 };
      const d = Object.getOwnPropertyDescriptor(target, "x");
      return [Object.keys(target), target.z, d.value, d.writable, d.enumerable, d.configurable, Object.hasOwn(target, "hidden")];
    }`
  const frozenSource=`export function run(){
    let captured=2;
    const o={p:4,get q(){return captured;},set q(n){captured=n+this.p;}};
    Object.freeze(o);
    let blocked=false;
    try{o.p=5;}catch(error){blocked=error instanceof TypeError;}
    o.q=8;
    const d=Object.getOwnPropertyDescriptor(o,'q');
    return [blocked,o.p,o.q,d.configurable,typeof d.set,Object.isFrozen(o)];
  }`
  const spread=oldSpread.lowerObjectSpread(spreadSource),frozen=oldFrozen.lowerFrozenAccessor(frozenSource)
  assert.deepEqual(runtime.lowerObjectSpread(spreadSource),spread)
  assert.deepEqual(runtime.lowerFrozenAccessor(frozenSource),frozen)
  const registrations=new Map([...Array(5)].map((_,mode)=>['feature-'+mode,{artifact:plan,mode}]))
  registrations.set('alternate',{artifact:alternate,mode:2})
  registrations.set('spread',{artifact:spread})
  registrations.set('frozen',{artifact:frozen})
  const published=[]
  class Endpoint extends RpcTarget{
    run(owner,format,artifact,...extra){
      const registration=registrations.get(owner)
      assert.equal(extra.length,0,'no caller source or selector')
      assert(registration&&registration.artifact.format===format,'wrong destructure reader')
      assert.deepEqual(artifact,registration.artifact,'wrong registered destructure artifact')
      const out=owner==='spread'?runtime.runObjectSpread(artifact):owner==='frozen'?runtime.runFrozenAccessor(artifact):
        runtime.runDestructureSource(artifact,registration.mode)
      if(owner==='spread')assert.deepEqual(out,oldSpread.runObjectSpread(spread))
      if(owner==='frozen')assert.deepEqual(out,oldFrozen.runFrozenAccessor(frozen))
      published.push(owner)
      return out
    }
  }
  const native=(mode,assigned=11)=>{
    const trace=[], source=mode===0?null:mode===1?undefined:mode===2?{}:mode===3?{p:null}:{p:0}
    let a=9,inner,failed=false
    try{
      {let {p:a=(trace.push('declare'),10)}=source;inner=a}
      ;({p:a=(trace.push('assign'),assigned)}=source)
    }catch(error){failed=error instanceof TypeError}
    return {trace,result:[inner===undefined?{kind:'undefined'}:inner,a,failed]}
  }
  const {execFileSync}=await import('node:child_process')
  const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
    'const ref='+native.toString()+';console.log(JSON.stringify([...Array(5)].map((_,i)=>ref(i)).concat(ref(2,12))))'],
    {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/owned-destructure-source'))
    await assert.rejects(async()=>rpc.run('feature-2',spread.format,plan),/wrong destructure reader/)
    await assert.rejects(async()=>rpc.run('feature-2',plan.format,alternate),/wrong registered destructure artifact/)
    await assert.rejects(async()=>rpc.run('feature-2',plan.format,plan,null),/no caller source or selector/)
    assert.deepEqual(published,[])
    const before=requests
    const output=copy(await Promise.all([...registrations].map(([name,{artifact}])=>rpc.run(name,artifact.format,artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(output.slice(0,6),expected)
    assert.deepEqual(output.slice(0,5),[
      {trace:[],result:[{kind:'undefined'},9,true]},
      {trace:[],result:[{kind:'undefined'},9,true]},
      {trace:['declare','assign'],result:[10,11,false]},
      {trace:[],result:[null,null,false]},
      {trace:[],result:[0,0,false]},
    ])
    assert.deepEqual(published,[...registrations.keys()])
  }finally{globalThis.fetch=saved}
})

test('caught const assignment evaluates RHS unlike caught TDZ on the same wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('caught-const-wire/linked-source-manifest.mjs')
  const reader=await load('caught-const-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',exportRead={module:entry,export:'latest',cell:entry+':latest',type:'number'}
  const read=(prefix,fixture)=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,prefix,'lexical-callable-fixtures',fixture,name+'.mjs'),'utf8')]))
  const original=read('caught-const-wire','caught-const')
  const modified={...original,[entry]:original[entry].replaceAll(/\bvalue\b/g,'held')}
  const lanes=new Map([['original',compile(original,entry).envelope],['modified',compile(modified,entry).envelope]])
  assert.notDeepEqual(lanes.get('original'),lanes.get('modified'))
  const capability=reader.requiredLinkedEnvelopeCapability(lanes.get('original'))
  assert.match(capability,/\+bounded-caught-const-write\+bounded-lexical-binding\+/)
  assert.equal(reader.requiredLinkedEnvelopeCapability(lanes.get('modified')),capability)
  const forged=structuredClone(lanes.get('original'))
  const body=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':f')[2][1]
  body[0]='let-mutable'
  assert.throws(()=>reader.createLinkedModuleStepper(forged,{exportRead}),/linked defining callable declaration/)
  assert.throws(()=>compile({...original,[entry]:original[entry].replace('const value','let value')},entry),
    /initialized const/)
  const legacy=new Map()
  for(const [prefix,fixture] of [['caught-tdz-wire','caught-tdz'],['local-shadow-wire','local-shadow'],['expression-call-wire','expression-call']]){
    const old=await load(prefix+'/linked-module-envelope.mjs')
    const {compileNamespaceSourceMapping:oldCompile}=await load(prefix+'/linked-source-manifest.mjs')
    const source=read(prefix,fixture),compiled=oldCompile(source,entry)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(compiled))
    legacy.set(fixture,{artifact:compiled.envelope,capability:old.requiredLinkedEnvelopeCapability(compiled.envelope),
      expected:old.runLinkedModuleEnvelope(compiled.envelope,{exportRead})})
  }
  const published=[]
  class Endpoint extends RpcTarget{
    run(owner,requested,artifact,...extra){
      assert.equal(extra.length,0,'no caller callable or mode')
      const lane=legacy.get(owner)??{artifact:lanes.get(owner),capability}
      assert(lane.artifact&&requested===lane.capability,'wrong caught-const reader or owner')
      assert.deepEqual(artifact,lane.artifact,'wrong registered caught-const artifact')
      const machine=reader.createLinkedModuleStepper(lane.artifact,{exportRead}),ordered=[]
      for(let step;(step=machine.step());)
        for(const signal of step.signals)if(signal.kind==='bounded-ordinary-call')
          ordered.push(signal.events.filter(([kind])=>['observe','throw-type-error','catch-type-error','throw-reference-error','catch-reference-error'].includes(kind)))
      if(lanes.has(owner)){
        const chosen=owner==='original'?'value':'held'
        assert.deepEqual(ordered,[1,2,0].map(n=>[
          ['observe',entry+':g',n+1],['observe',entry+':h',n+2],['throw-type-error',entry+':f',chosen,n+11],
          ['catch-type-error',entry+':f'],['observe',entry+':f',80],['observe',entry+':h',n+6],
        ]))
      }else if(owner==='caught-tdz'){
        assert.deepEqual(ordered,[1,2,0].map(n=>[
          ['observe',entry+':g',n+1],['throw-reference-error',entry+':f','value'],
          ['catch-reference-error',entry+':f'],['observe',entry+':f',70],['observe',entry+':h',n+6],
        ]))
      }
      const output=machine.result()
      published.push(owner)
      return {trace:output.trace.map(([,value])=>value),latest:output.output.value}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}},endpoint=new Endpoint()
  const nativeRun=mode=>JSON.parse(execFileSync('node',['--max-old-space-size=32',
    resolve(root,'caught-const-wire/lexical-callable-fixtures/caught-const/native.mjs'),mode],opts))
  const native=nativeRun('ok')

  const alternate=JSON.parse(execFileSync('node',['--max-old-space-size=32','-e',
    'const trace=[9],observe=x=>trace.push(x),g=n=>{observe(n);return n+5},h=n=>{observe(n);return n+9},f=n=>{const held=g(n+1);try{held=h(n+2)}catch(error){if(!(error instanceof TypeError))throw error;observe(80)}return h(held+0)};observe(f(1));observe(f(2));console.log(JSON.stringify({trace,latest:f(0)}))'],opts))
  assert.equal(native.latest,alternate.latest)
  assert.deepEqual(native,alternate)
  const save=globalThis.fetch;let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/typed-caught-const'))
    await assert.rejects(async()=>rpc.run('original',capability,forged),/wrong registered caught-const artifact/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('modified')),/wrong registered caught-const artifact/)
    await assert.rejects(async()=>rpc.run('original',legacy.get('expression-call').capability,lanes.get('original')),/wrong caught-const reader/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('original'),{order:'reverse'}),/no caller callable or mode/)
    assert.deepEqual(published,[])
    const before=requests
    const received=copy(await Promise.all([...lanes].map(([name,plan])=>rpc.run(name,capability,plan))
      .concat([...legacy].map(([name,lane])=>rpc.run(name,lane.capability,lane.artifact)))))
    assert.equal(requests-before,1)
    assert.deepEqual(received,[native,alternate,...[...legacy.values()].map(({expected})=>({
      trace:expected.trace.map(([,value])=>value),latest:expected.output.value,
    }))])
    assert.deepEqual(received[0].trace,[9,2,3,80,7,16,3,4,80,8,17,1,2,80,6])
    assert.deepEqual(received[1].trace,[9,2,3,80,7,16,3,4,80,8,17,1,2,80,6])
    const nativeTdz=JSON.parse(execFileSync('node',['--max-old-space-size=32',
      resolve(root,'caught-tdz-wire/lexical-callable-fixtures/caught-tdz/native.mjs')],opts))
    assert.deepEqual(received[2],nativeTdz)
    assert.equal(received[0].latest,nativeTdz.latest)
    assert.deepEqual(nativeTdz.trace.slice(0,5),[9,2,70,7,16])
    assert.deepEqual(published,['original','modified','caught-tdz','local-shadow','expression-call'])
  }finally{globalThis.fetch=save}
})

test('caught source numbers bind the actual scalar rather than an error tag over wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('caught-number-wire/linked-source-manifest.mjs')
  const reader=await load('caught-number-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',exportRead={module:entry,export:'latest',cell:entry+':latest',type:'number'}
  const read=(prefix,fixture)=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,prefix,'lexical-callable-fixtures',fixture,name+'.mjs'),'utf8')]))
  const original=read('caught-number-wire','caught-number')
  const modified={...original,[entry]:original[entry].replaceAll(/\breason\b/g,'held')}
  const lanes=new Map([['original',compile(original,entry).envelope],['modified',compile(modified,entry).envelope]])
  assert.notDeepEqual(lanes.get('original'),lanes.get('modified'))
  const capability=reader.requiredLinkedEnvelopeCapability(lanes.get('original'))
  assert.match(capability,/\+bounded-caught-number\+bounded-lexical-binding\+/)
  assert.equal(reader.requiredLinkedEnvelopeCapability(lanes.get('modified')),capability)
  const forged=structuredClone(lanes.get('original'))
  const body=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':f')[2][1]
  body[3][2][1]=['local','reason']
  assert.throws(()=>reader.createLinkedModuleStepper(forged,{exportRead}),/linked defining callable declaration/)
  assert.throws(()=>compile({...original,[entry]:original[entry].replace('catch (reason)','catch (value)')},entry),
    /numeric throw and scoped catch return/)
  const legacy=new Map()
  for(const [prefix,fixture] of [['caught-tdz-wire','caught-tdz'],['caught-const-wire','caught-const'],['expression-call-wire','expression-call']]){
    const old=await load(prefix+'/linked-module-envelope.mjs')
    const {compileNamespaceSourceMapping:oldCompile}=await load(prefix+'/linked-source-manifest.mjs')
    const source=read(prefix,fixture),compiled=oldCompile(source,entry)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(compiled))
    legacy.set(fixture,{artifact:compiled.envelope,capability:old.requiredLinkedEnvelopeCapability(compiled.envelope),
      expected:old.runLinkedModuleEnvelope(compiled.envelope,{exportRead})})
  }
  const published=[]
  class Endpoint extends RpcTarget{
    run(owner,requested,artifact,...extra){
      assert.equal(extra.length,0,'no caller callable or mode')
      const lane=legacy.get(owner)??{artifact:lanes.get(owner),capability}
      assert(lane.artifact&&requested===lane.capability,'wrong caught-number reader or owner')
      assert.deepEqual(artifact,lane.artifact,'wrong registered caught-number artifact')
      const machine=reader.createLinkedModuleStepper(lane.artifact,{exportRead}),ordered=[]
      for(let step;(step=machine.step());)
        for(const signal of step.signals)if(signal.kind==='bounded-ordinary-call')
          ordered.push(signal.events.filter(([kind])=>['observe','throw-number','catch-number','throw-type-error','catch-type-error','throw-reference-error','catch-reference-error'].includes(kind)))
      if(lanes.has(owner)){
        const chosen=owner==='original'?'reason':'held'
        assert.deepEqual(ordered,[1,2,0].map(n=>[
          ['observe',entry+':g',n+1],['observe',entry+':h',n+8],['throw-number',entry+':f',n+17],
          ['catch-number',entry+':f',chosen,n+17],['observe',entry+':g',n+18],
        ]))
      }else if(owner==='caught-tdz'||owner==='caught-const'){
        const suffix=owner==='caught-tdz'?'reference-error':'type-error'
        assert(ordered.every(events=>events.some(([kind])=>kind==='catch-'+suffix)&&
          events.every(([kind])=>kind!=='catch-number')))
      }
      const output=machine.result()
      published.push(owner)
      return {trace:output.trace.map(([,value])=>value),latest:output.output.value}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}},endpoint=new Endpoint()
  const nativeRun=mode=>JSON.parse(execFileSync('node',['--max-old-space-size=32',
    resolve(root,'caught-number-wire/lexical-callable-fixtures/caught-number/native.mjs'),mode],opts))
  const native=nativeRun('ok')

  const alternate=JSON.parse(execFileSync('node',['--max-old-space-size=32','-e',
    'const trace=[9],observe=x=>trace.push(x),g=n=>{observe(n);return n+5},h=n=>{observe(n);return n+9},f=n=>{const value=g(n+1);try{throw h(value+2)}catch(held){if(typeof held!=="number")throw Error("not numeric");return g(held+1)}};observe(f(1));observe(f(2));console.log(JSON.stringify({trace,latest:f(0)}))'],opts))
  assert.equal(native.latest,alternate.latest)
  assert.deepEqual(native,alternate)
  const save=globalThis.fetch;let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/typed-caught-number'))
    await assert.rejects(async()=>rpc.run('original',capability,forged),/wrong registered caught-number artifact/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('modified')),/wrong registered caught-number artifact/)
    await assert.rejects(async()=>rpc.run('original',legacy.get('expression-call').capability,lanes.get('original')),/wrong caught-number reader/)
    await assert.rejects(async()=>rpc.run('original',capability,lanes.get('original'),{order:'reverse'}),/no caller callable or mode/)
    assert.deepEqual(published,[])
    const before=requests
    const received=copy(await Promise.all([...lanes].map(([name,plan])=>rpc.run(name,capability,plan))
      .concat([...legacy].map(([name,lane])=>rpc.run(name,lane.capability,lane.artifact)))))
    assert.equal(requests-before,1)
    assert.deepEqual(received,[native,alternate,...[...legacy.values()].map(({expected})=>({
      trace:expected.trace.map(([,value])=>value),latest:expected.output.value,
    }))])
    assert.deepEqual(received[0].trace,[9,2,9,19,24,3,10,20,25,1,8,18])
    assert.deepEqual(received[1].trace,[9,2,9,19,24,3,10,20,25,1,8,18])
    const nativeTdz=JSON.parse(execFileSync('node',['--max-old-space-size=32',
      resolve(root,'caught-tdz-wire/lexical-callable-fixtures/caught-tdz/native.mjs')],opts))
    assert.deepEqual(received[2],nativeTdz)
    const nativeConst=JSON.parse(execFileSync('node',['--max-old-space-size=32',
      resolve(root,'caught-const-wire/lexical-callable-fixtures/caught-const/native.mjs')],opts))
    assert.deepEqual(received[3],nativeConst)
    assert.equal(received[0].latest,23)
    assert.deepEqual(nativeTdz.trace.slice(0,5),[9,2,70,7,16])
    assert.deepEqual(published,['original','modified','caught-tdz','caught-const','expression-call'])
  }finally{globalThis.fetch=save}
})

test('synchronous source throw unwinds frames and suppresses unrelated operands and exports',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('unwind-number-wire/linked-source-manifest.mjs')
  const reader=await load('unwind-number-wire/linked-module-envelope.mjs')
  const read=(path,mode)=>Object.fromEntries([mode,'side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,path,name+'.mjs'),'utf8')]))
  const dir='unwind-number-wire/lexical-callable-fixtures/unwind-number'
  const exportRead=entry=>({module:entry,export:'latest',type:'number',cell:entry+':latest'})
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
  const registrations=new Map()
  const loadPlan=(name,source,entry,compileSource)=>{
    const {manifest,envelope:artifact}=compileSource(source,entry)
    const capability=reader.requiredLinkedEnvelopeCapability(artifact)
    assert.equal(manifest.capability,capability)
    registrations.set(name,{artifact,capability,entry})
    return {envelope:artifact,manifest}
  }
  for(const mode of ['entry','uncaught']){
    const entry='./'+mode+'.mjs'
    loadPlan(mode,read(dir,mode),entry,compile)
    assert.match(registrations.get(mode).capability,/\+bounded-call-unwind\+/)
  }
  const entry='./entry.mjs',original=read(dir,'entry')
  const modified={...original,[entry]:original[entry].replace('h(n + 30)','h(n + 40)')}
  loadPlan('alternate',modified,entry,compile)
  assert.notDeepEqual(registrations.get('alternate').artifact,registrations.get('entry').artifact)
  const forged=structuredClone(registrations.get('entry').artifact)
  const tree=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':f')[2][1]
  tree[3][2][2][1]=entry+':f'
  assert.throws(()=>reader.createLinkedModuleStepper(forged,{exportRead:exportRead(entry)}),/linked ordinary callee within depth 4/)
  const compared=new Map()
  for(const feature of ['caught-number','caught-const']){
    const prefix=feature+'-wire',path=prefix+'/lexical-callable-fixtures/'+feature
    const older=await load(prefix+'/linked-module-envelope.mjs')
    const {compileNamespaceSourceMapping}=await load(prefix+'/linked-source-manifest.mjs')
    const source=read(path,'entry'),compiled=loadPlan(feature,source,entry,compileNamespaceSourceMapping)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(compiled))
    compared.set(feature,older.runLinkedModuleEnvelope(compiled.envelope,{exportRead:exportRead(entry)}))
  }
  const published=[],completed=[]
  class Endpoint extends RpcTarget{
    run(owner,capability,submitted,...extras){
      const registration=registrations.get(owner)
      assert.equal(extras.length,0,'no caller completion or frame')
      assert(registration&&capability===registration.capability,'wrong unwind reader')
      assert.deepEqual(submitted,registration.artifact,'wrong registered unwind artifact')
      const options={exportRead:exportRead(registration.entry)}
      const machine=reader.createLinkedModuleStepper(registration.artifact,options),signals=[]
      for(let step;(step=machine.step());)signals.push(...step.signals)
      const result=machine.result(),trace=result.trace.map(([,value])=>value)
      if(compared.has(owner))assert.deepEqual(result,compared.get(owner))
      completed.push(owner)
      if(owner==='uncaught'){
        assert.equal(result.status,'SourceThrow')
        assert.equal(result.output,undefined)
        const completion=signals.find(signal=>signal.kind==='uncaught-synchronous-throw').completion
        return {trace,error:completion.value}
      }
      if(owner==='entry'||owner==='alternate'){
        const call=signals.find(signal=>signal.kind==='bounded-ordinary-call')
        assert.deepEqual(call.events.filter(([op])=>['throw-number','unwind-call-frame','catch-number'].includes(op)),
          [['throw-number',entry+':fail',23],['unwind-call-frame',entry+':fail',23],
            ['unwind-call-frame',entry+':middle',23],['catch-number',entry+':f','reason',23]])
        assert(!call.events.some(([op,,value])=>op==='observe'&&value===(owner==='entry'?31:41)))
      }
      published.push(owner)
      return {trace,latest:result.output.value}
    }
  }
  const native=mode=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),mode],opts))
  const expected=native('entry'),failure=native('uncaught')
  assert.deepEqual(failure,{trace:[9,6],error:15})
  assert.deepEqual(expected,{trace:[9,2,14,24,29,3,15,25,30,1,13,23],latest:28})
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/bounded-call-unwind'))
    const main=registrations.get('entry')
    await assert.rejects(async()=>rpc.run('entry',main.capability,forged),/wrong registered unwind artifact/)
    await assert.rejects(async()=>rpc.run('entry',main.capability,registrations.get('alternate').artifact),/wrong registered unwind artifact/)
    await assert.rejects(async()=>rpc.run('entry',registrations.get('caught-number').capability,main.artifact),/wrong unwind reader/)
    await assert.rejects(async()=>rpc.run('entry',main.capability,main.artifact,23),/no caller completion or frame/)
    assert.deepEqual(completed,[])
    const before=requests
    const results=copy(await Promise.all([...registrations].map(([owner,{capability,artifact}])=>rpc.run(owner,capability,artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(results.slice(0,3),[expected,failure,expected])
    assert.deepEqual(completed,[...registrations.keys()])
    assert.deepEqual(published,['entry','alternate','caught-number','caught-const'])
  }finally{globalThis.fetch=saved}
})

test('string iteration pairs UTF-16 numerically without raw surrogate text over wire',async()=>{
  const runtime=await load('string-iterator-wire/portable-string-iterator.mjs')
  const {emitTypeScriptModuleArtifact}=await load('string-iterator-wire/portable-ts.mjs')
  const numeric=await load('numeric-wire/portable-numeric.mjs')
  const typed=value=>`import type { Reading } from "./types.js";
    export function run(): Reading[] {
      const s: string = ${JSON.stringify(value)};
      const parts: string[] = [...s];
      return [s.length, s[1].charCodeAt(0), parts.length,
        parts.map(x => [x.length, x.codePointAt(0)]), s[2].charCodeAt(0)];
    }`
  const emit=source=>{
    const {entry,javascript}=emitTypeScriptModuleArtifact({
      './state.ts':'export {};','./types.ts':'export type Reading = number | [number, number | undefined][];',
      './entry.ts':source,
    }).moduleArtifact
    assert.deepEqual(Object.keys(javascript),['./entry.js'])
    assert.match(javascript[entry],/const parts = \[\.\.\.s\];/)
    return javascript[entry]
  }
  const cases=new Map([
    ['mixed','A😀\uD800X\uDC00'],['reverse-lone','\uDC00\uD800\uDC00\uD800'],
    ['joiner','👩‍💻'],['lone-high','A\uD800Z'],['combining','e\u0301X'],['ascii','ABC'],
  ])
  const lanes=new Map([...cases].map(([name,s])=>{
    const artifact=runtime.lowerStringIterator(emit(typed(s)))
    assert.deepEqual(artifact.units,Array.from({length:s.length},(_,i)=>s.charCodeAt(i)))
    assert.deepEqual(Object.keys(artifact).sort(),['format','units'])
    return [name,artifact]
  }))
  const baseline=numeric.lowerNumeric('export function run(){return 1+2;}')
  lanes.set('numeric',baseline)
  assert.throws(()=>runtime.lowerStringIterator(emit(typed('AB'))),/Outside/)
  assert.throws(()=>runtime.runStringIterator({format:lanes.get('ascii').format,units:[65,65536,67]}),/Outside/)
  const completed=[]
  class Endpoint extends RpcTarget{
    inspect(owner,format,artifact,...extra){
      assert.equal(extra.length,0,'no caller string or conversion mode')
      const expected=lanes.get(owner)
      assert(expected&&expected.format===format,'wrong string iterator reader')
      assert.deepEqual(artifact,expected,'wrong registered code-unit artifact')
      const result=owner==='numeric'?numeric.runNumeric(artifact):runtime.runStringIterator(artifact)
      if(owner!=='numeric')assert(result.flat(2).every(Number.isInteger))
      completed.push(owner)
      return result
    }
  }
  const {execFileSync}=await import('node:child_process')
  const native=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
    "const ref=s=>{const parts=[...s];return [s.length,s[1].charCodeAt(0),parts.length,parts.map(x=>[x.length,x.codePointAt(0)]),s[2].charCodeAt(0)]};console.log(JSON.stringify(['A\u{1F600}\\uD800X\\uDC00','\\uDC00\\uD800\\uDC00\\uD800','👩‍💻','A\\uD800Z','e\\u0301X','ABC'].map(ref)))"],
    {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/string-code-unit-projections'))
    const plan=lanes.get('lone-high')
    await assert.rejects(async()=>rpc.inspect('lone-high',baseline.format,plan),/wrong string iterator reader/)
    await assert.rejects(async()=>rpc.inspect('lone-high',plan.format,lanes.get('ascii')),/wrong registered code-unit artifact/)
    await assert.rejects(async()=>rpc.inspect('lone-high',plan.format,plan,true),/no caller string or conversion mode/)
    assert.deepEqual(completed,[])
    const before=requests
    const result=copy(await Promise.all([...lanes].map(([owner,artifact])=>rpc.inspect(owner,artifact.format,artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(result.slice(0,6),native)
    assert.deepEqual(result[2],[5,56425,3,[[2,128105],[1,8205],[2,128187]],8205])
    assert.deepEqual(result[3],[3,55296,3,[[1,65],[1,55296],[1,90]],90])
    assert.deepEqual(result[4],[3,769,3,[[1,101],[1,769],[1,88]],88])
    assert.deepEqual(result[5],[3,66,3,[[1,65],[1,66],[1,67]],67])
    assert.deepEqual(result[6],numeric.runNumeric(baseline))
    assert.deepEqual(completed,[...lanes.keys()])
  }finally{globalThis.fetch=saved}
})

test('synchronous finally replaces return or throw without losing the prior effects',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('sync-finally-wire/linked-source-manifest.mjs')
  const reader=await load('sync-finally-wire/linked-module-envelope.mjs')
  const read=(path,mode)=>Object.fromEntries([mode,'side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,path,name+'.mjs'),'utf8')]))
  const dir='sync-finally-wire/lexical-callable-fixtures/sync-finally'
  const exportRead=entry=>({module:entry,export:'latest',type:'number',cell:entry+':latest'})
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
  const registrations=new Map()
  const loadPlan=(name,source,entry,compileSource)=>{
    const {manifest,envelope:artifact}=compileSource(source,entry)
    const capability=reader.requiredLinkedEnvelopeCapability(artifact)
    assert.equal(manifest.capability,capability)
    registrations.set(name,{artifact,capability,entry})
    return {envelope:artifact,manifest}
  }
  for(const mode of ['entry','uncaught']){
    const entry='./'+mode+'.mjs'
    loadPlan(mode,read(dir,mode),entry,compile)
    assert.match(registrations.get(mode).capability,/\+bounded-sync-finally\+/)
  }
  const entry='./entry.mjs'
  const forged=structuredClone(registrations.get('entry').artifact)
  const tree=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':f')[2][1]
  tree[3][2]=['less',['argument'],['number',1]]
  assert.throws(()=>reader.createLinkedModuleStepper(forged,{exportRead:exportRead(entry)}),/linked defining callable declaration/)
  const compared=new Map()
  for(const feature of ['unwind-number','caught-number']){
    const prefix=feature+'-wire',path=prefix+'/lexical-callable-fixtures/'+feature
    const older=await load(prefix+'/linked-module-envelope.mjs')
    const {compileNamespaceSourceMapping}=await load(prefix+'/linked-source-manifest.mjs')
    const source=read(path,'entry'),compiled=loadPlan(feature,source,entry,compileNamespaceSourceMapping)
    assert.equal(JSON.stringify(compile(source,entry)),JSON.stringify(compiled))
    compared.set(feature,older.runLinkedModuleEnvelope(compiled.envelope,{exportRead:exportRead(entry)}))
  }
  const published=[],completed=[]
  class Endpoint extends RpcTarget{
    run(owner,capability,submitted,...extras){
      const registration=registrations.get(owner)
      assert.equal(extras.length,0,'no caller completion or cleanup')
      assert(registration&&capability===registration.capability,'wrong finally reader')
      assert.deepEqual(submitted,registration.artifact,'wrong registered finally artifact')
      const options={exportRead:exportRead(registration.entry)}
      const machine=reader.createLinkedModuleStepper(registration.artifact,options),signals=[]
      for(let step;(step=machine.step());)signals.push(...step.signals)
      const result=machine.result(),trace=result.trace.map(([,value])=>value)
      if(compared.has(owner))assert.deepEqual(result,compared.get(owner))
      completed.push(owner)
      if(owner==='uncaught'){
        assert.equal(result.status,'SourceThrow')
        assert.equal(result.output,undefined)
        const completion=signals.find(signal=>signal.kind==='uncaught-synchronous-throw').completion
        return {trace,error:completion.value}
      }
      if(owner==='entry'){
        const [normal,abrupt]=signals.filter(signal=>signal.kind==='bounded-ordinary-call')
        assert.deepEqual(normal.events.filter(([tag])=>tag.includes('finally')),
          [['enter-finally',entry+':f',{kind:'return',value:18}],['return-finally',entry+':f',15]])
        assert.deepEqual(abrupt.events.filter(([tag])=>tag.includes('finally')),
          [['enter-finally',entry+':x',{kind:'throw',reason:'number',value:22}],['return-finally',entry+':x',16]])
      }
      published.push(owner)
      return {trace,latest:result.output.value}
    }
  }
  const native=mode=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),mode],opts))
  const expected=native('entry'),failure=native('uncaught')
  assert.deepEqual(failure,{trace:[9,2,9,13],error:22})
  assert.deepEqual(expected,{trace:[9,2,9,10,15,3,13,11,16,1,11,9],latest:14})
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/bounded-sync-finally'))
    const main=registrations.get('entry')
    await assert.rejects(async()=>rpc.run('entry',main.capability,forged),/wrong registered finally artifact/)
    await assert.rejects(async()=>rpc.run('entry',main.capability,registrations.get('uncaught').artifact),/wrong registered finally artifact/)
    await assert.rejects(async()=>rpc.run('entry',registrations.get('unwind-number').capability,main.artifact),/wrong finally reader/)
    await assert.rejects(async()=>rpc.run('entry',main.capability,main.artifact,23),/no caller completion or cleanup/)
    assert.deepEqual(completed,[])
    const before=requests
    const results=copy(await Promise.all([...registrations].map(([owner,{capability,artifact}])=>rpc.run(owner,capability,artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(results.slice(0,2),[expected,failure])
    const priorNative=JSON.parse(execFileSync('node',['--max-old-space-size=32',
      resolve(root,'unwind-number-wire/lexical-callable-fixtures/unwind-number/native.mjs'),'entry'],opts))
    assert.deepEqual(results[2],priorNative)
    assert.deepEqual(completed,[...registrations.keys()])
    assert.deepEqual(published,['entry','unwind-number','caught-number'])
  }finally{globalThis.fetch=saved}
})

test('normal sync and owned async cleanup preserve completion with separate authority',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('normal-finally-wire/linked-source-manifest.mjs')
  const reader=await load('normal-finally-wire/linked-module-envelope.mjs')
  const older=await load('closure-throw-wire/linked-module-envelope.mjs')
  const {compileNamespaceSourceMapping:compileEarlier}=await load('closure-throw-wire/linked-source-manifest.mjs')
  const priorSync=await load('sync-finally-wire/linked-module-envelope.mjs')
  const {compileNamespaceSourceMapping:compilePriorSync}=await load('sync-finally-wire/linked-source-manifest.mjs')
  const path='normal-finally-wire/lexical-callable-fixtures/normal-finally'
  const asyncPath='closure-throw-wire/lexical-callable-fixtures/finally-throw'
  const priorSyncPath='sync-finally-wire/lexical-callable-fixtures/sync-finally'
  const producer='./producer.mjs',entry='./entry.mjs'
  const source=(dir,files)=>Object.fromEntries(files.map(name=>['./'+name+'.mjs',readFileSync(resolve(root,dir,name+'.mjs'),'utf8')]))
  const exportRead=id=>({module:id,export:'latest',type:'number',cell:id+':latest'})
  const fixtures=[{owner:producer,site:1,occurrence:1,fulfilled:true,value:4},
    {owner:producer,site:2,occurrence:2,fulfilled:true,value:2}]
  const lanes=new Map()
  function register(owner,sources,id,{async=false,oldReader,oldCompile}={}){
    const compiled=compile(sources,id),artifact=compiled.envelope
    const cap=reader.requiredLinkedEnvelopeCapability(artifact)
    assert.equal(cap,compiled.manifest.capability)
    const options={exportRead:exportRead(id),...(async?{fixtureReplies:fixtures}:{})}
    let expected
    if(oldReader){
      const old=oldCompile(sources,id)
      assert.equal(JSON.stringify(artifact),JSON.stringify(old.envelope))
      assert.equal(JSON.stringify(compiled.manifest),JSON.stringify(old.manifest))
      expected=oldReader.runLinkedModuleEnvelope(old.envelope,options)
    }
    lanes.set(owner,{artifact,cap,options,async,expected})
  }
  register('sync-return',source(path,['entry','side']),entry)
  register('sync-throw',source(path,['uncaught','side']),'./uncaught.mjs')
  register('sync-old',source(priorSyncPath,['entry','side']),entry,{oldReader:priorSync,oldCompile:compilePriorSync})
  for(const mode of ['return','throw']){
    const bundle=source(asyncPath,['entry','producer','barrel','side'])
    if(mode==='return')bundle[producer]=readFileSync(resolve(root,asyncPath,'producer-return.mjs'),'utf8')
    register('async-'+mode,bundle,entry,{async:true,oldReader:older,oldCompile:compileEarlier})
  }
  const active=new Map(),published=[]
  class Endpoint extends RpcTarget{
    open(owner,capability,artifact,...extra){
      assert.equal(extra.length,0,'no caller cleanup policy')
      const lane=lanes.get(owner)
      assert(lane&&lane.cap===capability&&!active.has(owner),'wrong shared-finally reader or owner')
      assert.deepEqual(artifact,lane.artifact,'wrong registered finally artifact')
      const machine=reader.createLinkedModuleStepper(lane.artifact,lane.options)
      const receipt=lane.async?{owner,index:0,site:0}:null
      active.set(owner,{machine,receipt,trace:[],snapshots:[]})
      if(!lane.async){
        const live=active.get(owner),signals=[]
        for(let step;(step=machine.step());)signals.push(...step.signals)
        live.sourceCompletion=signals.find(signal=>signal.kind==='uncaught-synchronous-throw')?.completion
        if(owner==='sync-return'||owner==='sync-throw'){
          const [first,second]=signals.filter(signal=>signal.kind==='bounded-ordinary-call')
          const finallyEvents=call=>call.events.filter(([tag])=>tag.includes('finally'))
          assert.deepEqual(finallyEvents(first),[['enter-finally',lane.artifact.entry+':f',{kind:'return',value:18}],
            ['normal-finally',lane.artifact.entry+':f']])
          if(owner==='sync-throw')assert.deepEqual(finallyEvents(second),
            [['enter-finally',lane.artifact.entry+':x',live.sourceCompletion],['normal-finally',lane.artifact.entry+':x']])
        }
        return this.result(owner)
      }
      return {receipt}
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller completion or reply')
      const live=active.get(owner)
      assert(live?.receipt,'no owned async cleanup')
      assert.deepEqual(receipt,live.receipt,'foreign cleanup receipt')
      const step=live.machine.step()
      if(!step){live.receipt=null;return {done:true}}
      const wait=step.after.suspendedAwaits[0],frame=step.after.asyncClosureFrames[0]
      if(step.job.kind==='deliver-namespace-fixture')live.snapshots.push([...live.trace])
      live.trace.push(...step.signals.filter(signal=>signal.kind==='observe').map(signal=>signal.value.value))
      live.receipt={owner,index:receipt.index+1,site:wait?frame?.site??0:0}
      return {receipt:live.receipt,pending:frame?.bodyCompletion??null,
        port:step.after.cells.find(({id})=>id===entry+':latest').contents.kind}
    }
    result(owner){
      const live=active.get(owner),lane=lanes.get(owner)
      assert(live&&!live.receipt,'async cleanup still owns continuation')
      const result=live.machine.result()
      if(lane.expected)assert.deepEqual(result,lane.expected)
      if(result.output)published.push(owner)
      const trace=result.trace.map(([,value])=>value)
      const view=result.output?{trace,latest:result.output.value}:{trace,error:(live.sourceCompletion??result.completion)?.value}
      return lane.async?{...view,checkpoints:live.snapshots,completion:result.completion??null}:view
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
  const native=(dir,...args)=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,dir,'native.mjs'),...args],opts))
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/normal-shared-finally'))
    const sync=lanes.get('sync-return'),asyncReturn=lanes.get('async-return')
    await assert.rejects(async()=>rpc.open('sync-return',asyncReturn.cap,sync.artifact),/wrong shared-finally reader/)
    await assert.rejects(async()=>rpc.open('async-return',asyncReturn.cap,asyncReturn.artifact,fixtures),/no caller cleanup policy/)
    const before=requests
    const [ret,thr,prior,ar,at]=await Promise.all([...lanes].map(([owner,{cap,artifact}])=>rpc.open(owner,cap,artifact)))
    assert.equal(requests-before,1)
    assert.deepEqual(copy(ret),native(path,'entry'))
    assert.deepEqual(copy(thr),native(path,'uncaught'))
    assert.deepEqual(copy(prior),native(priorSyncPath,'entry'))
    let edges=[ar,at]
    for(let i=0;i<3;i++)edges=await Promise.all(edges.map(({receipt})=>rpc.advance(receipt.owner,receipt)))
    assert.deepEqual(edges.map(value=>[value.receipt.site,value.port]),[[2,'uninitialized'],[2,'uninitialized']])
    assert.deepEqual(edges.map(({pending})=>copy(pending)),[
      {kind:'return',value:7},{kind:'throw',value:7,origin:{kind:'source',site:1}},
    ])
    await assert.rejects(async()=>rpc.advance('async-throw',edges[0].receipt),/foreign cleanup receipt/)
    await assert.rejects(async()=>rpc.advance('sync-return',edges[0].receipt),/no owned async cleanup/)
    await assert.rejects(async()=>rpc.advance('async-throw',edges[1].receipt,{kind:'return',value:7}),/no caller completion or reply/)
    await assert.rejects(async()=>rpc.result('async-return'),/async cleanup still owns continuation/)
    assert.deepEqual(published,['sync-return','sync-old'])
    for(let i=0;i<8&&!edges.every(edge=>edge.done);i++)
      edges=await Promise.all(edges.map(edge=>edge.done?edge:rpc.advance(edge.receipt.owner,edge.receipt)))
    assert(edges.every(edge=>edge.done))
    const [returned,thrown]=copy(await Promise.all([rpc.result('async-return'),rpc.result('async-throw')]))
    assert.deepEqual({trace:returned.trace,checkpoints:returned.checkpoints,awaits:2,latest:returned.latest},native(asyncPath,'ok','return'))
    assert.deepEqual({trace:thrown.trace,checkpoints:thrown.checkpoints,awaits:2,reason:thrown.error},native(asyncPath,'ok','throw'))
    assert.equal(returned.latest,7);assert.equal(thrown.error,7)
    assert.deepEqual(thrown.completion,{kind:'throw',value:7,origin:{kind:'source',site:1}})
    assert.deepEqual(published,['sync-return','sync-old','async-return'])
  }finally{globalThis.fetch=saved}
})

test('authored rethrow keeps the payload, replaces origin and runs outer cleanup',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('sync-rethrow-wire/linked-source-manifest.mjs')
  const reader=await load('sync-rethrow-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',producer='./producer.mjs',exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const asyncPath='closure-throw-wire/lexical-callable-fixtures/finally-throw'
  const syncPath='normal-finally-wire/lexical-callable-fixtures/normal-finally'
  const dir='sync-rethrow-wire/lexical-callable-fixtures/sync-rethrow'
  const read=(path,files)=>Object.fromEntries(files.map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,path,name+'.mjs'),'utf8')]))
  const original=read(dir,['entry','side']),renamed={...original,[entry]:original[entry].replaceAll('reason','caught')}
  const lanes=new Map()
  for(const [owner,sources] of [['original',original],['renamed',renamed]]){
    const {envelope:artifact,manifest}=compile(sources,entry)
    const readerProfile=reader.requiredLinkedEnvelopeCapability(artifact)
    assert.match(readerProfile,/\+bounded-source-rethrow\+bounded-normal-finally\+/)
    assert.equal(manifest.capability,readerProfile)
    lanes.set(owner,{artifact,readerProfile,options:{exportRead}})
  }
  assert.notDeepEqual(lanes.get('original').artifact,lanes.get('renamed').artifact)
  const forged=structuredClone(lanes.get('original').artifact)
  const tree=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':f')[2][1]
  tree[3][1][3][1]=1
  assert.throws(()=>reader.createLinkedModuleStepper(forged,{exportRead}),/linked defining callable declaration/)
  for(const [owner,prefix,path,names] of [
    ['older-sync','normal-finally-wire',syncPath,['entry','side']],
    ['older-async','closure-throw-wire',asyncPath,['entry','producer','barrel','side']],
  ]){
    const {compileNamespaceSourceMapping}=await load(prefix+'/linked-source-manifest.mjs')
    const old=await load(prefix+'/linked-module-envelope.mjs')
    const sources=read(path,names),compiled=compileNamespaceSourceMapping(sources,entry)
    const newer=compile(sources,entry)
    assert.equal(JSON.stringify(newer.envelope),JSON.stringify(compiled.envelope))
    assert.equal(JSON.stringify(newer.manifest),JSON.stringify(compiled.manifest))
    const options={exportRead,...(owner==='older-async'?{fixtureReplies:[
      {owner:producer,site:1,occurrence:1,fulfilled:true,value:4},
      {owner:producer,site:2,occurrence:2,fulfilled:true,value:2},
    ]}:{})}
    lanes.set(owner,{artifact:compiled.envelope,readerProfile:old.requiredLinkedEnvelopeCapability(compiled.envelope),
      options,expected:old.runLinkedModuleEnvelope(compiled.envelope,options)})
  }
  const completed=[],published=[]
  class Endpoint extends RpcTarget{
    run(owner,profile,artifact,...extra){
      assert.equal(extra.length,0,'no caller completion origin')
      const lane=lanes.get(owner)
      assert(lane&&profile===lane.readerProfile,'wrong rethrow reader')
      assert.deepEqual(artifact,lane.artifact,'wrong registered rethrow artifact')
      const machine=reader.createLinkedModuleStepper(lane.artifact,lane.options),signals=[]
      for(let step;(step=machine.step());)signals.push(...step.signals)
      const result=machine.result(),trace=result.trace.map(([,value])=>value)
      completed.push(owner)
      if(lane.expected){
        assert.deepEqual(result,lane.expected)
        if(result.output)published.push(owner)
        return result.output?{trace,latest:result.output.value}:{trace,error:result.completion.value}
      }
      assert.equal(result.status,'SourceThrow')
      assert.equal(result.output,undefined)
      const completion=signals.find(signal=>signal.kind==='uncaught-synchronous-throw').completion
      assert.deepEqual(completion.origin,{kind:'source',site:2})
      const call=signals.find(signal=>signal.kind==='bounded-ordinary-call')
      assert.deepEqual(call.events.filter(([op])=>['throw-number','catch-number','enter-finally','normal-finally'].includes(op)),[
        ['throw-number',entry+':f',18,{kind:'source',site:1}],
        ['catch-number',entry+':f',owner==='original'?'reason':'caught',18],
        ['throw-number',entry+':f',18,{kind:'source',site:2}],
        ['enter-finally',entry+':f',completion],['normal-finally',entry+':f'],
      ])
      return {trace,error:completion.value}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
  const native=(path,...args)=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,path,'native.mjs'),...args],opts))
  const expected=native(dir)
  assert.deepEqual(expected,{trace:[9,2,9,10],error:18})
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/sync-number-rethrow'))
    const lane=lanes.get('original')
    await assert.rejects(async()=>rpc.run('original',lane.readerProfile,forged),/wrong registered rethrow artifact/)
    await assert.rejects(async()=>rpc.run('original',lane.readerProfile,lanes.get('renamed').artifact),/wrong registered rethrow artifact/)
    await assert.rejects(async()=>rpc.run('original',lanes.get('older-sync').readerProfile,lane.artifact),/wrong rethrow reader/)
    await assert.rejects(async()=>rpc.run('original',lane.readerProfile,lane.artifact,{site:1}),/no caller completion origin/)
    assert.deepEqual(completed,[])
    const before=requests
    const results=copy(await Promise.all([...lanes].map(([owner,{artifact,readerProfile}])=>rpc.run(owner,readerProfile,artifact))))
    assert.equal(requests-before,1)
    const asyncNative=native(asyncPath,'ok','throw')
    assert.deepEqual(results,[expected,expected,native(syncPath,'entry'),{trace:asyncNative.trace,error:asyncNative.reason}])
    assert.deepEqual(completed,[...lanes.keys()])
    assert.deepEqual(published,['older-sync'])
  }finally{globalThis.fetch=saved}
})

test('two scalar arguments evaluate left to right and fail before entering the tuple callee',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('tuple-call-wire/linked-source-manifest.mjs')
  const reader=await load('tuple-call-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const dir='tuple-call-wire/lexical-callable-fixtures/tuple-call'
  const olderPath='sync-rethrow-wire/lexical-callable-fixtures/sync-rethrow'
  const unaryPath='expression-call-wire/lexical-callable-fixtures/expression-call'
  const read=path=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,path,name+'.mjs'),'utf8')]))
  const source=read(dir),lanes=new Map()
  const add=(key,compiled)=>{
    const {envelope:artifact,manifest}=compiled,profile=reader.requiredLinkedEnvelopeCapability(artifact)
    assert.equal(manifest.capability,profile)
    lanes.set(key,{artifact,profile})
  }
  add('tuple',compile(source,entry))
  add('renamed',compile({...source,[entry]:source[entry].replaceAll(/\bpair\b/g,'combine')},entry))
  const lane=lanes.get('tuple')
  assert.match(lane.profile,/\+bounded-tuple-call\+/)
  assert.notDeepEqual(lane.artifact,lanes.get('renamed').artifact)
  const forged=structuredClone(lane.artifact)
  const tree=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':f')[2][1]
  tree[3][1]=entry+':g'
  assert.throws(()=>reader.createLinkedModuleStepper(forged,{exportRead}),/linked ordinary callee within depth 4/)
  assert.throws(()=>compile({...source,[entry]:source[entry].replace('pair(g(value + 1), h(value + 2))','pair(g(value + 1))')},entry),
    /ordinary callee within depth 4/)
  for(const [owner,prefix,path] of [['older-rethrow','sync-rethrow-wire',olderPath],['older-unary','expression-call-wire',unaryPath]]){
    const {compileNamespaceSourceMapping:olderCompile}=await load(prefix+'/linked-source-manifest.mjs')
    const sources=read(path),prior=olderCompile(sources,entry),current=compile(sources,entry)
    assert.equal(JSON.stringify(current.envelope),JSON.stringify(prior.envelope))
    assert.equal(JSON.stringify(current.manifest),JSON.stringify(prior.manifest))
    add(owner,prior)
  }
  const completed=[],published=[]
  class Endpoint extends RpcTarget{
    run(owner,profile,artifact,...extra){
      assert.equal(extra.length,0,'no caller arguments or closure')
      const registration=lanes.get(owner)
      assert(registration&&registration.profile===profile,'wrong tuple reader')
      assert.deepEqual(artifact,registration.artifact,'wrong registered tuple artifact')
      const machine=reader.createLinkedModuleStepper(registration.artifact,{exportRead}),signals=[]
      for(let step;(step=machine.step());)signals.push(...step.signals)
      const out=machine.result(),trace=out.trace.map(([,value])=>value)
      assert(trace.every(value=>Number.isInteger(value)&&value>=0))
      completed.push(owner)
      if(owner==='tuple'||owner==='renamed'){
        const [success,first,second]=signals.filter(signal=>signal.kind==='bounded-ordinary-call')
        const target=owner==='tuple'?'pair':'combine'
        assert.deepEqual(success.events.filter(([op])=>['argument','argument-tuple'].includes(op)),
          [['argument',entry+':g',3],['argument',entry+':h',4],['argument-tuple',entry+':'+target,[8,13]]])
        assert.deepEqual([first,second].map(call=>call.events.filter(([op])=>op==='enter').map(([,id])=>id.split(':')[1])),
          [['first','fail','g','h'],['second','g','fail','g','h']])
      }
      if(out.output){published.push(owner);return {trace,latest:out.output.value}}
      assert.equal(out.status,'SourceThrow')
      return {trace,error:signals.find(signal=>signal.kind==='uncaught-synchronous-throw').completion.value}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
  const native=path=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,path,'native.mjs')],opts))
  const original=native(dir)
  assert.deepEqual(original,{trace:[9,3,4,21,22,8,14,23,3,9,15,24,2,3,19],latest:20})
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/ordered-scalar-tuple'))
    await assert.rejects(async()=>rpc.run('tuple',lane.profile,forged),/wrong registered tuple artifact/)
    await assert.rejects(async()=>rpc.run('tuple',lane.profile,lanes.get('renamed').artifact),/wrong registered tuple artifact/)
    await assert.rejects(async()=>rpc.run('tuple',lanes.get('older-unary').profile,lane.artifact),/wrong tuple reader/)
    await assert.rejects(async()=>rpc.run('tuple',lane.profile,lane.artifact,[13,8]),/no caller arguments or closure/)
    assert.deepEqual(completed,[])
    const before=requests
    const outcomes=copy(await Promise.all([...lanes].map(([owner,{artifact,profile}])=>rpc.run(owner,profile,artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(outcomes,[original,original,native(olderPath),native(unaryPath)])
    assert.deepEqual(completed,[...lanes.keys()])
    assert.deepEqual(published,['tuple','renamed','older-unary'])
  }finally{globalThis.fetch=saved}
})

test('tuple defaults distinguish omitted and void zero from supplied zero over wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('tuple-default-wire/linked-source-manifest.mjs')
  const reader=await load('tuple-default-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const dir='tuple-default-wire/lexical-callable-fixtures/tuple-default'
  const olderPath='tuple-call-wire/lexical-callable-fixtures/tuple-call'
  const unaryPath='expression-call-wire/lexical-callable-fixtures/expression-call'
  const read=path=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,path,name+'.mjs'),'utf8')]))
  const source=read(dir),lanes=new Map()
  const add=(key,compiled)=>{
    const {envelope:artifact,manifest}=compiled,profile=reader.requiredLinkedEnvelopeCapability(artifact)
    assert.equal(manifest.capability,profile)
    lanes.set(key,{artifact,profile})
  }
  add('tuple',compile(source,entry))
  add('renamed',compile({...source,[entry]:source[entry].replaceAll(/\bpair\b/g,'combine')},entry))
  const lane=lanes.get('tuple')
  assert.match(lane.profile,/\+bounded-parameter-default\+bounded-tuple-call\+/)
  assert.notDeepEqual(lane.artifact,lanes.get('renamed').artifact)
  const forged=structuredClone(lane.artifact)
  const descriptor=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':pair')[2]
  descriptor[3][1]=['parameter',1]
  assert.throws(()=>reader.createLinkedModuleStepper(forged,{exportRead}),/linked defining callable declaration/)
  const missing=structuredClone(lane.artifact)
  missing.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':pair')[2].pop()
  assert.throws(()=>reader.createLinkedModuleStepper(missing,{exportRead}),/linked ordinary callee within depth 4/)
  for(const [owner,prefix,path] of [['older-tuple','tuple-call-wire',olderPath],['older-unary','expression-call-wire',unaryPath]]){
    const {compileNamespaceSourceMapping:olderCompile}=await load(prefix+'/linked-source-manifest.mjs')
    const sources=read(path),prior=olderCompile(sources,entry),current=compile(sources,entry)
    assert.equal(JSON.stringify(current.envelope),JSON.stringify(prior.envelope))
    assert.equal(JSON.stringify(current.manifest),JSON.stringify(prior.manifest))
    add(owner,prior)
  }
  const completed=[],published=[]
  class Endpoint extends RpcTarget{
    run(owner,profile,artifact,...extra){
      assert.equal(extra.length,0,'no caller arguments or closure')
      const registration=lanes.get(owner)
      assert(registration&&registration.profile===profile,'wrong tuple reader')
      assert.deepEqual(artifact,registration.artifact,'wrong registered tuple artifact')
      const machine=reader.createLinkedModuleStepper(registration.artifact,{exportRead}),signals=[]
      for(let step;(step=machine.step());)signals.push(...step.signals)
      const out=machine.result(),trace=out.trace.map(([,value])=>value)
      assert(trace.every(value=>Number.isInteger(value)&&value>=0))
      completed.push(owner)
      if(owner==='tuple'||owner==='renamed'){
        const [absent,given,explicit]=signals.filter(signal=>signal.kind==='bounded-ordinary-call')
        const target=entry+':'+(owner==='tuple'?'pair':'combine')
        const events=call=>call.events.filter(([kind])=>['argument','argument-tuple','default-parameter'].includes(kind))
        assert.deepEqual(events(absent),[['argument',entry+':g',3],['argument-tuple',target,[8]],
          ['default-parameter',target,1,11]])
        assert.deepEqual(events(given),[['argument',entry+':g',3],['argument',entry+':zero',0],
          ['argument-tuple',target,[8,0]]])
        assert.deepEqual(events(explicit),[['argument',entry+':g',4],['argument-tuple',target,[9]],
          ['default-parameter',target,1,12]])
      }
      if(out.output){published.push(owner);return {trace,latest:out.output.value}}
      assert.equal(out.status,'SourceThrow')
      return {trace,error:signals.find(signal=>signal.kind==='uncaught-synchronous-throw').completion.value}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
  const native=path=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,path,'native.mjs')],opts))
  const original=native(dir)
  assert.deepEqual(original,{trace:[9,3,11,19,3,0,0,8,4,12,21,2,0,0],latest:7})
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/ordered-default-tuple'))
    await assert.rejects(async()=>rpc.run('tuple',lane.profile,forged),/wrong registered tuple artifact/)
    await assert.rejects(async()=>rpc.run('tuple',lane.profile,lanes.get('renamed').artifact),/wrong registered tuple artifact/)
    await assert.rejects(async()=>rpc.run('tuple',lanes.get('older-unary').profile,lane.artifact),/wrong tuple reader/)
    await assert.rejects(async()=>rpc.run('tuple',lane.profile,lane.artifact,[13,8]),/no caller arguments or closure/)
    assert.deepEqual(completed,[])
    const before=requests
    const outcomes=copy(await Promise.all([...lanes].map(([owner,{artifact,profile}])=>rpc.run(owner,profile,artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(outcomes,[original,original,native(olderPath),native(unaryPath)])
    assert.deepEqual(completed,[...lanes.keys()])
    assert.deepEqual(published,['tuple','renamed','older-tuple','older-unary'])
  }finally{globalThis.fetch=saved}
})

test('parameter TDZ follows argument evaluation but prevents body effects over wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('parameter-tdz-wire/linked-source-manifest.mjs')
  const reader=await load('parameter-tdz-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const dir='parameter-tdz-wire/lexical-callable-fixtures/parameter-tdz'
  const olderPath='tuple-default-wire/lexical-callable-fixtures/tuple-default'
  const unaryPath='expression-call-wire/lexical-callable-fixtures/expression-call'
  const read=path=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,path,name+'.mjs'),'utf8')]))
  const source=read(dir),lanes=new Map()
  const add=(key,compiled)=>{
    const {envelope:artifact,manifest}=compiled,profile=reader.requiredLinkedEnvelopeCapability(artifact)
    assert.equal(manifest.capability,profile)
    lanes.set(key,{artifact,profile})
  }
  add('tuple',compile(source,entry))
  add('renamed',compile({...source,[entry]:source[entry].replaceAll(/\bpair\b/g,'combine')},entry))
  const lane=lanes.get('tuple')
  assert.match(lane.profile,/\+bounded-parameter-tdz\+bounded-parameter-default\+/)
  assert.notDeepEqual(lane.artifact,lanes.get('renamed').artifact)
  const forged=structuredClone(lane.artifact)
  forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':pair')[2].pop()
  assert.throws(()=>reader.createLinkedModuleStepper(forged,{exportRead}),/linked ordinary callee within depth 4/)
  for(const [owner,prefix,path] of [['older-tuple','tuple-default-wire',olderPath],['older-unary','expression-call-wire',unaryPath]]){
    const {compileNamespaceSourceMapping:olderCompile}=await load(prefix+'/linked-source-manifest.mjs')
    const sources=read(path),prior=olderCompile(sources,entry),current=compile(sources,entry)
    assert.equal(JSON.stringify(current.envelope),JSON.stringify(prior.envelope))
    assert.equal(JSON.stringify(current.manifest),JSON.stringify(prior.manifest))
    add(owner,prior)
  }
  const completed=[],published=[]
  class Endpoint extends RpcTarget{
    run(owner,profile,artifact,...extra){
      assert.equal(extra.length,0,'no caller arguments or closure')
      const registration=lanes.get(owner)
      assert(registration&&registration.profile===profile,'wrong tuple reader')
      assert.deepEqual(artifact,registration.artifact,'wrong registered tuple artifact')
      const machine=reader.createLinkedModuleStepper(registration.artifact,{exportRead}),signals=[]
      for(let step;(step=machine.step());)signals.push(...step.signals)
      const out=machine.result(),trace=out.trace.map(([,value])=>value)
      assert(trace.every(value=>Number.isInteger(value)&&value>=0))
      completed.push(owner)
      if(owner==='tuple'||owner==='renamed'){
        const [absent,given,explicit]=signals.filter(signal=>signal.kind==='bounded-ordinary-call')
        const target=entry+':'+(owner==='tuple'?'pair':'combine')
        const events=call=>call.events.filter(([kind])=>kind==='argument-tuple'||kind.includes('parameter')||kind==='observe')
        assert.deepEqual(events(absent),[['argument-tuple',target,[]],
          ['throw-parameter-reference-error',target,1],['catch-parameter-reference-error',entry+':missing',1],
          ['observe',entry+':g',32]])
        assert.deepEqual(events(given),[['observe',entry+':g',3],['argument-tuple',target,[8]],
          ['default-parameter',target,1,3],['observe',target,11]])
        assert.deepEqual(events(explicit),[['observe',entry+':g',12],['argument-tuple',target,[null,17]],
          ['throw-parameter-reference-error',target,1],['catch-parameter-reference-error',entry+':hole',1],
          ['observe',entry+':g',42]])
      }
      if(out.output){published.push(owner);return {trace,latest:out.output.value}}
      assert.equal(out.status,'SourceThrow')
      return {trace,error:signals.find(signal=>signal.kind==='uncaught-synchronous-throw').completion.value}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
  const native=path=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,path,'native.mjs')],opts))
  const original=native(dir)
  assert.deepEqual(original,{trace:[9,32,37,3,11,11,12,42,47,2,10],latest:10})
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/ordered-parameter-tdz'))
    await assert.rejects(async()=>rpc.run('tuple',lane.profile,forged),/wrong registered tuple artifact/)
    await assert.rejects(async()=>rpc.run('tuple',lane.profile,lanes.get('renamed').artifact),/wrong registered tuple artifact/)
    await assert.rejects(async()=>rpc.run('tuple',lanes.get('older-unary').profile,lane.artifact),/wrong tuple reader/)
    await assert.rejects(async()=>rpc.run('tuple',lane.profile,lane.artifact,[13,8]),/no caller arguments or closure/)
    assert.deepEqual(completed,[])
    const before=requests
    const outcomes=copy(await Promise.all([...lanes].map(([owner,{artifact,profile}])=>rpc.run(owner,profile,artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(outcomes,[original,original,native(olderPath),native(unaryPath)])
    assert.deepEqual(completed,[...lanes.keys()])
    assert.deepEqual(published,['tuple','renamed','older-tuple','older-unary'])
  }finally{globalThis.fetch=saved}
})

test('standalone typed lexical defaults coexist with the older raw JavaScript forward case',async()=>{
  const runtime=await load('lexical-defaults-wire/portable-array-spread.mjs')
  const earlier=await load('lexical-defaults-old-wire/portable-array-spread.mjs')
  const {emitTypeScriptModuleArtifact}=await load('lexical-defaults-wire/portable-ts.mjs')
  const typed=(first,observed)=>`import type { Pair } from "./types.js";
    declare function observe(label: "a" | "b"): void;
    export function run(): Pair {
      let [a = ${observed?`(observe("a"), ${first})`:first},
        b = ${observed?'(observe("b"), a + 4)':'a + 4'}]: Pair = [,];
      return [a, b];
    }`
  function emit(source){
    const {entry,javascript}=emitTypeScriptModuleArtifact({
      './entry.ts':source,'./types.ts':'export type Pair = [number?, number?];','./state.ts':'export {};',
    }).moduleArtifact
    assert.deepEqual(Object.keys(javascript),['./entry.js'])
    assert.doesNotMatch(javascript[entry],/import|declare|Pair/)
    return javascript[entry]
  }
  const pure=runtime.lowerBindingDefaults(emit(typed(3,false))),observed=runtime.lowerBindingDefaults(emit(typed(5,true)))
  assert.equal(pure.format,'portable-array-binding-defaults/2')
  assert.equal(observed.format,pure.format)
  assert.throws(()=>emit(typed(3,true).replace('observe("a"), 3','observe("a"), b')),
    error=>error.phase==='typecheck'&&error.codes.includes(2448))
  assert.throws(()=>runtime.runBindingDefaults({...pure,holes:3}),/Outside/)
  const raw=`export function run(forward){
    let b=90;
    try{
      if(forward){
        let [a=(observe('a'),b),b=(observe('b'),2)]=[,];
        return [a,b];
      }
      let [a=(observe('a'),1),b=(observe('b'),a+2)]=[,];
      return [a,b];
    }catch(error){return [error instanceof ReferenceError,b];}
  }`
  const legacy=earlier.lowerBindingDefaults(raw)
  assert.equal(legacy.format,'portable-array-binding-defaults/1')
  assert.equal(JSON.stringify(runtime.lowerBindingDefaults(raw)),JSON.stringify(legacy))
  const lanes=new Map([['pure',pure],['observed',observed],['legacy-success',legacy],['legacy-forward',legacy]])
  const seen=[]
  class Endpoint extends RpcTarget{
    run(owner,format,artifact,...extra){
      assert.equal(extra.length,0,'no caller binding or branch selector')
      const allowed=lanes.get(owner)
      assert(allowed&&format===allowed.format,'wrong lexical defaults reader')
      assert.deepEqual(artifact,allowed,'wrong registered lexical defaults artifact')
      let out
      if(allowed===legacy){
        const forward=owner==='legacy-forward'
        out=runtime.runBindingDefaults(allowed,forward)
        assert.deepEqual(out,earlier.runBindingDefaults(allowed,forward))
      }else out=runtime.runBindingDefaults(allowed)
      seen.push(owner)
      return out
    }
  }
  const native=()=>{
    const trace=[], observe=kind=>trace.push(kind)
    const pure=()=>{let [a=3,b=a+4]=[,];return [a,b]}
    const observed=()=>{let [a=(observe('a'),5),b=(observe('b'),a+4)]=[,];return [a,b]}
    const legacy=forward=>{
      let b=90
      try{
        if(forward){let [a=(observe('a'),b),b=(observe('b'),2)]=[,];return [a,b]}
        let [a=(observe('a'),1),b=(observe('b'),a+2)]=[,]
        return [a,b]
      }catch(error){return [error instanceof ReferenceError,b]}
    }
    return [pure,observed,()=>legacy(false),()=>legacy(true)].map(run=>{
      trace.length=0;const result=run();return {result,trace:[...trace]}
    })
  }
  const {execFileSync}=await import('node:child_process')
  const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
    'console.log(JSON.stringify(('+native.toString()+')()))'],
    {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/lexical-array-binding-defaults'))
    await assert.rejects(async()=>rpc.run('pure',observed.format,observed),/wrong registered lexical defaults artifact/)
    await assert.rejects(async()=>rpc.run('pure',legacy.format,pure),/wrong lexical defaults reader/)
    await assert.rejects(async()=>rpc.run('legacy-success',legacy.format,legacy,true),/no caller binding or branch selector/)
    assert.deepEqual(seen,[])
    const before=requests
    const out=copy(await Promise.all([...lanes].map(([owner,artifact])=>rpc.run(owner,artifact.format,artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(out,expected)
    assert.deepEqual(out,[{result:[3,7],trace:[]},{result:[5,9],trace:['a','b']},
      {result:[1,3],trace:['a','b']},{result:[true,90],trace:['a']}])
    assert.deepEqual(seen,[...lanes.keys()])
  }finally{globalThis.fetch=saved}
})

test('nullable tuple defaults preserve present null false and zero over wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('nullable-default-wire/linked-source-manifest.mjs')
  const reader=await load('nullable-default-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',exportRead={module:entry,export:'latest',type:'number',cell:entry+':latest'}
  const dir='nullable-default-wire/lexical-callable-fixtures/nullable-default'
  const olderPath='parameter-tdz-wire/lexical-callable-fixtures/parameter-tdz'
  const unaryPath='expression-call-wire/lexical-callable-fixtures/expression-call'
  const read=path=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,path,name+'.mjs'),'utf8')]))
  const source=read(dir),lanes=new Map()
  const add=(key,compiled)=>{
    const {envelope:artifact,manifest}=compiled,profile=reader.requiredLinkedEnvelopeCapability(artifact)
    assert.equal(manifest.capability,profile)
    lanes.set(key,{artifact,profile})
  }
  add('tuple',compile(source,entry))
  add('renamed',compile({...source,[entry]:source[entry].replaceAll(/\bpair\b/g,'combine')},entry))
  const lane=lanes.get('tuple')
  assert.match(lane.profile,/\+bounded-nullable-default\+bounded-parameter-default\+/)
  assert.notDeepEqual(lane.artifact,lanes.get('renamed').artifact)
  const forged=structuredClone(lane.artifact)
  const tree=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':nil')[2][1]
  tree[3][1]=entry+':guard'
  assert.throws(()=>reader.createLinkedModuleStepper(forged,{exportRead}),/linked ordinary callee within depth 4/)
  assert.throws(()=>compile({...source,[entry]:source[entry].replace(
    'b === null ? a + 10 : b === false ? a + 20 : b === true ? a + 30 : a + 40','a + b')},entry),/bounded tuple callable/)
  for(const [owner,prefix,path] of [['older-tuple','parameter-tdz-wire',olderPath],['older-unary','expression-call-wire',unaryPath]]){
    const {compileNamespaceSourceMapping:olderCompile}=await load(prefix+'/linked-source-manifest.mjs')
    const sources=read(path),prior=olderCompile(sources,entry),current=compile(sources,entry)
    assert.equal(JSON.stringify(current.envelope),JSON.stringify(prior.envelope))
    assert.equal(JSON.stringify(current.manifest),JSON.stringify(prior.manifest))
    add(owner,prior)
  }
  const completed=[],published=[]
  class Endpoint extends RpcTarget{
    run(owner,profile,artifact,...extra){
      assert.equal(extra.length,0,'no caller arguments or closure')
      const registration=lanes.get(owner)
      assert(registration&&registration.profile===profile,'wrong tuple reader')
      assert.deepEqual(artifact,registration.artifact,'wrong registered tuple artifact')
      const machine=reader.createLinkedModuleStepper(registration.artifact,{exportRead}),signals=[]
      for(let step;(step=machine.step());)signals.push(...step.signals)
      const out=machine.result(),trace=out.trace.map(([,value])=>value)
      assert(trace.every(value=>Number.isInteger(value)&&value>=0))
      completed.push(owner)
      if(owner==='tuple'||owner==='renamed'){
        const calls=signals.filter(signal=>signal.kind==='bounded-ordinary-call')
        const target=entry+':'+(owner==='tuple'?'pair':'combine')
        const events=call=>call.events.filter(([kind])=>['argument-tuple','default-parameter'].includes(kind))
        assert.deepEqual(calls.map(events),[
          [['argument-tuple',target,[7]],['default-parameter',target,1,true]],
          [['argument-tuple',target,[7,null]]],
          [['argument-tuple',target,[7,false]]],
          [['argument-tuple',target,[7,0]]],
          [['argument-tuple',target,[6]],['default-parameter',target,1,true]],
        ])
      }
      if(out.output){published.push(owner);return {trace,latest:out.output.value}}
      assert.equal(out.status,'SourceThrow')
      return {trace,error:signals.find(signal=>signal.kind==='uncaught-synchronous-throw').completion.value}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
  const native=path=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,path,'native.mjs')],opts))
  const original=native(dir)
  assert.deepEqual(original,{trace:[9,2,37,2,17,2,27,2,47,1],latest:36})
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/nullable-tuple'))
    await assert.rejects(async()=>rpc.run('tuple',lane.profile,forged),/wrong registered tuple artifact/)
    await assert.rejects(async()=>rpc.run('tuple',lane.profile,lanes.get('renamed').artifact),/wrong registered tuple artifact/)
    await assert.rejects(async()=>rpc.run('tuple',lanes.get('older-unary').profile,lane.artifact),/wrong tuple reader/)
    await assert.rejects(async()=>rpc.run('tuple',lane.profile,lane.artifact,[13,8]),/no caller arguments or closure/)
    assert.deepEqual(completed,[])
    const before=requests
    const outcomes=copy(await Promise.all([...lanes].map(([owner,{artifact,profile}])=>rpc.run(owner,profile,artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(outcomes,[original,original,native(olderPath),native(unaryPath)])
    assert.deepEqual(completed,[...lanes.keys()])
    assert.deepEqual(published,['tuple','renamed','older-tuple','older-unary'])
  }finally{globalThis.fetch=saved}
})

test('typed ordinary ESM results publish false and null as actual present values',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('scalar-result-wire/linked-source-manifest.mjs')
  const reader=await load('scalar-result-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',dir='scalar-result-wire/lexical-callable-fixtures/scalar-result'
  const read=path=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,path,name+'.mjs'),'utf8')]))
  const sources=read(dir),{envelope:plan,manifest}=compile(sources,entry)
  const alternate=compile({...sources,[entry]:sources[entry].replaceAll('decide','check')},entry).envelope
  const capability=reader.requiredLinkedEnvelopeCapability(plan)
  assert.match(capability,/\+bounded-typed-result\+/)
  assert.equal(manifest.capability,capability)
  assert.deepEqual(manifest.sites.filter(site=>site.kind==='callable-call').map(site=>site.result),
    ['boolean','boolean','null','null','boolean'])
  assert.notDeepEqual(alternate,plan)
  const forged=structuredClone(plan)
  forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':decide')[2][2]='null-result'
  assert.throws(()=>reader.createLinkedModuleStepper(forged),/linked defining callable declaration/)
  assert.throws(()=>compile({...sources,[entry]:sources[entry].replace('observe(decide(1))',
    'const invalid = (n) => { const x = decide(n + 1); return x + 1 }; observe(invalid(0))')},entry),
  /ordinary callee within depth 4/)
  const lanes=new Map()
  const add=(owner,artifact,key,type,expected)=>lanes.set(owner,{artifact,
    key,type,expected,capability:reader.requiredLinkedEnvelopeCapability(artifact)})
  add('null',plan,'latest','null')
  add('false',plan,'eligible','boolean')
  add('renamed',alternate,'eligible','boolean')
  for(const [prefix,fixture] of [['nullable-default-wire','nullable-default'],['expression-call-wire','expression-call']]){
    const {compileNamespaceSourceMapping:compileOld}=await load(prefix+'/linked-source-manifest.mjs')
    const old=await load(prefix+'/linked-module-envelope.mjs')
    const prior=read(prefix+'/lexical-callable-fixtures/'+fixture),oldCompiled=compileOld(prior,entry),fresh=compile(prior,entry)
    assert.equal(JSON.stringify(fresh.envelope),JSON.stringify(oldCompiled.envelope))
    assert.equal(JSON.stringify(fresh.manifest),JSON.stringify(oldCompiled.manifest))
    const options={exportRead:{module:entry,export:'latest',cell:entry+':latest',type:'number'}}
    add(fixture,oldCompiled.envelope,'latest','number',old.runLinkedModuleEnvelope(oldCompiled.envelope,options))
  }
  const published=[]
  class Endpoint extends RpcTarget{
    get(owner,format,artifact,...extra){
      assert.equal(extra.length,0,'no caller export selection or coercion')
      const lane=lanes.get(owner)
      assert(lane&&lane.capability===format,'wrong scalar result reader')
      assert.deepEqual(artifact,lane.artifact,'wrong registered scalar result artifact')
      const cell=entry+':'+lane.key
      const machine=reader.createLinkedModuleStepper(lane.artifact,{exportRead:{module:entry,export:lane.key,cell,type:lane.type}})
      assert.equal(machine.snapshot().cells.find(record=>record.id===cell).contents.kind,'uninitialized')
      for(let step; (step=machine.step());){}
      const result=machine.result(),{output}=result
      if(lane.expected)assert.deepEqual(result,lane.expected)
      assert.equal(output.type,lane.type)
      assert(Object.hasOwn(output,'value'))
      assert.deepEqual(machine.snapshot().cells.find(record=>record.id===cell).contents,{kind:lane.type,value:output.value})
      published.push(owner)
      return {output,trace:result.trace.map(([,value])=>value)}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
  const native=path=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,path,'native.mjs')],opts))
  const expected=native(dir)
  assert.deepEqual(expected,{trace:[9,true,false,null],latest:null,eligible:false})
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/typed-scalar-export'))
    await assert.rejects(async()=>rpc.get('null',capability,forged),/wrong registered scalar result artifact/)
    await assert.rejects(async()=>rpc.get('false',capability,alternate),/wrong registered scalar result artifact/)
    await assert.rejects(async()=>rpc.get('false',lanes.get('expression-call').capability,plan),/wrong scalar result reader/)
    await assert.rejects(async()=>rpc.get('null',capability,plan,{type:'number'}),/no caller export selection or coercion/)
    assert.deepEqual(published,[])
    const before=requests
    const result=copy(await Promise.all([...lanes].map(([owner,{artifact,capability}])=>rpc.get(owner,capability,artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(result.slice(0,3).map(({trace,output})=>[trace,output.type,output.value]),[
      [expected.trace,'null',expected.latest],[expected.trace,'boolean',expected.eligible],
      [expected.trace,'boolean',expected.eligible],
    ])
    for(const [i,[prefix,fixture]] of [['nullable-default-wire','nullable-default'],['expression-call-wire','expression-call']].entries()){
      const older=native(prefix+'/lexical-callable-fixtures/'+fixture)
      assert.deepEqual({trace:result[i+3].trace,latest:result[i+3].output.value},older)
      assert.equal(result[i+3].output.type,'number')
    }
    assert.deepEqual(published,[...lanes.keys()])
  }finally{globalThis.fetch=saved}
})

test('checked ordinary ESM false and null drive the same stepped Values array-length reply',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {emitTypeScriptModuleArtifact}=await load('typed-scalar-composition/portable-ts.mjs')
  const {compileNamespaceSourceMapping:compile,verifyNamespaceSourceMapping:verify}=await load('scalar-result-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:moduleStepper}=await load('scalar-result-wire/linked-module-envelope.mjs')
  const {lowerPause}=await load('stepped-function/portable-pause.mjs')
  const {startSteppedPauseFunction:start,resumeSteppedPauseFunction:resume}=await load('stepped-function/portable-step-state.mjs')
  const typed=`import "./state.mjs";
    import type { Count } from "./types.mjs";
    declare function observe(value: Count | boolean | null): void;
    const decide = (n: Count): boolean => n < 2;
    const absent = (n: Count): null => n < 2 ? null : null;
    observe(decide(1));
    observe(decide(2));
    observe(absent(1));
    export const latest: null = absent(0);
    export const eligible: boolean = decide(2);`
  const {entry,javascript}=emitTypeScriptModuleArtifact({
    './entry.mts':typed,'./state.mts':'declare function observe(value: number): void; observe(9);',
    './types.mts':'export type Count = number;',
  }).moduleArtifact
  assert.deepEqual(Object.keys(javascript).sort(),['./entry.mjs','./state.mjs'])
  const paired=compile(javascript,entry),modulePlan=paired.envelope,capability=verify(javascript,entry,paired).capability
  assert.match(capability,/\+bounded-typed-result\+/)
  const functionPlan=lowerPause("export async function run(cell){try{const a=[cell,null,8], b=a; cell = (b.length = await pauseScalar('rhs')); observe(a.length); await pause('check'); return cell;}finally{observe(cell);}}",{functionPort:true,settledAwait:true})
  const ports=new Map([['boolean',{module:entry,export:'eligible',cell:entry+':eligible',type:'boolean'}],
    ['null',{module:entry,export:'latest',cell:entry+':latest',type:'null'}]])
  const live=new Map(),publication=[]
  class Endpoint extends RpcTarget{
    open(owner,reader,compiled,program,...extra){
      assert.equal(extra.length,0,'no caller scalar or port')
      const exportRead=ports.get(owner)
      assert(exportRead&&reader===capability&&!live.has(owner),'wrong composition reader or owner')
      assert.deepEqual(compiled,modulePlan,'wrong registered module artifact')
      assert.deepEqual(program,functionPlan,'wrong registered Values artifact')
      const runner=moduleStepper(modulePlan,{exportRead})
      assert.deepEqual(runner.snapshot().cells.find(cell=>cell.id===exportRead.cell).contents,{kind:'uninitialized'})
      while(runner.step()){}
      const {trace,output}=runner.result()
      assert(Object.hasOwn(output,'value')&&output.type===exportRead.type)
      const edge=start(functionPlan,4),receipt={owner,stage:1,step:edge.step}
      live.set(owner,{output,edge,receipt})
      return {receipt,edge,export:output,trace:trace.map(([,value])=>value)}
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller scalar or checkpoint')
      const state=live.get(owner)
      assert(state?.receipt,'no owned Values edge')
      assert.deepEqual(receipt,state.receipt,'wrong Values permit')
      const {edge,output}=state
      if(receipt.stage===1){
        assert.equal(edge.replyFormat,'portable-scalar-reply/1')
        const reply={format:edge.replyFormat,kind:'resolve',step:edge.step,type:output.type,value:output.value}
        state.edge=resume(functionPlan,edge.checkpoint,reply)
        state.receipt={owner,stage:2,step:state.edge.step}
        return {receipt:state.receipt,edge:state.edge}
      }
      const out=resume(functionPlan,edge.checkpoint,{kind:'resolve',step:edge.step,value:8})
      state.receipt=null
      publication.push(owner)
      return out
    }
  }
  const native=async()=>{
    const trace=[], observe=value=>trace.push(value), decide=n=>n<2, absent=n=>n<2?null:null
    observe(9);observe(decide(1));observe(decide(2));observe(absent(1))
    const cases=[]
    for(const raw of [decide(2),absent(0)]){
      const tape=[]
      let release
      const hold=new Promise(resolve=>{release=resolve}),array=[4,null,8]
      let cell=4
      const pending=(async()=>{try{cell=(array.length=await hold);tape.push(array.length);await Promise.resolve(8);return cell}finally{tape.push(cell)}})()
      const before=array.length
      release(raw)
      const result=await pending
      cases.push({before,after:array.length,result,tape})
    }
    return {trace,cases}
  }
  const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
    'console.log(JSON.stringify(await ('+native.toString()+')()))'],
    {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/ordinary-esm-values-scalar'))
    await assert.rejects(async()=>rpc.open('boolean',capability,modulePlan,functionPlan,0),/no caller scalar or port/)
    await assert.rejects(async()=>rpc.open('boolean',capability,modulePlan,{...functionPlan,format:'unregistered'}),/wrong registered Values artifact/)
    const before=requests
    const started=copy(await Promise.all([...ports].map(([owner])=>rpc.open(owner,capability,modulePlan,functionPlan))))
    assert.equal(requests-before,1)
    for(const [i,edge] of started.entries()){
      assert.deepEqual(edge.export,{...ports.get(edge.receipt.owner),value:expected.cases[i].result})
      assert.deepEqual(edge.trace,expected.trace)
      assert.equal(edge.edge.checkpoint.heap.objects[0].length,expected.cases[i].before)
    }
    assert.deepEqual(started[0].edge,started[1].edge)
    const [bool,nil]=started
    await assert.rejects(async()=>rpc.advance('boolean',nil.receipt),/wrong Values permit/)
    await assert.rejects(async()=>rpc.advance('boolean',bool.receipt,{type:'null',value:null}),/no caller scalar or checkpoint/)
    assert.deepEqual(publication,[])
    const settled=copy(await Promise.all(started.map(({receipt})=>rpc.advance(receipt.owner,receipt))))
    for(const [i,step] of settled.entries()){
      const {owner}=step.receipt
      assert.equal(step.edge.checkpoint.heap.objects[0].length,expected.cases[i].after)
      assert.deepEqual(step.edge.checkpoint.replies,[{format:'portable-scalar-reply/1',kind:'resolve',
        step:started[i].edge.step,type:owner,value:expected.cases[i].result}])
    }
    assert.deepEqual(publication,[])
    await assert.rejects(async()=>rpc.advance('boolean',bool.receipt),/wrong Values permit/)
    const result=copy(await Promise.all(settled.map(({receipt})=>rpc.advance(receipt.owner,receipt))))
    assert.deepEqual(result,expected.cases.map(({result,tape})=>({result:{kind:'return',value:result},observations:tape})))
    assert.deepEqual(publication,['boolean','null'])
  }finally{globalThis.fetch=saved}
})

test('canonical typed calls consume Boolean and null internally without coercion',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('typed-caller-wire/linked-source-manifest.mjs')
  const reader=await load('typed-caller-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',dir='typed-caller-wire/lexical-callable-fixtures/typed-caller'
  const read=path=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,path,name+'.mjs'),'utf8')]))
  const sources=read(dir),{envelope:plan,manifest}=compile(sources,entry)
  const alternate=compile({...sources,[entry]:sources[entry].replaceAll('combined','check')},entry).envelope
  const capability=reader.requiredLinkedEnvelopeCapability(plan)
  assert.match(capability,/\+bounded-typed-call\+bounded-typed-result\+/)
  assert.equal(manifest.capability,capability)
  assert.notDeepEqual(alternate,plan)
  const forged=structuredClone(plan)
  const body=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':combined')[2][1]
  body[1][1][1]=entry+':decide'
  assert.throws(()=>reader.createLinkedModuleStepper(forged),/linked ordinary callee within depth 4/)
  assert.throws(()=>compile({...sources,[entry]:sources[entry].replace('absent(n + 3) === null','decide(n + 3) === null')},entry),
    /typed Boolean or null result/)
  const lanes=new Map()
  const add=(owner,artifact,key,type,expected)=>lanes.set(owner,{artifact,
    key,type,expected,capability:reader.requiredLinkedEnvelopeCapability(artifact)})
  add('null',plan,'latest','null')
  add('boolean',plan,'eligible','boolean')
  add('renamed',alternate,'eligible','boolean')
  for(const [prefix,fixture,key,type] of [
    ['scalar-result-wire','scalar-result','eligible','boolean'],['expression-call-wire','expression-call','latest','number'],
  ]){
    const {compileNamespaceSourceMapping:compileOld}=await load(prefix+'/linked-source-manifest.mjs')
    const old=await load(prefix+'/linked-module-envelope.mjs')
    const prior=read(prefix+'/lexical-callable-fixtures/'+fixture),oldCompiled=compileOld(prior,entry),fresh=compile(prior,entry)
    assert.equal(JSON.stringify(fresh.envelope),JSON.stringify(oldCompiled.envelope))
    assert.equal(JSON.stringify(fresh.manifest),JSON.stringify(oldCompiled.manifest))
    const options={exportRead:{module:entry,export:key,cell:entry+':'+key,type}}
    add(fixture,oldCompiled.envelope,key,type,old.runLinkedModuleEnvelope(oldCompiled.envelope,options))
  }
  const published=[]
  class Endpoint extends RpcTarget{
    get(owner,format,artifact,...extra){
      assert.equal(extra.length,0,'no caller export selection or coercion')
      const lane=lanes.get(owner)
      assert(lane&&lane.capability===format,'wrong scalar result reader')
      assert.deepEqual(artifact,lane.artifact,'wrong registered scalar result artifact')
      const cell=entry+':'+lane.key
      const machine=reader.createLinkedModuleStepper(lane.artifact,{exportRead:{module:entry,export:lane.key,cell,type:lane.type}})
      assert.equal(machine.snapshot().cells.find(record=>record.id===cell).contents.kind,'uninitialized')
      const signals=[]
      for(let step; (step=machine.step());)signals.push(...step.signals)
      if(!lane.expected){
        const first=signals.find(signal=>signal.kind==='bounded-ordinary-call')
        assert.deepEqual(first.events.filter(([kind])=>kind==='return'),[
          ['return',entry+':absent',null],['return',entry+':decide',true],
          ['return',entry+':'+(owner==='renamed'?'check':'combined'),false],
        ])
      }
      const result=machine.result(),{output}=result
      if(lane.expected)assert.deepEqual(result,lane.expected)
      assert.equal(output.type,lane.type)
      assert(Object.hasOwn(output,'value'))
      assert.deepEqual(machine.snapshot().cells.find(record=>record.id===cell).contents,{kind:lane.type,value:output.value})
      published.push(owner)
      return {output,trace:result.trace.map(([,value])=>value)}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
  const native=path=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,path,'native.mjs')],opts))
  const expected=native(dir)
  assert.deepEqual(expected,{trace:[9,4,1,false,5,2,true,0,5,2],latest:null,eligible:true})
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/typed-ordinary-consumption'))
    await assert.rejects(async()=>rpc.get('null',capability,forged),/wrong registered scalar result artifact/)
    await assert.rejects(async()=>rpc.get('boolean',capability,alternate),/wrong registered scalar result artifact/)
    await assert.rejects(async()=>rpc.get('boolean',lanes.get('expression-call').capability,plan),/wrong scalar result reader/)
    await assert.rejects(async()=>rpc.get('null',capability,plan,{type:'number'}),/no caller export selection or coercion/)
    assert.deepEqual(published,[])
    const before=requests
    const result=copy(await Promise.all([...lanes].map(([owner,{artifact,capability}])=>rpc.get(owner,capability,artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(result.slice(0,3).map(({trace,output})=>[trace,output.type,output.value]),[
      [expected.trace,'null',expected.latest],[expected.trace,'boolean',expected.eligible],
      [expected.trace,'boolean',expected.eligible],
    ])
    const oldScalar=native('scalar-result-wire/lexical-callable-fixtures/scalar-result')
    const oldNumber=native('expression-call-wire/lexical-callable-fixtures/expression-call')
    assert.deepEqual(result.slice(3).map(({trace,output})=>[trace,output.type,output.value]),[
      [oldScalar.trace,'boolean',oldScalar.eligible],[oldNumber.trace,'number',oldNumber.latest],
    ])
    assert.deepEqual(published,[...lanes.keys()])
  }finally{globalThis.fetch=saved}
})

test('ordinary string returns preserve composed and decomposed UTF-16 over wire',async()=>{
  const {execFileSync}=await import('node:child_process')
  const {compileNamespaceSourceMapping:compile}=await load('string-result-wire/linked-source-manifest.mjs')
  const reader=await load('string-result-wire/linked-module-envelope.mjs')
  const entry='./entry.mjs',dir='string-result-wire/lexical-callable-fixtures/string-result'
  const read=path=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,path,name+'.mjs'),'utf8')]))
  const sources=read(dir),{envelope:plan,manifest}=compile(sources,entry)
  const alternate=compile({...sources,[entry]:sources[entry].replaceAll('same','check')},entry).envelope
  const capability=reader.requiredLinkedEnvelopeCapability(plan)
  assert.match(capability,/\+bounded-string-result\+bounded-typed-call\+bounded-typed-result\+/)
  assert.equal(manifest.capability,capability)
  assert.notDeepEqual(alternate,plan)
  const forge=invalid=>{
    const forged=structuredClone(plan)
    const tree=forged.modules.find(({url})=>url===entry).steps.find(op=>op[1]===entry+':word')[2][1]
    tree[2][2][1]=invalid
    return forged
  }
  for(const invalid of ['\uD800','\uDC00','x'.repeat(65)])
    assert.throws(()=>reader.createLinkedModuleStepper(forge(invalid)),/linked defining callable declaration/)
  const forged=forge('x'.repeat(65))
  assert.throws(()=>compile({...sources,[entry]:sources[entry].replace("'\\u00e9😀'","'\\uD800'")},entry),
    /Invalid bounded scalar string/)
  const lanes=new Map()
  const add=(owner,artifact,key,type,expected)=>lanes.set(owner,{artifact,
    key,type,expected,capability:reader.requiredLinkedEnvelopeCapability(artifact)})
  add('string',plan,'latest','string')
  add('boolean',plan,'eligible','boolean')
  add('renamed',alternate,'eligible','boolean')
  for(const [prefix,fixture,key,type] of [
    ['scalar-result-wire','scalar-result','eligible','boolean'],['typed-caller-wire','typed-caller','latest','null'],['expression-call-wire','expression-call','latest','number'],
  ]){
    const {compileNamespaceSourceMapping:compileOld}=await load(prefix+'/linked-source-manifest.mjs')
    const old=await load(prefix+'/linked-module-envelope.mjs')
    const prior=read(prefix+'/lexical-callable-fixtures/'+fixture),oldCompiled=compileOld(prior,entry),fresh=compile(prior,entry)
    assert.equal(JSON.stringify(fresh.envelope),JSON.stringify(oldCompiled.envelope))
    assert.equal(JSON.stringify(fresh.manifest),JSON.stringify(oldCompiled.manifest))
    const options={exportRead:{module:entry,export:key,cell:entry+':'+key,type}}
    add(fixture,oldCompiled.envelope,key,type,old.runLinkedModuleEnvelope(oldCompiled.envelope,options))
  }
  const published=[]
  class Endpoint extends RpcTarget{
    get(owner,format,artifact,...extra){
      assert.equal(extra.length,0,'no caller export selection or coercion')
      const lane=lanes.get(owner)
      assert(lane&&lane.capability===format,'wrong scalar result reader')
      assert.deepEqual(artifact,lane.artifact,'wrong registered scalar result artifact')
      const cell=entry+':'+lane.key
      const machine=reader.createLinkedModuleStepper(lane.artifact,{exportRead:{module:entry,export:lane.key,cell,type:lane.type}})
      assert.equal(machine.snapshot().cells.find(record=>record.id===cell).contents.kind,'uninitialized')
      const signals=[]
      for(let step; (step=machine.step());)signals.push(...step.signals)
      if(!lane.expected){
        const calls=signals.filter(signal=>signal.kind==='bounded-ordinary-call')
        const values=calls.slice(0,2).flatMap(call=>call.events.filter(([kind,id])=>kind==='return'&&id===entry+':word').map(([, ,value])=>value))
        assert.deepEqual(values,['e\u0301😀','é😀'])
        assert.notEqual(values[0],values[1])
        assert.deepEqual(values.map(value=>Array.from({length:value.length},(_,i)=>value.charCodeAt(i))),
          [[101,769,55357,56832],[233,55357,56832]])
      }
      const result=machine.result(),{output}=result
      if(lane.expected)assert.deepEqual(result,lane.expected)
      assert.equal(output.type,lane.type)
      assert(Object.hasOwn(output,'value'))
      assert.deepEqual(machine.snapshot().cells.find(record=>record.id===cell).contents,{kind:lane.type,value:output.value})
      published.push(owner)
      return {output,trace:result.trace.map(([,value])=>value)}
    }
  }
  const opts={timeout:2000,maxBuffer:8192,env:{PATH:process.env.PATH}}
  const native=path=>JSON.parse(execFileSync('node',['--max-old-space-size=32',resolve(root,path,'native.mjs')],opts))
  const expected=native(dir)
  assert.deepEqual(expected,{trace:[9,1,'e\u0301😀',2,'é😀',1,true,2,false,2,1],latest:'é😀',eligible:true})
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/typed-string-result'))
    await assert.rejects(async()=>rpc.get('string',capability,forged),/wrong registered scalar result artifact/)
    await assert.rejects(async()=>rpc.get('boolean',capability,alternate),/wrong registered scalar result artifact/)
    await assert.rejects(async()=>rpc.get('boolean',lanes.get('expression-call').capability,plan),/wrong scalar result reader/)
    await assert.rejects(async()=>rpc.get('string',capability,plan,{type:'number'}),/no caller export selection or coercion/)
    assert.deepEqual(published,[])
    const before=requests
    const result=copy(await Promise.all([...lanes].map(([owner,{artifact,capability}])=>rpc.get(owner,capability,artifact))))
    assert.equal(requests-before,1)
    assert.deepEqual(result.slice(0,3).map(({trace,output})=>[trace,output.type,output.value]),[
      [expected.trace,'string',expected.latest],[expected.trace,'boolean',expected.eligible],
      [expected.trace,'boolean',expected.eligible],
    ])
    const oldScalar=native('scalar-result-wire/lexical-callable-fixtures/scalar-result')
    const oldCaller=native('typed-caller-wire/lexical-callable-fixtures/typed-caller')
    const oldNumber=native('expression-call-wire/lexical-callable-fixtures/expression-call')
    assert.deepEqual(result.slice(3).map(({trace,output})=>[trace,output.type,output.value]),[
      [oldScalar.trace,'boolean',oldScalar.eligible],[oldCaller.trace,'null',oldCaller.latest],
      [oldNumber.trace,'number',oldNumber.latest],
    ])
    assert.deepEqual(published,[...lanes.keys()])
  }finally{globalThis.fetch=saved}
})

test('registered scalar reply v2 composes canonical ports and an explicit undefined fixture',async()=>{
  const {emitTypeScriptModuleArtifact}=await load('scalar-reply-v2-wire/portable-ts.mjs')
  const {lowerPause}=await load('scalar-reply-v2-wire/portable-pause.mjs')
  const {startSteppedPauseFunction:start,resumeSteppedPauseFunction:resume,valueReplyFormat}=await load('scalar-reply-v2-wire/portable-step-state.mjs')
  const {lowerPause:oldLower}=await load('stepped-function/portable-pause.mjs')
  const {startSteppedPauseFunction:oldStart,resumeSteppedPauseFunction:oldResume}=await load('stepped-function/portable-step-state.mjs')
  const {compileNamespaceSourceMapping:compile}=await load('string-result-wire/linked-source-manifest.mjs')
  const {createLinkedModuleStepper:stepper}=await load('string-result-wire/linked-module-envelope.mjs')
  const typed=`import type { Value } from "./types.js";
    declare function pauseValue(label: "left" | "right"): Promise<Value>;
    declare function observe(value: Value): void;
    export async function run(cell: Value): Promise<Value> {
      try { cell = (await pauseValue("left")) ?? ((await pauseValue("right")) ?? 7); return cell; }
      finally { observe(cell); }
    }`
  const {entry:fnEntry,javascript}=emitTypeScriptModuleArtifact({
    './entry.ts':typed,'./state.ts':'export {};','./types.ts':'export type Value = number | boolean | string | null | undefined;',
  }).moduleArtifact
  assert.deepEqual(Object.keys(javascript),['./entry.js'])
  const opts={functionPort:true,settledAwait:true}
  const program=lowerPause(javascript[fnEntry],opts)
  const entry='./entry.mjs'
  const source=prefix=>Object.fromEntries(['entry','side'].map(name=>['./'+name+'.mjs',
    readFileSync(resolve(root,prefix,'lexical-callable-fixtures',prefix.replace('-wire',''),name+'.mjs'),'utf8')]))
  const booleanNullPlan=compile(source('scalar-result-wire'),entry).envelope
  const stringPlan=compile(source('string-result-wire'),entry).envelope
  const port=(artifact,key,type)=>({artifact,read:{module:entry,export:key,cell:entry+':'+key,type}})
  const linked={
    boolean:port(booleanNullPlan,'eligible','boolean'),null:port(booleanNullPlan,'latest','null'),
    string:port(stringPlan,'latest','string'),
  }
  const missing={type:'undefined',value:{kind:'undefined'}}
  const lanes=new Map([
    ['false',[linked.boolean,linked.string]],['string',[linked.string,missing]],['null',[linked.null,linked.string]],
    ['tagged-undefined',[missing,linked.boolean]],['fallback',[linked.null,missing]],
  ])
  const scalarRecord=spec=>{
    if(!spec.artifact)return spec
    const machine=stepper(spec.artifact,{exportRead:spec.read})
    while(machine.step()){}
    const {output}=machine.result()
    assert(output&&Object.hasOwn(output,'value')&&output.type===spec.read.type)
    return {type:output.type,value:output.value}
  }
  const oldSource="export async function run(cell){try{const a=[cell,null,8],b=a;cell=(b.length=await pauseScalar('rhs'));observe(a.length);await pause('check');return cell;}finally{observe(cell);}}"
  const oldPlan=oldLower(oldSource,opts)
  assert.equal(JSON.stringify(lowerPause(oldSource,opts)),JSON.stringify(oldPlan))
  const live=new Map(),published=[]
  class Endpoint extends RpcTarget{
    open(owner,format,artifact,...extra){
      assert.equal(extra.length,0,'no caller port or scalar')
      assert(lanes.has(owner)&&format===valueReplyFormat&&!live.has(owner),'wrong scalar2 reader or owner')
      assert.deepEqual(artifact,program,'wrong scalar2 program')
      const edge=start(program,0),receipt={owner,ordinal:1,step:edge.step}
      live.set(owner,{edge,receipt})
      return {receipt,label:edge.label,format:edge.replyFormat}
    }
    advance(owner,receipt,...extra){
      assert.equal(extra.length,0,'no caller reply payload')
      const state=live.get(owner)
      assert(state?.receipt,'no owned scalar2 edge')
      assert.deepEqual(receipt,state.receipt,'wrong scalar2 permit')
      const {edge}=state,scalar=scalarRecord(lanes.get(owner)[receipt.ordinal-1])
      const reply={format:valueReplyFormat,kind:'resolve',step:edge.step,...scalar}
      assert(Object.hasOwn(reply,'value')&&reply.value!==undefined)
      const out=resume(program,edge.checkpoint,reply)
      if(out.kind==='pause'){
        state.edge=out;state.receipt={owner,ordinal:receipt.ordinal+1,step:out.step}
        return {receipt:state.receipt,label:out.label,format:out.replyFormat,delivered:reply,recorded:out.checkpoint.replies.at(-1)}
      }
      state.receipt=null;published.push(owner)
      assert(Object.hasOwn(out.result,'value')&&out.result.value!==undefined)
      return {terminal:out,delivered:reply}
    }
    legacy(format,artifact){
      assert.equal(format,'portable-scalar-reply/1')
      assert.deepEqual(artifact,oldPlan)
      const check=(launch,advance)=>{
        const edge=launch(oldPlan,4)
        assert.equal(edge.replyFormat,format)
        const held=advance(oldPlan,edge.checkpoint,{format,kind:'resolve',step:edge.step,type:'null',value:null})
        return advance(oldPlan,held.checkpoint,{kind:'resolve',step:held.step,value:8})
      }
      const result=check(start,resume)
      assert.deepEqual(result,check(oldStart,oldResume))
      return result
    }
  }
  const pending=start(program,0)
  const omitted={format:valueReplyFormat,kind:'resolve',step:pending.step,type:'undefined'}
  assert.throws(()=>resume(program,pending.checkpoint,omitted),/Outside/)
  assert.throws(()=>resume(program,pending.checkpoint,{...omitted,value:undefined}),/Outside/)
  const native=async()=>{
    const outcomes=[]
    for(const [left,right] of [[false,'é😀'],['é😀',undefined],[null,'é😀'],[undefined,false],[null,undefined]]){
      const labels=[],observations=[]
      const pause=async label=>{labels.push(label);return label==='left'?left:right}
      let result
      try{result=(await pause('left'))??((await pause('right'))??7)}finally{observations.push(result)}
      outcomes.push({labels,terminal:{result:{kind:'return',value:result},observations}})
    }
    return outcomes
  }
  const {execFileSync}=await import('node:child_process')
  const expected=JSON.parse(execFileSync('node',['--max-old-space-size=32','--input-type=module','-e',
    'console.log(JSON.stringify(await ('+native.toString()+')()))'],
    {timeout:2000,maxBuffer:8192,encoding:'utf8',env:{PATH:process.env.PATH}}))
  const saved=globalThis.fetch,endpoint=new Endpoint();let requests=0
  globalThis.fetch=(url,init)=>{requests++;return newHttpBatchRpcResponse(new Request(url,init),endpoint)}
  try{
    const rpc=RPC(http('https://fixture.invalid/scalar-reply-v2-composition'))
    await assert.rejects(async()=>rpc.open('false','portable-scalar-reply/1',program),/wrong scalar2 reader/)
    await assert.rejects(async()=>rpc.open('false',valueReplyFormat,program,missing),/no caller port or scalar/)
    const before=requests,owners=[...lanes.keys()]
    const initial=copy(await Promise.all(owners.map(owner=>rpc.open(owner,valueReplyFormat,program))
      .concat(rpc.legacy('portable-scalar-reply/1',oldPlan))))
    assert.equal(requests-before,1)
    assert.deepEqual(initial.pop(),{result:{kind:'return',value:null},observations:[0,null]})
    await assert.rejects(async()=>rpc.advance('false',initial[1].receipt),/wrong scalar2 permit/)
    await assert.rejects(async()=>rpc.advance('false',initial[0].receipt,omitted),/no caller reply payload/)
    assert.deepEqual(published,[])
    const lefts=copy(await Promise.all(initial.map(({receipt})=>rpc.advance(receipt.owner,receipt))))
    assert.deepEqual(lefts.map(({delivered:{type,value}})=>[type,value]),[
      ['boolean',false],['string','é😀'],['null',null],['undefined',{kind:'undefined'}],['null',null],
    ])
    assert.deepEqual(published,['false','string'])
    for(const left of lefts.slice(2))assert.deepEqual(left.recorded,left.delivered)
    await assert.rejects(async()=>rpc.advance('null',initial[2].receipt),/wrong scalar2 permit/)
    const settled=copy(await Promise.all(lefts.slice(2).map(({receipt})=>rpc.advance(receipt.owner,receipt))))
    assert.deepEqual(settled.map(({delivered:{type,value}})=>[type,value]),
      [['string','é😀'],['boolean',false],['undefined',{kind:'undefined'}]])
    assert.deepEqual(lefts.map((left,i)=>({labels:[initial[i].label,...(left.label?[left.label]:[])],
      terminal:left.terminal??settled[i-2].terminal})),expected)
    assert.deepEqual(published,owners)
  }finally{globalThis.fetch=saved}
})
