import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { checkAndEraseTypeScriptFixture, dynamicImportProfile, explicitEmitProfile,
  emitTypeScriptModuleArtifact, typedModuleArtifactFormat, typedCheckerGraphFormat,
  typedDiagnosticsFormat } from './portable-ts.mjs'

const linkerCommit = '0fdb9e83f577b1b4b5798150ef252cc93f0996b9'
const linkerPath = 'experiments/durable-follow-up/static-esm-graph.mjs'
const repository = fileURLToPath(new URL('../../', import.meta.url))
const fixture = {
  './types.ts': 'export type Count = number;',
  './state.ts': 'import type { Count } from "./types.js"; export type * from "./types.js"; declare function observe(n: number): void; export let count: Count = 1; observe(count); count = 7;',
  './entry.ts': 'import { type Count, count as value } from "./state.js"; declare function observe(n: number): void; const seen: Count = value; observe(seen);',
}

test('pinned static linker accepts a real overlap of the typed and portable profiles', async () => {
  // Materialize only our sibling's pinned implementation; never resolve code
  // based on a fixture, checkout its branch, or evaluate the fixture's JS.
  const pinned = execFileSync('git', ['--no-replace-objects', 'show', linkerCommit + ':' + linkerPath],
    { cwd: repository, timeout: 2000, maxBuffer: 32768 })
  const scratch = mkdtempSync(join(repository, '.static-linker-'))
  const saved = globalThis.fetch
  try {
    globalThis.fetch = () => { throw Error('Unexpected transport before runtime') }
    const file = join(scratch, 'linker.mjs')
    writeFileSync(file, pinned, { flag: 'wx' })
    const { compileStaticGraph, runStaticGraph, staticGraphFormat } = await import(pathToFileURL(file))
    const checked = checkAndEraseTypeScriptFixture(fixture)
    assert.deepEqual(Object.keys(checked.javascript).sort(), ['./entry.js', './state.js'])
    assert.deepEqual(checked.emittedEdges.map(({ from, specifier, kind }) => [from, specifier, kind]),
      [['./entry.js', './state.js', 'value']])
    const explicit = checkAndEraseTypeScriptFixture(Object.fromEntries(Object.entries(fixture)
      .map(([name, body]) => [name.replace(/\.ts$/, '.mts'), body.replaceAll('.js"', '.mjs"')])))
    assert.equal(explicit.entry, './entry.mjs')
    assert.throws(() => compileStaticGraph(explicit.javascript, explicit.entry), /Invalid module graph/)
    const artifact = JSON.stringify(compileStaticGraph(checked.javascript, checked.entry))
    const expected = { status: 'ok', trace: [['./state.js', 1], ['./entry.js', 7]] }
    assert.deepEqual(runStaticGraph(JSON.parse(artifact)), expected)

    const effect = checkAndEraseTypeScriptFixture({
      ...fixture, './state.ts': fixture['./state.ts'].replace('import type { Count }', 'import { type Count }'),
    })
    assert.deepEqual(effect.emittedEdges.map(({ from, specifier, kind }) => [from, specifier, kind]),
      [['./entry.js', './state.js', 'value'], ['./state.js', './types.js', 'effect-only']])
    assert.throws(() => compileStaticGraph(effect.javascript, './entry.js'), /Unsupported syntax/)

    class Endpoint extends RpcTarget {
      capabilities() { return [staticGraphFormat] }
      run(bytes) { return runStaticGraph(JSON.parse(bytes)) }
    }
    const endpoint = new Endpoint()
    let batches = 0
    globalThis.fetch = (url, init) => {
      assert.equal(String(url), 'https://fixture.invalid/typed-static')
      batches++
      return newHttpBatchRpcResponse(new Request(url, init), endpoint)
    }
    const rpc = RPC(http('https://fixture.invalid/typed-static'))
    assert.deepEqual(await rpc.capabilities(), [staticGraphFormat])
    const before = batches
    assert.deepEqual(await rpc.run(artifact), expected)
    assert.equal(batches - before, 1)
  } finally {
    globalThis.fetch = saved
    rmSync(scratch, { recursive: true, force: true })
  }
})

test('new pinned linker accepts typed .mjs with retained requests and a value re-export', async () => {
  const revision = '929d8174ded22f919832c1468a6b0929e9b9bdbb'
  const pinned = execFileSync('git', ['--no-replace-objects', 'show', revision + ':' + linkerPath],
    { cwd: repository, timeout: 2000, maxBuffer: 65536 })
  const scratch = mkdtempSync(join(repository, '.static-linker-'))
  const saved = globalThis.fetch
  try {
    globalThis.fetch = () => { throw Error('Unexpected transport before runtime') }
    const file = join(scratch, 'linker.mjs')
    writeFileSync(file, pinned, { flag: 'wx' })
    const { compileStaticGraph, runStaticGraph, explicitRequestsGraphFormat } = await import(pathToFileURL(file))
    const sources = Object.fromEntries(Object.entries(fixture)
      .map(([name, body]) => [name.replace(/\.ts$/, '.mts'), body.replaceAll('.js"', '.mjs"')]))
    sources['./state.mts'] = sources['./state.mts'].replace('import type { Count }', 'import { type Count }')
      .replace('count: Count = 1', 'count: Count = 1 satisfies Count')
    sources['./entry.mts'] += ' export { count as publishedcount } from "./state.mjs";'
    const checked = checkAndEraseTypeScriptFixture(sources)
    const plan = compileStaticGraph(checked.javascript, checked.entry, { sourceRequests: true })
    assert.equal(plan.modules.find((m) => m.url === './types.mjs').steps.length, 0)
    assert.deepEqual(plan.modules.find((m) => m.url === './state.mjs').requests, ['./types.mjs'])
    assert.deepEqual(plan.modules.find((m) => m.url === './entry.mjs').requests, ['./state.mjs'])
    assert.equal(plan.format, explicitRequestsGraphFormat)
    const payload = JSON.stringify(plan)
    const expected = { status: 'ok', trace: [['./state.mjs', 1], ['./entry.mjs', 7]] }
    assert.deepEqual(runStaticGraph(JSON.parse(payload)), expected)
    class Endpoint extends RpcTarget {
      run(bytes) {
        const artifact = JSON.parse(bytes)
        assert.equal(artifact.format, explicitRequestsGraphFormat)
        return runStaticGraph(artifact)
      }
    }
    const endpoint = new Endpoint()
    let batches = 0
    globalThis.fetch = (url, init) => {
      assert.equal(String(url), 'https://fixture.invalid/typed-requests')
      batches++
      return newHttpBatchRpcResponse(new Request(url, init), endpoint)
    }
    assert.deepEqual(await RPC(http('https://fixture.invalid/typed-requests')).run(payload), expected)
    assert.equal(batches, 1)
  } finally {
    globalThis.fetch = saved
    rmSync(scratch, { recursive: true, force: true })
  }
})

test('typed top-level await reaches the pinned async linker without a runtime helper rewrite', async () => {
  const revision = 'a9bc6ddce0f4fa600d8b5b80b1bf54ce2b721669'
  const pinned = execFileSync('git', ['--no-replace-objects', 'show', revision + ':' + linkerPath],
    { cwd: repository, timeout: 2000, maxBuffer: 65536 })
  const scratch = mkdtempSync(join(repository, '.static-linker-'))
  const saved = globalThis.fetch
  try {
    globalThis.fetch = () => { throw Error('Unexpected transport before runtime') }
    const file = join(scratch, 'linker.mjs')
    writeFileSync(file, pinned, { flag: 'wx' })
    const { compileStaticGraph, runAsyncGraph, asyncNamespaceGraphFormat } = await import(pathToFileURL(file))
    const typed = (flag) => ({
      './types.ts': 'export type Count = number; export type PauseFlag = 0 | 1;',
      './state.ts': 'import type { Count, PauseFlag } from "./types.js";\n' +
        'declare function pause(flag: PauseFlag): Promise<void>;\n' +
        'declare function observe(value: Count): void;\n' +
        'export let count: Count = 1; export default count; observe(count);\n' +
        'await pause(' + flag + '); count = 8; observe(count);',
      './entry.ts': 'import snapshot, * as ns from "./state.js";\n' +
        'declare function observe(value: number): void; observe(snapshot); observe(ns.count);',
    })
    const checked = ['1', '0'].map((flag) => checkAndEraseTypeScriptFixture(typed(flag)))
    for (const [i, artifact] of checked.entries()) {
      assert.match(artifact.javascript['./state.js'], new RegExp('await pause\\(' + (1 - i) + '\\);'))
      assert.doesNotMatch(artifact.javascript['./state.js'], /(?:declare|types\.js)/)
      assert.deepEqual(Object.keys(artifact.javascript).sort(), ['./entry.js', './state.js'])
    }
    assert.throws(() => checkAndEraseTypeScriptFixture(typed('2')),
      (error) => error.phase === 'typecheck' && error.codes.includes(2345))
    assert.throws(() => compileStaticGraph(checked[0].javascript, checked[0].entry, { namespaces: true }))
    const payloads = checked.map(({ javascript, entry }) =>
      JSON.stringify(compileStaticGraph(javascript, entry, { asyncDag: 'queued', namespaces: true })))
    const expected = [
      { status: 'ok', trace: [['./state.js', 1], ['./state.js', 8], ['./entry.js', 1], ['./entry.js', 8]] },
      { status: 'FixtureRejection', trace: [['./state.js', 1]] },
    ]
    assert.deepEqual(payloads.map((bytes) => runAsyncGraph(JSON.parse(bytes))), expected)
    class Endpoint extends RpcTarget {
      run(bytes) {
        const artifact = JSON.parse(bytes)
        assert.equal(artifact.format, asyncNamespaceGraphFormat)
        return runAsyncGraph(artifact)
      }
    }
    const endpoint = new Endpoint()
    let batches = 0
    globalThis.fetch = (url, init) => {
      assert.equal(String(url), 'https://fixture.invalid/typed-await')
      batches++
      return newHttpBatchRpcResponse(new Request(url, init), endpoint)
    }
    const rpc = RPC(http('https://fixture.invalid/typed-await'))
    assert.deepEqual(await Promise.all(payloads.map((bytes) => rpc.run(bytes))), expected)
    assert.equal(batches, 1)
  } finally {
    globalThis.fetch = saved
    rmSync(scratch, { recursive: true, force: true })
  }
})

test('typed literal dynamic imports distinguish an unresolved type from an absent runtime module', async () => {
  const revision = '898f87019739fa81fdcae8fdc0373293f385430d'
  const pinned = execFileSync('git', ['--no-replace-objects', 'show', revision + ':' + linkerPath],
    { cwd: repository, timeout: 2000, maxBuffer: 65536 })
  const scratch = mkdtempSync(join(repository, '.static-linker-'))
  const saved = globalThis.fetch
  try {
    globalThis.fetch = () => { throw Error('Unexpected transport before runtime') }
    const file = join(scratch, 'linker.mjs')
    writeFileSync(file, pinned, { flag: 'wx' })
    const { compileStaticGraph, runDynamicGraph, dynamicGraphFormat } = await import(pathToFileURL(file))
    const options = { dynamicProfile: dynamicImportProfile }
    const typed = (first) => ({
      './types.mts': 'export type Count = number; export type Observation = number | boolean;',
      './state.mts': 'import type { Count } from "./types.mjs"; declare function observe(n: Count): void; ' +
        'export let value: Count = 2; observe(value); value = 8;',
      './entry.mts': 'import type { Observation } from "./types.mjs"; ' +
        'declare function observe(value: Observation): void; observe(3); ' +
        'const first: { readonly value: number } = await import("' + first + '"); observe(first.value); ' +
        'const second: typeof first = await import("./state.mjs"); observe(first === second); observe(second.value);',
    })
    assert.throws(() => checkAndEraseTypeScriptFixture(typed('./state.mjs')),
      (error) => error.phase === 'runtime-profile' && /explicit literal/.test(error.message))
    const success = checkAndEraseTypeScriptFixture(typed('./state.mjs'), options)
    const unresolved = typed('./missing.mjs')
    assert.throws(() => checkAndEraseTypeScriptFixture(unresolved, options),
      (error) => error.phase === 'typecheck' && error.codes.includes(2307))
    const declarations = { ...unresolved, './missing.d.mts': 'export declare const value: number;' }
    const absent = checkAndEraseTypeScriptFixture(declarations, options)
    const wholeProgram = checkAndEraseTypeScriptFixture(declarations,
      { ...options, emitProfile: explicitEmitProfile })
    assert.deepEqual(wholeProgram.dynamicEdges, absent.dynamicEdges)
    assert.match(wholeProgram.javascript['./entry.mjs'], /await import\("\.\/missing\.mjs"\)/)
    for (const [checked, target] of [[success, './state.mjs'], [absent, './missing.mjs']]) {
      assert.match(checked.javascript['./entry.mjs'], new RegExp('const first = await import\\("' + target.replaceAll('.', '\\.') + '"\\);'))
      assert.match(checked.javascript['./entry.mjs'], /observe\(first\.value\);/)
      assert.match(checked.javascript['./entry.mjs'], /observe\(first === second\);/)
      assert.deepEqual(Object.keys(checked.javascript).sort(), ['./entry.mjs', './state.mjs'])
    }
    assert.deepEqual(absent.dynamicEdges, [
      { from: './entry.mjs', specifier: './missing.mjs', bundled: false, checkerOnly: true },
      { from: './entry.mjs', specifier: './state.mjs', bundled: true, checkerOnly: false },
    ])
    assert.ok(absent.semanticInputs.virtualSources.includes('./missing.d.mts'))
    assert.throws(() => checkAndEraseTypeScriptFixture({
      ...declarations, './entry.mts': 'import { value } from "./missing.mjs"; observe(value); ' + declarations['./entry.mts'],
    }, options), (error) => error.phase === 'runtime-profile' && /static runtime dependency/.test(error.message))
    assert.throws(() => checkAndEraseTypeScriptFixture({
      ...typed('./state.mjs'), './entry.mts': typed('./state.mjs')['./entry.mts'].replace(
        'import("./state.mjs")', 'import("./" + "state.mjs")'
      ),
    }, options), (error) => error.phase === 'runtime-profile')
    const originals = [success, absent]
    const emitted = [typed('./state.mjs'), declarations].map((sources) =>
      emitTypeScriptModuleArtifact(sources, options))
    const artifacts = emitted.map((result, i) => {
      const { javascript, entry } = checkModuleSeparation(result, originals[i])
      assert.equal(result.checkerGraph.checkerOnlyDynamicContracts.length, i)
      if (i === 1) assert.ok(result.checkerGraph.semanticInputs.virtualSources.includes('./missing.d.mts'))
      const bytes = JSON.stringify(compileStaticGraph(javascript, entry, { dynamic: true }))
      assert.equal(bytes, JSON.stringify(compileStaticGraph(
        originals[i].javascript, originals[i].entry, { dynamic: true })))
      return bytes
    })
    const expected = [
      { status: 'ok', trace: [['./entry.mjs', 3], ['./state.mjs', 2], ['./entry.mjs', 8],
        ['./entry.mjs', true], ['./entry.mjs', 8]] },
      { status: 'ModuleNotFound', trace: [['./entry.mjs', 3]] },
    ]
    assert.deepEqual(artifacts.map((bytes) => runDynamicGraph(JSON.parse(bytes))), expected)
    class Endpoint extends RpcTarget {
      run(bytes) {
        const plan = JSON.parse(bytes)
        assert.equal(plan.format, dynamicGraphFormat)
        return runDynamicGraph(plan)
      }
    }
    const endpoint = new Endpoint()
    let batches = 0
    globalThis.fetch = (url, init) => {
      assert.equal(String(url), 'https://fixture.invalid/typed-dynamic')
      batches++
      return newHttpBatchRpcResponse(new Request(url, init), endpoint)
    }
    const rpc = RPC(http('https://fixture.invalid/typed-dynamic'))
    assert.deepEqual(await Promise.all(artifacts.map((bytes) => rpc.run(bytes))), expected)
    assert.equal(batches, 1)
  } finally {
    globalThis.fetch = saved
    rmSync(scratch, { recursive: true, force: true })
  }
})

test('checked-in typed convergence bytes are stable through the pinned async namespace interpreter', async () => {
  const revision = 'a9bc6ddce0f4fa600d8b5b80b1bf54ce2b721669'
  const pinned = execFileSync('git', ['--no-replace-objects', 'show', revision + ':' + linkerPath],
    { cwd: repository, timeout: 2000, maxBuffer: 65536 })
  const scratch = mkdtempSync(join(repository, '.static-linker-'))
  const saved = globalThis.fetch
  try {
    globalThis.fetch = () => { throw Error('Unexpected transport before runtime') }
    const { emitTypedLinkedFixture } = await import('./typed-linked-fixture-source.mjs')
    const bytes = readFileSync(new URL('./typed-linked-fixture.json', import.meta.url), 'utf8')
    assert.equal(JSON.stringify(emitTypedLinkedFixture(), null, 2) + '\n', bytes)
    const { entry, javascript } = JSON.parse(bytes)
    assert.deepEqual(Object.keys(javascript).sort(), ['./entry.js', './sibling.js', './state.js'])
    const file = join(scratch, 'linker.mjs')
    writeFileSync(file, pinned, { flag: 'wx' })
    const { compileStaticGraph, runAsyncGraph, asyncNamespaceGraphFormat } = await import(pathToFileURL(file))
    const plan = compileStaticGraph(javascript, entry, { asyncDag: 'queued', namespaces: true })
    assert.equal(plan.format, asyncNamespaceGraphFormat)
    const expected = { status: 'ok', trace: [['./state.js', 1], ['./sibling.js', 3], ['./state.js', 8],
      ['./entry.js', 8], ['./entry.js', 8], ['./entry.js', 3]] }
    assert.deepEqual(runAsyncGraph(plan), expected)
    class Endpoint extends RpcTarget {
      run(bytes) { return runAsyncGraph(JSON.parse(bytes)) }
    }
    const endpoint = new Endpoint()
    let batches = 0
    globalThis.fetch = (url, init) => {
      assert.equal(String(url), 'https://fixture.invalid/typed-convergence')
      batches++
      return newHttpBatchRpcResponse(new Request(url, init), endpoint)
    }
    assert.deepEqual(await RPC(http('https://fixture.invalid/typed-convergence')).run(JSON.stringify(plan)), expected)
    assert.equal(batches, 1)
  } finally {
    globalThis.fetch = saved
    rmSync(scratch, { recursive: true, force: true })
  }
})

test('typed paired async SCC retains its cycle and await through the canonical envelope', async () => {
  const revision = '7bbbc1a32ce307c7878ab1c90f1985d358dae599'
  const scratch = mkdtempSync(join(repository, '.static-linker-'))
  const saved = globalThis.fetch
  try {
    globalThis.fetch = () => { throw Error('Unexpected transport before runtime') }
    for (const name of ['static-esm-graph.mjs', 'linked-module-envelope.mjs']) {
      const bytes = execFileSync('git', ['--no-replace-objects', 'show',
        revision + ':experiments/durable-follow-up/' + name],
      { cwd: repository, timeout: 2000, maxBuffer: 131072 })
      writeFileSync(join(scratch, name), bytes, { flag: 'wx' })
    }
    const { compileStaticGraph, runAsyncGraph } = await import(pathToFileURL(join(scratch, 'static-esm-graph.mjs')))
    const { lowerLinkedModuleEnvelope, runLinkedModuleEnvelope,
      requiredLinkedEnvelopeCapability, linkedEnvelopePairedCapability } =
      await import(pathToFileURL(join(scratch, 'linked-module-envelope.mjs')))
    const typed = (flag) => ({
      './types.ts': 'export type Count = number;',
      './state.ts': 'import type { Count } from "./types.js"; import { pair } from "./sibling.js"; ' +
        'declare function pause(flag: 0 | 1): Promise<void>; declare function observe(n: Count): void; ' +
        'export let count: Count = 1; observe(count); await pause(' + flag + '); count = 8; observe(count);',
      './sibling.ts': 'import type { Count } from "./types.js"; import { count } from "./state.js"; ' +
        'declare function observe(n: Count): void; export const pair: Count = 2; observe(pair);',
      './entry.ts': 'import { count as live } from "./state.js"; declare function observe(n: number): void; observe(live);',
    })
    const raw = [[1, false], [0, false], [1, true]].map(([flag, readsEarly]) => {
      const graph = typed(flag)
      if (readsEarly) graph['./sibling.ts'] += ' observe(count);'
      const checked = checkAndEraseTypeScriptFixture(graph)
      assert.deepEqual(checked.emittedEdges.map(({ from, specifier }) => [from, specifier]),
        [['./entry.js', './state.js'], ['./state.js', './sibling.js'], ['./sibling.js', './state.js']])
      assert.match(checked.javascript['./state.js'], new RegExp('await pause\\(' + flag + '\\);'))
      assert.doesNotMatch(Object.values(checked.javascript).join('\n'), /(?:types\.js|declare function)/)
      assert.ok(!Object.hasOwn(checked.javascript, './types.js'))
      const emitted = emitTypeScriptModuleArtifact(graph)
      const { javascript, entry } = checkModuleSeparation(emitted, checked)
      assert.ok(emitted.checkerGraph.semanticInputs.virtualSources.includes('./types.ts'))
      const profile = { asyncDag: 'paired-cycle', namespaces: true }
      const plan = compileStaticGraph(javascript, entry, profile)
      assert.equal(JSON.stringify(plan), JSON.stringify(compileStaticGraph(checked.javascript, checked.entry, profile)))
      return plan
    })
    const expected = [
      { status: 'ok', trace: [['./sibling.js', 2], ['./state.js', 1], ['./state.js', 8], ['./entry.js', 8]] },
      { status: 'FixtureRejection', trace: [['./sibling.js', 2], ['./state.js', 1]] },
      { status: 'ReferenceError', trace: [['./sibling.js', 2]] },
    ]
    const envelopes = raw.map(lowerLinkedModuleEnvelope)
    for (const plan of envelopes) assert.equal(requiredLinkedEnvelopeCapability(plan), linkedEnvelopePairedCapability)
    assert.deepEqual(raw.map(runAsyncGraph), expected)
    assert.deepEqual(envelopes.map((plan) => runLinkedModuleEnvelope(plan)), expected)
    class Endpoint extends RpcTarget {
      run(bytes) { return runLinkedModuleEnvelope(JSON.parse(bytes)) }
    }
    let batches = 0
    const endpoint = new Endpoint()
    globalThis.fetch = (url, init) => {
      assert.equal(String(url), 'https://fixture.invalid/typed-scc')
      batches++
      return newHttpBatchRpcResponse(new Request(url, init), endpoint)
    }
    const rpc = RPC(http('https://fixture.invalid/typed-scc'))
    assert.deepEqual(await Promise.all(envelopes.map((plan) => rpc.run(JSON.stringify(plan)))), expected)
    assert.equal(batches, 1)
  } finally {
    globalThis.fetch = saved
    rmSync(scratch, { recursive: true, force: true })
  }
})


function checkModuleSeparation(result, baseline) {
  const executable = JSON.stringify(result.moduleArtifact)
  const parsed = JSON.parse(executable)
  assert.deepEqual(parsed, {
    format: typedModuleArtifactFormat,
    entry: baseline.entry,
    javascript: baseline.javascript,
  })
  assert.equal(result.checkerGraph.format, typedCheckerGraphFormat)
  assert.equal(result.checkerGraph.compiler, 'typescript@5.9.3')
  assert.equal(result.diagnostics.format, typedDiagnosticsFormat)
  assert.equal(typeof result.diagnostics.sourceMaps[baseline.entry], 'string')
  assert.doesNotMatch(executable, /"typeQueryEdges"|"semanticInputs"|"sourceMaps"|lib\.es2022/)
  return parsed
}

test('effectful module with an erased type-only cycle never evaluates unless a runtime edge remains', async () => {
  const revision = '929d8174ded22f919832c1468a6b0929e9b9bdbb'
  const pinned = execFileSync('git', ['--no-replace-objects', 'show', revision + ':' + linkerPath],
    { cwd: repository, timeout: 2000, maxBuffer: 65536 })
  const scratch = mkdtempSync(join(repository, '.static-linker-'))
  const saved = globalThis.fetch
  try {
    globalThis.fetch = () => { throw Error('Unexpected transport before runtime') }
    const file = join(scratch, 'linker.mjs')
    writeFileSync(file, pinned, { flag: 'wx' })
    const { compileStaticGraph, runStaticGraph, explicitRequestsGraphFormat } = await import(pathToFileURL(file))
    const sources = {
      './types.ts': 'export type { Remapped } from "./state.js"; export type Count = number; ' +
        'declare function observe(value: Count): void; observe(91);',
      './state.ts': 'import type { Count } from "./types.js"; export type Remapped = Count; ' +
        'declare function observe(value: Count): void; export const count: Count = 7; observe(count);',
      './entry.ts': 'import { count } from "./state.js"; declare function observe(n: number): void; observe(count);',
    }
    const control = { ...sources,
      './state.ts': sources['./state.ts'].replace('import type { Count }', 'import { type Count }'),
    }
    const outputs = [sources, control].map((graph) => emitTypeScriptModuleArtifact(graph))
    const [erased, preserved] = outputs
    assert.deepEqual(erased.checkerGraph.sourceEdges.filter((edge) => edge.kind === 'type-declaration')
      .map(({ from, resolvedSource }) => [from, resolvedSource]), [
      ['./types.ts', './state.ts'], ['./state.ts', './types.ts'],
    ])
    assert.ok(!Object.hasOwn(erased.moduleArtifact.javascript, './types.js'))
    assert.match(preserved.moduleArtifact.javascript['./state.js'], /import \{\} from "\.\/types\.js"/)
    assert.match(preserved.moduleArtifact.javascript['./types.js'], /observe\(91\)/)
    const plans = outputs.map(({ moduleArtifact }) => {
      const { javascript, entry } = JSON.parse(JSON.stringify(moduleArtifact))
      return compileStaticGraph(javascript, entry, { sourceRequests: true })
    })
    const expected = [
      { status: 'ok', trace: [['./state.js', 7], ['./entry.js', 7]] },
      { status: 'ok', trace: [['./types.js', 91], ['./state.js', 7], ['./entry.js', 7]] },
    ]
    assert.deepEqual(plans.map(runStaticGraph), expected)
    class Endpoint extends RpcTarget {
      run(bytes) {
        const plan = JSON.parse(bytes)
        assert.equal(plan.format, explicitRequestsGraphFormat)
        return runStaticGraph(plan)
      }
    }
    const endpoint = new Endpoint()
    let batches = 0
    globalThis.fetch = (url, init) => {
      assert.equal(String(url), 'https://fixture.invalid/typed-effect-control')
      batches++
      return newHttpBatchRpcResponse(new Request(url, init), endpoint)
    }
    const rpc = RPC(http('https://fixture.invalid/typed-effect-control'))
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(JSON.stringify(plan)))), expected)
    assert.equal(batches, 1)
  } finally {
    globalThis.fetch = saved
    rmSync(scratch, { recursive: true, force: true })
  }
})

test('unchanged typed ordinary Boolean and null functions publish through the canonical linked path', async () => {
  const revision = '87775ce8daf9e611b3111abbc247a77c11a609ad'
  const scratch = mkdtempSync(join(repository, '.typed-scalar-linker-'))
  try {
    for (const name of [
      'linked-source-manifest.mjs', 'static-esm-graph.mjs', 'linked-module-envelope.mjs',
      'closure-transition.mjs', 'bounded-recursion.mjs', 'json-import.mjs', 'import-meta.mjs',
      'module-scalar.mjs', 'settled-aggregate.mjs', 'promise-reaction.mjs',
      'reference-scc.mjs', 'language-completion.mjs',
    ]) {
      const bytes = execFileSync('git', ['--no-replace-objects', 'show',
        revision + ':experiments/durable-follow-up/' + name], { cwd: repository, timeout: 2000, maxBuffer: 1048576 })
      writeFileSync(join(scratch, name), bytes, { flag: 'wx' })
    }
    const { compileNamespaceSourceMapping, verifyNamespaceSourceMapping } =
      await import(pathToFileURL(join(scratch, 'linked-source-manifest.mjs')))
    const { createLinkedModuleStepper } = await import(pathToFileURL(join(scratch, 'linked-module-envelope.mjs')))
    const typed = `
      import "./state.mjs";
      import type { Count } from "./types.mjs";
      declare function observe(value: Count | boolean | null): void;
      const decide = (n: Count): boolean => n < 2;
      const absent = (n: Count): null => n < 2 ? null : null;
      observe(decide(1));
      observe(decide(2));
      observe(absent(1));
      export const latest: null = absent(0);
      export const eligible: boolean = decide(2);
    `
    const emit = source => {
      const result = emitTypeScriptModuleArtifact({
        './entry.mts': source, './state.mts': 'declare function observe(value: number): void; observe(9);',
        './types.mts': 'export type Count = number;',
      })
      const { entry, javascript } = result.moduleArtifact
      assert.deepEqual(Object.keys(javascript).sort(), ['./entry.mjs', './state.mjs'])
      assert.equal(javascript['./state.mjs'].split('\n')[0], 'observe(9);')
      assert.doesNotMatch(javascript[entry], /Count|declare|: boolean| as /)
      return { entry, javascript }
    }
    const { entry, javascript } = emit(typed)
    const paired = compileNamespaceSourceMapping(javascript, entry)
    const manifest = verifyNamespaceSourceMapping(javascript, entry, paired)
    assert.match(manifest.capability, /\+bounded-typed-result\+/)
    assert.deepEqual(manifest.sites.filter(site => site.kind === 'callable-call').map(site => site.result),
      ['boolean', 'boolean', 'null', 'null', 'boolean'])
    const decide = n => n < 2
    const absent = n => n < 2 ? null : null
    const native = { trace: [9, decide(1), decide(2), absent(1)], latest: absent(0), eligible: decide(2) }
    assert.deepEqual(native, { trace: [9, true, false, null], latest: null, eligible: false })
    for (const [key, type] of [['latest', 'null'], ['eligible', 'boolean']]) {
      const cell = entry + ':' + key
      const machine = createLinkedModuleStepper(paired.envelope, { exportRead: { module: entry, export: key, type, cell } })
      let last
      for (let i = 0; i < 64; i++) {
        const step = machine.step()
        if (!step) break
        last = step
      }
      assert.equal(machine.step(), null)
      const result = machine.result()
      assert.deepEqual(result.trace.map(([, value]) => value), native.trace)
      assert.equal(result.output.value, native[key])
      assert.deepEqual(last.after.cells.find(item => item.id === cell).contents, { kind: type, value: native[key] })
    }
    const bad = typed.replace('observe(decide(1));',
      'const invalid = (n: Count) => { const x = decide(n + 1); return x + 1; }; observe(invalid(0));')
    assert.throws(() => emit(bad), error => error.phase === 'typecheck' && error.codes.includes(2365))
    const asserted = emit(bad.replace('const x = decide(n + 1);', 'const x = decide(n + 1) as unknown as number;'))
    assert.match(asserted.javascript[entry], /const x = decide\(n \+ 1\);/)
    assert.throws(() => compileNamespaceSourceMapping(asserted.javascript, entry), /ordinary callee within depth 4/)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})

test('typed ordinary strings retain exact Unicode values through canonical linked exports', async () => {
  const revision = '9c4af1e6e509817b958da8fa51788e45889e7613'
  const scratch = mkdtempSync(join(repository, '.typed-string-linker-'))
  try {
    for (const name of [
      'linked-source-manifest.mjs', 'static-esm-graph.mjs', 'linked-module-envelope.mjs',
      'closure-transition.mjs', 'bounded-recursion.mjs', 'json-import.mjs', 'import-meta.mjs',
      'module-scalar.mjs', 'settled-aggregate.mjs', 'promise-reaction.mjs',
      'reference-scc.mjs', 'language-completion.mjs',
    ]) {
      const bytes = execFileSync('git', ['--no-replace-objects', 'show',
        revision + ':experiments/durable-follow-up/' + name], { cwd: repository, timeout: 2000, maxBuffer: 1048576 })
      writeFileSync(join(scratch, name), bytes, { flag: 'wx' })
    }
    const { compileNamespaceSourceMapping, verifyNamespaceSourceMapping } =
      await import(pathToFileURL(join(scratch, 'linked-source-manifest.mjs')))
    const { runLinkedModuleEnvelope } = await import(pathToFileURL(join(scratch, 'linked-module-envelope.mjs')))
    const decomposed = 'e\u0301😀'
    const composed = 'é😀'
    const typed = (right = composed) => `
      import "./state.mjs";
      import type { Count } from "./types.mjs";
      declare function observe(value: Count | string | boolean): void;
      const word = (n: Count): string => { observe(n); return n < 2 ? ${JSON.stringify(decomposed)} : ${JSON.stringify(right)}; };
      const same = (n: Count): boolean => word(n + 0) === ${JSON.stringify(decomposed)} ? true : false;
      observe(word(1)); observe(word(2)); observe(same(1)); observe(same(2));
      export const latest: string = word(2);
      export const eligible: boolean = same(1);
    `
    const emit = right => {
      const { moduleArtifact } = emitTypeScriptModuleArtifact({
        './entry.mts': typed(right), './state.mts': 'declare function observe(value: number): void; observe(9);',
        './types.mts': 'export type Count = number;',
      })
      assert.deepEqual(Object.keys(moduleArtifact.javascript).sort(), ['./entry.mjs', './state.mjs'])
      assert.doesNotMatch(moduleArtifact.javascript[moduleArtifact.entry], /declare|Count|: string|: boolean/)
      return moduleArtifact
    }
    const { entry, javascript } = emit()
    const paired = compileNamespaceSourceMapping(javascript, entry)
    const manifest = verifyNamespaceSourceMapping(javascript, entry, paired)
    assert.match(manifest.capability, /\+bounded-string-result\+bounded-typed-call\+bounded-typed-result\+/)
    assert.deepEqual(manifest.sites.filter(site => site.kind === 'callable-call').map(site => site.result),
      ['string', 'string', 'boolean', 'boolean', 'string', 'boolean'])
    const trace = [9]
    const word = n => { trace.push(n); return n < 2 ? decomposed : composed }
    const same = n => word(n + 0) === decomposed
    trace.push(word(1)); trace.push(word(2)); trace.push(same(1)); trace.push(same(2))
    const native = { latest: word(2), eligible: same(1) }
    assert.deepEqual(trace, [9, 1, decomposed, 2, composed, 1, true, 2, false, 2, 1])
    assert.notEqual(decomposed, composed)
    assert.equal(decomposed.normalize(), composed)
    for (const [key, type] of [['latest', 'string'], ['eligible', 'boolean']]) {
      const result = runLinkedModuleEnvelope(paired.envelope,
        { exportRead: { module: entry, export: key, type, cell: entry + ':' + key } })
      assert.deepEqual(result.trace.map(([, value]) => value), trace)
      assert.equal(result.output.value, native[key])
    }
    for (const invalid of ['\uD800', 'x'.repeat(65)]) {
      const artifact = emit(invalid)
      assert.throws(() => compileNamespaceSourceMapping(artifact.javascript, artifact.entry), /Invalid bounded scalar string/)
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})

test('unchanged typed undefined ESM export is ready and own, not missing or uninitialized', async () => {
  const revision = 'ff285011913900efbeaea436a2e02bb3f426307f'
  const scratch = mkdtempSync(join(repository, '.typed-undefined-linker-'))
  try {
    const pinned = name => execFileSync('git', ['--no-replace-objects', 'show',
      revision + ':experiments/durable-follow-up/' + name], { cwd: repository, timeout: 2000, maxBuffer: 1048576 })
    for (const name of [
      'linked-source-manifest.mjs', 'static-esm-graph.mjs', 'linked-module-envelope.mjs',
      'closure-transition.mjs', 'bounded-recursion.mjs', 'json-import.mjs', 'import-meta.mjs',
      'module-scalar.mjs', 'settled-aggregate.mjs', 'promise-reaction.mjs',
      'reference-scc.mjs', 'language-completion.mjs',
    ]) writeFileSync(join(scratch, name), pinned(name), { flag: 'wx' })
    const authored = mkdtempSync(join(scratch, 'known-native-'))
    for (const name of ['entry.mjs', 'side.mjs', 'native.mjs']) {
      writeFileSync(join(authored, name), pinned('lexical-callable-fixtures/undefined-result/' + name), { flag: 'wx' })
    }
    const { compileNamespaceSourceMapping, verifyNamespaceSourceMapping } =
      await import(pathToFileURL(join(scratch, 'linked-source-manifest.mjs')))
    const { createLinkedModuleStepper, replayLinkedModulePrefix, linkedReplayWitnessFormat } =
      await import(pathToFileURL(join(scratch, 'linked-module-envelope.mjs')))
    const typed = `
      import "./state.mjs";
      import type { Count } from "./types.mjs";
      declare function observe(value: Count | boolean | undefined): void;
      const missing = (n: Count): undefined => { observe(n); return void 0; };
      const literal = (n: Count): undefined => undefined;
      const same = (n: Count): boolean => missing(n + 1) === undefined ? true : false;
      observe(missing(1)); observe(literal(2)); observe(same(1));
      export const latest: undefined = missing(0);
      export const eligible: boolean = same(2);
    `
    const emit = source => emitTypeScriptModuleArtifact({
      './entry.mts': source, './state.mts': 'declare function observe(value: number): void; observe(9);',
      './types.mts': 'export type Count = number;',
    }).moduleArtifact
    const { entry, javascript } = emit(typed)
    assert.deepEqual(Object.keys(javascript).sort(), ['./entry.mjs', './state.mjs'])
    assert.match(javascript[entry], /return void 0;/)
    assert.match(javascript[entry], /export const latest = missing\(0\);/)
    assert.doesNotMatch(javascript[entry], /declare|Count|: undefined|: boolean/)
    const paired = compileNamespaceSourceMapping(javascript, entry)
    const { envelope } = paired
    const manifest = verifyNamespaceSourceMapping(javascript, entry, paired)
    assert.match(manifest.capability, /\+bounded-undefined-result\+bounded-typed-call\+bounded-typed-result\+/)
    assert.deepEqual(manifest.sites.filter(site => site.kind === 'callable-call').map(site => site.result),
      ['undefined', 'undefined', 'boolean', 'undefined', 'boolean'])
    // The approved hand-authored native files, not the TypeScript emit, run
    // here to observe the actual own property on the ESM namespace.
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32', join(authored, 'native.mjs')],
      { timeout: 2000, maxBuffer: 8192, encoding: 'utf8', env: { PATH: process.env.PATH } }))
    const tag = { kind: 'undefined' }
    assert.deepEqual(native, { trace: [9, 1, tag, tag, 2, true, 0, 3], latest: tag, eligible: true, has: true })
    const makeOptions = (key, type) => ({ exportRead: { module: entry, export: key, type, cell: entry + ':' + key } })
    const drain = machine => {
      const records = []
      for (let i = 0; i < 64; i++) {
        const record = machine.step()
        if (!record) return records
        records.push(record)
      }
      assert.fail('portable execution exceeded fixture step bound')
    }
    for (const [key, type] of [['latest', 'undefined'], ['eligible', 'boolean']]) {
      const options = makeOptions(key, type)
      const machine = createLinkedModuleStepper(envelope, options)
      const contents = snapshot => snapshot.cells.find(({ id }) => id === options.exportRead.cell).contents
      assert.deepEqual(contents(machine.snapshot()), { kind: 'uninitialized' })
      const records = drain(machine)
      const result = machine.result()
      const roundTrip = JSON.parse(JSON.stringify(result))
      assert.deepEqual(roundTrip.trace.map(([, value]) => value), native.trace)
      assert.equal(Object.hasOwn(roundTrip.output, 'value'), native.has)
      assert.deepEqual(roundTrip.output.value, native[key])
      assert.deepEqual(contents(records.at(-1).after), type === 'undefined' ? tag : { kind: type, value: native[key] })
      const replay = replayLinkedModulePrefix(envelope,
        { format: linkedReplayWitnessFormat, envelope, prefix: JSON.parse(JSON.stringify(records)) }, options)
      assert.equal(replay.next, null)
      assert.deepEqual(replay.result, result)
    }
    assert.throws(() => createLinkedModuleStepper(envelope, makeOptions('absent', 'undefined')), /Export missing/)
    const wrong = createLinkedModuleStepper(envelope, makeOptions('latest', 'boolean'))
    drain(wrong)
    assert.throws(() => wrong.result(), /Export read scalar type mismatch/)
    assert.throws(() => emit(typed.replace('latest: undefined', 'latest: null')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})

test('typed BigInt ESM results remain exact and tagged through the canonical linked port', async () => {
  const revision = '500b9133a7843e5c05670df5eb1dade5bd4c45b1'
  const scratch = mkdtempSync(join(repository, '.typed-bigint-linker-'))
  const saved = globalThis.fetch
  try {
    for (const name of [
      'linked-source-manifest.mjs', 'static-esm-graph.mjs', 'linked-module-envelope.mjs',
      'closure-transition.mjs', 'bounded-recursion.mjs', 'json-import.mjs', 'import-meta.mjs',
      'module-scalar.mjs', 'settled-aggregate.mjs', 'promise-reaction.mjs',
      'reference-scc.mjs', 'language-completion.mjs',
    ]) {
      const bytes = execFileSync('git', ['--no-replace-objects', 'show',
        revision + ':experiments/durable-follow-up/' + name], { cwd: repository, timeout: 2000, maxBuffer: 1048576 })
      writeFileSync(join(scratch, name), bytes, { flag: 'wx' })
    }
    const { compileNamespaceSourceMapping, verifyNamespaceSourceMapping } =
      await import(pathToFileURL(join(scratch, 'linked-source-manifest.mjs')))
    const { runLinkedModuleEnvelope, requiredLinkedEnvelopeCapability } =
      await import(pathToFileURL(join(scratch, 'linked-module-envelope.mjs')))
    const typed = `
      import "./state.mjs";
      import type { Count } from "./types.mjs";
      declare function observe(value: Count | bigint | boolean): void;
      const exact = (n: Count): bigint => { observe(n); return n < 2 ? 9007199254740992n : 9007199254740993n; };
      const same = (n: Count): boolean => exact(n + 0) === 9007199254740992n ? true : false;
      observe(exact(1)); observe(exact(2)); observe(same(1)); observe(same(2));
      export const latest: bigint = exact(2);
      export const eligible: boolean = same(1);
    `
    const emit = source => emitTypeScriptModuleArtifact({
      './entry.mts': source, './state.mts': 'declare function observe(value: number): void; observe(9);',
      './types.mts': 'export type Count = number;',
    }).moduleArtifact
    const { entry, javascript } = emit(typed)
    assert.deepEqual(Object.keys(javascript).sort(), ['./entry.mjs', './state.mjs'])
    assert.match(javascript[entry], /9007199254740992n : 9007199254740993n/)
    assert.doesNotMatch(javascript[entry], /declare|Count|: bigint|: boolean/)
    const paired = compileNamespaceSourceMapping(javascript, entry)
    const { envelope } = paired
    const manifest = verifyNamespaceSourceMapping(javascript, entry, paired)
    assert.match(manifest.capability, /\+bounded-bigint-result\+bounded-typed-call\+bounded-typed-result\+/)
    const trace = [9]
    const exact = n => { trace.push(n); return n < 2 ? 9007199254740992n : 9007199254740993n }
    const same = n => exact(n + 0) === 9007199254740992n
    trace.push(exact(1)); trace.push(exact(2)); trace.push(same(1)); trace.push(same(2))
    const native = { latest: exact(2), eligible: same(1) }
    assert.notEqual(9007199254740992n, 9007199254740993n)
    assert.equal(Number(9007199254740992n), Number(9007199254740993n))
    const portable = value => typeof value === 'bigint' ? { kind: 'bigint', value: String(value) } : value
    const url = 'https://fixture.invalid/typed-bigint'
    class Endpoint extends RpcTarget {
      capabilities() { return [manifest.capability] }
      run(plan, options) {
        assert.equal(requiredLinkedEnvelopeCapability(plan), manifest.capability)
        return runLinkedModuleEnvelope(plan, options)
      }
    }
    const endpoint = new Endpoint()
    globalThis.fetch = (input, init) => {
      assert.equal(String(input), url)
      return newHttpBatchRpcResponse(new Request(input, init), endpoint)
    }
    const rpc = RPC(http(url))
    assert.deepEqual(await rpc.capabilities(), [manifest.capability])
    for (const [key, type] of [['latest', 'bigint'], ['eligible', 'boolean']]) {
      const options = { exportRead: { module: entry, export: key, type, cell: entry + ':' + key } }
      const result = runLinkedModuleEnvelope(envelope, options)
      assert.deepEqual(result.trace.map(([, value]) => value), trace.map(portable))
      assert.deepEqual(result.output.value, portable(native[key]))
      assert.deepEqual(await rpc.run(envelope, options), result)
    }
    assert.throws(() => emit(typed.replace('latest: bigint', 'latest: number')),
      error => error.phase === 'typecheck' && error.codes.includes(2322))
  } finally {
    globalThis.fetch = saved
    rmSync(scratch, { recursive: true, force: true })
  }
})

test('whole-program TS inlines imported const enums without dropping mixed live ESM bindings', async () => {
  const revision = '929d8174ded22f919832c1468a6b0929e9b9bdbb'
  const scratch = mkdtempSync(join(repository, '.typed-imported-enum-'))
  try {
    const deps = execFileSync('git', ['--no-replace-objects', 'show', revision + ':' + linkerPath],
      { cwd: repository, timeout: 2000, maxBuffer: 1048576 })
    writeFileSync(join(scratch, 'linker.mjs'), deps, { flag: 'wx' })
    const { compileStaticGraph, runStaticGraph } = await import(pathToFileURL(join(scratch, 'linker.mjs')))
    const sources = {
      './types.mts': 'export type Count = number;',
      './state.mts': `
        import type { Count } from "./types.mjs";
        declare function observe(value: Count): void;
        export const enum Tier { Base = 7, Ready }
        export let live: Count = 3;
        observe(live); live = 9;
      `,
      './entry.mts': `
        import type { Count } from "./types.mjs";
        import { Tier, live as value } from "./state.mjs";
        declare function observe(value: Count): void;
        const seen: Count = Tier.Ready;
        observe(seen); observe(value);
      `,
    }
    assert.throws(() => emitTypeScriptModuleArtifact(sources),
      error => error.phase === 'typecheck' && error.codes.includes(1294))
    const compile = declarations => emitTypeScriptModuleArtifact(declarations, { emitProfile: explicitEmitProfile })
    const { moduleArtifact, checkerGraph } = compile(sources)
    const { entry, javascript } = moduleArtifact
    assert.deepEqual(Object.keys(javascript).sort(), ['./entry.mjs', './state.mjs'])
    assert.ok(checkerGraph.semanticInputs.virtualSources.includes('./types.mts'))
    assert.match(javascript[entry], /import \{ live as value \} from "\.\/state\.mjs";/)
    assert.match(javascript[entry], /const seen = 8 \/\* Tier\.Ready \*\//)
    assert.doesNotMatch(javascript['./state.mjs'], /enum|Tier/)
    assert.deepEqual(checkAndEraseTypeScriptFixture(sources, { emitProfile: explicitEmitProfile }).emittedEdges
      .map(({ from, specifier }) => [from, specifier]), [['./entry.mjs', './state.mjs']])

    // Hand-authored ESM comparator for the lowered semantics; do not execute
    // emitted JavaScript as a substitute for the portable runner.
    writeFileSync(join(scratch, 'native-entry.mjs'),
      'import { live as value } from "./native-state.mjs"; const ready = 8; observe(ready); observe(value);')
    writeFileSync(join(scratch, 'native-state.mjs'),
      'export let live = 3; observe(live); live = 9;')
    writeFileSync(join(scratch, 'native-control.mjs'),
      'const trace = []; globalThis.observe = value => trace.push(value); await import("./native-entry.mjs"); console.log(JSON.stringify(trace));')
    const trace = JSON.parse(execFileSync('node', ['--max-old-space-size=32', join(scratch, 'native-control.mjs')],
      { timeout: 2000, maxBuffer: 4096, encoding: 'utf8', env: { PATH: process.env.PATH } }))
    const plan = compileStaticGraph(javascript, entry, { sourceRequests: true })
    const outcome = runStaticGraph(JSON.parse(JSON.stringify(plan)))
    assert.deepEqual(trace, [3, 8, 9])
    assert.deepEqual(outcome, { status: 'ok', trace: [['./state.mjs', 3], ['./entry.mjs', 8], ['./entry.mjs', 9]] })
    assert.deepEqual(outcome.trace.map(([, value]) => value), trace)
    const saved = globalThis.fetch
    const url = 'https://fixture.invalid/typed-imported-enum'
    class Endpoint extends RpcTarget {
      run(payload) { return runStaticGraph(JSON.parse(payload)) }
    }
    const endpoint = new Endpoint()
    let batches = 0
    globalThis.fetch = (input, init) => {
      assert.equal(String(input), url)
      batches++
      return newHttpBatchRpcResponse(new Request(input, init), endpoint)
    }
    try {
      assert.deepEqual(await RPC(http(url)).run(JSON.stringify(plan)), outcome)
      assert.equal(batches, 1)
    } finally { globalThis.fetch = saved }

    const ordinary = compile({ ...sources,
      './state.mts': sources['./state.mts'].replace('export const enum', 'export enum'),
    }).moduleArtifact
    assert.match(ordinary.javascript['./state.mjs'], /var Tier;/)
    assert.match(ordinary.javascript[entry], /Tier\.Ready/)
    assert.throws(() => compileStaticGraph(ordinary.javascript, entry, { sourceRequests: true }))

    const erased = { ...sources, './entry.mts': sources['./entry.mts']
      .replace('Tier, live as value', 'Tier').replace(' observe(value);', '') }
    assert.throws(() => compile(erased), error => error.phase === 'emit-policy' && /erased dependencies/.test(error.message))
    assert.throws(() => compile({ ...sources, './entry.mts': sources['./entry.mts'].replace('Tier.Ready', 'Tier.Missing') }),
      error => error.phase === 'typecheck' && error.codes.includes(2339))
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})

test('ordinary TypeScript enums execute unchanged on the owned lexical record ESM path', async () => {
  const revision = 'b8bea54cc97d04168ec71d5bb5682fc9253f62c5'
  const scratch = mkdtempSync(join(repository, '.typed-owned-enum-'))
  try {
    const pinned = name => execFileSync('git', ['--no-replace-objects', 'show',
      revision + ':experiments/durable-follow-up/' + name], { cwd: repository, timeout: 2000, maxBuffer: 1048576 })
    for (const name of [
      'owned-record.mjs', 'static-esm-graph.mjs', 'linked-module-envelope.mjs',
      'closure-transition.mjs', 'bounded-recursion.mjs', 'json-import.mjs', 'import-meta.mjs',
      'module-scalar.mjs', 'settled-aggregate.mjs', 'promise-reaction.mjs',
      'reference-scc.mjs', 'language-completion.mjs',
    ]) writeFileSync(join(scratch, name), pinned(name), { flag: 'wx' })
    const { compileStaticGraph } = await import(pathToFileURL(join(scratch, 'static-esm-graph.mjs')))
    const { createLinkedModuleStepper, describeLinkedModuleCapability, linkedOwnedRecordFormat,
      linkedReplayWitnessFormat, lowerLinkedModuleEnvelope, replayLinkedModulePrefix, runLinkedModuleDispatch } =
      await import(pathToFileURL(join(scratch, 'linked-module-envelope.mjs')))
    const path = 'lexical-callable-fixtures/owned-record/'
    const typed = Object.fromEntries(['entry', 'state'].map(name =>
      ['./' + name + '.mts', pinned(path + 'typed/' + name + '.mts').toString('utf8')]))
    const emit = sources => emitTypeScriptModuleArtifact(sources, { emitProfile: explicitEmitProfile }).moduleArtifact
    assert.throws(() => emitTypeScriptModuleArtifact(typed),
      error => error.phase === 'typecheck' && error.codes.includes(1294))
    const baseline = emit(typed)
    for (const name of ['entry', 'state']) {
      assert.equal(baseline.javascript['./' + name + '.mjs'], pinned(path + 'emitted/' + name + '.mjs').toString('utf8'))
    }
    assert.throws(() => compileStaticGraph(baseline.javascript, baseline.entry, { sourceRequests: true }))
    const supported = emit({ ...typed,
      './state.mts': typed['./state.mts'].replace('Base = 7, Ready', 'Base = 19, Ready, Done'),
      './entry.mts': typed['./entry.mts'].replace('Tier.Ready', 'Tier.Done').replace('Tier[8]', 'Tier[21]'),
    })
    assert.match(supported.javascript['./state.mjs'], /Tier\[Tier\["Done"\] = 21\] = "Done";/)
    const outside = emit({ ...typed,
      './state.mts': typed['./state.mts'].replace('Base = 7, Ready', 'Base = 7, Ready = Number("8")'),
    })
    assert.match(outside.javascript['./state.mjs'], /Number\("8"\)/)
    assert.throws(() => compileStaticGraph(outside.javascript, outside.entry, { ownedRecords: true }),
      /Record expression must be scoped to the lexical argument/)
    assert.throws(() => emit({ ...typed, './entry.mts': typed['./entry.mts'].replace('Tier.Ready', 'Tier.NoSuchMember') }),
      error => error.phase === 'typecheck' && error.codes.includes(2339))

    const reference = (base, extra) => {
      const observed = []
      const tier = {}
      const members = extra ? ['Base', 'Ready', 'Done'] : ['Base', 'Ready']
      for (const [offset, name] of members.entries()) tier[tier[name] = base + offset] = name
      let live = 3
      observed.push(live); live = 9
      const latest = tier[members.at(-1)]
      observed.push(latest, tier[latest], live)
      return { observed, latest }
    }
    for (const [source, base, extra] of [[baseline, 7, false], [supported, 19, true]]) {
      const { entry, javascript } = source
      const envelope = lowerLinkedModuleEnvelope(compileStaticGraph(javascript, entry, { ownedRecords: true }))
      const descriptor = describeLinkedModuleCapability(envelope)
      assert.equal(descriptor.capability, linkedOwnedRecordFormat)
      const options = { exportRead: { module: entry, export: 'latest', type: 'number', cell: entry + ':latest' } }
      const machine = createLinkedModuleStepper(envelope, options)
      const contents = machine.snapshot().cells.find(cell => cell.id === './state.mjs:Tier').contents
      assert.equal(contents.kind, 'undefined')
      const records = []
      for (let i = 0; i < 64; i++) {
        const step = machine.step()
        if (!step) break
        records.push(step)
      }
      assert.equal(machine.step(), null)
      const result = machine.result()
      const native = reference(base, extra)
      assert.deepEqual(result.trace.map(([, value]) => value), native.observed)
      assert.equal(result.output.value, native.latest)
      assert.deepEqual(records.flatMap(record => record.signals.filter(signal => signal.kind === 'owned-record-write'))
        .map(({ key, value }) => [key, value.value]), extra ? [
          ['Base', 19], ['19', 'Base'], ['Ready', 20], ['20', 'Ready'], ['Done', 21], ['21', 'Done'],
        ] : [['Base', 7], ['7', 'Base'], ['Ready', 8], ['8', 'Ready']])
      const replay = replayLinkedModulePrefix(envelope,
        { format: linkedReplayWitnessFormat, envelope, prefix: JSON.parse(JSON.stringify(records)) }, options)
      assert.deepEqual(replay.result, result)

      const saved = globalThis.fetch
      const url = 'https://fixture.invalid/typed-owned-enum'
      class Endpoint extends RpcTarget {
        run(request, read) { return runLinkedModuleDispatch(request, read) }
      }
      const endpoint = new Endpoint()
      globalThis.fetch = (input, init) => {
        assert.equal(String(input), url)
        return newHttpBatchRpcResponse(new Request(input, init), endpoint)
      }
      try {
        assert.deepEqual(await RPC(http(url)).run({ descriptor, envelope }, options), result)
      } finally { globalThis.fetch = saved }
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})

test('checked class and spread/default module profiles do not yet share source admission', async () => {
  const revision = 'f2f97329a50f38c0e2e01e835eaa673a09443bcc'
  const scratch = mkdtempSync(join(repository, '.typed-owned-composition-'))
  const saved = globalThis.fetch
  try {
    const pinned = name => execFileSync('git', ['--no-replace-objects', 'show',
      revision + ':experiments/durable-follow-up/' + name], { cwd: repository, timeout: 2000, maxBuffer: 2097152 })
    for (const name of [
      'bounded-recursion', 'closure-transition', 'import-meta', 'intrinsic-import-topology',
      'intrinsic-module-evaluation', 'json-import', 'language-completion', 'linked-module-envelope',
      'module-scalar', 'owned-array-length', 'owned-async-generator', 'owned-async-generator-lowering',
      'owned-data-descriptor', 'owned-for-of', 'owned-generator-iterator', 'owned-generator-lowering',
      'owned-iterator', 'owned-iterator-lowering', 'owned-member-call', 'owned-ordinary-get',
      'owned-promise-phases', 'owned-property-key', 'owned-record', 'owned-thenable',
      'portable-array-cursor', 'portable-async-generator', 'portable-generator', 'portable-operators',
      'promise-reaction', 'reference-scc', 'settled-aggregate', 'static-esm-graph',
      'undefined-default',
    ]) writeFileSync(join(scratch, name + '.mjs'), pinned(name + '.mjs'), { flag: 'wx' })
    const { compileStaticGraph } = await import(pathToFileURL(join(scratch, 'static-esm-graph.mjs')))
    const { describeLinkedModuleCapability, lowerLinkedModuleEnvelope, runLinkedModuleDispatch } =
      await import(pathToFileURL(join(scratch, 'linked-module-envelope.mjs')))
    const root = 'lexical-callable-fixtures/owned-record/'
    const read = (profile, stage, name, ext) =>
      pinned(root + profile + '/' + stage + '/' + name + ext).toString('utf8')
    const sources = profile => Object.fromEntries(['entry', 'state'].map(name =>
      ['./' + name + '.mts', read(profile, 'typed', name, '.mts')]))
    const emit = input => emitTypeScriptModuleArtifact(input).moduleArtifact
    const classSource = sources('class-typed')
    const spreadSource = sources('array-spread-defaults')
    const mixed = emit({
      './entry.mts': spreadSource['./entry.mts'].replace("import './state.mjs'", 'import { total } from "./state.mjs";\ndeclare function observe(x: number): void;\nobserve(total);'),
      './state.mts': classSource['./state.mts'],
    })
    const withAwait = emit({
      ...spreadSource,
      './entry.mts': spreadSource['./entry.mts'].replace('export const latest = pair(...zero)',
        'await Promise.resolve(0);\nexport const latest = pair(...zero)'),
    })
    assert.match(mixed.javascript['./state.mjs'], /class Point/)
    assert.match(mixed.javascript['./entry.mjs'], /pair\(\.\.\.zero\)/)
    assert.match(withAwait.javascript['./entry.mjs'], /await Promise\.resolve\(0\)/)
    assert.throws(() => compileStaticGraph(mixed.javascript, mixed.entry, {
      ownedRecords: 'array-spread-defaults', asyncDag: 'queued',
    }), /separate bounded module profile/)
    for (const [options, diagnostic] of [
      [{ ownedRecords: 'class' }, /Expected bounded ordinary declaration/],
      [{ ownedRecords: 'array-spread-defaults' }, /Unsupported owned record module statement/],
      [{ asyncDag: 'queued', namespaces: true }, /Unsupported syntax/],
    ]) assert.throws(() => compileStaticGraph(mixed.javascript, mixed.entry, options), diagnostic)
    assert.throws(() => compileStaticGraph(withAwait.javascript, withAwait.entry, { ownedRecords: 'array-spread-defaults' }),
      /Unsupported owned record syntax/)
    assert.throws(() => compileStaticGraph(withAwait.javascript, withAwait.entry, { asyncDag: 'queued', namespaces: true }),
      /Unsupported syntax/)
    assert.throws(() => emit({ ...classSource, './state.mts': classSource['./state.mts'].replace('new Point(7)', 'new Point("7")') }),
      error => error.phase === 'typecheck' && error.codes.includes(2345))

    // Independent, hand-authored native controls, not execution of compiler output.
    class Point {
      constructor(initial) { this.raw = initial }
      add(a, b) { return this.raw + a + b }
    }
    const left = new Point(7), right = new Point(11)
    function pair(a = 4, b = a + 3) { return a + a + b + arguments.length }
    const run = async (profile, input, mode, outputs, trace) => {
      const { entry, javascript } = emit(input)
      for (const name of ['entry', 'state']) {
        assert.equal(javascript['./' + name + '.mjs'], read(profile, 'emitted', name, '.mjs'))
      }
      const envelope = lowerLinkedModuleEnvelope(compileStaticGraph(javascript, entry, { ownedRecords: mode }))
      const descriptor = describeLinkedModuleCapability(envelope)
      const url = 'https://fixture.invalid/typed-owned-composition'
      class Endpoint extends RpcTarget {
        run(request, options) { return runLinkedModuleDispatch(request, options) }
      }
      const endpoint = new Endpoint()
      globalThis.fetch = (request, init) => {
        assert.equal(String(request), url)
        return newHttpBatchRpcResponse(new Request(request, init), endpoint)
      }
      for (const [name, expected] of Object.entries(outputs)) {
        const options = { exportRead: { module: entry, export: name, type: 'number', cell: entry + ':' + name } }
        const result = runLinkedModuleDispatch({ descriptor, envelope }, options)
        assert.equal(result.output.value, expected)
        assert.deepEqual(result.trace.map(([, value]) => value), trace)
        assert.deepEqual(await RPC(http(url)).run({ descriptor, envelope }, options), result)
      }
    }
    await run('class-typed', classSource, 'class', { latest: right.add(2, 3) }, [left.add(1, 2), right.add(1, 2)])
    await run('array-spread-defaults', spreadSource, 'array-spread-defaults', {
      explicitResult: pair(...[undefined, 8]), sparseResult: pair(...[,8]), missingResult: pair(...[]), latest: pair(...[0, 0]),
    }, [])
  } finally {
    globalThis.fetch = saved
    rmSync(scratch, { recursive: true, force: true })
  }
})
