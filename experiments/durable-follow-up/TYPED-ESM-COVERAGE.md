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
| TS strict erasable vs explicit full emit | TS1294 at strict checker for non-erasable features; pinned opt-in emits local const enum literal | Ordinary enums and value namespaces emit executable JS that remains unsupported by the portable profile. |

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
