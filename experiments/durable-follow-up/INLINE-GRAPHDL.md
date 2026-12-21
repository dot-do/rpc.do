# Inline GraphDL boundary experiment

This extends the restricted TypeScript AST frontend in `plan.mjs` to lower a
terminal `if/else` with one return in each arm to existing instructions. It
neither evaluates source code nor adds a wire opcode. The test uses a separate
`run` capability over existing Cap'n Web batches, not a shipped protocol
extension. Network traffic is simulated in-process; no live APIs are invoked.

Use the paired primitives review worktree and installed Bun 1.3+, TypeScript,
Cap'n Web 0.12, and YAML 2.8:

```sh
INLINE_PROGRAM_FIXTURE_ROOT=/path/to/primitives/experiments/inline-program \
INLINE_PROGRAM_YAML=/path/to/yaml/dist/index.js \
bun test experiments/durable-follow-up/inline-graphdl.test.mjs
```

The standalone reference has no transport dependency. The receiver's
closed-profile admission test is not a reusable verifier or security proof.

## Ordinary certificate authoring bridge

`inline-graphdl-certificate.mjs` is a local diagnostic adapter, not a
replacement for the branch/RPC fixture. It uses the same YAML 2.8 parser
and the original primitives `readSource` at `c95dff31`. The latter's
`Function.name: choose` and `implementation.language: typescript` selector
is retained. Instead of translating the legacy effectful async function
into the pure IR, the adapter admits a different, single `const choose`
declaration whose code is in the existing pure certificate's JavaScript
subset of TypeScript. It adds one fixed local caller harness, validates
the exact linked entry scope, definitions and caller instructions, and
uses the independent pure certificate on the actual emitted callable.
The verifier does not compile a comparison artifact or run the code.

**Text identity.** The caller supplies YAML text; the parser decodes the
scalar according to YAML semantics. This document's literal block strips
YAML indentation, normalizes physical CRLF to LF, and retains a single
final LF with `|`. The adapter attests exact equality of the resulting
JavaScript string (or its UTF-8 bytes for this authored fixture), with no
additional trim, reprint or newline conversion. It appends a fixed suffix
at an explicit boundary. Thus different raw YAML text may map to the same
diagnostic. `|-` removes the last LF and requires a fresh normalized body
even if the linked IR remains byte-identical. No MDXLD frontend or source
provenance is claimed.

Use the environment variables above to run
`bun test experiments/durable-follow-up/inline-graphdl-certificate.test.mjs`.
A local checkout containing the exact primitives commit can materialize
its fixture with `git archive c95dff31 experiments/inline-program`, without
changing a checkout. The test compares with the independent authored
`inline-ordinary-fixtures/entry.mjs` fixture and *separately* exercises the
same admitted envelope in the local linked reference runner. Scope excludes
external calls, arbitrary TypeScript, arbitrary linked graphs, signatures,
new admission authority, and any protocol or package ownership decision.
