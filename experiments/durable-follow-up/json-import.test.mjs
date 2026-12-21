import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileJsonImportBundle, runJsonImportBundle, jsonImportFormat } from './json-import.mjs'

test('static JSON attribute gates exact in-memory bytes and reuses namespace and object identities', async () => {
  const dir = new URL('./json-import-fixtures/', import.meta.url)
  const file = (name) => readFileSync(new URL(name, dir), 'utf8')
  const source = { './entry.mjs': file('entry.mjs'), './data.json': file('data.json'), './other.json': file('other.json') }
  const compile = (entry) => compileJsonImportBundle({ ...source, './entry.mjs': entry }, './entry.mjs')
  const plan = compile(source['./entry.mjs'])
  const expected = { status: 'ok', trace: [8, true, true, true, false, false].map((value) => ['./entry.mjs', value]) }
  const native = (scenario) => JSON.parse(execFileSync('node', ['--max-old-space-size=32',
    fileURLToPath(new URL('native.mjs', dir)), scenario], { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
  assert.deepEqual(native('valid'), { status: 'ok', trace: expected.trace.map(([, v]) => v) })
  assert.deepEqual(native('missing'), { status: 'ERR_IMPORT_ATTRIBUTE_MISSING', trace: [] })
  assert.deepEqual(native('invalid'), { status: 'ERR_IMPORT_ATTRIBUTE_UNSUPPORTED', trace: [] })
  for (const name of ['missing.mjs', 'invalid.mjs']) assert.throws(() => compile(file(name)), /requires exactly/)
  assert.throws(() => compile(source['./entry.mjs'].replace('type:', 'unknown:')), /requires exactly/)
  assert.throws(() => compile(source['./entry.mjs'].replace('./data.json', '../data.json')), /static JSON bundle request/)
  assert.throws(() => compileJsonImportBundle({ ...source, './data.json': '{"count":1,"count":8}' }, './entry.mjs'), /JSON fixture bytes/)
  assert.deepEqual(runJsonImportBundle(plan), expected)
  const forged = structuredClone(plan)
  forged.imports[1][1] = 'javascript'
  const published = []
  class Endpoint extends RpcTarget {
    capabilities() { return [jsonImportFormat] }
    run(data) {
      const result = runJsonImportBundle(data)
      published.push(...result.trace)
      return result
    }
  }
  const saved = globalThis.fetch, endpoint = new Endpoint()
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/json-bundle')
    return newHttpBatchRpcResponse(new Request(url, init), endpoint)
  }
  try {
    const rpc = RPC(http('https://fixture.invalid/json-bundle'))
    assert.deepEqual(await rpc.capabilities(), [jsonImportFormat])
    await assert.rejects(async () => rpc.run(forged), /JSON import\/attribute/)
    assert.deepEqual(published, [])
    assert.deepEqual(await rpc.run(plan), expected)
  } finally { globalThis.fetch = saved }
})
