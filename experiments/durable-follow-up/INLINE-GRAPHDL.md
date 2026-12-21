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

## Cross-repo typed Program cut

With `ORDINARY_PROGRAM_CUT_ROOT` pointing to
`experiments/inline-program` from primitives local commit
`334474c3a0f793a3deec08b073a684606a07460b`, run
`bun test experiments/durable-follow-up/ordinary-program-cut-adapter.test.mjs`
using the same `INLINE_PROGRAM_YAML`. This is a local paired fixture.
The original pinned Plan/1 vectors (primitives `c95dff31`, rpc.do compiler
and `runPlan` unchanged from `571b9d1`) already admitted the same 389-byte
serialized artifact across references and selected-effect histories. They
did not furnish a reusable typed linked-expression contract.

The new 891-byte specimen carries the exact existing GraphDL-originating
linked envelope with one typed Number result, bounded observation menu,
no external dependencies, and fixed limits. The authoring bridge
independently certifies the linked payload before the translator packages
it; the certificate stays out of the Program. The independent primitives
reference and rpc.do adapter consume the same bytes. The adapter performs
existing linked admission and runs the existing linked stepper, returning
the typed semantic result and observation sequence. Its local test uses
the existing in-process `run` batch and checks the received Uint8Array
byte for byte. A second authored literal produces a different outcome
through both readers, rather than a hardcoded reproduction of the first.

The transport-neutral artifact/profile and independent semantics live on
the Program/spec side for this experiment. The rpc.do adapter owns local
compatibility negotiation and submission, not source translation proofs,
definition identity, installation, registration, an authorization grant,
or execution receipts. No new wire command, provider call, billing,
durability, general linked-IR conformance, or production deployment is
asserted.

### Protected throw and cleanup cut

Primitives local `40f43107af55164c326368862309f96e60da24c7` adds a
separate `portable-program/closed-linked-ordinary-abrupt/1` reader for
one existing typed protected numeric throw with a cleanup return.
`deriveInlineAbruptDiagnostic` is opt-in and uses the existing independent
abrupt certificate. The original pure authoring diagnostic and
`closed-linked-ordinary/1` Program bytes are unchanged. Both Programs keep
the same public contract: Number result, one ordered observation, and no
external capabilities. Only local verification compares the extra
runtime events. The observation/output menu therefore does not include
throw reason, protected frame, or cleanup event. The RPC `run` fixture
returns the public shape and does not return inspection data.

Both authored YAML bodies return `12` and emit `7`; one enters cleanup with
throws `12,15`, the other with `22,25`. The primitives interpreter evaluates
the actual protected operand; rpc.do inspects the existing linked stepper
events instead of inferring them from the eventual return. Ordered local
scope initialization, pending throw, lazy cleanup result, and caller
observation/publication agree on identical bytes. The original capability
is not silently widened; changing a cleanup operation or exposing a
protected event through the menu rejects before execution.

### Intrinsic TLA cut

The paired primitives local pin `ec9a1d32a5d93b807b88617d8c2befbac5fb1274`
adds `portable-program/closed-linked-intrinsic-tla/1` for one bounded literal
intrinsic fulfillment or rejection. It carries the unchanged
`portable-linked-module-intrinsic-bind-scc/1` payload in a four-module
closed-pair/independent-sibling shape. The fixture starts from **direct
authored ESM**, because the narrow original GraphDL extraction bridge
admits one callable body, not a static TLA module graph. The Program carries
neither source evidence nor any dynamic fixture-reply authority.

Both runtimes independently expose three local diagnostic steps:
start with a pending owned intrinsic resume and uninitialized live cell;
resume with the cell initialized only on fulfillment and the dependent
still gated; and settlement with either a released reference and public
Number result, or a Number rejection without publication. The rpc.do
adapter projects the actual checked queue, program position, initialization
and observation signals. Projected reference events identify the read
operand from the admitted IR and compare its value to the observed signal
and prior initialization; they are not a new runtime event command.
Opening/enqueue/resume/settlement and cell diagnostics remain local,
while the existing fixture `run` returns only status, scalar
result/rejection and ordered Number observations. Local Cap’n Web compares
the exact received bytes. Native authored controls observe the same public
order without supplying a callback to either interpreter.

Set `ORDINARY_PROGRAM_CUT_ROOT` to the matching primitives
`experiments/inline-program` directory and run
`bun test experiments/durable-follow-up/intrinsic-tla-program-cut-adapter.test.mjs`.
No general module cycles, arbitrary promises, external effects or
durable recovery are covered.

### Retained private owned receiver and array cut

Primitives local `40c96b470c5357c9e52fbc3967d46906da1c99c8` independently
interprets `portable-program/closed-linked-owned-resume/1`, an exact
restricted shape of the existing linked owned-class/array composition v5
payload. The direct TypeScript 5.9.3 fixture uses one lexical class receiver,
an empty array and a sparse one-slot array allocated before one intrinsic
await. The actual receiver is mutated only on fulfillment. Both later
member calls resolve the same allocation, and spreading uses the retained
array cells. The arrays are not mutated, and spread creates a fresh private
cursor: this evidence does not claim cursor survival across suspension.
The failed branch preserves the pre-await receiver state and observes only
the prefix. A separately tracked settlement gates the one public scalar port.

The reference shares bounded inert capsule operations, but has its own
private frame, owned Maps, array slots and narrow typed evaluator. The RPC
adapter projects actual allocated receiver and observed member-reference
IDs to local diagnostic ordinals. Array continuity is checked by one
pre-await allocation per immutable lexical binding and later spread of the
same binding, not by claiming a target-exposed cursor identity. No opaque
handle is returned; the RPC batch compares received bytes, and publishes
only Number result/rejection and Number observations. This is a v5 subset,
not general JavaScript classes, arrays, or ESM, and has no host callbacks,
receipt authority, registration or additional transport commands.
Use `ORDINARY_PROGRAM_CUT_ROOT` as above, then run
`bun test experiments/durable-follow-up/owned-resume-program-cut-adapter.test.mjs`.

The paired primitives reader local `638334c3331408bcab613a46ed0f915c5da5adf6`
adds a second narrow owned frame profile for unchanged v6 linked bytes.
It reuses v5's bounded arithmetic, class receiver, private sparse arrays,
actual-versus-formal spread inputs, and phase reducer. The existing v6
TypeScript fixture's two sites are verified at PCs 5 and 8 with occurrences
1 and 2. Both readers retain the same receiver and original sparse-array
allocation; no iterator cursor is persisted. Site-one rejection leaves
the field at 7 and only the initial observation; site-two rejection leaves
the first mutation at 2 and the intermediate observation, but neither can
publish. Assembly and aggregate instruction/job fuel are checked separate
from local suspension state. The existing fixture `run` still returns only
typed scalar outcome and Number observations, not the private snapshots.
