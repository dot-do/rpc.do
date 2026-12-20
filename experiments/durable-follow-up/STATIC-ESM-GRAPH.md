# Static ESM linking wave

This local experiment extends static graph coverage independently of the
closed two-module function/setter fixture. It models in-memory, synchronous
named-import graphs with explicitly initialized let/const cells, aliases,
deterministic dependency order, cycles, and TDZ observations. Each module
initializes once per invocation. Link-time admission validates every module
and instruction before interpretation. Effects are only trace observations.

Run from the RPC repository with its existing TypeScript and Cap'n Web
dependencies: `bun test experiments/durable-follow-up/static-esm-graph.test.mjs`.
The test compares two fixed expected traces against the exact hand-authored
fixture files in an isolated native Node subprocess and the interpreted
versioned artifact across an in-process Cap'n Web batch. No dynamic or remote
source is run by the subprocess. Two-second timeout, bounded output and
32 MiB old-space limit apply to each native comparison.

Known boundaries: no default/star exports, forwarding, namespace imports,
import attributes, general expressions or JS early errors, var/functions/
classes, dynamic import, continuations, jobs, async loading or top-level
await. Writes to imported names and const cells are outside this profile.
The cyclic evaluator has fixture conformance only; it does not establish
general ECMA-262 linkage and evaluation parity. Neither host behavior nor
compiler preservation is formally proved.

## Opt-in bounded async DAG wave

`portable-esm-one-await-dag/1` allows a single top-level `await pause(1)`
(fulfillment) or `await pause(0)` (rejection) across an acyclic graph.
`pause` is a modeled fixture operation, not a global authority or general
Promise. A pending sibling does not block an independent sibling from
starting; dependents wait for completion and are suppressed on rejection.
All instructions and graph ancestry are checked before interpretation.
The underlying synchronous profile still rejects awaits and supports its
existing cycle/TDZ fixtures.

`bun test experiments/durable-follow-up/async-esm-graph.test.mjs` compares
fulfillment and rejection trace cases to hand-authored native Node fixtures
and to the same plan over Cap'n Web. It does not establish general ECMA-262
asynchronous ordering, dynamic import, Promise resolution, job queue timing,
multiple awaits, or cyclic async module behavior. The interpreter uses one
bounded local deterministic job, never fetches a module or runs source.

## Queued fixture awaits

`portable-esm-queued-await-dag/1` permits up to eight fixture awaits in an
acyclic artifact. FIFO continuation jobs can keep sibling modules suspended
at the same time and allow serial awaits in one module. A fulfilled job
unblocks parents; ready ancestors use the deterministic module evaluation
order. A rejected dependency suppresses its dependents, not unrelated
already-started jobs. The Node reference drains settled fixture work once
after observing the entry module's completion or rejection. As before, real
Promise assimilation, top-level await cycles, actual asynchronous host I/O,
and general scheduling parity are not supported or proved.

`bun test experiments/durable-follow-up/queued-esm-graph.test.mjs`
compares both ordered traces through the portable endpoint against the fixed
inert native Node fixtures, and rejects forged over-budget artifacts before
runtime observation. The one-await format and semantics remain distinct.

## Bounded synchronous re-export profile

`portable-esm-static-reexports/1` adds explicit local and forwarding
exports and star export resolution. The linker validates the complete
candidate graph before evaluating its entry, tracks visited (module,name)
pairs for cycle termination, and compares defining cells rather than
wrapper modules. An explicit export takes precedence. Two star routes to
one cell are unambiguous; two to different cells are ambiguous and block a
required named import before evaluation. An ambiguous unrequested star name
is not itself an error. Module requests are deduplicated in source order,
independent of export resolution. The existing async profiles are unchanged
and reject cycles; combining them with re-exports is not implemented.

`bun test experiments/durable-follow-up/reexport-esm.test.mjs` compares
hand-authored native controls and Cap'n Web traces for a cyclic re-export
diamond and explicit precedence, and verifies native SyntaxError plus
zero observation on ambiguity. Missing exports, unresolved cyclic aliases,
and malformed request tables are additionally checked. No default or
namespace imports/exports, dynamic import, namespace enumeration, or
formal proof is claimed. Resolution depth and module sets are bounded.

## Bounded default and namespace reads

`portable-esm-static-namespace/1` additionally supports a default expression
initialized at its declaration, aliases explicitly exported as default,
default and namespace imports, and named forwarding of default. It models
a namespace as the set of unambiguous exports, each referring to its
defining binding cell. Default is not forwarded by a star. Namespace member
reads preserve the live cell; they cannot materialize the namespace as
a general object. Literal `in` on a namespace is supported to distinguish
omitted members. Reading an absent member (normally undefined) remains
outside the profile, as do dynamic keys, reflection, exporting namespace
objects, writes and async combinations.

The native comparison distinguishes captured default (1), live default
alias and live namespace value (8), and omitted ambiguous and star-default
names. A forged artifact attempting to read an omitted member is rejected
before evaluation. No formal proof or broader object semantics are claimed.

## Queued async namespace composition

`portable-esm-queued-namespace-dag/1` combines prior versioned namespace/
re-export resolution and bounded queued awaits. Cycle admission, evaluation
ordering, and ready-parent checks use the same source-ordered dependency
list including indirect and namespace imports. Native-backed fixtures
show an independent sibling completing while a source is paused, then
a forwarding module and importer seeing the updated cell (8) and the
original default snapshot (1). A source rejection suppresses forwarding
and importer evaluation; a re-export cycle is rejected without effects.
The original profiles still work separately. General async SCCs, host
module loading, and general Promise scheduling remain unsupported.

## Closed two-module async SCC pilot

`portable-esm-one-await-paired-scc/1` recognizes exactly one reachable,
closed two-node SCC (both members request only each other, and exactly one
modeled await occurs in the SCC). Following the [CycleRoot semantics in
ECMA-262 17th edition](https://262.ecma-international.org/17.0/#sec-innermoduleevaluation),
the first member encountered during source-order DFS gates dependencies
from outside that cycle. The peer runs first; an outside importer of the
peer waits for the root, even after the peer's own body completed. An
unrelated sibling may run while the root is suspended. No new wire opcode
is required.

Three native controls compare successful completion, rejected await, and
an early cyclic TDZ read. Unrelated siblings start during a suspended
await but not after a synchronous evaluation error. A re-export leaving
the SCC is rejected during artifact admission before observations. Larger,
open, multiple and self SCCs, settlement graphs with multiple modeled
awaits, general capabilities and Promise scheduling remain outside this
profile; the older DAG modes still reject SCCs. This restricted graph
normalization is not a proof of ECMAScript's general async module algorithm.

## Explicit relative source requests

`portable-esm-static-source-requests/1` accepts exact in-memory relative
`./name.js` and `./name.mjs` module IDs, bare imports, empty named import/
re-export lists, and the empty export marker that TypeScript may emit.
Requested modules start in first-appearance order and initialize once;
`./setup.js` and `./setup.mjs` are distinct IDs. The linker validates the
declared request set before executing any body. An independent native
fixture observes both IDs, the selected order, and dedupe of repeated
requests through different edges.

The integration test also reads the pinned TypeScript frontend Git blob
at `b89b74dc62226b48ec9b1b8b4bb1a6d8521a509e`: `.mts` emits exact
`.mjs` IDs and a pure type-only import is erased; `import { type T }`
retains the module request even when the frontend restricts that companion
to an inert module. The native side-effect fixture checks an actual effect
separately. No extension inference, packages, URL resolution, dynamic loader,
or combined async/bare profile is claimed.

## Controlled dynamic-import boundary

`portable-esm-bundle-dynamic-import/1` adds entry-local `const ns = await
import('./name.mjs')` for literal in-memory module IDs. The admitted bundle
is validated first, but target existence and evaluation wait for the
import step. The resolver cannot access filesystem, network, packages, or
credentials. One run caches module evaluation and namespace identity; an
unrequested bundle module never executes. A missing literal produces a
runtime ModuleNotFound outcome with earlier observations intact. Up to
eight dynamic import sites are allowed. Static dependencies on entry,
self imports, computed specifiers, nested dynamic imports, and cycles
are unsupported. These sequential fixture boundaries do not implement a
general ECMAScript Promise or host resolver.

Two native controls in `dynamic-graph.test.mjs` compare observable order,
namespace reuse, an unrequested module, and runtime missing failure. Node
runs only the two hand-authored fixture directories. A forged non-bundle
specifier is rejected before effects. Prior profiles remain distinct.

## Exported namespaces

`portable-esm-namespace-export/1` adds `export * as ns`, its default-name
form, and forwarding through named/local export lists. A module namespace
has canonical identity per defining module per run. Namespace forwarding
preserves that identity and still resolves nested member reads to live
cells, not copied values. The profile admits only bounded static member
paths and namespace identity comparisons. It cannot reflect on, serialize,
or mutate a namespace as a regular object. The native control verifies
same identity through a direct namespace, a re-export, and a forwarded
default, alongside a live value and captured default snapshot.

The existing dynamic profile still caches successful imports inside one
entry run. It cannot catch and repeat a rejected import in that run: the
fixture completion ends at first rejection. Repeated calls to the runner
are separate evaluations and are not evidence of failure-cache semantics.
