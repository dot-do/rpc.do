import { deepStrictEqual } from 'node:assert'

const expected = []
const Shelf = {}
Shelf.left = 7
Shelf.right = 11
expected.push(Shelf.left, Shelf.right)

const observed = []
globalThis.observe = value => observed.push(value)
// The import target is fixed to the committed, inspected two-module fixture.
const { latest } = await import('../merge/emitted/entry.mjs')
deepStrictEqual({ observed, latest }, { observed: expected, latest: Shelf.left })
console.log(JSON.stringify({ observed, latest }))
