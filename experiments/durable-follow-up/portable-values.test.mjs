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

test('first-class closures retain mutable cells, not caller scope or snapshots', () => {
  const cases = [
    [
      'let n = 1; const f = () => { n = n + 1; return n; }; f(); n = 7; return f();',
      { kind: 'return', value: 8 },
    ],
    [
      'const make = (n) => { return () => { n = n + 1; return n; }; }; const a = make(0); const b = make(9); return a() * 100 + b();',
      { kind: 'return', value: 110 },
    ],
    [
      'let n = 1; const f = () => { return n; }; { let n = 9; return f(); }',
      { kind: 'return', value: 1 },
    ],
    [
      'const f = (a, b) => { return a * 10 + b; }; let n = 0; return f(n = 3, n = n + 1);',
      { kind: 'return', value: 34 },
    ],
    [
      'const f = () => { throw 7; }; try { return f(); } catch (err) { return err + 1; }',
      { kind: 'return', value: 8 },
    ],
    [
      'const f = (n) => { if (n === 0) { return 1; } return n * f(n - 1); }; return f(4);',
      { kind: 'return', value: 24 },
    ],
    [
      'const f = (a, b) => { return a === b; }; return f();',
      { kind: 'return', value: true },
    ],
    [
      'const f = () => { return 1; }; return f === f && f !== (() => { return 1; });',
      { kind: 'return', value: true },
    ],
  ]
  for (const [body, expected] of cases) assert.deepEqual(execute(body), expected, body)
})

test('closures reject unsupported forms and cap recursion', () => {
  for (const body of [
    'const f = (a, a) => { return a; }; return f();',
    'const f = (a) => { let a = 1; return a; }; return f();',
    'const f = () => { return globalThis.fetch("x"); }; return 1;',
    'const f = (...args) => { return 1; }; return f();',
    'const f = () => { return 1; }; return f;',
    'const f = () => { return 1; }; return f + "";',
    'const f = () => { return f(); }; return f();',
  ]) assert.throws(() => execute(body), /Outside portable values profile/, body)
})

test('global undefined semantics and catchable language errors across frames', () => {
  for (const [body, value] of [
    ['return undefined;', undefined],
    ['const undefined = 9; return undefined;', 9],
    ['try { undefined = 3; } catch (e) { return 6; } return 8;', 6],
    ['try { { let a = a; } } catch (e) { return 7; } return 8;', 7],
    ['const f = () => { return missing; }; const g = () => { return f(); }; try { return g(); } catch (e) { return e === e; }', true],
    ['try { const f = 0; return f(); } catch (e) { return 4; }', 4],
    ['try { { let a = a; } } catch (e) { try { { let b = b; } } catch (f) { return e !== f; } }', true],
  ]) assert.deepEqual(execute(body), { kind: 'return', value }, body)
})

test('resource and validation failures cannot be intercepted by language catch', () => {
  assert.throws(() => execute('const f = () => { return f(); }; try { return f(); } catch (e) { return 7; }'),
    /Outside portable values profile/)
  assert.throws(() => execute('try { return notsupported.x; } catch (e) { return 7; }'),
    /Outside portable values profile/)
})
