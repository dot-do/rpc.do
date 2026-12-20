import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { referenceScc } from './reference-scc.mjs'

const rec = (id, requests, ...body) => ({ id, requests, body })
const obs = (value) => ['observe', value]
function sample(width, chord, success) {
  const selected = chord ? width - 1 : 0
  const watcher = width > 2 ? 'm2' : 'm1'
  return [
    rec('entry', ['m0', 'watcher', 'sibling'], obs(chord ? 0 : 8)),
    ...Array.from({ length: width }, (_, i) => rec('m' + i,
      [...(chord && i === 2 ? ['m0'] : []), 'm' + ((i + 1) % width)],
      obs(i), ...(i === selected ? [['await', success], obs(8)] : []))),
    rec('watcher', [watcher], obs(width > 2 ? 2 : 1)),
    rec('sibling', [], obs(9)),
  ]
}
const nativePath = fileURLToPath(new URL('./ring-esm-fixtures/native.mjs', import.meta.url))
function native(fixture) {
  return JSON.parse(execFileSync('node', ['--max-old-space-size=32', nativePath, fixture],
    { timeout: 2000, maxBuffer: 8192, env: { PATH: process.env.PATH } }))
}
function observed({ status, trace }) { return { status, observed: trace.map(([, x]) => x) } }

test('reference DFS/lowlink and async parent transitions match native chord controls', () => {
  for (const success of [true, false]) {
    const result = referenceScc('entry', sample(4, true, success))
    assert.deepEqual(observed(result), native(success ? 'chord-ok' : 'chord-reject'))
    assert.deepEqual(result.transitions.filter(([tag]) => tag === 'parent'), [
      ['parent', 'm3', 'm2'], ['parent', 'm2', 'm1'], ['parent', 'm1', 'm0'],
      ['parent', 'm0', 'entry'], ['parent', 'm0', 'watcher'], ['parent', 'watcher', 'entry'],
    ])
    assert.deepEqual(result.records.filter(({ id }) => /^m\d/.test(id)).map(({ root }) => root),
      ['m0', 'm0', 'm0', 'm0'])
    assert.deepEqual(result.transitions.filter(([tag]) => tag === 'release').map(([, id]) => id),
      success ? ['m2', 'm1', 'm0', 'watcher', 'entry'] : [])
  }
})

test('reference compares against native ring fixtures and bounded pair ordering', () => {
  assert.deepEqual(observed(referenceScc('entry', sample(4, false, true))), native('four'))
  assert.deepEqual(observed(referenceScc('entry', sample(5, false, false))), native('five'))
  assert.deepEqual(observed(referenceScc('entry', sample(2, false, true))),
    { status: 'ok', observed: [1, 0, 9, 8, 1, 8] })
  const source = sample(4, true, true)
  source.find(({ id }) => id === 'watcher').body.push(['native', 1])
  assert.throws(() => referenceScc('entry', source), /Invalid reference operation/)
})
