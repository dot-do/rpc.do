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
| TS strict erasable vs explicit whole-program emit | Strict TS1294 on non-erasable declarations; opt-in emits local const enums as literals | No custom transformers. Ordinary enums and value namespaces emit executable JS; fresh evidence still rejects the ordinary-enum emitted artifact in the pinned linker. |
| Imported const enum with a surviving value import | Whole-program TS inlines the cross-module auto-incremented member; unchanged emitted `.mjs` graph passes pinned `929d8174` local and in-process Cap’n Web | Mixed edge still evaluates the dependency and reads its live value. Fully erasing the only runtime import fails emit policy; missing member fails TS2339. |
| TS annotations for generators, await, class fields, private slots, and `super` | Checker strips annotations and native syntax survives; dedicated portable fixture profiles execute pinned examples | The separate generator/class runners are not general compositions with the canonical linked-module path; diagnostic failures and language throws remain distinct. |
| TS declarations for resizable buffers | Explicit checker-only opt-in to TS 5.9.3 `lib.es2024.arraybuffer.d.ts`; no change to ES2022 emission; bounded resize fixture at `25b17a5` | The bundled declaration may allow an API (e.g. transfer) that the runner still refuses; no run-time API is granted by declarations. |
| Bounded typed callable exports | Unchanged emitted `.mts` graph through source-manifest verification and canonical linked runtime; Boolean/null `87775ce8`, strings `9c4af1e6`, undefined `ff285011`, BigInt `500b9133` | Initialized undefined is distinct from absent and TDZ; exact decimal BigInt tags cross in-process Cap’n Web. String export still rejects malformed or over-limit UTF-16; this does not cover arbitrary callables. |

## Next integration seam

Ordinary enum emit is not erasure: TypeScript creates a mutable export, invokes
a module-initialization IIFE, and writes both numeric value and reverse name.
The fixture lowerer does not yet admit that unchanged graph. Namespace merging
also remains unverified; do not infer support from const-enum inlining or
from standalone object mutation tests. A useful next runtime milestone is
ordinary module initialization combining an owned record, ordered property
updates and a passable lexical function call, then running the normal
TypeScript-emitted numeric enum through that general path. An enum-specific
recognizer or hand-written JS rewrite would not establish this seam.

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
