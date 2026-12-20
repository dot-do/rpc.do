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

Verified: explicit type-only imports/re-exports, type annotations and ambient
declaration erasure, plus independent ordered reference and in-process Cap’n
Web outcomes. Type mismatch, missing type exports and runtime-emitting enum
declarations fail at checking; otherwise valid JavaScript outside the small
runtime profile fails separately. This does not establish support for arbitrary
TypeScript modules, all erasable syntax, or proof of the lowering pipeline.
