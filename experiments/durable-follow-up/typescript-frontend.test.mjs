import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { checkAndEraseTypeScriptFixture, compileTypeScriptFixture, explicitEmitProfile } from './portable-ts.mjs'
import { runLinkedFixture } from './portable-esm.mjs'

const { admitEsm, esmReference } = await import(pathToFileURL(resolve(
  process.env.INLINE_PROGRAM_FIXTURE_ROOT ?? '', 'esm-profile.mjs'
)))
const fixture = {
  './types.ts': 'export type Count = number; export interface Unused { locale?: string }',
  './state.ts': 'import type { Count } from "./types.js"; export type { Count } from "./types.js"; export let count: Count = 1; export function set(n: Count): void { count = n; }',
  './entry.ts': 'import { count as value, set as mutate } from "./state.js"; declare function observe(n: number): void; export function run(): void { observe(value); mutate(7); observe(value); mutate(0); observe(value); }',
}
const rejects = (changes, phase, code) => assert.throws(
  () => compileTypeScriptFixture({ ...fixture, ...changes }),
  (error) => error.phase === phase && (code === undefined || error.codes.includes(code))
)

test('erasable types disappear; the checked JS lowers to the same reference and RPC result', async () => {
  const { javascript, plan } = compileTypeScriptFixture(fixture)
  assert.deepEqual(Object.keys(javascript).sort(), ['./entry.js', './state.js'])
  assert.doesNotMatch(javascript['./state.js'], /types\.js|Count/)
  const expected = [['read', 1], ['read', 7], ['read', 0]]
  assert.deepEqual(esmReference(plan), expected)

  class Endpoint extends RpcTarget {
    run(artifact) {
      const trace = []
      runLinkedFixture(admitEsm(artifact), (value) => trace.push(['read', value]))
      return trace
    }
  }
  const saved = globalThis.fetch
  const endpoint = new Endpoint()
  let batches = 0
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/esm')
    batches++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    assert.deepEqual(await RPC(http('https://fixture.invalid/esm')).run(plan), expected)
    assert.equal(batches, 1)
  } finally {
    globalThis.fetch = saved
  }
})

test('syntax, type, and runtime profile failures stay distinct', () => {
  rejects({ './entry.ts': fixture['./entry.ts'].replace('mutate(7)', 'mutate(') }, 'syntax')
  rejects({ './entry.ts': fixture['./entry.ts'].replace('mutate(7)', 'mutate("7")') }, 'typecheck', 2345)
  rejects({ './types.ts': 'export type Count = number; export enum Unsupported { One }' }, 'typecheck', 1294)
  rejects({ './state.ts': fixture['./state.ts'].replace('Count } from "./types.js"', 'Missing as Count } from "./types.js"') }, 'typecheck', 2305)
  rejects({ './entry.ts': fixture['./entry.ts'].replace('mutate(7)', 'mutate(3 + 4)') }, 'runtime-profile')
  rejects({ './entry.ts': '// @ts-nocheck\n' + fixture['./entry.ts'] }, 'compiler-input')
  rejects({ './state.ts': fixture['./state.ts'].replace('import type { Count }', 'import { type Count }') }, 'runtime-profile')
  rejects({ './entry.ts': 'import "./types.js"; ' + fixture['./entry.ts'] }, 'runtime-profile')
  rejects({ './types.ts': 'export type Count = number; export const unintended = 1;' }, 'runtime-profile')
})

test('mixed import and export-type-star retain only the emitted value graph', () => {
  const mixed = {
    ...fixture,
    './state.ts': fixture['./state.ts'].replace('export type { Count }', 'export type *'),
    './entry.ts': fixture['./entry.ts'].replace('import { count as', 'import { type Count, count as')
      .replace('observe(n: number)', 'observe(n: Count)'),
  }
  const frontend = compileTypeScriptFixture(mixed)
  assert.deepEqual(frontend.sourceEdges.map(({ from, specifier, syntax, kind, resolvedSource }) =>
    [from, specifier, syntax, kind, resolvedSource]), [
    ['./state.ts', './types.js', 'import', 'type-declaration', './types.ts'],
    ['./state.ts', './types.js', 'export', 'type-declaration', './types.ts'],
    ['./entry.ts', './state.js', 'import', 'inline-types', './state.ts'],
  ])
  assert.deepEqual(frontend.emittedEdges, [
    { from: './entry.js', specifier: './state.js', syntax: 'import', kind: 'value' },
  ])
  assert.deepEqual(esmReference(frontend.plan), [['read', 1], ['read', 7], ['read', 0]])
})

test('a verbatim empty emitted import represents an effect edge, not a value', () => {
  const sources = {
    ...fixture,
    './state.ts': fixture['./state.ts'].replace('import type { Count }', 'import { type Count }'),
  }
  const frontend = checkAndEraseTypeScriptFixture(sources)
  assert.deepEqual(Object.keys(frontend.javascript).sort(), ['./entry.js', './state.js', './types.js'])
  assert.deepEqual(frontend.emittedEdges, [
    { from: './entry.js', specifier: './state.js', syntax: 'import', kind: 'value' },
    { from: './state.js', specifier: './types.js', syntax: 'import', kind: 'effect-only' },
  ])
  rejects({ './state.ts': sources['./state.ts'] }, 'runtime-profile')
  rejects({ './state.ts': fixture['./state.ts'].replace('import type', 'import') }, 'typecheck', 1484)
  rejects({ './state.ts': fixture['./state.ts'].replaceAll('./types.js', './not-allowed.js') }, 'typecheck', 2307)
})

test('opt-in whole-program emit inlines a locally declared const enum without evaluating source', async () => {
  const sources = { ...fixture,
    './entry.ts': 'const enum Marker { Seven = 7 } ' + fixture['./entry.ts'].replace('mutate(7)', 'mutate(Marker.Seven)'),
  }
  rejects({ './entry.ts': sources['./entry.ts'] }, 'typecheck', 1294)
  const options = { emitProfile: explicitEmitProfile }
  const { emitProfile, javascript, plan } = compileTypeScriptFixture(sources, options)
  assert.equal(emitProfile, explicitEmitProfile)
  assert.match(javascript['./entry.js'], /mutate\(7 \/\* Marker\.Seven \*\/\)/)
  assert.doesNotMatch(javascript['./entry.js'], /\b(?:const enum|var Marker)\b/)
  const expected = [['read', 1], ['read', 7], ['read', 0]]
  assert.deepEqual(esmReference(plan), expected)
  class Endpoint extends RpcTarget {
    run(artifact) {
      const trace = []
      runLinkedFixture(admitEsm(artifact), (value) => trace.push(['read', value]))
      return trace
    }
  }
  const saved = globalThis.fetch
  const endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/ts-const-enum')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const artifact = JSON.parse(JSON.stringify(plan))
    assert.deepEqual(await RPC(http('https://fixture.invalid/ts-const-enum')).run(artifact), expected)
  } finally { globalThis.fetch = saved }
})

test('runtime-emitting enum/namespace are preserved and rejected; import elision is checked', () => {
  const options = { emitProfile: explicitEmitProfile }
  for (const declaration of [
    'enum Marker { Seven = 7 }',
    'namespace Marker { export const Seven = 7; }',
  ]) {
    const sources = { ...fixture,
      './entry.ts': declaration + ' ' + fixture['./entry.ts'].replace('mutate(7)', 'mutate(Marker.Seven)'),
    }
    const frontend = checkAndEraseTypeScriptFixture(sources, options)
    assert.match(frontend.javascript['./entry.js'], /var Marker/)
    assert.match(frontend.javascript['./entry.js'], /mutate\(Marker\.Seven\)/)
    assert.throws(() => compileTypeScriptFixture(sources, options),
      (error) => error.phase === 'runtime-profile')
  }
  const onlyType = { ...fixture, './state.ts': fixture['./state.ts'].replace('import type', 'import') }
  assert.throws(() => checkAndEraseTypeScriptFixture(onlyType, options),
    (error) => error.phase === 'emit-policy')

  const effect = { ...fixture, './entry.ts': 'import "./types.js"; ' + fixture['./entry.ts'] }
  const frontend = checkAndEraseTypeScriptFixture(effect, options)
  assert.deepEqual(frontend.emittedEdges.map((e) => [e.from, e.specifier, e.kind]), [
    ['./entry.js', './types.js', 'effect-only'], ['./entry.js', './state.js', 'value'],
  ])
  assert.throws(() => compileTypeScriptFixture(effect, options),
    (error) => error.phase === 'runtime-profile')
})
