# Bounded TypeScript frontend

Pin TypeScript 5.9.3 for this experiment. A virtual host type-checks a bounded,
closed graph (entry, state, optional type companion) against its bundled
standard declarations. No user tsconfig, external resolver, user code evaluation,
or custom transformers. Strict checking uses `erasableSyntaxOnly` and
`verbatimModuleSyntax`; suppression and reference directives are unsupported.

The frontend emits JavaScript, then hands it to the unchanged portable ESM
lowerer. Declaration-only dependencies disappear only when TypeScript emission
really erases them and the companion emits nothing except an empty export.
For example, `import {type T}` can preserve a module edge even though its
specifier is erased; do not remove that edge to make an unsupported program pass.
Value-level imports and execution semantics remain the responsibility of the
runtime profile. Type inference/diagnostic behavior is inherited from the
pinned TS compiler, not independently proved.

Run with the paired primitives fixture and TypeScript dependency documented
in [ESM-PARITY.md](ESM-PARITY.md):

```sh
INLINE_PROGRAM_FIXTURE_ROOT=/path/to/primitives/experiments/inline-program \
  bun test experiments/durable-follow-up/typescript-frontend.test.mjs
```

Malformed source is rejected at the syntax stage before semantic type checking.

Verified: explicit type-only imports/re-exports, type annotations and ambient
declaration erasure, plus independent ordered reference and in-process Cap’n
Web outcomes. Type mismatch, missing type exports and runtime-emitting enum
declarations fail at checking; otherwise valid JavaScript outside the small
runtime profile fails separately. This does not establish support for arbitrary
TypeScript modules, all erasable syntax, or proof of the lowering pipeline.

## Source and emitted module edges

`checkAndEraseTypeScriptFixture` returns the checked emitted JavaScript, plus
separate `sourceEdges` and `emittedEdges` reports. The first records static
import/export syntax and virtual source resolution; for example an authored
`./state.js` specifier can resolve to virtual `./state.ts` during checking.
The second records the reachable static graph after verbatim TS emission, using
the actual emitted `.js` names. These are syntax reports, not independent
proof of type resolution, dynamic imports, or ESM evaluation.

- Explicit `import type` and `export type *` vanish. A mixed import retains its
  value imports and removes the marked type specifiers.
- A value import of a type alias is rejected by the pinned checker.
- An all-inline-type import can emit `import {} from "./types.js"`. This still
  requests module evaluation and remains an effect-only edge. Even the inert
  companion is retained if reachable. Both closed execution profiles correctly
  leave this unsupported until they can preserve the edge.
- The richer graph worker's `compileStaticGraph(sources, entry)` at `0fdb9e8`
  can eventually consume the emitted `.js` source map directly, but presently
  accepts nonempty named imports and top-level statements, not effect-only imports
  or the setter/entry function profile. Extend its versioned contract to keep
  ordered dependency edges separate from imported names before connecting it.

### Pinned linker profile overlap

`typescript-static-linker.test.mjs` materializes the sibling implementation
from commit `0fdb9e83f577b1b4b5798150ef252cc93f0996b9` in the same repository;
it needs that commit object locally, not the sibling worktree. It feeds the
emitted source map unchanged to `compileStaticGraph`, at a bounded intersection:
top-level typed declarations, a named import, and typed ambient observations.
Reference expectations, the sibling local runner, and one in-process Cap’n Web
run agree on a fixed ordered observation trace after serialized artifact
handoff. A preserved empty import edge is explicitly rejected by the pinned
linker; it is never rewritten or omitted for compatibility.

This is integration conformance of one fixture, not proof that either module
profile implements all JavaScript imports or that frontend typing is sound.
