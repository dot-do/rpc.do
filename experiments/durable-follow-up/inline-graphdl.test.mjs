import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileProgram, runPlan } from './plan.mjs'

const root = resolve(process.env.INLINE_PROGRAM_FIXTURE_ROOT ?? '')
const { format, readSource, admit, reference } = await import(pathToFileURL(resolve(root, 'contract.mjs')))
const { parse } = await import(pathToFileURL(resolve(process.env.INLINE_PROGRAM_YAML ?? '')))

test('inline code compiles without effects; RPC and reference agree; invalid plans dispatch nothing', async () => {
  const seen = []
  let batches = 0
  const compile = (body) => {
    const { code, dependencies } = compileProgram(body)
    return JSON.parse(JSON.stringify({ format, code, dependencies }))
  }
  const record = async (op, args, id, trace) => {
    trace.push([op, args])
    if (op === 'request') return { id, note: 'review' }
    if (op === 'opportunities.current' || op === 'ai.reconnectRequest') return args[0]
    throw Error('unexpected call')
  }
  class Endpoint extends RpcTarget {
    capabilities() { return [format] }
    async run(program, id) {
      const { code } = admit(program)
      if (id !== 'O7' && id !== 'O8') throw Error('Unsupported fixture input')
      const result = await runPlan(code, {
        send: async ([{ op, args }]) => [{ ok: true, value: await record(op, args, id, seen) }],
      }, { steps: 20 })
      return result.value
    }
  }
  const server = new Endpoint()
  const previousFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/rpc')
    batches++
    return newHttpBatchRpcResponse(new Request(url, init), server)
  }
  try {
    const source = readSource(parse(readFileSync(resolve(root, 'fixture.yaml'), 'utf8')))
    const plan = admit(compile(source))
    assert.throws(() => compile(source.replace('ai.reconnectRequest', 'unsupported')), /Unknown or repeated step/)
    assert.throws(() => compile(source.replace('return $.ai.reconnectRequest(item.note)', 'return globalThis.fetch(item.note)')), /Unknown or repeated step/)
    assert.equal(batches, 0)
    assert.deepEqual(seen, [])
    const rpc = RPC(http('https://fixture.invalid/rpc'))
    assert.deepEqual(await rpc.capabilities(), [format])
    const beforeRuns = batches
    assert.deepEqual(await Promise.all([rpc.run(plan, 'O7'), rpc.run(plan, 'O8')]), ['O7', 'review'])
    assert.equal(batches - beforeRuns, 1)
    // Independent reference plus fixed expectations for both branches.
    for (const [id, expected, expectedTrace] of [
      ['O7', 'O7', [['request', []], ['opportunities.current', ['O7']]]],
      ['O8', 'review', [['request', []], ['ai.reconnectRequest', ['review']]]],
    ]) {
      seen.length = 0
      const trace = []
      assert.equal(await reference(plan, (op, args) => record(op, args, id, trace)), expected)
      assert.equal(await rpc.run(plan, id), expected)
      assert.deepEqual(trace, expectedTrace)
      assert.deepEqual(seen, trace)
    }
    seen.length = 0
    const bad = structuredClone(plan)
    bad.code[2][0] = 'unsupported'
    await assert.rejects(async () => rpc.run(bad, 'O7'), /unsupported fixture instruction/)
    await assert.rejects(async () => rpc.run(plan, 'invalid'), /Unsupported fixture input/)
    assert.deepEqual(seen, [])
  } finally {
    globalThis.fetch = previousFetch
  }
})
