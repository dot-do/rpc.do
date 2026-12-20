import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lowerValues, runValues } from './portable-values.mjs'

const execute = (body) => runValues(JSON.parse(JSON.stringify(lowerValues('export function run() {' + body + '}'))))
const cases = [
  ['return 2 + 3 * 4;', { kind: 'return', value: 14 }],
  ['return "1" + 3;', { kind: 'return', value: '13' }],
  ['return 0 / (0 - 1);', { kind: 'return', value: -0 }],
  ['return 0 / 0;', { kind: 'return', value: NaN }],
  ['let n = 1; { let n = 3; n = 5; } return n;', { kind: 'return', value: 1 }],
  ['let n = 1; { n = 5; } return n;', { kind: 'return', value: 5 }],
  ['let n = 1; false && (n = 2); true || (n = 3); 0 ?? (n = 4); null ?? (n = 7); return n;', { kind: 'return', value: 7 }],
  ['if (0) { return 1; } else { return 2; }', { kind: 'return', value: 2 }],
  ['try { throw 4; } catch (e) { return e + 1; }', { kind: 'return', value: 5 }],
  ['try { return 4; } catch (e) { return 5; }', { kind: 'return', value: 4 }],
  ['try { throw 4; } catch (e) { throw e + 1; }', { kind: 'throw', value: 5 }],
  ['let n = 1; { let x = n; let n = 4; return x; }', { kind: 'ReferenceError', value: undefined }],
  ['const n = 1; n = 2;', { kind: 'TypeError', value: undefined }],
]
test('bounded arithmetic, scopes, short-circuit and explicit exceptions', () => {
  for (const [body, expected] of cases) assert.deepEqual(execute(body), expected, body)
})

test('unsupported syntax and late malformed IR reject before running', () => {
  for (const body of [
    'return 1; import("x");', 'return 1; globalThis.fetch("x");',
    'return 1 ?? false || true;', 'try {return 1;} finally {}', 'let n = 1; let n = 2;',
  ]) assert.throws(() => execute(body), /Outside portable values profile/, body)
  const plan = lowerValues('export function run(){ return 1; }')
  plan.code.push(['unexpected'])
  assert.throws(() => runValues(plan), /Outside portable values profile/)
})
