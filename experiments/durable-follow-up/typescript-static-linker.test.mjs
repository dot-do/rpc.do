import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { checkAndEraseTypeScriptFixture } from './portable-ts.mjs'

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
