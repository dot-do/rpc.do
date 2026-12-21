# Linked module envelope: convergence checkpoint

`portable-linked-module/1` is a proposed single successor boundary between
the module linker and execution. It records canonical module order,
source-ordered direct requests, stable defining-cell IDs, local aliases,
canonical exported shapes, namespace aliases by their target module, and
slot-based operations. A runner receives no source or unresolved import
syntax. Every observation/write addresses a cell validated against the
linked shape. Namespace aliases refer to the target's exported table;
the export table survives forwarding without copying cell values.

The migration adapter reads the older bounded queued async and async
namespace profiles, calls the existing link admission, and normalizes an
acyclic cross-section with up to eight fixture awaits. No other input profile
silently falls back or coerces to the format. This adapter covers namespace
reads and membership resolved after linking, not first-class objects.
The reference envelope executor and pinned legacy executor use different
state representations. They agree with the native authored fixture for
success/rejection, live alias mutation, and source-ordered sibling
evaluation. The pinned TypeScript emitter artifact is consumed unmodified.
Prior artifacts keep their own old readers. Async SCCs outside the closed
paired profile, dynamic imports outside the literal bundle profile, namespaces as values, general Promise semantics, and arbitrary JS
remain outside this first linked envelope migration.

The envelope validator checks shape, order, dependency reachability, and
initialization/write ownership before execution. It does not establish
that a structurally valid artifact was truly derived from a particular
source: a translation certificate or pinned compiler attestation remains
a separate boundary. Sorted module/name tables stabilize identity;
the recorded request sequence retains semantics and is not sorted.

## Optional exported scalar read

`runLinkedModuleEnvelope(envelope, { exportRead: { module, export, cell,
type } })` accepts one explicit descriptor. The module must be reachable
from entry and the named export must resolve to the exact claimed defining
cell in the linked artifact. Unexported, ambiguous, missing, foreign,
or stale binding descriptors cannot grant access. The scalar must have
the requested runtime type (`number` or `boolean`). Read runs only after
successful evaluation, and adds a distinct `output` record with the four
descriptor fields and `value`; failures produce no output. The fixture
matches native Node's final live export (8) even though its last trace
observation is different (3).

This checks provenance relative to the supplied admitted envelope. It is
not a source-translation attestation or an authorization to access a
different artifact. A caller requiring provenance across deploy revisions
must independently pin the expected envelope revision. No array or object
projection, host I/O, or stale cache read is introduced.

## Queued support negotiation

Both single-await and queued artifacts keep envelope format
`portable-linked-module/1`. A peer supporting the gated queued subset
advertises `portable-linked-module/1+queued-await` in addition to the
existing base capability. `requiredLinkedEnvelopeCapability(envelope)`
validates the candidate and selects the capability before dispatch. The
base capability is still sufficient for zero/one modeled await. Older
readers that receive a queued artifact without negotiation reject it
before any trace; no shape fallback is defined.

A native overlap case exercises serial pauses in one module while a
sibling suspends independently, then a sibling rejection that stops the
entry while permitting already-started work. The same linked scalar
descriptor returns 6 after successful completion, not the last trace
value 4; it returns no output after rejection. A cycle and an over-budget
envelope are rejected before observations.

## Deferred bundle edges

An entry-local literal import migrates to an explicit bounded
`deferred-import` instruction, not an eager static request. The runner
validates the plan before any effects but checks target presence only when
the instruction executes. One admitted in-memory bundle is the only
resolver, and the already linked static dependencies of a target are
evaluated on demand. A per-run namespace cache preserves successful
identity. Missing targets and TDZ during target execution are separate
outcomes, with the earlier trace preserved. Unchosen bundled modules do
not execute. Invalid specifiers and static or runtime cycles are outside the profile.
Deferred imports mixed with modeled pause jobs need the combined capability
described below.

The same linked envelope declares `portable-linked-module/1+bundle-import`
as an additive required capability. The native-backed checked cases use
a successful repeat, a missing target and an evaluated target's TDZ. No
general dynamic resolver, import-thenable semantics, interleaving with
general jobs, or failure-cache retries are claimed.

## Deferred target suspension

`portable-linked-module/1+bundle-import-await` negotiates the exact same
envelope with one modeled pause in a deferred target or its static
dependency graph. The pause must be outside the entry's static startup
graph; all requested graphs still must be acyclic. Nested dynamic imports
remain unavailable. Deferred steps suspend the entry's program counter;
the target completes its dependency work through the same queue before an
explicit import-completion job exposes the cached namespace and resumes
the importer. A target failure settles the importer without running its
next instruction.

The authored native comparison checks direct target suspension, an
awaiting deferred dependency while an independent sibling runs, then
failure to resume on rejection. A repeated import observes one target
evaluation and a shared namespace. No timestamps, real I/O, arbitrary
Promise assimilation, or general microtask parity are inferred.

## Closed paired SCC migration

`portable-linked-module/1+paired-scc` negotiates the existing envelope for
one reachable, closed two-node strongly connected component. Exactly one
modeled await must belong to that pair, with no deferred imports. The raw
cyclic request graph remains in the artifact for reachability, cell
provenance and static request order. The runner derives a separate
acyclic scheduling view: the first-discovered member is CycleRoot, the
peer starts first, and inbound requests for the peer depend on CycleRoot
rather than the peer's earlier completion. SCC size, closure, reachability,
and pause constraints are all validated before evaluation.

Native success, rejection and TDZ traces agree with the former reader and
the linked Cap'n Web runner. The successful run gates an outside watcher on
CycleRoot while an unrelated sibling starts; rejection propagates without an
export read. Open pairs, larger SCCs, and unreachable cyclic dynamic
targets are rejected before observations. This is restricted parity
evidence, not general async SCC scheduling or a formal proof.

## Three-module closed directed ring

`portable-linked-module/1+ring-scc` extends the previous proof shape by one
vertex, not by accepting arbitrary strongly connected graphs. Each of the
three members has exactly one requested module, another member of the
same ring. It is the sole reachable cycle and has exactly one modeled
await. In DFS from the first-entered member, every edge except the last
visits a fresh member. The last is a back edge to CycleRoot. Cutting only
that edge produces the dependency chain; outside edges still wait for
CycleRoot, preserving order without changing raw cell provenance. This
structural argument does not cover chords, outgoing edges, multiple
cycles, or generic async evaluation records.

The new native-backed control checks root await with sibling progress,
nonroot await rejection, and an early cyclic TDZ. A chord and a larger
ring reject during admission. The existing paired capability remains
separate and its endpoint declines the new specialization. All use the
same envelope shape and typed export-read contract.

## Data-only evaluation records

`createLinkedModuleStepper(envelope, options)` admits one immutable bounded
copy of the linked artifact. The initial job is explicit; `step()` runs
one admitted scheduler job plus the resulting ready modules and returns
`{job, signals, after}` (or null when drained). The ordinary executor uses
this same stepping path. Each `portable-linked-evaluation-record/1`
snapshot records module status, PC, scheduler DFS index, CycleRoot, raw
and scheduled dependencies, outstanding dependency count, typed cell
contents, namespace identities, waiting importer, and pending job queue.
The observation, write/init, state and enqueue signals are emitted by the
actual transitions. Uninitialized and undefined are distinct.

The versioned record is a read-only outcome/witness interface, not a
checkpoint accepted back from an untrusted caller. Replay, recovery, and
an independently checked transition proof are not implemented here. A
module job granularity is distinct from a language VM instruction step.
Tests compare returned records and signal-derived traces over Cap'n Web
with known DAG, paired/ring SCC and literal deferred fixtures, and compare
final observation/status against the same hand-authored native controls.

## Reconstructing a completed job prefix

`replayLinkedModulePrefix(envelope, witness, options)` accepts a
`portable-linked-job-prefix/1` witness carrying the exact admitted envelope
and at most 17 completed job records. It starts a fresh bounded machine,
compares every locally reconstructed job/signal/record against the prefix,
and reports the recreated snapshot, typed observations, and the exact
next job transition (or terminal result). It never initializes the machine
from an incoming record, cell, or continuation; a witness against changed
future code also fails the envelope comparison. The preview's transitions
have no external effects. This is verification by clean reconstruction
using the same evaluator, not independent machine semantics, a signature,
a durable-recovery claim, or authorization to install supplied state.
Native controls still check the independent ECMAScript outcomes.

Closed-ring admission now accepts one reachable SCC of 2–8 modules: every
member has exactly one static request, to its successor in that SCC, the walk
from the first DFS entrant visits every member once before returning, and the
bundle has exactly one modeled await, inside the ring, with no dynamic imports.
Self cycles, multiple SCCs, chords, outgoing ring edges, and larger rings reject
during admission. The same scheduler cuts the single DFS back edge and gates
outside requesters on CycleRoot, including requesters naming a nonroot member.
Two- and three-member capabilities are unchanged; widths 4–8 require
`portable-linked-module/1+bounded-ring-scc`. This is not general async SCC
evaluation or a proof of ECMA-262 parity.

### Chord counterexample: not admitted
The native chord fixtures have requests m0→m1→m2→m3→m0, with m2
requesting m0 **before** m3. Entry requests m0, a watcher of m2, then an
unrelated sibling. Only m3 awaits. On success native observes
`[3,9,8,2,1,0,2,0]`; on rejection it observes `[3,9]` and rejects.
Removing only the old ring's m3→m0 edge leaves m0→m1→m2→m0;
turning that remaining back edge into an ordinary pending dependency would
leave m0/m1/m2 stalled even after m3 finishes. A valid source request is
not necessarily an async-parent dependency.

Both source admission and linked-envelope admission still reject the chord
before creating an execution job. A wider implementation needs a
source-order DFS evaluation stack and low links, with SCC settlement and
CycleRoot assigned together. During the source-order walk, distinguish an
in-progress ancestor from a completed SCC, attach a parent link only to an
actually async dependency, and preserve pending counts and evaluation order.
On fulfillment schedule newly ready ancestors in async evaluation order; on
rejection propagate through those parent links without running their bodies.
An outside watcher of m2 follows CycleRoot; raw requests still govern
binding visibility. These are required transitions, not claims the current
normalized queue already implements them. See ECMA-262
[InnerModuleEvaluation](https://tc39.es/ecma262/16.0/#sec-innermoduleevaluation)
and
[AsyncModuleExecutionFulfilled](https://tc39.es/ecma262/16.0/#sec-async-module-execution-fulfilled).

`reference-scc.mjs` is an independent scheduling oracle for already resolved
module IDs, inert integer observations, and zero or one deterministic modeled
await. It carries a DFS stack, SCC roots, actual async-parent records, and
ordered ancestor release or rejection. It never calls the canonical scheduler.
The chord controls check native observation order and the exact parent edges—
the chord is not a wait, and the outside watcher waits for the settled root.
Pair/ring controls establish overlap with the previously admitted shape.

This oracle models execution order, not source linking: hand-authored records
do not model binding reads, TDZ, parse/link failures, namespace identity,
general promises, or dispatch. It does not change canonical admission. Before
using it for dispatch, independently check its transitions with the canonical
live-cell body and abrupt-completion behavior; pin how source-ordered requests
and future async host jobs enter the common record.

The opt-in `portable-linked-module-chord/1` profile now connects the transition
oracle to the canonical defining-cell model. It admits exactly one closed
reachable SCC of 3–4 modules with one extra internal request, at most 16
steps/module, exactly one modeled await within the SCC, and no deferred
import. Clients must negotiate this exact profile. Existing ring admission
remains unchanged. See below for stepping of the
chord profile. The executor runs the stored body against its actual cells.
Only an entry that settles successfully can expose the designated export;
its descriptor checks the export-to-defining-cell provenance. The native
TDZ control exposed that a failure in the TLA body before its first await
still rejects asynchronously: unrelated sibling 9 executes, and no dependent
body runs. This is a bounded differential control, not full SCC parity.

The chord profile's stepper and checked-prefix replay now use the same
scheduler as direct evaluation. Its distinct inspection record
`portable-linked-chord-evaluation-record/1` exposes SCC roots and pending
parents, body PCs, real cell updates, and queued jobs. Start advances the
source-order DFS start job; settle advances exactly one modeled promise
reaction (including dependent-body release or rejection within that job).
A snapshot is not resume state or authority: replay starts from the admitted
envelope, reproduces each job using actual cells, then compares the witness.

The separate opt-in `portable-linked-module-chord-two-await/1` capability
admits the same chord SCC only when two distinct modules each have one
modeled await and lie on a single source-order DFS ancestry chain. This
limits the milestone to serial dependent reactions, not parallel promise
jobs or general microtask timing. Native controls cover both fulfillment,
first-await rejection (ancestor never starts), and second-await rejection
(ancestor starts but watcher and entry never run). Direct, job stepping
and checked-prefix replay run the same transition machine.

The separate `portable-linked-module-chord-parallel-await/1` capability
admits two TLA modules on different source-order DFS branches, only when
each TLA module's own requests point to active DFS ancestors. The same
bounded closed 3–4 node, one-chord restriction applies. This path separates
the resumed TLA body from its settlement notification: both already queued
body reactions run before either settlement releases or rejects its actual
recorded async parents. A sibling body that already started may complete
after the other body's rejection; it must not release dependents of a
failed CycleRoot. Native fixtures cover success and either branch rejecting;
the checked step prefix distinguishes start, body reactions, and settlements.
This models two immediate fixture jobs, not general Promise/host timing.

### Chord capability matrix
`portable-linked-module-chord-dispatch/1` wraps the unchanged canonical
envelope with one exact, independently recomputed descriptor per artifact.
The receiver revalidates raw requests, SCC size and closure, defining cells,
await count, and actual source-order DFS topology; the descriptor is not a
credential. Wrong version, capability, topology, width, and surplus fields
reject before that artifact executes.

| Existing envelope capability | Awaits | Validated topology | Reactions |
| --- | ---: | --- | --- |
| `portable-linked-module-chord/1` | 1 | Single TLA | Combined |
| `portable-linked-module-chord-two-await/1` | 2 | One DFS ancestry chain | Combined |
| `portable-linked-module-chord-parallel-await/1` | 2 | Separate branches requesting active ancestors | Split |

All rows use the same canonical transition scheduler within the previous
3–4 member, closed one-chord bounds. Existing readers still take bare
envelopes and do not recognize the wrapper; bare-envelope validation is
unchanged. A fixture sends all three descriptor/envelope pairs through one
local Cap'n Web call and compares native traces. The matrix defines
per-artifact admission, not atomic mixed-batch execution.

`portable-linked-module-dispatch/1` is the transport-neutral capability
descriptor for admitted bare and queued static DAGs, deferred bundle
imports (with or without modeled target await), closed rings, and the
existing chord profiles. It reports the existing wire capability name and
actual topology/await/deferred-import counts. The previous chord descriptor
is a compatibility projection from this same resolver; the legacy bare
readers remain unchanged. Recompute and exactly match at the receiver
before invoking the envelope reader. This descriptor is not authorization,
attestation, persisted job state, or support for generic async behavior.

The opt-in `portable-linked-module-two-chord/1` row admits one reachable,
closed, 3–5 vertex SCC with a spanning simple directed cycle and exactly two
distinct additional internal edges, one modeled await inside it, and no
dynamic imports. Cyclic edge-count alone is insufficient (the figure-eight
control rejects). This row uses the same DFS evaluation and authored
source-order requests; there is no extra back-edge-deletion scheduler.
The native witness includes a parent that waits both directly on the TLA
and indirectly through another parent. It releases exactly once after both
dependencies resolve, reads the updated live cell, and does not run on
rejection. Checked replay verifies the pending count and settlement order.

The opt-in `portable-linked-module-figure-eight/1` row has no spanning-cycle
requirement: it admits one reachable closed SCC of 3–5 vertices, exactly
one vertex with both in-degree and out-degree two and all other vertices
with both degrees one, one modeled await in that SCC, and no deferred
imports. With strong connectivity and no repeated/self edges, this describes
two directed cycles sharing only the degree-two hub. Existing one- and
two-chord capabilities are unchanged. Native success, rejection, and TDZ
show the synchronous lobe can finish while a different lobe awaits, but
a consumer of that completed lobe still waits for the shared CycleRoot.
Only success exposes the live exported alias after root completion.

### Structural single-await SCC
The successor capability `portable-linked-module-closed-scc/1` uses one
structural contract in place of shape names. It admits exactly one reachable
closed SCC of 2–5 vertices (the rest is acyclic), no self/repeated requests,
one to three outgoing internal requests per member, at most SCC width plus
three internal edges, one modeled await inside the SCC, and no deferred
imports. Legacy ring, chord, and figure-eight wire formats stay unchanged.

Why the same scheduler applies: DFS uses raw requests to assign low links
and CycleRoot. An active request with no assigned async order does not
create an async wait just because it is a graph edge. Every actual async
parent link goes from a previously assigned dependency order to a strictly
later parent order, checked by the scheduler. Thus cyclic source requests do
not introduce a cycle in notification dependencies. Pending counts gate
release and outside dependents consult the settled SCC root. With one
modeled await there is no competition between independent promise reaction
queues. This is a scheduler invariant and bounded differential evidence,
not a full conformance or formal proof. Native ring/chord/figure-eight
controls and a held-out three-lobe SCC compare results and checked replay.

`portable-linked-module-closed-scc-two-await/1` keeps the same structural
width, edge and closure bounds and admits exactly two modeled awaits, one per
distinct SCC module. Its versioned descriptor derives serial versus parallel
from a source-order DFS start over the validated dependency graph with
inert await markers, not from topology names or caller declarations.
This distinguishes two visually separate DFS branches where the later
actually waits on the first branch. Both use split body and settlement jobs;
the settlement job decrements each actual dependency edge, and releases or
rejects owners rather than selecting branches from a descriptor. Held-out
three-lobe controls compare native parallel fulfillment/rejection and a
cross-branch dependency's serial fulfillment, plus every replay prefix.
No dynamic imports, host microtask timing, or arbitrary promises are admitted.

`portable-linked-module-closed-scc-sequential-await/1` covers exactly two
modeled awaits in one SCC module, within the same bounds as the other
structural profiles. The existing two-module-await profile intentionally
continues to reject it. A resume reaching the second await queues a
`resuspend` transition at the actual body program counter and leaves the
original module evaluation unresolved. The same owner receives both body
reactions and settles once, releasing actual async parents only on final
success. Native success and second-await rejection confirm the sibling's
earlier work, the absence of replayed initialization, and gated live output.
The job prefix is reproducible from the admitted envelope, not resumable
from an untrusted snapshot.

New lowering uses one `portable-linked-module-closed-scc-two-await-plan/1`
envelope for both distributions of two modeled awaits. The common module
descriptor carries the actual owner modules and occurrence counts, initial
ready owners in DFS queue order, and whether the single body resuspends.
Admission derives readiness using inert await markers (no code or cell
effects), so initial readiness is a structural requirement description,
not a guarantee an actual body cannot throw before suspension. The
receiver recomputes it and rejects discrepancies before execution. The
previous distinct-owner and same-owner formats remain readable with their
original, disjoint admission rules. No graph, await-count, or host behavior
bounds changed.

An explicitly supplied local `{fixtureReplies: [{owner, fulfilled}, ...]}`
option can deliver two already-started parallel fixture replies in either
order for the unified structural two-await profile. Exactly the two actual
parallel candidate owner IDs must be declared once each; execution further
requires a real pending body reaction for that owner. The reply is not
encoded in the program or capability descriptor. Internal settlement jobs
quiesce before the next scripted delivery, and a rejected delivery cannot
consume or redirect another owner's continuation. No option preserves
the original FIFO fixture behavior. A native hand-controlled resolver
confirms the later owner can resume and settle first without prematurely
releasing the parent. This scheduler experiment has no real host effects,
authority grants, durable attachments, or general Promise timing.

Fixture replies can also address `{owner, occurrence, fulfilled}` for the
unified profile's one-owner/two-await case. Occurrences are one-based and
attached to the concrete suspension as it is queued. Owner occurrence 1
must be delivered before occurrence 2 for that body, so a stale reply
cannot consume the subsequent reaction; validation does not advance either
the program counter or queue on mismatch. The two-owner parallel fixture
still accepts its previous abbreviated form (occurrence 1 per owner).
Cross-owner serial scripting is deliberately outside this fixture scope.
Native deferred controls compare observations before both deliveries and
the final success/rejection, rather than just the terminal value.

`portable-linked-module-intrinsic-promise-scc/1` models one source-level
`await Promise.resolve(n)` or `await Promise.reject(n)` expression statement
where n is an integer literal 0–9999 and the pristine standard intrinsic
is assumed. It uses the same bounded structural closed SCC contract, with
a separate modeled resume job and owned module settlement. The value is
discarded by the admitted expression statement; reject carries the actual
scalar reason to the outward rejected result, never to the export read
port. No host Promise is constructed or awaited by the executable artifact,
and fixture replies cannot override this internal operation. Arbitrary
thenables, computed/optional access, dynamic values, redefinitions,
assigned await results and generic Promise timing are not admitted.
Native controls distinguish body reaction and parent gating via observable
sibling order and both fulfilled and rejected traces.

`portable-linked-module-intrinsic-then-scc/1` extends the intrinsic
integer experiment to a single literal Promise construction followed by
exactly one fulfillment handler of AST form `x => x + literal`, then an
await expression statement. The queue contains three distinct jobs after
DFS start: fulfillment reaction (or rejected pass-through), owned await
resume, and module settlement. The fulfillment result is the sum of two
bounded integers; on rejection, addition never runs and the original
reason reaches the entry. The native comparator checks sibling observations
and the exact scalar, separately from the actual output gate. No host
parser evaluation, callable user-provided callback, arbitrary chain,
thenable assimilation, rejection handler, or external replies are admitted.

`portable-linked-module-intrinsic-branch-scc/1` adds exactly two bounded
handler slots to one direct intrinsic `.then` expression. A slot is
unshadowed `undefined` (pass-through), one integer-add recipe, or an arrow
whose entire body throws either its parameter or a bounded integer literal.
The single portable reaction selects by incoming fulfillment/rejection
and applies only that arm. Recovery queues a successful resume, while
absence and rethrow preserve the rejection scalar and a throwing selected
arm rejects with its specified scalar. Selection is inspection evidence,
not callback code; body resume and module settlement remain distinct.
Native controls include a deliberately throwing unused arm on both
fulfillment and recovery, explicit absence/rethrow, and a selected literal
throw. No multi-stage chain, arbitrary call, host Promise or thenable.

`portable-linked-module-intrinsic-chain-scc/1` admits exactly two direct
`.then` stages over the same intrinsic integer seed. Each stage has one or
two bounded scalar recipe slots. The scheduler queues one reaction per
stage and passes its fulfillment/rejection bit and scalar to the next,
then queues the owned await resume and module settlement. Native controls
show a selected throw of 7 recovered to 12 by the second stage, and rejection
42 passed through both stages. Unselected recipes are validated but never
run. No host replies, adoption, thenables or arbitrary callbacks are admitted.

The successor `portable-linked-module-intrinsic-bounded-chain-scc/1`
uses the same stage-owned queue for one through four scalar recipe pairs;
the previous two-stage reader still requires exactly two. All recipes
validate even when dormant. A held-out native three-stage chain throws,
passes the original rejection to the next reaction, then recovers, without
releasing the module parent before settlement. No promise adoption,
host evaluation or external replies are added.

`portable-linked-module-intrinsic-adoption-scc/1` admits one bounded recipe
of form `x => Promise.resolve(x + integer)` in an otherwise admitted chain.
A selected recipe models a pristine already-fulfilled inner Promise with
two separate owned jobs: `adopt` and `forward`; only the latter queues the
next reaction or await resume. This does not execute a host Promise or
arbitrary thenable. A native microtask ticker distinguishes two extra turns
from the scalar-return control without changing the terminal scalar or
module observation order. Older readers reject the extra recipe.

The /2 adoption capability also accepts one selected bounded
`x => Promise.reject(x + integer)` recipe. Its same owned adoption and
forwarding steps preserve rejection before selecting a downstream handler.
A native ticker sees two extra turns compared with throwing the same
scalar directly; later recovery and module output are otherwise unchanged.
The /1 reader still accepts only fulfilled intrinsic adoption. No nested
adoption, arbitrary thenables or host calls are admitted.

`portable-linked-module-intrinsic-finally-scc/1` models direct settled
intrinsic Promise `.finally(() => integer)` or a nullary arrow with one
literal throw. A returning cleanup schedules both its intrinsic restoration
thunk and adoption; the adoption schedules forwarding of the thunk's
restored completion. Forwarding schedules owned await resumption, then
module settlement. Native ticks distinguish this queue from direct
scalar-return `.then`: thunk and adoption share an initial queue frontier,
so three cleanup-related jobs produce two extra recurring marker turns.
Fulfillment and rejection carry their original scalar, while a synchronous
cleanup throw skips these jobs and replaces the reason outright.

`portable-linked-module-intrinsic-all-scc/1` admits one direct pristine
`await Promise.all([Promise.resolve(a), Promise.resolve(b)])` statement
with exactly two integer literals; either one input may instead reject.
DFS enqueues two indexed, owned input reactions, and the aggregate queues
one await reaction. Fulfillment carries an ordered detached array payload;
a rejected first input enqueues resume behind the already queued second
input, whose reaction cannot replace completion. The expression statement
discards the fulfilled array, so no general array cells, mutable array
operations, iterables, thenables or host promises are enabled. Native
success/early rejection/late rejection compare sibling and parent order;
checked replay records both reactions and the once-only completion.

`portable-linked-module-intrinsic-race-scc/1` shares the same two pristine
already-settled integer input contract but settles with the scalar from the
first indexed reaction, even when it fulfills. Both reactions are scheduled
up front. The losing reaction remains queued before the await resume and
cannot replace the queued outcome or release module parents. Native
fulfill-first/late-reject and reject-first/late-fulfill controls match the
replay. The prior Promise.all reader and array-payload contract are unchanged.

`portable-linked-module-intrinsic-all-settled-scc/1` shares the two indexed
input reactions but awaits both before fulfilling. The queued payload is
a detached ordered pair of scalar outcome records, either
`{status:'fulfilled',value:integer}` or `{status:'rejected',reason:integer}`.
Even both rejected inputs yield normal continuation; no branch can release
parents before the module's own settlement. The expression statement
discards the records; this does not enable array/object construction or
inspection in module source, generic iterables, thenables, or host Promises.

`portable-linked-module-intrinsic-any-scc/1` uses the same two bounded
indexed settled input reactions. The first fulfillment schedules a scalar
await resumption; if both reject, the second schedules an ordered data-only
`{name:'AggregateError',errors:[integer,integer]}` rejection. This is a
closed completion record, not a native Error instance or reflection
surface. The runtime/inspection boundary detaches reasons; the export
read port remains gated on successful module settlement.

The linked scheduler now delegates all four fixed-two-input aggregate
policies to the transport-neutral `reduceSettledAggregate({mode, inputs},
completed)` reducer. It reconstructs a 0–2 reaction prefix from immutable
ordered inputs and returns detached state plus a completion only on the
first settlement transition. The scheduler owns jobs and checks their
index and outcome before consuming the next transition. Lowering selects
the mode from the validated intrinsic AST, and each legacy envelope
admits only its own opcode. No descriptors, jobs, or snapshots confer
authority. Independent native matrix controls cover every admitted pair,
including ordered reasons, once-only completion, and profile substitution.

The fixture-only pending race profile accepts exactly
`await Promise.race([pending(0), pending(1)])` with unshadowed fixture
markers under the same closed SCC bounds. A trusted local caller supplies
two integer fulfill/reject replies addressed by owner, await occurrence,
and input index; no outcome lives in the executable artifact. An external
delivery queues one internal reaction but does not run it. The separate
pure pending reducer consumes ordered arrivals, retaining both original
input indexes; the first reaction wins, and the still-active losing
input may arrive after module settlement without changing it. Pending
handles are bounded and must be consumed before the run is reported
complete. Unknown, busy, stale and duplicate addresses do not advance the
machine. Nothing here enables arbitrary pending promises, resumable
durability, source-selected host capabilities, or host effects.

The separate fixture pending-any profile replaces only the validated
aggregate policy; it uses the same owner/occurrence/index delivery and
reaction boundary. A reverse-arriving rejection cannot queue resume until
another input fulfills or both reject. AggregateError reasons are collected
in source input index order, independently of arrival order. The old
pending-race wrapper and reader retain first-settlement behavior.

The fixture pending-all profile uses the same two-input delivery boundary
and pure prefix reducer. Reverse-arriving fulfillment does not resume the
module until both slots are filled; the output array follows original
input order. The first rejection instead resumes the rejected await early.
The other authorized input can still drain afterward without resettling.
The array is portable inspection data discarded by this expression statement.

Fixture pending-allSettled shares the pending aggregate ABI. Both indexed
reactions must run before the module resumes with its detached terminal
records in input order, including when both inputs reject in reverse order.
No input rejection rejects the aggregate; parent execution and export
reads remain gated on successful module settlement.

The successor pending-bounded fixture capability admits literal input
counts 1–4 with exactly one pending(index) marker at each source input
position. Its descriptor records the validated mode, count, owner, and
occurrence. The same reducer receives the count explicitly and rejects an
out-of-scope or repeated index. A native three-input control delivers
indexes 2, 0, then 1 and distinguishes array/aggregate-error input order
from arrival order. All older pending readers retain their exact two-input
admission and output. No generic iterable or real host authority is added.

The bounded fixture pending-sequence profile admits exactly two two-input
aggregate statements in one SCC module. The two sites have distinct
occurrences even though each reuses indexes 0 and 1. The first scripted
aggregate must fulfill so the second site is reachable; the resumed body
keeps its actual PC, cells and single owned module evaluation. A first-site
loser can arrive while the second site is pending but cannot fill its
slots. Native controls compare the visible write between sites and after
the loser, and final export appears only after the second settlement.

The activated pending-groups fixture profile narrowly admits two distinct
unexported const aggregate labels before sequential awaits of those labels.
They are explicit internal group bindings, not general Promise-valued cells
or portable handles. All four input replies are fulfillment fixtures;
unhandled-rejection timing for groups settled before attachment is out of
scope. B may finish while A is awaited, storing B's own completion without
resuming A. When execution reaches await B it queues a separate body
reaction even if already settled. Both groups preserve their command and
input identities, while there is still one module evaluation settlement.

The activated-groups /2 fixture is a supervised rejection control:
both groups are bounded all-groups, all A inputs fulfill, and exactly one
B input rejects before A becomes ready. B stores its rejected completion
without resuming A. Later await B queues a rejected body reaction with the
same reason; no dependent body or live export is released. The native
comparator attaches a no-recovery observer at group construction and runs
under strict unhandled-rejection rules. That observer is not part of the
portable source grammar, and host unhandled-rejection reporting is not a
portable behavior claimed by /2. The /1 reader remains fulfillment-only.

The scalar intrinsic awaited-binding profile admits either an exported
let initializer or an assignment to a previously initialized defining
mutable cell, with one pristine integer resolve/reject intrinsic. The
owned await resume, not the module start or settlement job, performs the
successful initialization/write at the recorded instruction. A rejected
initializer leaves the cell in TDZ; a rejected assignment retains its
old value, without permitting a live export read from the rejected module.
This profile does not expose arbitrary await operands or imported writes.

The awaited-binding chain capability reuses the validated one-to-four
scalar reaction recipes and carries the defining instruction through
each owned chain job. No intermediate fulfillment, rejection, or
recovery updates the cell. Only the terminal successful resume writes
the defining slot; selected throws leave TDZ or the prior value intact
and suppress the live export. This profile excludes Promise adoption,
host calls, and arbitrary callbacks.

The awaited-binding adoption capability retains one pristine returned
intrinsic Promise recipe in the bounded chain. The defining instruction
travels through the actual adoption and forwarding jobs, but neither can
initialize or update its cell. Only a fulfilled await resume writes, even
if that fulfillment came from recovery from an adopted rejection. Native
controls distinguish two additional microtask turns from an equivalent
direct throw and show identical recovered live output. Retagging under
the earlier pure scalar chain profile rejects.

The awaited projection profile accepts one grouped expression of shape
(await Promise.all([settledIntegerA, settledIntegerB]))[0 or 1] as an
exported let initializer or an assignment to an initialized defining
mutable cell. The two indexed input jobs construct the owned array payload,
not a general array cell. The literal index is validated when admitted
and applied only by the successful owned binding resume. Native tests
distinguish both source indexes and reject-before-write behavior.
