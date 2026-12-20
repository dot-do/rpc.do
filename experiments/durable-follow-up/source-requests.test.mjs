import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileStaticGraph, runStaticGraph, explicitRequestsGraphFormat } from './static-esm-graph.mjs'

const frontendCommit = 'b89b74dc62226b48ec9b1b8b4bb1a6d8521a509e'
const repository = fileURLToPath(new URL('../../', import.meta.url))
const testCases = new URL('./source-request-fixtures/', import.meta.url)
const compile = (sources, entry = './entry.mjs') => compileStaticGraph(sources, entry, { sourceRequests: true })
test('mixed extensions, ordered bare requests, and pinned .mts erasure artifacts', async () => {
  const files = ['entry.mjs', 'setup.mjs', 'setup.js', 'data.js']
  const src = Object.fromEntries(files.map((file) => ['./' + file, readFileSync(new URL(file, testCases), 'utf8')]))
  const expected = { status: 'ok', trace: [['./setup.mjs', 1], ['./setup.js', 2], ['./data.js', 3], ['./entry.mjs', 3]] }
  const scratch = mkdtempSync(resolve(repository, '.pinned-ts-'))
  let requests = 0
  const observed = []
  class Endpoint extends RpcTarget {
    capabilities() { return [explicitRequestsGraphFormat] }
    run(plan) {
      assert.equal(plan.format, explicitRequestsGraphFormat)
      const result = runStaticGraph(plan)
      observed.push(...result.trace)
      return result
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/requests')
    requests++
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    for (const file of ['portable-ts.mjs', 'portable-esm.mjs']) {
      const pinned = execFileSync('git', ['--no-replace-objects', 'show',
        frontendCommit + ':experiments/durable-follow-up/' + file],
      { cwd: repository, timeout: 2000, maxBuffer: 65536 })
      writeFileSync(resolve(scratch, file), pinned, { flag: 'wx' })
    }
    const { checkAndEraseTypeScriptFixture } = await import(pathToFileURL(resolve(scratch, 'portable-ts.mjs')))
    const checkTs = (importClause) => checkAndEraseTypeScriptFixture({
      './types.mts': 'export type Count = number;',
      './state.mts': 'import ' + importClause + ' from "./types.mjs"; declare function observe(n: number): void; export let count: Count = 1; observe(count); count = 7;',
      './entry.mts': 'import { count } from "./state.mjs"; declare function observe(n: number): void; observe(count);',
    })
    const typeOnly = checkTs('type { Count }')
    const effect = checkTs('{ type Count }')
    assert.equal(typeOnly.entry, './entry.mjs')
    assert.deepEqual(effect.emittedEdges.map(({ kind }) => kind).sort(), ['effect-only', 'value'])
    const plans = [compile(src), compile(typeOnly.javascript, typeOnly.entry), compile(effect.javascript, effect.entry)]
    assert.deepEqual(plans[0].modules.find(({ url }) => url === './entry.mjs').requests,
      ['./setup.mjs', './setup.js', './data.js'])
    assert.deepEqual(plans[1].modules.find(({ url }) => url === './state.mjs').requests, [])
    assert.deepEqual(plans[2].modules.find(({ url }) => url === './state.mjs').requests, ['./types.mjs'])

    const typed = [
      { status: 'ok', trace: [['./state.mjs', 1], ['./entry.mjs', 7]] },
      { status: 'ok', trace: [['./state.mjs', 1], ['./entry.mjs', 7]] },
    ]
    assert.throws(() => compile({ ...src, './data.js': 'import "./setup"; export const value = 3;' }))
    assert.throws(() => compile({ ...src, './data.js': 'import "fixture"; export const value = 3;' }))
    assert.throws(() => compile({ ...src, './data.js': 'import "./missing.js"; export const value = 3;' }), /Missing effect module/)
    assert.equal(requests, 0)
    assert.deepEqual(observed, [])
    assert.deepEqual(plans.map(runStaticGraph), [expected, ...typed])
    const native = JSON.parse(execFileSync('node', ['--max-old-space-size=32',
      fileURLToPath(new URL('native.mjs', testCases))], {
      timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH },
    }))
    assert.deepEqual(native, expected.trace.map(([, value]) => value))
    const rpc = RPC(http('https://fixture.invalid/requests'))
    assert.deepEqual(await rpc.capabilities(), [explicitRequestsGraphFormat])
    const forged = structuredClone(plans[0])
    forged.modules.find((m) => m.url === './entry.mjs').requests = ['./setup.mjs', './data.js']
    await assert.rejects(async () => rpc.run(forged), /Invalid request list/)
    assert.deepEqual(observed, [])
    const before = requests
    assert.deepEqual(await Promise.all(plans.map((plan) => rpc.run(plan))), [expected, ...typed])
    assert.equal(requests - before, 1)
  } finally {
    globalThis.fetch = saved
    rmSync(scratch, { recursive: true, force: true })
  }
})
