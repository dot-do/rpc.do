import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lowerValues, runValues, runValuesFunction } from './portable-values.mjs'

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
    'return 1 ?? false || true;', 'try {return 1;} finally {new Proxy({}, {});}', 'let n = 1; let n = 2;',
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
  assert.throws(() => execute('try { return new Proxy(null, null); } catch (e) { return 7; }'),
    /Outside portable values profile/)
})

test('bounded ordinary objects preserve aliasing, key conversion and evaluation order', () => {
  const cases = [
    ['const a = { x: 1 }; const b = a; b.x = 9; return a.x;', 9],
    ['const a = { x: 1 }; const b = { x: 1 }; return a !== b;', true],
    ['const a = {}; const b = { a: a }; b.a.self = a; return a.self === a;', true],
    ['let n = 0; const o = { [n = 1]: (n = n + 2), [n = n + 3]: (n = n + 4) }; return o[1] * 10 + o[6] + n;', 50],
    ['let n = 0; const o = {}; const get = () => { n = 1; return o; }; get()[n = n + 2] = (n = n + 4); return o["3"] * 10 + n;', 77],
    ['const o = { [false]: 1, [null]: 2, [undefined]: 3, [0 / (0 - 1)]: 4 }; return o["false"] + o["null"] + o["undefined"] + o[0];', 10],
    ['const o = { x: 1, x: 4 }; return o.x + (o.missing === undefined);', 5],
    ['let n = 0; try { null.x = (n = 5); } catch (e) { return n; } return 9;', 5],
    ['const x = { n: 1 }; const f = (a) => { a.n = a.n + 2; }; f(x); return x.n;', 3],
  ]
  for (const [body, value] of cases) assert.deepEqual(execute(body), { kind: 'return', value }, body)
})

test('prototypes, descriptors, coercion hooks and proxies are not modeled', () => {
  for (const body of [
    'return { get x() { return 1; } }.x;',
    'return { ...{} };',
    'return new Proxy({}, {});',
    'return { "__proto__": {} };',
    'return {}["constructor"];',
    'return {} + 1;',
    'return {}[{}];',
    'return (1).x;',
    'return { x: 1 };',
  ]) assert.throws(() => execute(body), /Outside portable values profile/, body)
})

test('authored native controls agree for dense arrays and loop completions', () => {
  const controls = [
    [
      'const a = [1, undefined]; const b = a; b[1] = 7; b[2] = 9; return a.length * 100 + a[1] * 10 + a[2];',
      () => { const a = [1, undefined]; const b = a; b[1] = 7; b[2] = 9; return a.length * 100 + a[1] * 10 + a[2] },
    ],
    [
      'let i = 0; const a = [i = 1, i = i + 2]; return a[0] * 100 + a[1] * 10 + i;',
      () => { let i = 0; const a = [i = 1, i = i + 2]; return a[0] * 100 + a[1] * 10 + i },
    ],
    [
      'let i = 0; let sum = 0; while (i < 6) { i = i + 1; if (i === 2) { continue; } if (i === 5) { break; } sum = sum + i; } return sum;',
      () => { let i = 0; let sum = 0; while (i < 6) { i = i + 1; if (i === 2) { continue } if (i === 5) { break } sum = sum + i } return sum },
    ],
    [
      'const a = []; let i = 0; while (i < 3) { let j = i; a[i] = () => { return j; }; i = i + 1; } return a[0]() * 100 + a[1]() * 10 + a[2]();',
      () => { const a = []; let i = 0; while (i < 3) { let j = i; a[i] = () => j; i = i + 1 } return a[0]() * 100 + a[1]() * 10 + a[2]() },
    ],
    [
      'let i = 0; let s = 0; while (i < 3) { i = i + 1; let j = 0; while (j < 4) { j = j + 1; try { if (j === 2) { continue; } if (j === 4) { break; } s = s + i * j; } catch (e) { return 90; } } } return s;',
      () => { let i = 0; let s = 0; while (i < 3) { i = i + 1; let j = 0; while (j < 4) { j = j + 1; try { if (j === 2) { continue } if (j === 4) { break } s = s + i * j } catch { return 90 } } } return s },
    ],
    [
      'try { while (true) { throw 8; } } catch (e) { return e; }',
      () => { try { while (true) { throw 8 } } catch (e) { return e } },
    ],
    ['while (true) { return 4; }', () => { while (true) { return 4 } }],
  ]
  for (const [source, native] of controls) assert.deepEqual(execute(source), { kind: 'return', value: native() })
})

test('holes, labels and escaped loop completions reject; limits escape catch', () => {
  for (const source of [
    'return [1,,2].length;', 'const a = []; a[2] = 9; return a[0];', 'const a = []; a.length = 9;',
    'break;', 'continue;', 'loop: while (true) { break loop; }',
    'while (true) { const f = () => { break; }; return 0; }',
    'try { while (true) { continue; } } catch (e) { return 9; }',
  ]) assert.throws(() => execute(source), /Outside portable values profile/, source)
  const plan = lowerValues('export function run() { return 4; }')
  plan.code.push(['continue'])
  assert.throws(() => runValues(plan), /Outside portable values profile/)
})

test('authored native controls agree for finally completion precedence', () => {
  const controls = [
    ['let n = 1; try { return n; } finally { n = 9; }',
      () => { let n = 1; try { return n } finally { n = 9 } }],
    ['try { throw 1; } finally { return 7; }', () => { try { throw 1 } finally { return 7 } }],
    ['try { try { return 1; } finally { throw 7; } } catch (e) { return e; }',
      () => { try { try { return 1 } finally { throw 7 } } catch (e) { return e } }],
    ['let n = 0; try { try { throw 1; } catch { n = 2; throw 5; } finally { n = n * 10; } } catch (e) { return n + e; }',
      () => { let n = 0; try { try { throw 1 } catch { n = 2; throw 5 } finally { n = n * 10 } } catch (e) { return n + e } }],
    ['let n = 0; let i = 0; while (i < 3) { i = i + 1; try { if (i === 1) { continue; } break; } finally { n = n + 3; } } return i * 10 + n;',
      () => { let n = 0; let i = 0; while (i < 3) { i = i + 1; try { if (i === 1) { continue } break } finally { n = n + 3 } } return i * 10 + n }],
    ['let i = 0; while (i < 3) { i = i + 1; try { break; } finally { continue; } } return i;',
      () => { let i = 0; while (i < 3) { i = i + 1; try { break } finally { continue } } return i }],
    ['let i = 0; while (i < 3) { i = i + 1; try { continue; } finally { break; } } return i;',
      () => { let i = 0; while (i < 3) { i = i + 1; try { continue } finally { break } } return i }],
    ['const a = { n: 1 }; const f = () => { try { return a; } finally { a.n = 9; } }; return f().n;',
      () => { const a = { n: 1 }; const f = () => { try { return a } finally { a.n = 9 } }; return f().n }],
    ['let e = 6; try { throw 8; } catch { e = e + 1; } finally { e = e * 2; } return e;',
      () => { let e = 6; try { throw 8 } catch { e = e + 1 } finally { e = e * 2 } return e }],
  ]
  for (const [source, native] of controls) assert.deepEqual(execute(source), { kind: 'return', value: native() })
})

test('uncatchable faults cannot be swallowed by abrupt finally', () => {
  for (const source of [
    'try { while (true) {} } finally { return 7; }',
    'try { return {} + 1; } catch { return 7; } finally { return 8; }',
    'try { return 1; } finally { break; }',
  ]) assert.throws(() => execute(source), /Outside portable values profile/)
  const plan = lowerValues('export function run(){ try { return 1; } finally { return 7; } }')
  plan.code[0][4].push(['bad'])
  assert.throws(() => runValues(plan), /Outside portable values profile/)
})

test('module-derived input yields independent function result and ordered observations', () => {
  const fixtureModule = { count: 7 }
  const plan = JSON.parse(JSON.stringify(lowerValues(
    'export function run(input) { observe(input); let n = input + 1; observe(n); return n * 2; }',
    { functionPort: true },
  )))
  const observations = []
  const native = (input) => { observations.push(input); const n = input + 1; observations.push(n); return n * 2 }
  const result = { kind: 'return', value: native(fixtureModule.count) }
  assert.deepEqual(runValuesFunction(plan, fixtureModule.count), { result, observations })
  assert.deepEqual(runValuesFunction(plan, 1), { result: { kind: 'return', value: 4 }, observations: [1, 2] })
  assert.throws(() => runValues(plan), /Outside/)
  assert.throws(() => runValuesFunction(plan, fixtureModule), /Outside/)
})

test('function effects are closed, bounded, and validated before execution', () => {
  const lower = (src) => lowerValues('export function run(input) {' + src + '}', { functionPort: true })
  for (const src of [
    'observe?.(input); return input;',
    'let observe = input; return input;',
    'return observe(input);',
    'observe(input); return input; import("https://example.test");',
  ]) assert.throws(() => lower(src), /Outside/)
  assert.deepEqual(runValuesFunction(lower('return fetch(input);'), 'external'),
    { result: { kind: 'ReferenceError', value: undefined }, observations: [] })
  assert.throws(() => runValuesFunction(lower('observe(0 / 0); return input;'), 1), /Outside/)
  assert.throws(() => runValuesFunction(lower('let n = 0; while (n < 33) { observe(n); n = n + 1; } return n;'), 1), /Outside/)
  assert.deepEqual(runValuesFunction(lower('observe(input); throw 4;'), false),
    { result: { kind: 'throw', value: 4 }, observations: [false] })
})

test('typeof keeps unresolvable references distinct from lexical TDZ without reading ambient globals',()=>{
 const unresolved='portablemiss'
 assert.equal(Object.hasOwn(globalThis,unresolved),false)
 const nativeTypeof=()=>typeof portablemiss
 const nativeRead=()=>{try{return portablemiss}catch(error){return error.name}}
 const nativeTdz=()=>{
  let n=3
  try{{let m=typeof (n);let n=4;return m}}catch(error){return error.name+':'+n}
 }
 assert.deepEqual(execute('return typeof portablemiss;'),{kind:'return',value:nativeTypeof()})
 assert.deepEqual(execute('try{return portablemiss;}catch(e){return "ReferenceError";}'),{kind:'return',value:nativeRead()})
 assert.deepEqual(execute('let n=3;try{{let m=typeof (n);let n=4;return m;}}catch(e){return "ReferenceError:"+n;}'),
   {kind:'return',value:nativeTdz()})
 assert.deepEqual(execute('let n=null;return typeof n;'),{kind:'return',value:'object'})
 assert.deepEqual(execute('const f=()=>{return 1;};return typeof f;'),{kind:'return',value:'function'})
 assert.deepEqual(execute('return typeof undefined;'),{kind:'return',value:'undefined'})
 assert.throws(()=>execute('return typeof console;'),/Outside/)
 assert.throws(()=>execute('return typeof run;'),/Outside/)
 assert.throws(()=>execute('return typeof console.log;'),/Outside/)
})
