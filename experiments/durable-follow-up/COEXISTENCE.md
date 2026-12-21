# Portable-program coexistence checkpoint

One Cap’n Web HTTP batch carries twenty-three independently dispatched calls through
`portable-program-dispatch/1`: nineteen modeled outcomes and four admission or resource failures. The thirteen pinned
profiles remain distinct: `portable-values/1`, `portable-values/2`, `portable-values/5`,
`portable-esm-static-graph/1`, `portable-esm-static-source-requests/1`,
`portable-esm-static-reexports/1`,
`portable-esm-static-namespace/1`,
`portable-esm-one-await-dag/1`,
`portable-esm-queued-await-dag/1`, `portable-esm-queued-namespace-dag/1`,
`portable-esm-one-await-paired-scc/1`, `portable-esm-bundle-dynamic-import/1`, and
`portable-esm-live-binding/1` (the last includes TypeScript after typecheck
and erasure). A second typed fixture passes its emitted value module graph to
the pinned static linker itself; it exercises the phase handoff, not a new
execution profile. An explicitly selected Program-emit frontend inlines a
const enum before lowering a test artifact. No emitted JS is run. The same transport negotiates older and newer values profiles
without treating their plan formats as interchangeable. Transport does not evaluate source, load code, or define language
semantics. The fixture endpoint admits no network or filesystem capabilities
from a submitted artifact.

Each capability reports the same envelope: completion `[tag, scalar]` and
ordered observation records `["observe", logicalScope, scalar]`. Scalars
are tagged, including textual Number representations so JSON does not collapse
negative zero, NaN, infinities or undefined. Numbers are normalized only in
the evidence envelope, not added to the source-language model. Static ESM
supplies actual module observation scope; the closed live-binding fixture
observes only its fixed entry module. Values produce no external trace. The
fixture publishes a request's modeled observations only after its runner
returns. A modeled async rejection retains its own trace prefix. Unknown protocol, unknown capability and mismatched artifact format are
rejected before admission. A malformed
instruction in a later async module, forged re-export request list, or
resource-exhausting values program returns an RPC error and contributes no
observation to the batch, without stopping independent siblings. Language-level
throw and async rejection are completion results, not transport failures. This is not an atomic guarantee across separate programs in a batch.

This test exercises existing independent implementations without merging them.
It checks pinned direct runs and wire runs against fixed expected results;
it does not establish a general cross-implementation equivalence theorem or
full JS/TypeScript parity.

## Pause/checkpoint wire boundary

A separate `portable-program-pause/1` capability negotiates bounded
`start` and `resume` of `portable-await-fixture/1` artifacts. An explicit
JSON checkpoint can cross the wire and is checked against the exact plan
and the next logical instruction. Same-label pauses remain distinct by
step. A single batch compares normal completion, legal supplied rejection,
wrong step and plan, malformed JSON, forged reply step, wrong checkpoint
version, malformed plan, and unsupported capability version.

The endpoint is held in memory, runs no external effects, authenticates no
answers, and stores no authoritative checkpoint. Replaying the same valid
checkpoint deliberately returns the same result again. Neither stale
checkpoint detection, continuation authority, exactly-once delivery nor
crash/deploy recovery follows from these observations. Those require an
owner-held receipt/checkpoint and explicit replay policy outside this test.

The separate `portable-program-pause/2` capability is bound to
`portable-await-fixture/2` with paused cleanup. One mixed wire batch
compares normal cleanup (preserves pending return and throw), abrupt
cleanup (replaces it by a return or rejection), and legal queued namespace
module rejection alongside cross-version and wrong-step failures. Namespace
module evaluation has its own trace and provides no observations to the
continuation calls. The same fixture intentionally rejects async cycles;
there is no claim of cyclic top-level-await parity.

The `portable-program-pause/3` and `portable-await-fixture/3` profile
adds one mutable lexical cell. Two same-plan invocations have identical
starting checkpoint bytes, receive different replies, retain independent
cells, and return different values. A seven-call mixed batch combines
these completions, a supported two-module async SCC success and legal
rejection, and wrong scope, swapped checkpoint, and unsupported open SCC
failures. Direct replay still works; only the fixture's in-memory owner
rejects a second terminal resume. The scope labels are an allowlisted
test input, not an authenticated principal. No persistence, cryptographic
binding, cross-process recovery or authenticated durable checkpoint is
implemented or established. The older namespace DAG profile still rejects
cycles; the separate SCC profile permits only the explicitly bounded case.

## Literal source request cohort

Pinned .mts fixtures emit .mjs without a rename or an execution step.
An explicit type-only declaration erases its dependency; a verbatim empty
import retains it. Two references to the same state module initialize it
once per graph instance, and the entry observes the live value. Separate
literal setup.mjs and setup.js requests preserve source order while a
repeated/diamond request for setup.mjs yields only one observation.
Wrong profile and forged request-list artifacts are isolated in the same
batch. Missing, ambient, out-of-root and non-allowlisted dependencies
reject before submitting a plan.

A future durable owner would have to persist the exact admitted program
and module-instance identity and distinguish resuming that instance from
starting a new one. The deduplication here is only within one evaluation;
it does not cover host effects, crash recovery or an external receipt.

## Typed top-level await and bundle-only dynamic imports

The pinned typed fixture retains top-level await through type erasure
without introducing a helper. Successful completion shows the default
snapshot and updated live namespace binding; rejected completion suppresses
the dependent module and retains only its own earlier observation.
A separately negotiated dynamic bundle profile evaluates the selected
module lazily, reuses its namespace and does not initialize unused modules.
A missing in-bundle name is a runtime result with its prior trace,
not an admission denial. Invalid external/computed/self specifiers and
type errors are rejected before transport. The six-request mixed batch
returns those four modeled outcomes and separately rejects a tampered
relative path and mismatched profile without publishing observations.
No dynamic host resolver, runtime-loaded source, external permissions or
general JavaScript module parity is implied.

## Explicit bounded result-port composition

Existing static ESM plans export observations, not typed result ports, and
the values profile admits a zero-parameter entry. Neither has a composable
output/input ABI. This opt-in numeric fixture instead admits two exact
module plans and one exact Function template under a separate wire version
and fixture-only authorization. Only the admitted entry point's single
bounded integer observation is deliberately designated as its count output.
A fixed, checked literal slot specializes the existing Function IR; its
own validator still runs. No generic extraction from arbitrary traces or
arbitrary program rewriting is possible. Both local and wire tests assert
the named output, input, and completion sequence, not just final arithmetic.

The wire batch rejects unapproved module/template, a different port or
scope, and an unknown wire version before invoking either interpreter.
The two valid plans evaluate independently. This is a concrete execution
boundary experiment, not a general Program link ABI or a proof. A wider
design should add first-class input/output signatures and an explicit
value encoding and effect authority contract instead of designating trace
observations as results.

## Linked module cell to Function argument

A separately negotiated linked composition picks an explicit reachable
export and exact defining cell; module evaluation returns it apart from
its observation trace. The pinned TypeScript fixture is not edited. Its
module observes a sibling value of 3 last, but the output cell is 8. The
Function gets 8 as an actual argument (no literal substitution), observes
8 and 9, then returns 18. An authored native control and the direct and
Cap’n Web executions agree on the ordered trace. A legal module rejection
does not send a Function argument. Forged cell provenance, a different port
and an older Function profile fail before either interpreter is invoked.

Only exact fixture artifacts with a single declared binding are admitted.
That check is fixture policy, not production identity or a general graph
ABI; there is no external effect or dynamic host call.

## Queued module to paused Function

This cohort pins the canonical linked queued-await envelope and the shared
sync/paused Function boundary. An explicitly designated module cell yields
6 from one queued module graph; the value becomes the actual paused
Function input, not an observation or an IR rewrite. After capability
negotiation a Cap'n Web start returns one exact-step JSON continuation;
resume with the admitted value returns 14 and observations [6, 14].
An independent authored native schedule and native Function, and a pinned
synchronous Function, supply matching expectations. The final module
observation was 4, confirming that it is not confused with the input port.

A duplicate terminal resume is rejected by the one in-memory fixture
owner. Direct stateless replay rebuilds the result and tape without calling
an effect; it does not publish anything. One output tape per admitted
invocation does not establish crash consistency, durable ownership,
authenticated resumption, or exactly-once external execution.

### Uncertain resume response

The same cohort checks a modeled rejection that executes finally,
producing a throw completion and ordered observations [6, 6]. A truncated
checkpoint, a wrong step, and a well-formed checkpoint containing changed
input are denied by the in-memory owner before publishing or consuming
the step. The stateless interpreter can replay that changed input as a
different modeled context and produces [7, 7]; it does not authorize it.

The fake transport drops a reply after owner completion. The caller sees
a transport error, the fixture owner has already published its one tape,
and trying the same resume again returns a terminal error. Pure replay of
the original checkpoint still reproduces the legal throw and trace,
privately. This verifies the distinction, not response recovery,
authenticated authority, or persistence across crashes.

### Conditional suspension and canonical dynamic cohort

One designated module port supplies 1 or 0, choosing only the corresponding
await label. A malformed instruction in the unselected arm fails the
pinned bounded Function admission before the module emits observations.
The fixture's pure preflight reuses the bounded starter and discards its
provisional pause; it does not publish or dispatch it. Remote completion
matches both the direct interpreter and a native authored control.
In the same batch, the canonical linked bundle-import capability lazily
initializes only the selected module and reuses its namespace. That
program's observation tape is separate from both Function invocations.

### Deferred bundle target and suspended helper

A mixed Cap'n Web batch uses the pinned canonical dynamic-await capability
and the existing paused Function capability. A deferred dependency yields,
lets its sibling observe, resumes before the importing entry proceeds,
and the second import returns the same namespace. The selected helper
suspends; its resumed throw is caught before finally. The unselected helper
never suspends. Modeled Function outcomes match direct and authored native
controls. A forged module cycle and malformed helper handler publish no
observations. The two admitted programs keep independent traces; this
does not implement arbitrary dynamic-resolution authority or external
checkpoint recovery.

### Canonical paired SCC and completion boundary

The canonical paired-SCC capability preserves the predecessor's success
and natural TDZ failure traces and adds the successful live-cell output.
A synchronous stack Function using the pinned common completion algebra
agrees with the tree interpreter and an authored native control on a
caught language throw and finally observations. These travel in one
batch with two independent failures: an arithmetic limit stops before
catch/finally, and an open SCC artifact fails admission. Neither failure
publishes its observations, while the naturally failing SCC retains its
own pre-failure trace as a modeled outcome. This does not establish a
general JS exception, module cycle, or host-effect proof.

## Offline reproduction

Use a local RPC checkout with Bun 1.3+, its installed TypeScript 5.9.3 and
Cap’n Web 0.12 dependencies, and local Git objects for the exact revisions
listed in coexistence-revisions.tsv (no fetch or corpus execution required).
Pass any local `primitives.org.ai` checkout holding the required object:

```sh
PRIMITIVES_REPO=/path/to/primitives.org.ai \
bash experiments/durable-follow-up/run-coexistence.sh
```

The script extracts only predetermined files from those commits into a
temporary directory adjacent to the test, then deletes that directory on
exit. It invokes only fixed hand-authored programs and a fake in-process
HTTP destination.

## Function state-step gate

This separate fixture capability transports one bounded instruction step
at a time, comparing every JSON transition to the pinned independent
Function step reference. It observes operands and frame position, the
entry cell, buffered observations and the return pending during cleanup.
Reordered object keys restore without semantic change. A forged pending
value and unknown capability reject with zero transitions; a terminal
snapshot cannot reopen the in-memory invocation. Final publication occurs
once and matches the earlier pinned evaluator (return 7, tape 3/7/8).

The endpoint owns one exact fixture state. It exposes diagnostic internals,
not a public delegation token. There is no durable checkpoint authority,
cross-process recovery, or Module step claim. The separately versioned gate
leaves the forthcoming Module step pin and typed-source integration open.

### Owner-stepped Module → Function

A negotiated Module job capability exposes each step record, checked
against the pinned direct stepper and full evaluation. The endpoint owns
the Module machine; it accepts no Module snapshot as resumption input.
After exhaustion, the declared live output cell (6, not the last observed
4) becomes the reducer-driven Function argument. A separate Function
capability takes only its current checkpoint and supplied reply and agrees
with the pinned predecessor on selected/cleanup chronology, result 7
and tape [6, 9]. Wrong capability/profile, an attempted Module record
restore and caller-supplied argument are refused. An owner-bound fixture
checkpoint is not a grant of authority or evidence of durable recovery.

The owner-stepped cohort also negotiates read-only Module prefix verification.
A complete valid witness reveals the same fixture result without making the
owner result available or publishing observations; reordering jobs rejects.
The actual owner-driven output (6) feeds two sequential calls to the same
awaited Function helper. Both yield the label delta, but the first site reply
cannot complete the second activation. The final result (26) and observations
(6, 10) match the existing evaluator and authored native control. Publication
remains separate and terminal for each profile; this is not authenticated
checkpoint transfer or durable execution.

The same negotiated fixture route covers three bounded while-loop iterations.
All pauses share a label but have distinct step IDs. Stale IDs do not publish
or consume the current state; the old evaluator and native fixture agree on
return 10 with observations [6, 7, 8, 20].

A separate negotiated bounded-ring operation shares an HTTP batch with an
independent sibling operation. Four-node success (including the outbound
watcher) and five-node language rejection match the pinned native fixture
expectations. The capability admits closed simple rings of 4–8 nodes; this
transport gate exercises only 4 and 5. Wrong capability and an invalid chord
reject without publishing observations.

The Function fixture separately exercises preserving pending continue and
break across paused cleanup, and replacing a pending jump with a cleanup
return or throw. Altered targets fail owner comparison before Function tape
publication. The negotiated linked-chord cohort uses the canonical envelope
and runner, not the standalone scheduler. Success exposes live value 8;
legal rejection and TDZ carry their expected traces without exposed output.
This chord cohort does not assert checkpoint or step support.

The newer chord pin adds reconstructive step inspection, not resumed authority.
The wire replay reports the exact settlement job and live-cell update; it can
reconstruct a complete result without recording any owner publication. A
modified witness rejects and a reconstructed snapshot is refused by full run.

The declared Module value also drives a three-level lexical loop fixture.
Three same-label pauses resume as distinct occurrences, and the native
fixture matches the result and terminal tape. Retargeting a jump to an
ancestor and submitting a nine-level plan both reject without Function
publication. Eight levels were admitted and reached the first pause only;
complete native/transport execution was checked at depth three.

One mixed batch covers the distinct serial-two-await chord capability and
the labeled Function fixture. Successful Module settlement order is entry,
m3, m0. Early rejection skips m0; either rejection suppresses watcher output.
Wrong capabilities cannot execute either profile. The valid labeled ancestor
jump retains the pinned expected tape, while a label/target mismatch rejects
without publication beside a successful sibling. This is serial SCC coverage,
not support for parallel TLA inside a component.

The mixed batch separately negotiates the bounded parallel-chord profile.
Both body reactions precede the two owned settlement jobs, even when either
branch rejects; the independently started peer retains its expected trace
while blocked dependents do not run. Wrong profile tags and replay witnesses
with false pending ownership are rejected without publication. The serial
path remains pinned independently; this is not a general SCC scheduler.

The mixed cohort also checks matrix-based dispatch against direct parallel
dispatch. A descriptor claiming combined reactions for the split-reaction
plan is rejected without entering the publication tape. The labeled-cleanup
cohort confirms two pending outer continues survive suspension, an altered
inner label is refused, and the terminal tape matches authored native logic.

The same common resolver admits deferred bundle and chord requests in one
batch, rejects cross-family descriptors before publication, and agrees with
each direct evaluator. In a separate owner-driven composition, Module value
6 suspends while evaluating the first helper argument; the caller has not
entered the helper. Left-to-right evaluation binds [9, 18], then the helper
suspends; reversing parameters in the supplied checkpoint is refused. The
terminal numerical result 31 and observations agree with native logic.

The mixed cohort now includes the separate bounded two-chord capability.
Direct and indirect paths are both recorded for one waiting parent, which
releases once on success and not on rejection. An unchanged, locally emitted
TypeScript fixture is lowered to the portable Function plan without running
the emitted JavaScript. The caller argument rejection never enters the
helper; the successful body resumes to 49 with observations [5, 10, 19].

The figure-eight profile leaves the outside watcher gated before settlement
and exposes live value 8 only on success. Expected rejection and TDZ publish
their fixture traces but no output. The mixed batch also distinguishes an
omitted helper argument from explicit null and preserves the later argument
assignment before the first default throws. A malformed argument bitmap and
the wrong module capability are rejected before publication.

The same negotiated module dispatcher admits held-out three-lobe rosettes
under the single-await structural SCC capability, with native success and
rejection traces. A legacy and a structural ring return the same outcome.
Over-budget edges, a second await, and a mismatched legacy descriptor fail
before publication; valid results are recorded per artifact.

The structural cohort also negotiates its distinct two-await capability.
Held-out parallel and cross-branch serial cases agree with pinned native
traces; parallel rejection preserves already-started work, and false
one-await or same-body requests publish nothing. In the same batch, a
separate Function uses its post-argument capture and earlier initialized
parameter to bind [7, 7] and matches native return and observations.

The same-body sequential capability exposes start, resume, resume, settle.
It initializes the cell once, gates the parent until the terminal job,
and publishes the live output only after successful settlement. Scalar
default conditionals select only the expected arm; the other input catches
a TDZ without entering the helper. Malformed dormant arms are rejected.

The unified two-await reader re-derives owners, initially ready modules,
and resuspension across all three native scheduling patterns; forged
descriptors publish nothing. The real sequential Module output feeds two
read-only rest activations with arrays [11, 22] and [23, 46], matching
native observations and return. Forged argument counts are refused.

Bounded fixture replies can select the later active owner first, but its
settlement leaves the parent pending and outside watcher gated. Success and
rejection agree with controlled native traces; invalid owners and duplicate
replies are refused. These inputs are fixture controls, not host outcome
authority. Present undefined, explicit null, and absent rest positions are
separate across paused Function frames and terminal observations.

The same-owner fixture adapter binds replies to distinct suspension
occurrences. A stale occurrence is refused before publication, and native
controls confirm both pending and terminal traces. Dense literal spread
keeps explicit undefined in the rest frame; rejecting the spread pause
never enters the helper. No general iterable or host authority is implied.

A negotiated mixed batch exercises both owned intrinsic Promise profiles.
Controlled scalar resolve/reject jobs drain without any external replies.
Only the distinct Function cleanup pause consumes a fixture reply.
Supplying a host reply for either internal path, malformed await plans,
and thenable source are rejected. Module rejection and Function cleanup
traces are checked without evaluating submitted source.

The bounded intrinsic then profile makes callback reaction, await resume,
and module settlement distinct jobs. The fulfill callback transforms the
scalar; rejection preserves it without calling the fulfillment callback.
A separately scoped input pause still consumes exactly the fixture reply,
and external replies cannot advance either internal reaction.

Two-arm intrinsic rules are now covered at the wire boundary. Fulfillment
skips the dormant throw handler; rejection recovery releases the dependent
only at Module settlement. A selected Function throw survives the separate
cleanup pause. Malformed dormant recipes and external replies to internal
reactions are rejected without publishing a result.

The two-stage intrinsic cohort sends exact Module and Function plans in one
batch. Native controls confirm Module rejection/recovery, while the Function
recovers before its separate cleanup pause. Resending an authentic first
reaction as the second is rejected in either inspection path and publishes
nothing; inspection does not confer ownership of reactions.

The same batch keeps the two-stage reader and separately negotiates the
bounded-chain capability for held-out three-stage recovery. No parent
release occurs until settlement. Over-bound chains, unsupported dormant
recipes, and injected host replies fail without publication.

Fulfilled intrinsic adoption adds distinct adopt and forward jobs before
the downstream reaction. Adopted and scalar Module results agree, but the
native timing control finds two extra turns. Stale or host input cannot
advance either adoption phase. Scope is pristine intrinsic fulfillment only.

Rejected intrinsic adoption preserves the rejected scalar through adopt
and forward before the reject handler recovers. Native controls show two
extra turns versus a direct throw with the same result. Unknown recipes,
wrong profile tags, stale jobs, and external settlement are refused.

The bounded Promise.finally cohort matches native terminal behavior and
ordered cleanup roles: restore the original settlement, then adopt. Module
shows ordered jobs; Values exposes those roles in one frontier. The native
pulse sees two extra turns for normal cleanup versus throwing cleanup.
Reordered roles, forged cleanup state, and external settlement are refused.

The fixed Promise.all wire cohort compares native outcomes and per-input
ordering. Early rejection queues one resume; later input cannot resettle.
The Module discards aggregate data and keeps parents blocked through the
resume; the Function projects one scalar. Wrong owner and external reply
inputs fail before publication.

The same batch separates fixed Promise.race from Promise.all. A first
fulfillment wins race despite a queued later rejection, while all rejects.
The loser cannot change the queued resume, and the parent remains gated
until settlement. Wrong capability and forged loser snapshots are refused.

The fixed allSettled profile waits for both reactions and fulfills with
ordered tagged outcomes even after two rejections. Values can project a
present scalar field, including a null reason. Rewritten outcome records,
wrong modes and external advancement are refused before publication.

All four bounded aggregate modes coexist in one batch. Promise.any ignores
an earlier rejection when a later input fulfills and preserves input-ordered
AggregateError reasons when both reject. A reordered reason witness or
checkpoint is rejected and no result is published.

The shared reducer revisions agree on each observed prefix for admitted
intersection inputs across all four aggregate modes. Wire inspection derives
those prefixes from the immutable Module artifact and checks them against
actual scheduler snapshots and the Values scalar-admission adapter. The
inputs stay unchanged and altering a returned payload does not affect replay.
This checks the common bounded core, not identical wire adapters or domains.

Pending race preserves the first arrival and its correlated identity over
Cap’n Web, matching controlled native terminal outcomes. The Module drains
the eventual losing reaction; the Function detaches losing fixture authority.
Neither behavior implies native cancellation or equivalent lifetimes.
Wrong owner, stale occurrence, and late Function replies fail before publication.

The optional in-process Function audit lane accepts one detached loser
after terminal completion, producing only an audit record. It cannot repeat
Function publication, accept caller snapshots, or resume the Function.
Wrong owner, winner, and duplicate deliveries are rejected. This is not
portable custody or process-durable audit state.

Pending any accepts the earlier reversed-slot rejection without settling,
then matches native recovery or slot-ordered aggregate rejection. Duplicate
delivery, stale first replies and forged occurrence history are rejected;
the existing optional terminal race audit lane remains separate.

Pending all preserves operand order despite reverse delivery: the Module
retains its ordered fixture payload and Values projects either scalar. An
early rejection drains the late Module reaction but detaches that fixture
authority in Values. Forged input history or occurrence does not publish.

All four pending modes now have negotiated fixture coverage. Pending
allSettled waits for both reverse deliveries, fulfills after double
rejection, and retains tagged input order. Values projects status only;
rewritten indices and duplicate deliveries cannot publish.

The shared pending reducer matches actual Module reaction snapshots and
the independently pinned Values reducer across all four modes. Inspection
replays ordered fixture journals without changing them or granting authority;
its completion matches native controls. Values and Module retain distinct
admission and late-delivery policies.

A separately negotiated bounded-count Module profile and updated Values
reader were exercised with three inputs delivered [2, 0, 1]. Both preserve
operand ordering and match native all/any outcomes. Invalid count, mode,
index and stale replies do not publish. Older pair readers still run; the
optional terminal race audit test remains explicitly pair-only.

Two sequential Values fixture groups reuse labels but allocate distinct
child IDs. The first result feeds the final computation (12), and stale
child replies or a rewritten historical winner cannot publish or advance
the owner. Module remains on the prior bounded-count pin for this test.

The sequential Module capability now runs alongside the Values groups.
A late first-group loser drains without filling any second-group slot;
the upstream parent remains blocked until final settlement. Premature or
stale occurrence, and rewritten Values history, fail without publication.

The Values overlap fixture stores a future-group settlement without
advancing the awaited PC, capture, or observation tape. The current reply
then consumes both in source order and matches native completion. Duplicate
or swapped group state cannot publish. Module overlap is not yet exercised.

The Module overlap reader now runs beside Values overlap in one batch.
B settles while A stays blocked and no resume is queued. A then resumes,
followed by a distinct B await reaction and one final Module settlement.
Swapped waiting state and rejection deliveries are refused by this scoped
fulfillment-only Module profile.

A separate supervised-overlap profile retains B’s rejection until await B.
The Module does not export or release its parent on rejection; Values passes
the exact reason through the ordered await to catch and cleanup. Native
controls supervise the promise separately; host unhandled-rejection
reporting is outside this fixture guarantee.

A bounded plain-heap Function keeps two aliases pointing at the same ID
across a portable wire snapshot. Resume updates that record and matches
the authored native result. Forged bindings, ID and field contents or host
objects fail before publication; this is not a general heap model.

The own-reference profile preserves two IDs even when both hold 4.
Mutation through the link updates only the target to 7, retaining the
other field at 4 and matching native observations. A forged equal-valued
alternate target cannot resume or publish.

The mixed heap cohort also checks the scoped Module intrinsic binding
profile. Scalar await initializes or writes its defining cell only on a
successful owned resume. Rejection retains TDZ or prior value; the parent
stays pending until settlement and output matches the native fixture.

A two-node cycle crosses the pause as an ordinary JSON checkpoint with
numeric references. Native identity observations and the scoped mutation
match; forged cycle links and an escaped object result are refused.

The intrinsic chain waits through every reaction before binding its live
cell. A rejected chain keeps the old value and exposes no output. The
actual declared successful value 49, not caller input, starts the cyclic
Values Function and its portable heap mutation matches native behavior.

The computed-key heap case resolves the target and increments the captured
value before pausing its right-hand side. The wire snapshot retains that
target and operand, and native replay gives 12. Unknown or forged targets
are rejected without publication.

Adoption and forwarding preserve the Module binding site without writing
the cell. Only the owned resume writes; rejection leaves the prior cell
and exposes no output. The adopted value 49 feeds the computed-heap
Function through its declared port and yields the native result 57.

Promise.all scalar projections 42 and 7 bind at the Module resume and feed
Values deletion/recreation as actual declared exports. The field is absent
while the RHS is paused, becomes present null or 7 only after success, and
stays absent on rejection. Forged projection indices and early recreation
snapshots are rejected before publication.

A bounded array begins with an explicit null slot, then deletion creates a
hole without changing length or alias identity. A paused fill keeps that
hole until resume. Forged occupancy or length cannot publish. Native
observations and final array records agree across the wire.

Both-rejected allSettled fulfilled the bounded tagged aggregate and
projected numeric own reason 7 into its live Module cell at resume. That
declared output, not a caller scalar, starts the Values array-hole Function.
Wrong own field and premature cell write are refused by admission and
frontier checks respectively; native results agree.

Array trim and regrowth retain the same object ID and aliases across short
and grown checkpoints. The truncated tail becomes holes rather than
resurrected elements; a forged resurrected value cannot publish. The
length and observation tape match the native bounded fixture.

The status-specific Module reader exposes string values through its typed
port. The existing synchronous Values scalar port consumes the actual
string and compares it exactly, without coercion or caller input. A
numeric port and the prior projection reader refuse the status plan.
The paused integer-input Function and numeric readers remain unchanged.

Boolean live exports feed the existing Values scalar port without coercion
to integer or string; older numeric and string cases still pass. Array
length -1 is caught as a language RangeError, while valid JavaScript
length 4 exceeds this fixture profile and cannot publish.

Actual declared Module Booleans enter Values through its synchronous
scalar port and select precompiled stepped RHS fixtures without caller
input. Those fixtures produce true/false after a numeric pause, assign
length 1/0, and preserve the Boolean assignment value. A separate null
fixture returns null from the assignment while setting length zero.
Stepped input and resume replies are still integer-only.

The versioned Boolean reply supersedes the earlier fixture-routing control.
Both actual Module exports now enter the same stepped Program as raw
Booleans, with no plan selection or integer conversion. The array is
unchanged before reply; length becomes 1 or 0 while the assignment and
journal retain the Boolean. Caller substitution and replay type changes
are refused; the cleanup still consumes its legacy integer reply.

The dedicated null export preserves the distinction between uninitialized,
fulfilled null, and rejected null. Only fulfillment reaches the existing
synchronous Values port and the direct versioned stepped scalar reply.
The stepped array length becomes zero and the assignment remains null;
caller substitution, mismatched numeric port, and forged replay fail.

Three open-SCC executions start in the same Cap’n Web batch and keep
independent transition cursors. The unrelated ESM sibling progresses
during the tail suspension. Tail rejection cannot start root; root
rejection produces no export. Only successful final settlement exposes 8.
Wrong reader, owner cursor, or caller snapshot is rejected.

The concurrent-sibling capability coexists with both-owner serial SCC
readers and an unrelated operation in one mixed batch. Owner-fixed reply
grants exercise both delivery orders. Tail rejection still allows its
independent sibling to respond. Caller grant replacement, snapshot
injection, and dependency coupling are rejected without publication.

A bounded outer DAG joins the two prior open SCC readers in the mixed
batch. Three replies can be delivered in reverse readiness order. An
alternate source adds a synchronous transitive prerequisite, while branch
observations still wait for stage settlement. Wrong third owner and reader
profiles are refused without publication.

The dependent DAG capability at exact `69178089` coexists in that batch.
Stage is absent from the admissible wait set until sibling succeeds. If
sibling rejects, the previously admitted independent tail still advances,
but stage never receives admission and no export is published. Two legal
delivery orders and the rejection are compared with native Node. A held-out
relay preserves the same dependency through a transitive synchronous module.
Caller-supplied delivery grants and early or unreachable replies are refused.

The caught bundle-import reader at exact `10133956` runs alongside the
previous linked reader. Two separate invocations each evaluate one failing
target once, distinguish another target failing with the same error kind,
and preserve a successful cached namespace. The native witness confirms
the Boolean comparisons and observable evaluation order. On the wire, only
the job class and terminal scalar trace are returned, not an Error object
or a token the caller could use as a settlement. This fixture does not
grant ambient import or establish production owner authentication.

The joined import reader at exact `14bc4ffc` runs one fulfilled and one
rejected invocation beside the caught and prior linked readers in one
batch. Both callers share one evaluation within an invocation but have
separate completion jobs. Fixture traces show no downstream observation
after just the first catch job or even the second; downstream starts in
the join job. Native controls confirm both success and rejection identity.
Wrong reader, target, invocation, and transition are refused. Fixture
delivery stays scoped and server-owned; no host authority is inferred.

The exact `f4574ff3` reader keeps two independent static importers with
the same local alias separate while evaluating one deferred module. The
fulfilled and rejected operations coexist with the caught, joined, and
prior linked readers. After only the first caller settles, the other
binding is still uninitialized and the entry is waiting. Swapped importer
registrations fail exact replay; the wire will not accept them as authority.

The exact `93d3261d` namespace reflection profile is negotiated separately
from the earlier namespace reader but shares its local Cap’n Web batch.
Only resolved enumerable own names are modeled here. Invalid namespace
owners and reader relabeling do not publish results. The native fixture
confirms strict assignments fail without changing the live value, and that
enumerating a namespace whose export is in its TDZ yields ReferenceError
without a trace. No namespace object or generic reflection authority is
sent to the caller.

Separately pinned JSON bundle and import.meta readers coexist with the
previous namespace reader in one batch. JSON's exact type attribute and
bundle member name are checked before publication; observable identity
comparisons match native control without exporting the JSON object.
Metadata exports only logical bundle URL strings and identity comparisons,
not a resolver, ambient path, or metadata object. The caller cannot supply
extra bundle authority. These are distinct bounded profiles.

The canonical JSON linked runner at exact `5bb0b100` now shares the batch
with the standalone generation, logical metadata, and previous namespace
reader. Its ordinary start/terminal step computes observations directly
from owned JSON bytes: unchanged source code observes 37 instead of 8
when only the fixture bytes change. Closed host policy, attribute shape,
and scalar operands are all validated before any result reaches the ledger.

Closed-profile admission is not artifact identity. In the unpinned JSON
fixture route, retargeting a default alias to another equal-byte bundle
member is well formed and changes its identity comparison from true to
false. The receiver-registered route instead admits only the structurally
exact stored artifact for its named owner/profile and runs a copy of that
registration. The admissible retarget and independently compiled alternate
both fail this comparison before entering the runner or publishing. This
local route does not authenticate callers, prove compiler provenance, or
sign artifacts.

The exact `a77a39b2` dynamic wait-cycle reader returns an inspection
diagnostic, not a language completion. Its two-step witness ends with an
empty runnable queue and an observed three-edge cycle. The blocked
invocation publishes no terminal result, rejection, or export while a
successful top-level import and older namespace reader finish in the same
batch. Native control demonstrates the import is still pending at the
fixture checkpoint; the test makes no assertion about host process exit.
Owner, reader, and exact request are validated before execution; replay
inspects a witness but never authorizes execution.

Exact `0b06a3de` distinguishes a hoisted default declaration from a
lexical default expression. In the cyclic early-use case, the declaration
is callable; the expression produces an evaluation ReferenceError after
the consumer's first observation. The expression is callable after
initialization in an acyclic control. The duplicate explicit export is
a source link failure with no request or effects, and a forged equivalent
artifact also publishes nothing. Native Node corroborates all four cases;
the earlier successful top-level dynamic reader shares the same RPC batch.

The canonical linked callable reader at exact `43b7d660` preserves the
same native timelines while coexisting with the prior callable and dynamic
readers. Its pre-start snapshot shows a ready default declaration on an
unstarted exporter, versus uninitialized cells for default expressions.
A call retargeted to the wrong importer-owned cell fails admission without
publishing; the wire exposes only cell kinds, not callable objects.

The owned generator fixture pins `a737f92` and feeds unchanged TypeScript
emission from `37d145f`. Three independent invocation states share the
Cap’n Web batch with an unrelated operation. Native controls distinguish
throw-before-entry, catch-and-yield, active return, and post-completion
next; cleanup deltas remain invocation scoped. Only scalar results and
receiver-owned operation cursors cross the wire. A stale cursor, another
invocation's cursor, and even an authentic replay state are not execution
authority. This does not claim durable state or production authentication.

Exact `161f7422` canonical namespace re-exports share an actual defining
namespace across default and named routes. A mirror namespace reads the
same live value but is not the same namespace. The wire returns only the
native-matched scalar observations. Standalone re-exports and the prior
namespace reader coexist with canonical in one batch; invalid target,
absent path, and incompatible reader fail without publication.

The separate owned delegation lane at exact `485671cf` runs beside the
earlier typed generator lane. The same wire control reaches the inner
catch when it exists, otherwise the inner cleanup precedes the outer
catch. Normal and forced return use the right completion and cleanup order.
Native controls check results and invocation-scoped deltas. Altered nested
state and another invocation's cursor never enter the runner, and no nested
frame is returned to the caller.

Exact `aaee9bc1` quoted exports coexist with standalone quoted and ordinary
namespace readers. Equivalent escaped source lowers to the same decoded
artifact, including the exact-name scalar export port. A duplicate mixed
identifier/string name fails linking before any wire request; an unknown
route also fails admission. Retargeting to another explicitly declared
name that resolves to the same live cell is structurally valid and returns
the same trace on the unpinned reader. The receiver-registered route still
rejects that distinct artifact. Structural admission and authorization
of a specific compiled operation are separate checks.

The bounded async-generator wire fixture pins `f17063d6` and unchanged
TypeScript emission from `4d29e3d`. The previous synchronous reader shares
the opening batch. Two queued next requests stay pending independently in
each lane. Delivering one lane's owned load releases its requests in order,
without settling the sibling; native controls confirm both values and final
cleanup deltas. Cross-owner receipts/cursors, duplicate delivery and an
external attempt to select the fixture reply are refused. No raw frame or
ambient operation is part of the transport.

Exact `4b038cc5` Unicode namespace /2 preserves UTF-16 key ordering and
distinguishes composed and decomposed spellings. The previous /1 reader
returns its unchanged trace in the same batch. An escaped equivalent
compiles to the exact registered artifact, whereas normalization to
another existing explicit name is a distinct operation, refused by the
registered route but observable on the unpinned route. A lone surrogate
fails at source admission before wire encoding or observations.

Exact `3e79c79f` tests both behaviors in one registered canonical graph.
The owner is unstarted while its hoisted callable is ready; the early
route returns 7, then one owner-only write changes subsequent calls via
both routes to 11. Namespace identity is shared across re-export paths
but differs for the mirror. The same batch retains the standalone joined
profile and both earlier canonical readers. No callable or namespace
reference crosses the transport; wrong owner, altered graph, and
incompatible readers publish nothing.

Exact `41000d5` with unchanged typed emission from `a3d8aee` adds an
opt-in async catch reader. A host fixture rejection yields from the first
request's catch and the second finishes; a queued source throw instead
waits for the first successful next, then yields from its own catch.
Native results and cleanup match. The old queue reader runs unchanged
in the same batch. Fixture replies require an invocation-scoped receipt,
and cannot be supplied or redirected through the source-control lane.

Exact `c585185c` checks a typed live namespace port independently from
module lifecycle inspection. Both lanes show producer value 1 and a
waiting entry; port reads still refuse. Only a successful owned resume
publishes 8. A rejected resume remains inspectable, retains the old cell,
and publishes no export. Native traces agree, and the previous dynamic
reader shares the opening batch. Foreign observer, provenance, cursor,
and replay snapshot are refused.

The owned for-await wire fixture pins `19f646e` for the old reader,
`a7964c2` for abrupt close semantics, and `b919015` for unchanged typed
emission. The adapter arms one scoped receipt for each next/body/close and
takes the reply only from the bounded receiver fixture. Break waits for
close; close rejection replaces break, body rejection is preserved over
close rejection, and rejected next has no close. Five mixed lanes match
native traces, including the unchanged older reader's normal exhaustion.
Wrong kind, owner, stale receipt, or caller-supplied journal/reply cannot
settle a request. No iterator or frame crosses the wire.

Exact `c0c7e0a3` exercises a single shared namespace graph profile with
two writers, exact UTF-16 keys, and optional suspension. The registered
async and zero-await graphs share a local batch with the earlier async
reader. The descriptor is derived from the receiver's source artifact;
cross-pairing two valid descriptors/artifacts fails before either runner
starts. A rated value of 6 and an old priced value of 1 are inspectable
while the async namespace output remains unavailable. After owned resume,
the typed price port publishes 8 and the trace matches the native witness.

Exact `2711f37` base-class execution takes unchanged typed emission
from `5c907cf`. Two owned argument receipts and a rejection lane open
alongside the previous generator reader. Neither construction allocates
before delivery. Equal-valued distinct receiver instances expose equal
scalar readings but false receiver equality. Rejecting a fixture at
the adapter exits before the constructor runner, just as the native
await rejection precedes initialization. Only scalar results and
receipts cross the wire, not receiver IDs, objects, or heap snapshots.

Exact derived runner `2c939c0` with unchanged typed emission from
`376f6ed` uses a separate reader alongside the base cases. One receiver is
allocated only after the owned argument arrives. The trace follows base
field, base body, derived field, derived body. Changing only the
super-argument offset changes the same destination fields from [9,21] to
[11,23], with unchanged ordering. Cross-owner receipts and a shape-valid
artifact for the other registration are refused. Rejected delivery exits
before allocation, and only scalar results and event labels are returned.

Exact `d33c1ab6` admits two independently owned awaits in the same shared
namespace graph. Both settlement orders succeed and preserve the native
checkpoints. If the first producer rejects, the independent producer still
updates its consumer cell to 6, but the entry stays rejected and no export
is published. The earlier one-await and zero-await descriptors remain
identical, and the prior reader runs in the same batch. Fixture occurrence,
descriptor, owner and step are scoped; no caller-supplied delivery order or
general async topology is implied.

Exact private-brand reader `1e99527` with unchanged typed emission from
`05a64b9` shares the class batch. Both declarations spell the private
field identically and can hold the same value, but a cross-brand read
still catches TypeError. The wire exposes two scalar reads and the caught
flag only. A separately registered alternate value pair works; substituting
it, forging brand metadata, or switching the reader under the original
registration fails before execution. This is a bounded private-field
fixture, not a general object or reflective brand interface.

Exact `e81354a` with unchanged typed emission from `cb41ad2` adds an
opt-in super-method reader alongside base, derived constructor, and
private brand. Lookup begins at the base method but keeps the same
derived receiver: reads return [5,22] and [11,34] with a derived-method,
base-method trace after normal initialization. Native matches both.
Under the wrong generation or owner no receiver is allocated; recursive
replacement of the source super call is outside the bounded profile.

Exact `12f9e245` keeps the shared reader and prior parallel scenarios while
adding a dependency-derived await sequence. In dependent lanes only the
predecessor is initially pending. Fulfillment opens the distinct second
owner and the entry remains unpublished. Predecessor rejection never
admits the second owner, and either failure yields no export. Native
checkpoints match success and both rejection paths. An early or
post-failure delivery for the inactive owner is invalid, and the receiver
does not accept caller-authored schedules or a parallel descriptor for
the dependent artifact.

Exact inherited-private runner `35a91e6` with unchanged typed emission
from `fcbb2a7` shares the owned class opening batch. The runner has one
receiver and two distinct lexical private slots; calling super reads the
base slot and the derived method reads its own. The default source yields
[9,11]; a different source-selected constructor input and super offset
yield equal values [7,7] without collapsing the slots. Native traces
agree, and opposing valid artifacts are refused under the other
registration. The wire projects only scalar reads and base/derived
event labels, not opaque receiver or brand identifiers.

Exact static initialization `4fd9f86` with unchanged typed emission from
`e095d4b` joins the class batch. The normal static fields and block run
once before two native-matched instance initializations. Abrupt static
completion preserves the first bounded observation [3] and catches 17,
but has no later static observation, instance allocation, or class
publication. Only the scalar result and diagnostic trace are returned.
The receiver owns the fixture selector; caller selectors, callbacks
and extra artifacts are refused, and external source calls do not lower.

Exact numeric reader `a6c4f48` runs unchanged typed output from
`0a8741f` as receiver-registered artifacts beside the prior generator.
BigInt decimals preserve precision, and negative zero, NaN, and both
infinities retain tagged strings through Cap’n Web. A mixed typed-asserted
operation reports a language TypeError, zero BigInt divisor a RangeError;
malformed decimal, unsupported exponent, wrong profile, and valid but
different artifact are refused as admission or compilation failures.

Exact `52176e2c` combines one owned JSON sidecar with two transitive
source importers and the async namespace graph. The combined capability
is distinct from the envelope version and from standalone JSON, which runs
in the same wire batch. Changing admitted bytes from 4 to 7 changes both
initial source observations while the explicit later assignment stays 8.
No typed read succeeds during suspension; rejection publishes no export.
Native traces match the unchanged bytes success/rejection; import attribute,
wrong source scope, wrong capability, and substitution of another valid
artifact under the original registration are rejected.

Exact comparison reader `4dd0ef6` and unchanged typed emission
`be34f87` add /2 primitive comparisons to the same wire batch as /1
arithmetic. Native and wire agree above 2^53: rounded Number is unequal
to the exact bigint, while the exact decimal string compares equal.
BigInt, Number, and string comparisons return actual Boolean results.
The typed frontend may forbid direct mixed types even when ECMAScript
defines the runtime comparison; erased explicit assertions demonstrate
that distinction. Arbitrary object operands, string arithmetic and
nested comparison coercion are outside the profile. Relabeling and
substituting other valid registered operations fail before the runner.

Exact `b05b8b7d` source-site correspondence is checked out of band by
recompilation. Relocated sites, forged await ownership, and a supplied
trace are rejected. Source offsets can change while the exact execution
envelope stays identical; the original mapping nevertheless refuses the
shifted evidence. A different source bundle verifies independently and
can run only under its own receiver registration, not under the first
registration. The wire accepts the exact registered envelope alone and
does not accept or return mapping positions, source text, or authorization
metadata. Verification never creates a fixture grant or installs a
registration. This does not establish source origin or compiler proof.

Exact `f4a91fa` Symbol reader takes unchanged typed output from
`1b4931e` in two registered sessions. Same-description local symbols
compare unequal; same-key registrations within one run compare equal,
while different keys do not. Native controls agree for the scoped model.
Only Boolean comparisons, key strings, and tagged absence cross the
wire; no Symbol, registry, or brand handles are accepted or returned.
Independent exact registrations reject artifact swaps even though each
artifact is valid for its own session. No host-wide registry is implied.

Exact lexical callable `ec78a827` keeps two identical bodies bound to
different immutable module cells. The second closure declaration precedes
its cell initialization; creating it does not eagerly read the cell.
Native matches [7,11,7] and a namespace route observes the original
closure. Changing only the second capture under an independent
registration yields [7,13,7]. Mutable and cross-owner captures refuse;
source-site verification is separate and the wire rejects supplied
mapping evidence. Prior hoisted-callable reader shares the batch, and
no closure objects, environments, or source positions are returned.

Exact `0d1df6b` adds an independently registered numeric parameter factory.
Calling with 7 twice still creates unequal closures; the re-export alias
preserves identity and invokes the original captured value. Native traces
match [true,true,false,7,11,7], and independently admitted source changes
only the second capture to 13. A defining-module call before initialization
returns ReferenceError with no observation or typed output. Prior lexical
closures share the batch. Reordered factory initialization, alternate exact
artifact, mismatched reader and attached source evidence are refused.
Only identity comparisons and scalar reads are returned, not closures.

Exact mutable parameter factory `c8c5b40` advances independent closures
from 7 to 10 to 13, even though their numeric states coincide. The native
observable route yields [10,10,13]. Swapping equal-valued write
provenance fails offline replay, and the wire accepts no replay witness or
mutation command from callers. A separately registered source adds 4
instead and yields [11,11,15]. Both prior lexical readers share the batch;
only scalar trace and typed output cross the wire.

Exact `bf2c094` RegExp with unchanged typed emission from `d935729`
shares the wire batch with prior numeric execution. Native literal
fixtures confirm global/sticky alias mutations to lastIndex, fresh
literals, and failed-match resets. Two independently registered runs of
the same artifact begin fresh. This is the fixed bounded ASCII literal
grammar, not an arbitrary regex engine or callback interface. Unsupported
grammar and invalid binding fail before execution, and another valid
artifact or caller override cannot replace the registration. Only
Boolean and numeric observations cross the wire.

Exact `890bdd55` retains two owned mutable activations across the module
await. Diagnostic projections show two distinct allocations with values
[10,7], then [16,10] after successful resume. Rejection keeps [10,7]
and never publishes a typed export, while lifecycle status remains
visible. Native suspension and final traces agree. The earlier mutable
factory runs in the same wire batch. Only allocation counts and scalar
values are inspected; no closure identity handle, caller snapshot, or
cross-owner receipt can resume the invocation.

Exact `61aa6f0` accessor runs unchanged typed emission from `9dc3513`.
The getter effect precedes the owned RHS request while the stored scalar
is still 4. Success alone sets 9; rejected RHS returns the caught 42 and
keeps 4. An early getter throw returns 12 with only the getter observation
and creates no RHS receipt. Native traces match; a prior numeric reader
shares the batch. Foreign, replayed and supplied frames/values are refused,
and the wire exposes no raw accessor or heap handle.

Exact `78fa4791` distinguishes the async closure body's continuation
from its module caller. A successful body changes the capture from 7
to 10 while the caller's sequence remains 4 and its typed export is
still uninitialized; a rejected body leaves the capture at 7. Neither
publishes before the separate caller job, and rejection never exports.
The earlier capture checkpoint runs in the same batch. Native traces
match both outcomes; a shadowed pause marker, foreign cursor, and
caller-supplied continuation cannot dispatch the owned body.

Exact `c814cc7` logical accessor reader takes unchanged typed output
from `b90ce87` in the same mixed batch as the prior += lane. Nullish
assignment bypasses false and zero with one getter and no RHS grant;
actual null admits one owned RHS and a setter. OR and AND controls
likewise preserve actual Boolean and null values. A genuine prior grant
cannot be sent to a bypassed lane, and the old reader cannot admit a
logical artifact. Native observations match all seven cases.

Exact `0a4721eb` parallel closures use separate delivery, body, and
caller transitions for each owner. Both delivery orders match native
checkpoints. Right rejection closes entry publication but the later
independent left capture still advances to 10 while the right stays 11.
An authentic prior-occurrence receipt from the same lane and a sibling
lane receipt both refuse. The earlier single-body/caller reader still
works in the opening batch; no caller chooses the delivery order or
receives closure handles.

Exact `8fba1d83` adds receiver-owned same-turn delivery on the same
parallel closure plan. Both deliveries are staged before either body;
both bodies update their captures before either caller changes its
sequence. Forward, reverse, and right-rejection traces match native
queueMicrotask checkpoints and contrast with the separately transported
legacy separate-turn schedule. The caller cannot pass a schedule and an
await owner with an unfinished dependency cannot be staged in this batch.

Exact `f4db586` computed compound write with unchanged typed output
from `37bbce8` retains one converted property reference across its owned
RHS. The pinned Bun control agrees: conversion, getter, RHS, setter;
RHS rejection skips setter and a conversion throw skips the grant.
The pinned Node v26.9.0 trace is a diagnostic with a second conversion,
not a parity claim or an alternate contract. The earlier computed read
and ordinary += profiles share the batch. A different retained key
or foreign receipt fails and no raw receiver reference is returned.

Exact `7f2d5c83` keeps distinct immutable call arguments 2 and 5 while
each body waits, then applies the same pure captured-cell transition to
the actual owning activation. Same-turn staging and native microtask
checkpoints agree. A right rejection applies no right write, and the
earlier constant-closure reader coexists unchanged. Changing an external
argument receipt or supplying a separate frame cannot change the owned
arguments; a different valid source plan is also refused. The wire
returns scalar observations only, not resumable frame state.

Exact descriptor reader `39f655d` consumes unchanged typed output from
`2796c53`. All eight writable/configurable/enumerable masks match
native strict write and delete outcomes, scalar values, and key counts;
inspecting the getter descriptor never invokes it. The older compound
accessor shares the batch. The registered wire route returns only
projected flags, scalar values, caught-error indicators, and empty trace.
Different flags, an invalid flag value, an external getter instruction
or the wrong reader fail before execution, not as a language catch.

Exact `b6c54c06` folds each owned scalar reply into its own immutable
closure argument. Right 11+5+9 becomes 25 and left 7+2+4 becomes 13;
right rejection leaves 11 while the independently fulfilled left still
becomes 13. Both deliveries precede writes and both body writes precede
publication. Native same-turn checkpoints and terminal traces match;
the prior argument-only reader coexists. Invalid scalar payloads refuse
at runner admission, and the transport rejects caller-supplied schedules
or values and authentic but foreign same-shaped receipts.

### Registered strict object integrity

Pinned accessor `ad56b94` and TypeScript emitter `bf24c68` route three
unchanged emitted functions through an independently registered Cap’n Web
batch: `preventExtensions`, `seal`, and `freeze`. Strict Node controls
verify distinct write/add/delete TypeError flags, extensible/sealed/frozen
flags, remaining keys, and stored scalar values. The earlier own-descriptor
reader stays in the same batch with an uncalled getter. A structurally valid
alternate mode, malformed artifact, wrong reader, and caller-proposed object
state all fail without observations. This covers the bounded own-data
fixture, not general object-internal methods or descriptor authority.

### Registered grouped closure numeric expressions

Exact module checkpoint `5ad5df27` uses the normalized bounded addition tree
inside owned closure frames. Two authored groupings are checked at their source
sites and their wire traces match the pinned strict Node fixture, including
partial rejection and delayed publication. A valid regrouping landing the same
scalar output cannot substitute for the registered artifact. The prior constant,
argument-only, and argument-plus-reply runners remain independently selectable
in the same batch. This is not arbitrary arithmetic, coercion, or a grant for
caller-supplied reply schedules or state.

### Composed own descriptor and integrity

Exact accessor `8b50af4` and emitter `bdb7ebe` test the composed reader beside
the independently pinned standalone descriptor and integrity readers. The
same nonenumerable own property starts at 3 in both cases: sealing allows the
write to 8, freezing raises strict TypeError and retains 3. Neither permits
deletion or addition, and neither exposes the property through Object.keys.
Native Node and local wire agree exactly. A valid plan from the other mode,
a malformed descriptor flag, a legacy format in the composed lane, and
caller-proposed state all refuse without observations; only data summaries
cross the wire.

### Owned conditional closure expressions

Exact Module checkpoint `20ce96f7` negotiates conditional expressions apart
from the prior grouped-addition reader in the same Cap’n Web batch. The
authored opposite conditions select distinct arms and report their actual
ordered scalar reads. Both fixture deliveries occur before any capture
write. Node corroborates the ordered observable trace and terminal scalar;
the stepper reports the internal read ledger. A malformed inactive arm,
a valid alternate dormant branch, mismatched readers, and caller-proposed
branch/reply control all fail without running the registered action.

### Frozen own accessor

Exact `a97649f` runner with `30ecd95` TypeScript emission keeps the own
setter operative even though the own data property stays at 4 and the
accessor cannot be reconfigured. Two independent frozen receivers write
12 and 7 into their separate captured scalar state using `this.p`. Strict
Node matches the wire summaries, which contain no receiver, descriptor,
or callback handles. Both earlier data integrity readers run in the same
batch; alternate valid input, malformed artifact, wrong reader, and
caller-proposed receiver/handler all refuse before observations.

### Owned scoped lexical statements

Exact `a4b0da64` typed closure IR introduces a scoped local declaration
and conditional assignment. Wire observations separate lexical init from the
conditional write and from the outer capture write. Node corroborates
visible trace and terminal success or fixture rejection, not internal
cell activity. The prior grouped and conditional readers still run in
the mixed batch. A shape-valid edit to a dormant branch has the same
tested direct result but is not an authorized substitute. Caller local
state and crossed readers reject before publication.

### Owned pre-await local retention

Pinned `c7bab296` retains two distinct scoped locals in server-owned
closure activations across fixture delivery. Neither delivery writes a
capture; only the chosen body continuation writes it, without a second
initializer. The rejected invocation drops its own frames without an
export. Its independently fulfilled sibling still writes. Native strict
Node confirms the visible success and rejection traces; the wire
projects only numeric snapshots and owned cursors, never resumable
frame data. An authentic foreign cursor and a stale cursor are refused.
The previous post-await reader still runs in the opening batch.

### Frozen computed setter with owned RHS

Pins `4208f1f` and `d7a6835` drive unchanged TypeScript emission into
the computed frozen setter reader. The receiver-owned checkpoint reports
prior and captured value 2 and frozen data value 4 before RHS completion;
it does not export the property reference or grant caller state authority.
Fulfillment calls the setter and returns captured value 14; RHS rejection
or conversion throw keeps it at 2 and never calls the setter. The earlier
computed-write reader remains in the same batch; its genuine grant is not
interchangeable. The ordered fixture matches native Bun, not a blanket
Node parity claim: the separate earlier controlled comparison documents
Node v26.9.0's extra success-path coercion. This is an in-memory fixture
with validated checkpoint reconstruction, not durable or exactly-once
execution.

### Sequential owned closure awaits

Exact `4d0537da` opens one bounded closure invocation with a retained
local initialized to 3. The first fulfillment updates it to 7 and
creates occurrence 2 while the outer capture remains 7 and no product
output is ready. Only the second successful continuation can take the
capture to 16 and allow publication. First-occurrence rejection never
reaches occurrence 2, while second-occurrence rejection leaves the
already advanced local but publishes no value. Native fixture traces
and delivery checkpoints match. A genuine earlier permit and another
invocation’s current permit are refused; fixture scheduling is owned
by the receiver. The earlier parallel-retained reader is still
negotiated in the same opening batch.

### Own-key projection wire

Exact `39bbc64` own-key semantics and `e2ef615` unchanged typed
emission match native Node for own names, enumerable names, and reflected
keys mapped to safe scalar labels. Only canonical array-index strings sort
numerically; leading-zero strings and the 2³²−1 boundary retain insertion
order. Two distinct local symbols with the same description stay distinct,
and a separately registered Symbol.for comparison changes only the
projected Boolean. A valid alternate index and a valid alternate registry
key both fail receiver-side artifact matching. Descriptor readers remain
available in the same batch, with no raw Symbol or object authority.

### SameValue descriptor redefinition wire

Pins `0e5b06d` / `d8b59ae` preserve the input tags for NaN, +0,
and −0 until native-equivalent SameValue comparison in the receiver.
The closed wire projection returns only Boolean outcomes: a compatible
Object.defineProperty is accepted, an incompatible one catches a
TypeError, and Reflect.defineProperty reports true for locking and
false for reopening without throwing. These language outcomes
are distinct from rejected artifact/profile boundaries. The earlier
descriptor and own-key readers share the batch unmodified.

### Ordered third closure occurrence

Exact `6248ede7` negotiates a separate three-stage capability beside
the two-stage reader. The first body continuation updates the local
3→7; only the second successful continuation changes it to 10 and
makes occurrence 3 eligible. The outer capture remains 7 until the
third fulfillment completes it to 22. Second-stage rejection never
admits occurrence 3 and has no publication. Receiver checks reject an
early fabricated third occurrence, a genuine stale second permit,
another owner's real third permit, and explicitly supplied reply data.
Native fixture traces and pre-delivery checkpoints match.

### Source-guarded closure await

Exact `e7a0f2c` compiles one source artifact and runs it with three
receiver-owned fixture schedules. Skip emits the complete edge and no
second pending occurrence, yielding 10. Take emits the suspend edge
and may accept its own occurrence 2, yielding 15 only after settling.
Reject reaches the same occurrence but yields no export and keeps
the original capture 7. An authentic permit from take cannot be used
in skip; a forged skip occurrence and caller branch options never
gain authority. Native Node traces and await counts agree. Earlier
two- and three-stage linear readers run in the same opening batch.

### Inherited setter receiver and data shadowing

Pins `0d3bd60` / `099787c` use the inherited setter on two
registered programs whose receiver shadows inherited data with 0 or 8.
The setter adds 5 to the actual receiver's value, producing 5 or 13;
the prototype stays at 2 and never gains an own property. The inherited
non-writable value stays 4, and strict assignment fails. Native Node
validates only the scalar and key summaries that cross the wire.
An authentic differently configured receiver artifact, malformed
parent, wrong reader, or caller prototype state is not admitted.
Independent frozen-accessor and descriptor readers remain in the batch.

### Joined closure source sites

Exact `f257ed65` distinguishes runtime occurrence from stable source
site. Skip visits (1,1) then (2,3); take visits (1,1), (2,2), (3,3);
optional-stage rejection visits only (1,1) and (2,2), retaining the original
capture without publication. Receiver-owned permits match both coordinates:
a genuine (2,2) taken receipt cannot substitute for the skip lane’s (2,3),
and copying the wrong site onto the skip lane’s real receipt still fails.
The owned stepper supplies the source site from the active frame. Node
corroborates visible traces; the earlier linear and guarded readers
retain their own artifact/capability gates in the same batch.

### Reflect.get lookup and explicit receiver

Exact `3b0b653` / `6404841` pins distinguish inherited descriptor
lookup from accessor invocation through the wire. The two-hop getter
sees inherited 5 on the implicit leaf receiver or own 9/0 on the
explicit receiver. An explicit receiver does not change the inherited
data descriptor’s value 5. Adding leaf data 7 leaves middle 5 and base
2 unchanged. Native Node agrees with the scalar and key summaries; no
prototype, receiver, or callable handle crosses the boundary. Earlier
inherited-set and descriptor readers share the batch unchanged.

### Bounded closure await backedge

Exact `bed85574` loop site 1 is visited with fresh occurrences 1 and 2
or 1 through 3 under separately registered authored bounds. The loop
ledger shows the remaining fuel, and Node matches visible output and
await checkpoints for 2, 3, and rejection at 2. A genuine earlier receipt
for the same site, a foreign receipt, a changed site, and caller reply
data all fail. No third occurrence is eligible after rejection and no
further permit exists after termination. Earlier guarded and linear
readers share the batch without accepting the loop artifact.

### Reflect.set with explicit receiver

Exact `bf9a340` / `f191a98` match strict Node without exporting a
receiver or prototype object. The inherited setter reads caller-model
receiver data 9, stores 13 on that explicit receiver, and a separate
data write sets its value to 6; the lookup base stays at 2. A fixed
receiver cannot gain the inherited data property, and a locked
receiver keeps 11. Reflect.set returns false for each refusal while
ordinary strict assignment catches TypeError. Reader crossover,
alternate valid registered inputs, malformed receiver data, and
caller receiver/key proposals refuse before observations. Reflect.get
and the earlier descriptor reader still work in the same batch.

### Owned loop break and continue

Pinned `89da83d5` admits the explicit authored control edge. At
occurrence 2 both break and continue leave the local at 5. Break ends
the loop with output 12 and no third permit; continue makes the third
occurrence eligible, then applies its update and outputs 17. Rejected
occurrence 2 leaves capture 7 and produces neither a third permit
nor output. Native Node corroborates the visible traces. Internal
step signals distinguish the skipped update, terminal/stale and
foreign permits are refused, and the old linear, guarded, and bounded
loop readers still share the batch.

### Awaited cleanup and pending completion

Exact `fd424425` separates the body and cleanup sites (1 and 2).
Even when body rejection is pending, the admitted receiver owns a
genuine cleanup permit. Cleanup success preserves the body rejection;
cleanup rejection supersedes it and is the reported cause when both
reject. Only all-success reaches published scalar 16, and all four
paths resume the caller once. Strict Node confirms visible behavior and
delivery order. Wrong, foreign, or stale permits and caller-supplied
cleanup state are protocol refusals, not language completion. The
earlier bounded-loop profile remains in the mixed batch.

### Owned prototype replacement

Exact `9a9ee4a` / `0941cca` verify replacement, lookup, and shadowing with
fresh locally owned fixture objects. Creating a prototype cycle throws.
On the nonextensible leaf, reapplying the exact prototype is successful
but applying a different same-valued prototype returns false. The native
Node control and wire return only scalars; no raw object, prototype or
authority escapes. Alternate exact registrations and caller-proposed
prototypes are refused; prior Reflect.get and descriptor readers run
in the same batch.

### Pending source return and awaited override

Exact `5db81769` adds a distinct pending-return capability. Both
variants retain source return 7 (or a rejection at body site 1) while
the export cell remains uninitialized. A fulfilled ordinary cleanup
preserves return 7 or the rejection; an authored finally return
substitutes 5 even for a pending body rejection. Cleanup rejection
wins over both pending return and body rejection. All six native Node
traces match, no captured parameter changes, and a caller cannot
rewrite a pending completion or use another lane's cleanup permit.
Prior `fd424425` body/finally still runs in the opening batch.

### Map SameValueZero and insertion order

Exact `a20d554` and `3b95768` exercise unchanged typed Map input
through local Cap’n Web. NaN and signed-zero updates preserve their
key positions; zero is canonicalized positive, and text "0" stays a
distinct key. Delete/reinsert changes position compared with updating
in place. Node matches the ordered key snapshots, tagged missing and
NaN values, and scalar observations. Neither live Maps nor iterators
are published. Unsupported iterable and object-key source refuse
before execution; receiver registration rejects altered artifacts,
invalid tags and state injection. The prior exact BigInt/NaN/−0
numeric codec still runs in the same batch.

### Source throw versus equal pending return

Exact `ec383c94` keeps return 7 and thrown scalar 7 distinct while
cleanup is pending. A preserved throw reports source site 1, an authored
cleanup throw replaces it with scalar 5 from site 2, and an authored
cleanup return can recover to an export of 5. Fixture rejection
remains a different completion with its delivery site and no source
throw origin. Native Node corroborates seven visible traces/reasons.
Only scalar completion data crosses the wire, not Error handles.
Caller edits to the completion and cross-reader/receipt attempts
are rejected; the earlier pending-return reader remains available.

### Run-local Map object keys

Exact `2eb518c` / `8825684` keep equal-shaped objects distinct.
An alias overwrites only the selected original entry, which native
Node confirms for aliases to either object. Wire key labels are
scoped to a single observation: repeating a run may reproduce the
same labels, but does not establish equality or a reusable handle.
Feeding a genuine label back in as a key artifact or caller state
fails. Unknown references, object values, and crossed readers are
also refused. The scalar-only Map and signed-zero numeric reader
remain in the same batch.

### Awaited source catch ownership

Exact `b62594d5` normal return 7 never creates a catch permit.
An authored source throw and a numeric fixture rejection both bind
the value 7 and admit the catch await, but retain separate source
origin versus fixture site. Successful handler yields 9; rejection
at the catch await has no export. Strict Node matches all four traces
and delivery counts. A real catch permit cannot be used by the normal
lane, forged binding and caller scheduling refuse, and malformed
fixture admission is not a caught language error. Earlier finally and
source-throw readers are retained in the same batch.

### Live Map iteration over owned pause

Pins `6b54d65` / `dffc741` preserve the iterator position after
the first key a. The wire projects cursor 1 and the original key
snapshot a,b,c but does not publish the iterator, table, or complete
result. Receiver-owned replies 9 and 17 give a,c,b,9 and a,c,b,17
respectively, then done. Native Node confirms neither settles before
the reply. An authentic foreign permit, wrong/stale receipt,
checkpoint mismatch, caller state, and attempts to export the iterator
all refuse. Scalar and object-key Map readers coexist. The local
runner reconstructs its validated checkpoint; this demonstrates
neither persistence nor exactly-once delivery.

### Composed catch and finally join

Exact `90d82923` holds one cleanup source site (3) at runtime
occurrence 2 when the body returns normally or occurrence 3 after
the catch handler. It never publishes the terminal port or emits a
closure-result write before entering cleanup. A genuine catch permit
at (2,2) is not a cleanup permit at (2,3). Native Node confirms
normal, source-throw and fixture recovery, catch and cleanup
rejections, and authored cleanup override. The earlier catch and
finally readers remain separate capabilities in the same batch.

### Bounded overlapping byte views

Exact `dec3e4f` / `5d7c696` wire two Uint8Array views sharing
one fixed four-byte buffer. Node agrees that writing 257 or −257
through the full view yields 1 or 255 in the overlapping subview.
The subview's write at its own index 2 is ignored, even though the
corresponding underlying byte exists; its read returns a tagged
undefined and the fourth byte stays 0. Wire output is only copied
bytes/scalars; wrong reader, artifact, bounds and caller buffer/view
reject. The older tagged numeric reader shares the batch unchanged.

### Nested owned handler stack

Exact `ba0622d2` checks body→inner-finally→outer-catch rather than
assuming the flat catch/finally order. The runtime has two handlers
initially and one while suspended in inner cleanup; a genuine outer
permit is not issued until the inner completion is settled. Replay of
the receiver's own prefix projects the same next inner delivery but
cannot be used as a permit. Final return and cleanup return override
skip outer catch, while outer catch binds the exact surviving source
or fixture cause. Six strict Node traces match. No early publication,
no stale/foreign permit, and no caller replay witness authority;
the earlier flat reader remains in the opening batch.

### DataView endianness over owned bytes

Exact `914ec30` / `062a405` distinguish endian interpretation and
actual shared bytes for both byte orders. Offset 2 refuses within the
three-byte view despite available underlying backing bytes and leaves
the buffer unchanged; in-bounds offset 1 writes visible bytes. Strict
Node agrees, and Uint8 reads outside the full length remain tagged
undefined. Only copied scalar observations cross the wire: attempted
source transfer or caller buffer/view/transfer requests are refused.
The earlier bounded Uint8Array reader shares the opening batch.

### One bounded stack for two finally scopes

Exact `9cade327` unwinds two source-scoped cleanup handlers with
distinct sites 2 and 3. No output is visible after inner cleanup,
whether it fulfills or rejects. An inner rejection at site 2 is
retained if outer cleanup succeeds; outer rejection replaces it at
site 3; an authored outer return overrides a source throw. Native
Node checks all five paths. A site-2 permit cannot advance site 3,
read-only prefix inspection cannot advance either, and a terminal
permit is refused. The same checkpoint also runs the earlier nested
finally/catch fixture beside its original reader in the same batch.

### Owned resizable byte views

Exact `25b17a5` / `e82ecbd` use bundled ES2024 ArrayBuffer
declarations only as an explicit checker input; emitted ES2022 source
is unchanged and its sidecar never grants receiver authority. A
typechecked transfer still fails lowering. When shrinking to two bytes,
the fixed view goes out of bounds while the tracking view still sees 7;
only the tracking write lands. Regrowth zero-fills truncated bytes:
99 does not reappear. The separately registered no-shrink fixture
retains 99, but cannot substitute for the shrink artifact. Native
Node verifies both, and earlier Uint8Array/DataView readers coexist.

### Pending loop control crosses owned cleanup

Exact `0447633e` holds break, continue, or a body rejection at
cleanup site 2 / occurrence 4. The third iteration's site 1 permit
does not exist until cleanup settles and the pending continue
actually crosses the backedge. Successful break ends with 19;
continue produces 30 after its third body and cleanup. Body
rejection survives successful cleanup, while cleanup failure
supersedes the pending break with a site-2 rejection. No output
is exposed at the pending frontier, and read-only replay inspection
or forged, stale and cross-lane permits cannot advance it. Four
native Node traces match. The earlier no-cleanup loop-control
reader remains available in the same batch.

### Normalized closure continuation graph

Exact `adc76281` uses the host-neutral continuation graph for a
combined conditional update and guarded continue, yielding 19 with
local actions set 3→7, continue 7→7, set 7→12. The earlier authored
loop-finally artifact remains structurally identical and keeps its
capability; the normalized runner reproduces the full predecessor
wire result (30) and the same cleanup frontier as the old reader.
Native fixture traces match both lanes. Replay is an inspection of the
next owned step, not a reusable receipt. No graph fields or authority
are added to the earlier public artifact shape.

### Own object spread as data creation

Exact `e960daa` / `d00de08` spread two locally registered sources
over an existing target setter. Node agrees that the source getter
runs exactly once, no setter runs, the copied property is writable,
enumerable and configurable, and the hidden property is absent.
Integer-like keys sort before the retained string order. A later
explicit z write wins. Only scalar values, flags and keys cross
the wire; valid alternate receipts cannot substitute and no caller
object or accessor is accepted. Earlier frozen and descriptor
readers share the batch.

### Unified continuation graph: nested handlers and loop cleanup

Exact `ae501251` admits nested handlers and loop cleanup through
one finite checked continuation contract. The older authored
fixtures compile to byte-identical serialized artifacts and
preserve their reader capabilities. Their exact old and new
wire observations agree in the same batch. The new two-cleanup
source can hold return 8 or inner rejection 11 before entering
outer cleanup; an outer return supplies 6 in either case, while
outer rejection 13 replaces the pending result. Strict Node traces
agree. Invalid handler stack ordering, mismatched artifacts/readers,
caller graph state, and replay as a permit refuse. The intermediate
export stays uninitialized until the owned outer settle.

### Sparse array spread

Exact `2452b83` / `ac9c5d0` wire shallow array spread with a
bounded cursor. A source hole is absent but the copy has an own
undefined element; the copied null remains null after changing the
source slot. The copy has a different array identity, but its two
references to the child remain aliases and see the child mutation.
Identity crosses the wire as booleans only. Native Node agrees on
two registered scalar variations. Generic iterator syntax, alternate
or malformed artifact, caller handles and crossed readers refuse.
Earlier array-length and object-spread readers coexist.

### Shared staged graph compatibility cohort

Exact `13676e9c` tests ten existing staged source variants in
one receiver batch. Original and latest compilers yield identical
serialized envelopes and unchanged reader capabilities; old and
new readers return exact matching complete results. The cohort
covers linear stages, guarded await, site join, repeated loop,
loop/finally, finally and pending return, catch, catch/finally, and
nested handlers. A newly authored fixture-reject catch transforms
7 and its reply 2 into 10, including native Node checkpoints.
Its admitted catch graph rejects out-of-budget steps. The old
parallel one-shot still works but has no continuation graph;
neither caller-supplied graph nor a crossed artifact/reader
grants authority.

### Direct closures in the shared continuation gate

Exact `5ebcb332` puts previously separate direct async closure
bodies under a terminal, one-site continuation graph. Six prior
source maps and envelopes serialize exactly as before, and the
prior readers and new graph return the same outcomes. All six
native parallel timing branches still match, including separate
turns and same-turn microtask checkpoints. The standalone held
argument produces 16 on fulfillment or leaves capture 7 on
rejection, with distinct body and caller jobs and an unopened
export before caller continuation. Unsupported occurrence/input
and caller-supplied graphs or crossed artifacts are refused.

### Mixed synchronous and asynchronous callable initiation

Exact `f5046281` runs a synchronous closure next to a suspended
async factory in one graph. While the async body still holds its
distinct capture 7 and the entry export is uninitialized, the
synchronous sibling has already emitted 3. Async success updates
only its capture to 16 before the separate caller job; rejection
keeps 7 without export. Node verifies both pending and terminal
traces. Sync mutable and async-only older source maps and envelopes
serialize unchanged, and old/new full results coexist in one
batch. No caller-selected invocation identity, swapped reader,
artifact, or foreign/late receipt is accepted.

### Source-owned choice between closure cells

Exact `c3da6c80` runs two authored selector assignments through a
negotiated closure-choice capability. Selector 2 writes left 3→5
before separately invoking left 5→7 and right 8→10; selector 7
writes right 8→10 before separately invoking left 3→5 and right
10→12. The first call never mutates the unselected cell. Native
Node traces agree. The unrelated async export stays uninitialized
until its caller resumes. No caller selector or callable, forged
self-reference, alternate artifact, or foreign permit is admitted.
The earlier mixed graph has byte-identical source mapping and
continues to work in the opening batch.

### Nested lexical allocation driven by the owned reply

Exact `f132dda` projects allocation diagnostics, never the
new callable or a usable grant. Both same-turn replies are
delivered before allocation or capture writes. The successful
right/left resumes allocate independently and use only their
own 9/4 inputs, changing captures to 20/11. If the right reply
rejects, right allocates nothing and remains 11; the independent
left body still completes and the entry exports nothing. Native
Node traces, delivery points and the first microtask checkpoint
match. A caller cannot submit an allocation request or use the
other lane's receipt. The earlier scalar-reply artifact and
source map remain byte-identical with matching old/new output.

### Retained nested callable through two owned awaits

Exact `2425f5ce` exposes a count of one retained callable after
the first owned reply and while the second is pending. No callable
name, captured value, or reusable handle is returned. Successful
second body consumes the retained callable and changes capture
7→10 before the independent caller publishes, while a rejected
second body drops the retained allocation without writing or
exporting. Native Node trace and delivery checkpoints match.
Authentic foreign-lane and previous-site permits, wrong site,
and supplied diagnostic count refuse. The earlier immediate
nested allocation reader remains available in the batch.

### Symbol-keyed own spread

Exact `04ce3e8` / `c4e4624` preserve two distinct local symbol
keys with the same description and copy the registered key in
insertion order. The registered alias reads 3 when its name matches;
a separately registered different alias reads tagged undefined.
The hidden symbol is not copied; no string keys appear in Object.keys.
Flags, scalar values and three safe labels match native Node.
Raw key projection and caller-supplied symbol or registry state fail
admission; alternate valid artifact cannot be substituted. The prior
ordinary object-spread reader remains in the opening batch.

### Bounded self-recursive closure frames

Exact `0ac8696e` registers authored depth-2 and depth-3 calls
and checks decreasing recursion before any frame is entered.
Native Node verifies emitted public scalars, while the model's
separate frame ledger checks left literal-before-call and right
literal-after-return order and fresh arguments. Depth 4,
nondecreasing source, forged depth, caller fuel/argument, and
valid other registration cannot authorize a run. The prior
mixed callable and nested reply callback readers coexist as
byte-identical predecessor artifacts.

### Bounded ordinary calls

Exact `6d41610a` registers ordinary leaf g and callers f and h.
Node confirms public trace and terminal result for two authored f
literals. The separate model ledger shows f's literal before g
and h's literal after g returns; each call sees its own argument.
An invalid callee/self-retarget fails admission, and neither a
valid alternate artifact nor caller-proposed frames or callable
coordinates can substitute. The predecessor bounded recursive
artifact and source map remain byte-identical, with the old/new
reader results equal in the same batch. This is the bounded
ordinary shape, not unrestricted call dispatch.

### Live Array.values cursor across resize

Exact `23c56c4` / `5cd088d` run all admitted compact lengths
0–4 across the same receiver-owned pause. Native Node confirms
that a hole yields tagged undefined with done false, while
exhaustion persists after later growth. At length 4 the live
cursor instead continues through expanded holes and sees the
new value. Pre-resume observation includes only first/index/done
and the owned permit, not a cursor object or table. Wrong or
foreign receipts, stale authority, alternate artifact, unsupported
source keys or length, and caller resize/state refuse. Older
array spread and scalar Map profiles share the opening batch.

### Observable ordinary operand and call order

Exact `f80eb9eb` wires the admitted numeric observation marker
sequence, not general host effects. Native Node confirms argument
and operand order, including left observation before calling g
and right observation after g. Two registered artifacts differ
only in a visible marker (40 or 41), produce the same scalar 13,
and cannot substitute for each other. Synthetic host calls and
mutated observation data fail before any output. The earlier
pure ordinary and bounded-recursion readers remain byte-identical
and retain their results in the same batch.

### Four-frame call DAG

Exact `29fbf9bc` runs top→f→g→leaf and a separate direct g
call under the same bounded, source-owned reader. Node confirms
the complete scalar trace and final value 25 for both authored
markers, while the model frame projection identifies the four
ordered call entries separately. A fifth frame, non-prior callee,
crossed reader, or valid alternate artifact cannot authorize a
run; the caller cannot supply observations. Earlier ordinary and
observable-call reader contracts remain byte-identical and run
unchanged in the same batch.

### Owned argument spread across a leading await

Pins: Values `abce727a49f083bee9044a6482308f5b68a088c2`, TypeScript
`b4b6511103ae8111f4dceebc671a64413b99af22`. The unchanged TypeScript
emission is lowered but never evaluated as source. The registered local
Cap’n Web batch holds two distinct receiver-owned replies (0 and 15),
alongside the previous live Array.values reader. Before the reply, only
the leading request and initial third scalar are visible. The leading
assignment completes before argument collection; the hole becomes a
present undefined argument, the explicit null stays null, and the trailing
push grows the source without contributing another spread argument.
A separately authored native control observes lead, trailing, then call.
Foreign/spent receipts, caller-supplied reply state, and valid alternative
unregistered artifacts are refused. Results are ground observations only;
the receiver never exports an array identity, callable, or iterator.
This does not test generic iterable argument spread or production custody.

### Paired call operand order

Pin `4de9485c4b38979576443e9199def1591885c614`. Two separately registered
source variants swap the call operands; the equal scalar result does not
mask distinct observed left-to-right traces. The same local Cap’n Web batch
retains the byte-identical prior DAG and observable-call compiler outputs
and their exact projected outcomes. Wrong reader selection, a caller-supplied
mode, and cross-registration of the valid alternate artifact are refused.
Only scalar trace/output projections cross the wire, not callable identities.

### Conditional ordinary call selection

Pin `2685a34b761e394ad90883b10e53d82e0756f9d0`. Native controls exercise
both arms and a separately registered alteration to the false operand.
The false-arm edit changes only the false-case trace; true cases and the
exported scalar stay the same, but a valid changed artifact cannot run
under the original registration. Prior paired and ordinary call profiles
coexist in the same local batch. Only scalar observations leave the runner.

### Common typed ordinary-call tree

Pin `6739d92fd781640a893fd6dfe9e69e7b63480565`. Native trace controls
cover a pair of left-to-right calls in one arm and a call-valued argument
in the other. A separately authored false-arm change changes only its
trace and leaves the final exported value equal. Both arms must validate:
unknown source callee and a forged return-type mismatch fail before
stepping or publishing. Prior conditional, paired, and ordinary plans stay
byte-identical with unchanged projected outcomes in the same local batch.

### Sparse spread into strict defaults and unmapped arguments

Pins `a662ecb5de1c62fa94d4055b2cb75fdd97ecbf7a` and
`b10da6b9fb4220e66d030ce5504a8a0e5cf8333d`. The local receiver lowers
unchanged checked TypeScript emission and compares projected output against
a separately authored strict native control. Sparse spread yields present
undefined argument slots, omission leaves slots absent, explicit null
skips defaults, and the second default sees the first parameter's default
before the parameter is overwritten. Neither that overwrite nor a changed
write value modifies the original argument slots. Legacy owned spread and
Array.values results are identical in the same batch. No raw arguments
object, cursor, callable, or array identity crosses the wire.

### Single initialization of lexical call bindings

Pin `d688d758cbbef656b7854e9f61d3181465d7ee52`. In three ordinary
invocations the local initializer calls once despite two uses in the
next initializer, and both local values feed the return. Internal
initialization events are verified receiver-side; only scalar traces and
output cross the wire. A separately authored local-variable rename has
identical native behavior but is accepted only in its own registration.
Self/forward reads fail admission. Prior expression, conditional, and
ordinary artifacts and source maps remain byte-identical in the mixed batch.

### Private lexical writes in the common call tree

Pin `6a0ffb339c1259946e8bdffd8a58b01ea94a9dac`. The receiver-only
trace shows one call to initialize, the RHS call, then local write and
copied read, independently for each invocation. Wire scalar outcomes
match native JavaScript. Immutable assignment and malformed trees fail
admission; an equivalent renamed artifact can run only in its own
registration. Earlier lexical binding and ordinary-call artifacts remain
byte-identical with equal projected outcomes in the same mixed batch.

### Lexical shadowing and restoration

Pin `18dfc2a105f9f0515d733d5db090f0de2a5a7424`. Separate numeric cells
with the same spelling initialize in order. Reads in the inner block
use the inner cell and reads after the block use the unchanged outer
cell. Native tests for original and renamed sources agree with both
registered wire runs. Native self-reference throws ReferenceError after
earlier effects; the bounded compiler instead rejects it before any
execution. A malformed attempt on the wire publishes nothing. Earlier
call and mutation readers coexist and retain exact artifacts.

### Caught lexical TDZ

Pin `619bd35cb147caf984c1d41422af900a078049c3`. The opt-in profile
retains earlier observations, raises a modeled ReferenceError before
starting the failing argument's callee, enters catch, then uses the
unchanged outer binding. Ground outputs agree with separately authored
native controls; malformed binding references remain admission errors,
not language exceptions. The older profile continues to reject its
uncaught TDZ at compile time. Older success artifacts coexist unchanged.

### Nullish destructuring versus missing own properties

Pins `42a5a66918a061ddaffdf81ce118e79783808fe3` and
`31d633878e482dd204828aecde97f086dde90e54`. Nullish inputs trace no
initializer effects and produce a caught TypeError flag with the outer
value unchanged. A missing own property invokes both defaults in order;
own null and zero bypass them. The unchanged typed emission is lowered
without source execution, with output compared to a separate native
control. Earlier frozen accessor and object spread readers coexist;
only ground result/trace snapshots travel. Caller-selected sources and
valid but unregistered alternate artifacts are refused.

### Caught immutable write versus caught TDZ

Pin `3f77277e8ee74640a6bdc37a706f97f1c18c6451`. The same Cap’n Web
batch runs the new caught immutable assignment and earlier caught TDZ
read. Native controls agree that an immutable write runs the RHS before
TypeError, whereas TDZ in the callee's argument prevents that call.
Both catches leave the initial binding intact. Malformed mutability
remains an admission failure, not a catchable runtime exception.

### Authored numeric throw and catch binding

Pin `9d31890831eb2225ade2b6d0933a05ab7a44ba39`. The local Cap’n Web
batch runs the authored numeric throw alongside existing TypeError and
ReferenceError profiles. Per-invocation receiver observations confirm
that the actual evaluated scalar is passed to the scoped catch, then
used in the return path. Each projected result matches native JavaScript.
Malformed catch references and cross-registration are refused; no Error
objects or live bindings travel over the wire.

### Numeric throw unwinds entered frames

Pin `4db2c53791f4799b5af85b75921e8de06ea6a068`. Native caught and
uncaught outcomes match the wire. The original throw value survives
both function-frame exits; the caller does not evaluate the right
operand. A valid alternative right operand is still a different
registered artifact. Uncaught execution retains only its completed
effect prefix and never publishes the module export. Older caught
number and const profiles remain byte-identical and yield their
previous outcomes in the same local batch.

### String indexing versus iteration

Pins `6184103bc3c274e56696cc712150a5e890f853c5` and
`c742304025e91c4268c5d48cf9280982d98990a5`. Source passes through
unchanged typed emission and lowers to a dense numeric UTF-16 unit
list. The wire never carries raw lone surrogate text. Native controls
cover pairs, isolated and reversed surrogates, a ZWJ sequence, a
combining mark, and ASCII. Indexing reads code units, while iteration
combines surrogate pairs, not grapheme clusters. Prior numeric reader
coexists; unregistered unit sets and wrong capabilities are refused.

### Synchronous finally replaces pending completion

Pin `39baadef5febb6b93394f232fc7191409826956a`. Native controls
show final return replacing a pending return or numeric throw, and
final failure preventing export while retaining both effect prefixes.
Receiver-side observations confirm the pending values and overrides.
Prior numeric unwind and catch profiles coexist byte-identically
with the same projected outcomes; caller cleanup state is not admitted.

### Shared completion algebra, distinct cleanup ownership

Pin `b9f640d30b5c8207daad77bc8d43a098700ba791`. Normal synchronous
cleanup preserves the pending return or source throw. The same local
batch opens receiver-owned asynchronous cleanup continuations: equal
numeric payloads remain distinct return and source-throw completions,
and no export is published while cleanup is held. Native controls
match, including ordered async await traces. The pure completion rule
does not grant authority: sync operations have no continuation permit,
foreign permits fail, and callers cannot settle or replace completion.
Earlier sync override and async envelopes/maps are byte-identical.

### Source rethrow replaces origin but preserves payload

Pin `cd71f2290e0b65cca916988864cba8534aeda4df`. Native JavaScript
confirms the effect order and thrown scalar, not the modeled source
site metadata. Receiver-side audit checks the first site, caught value,
new rethrow site, and preservation through normal finally. The uncaught
result has no export. Prior sync and async plans/maps are byte-identical
and retain their outputs in the same batch. Malformed origins, caller
origins, and cross-registration of a valid rename fail admission.

### Ordered two-scalar calls

Pin `11279efdbf101ef4e6eafd6d9f5234373bd7b1db`. Native controls
agree on ground scalar effects for success, first argument throw, and
second argument throw. Receiver-only frame audit verifies left-to-right
argument materialization, entry only after both arguments, and no
tuple callee entry after either throw. Older unary expression and
rethrow artifacts/maps remain byte-identical in the same batch. A
valid renamed artifact is separate; callers cannot supply arguments,
and malformed call arity fails admission.

### Tuple defaults after argument evaluation

Pin `a2d29c94b2ad6d8451490f740ce9dc337b105ca4`. The bounded default
runs for omission and explicit void zero but not supplied numeric zero.
Receiver audit sees actual argument evaluations and tuple admission
before the default reads the earlier initialized parameter. Native
scalar traces match. Earlier required tuples and unary plans remain
byte-identical in the same batch; malformed default slots, a missing
default used by a short call, and caller data are refused.

### Parameter TDZ after argument evaluation

Pin `1c9d3475aeb4541a8ce33258c93f711ca14eda53`. Receiver audit
distinguishes evaluated arguments from initialized parameter bindings:
the later argument's effect has already happened in the explicit hole
case, yet a read of its uninitialized binding throws a modeled
ReferenceError. The pair body does not run on either failing case.
Native traces agree; supplying the first argument succeeds. Prior
earlier-parameter default and unary profiles remain byte-identical.

### Standalone typed lexical defaults

Pins `a54b328d18435e44c5311a7ec72bb68e3863cb00` and
`0dcb42a4445f4db7890cf372e86e1d290e4d6534`. Checked pure and observed
TypeScript emissions lower unchanged to /2. Native results distinguish
the empty trace from defaults observed left-to-right. Raw authored
JavaScript /1 covers the separate legacy forward binding and retains
its exact artifact; the compiler reports the typed forward case as
a diagnostic before lowering. No invalid typed emission is executed.
No caller branch selection or binding object crosses the local wire.

### Nullable tuple defaults

Pin `bf85692847d314f495c51416655eefb46dacb474`. The bounded tuple
runner distinguishes omission and void zero from the three supplied
ground values null, false, and zero. Only absence invokes the Boolean
default; the native traces identify each strict branch. Earlier
parameter TDZ and unary plans/maps remain byte-identical. Wrong-owner
artifacts, nullable input directed to a numeric-only callee, ambiguous
arithmetic, and caller argument data are not admitted.

### Typed Boolean and null live callable exports

Pin `87775ce8daf9e611b3111abbc247a77c11a609ad`. Receiver-owned
export readers see uninitialized cells before entry execution, then
publish present typed false and null; neither is absent or numeric.
Native trace independently distinguishes true, false, and null.
Numeric misuse and forged result typing fail admission, with no
caller coercion or selection. Older numeric and nullable tuple readers
coexist byte-identically and match native projections.

### Checked ordinary ESM results feed a single stepped Values Program

The pinned TypeScript compiler lowers unchanged Boolean and null ESM
emissions through the `87775ce8` Module runner. Both receiver-owned
live ports deliver their actual present scalar through the same
`portable-scalar-reply/1` Values Program, not as a selector. The held
array starts at length 3 in both runs, then length becomes 0; the
assignment result and observation preserve raw false or null. No
caller port, scalar, checkpoint, or cross-lane/stale permit is accepted.
A separately authored native fixture checks trace and values. Existing
intrinsic-bound-source tests remain unchanged.

### Internal consumption of typed ordinary returns

Pin `8cb0472f390edea0e2844c7bf15f2f2f6ee833e6`. This is internal
within the canonical ESM call graph, separate from the cross-runtime
Values handoff. Receiver traces show actual null and true returns
feeding strict comparisons, yielding false on the first call and
true on the second. Native scalar projections match and old typed
output and numeric tree readers retain exact plans and source maps.
An incompatible comparison type and forged callee fail admission.

### Well-formed string ordinary returns

Pin `9c4af1e6e509817b958da8fa51788e45889e7613`. The typed result
retains distinct composed and decomposed strings and their exact
UTF-16 code units, as verified by native trace and receiver assertions.
Existing Boolean/null and numeric profiles remain byte-identical in
the same batch. The narrower string-return profile rejects lone
surrogates and oversize strings; broader JavaScript permits lone
surrogates, and the separate numeric code-unit profile is unchanged.

### Typed scalar reply v2 composition

Pinned checked Values emission `576cbb55` with runtime `6d78982b`
executes one nullish-composition program across all receiver-owned
lanes. Real canonical ESM export values false, null and the Unicode string
drive the operands directly. Undefined is an explicitly tagged fixture,
not an ESM undefined export. Absence of the reply field and bare undefined
fail admission; valid branded data is retained in the checkpoint and
never escapes as a bare return. Native label visits distinguish
short-circuiting from the fallback operand. The earlier scalar/1 program
has an unchanged artifact and result in the same local batch.

### Ready undefined from an actual Module export

Pins `ff285011913900efbeaea436a2e02bb3f426307f` and `5833fe24`.
The checked TypeScript emitter returns bytes used unchanged; the canonical ESM cell starts uninitialized, then publishes the explicit undefined tag
and native trace. A missing or mismatched port cannot produce a result;
the consumer cannot open its undefined route before that cell is ready.
The actual published tag drives the existing checked Scalar/2 program,
with raw string, false and null separately retained. The native nullish
outcomes and pause labels match and prior Scalar/1 remains unchanged.

### Checked ordinary BigInt live exports

Pins `500b9133a7843e5c05670df5eb1dade5bd4c45b1` and `3c237a3`.
Checked emitted bytes feed the canonical ESM runner unchanged. The
two adjacent BigInt values that would collapse to one Number remain
distinct canonical decimal tags and produce different strict comparison
results. The independently authored native control confirms the trace
and exact tagged live value. Bad decimal encodings, unmodeled BigInt
arithmetic and wrong output types fail. Earlier Boolean, undefined
and numeric plans and maps retain exact bytes and coexist in the batch.

### Canonical rest count preserves supplied undefined

Pin `559ec184f4638b89541779bfc8a9b44cdc0cbdc0`. Actual ESM calls
produce rest lengths zero, one and two. Explicit void zero consumes
a slot and is tagged in the rest audit; an omitted slot does not
exist. Receiver observations verify left-to-right argument effects
before invocation, and native results match. Earlier default and TDZ
readers retain both their byte-identical artifacts and their earlier
tuple audit projections. Incompatible callee, more than three actuals,
caller data and foreign artifacts fail admission.

### Rest indexing distinguishes value from own presence

Pin `eb58dc84caef0a5aebd8f95bc225100e3ab46661`. An omitted slot and
a supplied undefined both read as undefined. Only the actual argument
creates an own slot, and supplied zero differs on the value comparison.
Native observations and typed Boolean export match the local wire;
receiver-only argument lists retain the explicit undefined tag.
Prior rest-count and ordinary plans stay byte-identical and native
outputs unchanged. Index 2 is outside this bounded reader.

### Protected array truncation is partial, not transactional

Pins `d992ea7adbf00aa110f0f82f77976dc764734689` and `05173468`.
Checked emitted source lowers unchanged. Native strict Object failure
and Reflect false both preserve the deletions above the protected
slot and stop at length 2. A requested lock still takes effect; if
not locked, later expansion to 3 does not resurrect deleted data.
The old array-length reader coexists unchanged. Only scalar/flag
projections cross the wire; modes remain receiver-owned.

### Strict named arguments retain original actuals

Pin `7b5ee0c79642b3e38ce3b58cbc489e7503707453`. Receiver audit
checks that mutating a formal does not update the original arguments
slot. Length and own presence distinguish omission, explicit undefined
and numeric zero. Ground wire values agree with the authored native
control; no arguments object, executable handler or caller actuals pass
the boundary. Prior rest length and indexed rest readers stay
byte-identical. The arrow substitution and forged descriptor are outside
this named-function profile.

### Owned lexical rest forwarding

Pin `08107dcb5ec982df44c43a33ff78016b0bb991e5`. Native ground
observations match the local wire. Receiver audit distinguishes the
caller's previous argument effect, the relay's fixed effect, the copied
owned tail, and callee entry. Omitted slots stay absent, explicit
undefined stays tagged. Local exact replay verifies evidence but cannot
be submitted as authority. Earlier strict arguments and indexed rest
readers remain byte-identical, and foreign/non-rest spread is refused.

### Array indexed definitions and length locking

Pins `aa39d3bbbb01b588ce86029ff68da113c8d8efa7` and `644699a`.
The checked source lowers unchanged. Native comparison distinguishes
Reflect false from Object and assignment TypeErrors under locked length;
an existing index can still update. With writable length, new indices
extend to 5, leave index 1 absent, and retain descriptor-vs-assignment
flags. The preceding partial-truncation reader stays byte-identical in
the same batch. Only ground projections travel, with caller flags and
foreign artifacts refused before execution.

### Raw actuals versus defaulted formal bindings

Pin `1fee9476cf0526d20f2ed3c841506644c4ab4bbe`. Both an omitted
second argument and an explicit undefined initialize the same formal
default, but the raw arguments preserve different counts/own slots.
Supplied zero skips the default. The native trace identifies all three,
and local receiver-only frame snapshots and replay agree. Prior strict
arguments and rest forwarding preserve exact bytes and behavior in the
same batch. No caller arguments, closures, or witness confer authority.

### Named early return lowers to a scoped typed branch

Pin `b3931eac4b074ece7c473d80d86c7c4ce67c5be8`. Native outputs
and effects match both early return and fall-through. Receiver records
show that only the chosen call runs and the branch-local binding is
initialized only on early paths. A source or forged plan cannot read
that local from the other branch. Renaming it preserves behavior but
requires its own registration. Earlier strict default arguments and
rest forwarding stay byte-identical in the same local batch.

### Primitive-only Number and String conversion

Pins `02ac9f9150358a906eff56d2b83617c534ba168f` and `18d3047`.
Checked source lowers unchanged; native controls distinguish null,
undefined, signed zero, Unicode space, Unicode string spelling, and
explicit BigInt/Number conversion with exact output tags. Mixed
arithmetic retains TypeError rather than becoming an admission failure.
Object coercion and foreign hooks are outside this profile. Earlier
Number/BigInt readers and the UTF-16 iteration reader coexist. The
latest writer chooses v2 for arithmetic, but the old v1 artifact still
reads with the same result.

### Conditional local write and shared fall-through read

Pin `6dc984c79b1ac25291ff5a13467f7a385a102938`. The receiver checks
that only the selected branch writes the local after its RHS effect.
Both paths feed the same later return expression, using 12/8/11
for the tested inputs. The native traces agree. It uses the prior
local-write profile, with byte-identical earlier ordinary write and
named early-return artifacts in the same batch. Immutable, malformed,
and cross-registered writes are refused.

### Structural synchronous counted loop

Pin `cbb241cda6a0de99e25fba0cc86e3fb3e2851634`. The native fixture
covers zero, partial, exact-bound and greater-than-bound input with
the same source clamp. The receiver independently observes decrementing
fuel across 0/3/3/2 iterations; neither a larger forged cap nor a
caller fuel grant can alter it. Prior async loop, ordinary lexical
write and unary readers coexist with byte-identical artifacts/maps.
Native outcomes and replay observations are not authority.

### Synchronous counted loop break and continue

Pin `27c09e15c04bc01e23bfd32e93d2fc5f65d41592`. Native ground
traces match receiver records: continue advances the counter without
running the body update, and break prevents both update and later
iterations. Zero/early-break/completion share one source and finite
budget. Earlier async control and synchronous counted readers retain
byte-identical envelopes/maps in the same local batch. A labeled
control request, forged return and caller fuel are outside the profile.

### Primitive truthiness and typeof

Pins `1cf3a0796f6df02a3ee78e99cbe998b775f23bdc` and `eee0d7c`.
Checked TypeScript lowers unchanged. Native truthiness distinguishes
empty/nonempty strings, zero/negative zero, NaN, BigInt zero, null and
undefined; typeof null is the string object without authorizing object
operands. Type-valid object inputs still fail the narrowed portable
admission. Earlier numeric v1, v2 and v3 remain readable with unchanged
projected outcomes in the same local batch; no caller hooks are accepted.

### Source-clamped while with the common counted runtime

Pin `c80cee808a8886f3a0247fc77f97a73ef6d56816`. Native traces
confirm zero, partial, exact-bounded and clamped inputs. Receiver audit
verifies the actual visible counter decrements 3→2→1→0 and 2→1→0,
rather than just a synthetic host iteration count. Earlier synchronous
counted/controlled for and owned async loop artifacts/maps remain byte
identical in the same batch. Missing source bounds, forged cap and
caller fuel/authority are not admitted.

### Post-test do-while on the common counted runtime

Pin `6f8f509a66bf6787cb67cad9fbcb94a71c5c6b16`. Zero input runs one
body and decrements the actual counter 0→−1, unlike the old pre-test
while. Both match their own authored native traces, with positive
clamped inputs unchanged in iteration count. Existing while and for
control artifacts/maps and async loop results retain compatibility
in the same local batch. Replacing the post-test opcode with the
pre-test form violates source verification and registered artifact
identity; callers cannot choose fuel.

### Closed lexical typeof and actual TypeScript boundaries

Pins `95d585130cb8d2979d296ef3e6559736ea8838cc` and `012c251`.
Checked initialized null and undefined input lower unchanged. The
separate authored JavaScript-only fixtures show unresolved typeof
returning undefined as a string, direct unresolvable read throwing,
and lexical TDZ throwing despite an outer binding. TypeScript rejects
the latter source cases before emit; diagnostics are not wire behavior.
Node and Bun agree on the fixed native fixture. Ambient/caller names
and artifacts are refused; legacy Values projections remain unchanged.

### Bounded ordinary switch and ordered fallthrough

Pin `06f4a0f77f34a49ef5ff23ed9100e4c7f17ac58d`. The receiver audit
sees exactly one discriminant effect before selection. Case 6 falls
through to 7, direct 7 bypasses 6, and scoped break suppresses default;
the unmatched value takes default. Native output and effect order
agree. Earlier sync and async loop artifacts/maps remain exact in
the same batch. Removing the required scoped break or submitting foreign
authority is refused.

### Effectful case tests with a middle default

Pin `5810ae09b0a912ccdc812ad8e6d052c8d689f0dd`. The discriminant
runs once. Early match skips the late test but still falls through
its body; late match tests past default then enters only the matched
body; no match searches both then starts at middle default. Native
ground traces and receiver test/body audits agree. The simpler switch
remains byte-identical and runs with prior loops in the same batch.
Forged case callees, mixed case shapes and caller authority fail.

### Boolean short circuit with owned typed scalar replies

Pins `c22cf0adfe252999d5109a0b6318e68ef011908b` and `d12f38a`.
The actual checked source is one function shape with owned left and
right awaited operands. Native traces and results distinguish numeric
positive zero, strings, Boolean and null without coercing the selected
operand. No RHS grant is issued for a skipped path, and authentic
foreign/earlier permits cannot resume it. In-range integer wire data
does not imply all Number values: negative zero, nonfinite/fractional
values and mistagged strings remain outside. Prior nullish artifact
and result retain equality in the same local batch.

### Switch CaseBlock scope and runtime TDZ

Pin `aee69b248802fbfc12c22e3e4bd4dd42e60c21b3`. The same lexical
cell is initialized on case fall-through, but entering the later
case directly leaves it in TDZ. Both artifacts are valid: the latter
publishes no export, preserves the discriminant effect, and raises a
modeled ReferenceError matching native. A forged lexical binding fails
admission with no effects. Prior computed-test and literal switches
retain exact plans/maps in the same mixed local batch.

### Shared CaseBlock shadows only switch tests and bodies

Pin `7f7e6a3486ab9958c6942323d558c767af25db3e`. Both discriminant
and post-switch read see the outer same-name binding. Within the
CaseBlock, direct later body entry and the effectful second case test
see the uninitialized inner cell. Both modeled ReferenceErrors match
native prefixes, suppress dead tests/body effects and publish no
result. The earlier literal, tested and unshadowed case-scope artifacts
stay byte-identical; the forged lexical retarget is refused.

### Owned special Number replies

Pins `14c622e6198e7dfbe8ce78ad57e4ab98a22c9618` and `1df50be`.
Checked emit drives actual Scalar/3 receiver-owned replies. Tagged NaN
and negative zero are falsey but not nullish; infinities are truthy.
Native comparison distinguishes NaN from itself and equates negative
with positive zero without collapsing their transported tags. Selected
values retain ground tags through the tail checkpoint and publication.
Scalar/2 alongside it rejects special tags and still accepts ground
integer zero. No arbitrary arithmetic or caller authority is implied.

### Lexical switch-to-block transfer

The exact `8e3839253e574f4e62cbb1f7df1e3bf93a586a9c` reader runs a receiver-registered bounded labeled block with a nested switch. The labeled break skips the block suffix, the plain break only leaves the switch, and the default keeps running. The wire result matches a fixed native Node fixture; internal target-consumption events and replay are distinct model checks. Ordinary and shadowed CaseBlock plans and manifests stay byte-equivalent in the same batch. A wrong reader or changed target is not admitted. This is not generalized label support.

### Lexical switch-to-loop continue

The exact `f7e7386e5244697234d5be29884ecd56795288d0` reader consumes the nested switch's labeled continue at the owning counted loop, advances its iteration, and skips the remainder of that iteration. The fixed native trace and terminal value match over Cap’n Web. Replayed internal target and iteration events, invalid target refusal, unchanged ordinary/labeled-break readers, and publication isolation are tested separately. No general label or loop-target coverage is implied.

### Per-case loop targets

The exact `3fa5601062742f0af82bfceebd07f90a0aba4255` reader gives each authored switch arm its own lexical transfer. An owner break exits without its increment; a later owner continue follows its increment and next test. Native result and trace, plus replay of internal completions, agree. The original counted-loop continue and block-label break keep their exact plans/manifests and coexist in the same wire batch. A retargeted later arm and wrong reader are refused before publication.

### Nested lexical loop owners

The exact `49b2ad6b6dba66e4a6ab9e1402f1ef282ef7705d` reader sends inner and outer continues from a single switch to distinct lexical owners. Native traces and the result match over Cap’n Web. The internal sequence and replay distinguish restarting the inner loop from unwinding to the outer update. A witness does not authorize a wire action; caller-supplied witness, forged target, and mismatched reader are refused. Earlier single-owner artifacts/manifests remain byte-identical in the batch.

### Owned labeled loop targets through async cleanup

The exact `400371a1b6fb9db16c76b8297ea787f4c621cfe1` runner retains the lexical target through the pending cleanup, and the continued iteration is not admitted until the cleanup resolves. A genuine prior receipt for that same source site, a foreign receipt, and the replay-only witness cannot advance the next occurrence. Native break, continue, body rejection, and cleanup rejection agree with the owned wire traces and outcomes: four awaits on break/rejections, six on continue, and exports only on success (19 and 30). Earlier unlabeled async and nested synchronous readers coexist unchanged.

### Two owned async loop targets

The exact `e1c868ec9e8910260adabba56d6e3aba83712101` reader keeps an inner continue and an outer break pending through the same cleanup site. Native snapshots and terminal outcomes agree in success, body rejection, cleanup rejection, and 2×2 exhaustion. A ninth reply is outside the bounded profile. A prior cleanup receipt and a sibling receipt cannot advance the current occurrence. Only the early controlled prefix was replayed; this does not establish longest-trace replay. Prior single-owner async and nested synchronous profiles remain exact and run in the same batch.

### Shared scalar identity rules

The exact values `04c64e93244bb33a4d6447cabfd273bfaee80e53` and typed fixture revision `d3b4dd4852e09f64c5ca45389b1091409b89c2ac` preserve three different rules in one local Cap’n Web batch. Strict equality makes NaN unequal to itself and equates signed zeros. SameValue (`Object.is`) does the opposite in those two cases. Map SameValueZero groups both NaN and signed zeros, but does not conflate numeric and string zero; the pinned old Map artifact is byte-identical. The prior owned Scalar/3 continuation still returns the negative-zero tag. Wrong readers or valid-but-different registered artifacts are refused. These are bounded scalar comparisons, not generic Object semantics.

### Per-iteration lexical captures

The exact `ae2b7a00e8cb93f98cb1cf8c50c04caaa90c4ecc` reader captures a fresh private counter cell for each of two bounded `let` iterations. Calls made after the loop still read 0 and 1, respectively. The local wire returns only scalar observations and output; neither cell nor callable escapes. Native trace, internal capture/read events, and replay agree. A merged capture, out-of-profile capture, incorrect reader, and caller-supplied extras are refused. Existing parameter/mutable factory and nested label artifacts remain exact in the same batch.

### Owned async per-iteration captures

The exact `870454c83a18a4030c43d992580b132192c81cb4` reader privately captures the two iteration cells across separate deliveries to the same await site. Native success and both rejection paths match wire checkpoints: first rejection calls neither closure, second rejection calls only the earlier closure, and success returns 13 after both calls. An authentic earlier occurrence cannot advance the second; pending output stays unavailable. Only scalar observations and result cross the wire. Earlier synchronous iteration capture and retained async closure artifacts/manifests are unchanged in the same batch.

### Two private captures through one owned gate

The exact `0313ced2aba786cee85da8b1bab27b1b28a88c16` reader keeps both per-iteration callbacks alive at a single owned suspension. Wire inspection exposes counts and scalar observations, never a callback, cell, or frame. Fulfillment calls 0 then 1 and matches native result 10; rejection calls neither, clears both by terminal state and publishes no value. Reversed capture-order replay and foreign scope are refused; proof data is not a receipt. The earlier one-live async, retained-reply, and synchronous capture readers and their manifests coexist unchanged.

### Live ESM BigInt to owned Scalar/4

Exact checked ESM producer `500b9133`/`3c237a3` feeds a receiver-owned Scalar/4 Function through `3244500`/`17dc987`. The large live value 9007199254740993 is transported as an exact decimal tag and skips the RHS of `||`; a separately checked source probe really exports `0n`, which admits the RHS and then carries the ready large value. The same Function plan and native comparator cover both paths. No permit exists before the registered export is ready. Wrong type, wrong producer plan, noncanonical tag, caller operand and stale permit are refused. Scalar/3 remains byte-identical and keeps negative zero but does not admit a BigInt tag. This does not establish BigInt arithmetic or general execution.

### Source-derived private capture count

The exact `61efcc626b459b29ac81514b29af5d753eae9ec8` runner admits the old two-callback artifact and the new three-callback artifact in one local Cap’n Web batch. Both wait at one owned gate; the frontier exposes only counts. Native success calls 0 then 1, or 0 then 1 then 2, and both native rejection paths call none and publish no output. Genuine cross-owner gate receipts, malformed capture declarations and reordered replay data are refused. The two-callback plan and manifest stay byte-identical. The test does not imply arbitrary callback counts or escaping handles.

### Function-scoped and per-iteration capture at one gate

The exact `ec2cc45d543c41be72828eb4d7437105f667e3c0` reader preserves the semantic difference between a function-scoped `var` counter and `let` per-iteration counters. Both expose two retained callbacks as a count only at the gate; successful native/wire calls observe 2 then 2 for `var`, 0 then 1 for `let`. Rejection discards both without calling or publishing. Genuine cross-owner permits, forged capture replay, mismatched registered artifacts and wrong fixture occurrence are refused. The older `let` plan and manifest remain exact.

### Bounded own entries from checked source

The exact `ce79d9ea04ca7328f5cc6959e5b76adb3388583c` reader consumes unchanged TypeScript output from `362ee97da386b7f211506362497e9bc73d155979`. Ordinary keys, the numeric index, and a private symbol establish own-key ordering and duplicate string versus symbol overwrite behavior on fresh objects. Native expectations cover own properties and descriptor flags; absence is projected from an own descriptor, not a general inherited property read. The wire outputs only ground observations; no iterable, symbol, prototype or receiver crosses the boundary. Prior descriptor and spread artifacts remain byte-identical and run in the same batch. Wrong profile, alternate registered artifact and malformed input are refused.

### Hoisted declaration initialization versus lexical TDZ

The exact `80970872eeedaefb601c488f1e704ceb80de11ad` reader sees initialized undefined in a bounded `var` cell before the source declaration. The declaration updates the already initialized cell. The parallel lexical fixture instead throws ReferenceError before those effects and never initializes the exported result. Native trace, wire trace, internal events and replay agree. Pending output is unavailable, invalid alternate source/artifact is refused, and earlier `var` and `let` retained-callback artifacts remain byte-identical in the same batch.

### Own enumeration snapshots keys, not descriptors

Exact `e7bee8a1eb0c7569e9d9dafb17f46c1939e51fea` and checked emit `99b10e2e80ffb74cd3af5a6a34485130567c1966`: entries and values take the initial own key order, call the fresh object's getter once, then skip the deleted key. The added key appears only in a later Object.keys query; symbols and hidden keys are not enumerated. Native output and local wire agree, only ground projections cross the boundary, and callers cannot supply an object, callback, or alternate registered choice. Earlier fromEntries and spread plans remain exact in the same batch.

### Nested function declaration hoisting

Exact `47a12895721e25e8e5e663cc1e4aab5e99a48d42` keeps a private helper callable before its declaration statement, capturing the already initialized argument. The lexical sibling throws before entering the helper and does not publish. Native trace, local Cap’n Web results, internal events and replay match. Only scalar values cross the wire. The earlier module-level hoisted declaration and local `var` initialization artifacts remain exact and run in the same mixed batch.

### Hoisted helper reads a live outer cell

Exact `46a1863e94d880d5979a834e0c9fc443ff6b6623` proves the private helper observes the same live cell before and after the outer write, for both admitted argument cases. The native observable trace and output match local Cap’n Web; model call/write events and replay agree separately. No helper or cell handle escapes. The earlier nested declaration/lexical TDZ and module-level default-declaration plans remain exact in the mixed batch.

### Capture TDZ versus callable TDZ

The exact `a4de5f0af007b837b261f3a9d959b9117d784d43` reader models entering the already instantiated helper before its outer lexical read throws. An uninitialized callable binding instead throws without entering. Both native and wire observably report trace [9] and ReferenceError with no public export. The distinct helper entry and failure origin are model-only evidence, also replayed; they are not part of the wire result. Earlier live capture, nested declaration, and module hoisting plans stay exact. A separately valid reordered source cannot verify against the captured-TDZ artifact.

### Ordinary ToPrimitive fallback on owned receivers

Exact `64473a119b8204fa468c9af74fbf3fc7b59c9f19` and checked emit `1472c16990ef824c7381e9bfe03bf42f171e1e3e` match native method order in all eight bounded Number/String hint cases. The first primitive stops fallback, and two nonprimitive returns produce the modeled caught TypeError. Only the receiver's fixed scalar and string observations cross the wire; callers cannot supply objects, methods, or hints. Earlier primitive and own-descriptor readers run in the same batch. This is not general host coercion.

### Catch and reinvoke the same private helper

The exact `3c17baf094e95bd2be3afe7258fb41e0942d42ee` runner instantiates one private helper per outer activation. The first invocation throws on a captured lexical binding; the catch observes the caller's argument, the cell initializes and changes, and the same helper returns only on its second invocation. The native trace and local Cap’n Web output agree. Internal instantiate/throw/catch/write/return and replay are verified separately, with no usable callable or cell crossing the wire. Earlier uncaught and live-capture cases retain their exact artifacts and outcomes in the same batch.

### Independent translation diagnostic and receiver admission

The exact `e3366ce141567bc5decc9bd49286b5acb36fc0ff` checker verifies one bounded source declaration against the same callable artifact later sent over the local Cap’n Web path. Invalid witness spans, changed source/immediates or a changed target stop the explicit diagnostic before any submission. A separately valid witness for a different artifact still cannot pass the receiver's pre-existing registration. A witness is not an input authority, and the receiver also accepts the exact authorized fixture without one, so default enforcement is not claimed. The native result is trace [9,7] and export 12; the earlier capture-recovery artifact runs unchanged in that batch. This is bounded structural evidence, not semantic compiler proof or source provenance.

### Abrupt completion witness, version 2

Exact `59aade0027b82f1341b1b1b8d065c1ce264f4e14` adds independent source and target projections for a protected throw overridden by a cleanup return. Both native arms match the actual local wire [9,7]/12; the separate modeled journal verifies lexical initialization, thrown payload, pending completion and selected return. A wrong Boolean row, changed sequencing or altered operand stops before submission. An alternate throw immediate still has the same native-visible output but fails against the original witness; even its own valid witness does not grant registration. Changed journal data does not replay. Version 1 remains byte-identical and both lanes accept normal registered execution without the optional diagnostic. No general compiler proof or default enforcement is shown.

### One direct owned async translation witness

Exact `d044e387e440bcff19e54fcd5c2016dd1bc028a8` checks the bounded source-to-IR relation for a single static owned await and its two continuation branches. Separate receiver-owned runtime fixtures over local Cap’n Web match the native outcomes 10 and 18; when the left owner rejects, the right sibling still reaches 26 but the module publishes no export. Receipts are generated from server-owned session records and checked against the active session, not submitted diagnostic data. Both owners share site 1/occurrence 1 but their receipts are not interchangeable. Invalid witness metadata, owner or branch stop before wire; a valid witness for a different artifact still fails the existing registration. Earlier ordinary witness versions 1 and 2 keep their own diagnostics and execute unchanged in the mixed batch. No default check or runtime authority is implied.

### Two intrinsic owners: reference success, linked admission boundary

The exact `4f6db663770fcf73710165774f46244bed52dfb5` source-to-reference path matches native [1,2,22,11,99] and shares the expected reaction/adoption/forward FIFO. It installs no host settlement authority. The fully authored ESM graph is **not** yet admissible as a linked artifact: existing adoption profiles reject its bare imports in the source compiler, and their linked admission requires a closed SCC with one await owner, not this two-owner DAG. The test records that boundary rather than submitting standalone reference records as a new protocol. On actual local Cap’n Web the old exact single-owner adoption artifact still runs; attempts to use the reference records as a plan or inject host replies are rejected without publication. A source-request-aware two-owner linked profile is upstream follow-up, not added here.

### First linked two-owner intrinsic sibling DAG

Exact `24d0b2bd66075a6718b10281f91c289797d3a0c4` is the successor to the earlier reference-only boundary. The authored sibling graph now compiles into the canonical linked envelope and existing dispatch commands exercise it in a socketless Cap’n Web batch. Both owners start pending; the shorter successful chain finishes first and the parent initializes its export only on the second settlement. The native trace is [1,2,22,11,99] with export 100. The pinned right-rejection fixture and a fixed additional left-rejection counterpart both match native: the long independent branch completes, while the parent remains uninitialized and returns rejection 42. No external reply route is added. Mismatched descriptors, forged topology, stale replay and cross-envelope replay are refused without publication; the historical reference-only test remains unchanged.

### Competing sibling failures in the linked /2 profile

Exact `d6c8b0a473b33b6a6c05051b7f40008cfe67c29a` adds two competing failing owners without changing transport commands. Native and wire agree across four fixtures: shallower failure wins regardless of import order; reversing equal-depth import order reverses the winner. Each leaf keeps its own reason while the root's first propagated failure remains stable across the second leaf settlement. No /2 fixture initializes or publishes the root export. Forged origin/cross-artifact replay, wrong descriptor, and caller queue inputs fail without advancing any recorded inspection. The exact /1 artifact and descriptor coexist in the same batch and still return success.

### Bounded intrinsic dependency DAG readiness

Exact `a1df2c8a205ab3d23fb657f4c7b3ed44d10b1679` uses the same dispatch for an ordinary sibling graph and a diamond. One shared module starts once, both dependents wait for it, and the delayed owner's first job occurs only after shared settlement. Native and wire match success [1,11,2,3,22,99]/100, shared rejection [1]/61, and delayed rejection [1,11,2,3]/62. Neither failed parent initializes its export. The readiness descriptor and replay evidence cannot add runtime authority: changed descriptor, stale queue evidence, different artifact, and host replies all fail. The original /1 sibling artifact runs unchanged in the same batch.

### One condensed intrinsic pair with independent progress

Exact `a27859ff928856bed502bc0ab1c509c054f8e3e8` derives the bounded pair's DFS root from the authored entry request. The same compiled right source reads a ready binding when entered through the right root, but hits TDZ when entered through the left root; a constant tail control isolates that distinction. The independent external module observes 3 then 33 and settles before the right continuation in every case. The three native orders match the wire. Failure records the right origin and leaves the parent export uninitialized. Old diamond plan and output remain unchanged in the same batch. Wrong root, forged/stale/foreign replay and caller fixture replies are refused without publication. This is a single bounded SCC shape, not arbitrary condensation.

### Owned module records from checked and handwritten inputs

Exact `b8bea54cc97d04168ec71d5bb5682fc9253f62c5` consumes byte-identical ordinary enum ESM emitted in this test by TypeScript 5.9.3 with the pinned program emitter `f0eec222`. Native evidence matches forward numeric value 8, reverse string Ready, and the eagerly initialized live dependency (3 before write, importer sees 9). A separate hand-authored non-enum record reaches 7 and demonstrates bounded writes and reads. Writes are journaled inside the owning module; no raw record or handle is returned. A missing scalar projection fails terminal export validation without publishing; private export requests, foreign/forged artifacts, and checker sidecars are refused. The prior condensation envelope and result stay unchanged in the same Cap’n Web batch.

### Private aliases and checked flat namespace merging

Exact `451db1c4459b9e536d30084422ae49e5e9885a9e` preserves aliases to one allocation: a write via a second alias changes the original from 7 to 11 while an independently allocated equal record remains 7. Native and actual mixed Cap’n Web results agree, with scalar-only public outputs. A separately registered, scalar-equivalent alias rename cannot accept the first artifact's genuine local fixture ticket or replay evidence; a consumed ticket is refused. The tickets are fixture state, not a production authorization protocol. TypeScript 5.9.3 program emit (pinned `f0eec222`) reproduces the flat two-declaration Shelf namespace bytes; separate native control confirms [7,11] and export 7. No emitted fixture is evaluated for the portable path. No handles, raw alias exports, or checker artifacts cross wire. Prior enum /1 bytes and behavior remain unchanged.

### Nested owned records and checked nested namespace merging

Exact `e452a1bbd5d683a17dda1eb5ac31c94f16edde8e` consumes byte-identical TypeScript 5.9.3 nested namespace output and an independently authored child-reuse program. A missing property and an own undefined property have the same scalar observation and final public result, but only the latter journals a prior undefined write and a replacement of initialized undefined. Allocations remain independent and child alias mutation affects only the correct child. Forged allocation IDs, foreign prefixes and a raw child scalar escape are refused; a failed raw projection publishes nothing. Only scalar output crosses actual Cap’n Web. The earlier flat namespace and private alias artifacts stay byte-identical in the mixed batch.

### Callable records with separate call and property behavior

Exact `d253bdcbfd7b069dd685d299ee6d007049c9f3ed` admits a private callable record. The handwritten alias observes own-data writes 7 then 11 while every invocation keeps that callable's unchanged target; the notebook records callable identity and private property writes separately. A real TypeScript 5.9.3 program emit reproduces the two function/namespace fixture modules byte-for-byte, and independent native observations [4,7]/9 match the Cap’n Web result. No raw callable or handle escapes. A plain-record masquerade, foreign callable and alternate replay are refused; a runtime attempt to mutate an out-of-profile intrinsic callable property publishes nothing. Older nested records remain byte-identical in the same batch.

### Two-argument ordinary frames on owned callable records

Exact `43fcf54ee14146f36c5881b61ff58075f823296c` runs the /5 expression-tree bridge through the existing Cap’n Web path. TypeScript 5.9.3 program emit reproduces both typed modules byte-for-byte. Native controls match both outputs; each frame gets the ordered argument pair and the false branch does not read the still-absent field. Equal-bodied callable targets retain separate own state, while a write through the private alias changes only its original receiver. The read-only journal distinguishes each selected property and callable cell, and replay cannot retarget the read or cross artifacts. Wrong arguments, forged arity and non-lexical selectors fail within the bounded profile; callers get no new authority. The exact /4 artifact runs unchanged in the same batch.

### Owned member references and bare extracted calls

Exact `0f981dd1bd4a702f03c32451ab4bd2e071a4f2bb` preserves the member's owned receiver independently of the selected target. The same method sees two different receiver levels; replacing one member changes that call without replacing the extracted target or binding it to the old receiver. Native success [11,15,3,4,3]/16 and bare-error [11,3]/TypeError agree over actual local Cap’n Web. The failure leaves the export uninitialized. Forged receiver/arity, wrong registered owner, caller receiver override, and foreign or changed replay cannot publish. The exact /5 ordinary program still runs in the same batch.

### Saved member before same-slot argument side effects

Exact `9c74e56e9f826f9a79c3667f61e0d1aa4eea8bec` preserves the original member value and owned receiver before evaluating ordered arguments. The first call uses the old target despite same-slot installation in an argument; the next call selects the new target. A scalar-equal fixture still distinguishes target identity in the internal journal. The native noncallable control confirms the argument installation happens before TypeError, while the actual wire publishes no failed export. Forged receiver/argument operands, caller overrides, stale target evidence and foreign replay are refused. The previous /6 artifact stays byte-identical in the mixed Cap’n Web batch.

### Abrupt argument in the shared MemberCall reducer

Exact `442cd493d4e5fcb41965a17fc0fd73a8bb13192b` preserves the first argument's same-slot installation after a later argument throws during property read. Native and actual wire observe [7] and TypeError; no callable frame is entered and no export initializes, even though the saved target was callable. A separate direct reducer probe asserts that an operand after the abrupt one is never visited and that IsCallable/invoke are skipped. Earlier /6 and /7 successful artifacts, terminal values and serialized replay evidence remain byte-identical in the same local Cap’n Web batch. Changed completion origin or foreign replay and caller argument-stage injection are refused. No transport command is added.

### Owned prototype lookup with original receiver

Exact `b2936ba07a0e1c36c164173167a6d4cfad29a94c` preserves the original receiver for a data-only inherited method. An own undefined hit shadows the base value while a sibling without the own property inherits it, and one child's method shadow does not affect the other. Native public results match local Cap’n Web; read-only model events distinguish the shared inherited target from each receiver. The extracted bare call still throws with no export. A self-cycle, unbound/foreign parent and forged/cross-artifact replay are refused, with no raw handle or caller prototype inputs. Earlier abrupt artifact/outcome/full replay evidence remains exactly the same in the mixed batch.

### Owned getters: holder, receiver, and completion

Exact `c6b136d317eb8abdc14cc414a1c2ee24d468f155` preserves one getter holder and three original receivers. Own undefined and missing properties do not call a getter. A later argument getter observes its receiver, then throws numeric 42; the earlier saved-member replacement remains installed, no function frame starts and no export initializes. An assignment to an inherited getter-only property throws without reading the getter. Native and mixed Cap’n Web outcomes agree, with independent native side-effect control for the abrupt case. Changed receiver or foreign replay and scope-invalid getter IR all refuse; no new caller capability. Data-only /8 artifact and complete replay bytes remain unchanged.

### Bounded setters and the assignment result

Exact `f583bd5eec2c94712c87ea21bf9f7c17fbc84651` matches native through mixed Cap’n Web. The RHS getter is evaluated once before the setter. One inherited holder supplies the setter to separate receivers with independent writes; assignment returns its RHS, not the setter's 99. A setter-only read produces undefined. A throwing setter writes raw=9 first, then throws numeric 42 and leaves the export uninitialized. A missing setter throws without reading a getter. Non-lexical writes, wrong receiver/foreign replay, and caller accessor inputs are refused. Existing /9 getter success and getter-only rejection retain exact artifacts, results, and serialized replay bytes.

### One saved reference per bounded numeric compound update

Exact `07dbf0c9d5b3bb8f6c6dc0b8bcd09a4057ee3cfd` uses one saved reference across Get, RHS, numeric addition, and Set on the original receiver. Native and local Cap’n Web produce [7,90,8,18,11,5,11] and export 13; returned sums 8 and 13 differ from setter stores 18 and 23. Separate Get, RHS, and Set throws propagate 41, 42, and 43, run no later stage, and publish no export. A throw after Set preserves its write. A separate reducer check verifies early termination at each modeled stage. Wrong-receiver and foreign replay or caller transition inputs are refused. Prior /10 successful and abrupt artifacts, results, and complete replay bytes remain exact in the batch.

### Owned base classes and shared prototype method

Exact `7efe575dba3e8f3dc16d62827a4095d26c4829ee` models two distinct private instances sharing one prototype method. The native and local wire observations are [10,14,19,11]/16 for authored input and [10,14]/16 for actual TypeScript 5.9.3 byte-identical checked ESM. The read-only journal pairs constructor and method receivers and shows independent writes; only scalars are returned. The abrupt constructor writes 9, throws 42 with native trace [7], and never binds or publishes the child. Invalid constructor target, raw object operand/port, caller prototype and foreign/forged prototype or receiver replay are refused. Prior /11 artifact, output, and complete replay bytes remain exact in the mixed batch.

### Derived construction retains the original newTarget

Exact `5dfcac2d776117c4bd26596030e0d9692f61405d` runs common Base Construct exactly once per successful Derived instance with Derived as newTarget. That selects the derived prototype, then binds lexical this and the final cell only after success; instances share the method but not receiver identity. Native authored [9,13,3,17,13]/26 and checked TypeScript 5.9.3 byte-identical [9,13]/26 agree through the actual mixed Cap’n Web path. Before-super ReferenceError has no base call or write, while base throw42 retains raw11 without binding or export. Duplicate-super, wrong constructor scope, raw instance, caller receiver and forged/cross-artifact replay cannot publish. Earlier /12 artifact, outcome, and serialized evidence stay exact.

### Owned /14: lexical super method Reference
Pinned `954112f33dd5ef662eb04cec9f4219fea2d2be98` in one actual socketless Cap’n Web batch with byte-identical /13 envelope and replay. Lookup starts at the base prototype named by the method’s lexical home, while invocation retains its original receiver. Two distinct instances share the base method target; a detached receiver-free super call succeeds, but detaching a receiver-dependent method produces TypeError after observation 17 without publication. Native authored observations [18,26,4,5] yield 27; exact checked TS5.9.3 emitted module bytes yield [18,26] and 27, compared to an independent native control. Wrong artifacts, altered home/start/receiver replay, and foreign replay are refused. Fixtures do not expose raw receiver/prototype handles or imply general language parity.

### Owned /15: bounded class-private receiver slots
Exact `abb0ea5b92a71dad3cc64d33b35daa7f4e0b2192` and the byte-identical prior /14 envelope and replay coexist in one socketless Cap’n Web batch. The same borrowed method accepts a peer of its declaring brand but refuses a distinct class with the same private name or an unbranded object inheriting its prototype. Native authored [10,14,10,5] and checked TypeScript 5.9.3 byte-exact [10,14] yield 15. Both wrong receivers preserve their observable prefixes then return TypeError with no published output. Private-specific records retain modeled identities/status, not private value payloads; ordinary snapshots omit private slots and the wire returns no raw instance or brand handle. Forged brand observations, foreign prefixes and altered plans are rejected.

### Owned /16: inherited private brands
Exact `69c6f68a9ba6034607c0a5defd238f0b396f6493` coexists with byte-identical /15 envelope and replay in one socketless Cap’n Web batch. Base installs its private brand first; only successful super binds derived this and installs the distinct Derived brand on that same receiver. Authored native [10,18,35,15,23] yields 28; byte-exact checked TS5.9.3 [10,22] yields 36 against an independent native comparator. Reverse borrowing a Derived private method onto a Base-only receiver fails after [10,10,10]. Abrupt Base construction after [7] preserves its recorded private write and throws 42, with no derived this, brand, instance binding, or export. Private event payloads and snapshots do not export underlying private slot data or handles. Bad artifacts, substituted brand/receiver records, and foreign replay are refused.

### Owned /17: exact property keys
Pinned `fabe18a195656d257fa3ae3db933cee5d073a23f` alongside byte-identical /16 artifact, output and replay in an actual socketless Cap’n Web batch. Native [2,3,5,6,8,12] yields 13. The run keeps distinct same-description Symbol keys, aliases integer 1 and exact string "1", and captures the method before a key-writing argument switches selection for the next call. The internal property-key domain refuses foreign-run tokens and out-of-grammar coercible objects without calling their conversion. Wire inspection checks replay without granting authority; altered or foreign prefixes and wrong raw-key output requests are refused. Public results carry only scalars, not symbol keys, descriptions, or handles.

### Owned /18: own-key order
Pinned `49771df9ec5335c1a8c0bb5d85a32b44e8513cd3` with byte-identical /17 artifact, output and replay in one socketless Cap’n Web batch. Native position probes distinguish the last canonical index (4294967294) from the first non-index boundary string (4294967295), confirm numeric/string overwrite occupies one slot, exclude inherited keys, retain distinct same-description Symbols, and move deleted/reinserted string and Symbol keys to the ends of their own partitions. Public projections contain only the existing scalar data observation 99 and Boolean key probes, never key arrays/tokens. The approved prefix verifies out of band; a changed Boolean record, cross-artifact witness, out-of-bounds key query, and raw-key port are refused without successful inspection/publication.

### Owned /19: bounded data descriptor flags
Exact `7ac9e4e96e3cce338348b51d809795c90355482c` shares one socketless Cap’n Web batch with byte-identical /18. Native and wire agree on non-writable/non-configurable flags, idempotent redefinition, inherited immutable shadow via DefineOwnProperty, and strict Set/Delete and forbidden redefinition TypeErrors. Failures keep [7] and publish no output; successful output is scalar 3, not a descriptor handle. Distinct rejected redefinitions can produce byte-equal projected prefixes: a witness with the registered envelope and an equal projection passes diagnostic inspection, but the actual foreign envelope and the wrong registered plan are refused. A prefix with a different projected denial fails even if paired with the registered envelope. Replay acceptance is not a source, artifact provenance, or permission claim.

### Owned /20: ordinary integrity operations
Exact `b152ba0465e2d6e2c904922fca7b5ccf9d9f7718` shares one socketless Cap’n Web batch with byte-identical /19 artifact, output and replay. Legal native edits and ordered preventExtensions/freeze/seal transitions yield scalar 4. Seven native TypeError rows retain only observation 4 and publish nothing; replay checks exact own fields (including deletion before denied re-add), descriptor flags, and an unsealed parent. Different denied additions may share a projection: equivalent replay remains diagnostic, while a foreign artifact and a differently projected post-state are rejected under the registered reader. No descriptor or object handle is exported.

### Owned /21: bounded array exotic length
Pinned `523690cc8eeeaa95b1d70b3567d60cc78a1401b1` with byte-identical /20 artifact, result and replay in one socketless Cap’n Web batch. Native Reflect false and strict TypeError both preserve partial deletion and reset/lock length at 2 with the protected index intact; only the Reflect fixture can continue and publish. The Reflect observations also distinguish a SameValue length definition from a rejected locked write. A separate sparse growth fixture matches native and does not recreate deleted slots. Wrong selected artifact, altered post-state replay, foreign replay, malformed array operand and raw-array port are rejected. This is module-side wire conformance, not a cross-check of every Values adapter operation.

### Owned /22: array cursor and argument spread
Pinned `f540e8d8fc44d5af2b1953ed56a89a418e312271` and byte-identical /21 in one socketless Cap’n Web batch. Native output shows literal spread makes a dense copy, leaves the original hole until its live alias writes, and then expands owned call arguments in exact left-to-right order. A later throwing getter retains observations [7,8] and reason 42 with no callable frame or output. Native accepts a hole-derived undefined argument (this numeric fixture returns NaN); the bounded numeric wire lane rejects it instead, without claiming equivalent general JS behavior. Altered cursor prefix, foreign replay, wrong reader and raw array output are refused.

### Owned /23: spread actuals and parameter defaults
Exact `55523904689a199a1df87999646a6b42b0c7a76b` coexists with byte-identical /22 artifact, result and replay in one socketless Cap’n Web batch. Native explicit undefined and sparse holes produce equal actual tuples [undefined,8], while omission produces zero actuals and present zeros bypass defaults. The checked TypeScript 5.9.3 emitted ESM is byte-exact, reaches all four registered scalar ports, and agrees with an independent hand-authored native control. Raw argument count/values and formal initialization are compared separately; changing the raw undefined argument to an equal-result explicit default scalar fails replay, as do cross-reading equal-result output ports and foreign artifacts. No raw arguments object is published.

### Owned /24: flat array binding
Exact `8a4cad855050a73362c2af98c6468540d232aa87` coexists with byte-identical /23 artifact, result and replay in one socketless Cap’n Web batch. Native and modeled traces distinguish elision, hole and explicit undefined defaults, exhausted default, and present zero. Dense rest and empty rest are fresh projected arrays; the source and its alias retain their sparse shape, and only scalar observations and result 6 are published. An initializer retargeted to a binding not yet staged is rejected, as are a modified exhaustion record, foreign replay and raw-rest projection. This bounded array cursor is not evidence for custom iterator or IteratorClose semantics.

### Owned /25: live array for-of
Exact `4012ac94ca985fe421862662c6cbd5994d2f0ce1` runs alongside byte-identical /24 over one socketless Cap’n Web batch. Native observations and explicit ordered cursor records distinguish alias writes, truncation, break without another read, continued sparse iteration, subsequent growth and empty exhaustion. The bounded lane rejects lexical head shadowing before execution rather than modeling native runtime TDZ; a fixed native control verifies the ReferenceError separately. Wrong scoped operand, modified cursor, foreign replay and raw cursor output are refused. No generic iterator support is implied.

### Owned /26: bounded custom IteratorClose
Exact `8556095ed9a90172d5374cee7b1fdeecc766af89` runs in one socketless Cap’n Web batch alongside byte-identical /25. Native and modeled cases distinguish close on break from natural exhaustion, preserving a pending body or Set throw through a throwing close, replacing a pending break with the close throw, and not calling return after a failing next. Only the normal lane publishes its scalar. Internal call-order/completion observations are checked through separate replay, not exported as iterator handles; altered or foreign witnesses, malformed definitions and raw iterator ports are refused.

### Owned /27: shared Values generator kernel
Exact `885acecdaeba58143a74d38c9dd3e3ae5052aafe` uses generator kernel and operators byte-identical to Values `9e8b4b1ce81140789143d294da41082cfe0e67a7` and lowers to the same serialized Value plan. One socketless Cap’n Web batch matches native break and exhaustion, each with cleanup exactly once, and body throw 42 preserved after iterator return. Internal yield/start/done program counters are checked by replay, not exported as a generator control handle. Malformed kernel operand, changed control evidence and foreign replay are refused; /26 artifact, result and replay stay byte-identical. Only the admitted non-yielding cleanup grammar is covered.

### Owned /28: typed direct generator requests
Exact `f0c76a5ba6e109998bd77baaa6f76e668da9571b` coexists with byte-identical /27 artifact, result and replay in one socketless Cap’n Web batch. Native and modeled scalar observations agree that the first next argument is ignored, resumes distinguish omitted undefined, explicit null and zero, early and unborn return behave differently, and closed controls do not re-run cleanup. No raw generator or control handle is exposed; the receiving fixture refuses malformed undefined payloads and cross-dialect artifacts, and replay refuses a changed undefined/null outcome or foreign envelope. This is bounded local conformance.

### Owned /29: FIFO intrinsic async-generator close
Exact `3305ab8791bf25f563a8d26ca57307a1855ed7f8` runs with byte-identical /28 artifact, result and replay in one socketless Cap’n Web batch. Native break and body-throw cases share six sibling Promise pulses and the same five intrinsic/yield/consumer/return-await/consumer reactions; close runs cleanup, but only the break path runs the post-loop observation and publishes scalar 7. Body throw 42 remains pending through cleanup and then rejects without export. A foreign or altered reaction witness, forged host reply, invalid external await and raw generator output are refused. The wire does not grant caller scheduling or expose generator handles.

### Owned /30: async generator natural return
Exact `4427483fcf293d4c51bae7e1c3ef4205cdff5c63` coexists with byte-identical /29 artifact, output and replay in a socketless Cap’n Web batch. Native ordinary and explicit continue consumers match the same pulse trace: two yields, terminal expression await, one cleanup observation, done delivery, then post-loop observation. The seven owned reactions include one natural-return turn and no IteratorClose return-await. Stale duplicate consumer evidence, foreign equal-result witness, malformed older generator plan and forged host reply are refused.

### Owned /31: queued direct async-generator controls
Exact `b9363845e39fa03e7bd33370832f7a6d51e0d700` coexists with byte-identical /30 artifact, output and replay in one socketless Cap’n Web batch. All three native next/return/next requests are admitted before any settlement. First yields 4, close runs cleanup once and returns 23, and last resolves closed with undefined rather than a second yield. Each result reaches its own consumer in a distinct delivery step. Swapped delivery ownership, foreign witness, invalid receiver binding and forged host delivery are refused. No generator or request handle is exported; this is the bounded intrinsic FIFO fixture only.

### Owned /32: two admitted FIFO request tapes
Exact `e7bebe97b59d231a80694a74560d5b21441ab954` coexists with byte-identical /31 artifact, output and replay in one socketless Cap’n Web batch. Both independently run native controls return 23, but next/return/next delivers 4, 23, then closed undefined, whereas next/next/return yields 4, yields 5, then closes with 23. Native intermediate pulses and the owned scheduler's extra yield reaction match, and every settlement reaches the corresponding consumer. The old reader rejects the newly admitted tape; foreign envelope and substituted same-result trace both fail replay. The caller does not acquire scheduler authority.

### Intrinsic TLA: two parked importers and a late reader
Exact `e28afacd0a17999e8962e741f30cee9dfcf426bc` coexists with byte-identical /32 artifact, result and replay in a socketless Cap’n Web batch. Native Node controls show shared namespace identity on success and cached rejection identity on failure. Both importers pause before a single target resume and the entry’s late read uses the same cache. Failure leaves the target cell uninitialized and publishes no target namespace; only the catching entry publishes its scalar 9. An entry-scoped reader cannot request the private target, and fake host settlement, changed outcome/cache destination and foreign replay are refused. The test uses Node as the native oracle, not a cross-engine parity claim.

### Deferred intrinsic DAG: static-kernel equivalence
Exact `c0511f391c6bb70d58a578d03ea369876b97e8c3` coexists with byte-identical prior `e28afac` envelope, result and replay in one socketless Cap’n Web batch. Native and modeled serial leaf→relay→target success, cached namespace identity and failure retaining the leaf as origin all match. The dynamically dispatched target subtree reuses the complete ordered job/observation sequence of the separately built static subtree. Both ancestors wait for the leaf, and rejection keeps the target cell and namespaces unpublished while the catching entry still yields 9. Wrong topology, external settlement, stale/wrong cached destination and forged rejection origin are refused.

### Shared deferred intrinsic DAG: distinct import roots
Exact `616175bc3ec277a303e34a920197c7b8dd8c5535` coexists with byte-identical prior `c0511f3` in one socketless Cap’n Web batch. Native Node and modeled observations agree: two independently started target modules share the parked leaf’s single evaluation, produce distinct successful namespaces, and a late import reuses only its target's namespace. On failure both roots preserve the same leaf-origin rejection and neither target publishes; the catching entry still yields 9. Wrong root/branch topology, forged host grant, modified import target and foreign replay are refused. This uses Node as native control, not cross-engine parity.

### Intrinsic evaluation adapter: compatibility only
Exact `0b1c4c252a38ba4b3d6cf60ad1ae78f986489edb` is a normalization, not a new reader or admission change. Compare static, deferred and shared-subtree success/failure against exact `616175bc`: serialized request descriptors/envelopes, complete replay witnesses and results remain byte-identical. Both readers execute all six combinations over one actual socketless Cap’n Web batch. The static subtree and deferred kernel also match on step jobs, transitions, and the projected init/write/observe signals for both outcomes.

### Deferred intrinsic condensation: DFS root and TDZ
Exact `d3a06b9555b28aa3e04ca45838a0caa6751e2e57` preserves the prior normalized deferred-DAG artifact, result and full replay in one socketless Cap’n Web batch. Reversing the root changes lexical readiness without changing the right module’s source bytes: native and modeled runs agree on successful target publication vs a right-member ReferenceError shared by all three catching imports. The failed target has neither a ready export nor a namespace. Static and deferred condensation jobs, transitions and subtree observations agree; the checked replay prefix has the same snapshot and next step. Wrong descriptor root, stale/foreign prefix and fake host receipt are refused.

### Active eager/deferred intrinsic module join
Exact `309abe8feb24469ed567b953d4da5b72090bde71` runs with byte-identical prior deferred condensation in a socketless Cap’n Web batch. The deferred parent actually attaches to the already-active relay while the shared leaf is parked, with both root cells uninitialized and no namespaces. Native Node confirms one leaf observation and the causal success trace with distinct ready root cells. On failure, both roots retain leaf origin and reason 42, without a ready root cell or namespace. The bounded prefix reproduces the real next job; wrong eager root, changed/cross-artifact import records and external receipt requests are refused.

### Owned thenable adoption
Exact `791cec645010d60ae95691753fcfdae4d37e8725` coexists with byte-identical eager/deferred artifact, result and replay in one socketless Cap’n Web batch. Native effects and the modeled FIFO agree on one captured then/get and one invocation before queued resume, keeping the output cell uninitialized at adoption. A resolve callback wins over later rejection/throw, pre-callback throw rejects, and reject-first stays rejected even after a resolve call. The sibling completes independently; failed lanes publish no entry scalar. Incorrect resolver outcome, malformed resolver artifact, external host grant and foreign evidence are refused.

### Owned then-property lookup
Exact `3826423837d54624a987f5eaf81513d7adfefa87` coexists with byte-identical thenable v1 in one socketless Cap’n Web batch. Native and modeled Read/Get occurs synchronously once; a successful getter queues only its saved method, throwing lookup rejects without any then invocation or output, and noncallable then yields only the admitted scalar projection. v1 and v2 can both yield 7 despite different traces; v1 history substituted under the registered v2 envelope fails replay. The raw object projection, wrong reader and foreign evidence are refused.

### Nested owned thenable: two separate FIFO jobs
Exact `fad46cdd9bfb3879f352880cea15bacf381ec4c8` coexists with byte-identical then-property v2 in one socketless Cap’n Web batch. Native and modeled chronology separates synchronous inner Get from the later inner invocation, and late outer reject/throw does not replace nested resolution. Inner callback rejection and inner getter throw leave different traces and job counts; a controlled same-reason variant still cannot substitute its replay. Malformed resolver, foreign prefix and raw object output are refused, leaving no resolver or object authority outside the fixture.

### Computed intrinsic Promise.all
Exact `972a56de55fb4533f3825f565d04f2248f2c4bb8` coexists with byte-identical nested thenable artifact, result and replay in one socketless Cap’n Web batch. Native computations and the reducer agree on actual arrival order [1,0] and input-ordered outputs 13/21. Rejection 42 from the first arrival persists despite already queued loser observation and later reason 43, with one owner resume and no output. Wrong descriptor and external receipt are denied, and a forged arrival index or foreign prefix fails diagnostic replay.

### Computed intrinsic allSettled and race
Exact `5986800b7ae8754c915ce9265ae1af997fafc1e9` runs alongside byte-identical computed all in a single socketless Cap’n Web batch. All four native controls match the pulse; allSettled waits for both indexed records before projecting false or reason 43, whereas race resumes for the first fulfillment 21 or rejection 42 and preserves the later already-queued loser effect without another resume. A computed-all run can yield the same 21, but its different policy/replay does not substitute for race. Wrong projection policy, foreign witness and external fixture receipt are denied.

### Computed intrinsic Promise.any
Exact `f08521253d626794cfb53f0402e314cb085f939a` coexists with byte-identical computed race and allSettled artifacts, results and replay in one socketless Cap’n Web batch. Native controls confirm early reason 42 does not settle the result and later fulfillment yields 13. When both reject, private catch projects only permitted ordered scalars (43 at index 0, 42 at index 1, or Boolean AggregateError name check), with no raw error or array in the catch job. A controlled different reason retaining the same Boolean result has a distinct history and cannot substitute for the approved witness. Wrong mode and raw-error output are refused.

### Computed intrinsic finally
Exact `a57566a1b568c7b4d8299336653829741dff704e` coexists with byte-identical computed any in one socketless Cap’n Web batch. Native and modeled successful cleanup preserve fulfillment 13 or rejection 43; rejected cleanup overrides with 42 via thunk/adopt/forward, whereas synchronous cleanup throw 44 needs none of those jobs. Only the any arm gets its guarded catch; selecting its same scalar 42 does not let its distinct history validate as ordinary rejected cleanup. External cleanup replies, invalid computation and foreign proof are refused.

### Computed intrinsic Promise executor
Exact `7e79cfafa27efaa5a3a7996bb3e34d6242980ef5` coexists with byte-identical computed finally in one socketless Cap’n Web batch. Native and modeled effects of private executors run before sibling observation and any queued reactions, while the eventual result cell remains uninitialized. The first settlement wins, including pre-callback throw vs post-rejection throw. An alternate rejection-then-throw plan yields the same scalar 42 as the native pre-callback throw fixture, but cannot substitute its history. Invalid executor recipe and external receipt are refused.

### Owned async return adoption
Exact `5092cbf8b3b3d20b3d9d059a40bd60e50c034aa9` coexists with byte-identical private executor in one socketless Cap’n Web batch. Native four-way traces match a synchronous function prefix and getter, queued invocation of the saved method before caller continuation, and fulfillment, rejection, recovery or getter throw. Getter throw never invokes the saved callable. Admitted getter-throw and callable rejection can project the same reason 42 while retaining different diagnostic histories; substitution fails. External reply, wrong reader and distinct foreign proof are refused.

### Owned return await vs bare return
Exact `fd35124214051ba758ef4d41fa00bcbe1313bc72` coexists with byte-identical prior async-return artifact, result and full replay in one socketless Cap’n Web batch. Native and modeled histories keep the original catch frame only for return await. Bare and awaited fulfillment both yield 8 but take distinct continuation paths; rejection invokes the local catch only in the await case. Getter throw and callback rejection differ in adoption, and a controlled same caught-result 44 does not make their histories interchangeable. Wrong scope, cross-artifact or substituted replay, and external reply are refused.

### Neutral Promise phase store: same-owner independent inputs
Exact `f2f97329a50f38c0e2e01e835eaa673a09443bcc` runs beside byte-identical older bare/awaited artifacts, outputs and replay in one socketless Cap’n Web batch. Native synchronous captures retain distinct receivers (7 and 70); only input 1 retains and consumes the await-return catch, and indexed settlement preserves rejection 42 and fulfillment 54. A controlled alternate receiver with identical outward scalar does not validate as the original history. Wrong slot, foreign proof, descriptor drift and external reply are refused. This is scoped conformance for a shared phase store, not broad semantic expansion.

### Checked owned class/array composition
Exact `b0dc085579128b66cf4d70de09d33a2db98ffeeb` and TypeScript frontend from `8f4e9be732bd68f029d965edb007bb59758c7617` run one checked two-module artifact over actual socketless Cap’n Web alongside the unchanged Promise-phase reader. TypeScript 5.9.3 whole-program ESM bytes match both pinned emitted modules, and all four scalar ports match independent hand-authored native control. Derived bounds are checked from operations; over-budget arrays, off-profile opcode, raw class export, same-value wrong port and foreign replay are refused. Top-level await is explicitly not admitted by this composition.

### Checked local class/array composition /2
Exact `1dcbb80aceb577f04d4b13fac85e350ebfba1206` coexists with byte-identical /1 in one socketless Cap’n Web batch. Strict TypeScript 5.9.3 checks and emits the single-module fixture byte-exact; native and modeled trace [10,25] and exports 18/25/26 match. The one owned allocation's scalar field is passed as an actual number to the ordinary frame; omission versus one hole yields different arity and result, and copying a sparse array densifies its first slot. Wrong operation roles or bounds, raw object output and foreign replay are refused. The earlier multi-module frontend is not broadened by this direct standard-compiler check.

### Checked class/array composition /3: TLA dependency gate
Exact `73a78e1f7ac85ee1ea2772b3d88aa185ec632825` and byte-identical v2 coexist in one socketless Cap’n Web batch. Strict TypeScript 5.9.3 emits both success/failure module pairs byte-exact. Native pulse and modeled jobs confirm the intrinsic provider gates all consumer heap effects; rejection leaves every consumer output unpublished. The ready import is observed before the ordinary body, not used as the constructor input: the body is byte-identical to v2's literal-based operations. A controlled changed awaited scalar with identical outward result has a different queued history and cannot replace the original proof. Wrong provider opcode, external owner receipt and foreign replay are refused.

### Checked class/array composition /4: awaited constructor input
Exact `36aa4c12185b22db286e34b3eb29c4519d2a9b93` coexists with byte-identical gating-only /3 in one socketless Cap’n Web batch. Strict TypeScript 5.9.3 emits all three module pairs byte-exact. The constructor now consumes the ready provider cell, then its private field feeds default/spread calls: native 7 yields 25/26 and native zero yields 4/5. Provider rejection leaves no allocation or output. Wrong defining cell, owner/fixture delivery, foreign replay and altered intrinsic-settlement history with the same outward results are refused.

### Checked class/array composition /5: same-module private allocation across TLA
Exact `9f1a702231e362ac76fd4f5026d40e47b1fef16f` coexists with byte-identical /4 in one socketless Cap’n Web batch. Strict TypeScript 5.9.3 emits the exact native-control success/failure artifacts. A single instance is allocated with 7 before the intrinsic owned suspension; success writes 0 to that same receiver and then evaluates the spread defaults, producing 4/5. Rejection retains the prefix observation 10 (native pulse separately confirmed), with no post-resume mutation, array/call, or output. Changed occurrence, external owner receipt, invalid target and foreign replay are refused. This is modeled in-process continuation and diagnostic replay, not live cursor/checkpoint restoration.

### Checked class/array composition /6: two intrinsic sites
Exact `bc56900d9dbf22a0ea8607c0193f17289a3a6de4` and byte-identical /5 share one socketless Cap’n Web batch. Strict TypeScript 5.9.3 emits exact bytes for three native controls. One record and one sparse array survive both owned intrinsic sites. Success mutates the original receiver twice (2, then 0) and expands the same array twice. First rejection (41) never creates the second pending site; second rejection (42) preserves only intermediate write/spread and never publishes. Replacing site 2 with site 1 in replay, foreign witness, older format and external receipt are refused. No live checkpoint restore or generic iterator claim.

### Owned live array cursor across TLA
Final reader `5b53d8cbf29a6dd88adab393b660384f6af7e8e0` includes core `e6659a8603adc5ab07e52032498609d1638afbdf`; byte-identical prior composition /6 shares one socketless Cap’n Web batch. Strict TS 5.9.3 emits exact bytes for all three native controls. One array is shared by the cursor before/after intrinsic await; extension from length 1 to 2 lets its second next return 9 or zero, while rejection leaves index 1, length 1 and no output. Inspection represents the initialized binding as an opaque tag; altered cursor index or array provenance, foreign witness and raw cursor output are refused. This is an in-process live cursor, not transferable restore authority.

### Owned array for-of with a repeated intrinsic await
Exact `639feab8e9c67a4adc0bcdac536fd2f42e7fdd8c` runs alongside byte-identical live-cursor /1 in one socketless Cap’n Web batch. Strict TypeScript 5.9.3 emits exact bytes for four native controls. A single lexical await site supports distinct owned runtime occurrences 1–3, observing live mutation; skip/break reads once without a request, ordinary break has no extra read, natural exhaustion reads three values, and second rejection does not publish. Wrong actor, body site or ordinal, foreign witness, forged plan and external settlement are refused. No generic iterator or restorable runtime claim.

### Array for-of: synchronous finally after intrinsic suspension
Exact `716aac65149e944a4838a24c632267cebab9af76` plus byte-identical prior /2 run in one socketless Cap’n Web batch. Strict TS 5.9.3 emits exact bytes for native break, continue, rejection and override controls. Each visited iteration runs cleanup once, including rejection resume: normal cleanup preserves break, continue or throw; an authored finally break replaces a pending rejection. Break and rejection do not read another array element. Wrong occurrence, body site or pending completion, foreign replay, older reader and external receipt are refused. Awaited cleanup remains outside this profile.

### Array for-of: awaited cleanup retains a pending completion
Exact `8c6b30d65aa808ebf023193c2e2a8c6beadac9e8` runs alongside byte-identical /3 in one socketless Cap’n Web batch. Four strict TS 5.9.3 emits match pinned bytes and native pulse order. Body and cleanup share a numeric local offset but carry distinct phase/occurrence ownership. Cleanup success preserves pending continue, break or throw; failure at cleanup occurrence 4 replaces the active outcome and publishes no result. The two reason-99 runs have distinguishable histories, and substituting one witness under the other artifact fails. Wrong phase, ordinal, external receipt and prior-format forgery are refused.

### Array for-of: nested cleanup carries completion across outer await
Exact `beaaa326eee757bf8b0368fd1e73e4eeee6941df` runs with byte-identical /4 in one socketless Cap’n Web batch. All four strict TS 5.9.3 emitted fixtures match pinned bytes and native pulse order. The inner synchronous region can preserve or override the pending body completion, which then survives into the awaited outer region; outer failure overrides that result. No next array element is read at a cleanup suspension, and the output remains uninitialized through the outer await. Same reason 99 from body and outer paths has different replay evidence; changed region/ordinal, foreign or swapped prefix, malformed artifact and external settlement are refused.

### Array for-of: both nested cleanup regions await
Exact `a3256d6e2989e1a9edff1037937d9a5745f1a55b` preserves byte-identical /5 in one socketless Cap’n Web batch. Four native controls match strict TS 5.9.3 byte-exact emitted fixtures. The six owned resume occurrences distinguish three regions with the same numeric offset; neither cleanup starts another array read or publishes early. Rejection precedence retains body42 unless inner77 replaces it, then outer99 replaces that. Controlled same-reason99 body and outer witnesses are not interchangeable. Wrong region/ordinal, requester receipt, foreign witness and forged budget are refused.

### Array for-of: lexical catch and awaited finally
Exact `bab94bef73162f36f1950ad488b0451441df8f31` runs with byte-identical /6 in one socketless Cap’n Web batch. All four strict TS 5.9.3 emitted fixtures match pinned bytes and native order. One scalar catch enters only on the protected body rejection: continue survives cleanup and reaches item 99, while a new throw 44 persists unless outer cleanup rejects 99. That cleanup rejection does not reenter the lexical catch. A controlled reason-99 catch versus cleanup variant produces different replay history and cannot substitute; forged pending completion/ordinal, invalid catch scope, foreign replay and external receipt are refused.

### Array for-of: awaited lexical catch
Exact `f19f42bbd136d118235fbfd9559be1f734c7a813` coexists with byte-identical /7 in one socketless Cap’n Web batch. Strict TS 5.9.3 emits all four native-control fixtures byte-exact. Catch retains its numeric binding across the owned await; fulfillment can read it again and continue or rethrow, while catch rejection skips that suffix without entering another catch and still runs awaited finally. An equal outward reason 43 from catch-await rejection versus authored rethrow has distinct input and source-site history. Forged binding/occurrence, swapped or foreign witness, older format and external receipt are refused.

### Owned custom sync iterator with awaited body
Exact `b9f436c25c4d65a187d932460c2c993fa7af1e95` runs with byte-identical prior array /8 in one socketless Cap’n Web batch. Strict TS 5.9.3 checks and emits all five pinned cases byte-exact, matching native break, natural exhaustion, throwing close, pending body error and throwing next. While suspended, only the owned resume is queued; close cannot run until the pending body is resolved. A throwing close replaces break with 99 but preserves an already pending body42; next88 does not call return. Wrong cursor/ownership and foreign evidence, forged iterator state and raw owner output are refused. No generic iterator or restore claim.

### Owned custom async iterator: separate method await and consumer
Exact `cc94cfe53c36826f570dcc8f913491e1d425ee4c` runs with byte-identical prior custom sync profile in one socketless Cap’n Web batch. All five strict TS 5.9.3 fixtures emit pinned exact bytes and match native pulses and method order. Every next/return has distinct method-await and consumer reactions; pending close cannot complete before return consumption. A throwing/rejected close replaces break, not an existing body throw; rejected next never calls return. Controlled body99 and return99 produce the same outward trace/reason but different histories, which replay refuses to substitute. Wrong request/phase, invalid iterator artifact, foreign evidence and raw handle port are rejected.

### Owned Async-from-Sync iterator /2

Pin `e1885242387856e0a9eaf0eb383f1d7a910041fb`. One socketless Cap’n Web batch runs five strict TS 5.9.3 byte-exact fixtures matching fixed native Node and Bun controls. Yielded Promise rejection closes the synchronous iterator once during unwrap without an additional awaited return; normal break awaits the return value, whose rejection replaces break but does not replace a prior body throw. Exhaustion never returns. Independently compare identical outward reason/trace via different histories: replay rejects a substituted prefix, altered request/phase, wrong artifact family, and raw iterator port. Unsupported rejection-close return profiles fail before submission. Prior custom async /1 bytes and replay are preserved. These are bounded conformance checks, not generalized adapters, host exception reporting, or proof.

### Owned lexical Error catch /9

Pin `bfc28e4f30ab24cecdaec43f3eb3f0af314b292c`. Four strict TS 5.9.3 byte-exact fixtures match fixed native Node observations. In one socketless Cap’n Web batch, distinct authored TypeErrors with equal name/cause select distinct lexical identities. The selected internal record survives the catch await and rethrow into pending cleanup; cleanup rejection overrides it with 99. Public rejection is only a ground projection, with no object, identity, stack, or message. Same public descriptor with a substituted history or bound identity fails diagnostic replay; wrong family or private cell port fails registered dispatch. Prior Async-from-Sync /2 artifact and replay remain byte exact. No general Error support or formal proof.

### Mixed primitive and private Error catch /10

Pin `f9ff7c5a75c2d129dbeb4a410b2b9c09ad52db6d`. Eight strict TS 5.9.3 byte-identical fixtures match independent Node pulses and ordered catches. One socketless Cap’n Web batch carries present tagged undefined, null, false, or zero through an awaited catch, either to its exact terminal rejection or on to the authored Error rethrow, without a scalar success export. Deleting the undefined binding or substituting an authentic equal-terminal-result null prefix fails replay. Invalid primitive tag/payload and raw catch observation fail before wire; wrong reader/private port fails registered dispatch. Prior /9 bytes, result, and history remain exact.

### Exact signed-zero and private Error catch /11

Pin `c89cefc42f5225d138229e1a37f500bc57100e09`. Three strict TS 5.9.3 byte-exact sources match independently authored Node pulses and results. A single socketless Cap’n Web batch preserves both signs through awaited catch, JSON transport and shared special-number reprojection: strict equality agrees while SameValue distinguishes. A genuine alternate with the same later Error but a different intermediate observation cannot replay against the original. Replacing the owned negative-zero binding with positive zero, malformed typed tags, private ports and wrong readers fail their respective gates; earlier /10 artifact, output and replay bytes remain exact.

### Exact nonfinite Number catch /12

Pin `0b4f0871f7e664de6309b1be8ff7c81a8e6773c5`. Four strict TS 5.9.3 byte-exact sources match independently authored Node pulses and outcomes in one socketless Cap’n Web batch. NaN is not strictly equal to itself but is SameValue; both infinity signs remain distinct after actual transport and shared codec reprojection. Catch/rethrow and subsequent private Error preserve exact occurrence and tape. A genuine alternate with the same projected Error but different intermediate observation is not reusable as evidence. Raw nonfinite scalars, wrong tag/reader and private output port are refused; previous /11 signed-zero bytes and history remain exact.

### Ground BigInt and lexical strings in catch /13

Pin `c4722a5c499dcd7b92745131432dd8bbdc9c992b`. Five strict TS 5.9.3 byte-exact sources match independent Node traces and rejections. One socketless Cap’n Web batch preserves 9007199254740993n, distinguishes 7n from 7 and "7", and preserves astral/composed string units without normalization. A path-like string is data only. Two separately admitted equivalent Error-ending plans differ in catch value type and cannot exchange evidence. Wrong BigInt decimal/lone-surrogate carriers, reader and private port are refused under this bounded profile; prior /12 artifact, result and history remain byte-identical.

### Private owned record in catch /14

Pin `e1c87512085d201b34c1560d811f91b7cb318aa8`. Two strict TS 5.9.3 byte-identical sources match fixed Node traces over one socketless Cap’n Web batch. The original private receiver survives catch await, sees the named mutation from 7 to 9, and can rethrow; a separate same-shaped record still reads 7. Both wire rejections are opaque and contain no usable identity or export. Substituting either the second record in an actual suspended catch or the authentic other operation history is refused. Out-of-scope record reference, field/output and reader checks stay separate. Prior /13 descriptor, result and evidence remain byte exact.

### Private owned Symbol catch /15

Pin `d946f3b32fe3a98811593882ea99215a12c3fc9b`. Two strict TS 5.9.3 byte-exact fixtures match independently authored Node traces for two same-description Symbol keys. The selected original key survives an awaited catch, reads 7 or 9 and rethrows through cleanup in one socketless Cap’n Web batch. Only an opaque scalar-data marker reaches the caller, with no description, raw identity or export. Substituting the other genuine history or its private key is refused; malformed key references, registry Symbol and private output fail separate admission checks. Prior /14 artifact, result and replay stay byte exact.

### Computed catch payload union /16

Pin `453201b9f2e190a45abe9b99938950c4865f2eb7`. Two strict TS 5.9.3 byte-exact sources match independent Node pulses over one socketless Cap’n Web batch. The same dispatcher derives number/record/Symbol for the three-way selector, but only number/record and no Symbol cells for the two-way selector. It checks over- and under-declared domains against the receiver-owned envelope. Wrong selector, missing owned comparison, substituted branch/foreign evidence and private export are refused; prior /15 Symbol artifact/result/history remain byte-identical.

### Inductive pure callable certificate

Pin `bf372afdd4fa388a6aa1cdcc522206d45f71d939`. Check the selected source and actual emitted bounded callable before queuing any wire request. A stale term, reordered premise or commuted target fails at zero requests. An authorized envelope runs through the same socketless Cap’n Web receiver with or without an out-of-band check; proof terms are not wire credentials. An alternate valid certificate with the same module observations and export still cannot execute under the original registration; the changed threshold is distinguishable at callable input 2 (9 versus 11). Fixed native controls cover both callable branches. The prior row witness and artifact are preserved. This is bounded inductive certificate checking under stated source/target projection and execution assumptions, not a mechanized theorem, provenance or default production enforcement.

### Inductive abrupt callable certificate

Pin `804489fe10e59356a43b2febf5e341175273a083`. An independently checked source/IR relation checks lexical binding and ordered operand paths for the pending numeric throw and the finally return that replaces it. Incorrect proof data or equal-outward-result alternate pending payload refuses before zero requests become one. A valid certificate for the alternate does not authorize it at the receiver. The actual registered Cap’n Web plan runs checked and unchecked alongside the pure reader, records pending 12/15 before cleanup and publishes 7/12; the alternate locally records 22/25 with identical public results. Native controls and the older pure certificate plus /1 and /2 witnesses remain exact. This is bounded validation, not general proof or runtime authority.

### Inductive owned async certificate

Pin `b0553f90c5d62a994676eeb27d1f343dc19b634f`. The diagnostic independently checks source/IR ownership, lexical binding, both lazy branches, and caller write before any wire request. Bad site, reply binder, a dormant operand change, and proof containing a would-be receipt are refused at zero wire requests. The actual registered Cap’n Web fixture matches native outputs 10 and 18 plus rejection without export; the other owner still reaches 26. Valid static proof does not grant an unregistered artifact or a cross-session execution receipt, and the authorized no-certificate path still works. Prior pure and abrupt terms are byte-identical. Bounded inductive check only, not a proof of transport security, host behavior, or full language parity.

### Inline GraphDL to certified registered callable

Pin the authoring adapter `1cf49ca18906ea7c8071b28c303547aa4b417e98`, primitives reader `c95dff31436015190d225e576a31b9d7db02b6e1`, and YAML 2.8.2. The supported Function declaration parses as inert source, lowers to the byte-identical direct Linked envelope, and checks an inductive certificate out-of-band before one actual socketless Cap’n Web batch returns observation 7 and result 12. CRLF produces the same normalized source. Chomp strip requires new evidence despite an identical artifact. Invalid declaration, duplicate key, wrong language, unsupported body, stale normalized evidence and altered fixed caller fail at zero requests. A valid alternate certificate cannot authorize an unregistered artifact; prior async certificate terms and checks remain exact. Use the existing pnpm YAML 2.8.2 installation or set `COEXISTENCE_YAML_ROOT` to that package root. No MDXLD, general TypeScript/ESM, or default enforcement claim.

### Certified closed Program bytes on two runners

Pin primitives `334474c3a0f793a3deec08b073a684606a07460b` and RPC adapter `1f4add940c069bfd940296ca1947d250deb6ebfb`. The same certified YAML-derived Program byte vector runs unchanged in an independent primitives interpreter and in the existing linked adapter in one actual socketless Cap’n Web batch alongside the direct linked lane. Both return result 12 and observation 7. Receiver-owned registration compares the exact byte vector using the existing fixture registry. A different well-typed certifiable vector yielding 13, and a reordered compact JSON vector yielding the same 12, both work in the functional parsers but are refused by that registration. Invalid menu/dependency data stays outside the cut, and a certificate adds no authorization. No production endpoint or command, signing, or general Program/ESM support is claimed.

### Certified closed abrupt Program bytes

Pin primitives `40f43107af55164c326368862309f96e60da24c7` and RPC adapter `3564855a4fd805cebd54cb00a60c5103c2b30ecd`. Both exact authored YAML-derived vectors match independent primitives and linked runtime internal traces (protected throws 12/15 versus 22/25, replaced by cleanup returns 7/12). A single socketless Cap’n Web batch runs separately registered vectors alongside the unchanged pure vector, all returning strictly result 12 and observation 7, with no pending completion or internal operation out. The existing registry refuses a valid same-public-byte-scope swap; a stale certificate fails before wire and a valid certificate is not registration. No new production wire API or broad language guarantee.

### Closed intrinsic TLA Program bytes

Pin primitives `ec9a1d32a5d93b807b88617d8c2befbac5fb1274` and RPC adapter `04c2184ffc90e2b7b0c960f5eaf6a79a2b9dd73d`. These capsules are compiled from fixed direct ESM, not from GraphDL. Identical byte vectors yield matching independent and linked start/resume/settle observations for fulfillment and rejection; the result and dependent stay gated until settlement, and rejection publishes no export. One socketless Cap’n Web batch with the earlier pure and abrupt vectors returns only public results/effects, not private queue or typed state. Receiver-owned fixture registration refuses genuine swapped vectors and externally injected receipts. No new production endpoint or generic demand for scheduling authority.

### Owned receiver and sparse argument state through intrinsic suspension

Pin primitives `40c96b470c5357c9e52fbc3967d46906da1c99c8` and RPC adapter `02d9df40dce729cae3aaffae4961df13daea73a4`. Actual strict TS 5.9.3 byte-exact emitted sources lower to unchanged v5 Linked bytes. Independent primitives and linked inspection agree on all three steps, the same original private receiver, retained sparse/empty arrays, outcome gating and new cursor on each later spread (not a persisted cursor). Native results are 4/5 for omission and explicit spread undefined; rejecting keeps observation 10 only and publishes no export. One socketless registered Cap’n Web batch coexists with old pure, abrupt and intrinsic vectors; altered or other admitted vectors and injected receipts do not authorize an invocation. Wire returns no private receiver/array/queue state.

### Two intrinsic suspensions over one owned Program frame

Pin primitives `638334c3331408bcab613a46ed0f915c5da5adf6` and RPC adapter
`f90e067b3979d99e6bfde7bf9108c325d1542d9d`. Three strictly checked TypeScript
5.9.3 fixtures emit the exact archived JavaScript. The independent and linked
interpreters consume the same unmodified Program bytes and compare the same
receiver and sparse array at sites 5 and 8. First rejection skips the second
site; second rejection preserves the interim write and effects without an
export. The actual socketless registered batch includes the unchanged v5
byte vector, rejects cross-owner vectors and external receipts, and exposes
only public effects and outcome. Neither checkpoint restoration nor live
cursor persistence is tested here.

### Live private cursor across one intrinsic suspension

Pin primitives `d7d4862e6f65883303b53478d4c10717fa030cde` and RPC
`7cc070f0bc386bd0c75dd470ae2f0bd702090758`. In a local setup where those
objects live in separate clones, pass their local paths as
`CURSOR_PRIMITIVES_REPO` and `CURSOR_RPC_REPO` when staging the manifest.
The same authored strict TS 5.9.3 fixture bytes drive both independent
and linked runners. Their private cursor retains its array identity
across the await, then sees the appended 9 or 0; rejection leaves cursor
index and array length at 1 with no export. The one registered socketless
Cap’n Web batch also admits the prior v6 vector unchanged and refuses
cross-owner substitutes or external receipts. Wire results withhold
private cursor and queue details; this is not durable restoration or
general iterator conformance.

### Repeated visits to one owned await site

Pin primitives `9d4a117ae02455cf0447f94d391b917f6481142e` and RPC
`8753ed04204e55006a272249125ddd7e67ad863d`. Four unchanged,
strict checked TypeScript 5.9.3 fixtures match native and both independent
Program readers. The same static site opens fresh dynamic occurrences;
the live cursor sees the mutation to 9. A break before awaiting opens
no site and reads no next element; an awaited rejection never publishes
a result. Exhaustion observes the third value. The actual socketless
Cap’n Web batch also registers the earlier cursor vector unchanged, refuses
other valid vectors and external receipts, and returns no private cursor
or continuation state. The adapter shares the earlier staged linked-runtime
files because both pinned repositories contain identical runtime blobs.
