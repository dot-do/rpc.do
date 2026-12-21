import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { RpcTarget, newHttpBatchRpcResponse } from 'capnweb'
import { RPC } from '../../src/index.ts'
import { http } from '../../src/transports.ts'
import { compileProgram, runPlan } from './plan.mjs'
import { deriveInlineOrdinaryDiagnostic, verifyInlineOrdinaryDiagnostic } from './inline-graphdl-certificate.mjs'
import { runOrdinaryProgramCut } from './ordinary-program-cut-adapter.mjs'

if (!process.env.ORDINARY_PROGRAM_CUT_ROOT || !process.env.INLINE_PROGRAM_YAML)
  throw Error('Provide the paired primitives Program cut and YAML parser described in INLINE-GRAPHDL.md')
const primitives = name => import(pathToFileURL(resolve(process.env.ORDINARY_PROGRAM_CUT_ROOT, name)))
const { parse } = await import(pathToFileURL(resolve(process.env.INLINE_PROGRAM_YAML)))
const { format, readSource, admit, reference } = await primitives('contract.mjs')
const { readOrdinaryProgramCut, encodeOrdinaryProgramCut, interpretOrdinaryProgramCut } = await primitives('ordinary-program-cut.mjs')

test('pinned original branch Program has one byte vector and two independent effect traces', async () => {
  const root = process.env.ORDINARY_PROGRAM_CUT_ROOT
  const yaml = readFileSync(resolve(root, 'fixture.yaml'), 'utf8')
  const { code, dependencies } = compileProgram(readSource(parse(yaml)))
  const bytes = new TextEncoder().encode(JSON.stringify({ format, code, dependencies }))
  const decode = () => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  for (const id of ['O7', 'O8']) {
    const supply = trace => async (op, args) => {
      trace.push([op, args])
      if (op === 'request') return { id, note: 'review' }
      return args[0]
    }
    const a = [], b = [], refCall = supply(a), rpcCall = supply(b)
    const pValue = await reference(decode(), refCall)
    const plan = admit(decode())
    const rValue = await runPlan(plan.code, {
      send: async ([{ op, args }]) => [{ ok: true, value: await rpcCall(op, args) }],
    }, { steps: 20 })
    assert.equal(rValue.value, pValue)
    assert.equal(pValue, id === 'O7' ? 'O7' : 'review')
    assert.deepEqual(a, b)
    assert.deepEqual(a, id === 'O7' ?
      [['request', []], ['opportunities.current', ['O7']]] :
      [['request', []], ['ai.reconnectRequest', ['review']]])
    assert.deepEqual(new TextEncoder().encode(JSON.stringify(plan)), bytes)
  }
})

test('same certified GraphDL Program bytes run through independent primitives and the existing RPC adapter', async () => {
  const yaml = readFileSync(new URL('./inline-ordinary-fixtures/choose.yaml', import.meta.url), 'utf8')
  const selected = { entry: './entry.mjs', functionName: 'choose' }, reader = { parse, readSource }
  const diagnostic = deriveInlineOrdinaryDiagnostic(yaml, selected, reader)
  verifyInlineOrdinaryDiagnostic(yaml, selected, reader, diagnostic)
  const bytes = encodeOrdinaryProgramCut(diagnostic.envelope)
  const expected = { result: 12, effects: [['observe', 7]] }
  assert.deepEqual(readOrdinaryProgramCut(bytes).program, diagnostic.envelope)
  assert.deepEqual(interpretOrdinaryProgramCut(bytes), expected)
  assert.deepEqual(runOrdinaryProgramCut(bytes, { readOrdinaryProgramCut }), expected)
  const changedYAML = yaml.replace('pivot + 7', 'pivot + 8')
  const changedDiagnostic = deriveInlineOrdinaryDiagnostic(changedYAML, selected, reader)
  verifyInlineOrdinaryDiagnostic(changedYAML, selected, reader, changedDiagnostic)
  const variant = encodeOrdinaryProgramCut(changedDiagnostic.envelope)
  const variantOutcome = { result: 13, effects: [['observe', 7]] }
  assert.notDeepEqual(variant, bytes)
  assert.deepEqual(interpretOrdinaryProgramCut(variant), variantOutcome)
  assert.deepEqual(runOrdinaryProgramCut(variant, { readOrdinaryProgramCut }), variantOutcome)
  for (const edit of [
    p => { p.effects[0][1] = 'string' },
    p => { p.dependencies.push('service@1') },
    p => { p.program.modules[0].steps[0][2][1][3][3] = ['call', 'external'] },
    p => { p.tenant = 'tenant-fixture' },
  ]) {
    const artifact = readOrdinaryProgramCut(bytes)
    edit(artifact)
    const changed = new TextEncoder().encode(JSON.stringify(artifact))
    assert.throws(() => interpretOrdinaryProgramCut(changed), /Invalid closed ordinary Program/)
    assert.throws(() => runOrdinaryProgramCut(changed, { readOrdinaryProgramCut }), /Invalid closed ordinary Program/)
  }

  // Existing experiment “run” method over the unchanged in-process batch
  // transport; neither the endpoint nor the capsule supplies host callbacks.
  const received = []
  class Endpoint extends RpcTarget {
    run(payload) {
      received.push(payload)
      return runOrdinaryProgramCut(payload, { readOrdinaryProgramCut })
    }
  }
  const previous = globalThis.fetch
  globalThis.fetch = (url, init) => {
    assert.equal(String(url), 'https://fixture.invalid/ordinary-program-cut')
    return newHttpBatchRpcResponse(new Request(url, init), new Endpoint())
  }
  try {
    const endpoint = RPC(http('https://fixture.invalid/ordinary-program-cut'))
    assert.deepEqual(await Promise.all([endpoint.run(bytes), endpoint.run(variant)]), [expected, variantOutcome])
    assert.deepEqual(received, [bytes, variant])
  } finally { globalThis.fetch = previous }
})
