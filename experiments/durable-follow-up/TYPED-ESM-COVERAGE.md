# Source compatibility and conformance route

Targets are [ECMA-262, 17th edition](https://262.ecma-international.org/17.0/#sec-modules)
for JavaScript modules, and **TypeScript 5.9.3** for the source frontend.
These are fixture conformance results, not general language coverage or proof.
TypeScript is a separate source language; its checker and emitter are not
specified by ECMA-262. Compiler flags are pinned in `portable-ts.mjs`.

| Source feature | Phase/result in the current fixtures | Semantic boundary |
| --- | --- | --- |
| TS `import type`, `export type`, `export type *` | Checked, erased; accepted bounded plan | Checker edge only. Missing type names/modules fail TS2305/TS2307. |
| TS `import("./types.js").Count` | Checked, erased; admitted identical plan | AST reports a type query; it is not ECMA-262 ImportCall. |
| TS conditional type | Checked, erased; admitted identical plan | A wrong selected type fails TS2322. A valid JS conditional initializer survives emit and is rejected by the numeric portable profile, not the checker. |
| Ordinary import of type-only symbol | Default checking rejects TS1484 | No hidden value import. Whole-program emit separately rejects undeclared edge loss. |
| Mixed imports and emitted empty imports | Values survive; empty emitted import preserves dependency | Old closed profile rejects effect-only edges; pinned `929d8174` source-request profile accepts its bounded fixture. |
| JS named static imports, mutable bindings, re-exports | Checked emitted graph, then modeled in pinned linker profiles | Source report is not a linker. Pin artifact format and selected profile. |
| JS top-level await | Emitted unchanged; modeled only in pinned bounded async profiles | Rejection preserves pre-await observations and suppresses dependent evaluation. |
| JS literal dynamic import | Default refuses; explicit fixture profile preserves the emitted request | A missing checker resolution fails TS2307; approved declaration-only absence can report runtime ModuleNotFound. Computed, external, and general runtime resolution unsupported. |
| TS strict erasable vs explicit whole-program emit | Strict TS1294 on non-erasable declarations; opt-in emits local const enums as literals | No custom transformers. Ordinary enums and value namespaces emit executable JS; old scalar linker rejects them even though TypeScript emits them. |
| Imported const enum with a surviving value import | Whole-program TS inlines the cross-module auto-incremented member; unchanged emitted `.mjs` graph passes pinned `929d8174` local and in-process Cap’n Web | Mixed edge still evaluates the dependency and reads its live value. Fully erasing the only runtime import fails emit policy; missing member fails TS2339. |
| Imported ordinary numeric enum | Whole-program TS 5.9.3 emits native ES2022 .mts → .mjs bytes, verified byte-for-byte against `b8bea54`; same bytes run through owned-record linker, replay, and in-process Cap’n Web | Numeric auto-increment and reverse name writes observed in order, including an added third member. Older scalar profile still rejects; TypeScript-valid `Number("8")` initialization is outside the owned lexical record profile. |
| TS annotations for generators, await, class fields, private slots, and `super` | Checker strips annotations and native syntax survives; dedicated portable fixture profiles execute pinned examples | The separate generator/class runners are not general compositions with the canonical linked-module path; diagnostic failures and language throws remain distinct. |
| TS declarations for resizable buffers | Explicit checker-only opt-in to TS 5.9.3 `lib.es2024.arraybuffer.d.ts`; no change to ES2022 emission; bounded resize fixture at `25b17a5` | The bundled declaration may allow an API (e.g. transfer) that the runner still refuses; no run-time API is granted by declarations. |
| Bounded typed callable exports | Unchanged emitted `.mts` graph through source-manifest verification and canonical linked runtime; Boolean/null `87775ce8`, strings `9c4af1e6`, undefined `ff285011`, BigInt `500b9133` | Initialized undefined is distinct from absent and TDZ; exact decimal BigInt tags cross in-process Cap’n Web. String export still rejects malformed or over-limit UTF-16; this does not cover arbitrary callables. |

## Next integration seam

Ordinary enum emit is not erasure: TypeScript creates a mutable export, invokes
a module-initialization IIFE, and writes both numeric value and reverse name.
The owned lexical record profile at `b8bea54` admits this bounded pattern
through scoped record IR, not an enum-specific rewrite. The replay starts with
an initialized undefined `var` export, publishes the record during evaluation,
and exposes scalar projections without exposing the record itself.

Namespace merging and general enum initialization remain unverified. If a
computed initializer is the next target, first support a separately admitted
local scalar expression inside the lexical record graph, then test the
unchanged TypeScript-emitted fixture. Do not infer that arbitrary calls,
ambient objects, record escape, or module cycles compose with the profile.

## Adding evidence safely

Use [Test262's interpretation metadata at bc82ccc](https://github.com/tc39/test262/blob/bc82ccc/INTERPRETING.md)
as a reading reference for feature flags, module execution, and the distinction
between parse, resolution and runtime negatives. Do not execute the corpus in
this experiment. Hand-author a small local witness and state which existing
profile should admit it. A TypeScript check failure is not an ECMAScript early
error; a portable profile refusal is not evidence that the emitted JavaScript
is invalid. Record emitted source, resolved edges, expected ordered outcomes
and exact artifact revision before comparing with the controlled runner.
Advance a row only when the corresponding phase passed; tests cannot replace a
translation or behavioral proof. Host package/URL resolution and unbounded
execution are excluded.

### Composition gate: modules `f2f97329a50f38c0e2e01e835eaa673a09443bcc`

Actual TS 5.9.3 checked whole-program `.mts` emit equals the pinned `.mjs`
fixtures byte for byte. Two independent graph profiles reach both the linked
reference dispatch and Cap’n Web batch shim:

- `ownedRecords: 'class'` initializes two separate receivers (observes 10 and
  14; exports 16); a typed string passed to the numeric constructor fails
  TS2345 before runtime admission.
- `ownedRecords: 'array-spread-defaults'` exports 18 for either explicit
  undefined or a sparse first slot, 15 for no arguments, and 2 for explicit
  zeroes. Arguments length and dependent default evaluation both matter.

The checked mixed graph imports the class module into the spread/default entry;
the class profile reports “Expected bounded ordinary declaration,” the array
profile reports “Unsupported owned record module statement,” and the queued
async profile reports “Unsupported syntax.” Adding a genuine preserved top-level
await to the array-only graph likewise fails both available profiles. Selecting
owned records and async DAG together is explicitly disallowed before linking.
This fails at **runtime source admission**, not TS syntax, checking, emitter,
wire encoding, or proof. It does not establish private fields plus arrays plus
TLA as a composed feature. Prior standalone evidence still holds; the next
useful seam is shared admission of owned declarations/argument patterns and
queued module events into one linked plan, before adding more isolated typed
fixtures. Keep checker-only declarations out of the runtime authority model.
