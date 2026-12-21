# Bounded TypeScript frontend

Pin TypeScript 5.9.3 for this experiment. A virtual host type-checks a bounded,
closed graph (entry, state, optional type companion) against its bundled
standard declarations. No user tsconfig, external resolver, user code evaluation,
or custom transformers. Strict checking uses `erasableSyntaxOnly` and
`verbatimModuleSyntax`; suppression and reference directives are unsupported.

The frontend emits JavaScript, then hands it to the unchanged portable ESM
lowerer. Declaration-only edges disappear when TypeScript emission erases them.
An otherwise-effectful module is omitted from the runtime bundle if no
emitted runtime edge reaches it.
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

### Explicit whole-program TypeScript emit

Strict erasable mode is still the default. An explicit `emitProfile:
'ts-5.9.3-program-emit/1'` uses TypeScript 5.9.3 whole-program emit (ES2022,
ESNext modules, Bundler resolution, no emit on errors, no custom transformers).
It disables `erasableSyntaxOnly`, `isolatedModules`, `verbatimModuleSyntax`,
and `preserveConstEnums`. These choices are pinned rather than accepted from
user config. Output is captured in memory by the same virtual host.
A local `const enum` literal member is inlined by TypeScript itself, and the
resulting portable plan has the same ordered reference and Cap’n Web trace.
A separately pinned cross-module fixture inlines an exported const enum member
while retaining a mixed import of a live value and its dependency’s effects.
Ordinary enums and value namespaces still emit runtime code; the older scalar
profiles reject it without evaluating that JavaScript. The opt-in owned-record
linker at `b8bea54` accepts the unchanged emitted numeric enum fixture:
module linking, scoped IIFE record writes including reverse entries, scalar
reads, and replay agree with the native control. That does not admit a checked
computed initializer that calls `Number`, arbitrary namespace merging, or
record escape. The default strict TS checker still refuses ordinary enums.

Because whole-program emit can elide dependencies, an additional closed-graph
policy compares ordered authored versus emitted static import/export requests
excluding explicit type declarations. Silent elision (such as a value import
used only in type position) fails at emit policy. An explicit side-effect
import still survives, and portable linking rejects it where unsupported.
This check isn't a proof of TypeScript emit or a model of dynamic imports.

### Runtime-profile diagnostic locations

Both emit profiles pin `sourceMap: true` and `inlineSources: true`. The bounded
ESM lowerer can attach an emitted syntax token start to an unsupported
construct; the frontend consults the matching, locally produced TS v3
sidecar. Diagnostics use 1-based UTF-16 line/column. Report an original
token only with one exact generated-column segment, the expected embedded
source, and the same scanner token kind and text at both positions. No
nearest-segment guesses or claim about the entire expression's span. Malformed
or duplicate mappings, generated tokens with no matching authored token, and
graph-level errors lacking a token return no authored location. The TS 5.9.3
decoder is version-locked to the emit implementation; this is provenance
bookkeeping for trusted local compiler output, not a proof or verification
of arbitrary external source maps.

Sidecars include full authored source and are for local diagnostics only.
They are not copied into a portable Program or sent over RPC. A future
exported diagnostic service should bind source, emitted bytes and map to
the compiler artifact revision rather than accepting a caller-supplied map.

### Explicit ESM suffixes

The virtual host admits the same bounded graph in two forms: `.ts` consumed
by relative `.js` specifiers, or `.mts` consumed by relative `.mjs` specifiers.
The output suffix and relative specifiers are preserved; source maps map
`.mjs` tokens back to `.mts`. Mixing variants or trying to resolve an
unlisted suffix fails; authored `.cts`/`.cjs` modules are explicitly outside
the ESM profile. This is not Node package-type resolution or CommonJS
interoperability: no external package.json or package dependencies are read.
Both emit modes keep the ESM import and export syntax of the accepted graph.

The closed live-binding lowerer accepts `.mjs` without source or artifact
rewriting. The pinned sibling graph linker at `0fdb9e8` admits only `.js`
URLs; the integration test passes unchanged `.mjs` output to it and confirms
rejection, not fallback or suffix rewriting. The unchanged `.js` path remains
fully linked and transported.

### Hermetic resolution and semantic inputs

Both profiles select bundled ES2022 declarations explicitly, without DOM,
ambient @types discovery, or package replacements. The host has no default
directory, package, URL or wildcard module resolver. Exact admitted relative
specifiers map to supplied virtual source entries; all other module requests
return unresolved. Source triple-slash path/lib/types requests are rejected
before checking. Only the pinned TypeScript installation can supply its nested
standard declaration files. Frontend metadata separates the observed bundled
declaration reads and checked virtual source files from the reachable emitted
JavaScript; none of those checker-only inputs is part of the portable plan.
This is an executable boundary check of this virtual host, not a sandbox claim
for TypeScript in general.

A constrained generic setter erases to exactly the original Program.
A separately typed-valid union narrowing retains its default parameter and
runtime guard in emitted JavaScript; the portable profile explicitly rejects
them instead of treating type narrowing as runtime erasure.

### Assertions, constraints, and newer linker integration

In the tested TS 5.9.3 profiles, a literal initializer written as
`1 satisfies Count`, `1 as Count`, or `1 as const` emits the same JavaScript
initializer and identical portable plan. `1 satisfies string` fails checking.
A double assertion can pass checking while the emitted value is still the
string `"1"`; the portable numeric profile refuses it at the original token.
No numeric conversion is done by the assertion or the lowerer.

An explicitly re-exported type disappears; an unmarked re-export of an
imported type fails strict checking. An actual value re-export remains a
runtime request. Although the closed live-binding profile refuses that extra
declaration, the independently pinned sibling linker at `929d8174` accepts it
in its synchronous explicit-source-requests profile. A typed `.mts` fixture
therefore hands off unchanged `.mjs` output preserving a retained empty
import of its type companion and a value re-export. Both local runner and
one Cap’n Web batch reproduce the expected ordered trace. The older pinned
linker's rejection remains a regression checkpoint; nothing rewrites URLs or
elides runtime requests for compatibility.

### Typed top-level await handoff

The pinned `a9bc6dd` sibling async namespace profile also accepts the
unchanged emitted JavaScript of a two-module typed fixture. It preserves
`await pause(1)` or `await pause(0)`; the ambient declarations of
`pause(flag: 0 | 1): Promise<void>` and `observe` inform the TypeScript
checker only, and are erased. They do not grant runtime permission or inject
helpers: the pinned fixture runner already models those literal host
operations. The selected profile determines their bounded authority.

On success, the state module observes its mutable cell before and after the
await (1, then 8); the dependent entry observes the default snapshot (1)
and live namespace export (8), in that order. On rejection, only the
pre-await state observation runs. Both artifacts match the pinned local
runner and a shared in-process Cap’n Web batch. A mistyped pause flag fails
type checking; a synchronous linker rejects the actual emitted await.
No emitted source is executed by a native JavaScript engine.

### Literal dynamic requests and checker-only absence

Opt in to `typed-entry-literal-imports/1` to package the existing state
module behind an awaited literal entry-level dynamic import, without adding a
static edge or evaluating it. The emitter preserves both `await import(...)`
and namespace property/identity expressions. A separate dynamic request
manifest records whether the bytes are bundled. Computed specifiers,
external targets and other dynamic shapes are outside this profile; the
default refuses a dynamic request instead of silently omitting its module.

An import of the named missing fixture without declarations fails type
checking (TS2307). Supplying only the approved `missing.d.mts` contract lets
the checker resolve its type, not its runtime implementation. The declaration
has no emitted module and cannot authorize a static value/effect dependency.
The pinned `898f870` dynamic linker therefore reports `ModuleNotFound` at
runtime after the first observation, leaving the later import untouched.
The successful fixture establishes deferred evaluation, the live value, and
the same namespace object on a second import. Both serialized artifacts match
the pinned local interpreter and one simulated Cap’n Web batch. No arbitrary
specifier lookup, external load, or native evaluation of emitted source.

### Convergence input

`typed-linked-fixture.json` is the pinned `{ entry, javascript }` input
for independent linked-module envelope work. Its source is
`typed-linked-fixture-source.mjs`; the test requires byte-for-byte
reproduction under the strict TypeScript 5.9.3 profile. It retains a
mutable exported `count`, one module await, its mutation, two reads
of the same live alias, and a separate sibling that runs while the
dependency is suspended. No TS-specific behavior is added to the runtime.
The canonical baseline is linker `a9bc6dd` with
`{asyncDag: 'queued', namespaces: true}`. Expected raw trace:
`state:1, sibling:3, state:8, entry:8, entry:8, entry:3`.
Local and in-process Cap’n Web baseline agree. The types companion is
checker-only, and input source-map sidecar contents are not in the fixture.

The pinned `7bbbc1a` canonical paired async SCC envelope accepts the emitted
three-module TypeScript fixture unchanged. Checker-only declaration edges
are absent; the static back edges and literal await remain. Both the prior
raw graph runner and canonical envelope agree: success observes peer 2,
state 1 then 8, and the downstream live alias 8; rejection stops after state
1; an early peer read produces TDZ `ReferenceError` after peer 2. The checker
admits the typed read but does not prove eventual initialization. All three
canonical artifacts reproduce their authored expected outcomes in a single
in-process Cap’n Web batch.

### Versioned frontend artifacts

`emitTypeScriptModuleArtifact` has one syntax-independent handoff:
`portable-emitted-esm-source/1` carries exactly `{format, entry, javascript}`.
Send only this part to a linker, not as an executable Program to a runner.
The separate `portable-typescript-checker-graph/1` records compiler pin,
emit profile, checker source edges, type queries, declaration-only dynamic
contracts, and semantic inputs. The local `portable-typescript-diagnostics/1`
sidecar contains inline-source maps; it does not travel across the linker or
RPC boundary. Already-emitted source bytes and relative names are preserved.
The test compares raw versus serialized-front-end compiled artifact bytes
using the pinned canonical SCC and dynamic linkers, then verifies the same
authored observations across their local and Cap’n Web paths. Neither syntax
profile requires its own frontend adapter, and checker declarations confer
no dependency or runtime authority.

The same emitted-source artifact hands off an exact typed function entry to the
pinned Values Function backend at `8c56c6a`. No module, syntax or formatting
rewrite occurs after TypeScript 5.9.3 emit. In the held-out fixture, the caller
suspends evaluating its first argument (before helper entry), then writes the
resumed value into the captured cell. Only then does the second argument read
and update it. At the helper pause the arguments are `[5, 10]`; completion
returns 49 with observations `[5, 10, 19]`. Rejecting the argument pause skips
the helper and observes only the caller's `finally` value 2. The exact emitted
entry runs through both pinned replay and stepped backends, not native source
evaluation. A typed declaration for an ungranted function still fails portable
lowering: declarations supply checker facts, never runtime authority.

The effectful companion test keeps the same authored `observe(91)` body and
checker-only type cycle in both fixtures. An erased `import type` means that
body is absent from the emitted entry's reachable bundle; explicit
`import { type Count }` under verbatim emit leaves an empty import, and the
same body must execute before the dependent module. The pinned
`929d8174` linker preserves this distinction in its local interpreter and
Cap’n Web paths, without native evaluation. Reachability follows emitted
requests, not labels such as "types"; admitted runtime profiles still decide
whether to accept the resulting graph.

A typed record alias now exercises the mutable heap supported by pinned
Values `5010113`. Exact TS-emitted source preserves `a === b`, the suspended
field update, and the later read through the original alias. The checkpoint
contains two bindings to one object, not duplicated records. Resuming with
`-4` or `7` returns 0 or 11; the same identity observation and finally value
remain unchanged. A forged alias checkpoint is refused.

Regular numeric enums remain unsupported by this portable backend: strict
erasable mode rejects them, while explicit TS emit preserves the IIFE,
ordered reverse mappings for two aliases sharing numeric key 2, and a
computed member's call. Portable lowering explicitly refuses those emitted
bytes. Optional chain and nullish coalescing syntax also retain their real JS
tokens and are explicitly outside this pinned profile. No native execution
of the enum, optional chain, or any generated fixture is involved.

The newer pinned Values `363bc7f` profile accepts the unchanged TypeScript
5.9.3 emit of a typed nullish expression. A false or empty-string reply
returns unchanged without requesting the RHS. A null reply requests the RHS
and returns its numeric result; a numeric entry value of zero also skips the
RHS (separate from the tagged scalar reply port). The authored trace and
finally observation distinguish these paths. A forged prior reply is refused.
Invalid typed host arguments fail checking; a matching declaration for an
ungranted host call still fails portable lowering. This checkpoint concerns
nullish coalescing only, not optional chaining.

The pinned Values `f67c4528` profile now accepts the exact TS emit of
single-level optional own access combined with nullish coalescing. A typed
nullable receiver resolved to null and a missing own field compare equal
to modeled undefined, while a present own field initialized to null
compares equal to null only. Tampering an internal undefined operand into
null fails replay. The missing field requests the fallback pause, producing
the authored observation trace and return value. Computed and multistep
optional accesses retain their syntax and are explicitly rejected. This
tests internal semantics, not undefined return/transport representation.

Resizable-buffer fixtures can opt into the pinned
`ts-5.9.3-es2024-arraybuffer-declarations/1` checker profile. It adds only
TypeScript 5.9.3's bundled `lib.es2024.arraybuffer.d.ts` to the default ES2022
declarations; the ES2022 ESM emit target and source resolver are unchanged.
Actual declaration reads are recorded in the checker sidecar, not in the
emitted module artifact. These types do not enable a runtime API: a checked
`transfer()` call can still be rejected by the portable resizable-view backend.
