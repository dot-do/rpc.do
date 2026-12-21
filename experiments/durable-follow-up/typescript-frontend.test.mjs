import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { checkAndEraseTypeScriptFixture, compileTypeScriptFixture, exactSourceToken, explicitEmitProfile } from './portable-ts.mjs'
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
  const companion = 'export type Count = number; export const notLinked = 1;'
  const checked = compileTypeScriptFixture({ ...fixture, './types.ts': companion })
  assert.ok(!Object.hasOwn(checked.javascript, './types.js'))
  rejects({ './types.ts': companion, './entry.ts': 'import "./types.js"; ' + fixture['./entry.ts'] }, 'runtime-profile')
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

test('a runtime refusal points to the exact authored token after multiline type erasure', () => {
  const entry = [
    'import { count as value, set as mutate } from "./state.js";',
    'type ThisWillDisappear = {',
    '  number: number;',
    '};',
    'declare function observe(n: number): void;',
    'export function run(): void {',
    '  observe(value);',
    '  mutate(3 + 4);',
    '  observe(value);',
    '}',
  ].join('\r\n')
  const sources = { ...fixture, './entry.ts': entry }
  assert.throws(() => compileTypeScriptFixture(sources), (error) => {
    assert.equal(error.phase, 'runtime-profile')
    assert.deepEqual(error.source, {
      file: './entry.ts', line: 8, column: 10, token: '3', precision: 'exact-token-start',
    })
    assert.equal(error.generated.file, './entry.js')
    assert.ok(error.generated.line < error.source.line)
    const frontend = checkAndEraseTypeScriptFixture(sources)
    assert.deepEqual(exactSourceToken(frontend, sources, error.generated), error.source)
    assert.equal(exactSourceToken(frontend, sources, {
      ...error.generated, column: error.generated.column + 1,
    }), null) // no nearest-segment or whitespace guess
    return true
  })
})

test('refuse incompatible token rewrites and ambiguous or malformed map segments', () => {
  const options = { emitProfile: explicitEmitProfile }
  const sources = { ...fixture,
    './entry.ts': 'const enum Marker { TooBig = 10000 } ' +
      fixture['./entry.ts'].replace('mutate(7)', 'mutate(Marker.TooBig)'),
  }
  assert.throws(() => compileTypeScriptFixture(sources, options), (error) => {
    assert.equal(error.phase, 'runtime-profile')
    assert.equal(error.generated.file, './entry.js')
    assert.equal(error.source, null) // emitted numeric token doesn't match the source
    return true
  })
  const exact = { ...fixture, './entry.ts': fixture['./entry.ts'].replace('mutate(7)', 'mutate(3 + 4)') }
  assert.throws(() => compileTypeScriptFixture(exact, options), (error) =>
    error.phase === 'runtime-profile' && error.source?.token === '3')
  const frontend = checkAndEraseTypeScriptFixture(fixture)
  const raw = JSON.parse(frontend.sourceMaps['./entry.js'])
  const control = { file: './entry.js', line: 1, column: 1 }
  assert.equal(exactSourceToken(frontend, fixture, control)?.token, 'import')
  for (const mappings of ['AAAA,AAAA', 'AAAA,?']) {
    const bad = { ...frontend, sourceMaps: { ...frontend.sourceMaps,
      './entry.js': JSON.stringify({ ...raw, mappings }) } }
    assert.equal(exactSourceToken(bad, fixture, control), null)
  }
})

test('explicit .mts compiles to an unchanged ESM .mjs graph and preserves source suffix in diagnostics', () => {
  const sources = Object.fromEntries(Object.entries(fixture).map(([name, body]) =>
    [name.replace(/\.ts$/, '.mts'), body.replaceAll('.js"', '.mjs"')]
  ))
  for (const options of [{}, { emitProfile: explicitEmitProfile }]) {
    const result = compileTypeScriptFixture(sources, options)
    assert.equal(result.entry, './entry.mjs')
    assert.deepEqual(Object.keys(result.javascript).sort(), ['./entry.mjs', './state.mjs'])
    assert.match(result.javascript['./entry.mjs'], /import .* from "\.\/state\.mjs"/)
    assert.match(result.javascript['./entry.mjs'], /export function run\(/)
    assert.doesNotMatch(result.javascript['./entry.mjs'], /\brequire\b|\bmodule\.exports\b/)
    assert.deepEqual(result.emittedEdges, [
      { from: './entry.mjs', specifier: './state.mjs', syntax: 'import', kind: 'value' },
    ])
    assert.ok(result.sourceEdges.some((e) => e.specifier === './state.mjs' && e.resolvedSource === './state.mts'))
    assert.deepEqual(esmReference(result.plan), [['read', 1], ['read', 7], ['read', 0]])
    const invalid = { ...sources, './entry.mts': sources['./entry.mts'].replace('mutate(7)', 'mutate(3 + 4)') }
    assert.throws(() => compileTypeScriptFixture(invalid, options), (error) =>
      error.phase === 'runtime-profile' && error.generated?.file === './entry.mjs' &&
      error.source?.file === './entry.mts' && error.source.token === '3')
  }
  assert.throws(() => compileTypeScriptFixture({ ...sources, './state.cts': '' }), (error) =>
    error.phase === 'compiler-input' && /CommonJS/.test(error.message))
  for (const name of ['./state.cjs', './state.js', './state.ts']) {
    assert.throws(() => compileTypeScriptFixture({
      ...sources, './entry.mts': sources['./entry.mts'].replace('./state.mjs', name),
    }), (error) => error.phase === 'typecheck' && error.codes.includes(2307))
  }
})

test('only virtual graph and bundled ES2022 declarations participate in type checking', () => {
  const result = compileTypeScriptFixture(fixture)
  assert.deepEqual(result.semanticInputs.virtualSources, ['./entry.ts', './state.ts', './types.ts'])
  assert.ok(result.semanticInputs.bundledDeclarations.includes('lib.es2022.d.ts'))
  for (const lib of ['lib.dom.d.ts', 'lib.webworker.d.ts', 'lib.esnext.disposable.d.ts']) {
    assert.ok(!result.semanticInputs.bundledDeclarations.includes(lib))
  }
  assert.ok(result.semanticInputs.bundledDeclarations.every((name) => /^lib\.[a-z0-9.]+\.d\.ts$/.test(name)))
  assert.deepEqual(Object.keys(result.javascript).sort(), ['./entry.js', './state.js'])
  assert.doesNotMatch(JSON.stringify(result.plan), /(?:types\.ts|lib\.es2022)/)

  for (const directive of [
    '/// <reference lib="dom" />',
    '/// <reference lib="esnext.disposable" />',
    '/// <reference path="../state.ts" />',
    '/// <reference types="node" />',
  ]) rejects({ './entry.ts': directive + '\n' + fixture['./entry.ts'] }, 'compiler-input')
  for (const specifier of ['../state.js', './nested/../state.js', '/portable-esm-fixture/state.ts',
    './state.ts', 'typescript', 'node:fs', 'https://fixture.invalid/state.js']) {
    rejects({ './entry.ts': fixture['./entry.ts'].replace('./state.js', specifier) }, 'typecheck', 2307)
  }
  rejects({ './entry.ts': 'type Unavailable = URL; ' + fixture['./entry.ts'] }, 'typecheck', 2304)
  rejects({ './types.ts': fixture['./types.ts'].replace('Count = number', 'Count = string') }, 'typecheck', 2322)
})

test('a constrained generic setter erases into the same portable operation', () => {
  const constrained = { ...fixture,
    './state.ts': fixture['./state.ts'].replace('set(n: Count)', 'set<T extends Count>(n: T)'),
  }
  const typed = compileTypeScriptFixture(constrained)
  assert.doesNotMatch(typed.javascript['./state.js'], /extends Count|: T/)
  assert.deepEqual(typed.plan, compileTypeScriptFixture(fixture).plan)
  assert.deepEqual(esmReference(typed.plan), [['read', 1], ['read', 7], ['read', 0]])
  rejects({ './state.ts': constrained['./state.ts'].replace('extends Count', 'extends string') }, 'typecheck', 2322)

  // A type-narrowing branch remains real JS control flow; it is not erased.
  const narrowing = fixture['./entry.ts'].replace('run()', 'run(input: number | string = value)')
    .replace('mutate(7)', 'if (typeof input === "number") mutate(input)')
  assert.match(checkAndEraseTypeScriptFixture({ ...fixture, './entry.ts': narrowing }).javascript['./entry.js'],
    /if \(typeof input === "number"\)/)
  rejects({ './entry.ts': narrowing.replace('if (typeof input === "number") ', '') }, 'typecheck', 2345)
  rejects({ './entry.ts': narrowing }, 'runtime-profile')
})

test('satisfies and assertions preserve the same admitted value rather than coercing it', () => {
  for (const options of [{}, { emitProfile: explicitEmitProfile }]) {
    const baseline = compileTypeScriptFixture(fixture, options)
    for (const expression of ['1 satisfies Count', '1 as Count', '1 as const']) {
      const annotated = { ...fixture, './state.ts': fixture['./state.ts'].replace('Count = 1;', 'Count = ' + expression + ';') }
      const verified = compileTypeScriptFixture(annotated, options)
      assert.match(verified.javascript['./state.js'], /export let count = 1;/)
      assert.deepEqual(verified.plan, baseline.plan)
      assert.deepEqual(esmReference(verified.plan), [['read', 1], ['read', 7], ['read', 0]])
    }
    const asserted = { ...fixture,
      './state.ts': fixture['./state.ts'].replace('Count = 1;', 'Count = "1" as unknown as Count;'),
    }
    assert.match(checkAndEraseTypeScriptFixture(asserted, options).javascript['./state.js'],
      /export let count = "1";/)
    assert.throws(() => compileTypeScriptFixture(asserted, options),
      (error) => error.phase === 'runtime-profile' && error.source?.token === '"1"')
  }
  rejects({ './state.ts': fixture['./state.ts'].replace('Count = 1;', 'Count = 1 satisfies string;') },
    'typecheck', 1360)
})

test('locally imported type re-exports disappear but a value re-export remains a runtime edge', () => {
  const noValueExport = { ...fixture,
    './state.ts': fixture['./state.ts'].replace('export type { Count } from "./types.js";', 'export type { Count };'),
  }
  const typed = compileTypeScriptFixture(noValueExport)
  assert.deepEqual(typed.emittedEdges, [
    { from: './entry.js', specifier: './state.js', syntax: 'import', kind: 'value' },
  ])
  assert.doesNotMatch(typed.javascript['./state.js'], /(?:Count|types\.js)/)
  rejects({ './state.ts': noValueExport['./state.ts'].replace('export type { Count }', 'export { Count }') },
    'typecheck', 1205)

  const value = { ...noValueExport, './entry.ts': noValueExport['./entry.ts'] +
    ' export { count as publishedcount } from "./state.js";' }
  assert.deepEqual(checkAndEraseTypeScriptFixture(value).emittedEdges, [
    { from: './entry.js', specifier: './state.js', syntax: 'import', kind: 'value' },
    { from: './entry.js', specifier: './state.js', syntax: 'export', kind: 'value' },
  ])
  assert.throws(() => compileTypeScriptFixture(value), (error) => error.phase === 'runtime-profile')
})

test('an import type query is checker-only, not an ECMAScript import expression', () => {
  const sources = { ...fixture,
    './state.ts': 'type Count = import("./types.js").Count; ' +
      'export let count: Count = 1; export function set(n: Count): void { count = n; }',
  }
  const result = compileTypeScriptFixture(sources)
  assert.deepEqual(result.typeQueryEdges, [
    { from: './state.ts', specifier: './types.js', resolvedSource: './types.ts' },
  ])
  assert.deepEqual(result.dynamicEdges, [])
  assert.deepEqual(result.emittedEdges, [
    { from: './entry.js', specifier: './state.js', syntax: 'import', kind: 'value' },
  ])
  assert.doesNotMatch(result.javascript['./state.js'], /import/)
  assert.deepEqual(result.plan, compileTypeScriptFixture(fixture).plan)
  assert.throws(() => compileTypeScriptFixture({ ...sources,
    './state.ts': sources['./state.ts'].replace('./types.js', './undeclared.js'),
  }), (error) => error.phase === 'typecheck' && error.codes.includes(2307))
  assert.throws(() => compileTypeScriptFixture({ ...sources,
    './entry.ts': sources['./entry.ts'] + ' const deferred = await import("./types.js");',
  }), (error) => error.phase === 'runtime-profile' && /explicit literal import profile/.test(error.message))
})

test('a conditional type erases, but its JavaScript counterpart is not a type operation', () => {
  const conditional = 'type Select<T> = T extends 1 ? number : string; '
  const fixtureFor = (argument, initializer = '1') => ({ ...fixture,
    './state.ts': conditional + 'export let count: Select<' + argument + '> = ' + initializer +
      '; export function set(n: number): void { count = n; }',
  })
  const selected = compileTypeScriptFixture(fixtureFor('1'))
  assert.deepEqual(selected.plan, compileTypeScriptFixture(fixture).plan)
  assert.doesNotMatch(selected.javascript['./state.js'], /Select|extends/)
  const denied = fixtureFor('0')
  assert.throws(() => compileTypeScriptFixture(denied),
    (error) => error.phase === 'typecheck' && error.codes.includes(2322))
  const emitted = fixtureFor('1', 'true ? 1 : 2')
  assert.match(checkAndEraseTypeScriptFixture(emitted).javascript['./state.js'], /true \? 1 : 2/)
  assert.throws(() => compileTypeScriptFixture(emitted),
    (error) => error.phase === 'runtime-profile' && error.source?.token === 'true')
})
