# ECMAScript parity: next research milestone

Baseline: [ECMA-262 17th edition, ECMAScript 2026](https://262.ecma-international.org/17.0/),
specifically Source Text Module Records, Link/Evaluate, ResolveExport, and
Module Environment Records' GetBindingValue/CreateImportBinding.
[Test262 revision bc82ccc](https://github.com/tc39/test262/commit/bc82ccc) is
a pinned reference for future reviewed harness work, not a conformance run
for either spike. Only hand-authored inert fixtures are parsed here.

## What exists

- Prior Program subset: local bind/set, conditional return, while, return,
  not/short-circuit, comparison, field reads, string literals, and a fixed
  allowlist of batched host calls. Instructions, continuation state and
  return results are not JavaScript values with full ECMAScript semantics.
  Historical experimental durable owners are not evidence of ESM parity.
- New portable profile: two static in-memory modules; one exported mutable
  integer and one exported setter; explicit named imports and aliases;
  entry's fixed export; bounded literal writes and reads in order. No imports
  are dynamically loaded. Imported bindings resolve to the shared cell, not
  to a copied value. The lowerer is deliberately a shape-checked AST matcher,
  not a general ESM linker. The RPC adapter sends the plan to an in-process
  endpoint and validates the entire closed profile before observation.
- Cap'n Web transports the versioned artifact via an endpoint's run
  capability; it does not define JavaScript instruction semantics.
  Keep a portable abstract machine above RPC. Adding wire representations
  of every JS construct would couple language versioning, execution policy,
  and interoperability to one transport.

## Proof obligation

For every accepted source pair S and its lowering L(S), if ordinary module
linking resolves both aliases to the unique corresponding exports and the
observer is deterministic, total and has only the specified trace effect,
then executing the source model's run after initialization and interpreting
L(S) produce the same ordered observation trace and final integer cell.
No host effect occurs before run. Prove by an induction over the accepted
statement list with invariant: source export environment cell and target
cell agree, and the trace prefixes agree. Read uses the imported binding
indirectly; write calls the setter whose sole statement updates that cell;
both leave the module graph unchanged. Separately prove that AST recognition
and lowering admit exactly the modeled source constructs, or have a small
independent checker validate each translation witness. An unchecked parser,
host implementation, validator or runner remains a trusted assumption.
No Lean toolchain was found; no machine-checked proof is claimed. The
exhaustive finite test covers 1–6 steps over the fixture alphabet only.

## Next independently verifiable milestones

1. General static linking: per-module environments and read-only alias cells;
   resolution failures, re-exports/ambiguity and live bindings; then cyclic
   linking with instantiation/evaluation separation and temporal dead zones.
2. Abrupt completion, evaluation order and mutable closures: model lexical
   environments and call/try/finally frames first; resume across nested frames
   using a serializable machine state. Add object identity/aliasing and
   BigInt/Number, coercion and exception cases as separate semantics work.
3. Promises and microtasks: deterministic job queue and explicit scheduling
   policy; promise resolution, async suspension, top-level await and module
   dependency scheduling. Record time/host outcomes rather than infer them.
4. Dynamic import is an explicitly modeled host resolver boundary. Pin module
   identity/version; enforce authority and budgets; distinguish language
   eval/reflection semantics from access to host I/O. Never delegate arbitrary
   imported source to native eval as a substitute for translation proof.
5. Differential testing with carefully selected and reviewed Test262 cases,
   then translation validation/verified lowering for a defined subset. Max
   steps/memory/queues bound live execution; a cap is an explicit execution
   outcome, not pretending all ECMAScript programs terminate. Browser/Node/
   cloud host APIs are a separate conformance and authority layer.

Run with the paired checkout described in [INLINE-GRAPHDL.md](INLINE-GRAPHDL.md):
```sh
INLINE_PROGRAM_FIXTURE_ROOT=/path/to/primitives/experiments/inline-program \
bun test experiments/durable-follow-up/esm.test.mjs
```
