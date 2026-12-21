# Canonical namespace graph

The opted-in namespace graph version negotiates one static-DAG envelope,
not separate wire formats for asynchronous observation and Unicode keys.
Its linked operands, defining cells, and scheduler are the existing canonical
ones. The receiver derives the key-observation and suspension requirements;
it never accepts asserted readiness or a claimed publication edge from the
sender.

The common slice allows zero, one, or two fixture-controlled awaits. Each
async owner must demonstrate a post-resume write to a mutable cell used by
a downstream namespace route. In a two-owner graph, the receiver derives
whether both owners are initially eligible or a transitive static dependency
delays one. Rejection does not admit a blocked dependent. A separately scoped, occurrence-checked
fixture reply delivers one owner at a time, after internal work quiesces;
only then does that owner get a resume job. A failing entry does not cancel
an already-started independent owner. Other sources can remain synchronous and
share the same namespace export table. Source spellings are compared by
their exact well-formed UTF-16 names, not normalization. Export readers
see only verified scalar cells after entry completion. Cycles, more than two awaits, arbitrary promises,
and ambient host effects remain outside this common namespace version;
the stricter older readers still negotiate separately.

The same envelope has a negotiated `+closed-json` capability when a bounded
static host sidecar supplies JSON leaves. One fixture byte table backs
per-importer default aliases with exactly `with { type: 'json' }`. The
provider validates all bytes and requests during linking and resolves only
the numeric `.count` operand; the ESM evaluator retains ownership of module
ordering, cells, await jobs, effects, and publication. Neither a source
record nor its descriptor can grant filesystem or URL authority. The
standalone JSON host profile keeps its independent negotiation.

`linked-source-manifest.mjs` verifies correspondence between an explicitly
supplied bundle and its linked envelope. The compiler records module ID,
zero-based statement index, UTF-16 start/end offsets and emitted instruction
or import-table index. Entries cover owned awaits, JSON attributes and the
admitted JSON scalar reads. Verification recompiles and matches the complete
envelope and mapping rather than trusting either claim. The mapping is
separate from the execution artifact, replay state, and host reply options.
It is not source authorship, provenance, a signature, or authority; compiler-
equivalent inputs can yield the same mapping.

The same scheduler can negotiate bounded `+literal-callable` operations,
including in a JSON-backed graph. A named hoisted default function and an
owner-only replacement lower to immutable literal-return recipes, not
executable source. A nullary call through a linked namespace route resolves
the current defining-cell recipe and initializes a normal scalar cell with
its result; namespaces and callable objects still cannot be scalar outputs.
The mapping verifies callable write and call sites as well. General function
bodies, receiver-dependent methods, closures and async functions are outside
this slice.

The negotiated `+lexical-callable` profile admits lexical default arrows of
the form `() => ownConst`, where the same defining module initializes the
immutable cell from a bounded numeric literal. A run creates opaque callable
identities and keeps their body/cell recipes in a private table. Calling an
import alias or a namespace route resolves the same callable allocation and
reads the captured cell at invocation, not at creation. The compiler manifest
records the exact source declaration and linked capture; it confers no authority.
This is a first closure slice across distinct module environments, not a factory,
parameter, nested-scope, generic JS closure, or Function object claim.

The `+parameter-factory` capability admits a local `const make = (x) =>
() => x` and later `const` bindings initialized by direct calls with bounded
integer literals. Each call instantiates a separate immutable parameter
binding and a distinct callable identity; re-export aliases keep the same
identity. A narrow strict-equality operand compares two resolved closure
bindings without exporting callable objects. The body is lowered once per
factory to the known parameter-read operation; the source manifest maps the
factory declaration and each call to linked sites. This does not admit
factory aliases, arbitrary arguments, mutation, recursion, or dynamic code.

The distinct `+mutable-parameter-factory` capability additionally admits
`const make = (x) => () => x += literal` for bounded numeric literals. Each
call produces one private scalar activation, and closure invocation reads,
updates, and returns that scalar. A re-export affects the same activation.
The compiler manifest records the source factory's write operator; runtime
signals record defining factory, allocated closure cell, and before/after
values. Checked replay rejects swapping equal-valued activations. This
covers one pure local mutation operation, not arbitrary closure graphs
or write capabilities portable across runs.

An async namespace graph with a mutable factory also derives
`+capture-checkpoint`. After each modeled module job the read-only
inspection now includes already allocated mutable parameter cells,
their current numeric state, and their factory/closure binding IDs.
A replay witness is rerun from the validated plan, not restored from
an inspection. The owned TLA fixture mutates one capture before
suspension, resumes and mutates it again, then reads and calls via a
transitive namespace route. Rejection leaves both private cells at
their suspended values and prevents publication. This does not add
general async functions or suspended call frames.

The derived `+async-closure` capability admits a single owned source
invocation in a module: `slot = await localClosure()` when the lexical
factory returns `async () => { await pause(0-or-1); return x += literal }`.
The body owns the existing captured parameter. Its resumed job mutates
only after the fixture fulfills; a separate caller continuation writes
the linked destination and releases its dependents. On rejection neither
the capture nor output changes. The inspection exposes frame provenance
and phase only. This models the fixture's single suspension path, not
arbitrary AsyncFunction, general Promise reactions, or external I/O.

With two independent statically reachable async closure callers in
different modules, the same data plan derives `+parallel-owned`.
Both admitted `pause(1)` markers suspend awaiting a controlled fixture
reply; the option supplies settlement by module and occurrence, not the
plan. Only the owning body may resume. A reply drains its body and
caller reactions before the next modeled host delivery turn. Native
fixtures compare forward, reversed, and failing deliveries, including
the independent body's continuation after one failure. Dependent
owners, mixed ordinary awaits, multiple invocations per module,
general Promise scheduling, and same-turn co-delivery remain outside.

The same parallel-owned plan also accepts provider execution option
`fixtureReplyBatch` (two replies) in place of `fixtureReplies` (separate
host turns). The runner checks that both occurrences are live at the
start of the batch, stages both callbacks before draining, and then
continues through their FIFO body and caller reactions. No new source
syntax or plan authority is added. A native `queueMicrotask` checkpoint
after the two resolutions and before either caller resumes distinguishes
these routes. The batch option is deliberately unavailable to the serial
dependency profile or any source path without two independent owners.

The same async closure lowering accepts one explicit bounded numeric
argument when the closure body declares one plain parameter and adds
that parameter to its capture after the fixture await. The derived
`+scalar-call-frame` flag distinguishes this additional semantics.
The linked invocation retains its argument in its owned frame, and
the source map ties the argument and capture-write operand to distinct
source statements. `stepClosureAddition` is a pure transition for
literal and argument-driven additions, shared by existing closure forms.
A candidate preservation statement for this slice: on fulfillment of
an admitted frame the transition changes only its resolved capture by
the selected delta and returns the new scalar; rejection returns no
write. Receiver-side ownership/commit and replay are separate. Native
comparisons are conformance evidence, not a mechanized proof.

A parallel-owned async closure can additionally bind a bounded fixture
fulfillment as `const reply = await pause(1)` and return
`capture += argument + reply`. The AST lowerer requires these exact
operands, distinct lexical names, and derives `+scalar-fixture-reply`.
The receiver validates the full delivery script before starting; only a
fulfilled reply to a matching payload-bearing owner has a bounded integer
`value`, and rejection carries none. Both the immutable call argument
and authorized scalar payload feed the same pure transition. Old
payload-free plans retain their options and capability names. This is
still a fixture-only ABI, not general host value delivery.

Literal, argument, and argument-plus-reply recipes normalize to one typed
numeric expression tree before execution. Existing source and wire recipes
retain their prior digest and capability. New bounded grouped additions
derive `+numeric-expression` and retain left/right order, literal leaves,
and binding-slot reads. Both operands still come only from the owned frame;
unsupported nodes or excessive depth/size fail admission. Evaluation is in
the existing pure transition, not a second runner. This is a basis for
a shared expression lowering and preservation argument, not an arbitrary
ECMAScript expression interpreter or proof.

Conditional numeric expressions additionally allow `a < b ? x : y`:
the condition must infer boolean from bounded numeric comparison and
both arms must infer numeric. Admission walks all arms and rejects an
unsupported node or out-of-bound literal even when it would be dormant;
runtime evaluates the comparison and only the selected arm. The
conditional profile's inspected write signals include ordered slot
reads, making accidental evaluation of the dormant arm observable
without running user code. Existing numeric-only signals stay unchanged.

The constrained async closure body can now declare one nested numeric
`let` **after** its fixture await, execute one assignment (optionally
under an `if` guard), and return a capture update using the local. The
same typed expression interpreter runs guards, initializers, sets and
the final result; receiver admission types each statement, forbids
self-read before initialization and requires all referenced slots in
scope. Local sets appear in checked write evidence only when executed.
This deliberately excludes scopes across another suspension, loops,
arbitrary effects and pre-await control.

A limited pre-await local uses the same typed statement/closure IR but
initializes from the call argument and literals before suspension. The
receiver excludes reads of the not-yet-bound reply from that initializer.
The scoped value is retained only in the owned invocation frame, read
by resumed control and discarded when its caller consumes the result.
Checked inspection records before/after values but is not accepted as
restore state; replay from trusted inputs rejects swapping two local
values. Post-await declarations retain their old behavior.

One sequential closure can use two fixture awaits in a single invocation.
The bounded compiler admits a pre-await scoped local, a first awaited
binding and local update, then a second awaited binding and final local
control/capture return. The same expression evaluator advances each
stage. The scheduled owner and invocation cell are unchanged, but the
second reply is authorized only at occurrence 2 after successful
occurrence 1 and cannot be batched with the first. Intermediate writes
are private and no caller reaction is queued until the final outcome.
Native success and rejection at each stage agree. Other combinations
of multiple invocations, general resume code, and lexical access to the
first reply after the second await remain unsupported.

The sequential closure normalizer treats the original two-await wire
record as a one-element intermediate instruction list. The three-await
form uses two admitted list entries, advancing the same local expression
machine by live occurrence rather than by source binding name. The
first rejected stage terminates the invocation and prevents later
activation; neither stage writes the capture before final success.
One-, two- and three-await admitted routes retain separate explicit
capability negotiation; no arbitrary number of awaits or arbitrary
source execution.

A guarded source block can skip the second suspension entirely. Its
typed boolean predicate reads only the immutable argument, first reply,
and admitted retained local. The receiver checks the fixture script by
evaluating that pure branch relation, and the live runner independently
takes the edge from its owned frame. A skipped edge never registers
occurrence 2; a taken edge does not publish until its own reply and the
caller reaction. The existing linear list encodings are unchanged.

A joined guarded path recognizes a following common awaited source site.
The receiver distinguishes source-site identity (initial 1, guarded 2,
joined 3) from dynamic occurrence. In the skip route the joined site
has occurrence 2; in the taken route it has occurrence 3. Both reply
admission and the live invocation check both numbers. Statically
recompiled source mappings expose each site's binding, not authority.
Rejected optional input prevents the join from activating; intermediate
private writes still do not publish. This does not admit arbitrary CFGs.

A closed source `for (let i = 0; i < 2-or-3; i++)` can repeat one
await-and-local-set body. The admitted literal bound is the invocation's fuel:
runtime takes a back edge to the same source site on fulfillment until the
bound is reached, increments the dynamic occurrence, and retains its one local.
Neither caller nor source label can grant another receipt. Rejection exits
immediately and prevents future receipts. The loop counter itself is not
a runtime scalar operand in this profile; arbitrary bounds, loop bodies,
and break/continue are not admitted.

The same bounded loop admits a single guarded, unlabeled `break` or
`continue` between its owned await and normal local assignment. The
typed guard uses the settled scalar and scoped frame inputs. A taken
break exits without registering another occurrence; a taken continue
skips the ordinary assignment but spends that iteration and can advance
only within the original fuel. Admission and execution use one pure
loop transition. The same site/occurrence and rejection checks apply;
labels, arbitrary statements, nesting, and unbounded loops remain out.

A bounded authored `try/finally` can hold one owned fixture await and
local update in each block. The protected body derives a normal or
site-owned fixture-rejection completion; both reach the cleanup site.
Successful cleanup preserves the pending completion, and rejected cleanup
replaces it with its own site identity. Only normal final completion
runs the following capture return and caller write. Transport/admission
errors never turn into language rejection. Scope is fixture completion,
not arbitrary throws, finally returns, host cancellation, or resource
cleanup guarantees.

A numeric source return can now be the protected body's pending
completion. It is retained with its value across the mandatory cleanup
await. A normally completing cleanup can change a local without
changing that already-computed value; an explicit numeric
`return` in cleanup replaces either a pending return or fixture
rejection. Rejected cleanup still replaces either outcome with its
own rejection. The common pure completion transition covers both forms.
No general thrown values, stack unwinding through nested scopes, or
ambient host exceptions are admitted.

A bounded authored numeric throw in the protected or cleanup source
block now has an explicit `{kind: 'throw', value, origin: {kind:
'source', site}}` completion. It is not a fixture rejection, even
when numeric values coincide with a normal return. Cleanup fulfillment
can preserve it, explicit cleanup return can override it, and either
a cleanup throw or fixture rejection changes the observable origin.
The linked graph propagates `SourceThrow` without publishing a scalar.
The runtime does not convert host faults or invalid inputs into it.

A separate bounded source `try/catch` lowers a numeric return or throw
from the protected body and one returned numeric expression from a
handler with an owned await. Handler input is the actual typed caught
payload: source throw and fixture rejection can carry the same scalar
but retain different origins. A return bypasses the handler; catch's
own rejected await propagates. Invalid options, malformed artifacts and
runtime faults are not admitted language throws. A handler plus finally
in the same source construct is not supported by this focused slice.

The admitted catch and finally transitions can now compose in one source
closure. Protected normal return bypasses the catch site and reaches the
same cleanup site as either a caught return or catch-await rejection.
The cleanup keeps its stable source-site identity even as its dynamic
ordinal changes. A normal cleanup preserves the pending completion;
an admitted cleanup return can replace it; a cleanup fixture rejection
propagates with site 3. The caller's publication remains gated until
the cleanup completes. Existing standalone catch/finally encodings remain
unchanged.

The bounded inverse nesting is also admitted: an inner awaited
`try/finally` enclosed by an outer awaited `catch`. The checked
scope order is inner cleanup, then outer handler only if the
resulting completion is abrupt. The inner cleanup shares the
existing return/throw/rejection transition; the outer handler
binds the resulting numeric payload, including a cleanup-site
fixture rejection. Evidence shows the two-handler stack projection
at each owned site, and replay rejects resurrecting it. This is
one fixed two-handler nesting class, not arbitrary stack unwinding.

Nested catch/finally and nested finally/finally both derive a bounded
two-entry handler stack from the admitted source graph. The machine
owns that actual stack. Dispatch pops to the next finally for any
completion, or to catch only for abrupt completion that catch can
handle. Receiver preflight and live resume use the same pure unwinder
and the same owned site/occurrence checks. Inner and outer cleanup
rejections retain separate origins; either outer cleanup return or
rejection can replace the pending completion. This does not generalize
the parser to arbitrary nesting or allow inspection to restore a stack.

A bounded loop body may wrap its one awaited guarded update inside a
source `try/finally` with an awaited cleanup update. The admitted
handler stack holds one iteration-local finally. A body `break` or
`continue` is retained as a typed pending completion until cleanup
settles; continuing then installs a fresh handler and occurrence,
while breaking does not. Cleanup rejection replaces loop control,
and rejected body still runs cleanup. Bounds limit at most three
iterations and six replies. No unbounded source loops, labels,
or arbitrary cleanup effects are admitted.

The receiver now normalizes the existing linear, guarded (including
join), and loop recipes to one small host-neutral continuation graph.
Nodes describe scoped updates, guarded edges, return edges, and a
bounded backedge. A single graph step is shared by fixture preflight
and live execution. The scheduler retains ownership, occurrence
checks, and capture commit; caller-supplied graphs do not grant
anything. Source compiler artifacts and their capability strings
remain unchanged. The handler-stack routes remain explicit separate
transitions, not part of this consolidation.

### Finite continuation step obligations

Nested handler routes and loop-finally now use the same
closureContinuationGraph / stepClosureContinuation boundary as
linear, guarded, and loop control. Specialized pure operators still
calculate typed handler completions; they do not choose an unchecked
scheduler target. Incoming stack identities and the executing handler
are checked against the node. Handler bodies are re-derived from
admitted source-linked data, not inspection. Legacy one-level
catch/finally readers keep their previous path and wire formats.

Candidate inductive invariant for the modeled routes (not a proof):

1. Base: the admitted tree binds every scalar read, literal and update.
   Normalize to entry site 1, occurrence 1, budget B at most 6, and
   the exact lexical handler stack of depth at most 2.
   Argument is immutable; the private local initializes once.
2. Suspended state: the owned invocation has exactly one outstanding
   site and occurrence for these single-body routes. The site is a node,
   occurrence is in [1,B], and the live stack and executing handler are
   the site-derived suffix and instruction. Frame data grants no authority.
3. Step: only a matching scalar fixture event may resume. The reducer
   preserves the private scalar type, pops scopes from the inside,
   skips catch on normal completion, and returns a terminal completion
   or an admitted successor with strictly decreased remaining fuel.
   Loop backedges reinstall the iteration handler only after cleanup.
4. Publication: a nonterminal step cannot publish an export or commit
   a captured-cell result. A terminal completion allows one owned caller
   reaction; only success writes the output. Rechecking a prefix derives
   the same local and stack from admitted input and fixture script, not
   restoration.

Native differential fixtures check both old handler profiles and a
new authored nested pair of overriding cleanup returns.

The legacy awaited catch-only, finally-only, and catch/finally forms
now also enter the common finite continuation boundary. Their typed
completion operators remain separate small reducers, but the old
scheduler-side route predictor is no longer independent: receiver
preflight and the live frame step the same derived graph. The
bounded staged source families (linear, guarded, loops, handlers,
and their admitted combinations) all use that boundary. The
original one-shot nullary/parallel async profiles still use the
simple direct await path rather than a staged graph. This change
does not alter source syntax, emitted artifacts, or capabilities.

The original one-shot and parallel async closure forms register a
receiver-derived one-node graph before evaluation as well. Its terminal
typed completion proposes either one capture write or rejection; the
owned runner commits and later schedules the already-existing caller
reaction. This closes the staged/one-shot semantic split for admitted
async closure bodies without changing either the serial/same-turn
delivery queue or source artifacts. Synchronous call bodies and the
module scheduler itself remain separate.

The bounded retained-reply callable graph allocates a fresh private nullary
callable at successful site 1, capturing that activation's immutable reply
cell. The next owned site retains the handle (not just an inspected number)
until successful invocation or rejection; the caller's result is still a
separate reaction. Replay matches the allocation site and occurrence record
against fresh execution. That record cannot recreate a callable, grant a
fixture delivery, or escape its owning frame.

The ordinary-call evaluator admits immutable numerical parameters and
own earlier callees only. A paired addition retains the left result before
starting the right operand; a conditional compares the parameter to an
integer and admits both arms statically but invokes exactly one. Derive
maximum depth over all edges (at most four frames); derive call fuel as
one plus the sum for paired operands and one plus the maximum for a
conditional. Unused conditional fuel conveys no authority.

Ordinary wire descriptors normalize to one expression tree. Its interpretation
uses immutable numeric activation arguments; addition evaluates its left child
before its right child, and a call evaluates its actual argument before entering
the already admitted target. Conditional tests evaluate first and only the chosen
numeric branch reduces. Legacy observations normalize to sequence nodes. New
trees are checked for type, node/depth bounds and fully resolved call targets;
the verifier computes depth/fuel over that same tree (callee weight plus argument
weight, sums for ordered siblings, maximum for alternatives). The reference
evaluator consumes that finite budget, not raw source.

The bounded synchronous catch nodes distinguish language completions from
model/admission errors. A caught TDZ read completes abruptly before the
callee is entered. A caught assignment to an initialized immutable cell
evaluates its admitted RHS call first, then completes with TypeError
without mutating the cell. Only the matching modeled completion is
handled; receiver/type/budget failures cannot be caught by source.

The synchronous expression evaluator and owned async cleanup lowering
share pure completion constructors and the finally selection rule:
normal cleanup preserves the incoming completion; an abrupt cleanup
replaces it. Sync exception token identity and async site/occurrence
validation are separate runtime policies, not properties of a data record.

The bounded undefined-result profile retains the ordinary readiness bit
independently of the scalar. Ready undefined is inspected as
`{kind:'undefined'}` and returned through the designated undefined port as
`value: {kind:'undefined'}`; absent exports and uninitialized cells do not
produce that output. The same tag is used for trace observations and recorded
return values before JSON serialization. The admitted bare identifier is
limited to an unshadowed `undefined`, or use the equivalent `void 0` spelling.

The bounded ordinary labeled-block profile admits one authored outer label, a
nested two-case numeric switch with a terminal default, and an accumulator
write after the switch but still inside the label. Receiver validation checks
the lowered target matches that lexical declaration. The labeled break skips
the rest of the block; the untagged break only exits the switch. The target is
language data, not an effect grant. Labelled loops, nested labels, and labelled
continue are outside this profile.

The separate bounded labeled-for profile derives its one target from the
source loop label. A nested switch propagates targeted continue without
running the loop-body suffix, and the counted loop consumes that target and
increments the counter. A plain switch break resumes at the suffix. The
receiver validates target identity and maximum three iterations independently;
labels do not authorize effects. Other labeled-loop forms remain outside this
profile.

The labeled-for extension gives each nondefault switch case either a plain
switch break or an explicit `[kind, label]` targeting the owning loop. A
targeted break ends the loop without increment; a targeted continue advances
it. The original first-case continue/second-case plain break lowers to its
original encoding and retains its original capability requirement.

The two-loop variant enforces distinct lexical labels and counters with a
maximum of four inner iterations across the outer loop (product of declared
caps). The validator carries both labels into the switch, admits only targets
in scope, and computes call fuel across both caps. Each loop consumes only its
own completion. A completion for the enclosing loop leaves the inner loop
without increment, clears the inner counter scope, and bypasses the outer body
suffix before the outer loop applies its own update. No arbitrary nesting.

An admitted asynchronous labeled loop uses the same targeted completion
record as the synchronous loop. Its bounded checked graph carries the lexical
target; the body parks that target while its required `finally` awaits. The
cleanup validates and consumes it before any backedge is available. Cleanup
rejection replaces the pending completion. Neither the label nor an inspected
checkpoint grants the right to settle a fixture. Prior unlabeled descriptors
remain unchanged.

The two-target async specialization admits two distinct counted loop labels
with product cap four and one shared inner cleanup. An inner continue is
consumed only after cleanup and moves to the next inner iteration (or resets
the inner index at outer advancement); an outer break waits for that same
cleanup and terminates both loops. The owned ordinal is checked against both
loop indices and the current body/cleanup site. No other nested control shape
is admitted. The unchanged replay protocol checks up to 17 prefix jobs; the
eight-delivery fixture also validates the next reconstructed job at that cap.

The bounded per-iteration closure fixture admits exactly two zero-argument
callbacks. Each captures the actual counter cell allocated by the existing
counted-loop evaluator. The callbacks stay in private frame slots after the
iteration exits, and two ordinary calls observe the cells in source order.
Neither the callable nor its captured cell can leave the frame. This is not
general lexical capture or arbitrary function-call support.

The bounded async iteration-capture profile allocates one private callable
before each suspension of a two-iteration loop. The existing callable
registry retains its immutable per-iteration cell. A fulfillment of the owned
site occurrence invokes only that callable and adds its value and the reply
to the retained accumulator; rejection retires it without calling it or
publishing any factory mutation. Inspection only includes scalar evidence,
not executable handles or authority. This profile does not support multiple
simultaneously live captures in one loop frame.

The bounded iteration-pair profile extends private closure lifetime: two
distinct counter cells and callable slots remain live together across one
owned suspension. Fulfillment invokes both in source order, then applies the
outer scalar write; rejection drops both slots without invocation or write.
The checkpoint records ordered scalar evidence only; replay reconstructs and
rejects swapped slots. This does not expose callable handles or admit general
closure escape.

The shared retained-iteration lowering derives a two- or three-slot bound
from the source declarations, loop condition, ordered selector guards, and
left-to-right projection. The original pair encoding stays byte-identical.
The three-slot reader negotiates a separate capability but uses the same
private activation storage, owned resume, and ordered invocation machinery.
Invalid length, duplicate slot, mismatched branch, or reordered source
projection is rejected rather than inferred.

The same bounded async projection admits a separate `for (var ...)` profile.
Its callbacks have distinct private handles but share one function-scoped
counter cell. The loop increments that cell to the final bound before the
owned await, so both late reads see the final value rather than a per-iteration
snapshot. Rejection retires the handles without invoking them. This is not
general `var` support or arbitrary function hoisting.

The bounded declaration probe places a `var` declaration within a block but
uses its initialized function binding for a read before declaration and its
later assignment. The lexical counterpart fails at the first read with a
modeled ReferenceError. Initial undefined is explicit in the journal, not a
TDZ or missing cell; the source and receiver disallow a shadowed global
`undefined` for this admitted form. No general declaration grammar is implied.

The bounded local function probe instantiates a nested declaration before the
ordinary body calls it. Its frame captures the already initialized outer
parameter and the existing ordinary dispatcher charges one internal call and
stack frame. The equivalent lexical `const` function expression stays in
TDZ at that read, so it cannot be invoked. The helper remains private and
cannot become a transport capability.

The live local function probe retains one private hoisted callable with a
reference to an outer lexical cell. It calls through the existing ordinary
dispatch once before and once after an actual write, reconstructing both
observations by replay. The AST restricts the capture and write to that cell;
the descriptor does not carry a callable handle. Bounds charge both calls.

The capture-TDZ variant keeps the function binding and its captured lexical
cell separate. A hoisted helper may enter before the outer cell initializes;
its first read throws in the helper before observing a value or returning.
That differs from a lexical function expression in TDZ, where the helper
does not enter. The same internal dispatcher checks captured reads in both
the initialized and uninitialized fixtures.

The capture recovery fixture catches the modeled ReferenceError in the
ordinary outer caller, not a runtime admission failure. On recovery, the
caller observes its input, initializes and updates the same cell, then calls
the same retained helper again. Both call frames count toward its mandatory
budget; the failed call never produces a read observation.

### Ordinary translation evidence

`ordinary-translation-witness.mjs` relates exactly one source-selected unary
arrow and one emitted ordinary-expression descriptor. Its independent
source grammar covers one immutable numeric local, decimal literals, formal
and scoped reads, arithmetic addition, less-than, and typed conditional
selection. The target relation checks both conditional branches structurally
while the runtime evaluates only the chosen branch. Evidence identifies each
rule occurrence by source span and IR path, and includes immediate values
where relevant. This read-only check imports neither the linker nor runner.
It is opt-in and does not change existing envelopes or manifests.

A next preservation lemma would quantify over corresponding source and IR
numeric environments and relate the returned value for each admitted
expression when intermediate arithmetic is within the checked safe-integer
bounds. The conditional case must recurse only into the selected branch on
both sides. The body case extends both environments after evaluating the
same initializer, then uses the lexical-binding relation for reads. A later
join would relate module instantiation and real callable selection to the
environments, and connect these rules to the actual evaluator step relation.
This witness and the native regression establish neither that theorem nor
source provenance, whole-module verification, or a production enforcement gate.

Version 2 of the optional witness adds a narrow statement relation: initialize
the lexical local, then evaluate one numeric throw in a try; the finally
contains a numeric return that replaces that pending throw. The source and
target projectors expose separate finite typed trees; their relation checks
ordering, placement and scopes after each has passed its own grammar. The
version 1 witness bytes and routine runtime admission are unchanged. Native
and exact runtime journals distinguish initialization, payload, pending
completion and cleanup return. This slice excludes catch, arbitrary effects,
normal cleanup and nested finally. To prove it, extend the expression lemma
to tagged source and target completions, then establish that related pending
throws are replaced by the related return values under the same initialized
environment. The witness is not that proof or an authorization token.

### Direct async translation evidence

`async-translation-witness.mjs` checks an opt-in, separate source/target
relation for one direct async closure using a scalar fixture await. It
selects a single module with an actual factory, its owned closure, numeric
initial state, and the await-driven result write. The body suspends at
`await pause(1)`; the direct continuation has one static site and resumes
into a typed numeric conditional/capture update. The checker compares both
arms structurally and rejects other admission shapes. The native fixture
uses the existing required parallel context for scalar fixture replies; the
other owner is not attested by this witness.

The graph and owning module here are static correspondence data, not proof
of an active run, control of a capability, or a delivery receipt. Runtime
admission still independently owns that gate. Tests exercise both arms and
rejection without publication, and reject substitutions of the source await,
target fixture, branch, static site, or nominated owner. No existing witness,
artifact format, or default enforcement changes.

### Shared internal Promise reaction transition

The scalar Promise reaction reducer is separate from queue mechanics: it
selects an admitted handler (or passes through), returns a settled signal and
the next internal kind, and never receives an owner, site or receipt. The
existing reference SCC scheduler still does FIFO appends, stage tracking,
await resumption and parent settlement. A local source adapter reuses the
existing scalar-chain AST lowerer and accepts only bounded literal
observations and one pristine intrinsic chained await per fixture module.
It emits existing reference instructions and has no module resolver.

Two local fixture siblings now interleave both the ordinary reaction and
nested adoption/forwarding work in that same queue. The shorter right chain
resumes first, the left resumes after its adoption and third reaction, and
the parent runs last, matching native module observations. The runner's
internal trace is separate evidence, not an introspection of native Promise
internals. This does not generalize arbitrary callbacks, thenables, host
deliveries, or any linked/transport capability.

The linked intrinsic sibling DAG opt-in admits exactly three modules: an
entry which requests both leaves in source order, and two leaves with no
requests and exactly one bounded intrinsic scalar chain each. The source and
receiver independently apply the same structural predicate to their own
records. The receiver rejects fixture/pending replies entirely. Admission
also rejects two statically terminal chain failures, since preserving the
first failure across competing terminal errors would need separate result
bookkeeping. The parent waits for both successful settlements; the rejected
fixture leaves its export uninitialized while its unaffected sibling may
complete. The existing generic dispatch and split-job scheduler serve this
capability; there is no new transport command or host authority.

Linked intrinsic sibling DAG v2 admits the same three-module topology with
two statically terminal scalar chain rejections. Unlike v1's preserved
single-failure profile, v2 records origin and value on each module when the
failure first propagates to it. A later sibling still settles its own record
but cannot replace its parent's prior failure. This follows ECMA-262 2026
[AsyncModuleExecutionRejected](https://tc39.es/ecma262/2026/multipage/ecmascript-language-scripts-and-modules.html#sec-async-module-execution-rejected),
which propagates recursively and does not replace the error of an evaluated
module. It is not a preference for the first import or the first handler to
throw: distinct chains reach module settlement after different jobs.

Native controls reverse both equal-depth and unequal-adoption-depth sibling
orders. In the equal-depth fixtures order changes the winner; with unequal
adoption depth the faster rejection wins in either order. Both leaves
retain their own errors, and the parent's rejection stays stable on repeat.
No host receipts or transport commands are introduced; graphs outside
this finite topology, including broader SCC competition, stay outside the
profile.

The bounded intrinsic dependency DAG uses the same split scheduler as the
sibling readers, but has its own reusable reachability/readiness admission.
Admit 3–5 reachable acyclic modules, up to eight source-ordered edges, at
most one intrinsic chain suspension per module, exactly two owners outside
the entry, and no caller fixture inputs. A dependency's async work can delay
another chain owner: the descriptor's initial readiness is independently
derived from the dependency graph, not sent as an authorization. The
terminal-rejection count describes the recipes if individually run, not
which owners will actually start after an upstream failure.

The diamond fixture shares one suspended dependency between two importing
branches. A successful settle releases both branches in scheduler order;
a shared failure blocks both; a later dependent failure leaves the already
completed sibling intact and blocks the entry. Source and target are tested
with the same authored bytes and actual existing Cap’n Web dispatch. The
same generic profile also admits the earlier independent sibling shape;
older sibling formats retain their narrower placement and rejection policies.

The bounded intrinsic condensation profile extends admission to one reachable
closed two-module SCC, with exactly one intrinsic TLA owner inside it and
one outside; the entry is not a member. Reachability identifies membership
and the first DFS entry identifies the CycleRoot. Readiness ignores only
the active internal DFS back edge, while an outside importer depends on the
component's async completion. The linked evaluator still receives and
traverses the original requests. As in ECMA-262
[InnerModuleEvaluation](https://tc39.es/ecma262/2026/multipage/ecmascript-language-scripts-and-modules.html#sec-InnerModuleEvaluation),
an internal requested module is not necessarily an awaited dependency.

The native controls use an identical right-hand source in opposite entry
request orders. In one order the right module resumes while the left
binding is still in TDZ; in the other, the left module already initialized
it. A separate tail-success fixture confirms that the non-TLA root can
resume after its internal dependency and that the parent waits for the
whole component. The external promise owner still runs independently.
No open pair, three-node cycle, arbitrary cyclic topology, or host receipt
is admitted by this profile.

### Bounded owned module records

The owned-record module adds a transport-neutral profile for synchronous
module initialization. It admits an initially undefined module-level var,
or a lexical const initialized with an empty record. A lexical IIFE receives
only an existing owned record or a defining-cell get-or-create fallback. Its
data-only body supports sequential puts, bounded scalar observations and
reads, and a nested assignment whose result is the outer computed key. It
admits neither imported record mutation nor raw record export reads, unsafe
property keys, implicit key coercion or serialized handles. Field inspection
is a journal, not JS own-key sorting.

The same grammar handles the handwritten rack fixture and byte-exact
ordinary Tier numeric-enum emission in
lexical-callable-fixtures/owned-record/{typed,emitted}. The emitted files were
generated with TypeScript 5.9.3 program emit using the frontend at
f0eec2223fef24ecba4c4e7d729d17e9a365402b and its explicit
ts-5.9.3-program-emit/1 profile. The native comparator is hand-authored and
does not evaluate emitted code as the portable runner. Both fixtures use the
same linked Program runner over the existing Cap’n Web dispatch. Arbitrary var, ordinary object/array semantics and general IIFEs remain
outside this subset.

The explicit /2 successor adds private immutable lexical aliases
(`const alias = owner`) after a preceding defining-module step has
initialized a record reference. Allocation is still private; a step
copies its existing handle, not fields. The same scoped IIFE can use
either cell and unrelated records with equal fields stay independent.
Neither the alias itself nor its handle can cross a module name table or
leave through a scalar observation or typed export read. The receiver
re-derives that each alias source is both local and ready; instruction
order, cells, and scalar-only operands are still checked. /1 is unchanged.

A flat TypeScript namespace merge is representable without alias /2:
the checked emitter at the same pinned frontend emits a single var and
two same-cell get-or-create IIFEs, each assigning a bounded field. The
`merge/{typed,emitted}` fixture drives this unchanged output through /1
and verifies both fields and the ordered writes. This does not implement
nested namespaces (which would need bounded object-valued fields and
nested allocation/reference paths), namespace/function/class merges, or
the full TypeScript namespace grammar.

The /3 successor models record-valued slots in the same private heap.
A nested lexical IIFE may pass an existing child or use the same literal
slot as a get-or-create fallback. Allocation occurs only for a missing or
undefined own slot (the journal distinguishes them); reopening the slot
accesses the same allocation. The runner does not run a generic
truthiness check against other scalar values: encounters outside the
record-or-undefined domain are rejected. Scalar projections may cross
one or two child references and can never return a reference themselves.
Child identities in replay are inert sequential allocation numbers, not
handles or restart authority. Source nesting, opcount, field and run
allocation counts are bounded. Exported record cells remain scoped to
the graph; owned writes are possible only in the defining module.

The `tree` fixture uses distinct initially equal children and mutates
one after reopening it. The `nestedmerge/{typed,emitted}` fixture feeds
unchanged checked TypeScript 5.9.3 output (same pinned frontend as /1)
to one model graph. Its emitted block-local temporary is accepted only
when initialized as part of the child call argument and proven unused
elsewhere in the supported grammar; this is not general let or
assignment lowering. Both outer declarations reuse one Inner allocation
and the importer sees both fields. No arbitrary object graph, prototypes,
callable merged objects, computed reference paths or host authority.

The /4 successor adds one ordinary hoisted callable declaration:
`function name(parameter) { return parameter; }` with one bounded numeric
actual. Its allocation uses the same owned heap as records, while a
private call-target table attaches the numeric-identity operation to
that allocation. Lexical aliases still copy the opaque reference and
can call or write admitted own fields; these are separate operations,
so the data mutation cannot replace the invocation recipe. Callable
bindings are instantiated before their module body. No native host
function object is created; intrinsic function properties and methods,
raw proxies/handles, reassignment of the function binding, general
function bodies and arbitrary call arguments are outside the profile.

The `callable` fixture calls before the declaration statement, then calls
through a retained alias after mutating own data. The `functionmerge`
fixture runs unchanged checked TypeScript output for a function/namespace
merge across two modules. Its lexical get-or-create sees an already ready
callable, writes to its own record, and does not replace the function.
Both use the existing linked wire dispatch and module-owned authority.

The /5 successor bridges callable allocations to the existing ordinary
expression compiler and evaluator. The source path feeds a real return
expression to the shared `boundedCallTree`; the runtime uses
`runBoundedOrdinaryCall` with an explicit numeric parameter-frame mode
and a narrowly scoped owned-read port. The independent profile admits
only a finite tree of one or two bound parameters, numeric literals,
addition/comparison, lazy conditionals, and numeric literal-key reads
on the lexical declaration's own allocation. Static checking covers
both conditional arms; evaluation reads only the selected arm. The
arm skipped by the ordinary fixture references a property that has not
yet been initialized. Calls enforce exact tuple cardinality before
execution. Engine events use the defining allocation's cell id even
when the caller used a private alias. Equal normalized bodies on
different live allocations do not share property data. Lexical own
reference is not dynamic `this`, and no arbitrary receiver, computed
host key, body effect, closure capture, or nested call is admitted.

The `ordinary` fixture proves two equal normalized expression bodies
over distinct allocated identities and shows the earlier alias sees
later private property updates. Checked TypeScript 5.9.3 emits the
`ordinary-typed/emitted` function/namespace merge unchanged; the caller
uses its two-argument ordinary public interface and the branch reads
the runtime-initialized own field only when needed.

The /6 successor distinguishes a call through an owned member Reference
from a call using an extracted function value. A scoped installation
writes a private callable reference to one literal slot of a ready
defining-module record. A member call reads the binding and resolves
the method slot exactly once, then invokes the existing ordinary
machine with that receiver and a separate callable target. An
extraction copies the callable only; the subsequent direct call has
the strict-mode undefined receiver. The new ordinary `receiver-read`
port reads a bounded numeric own field of the actual receiver (not the
function's lexical self). Evaluating that read without a receiver
reports a modeled uncaught TypeError and suppresses output. A legitimate
branch that does not read `this` can still run when extracted.

Two receivers can call the same method and return different field
values. Installing a replacement in one recorded slot does not change
another receiver's slot or rebind an already extracted function.
Reference journals use inert receiver/target allocation numbers;
portable input cannot supply these as authority. This is a bounded
local data-slot model, not generic JS object/class method syntax:
no arbitrary receiver expressions, method argument effects, foreign
writes, prototype lookup, call/apply/bind, or primitive boxing.

The /7 successor preserves the receiver and the actual member GetValue
across bounded argument evaluation. A pair of literal or finite owned
argument expression trees runs left-to-right: a numeric literal or
numeric own data read supplies an argument; a comma sequence may
discard a private same-arity method-slot assignment before evaluating
its numeric right side. Neither the old target nor the receiver is
read again after arguments. Callability is checked after the arguments,
so side effects are retained even when GetValue returned a non-callable
scalar. A replacement installed during that evaluation cannot
retroactively change the current target; later calls resolve the new
slot correctly. The JS fixtures distinguish different results, equal
results with different target identities, and non-callable GetValue
followed by a successful argument-side method assignment and TypeError.
Both source and linked receivers check scope/arity and reject the use
of an assigned private callable value as a numeric argument. No generic
assignment/effect authority, computed member keys, or external calls.

The /6 and /7 readers now use the same MemberCall reduction. Explicit
stage order is Reference/GetValue, ordered ArgumentListEvaluation,
IsCallable and fresh ordinary frame. The first abrupt completion
returns immediately without rolling back earlier language effects.
The /7 reader also admits bounded literal property paths in an
argument: an undefined intermediate produces a normal language
TypeError throw completion (not a new throw instruction or a policy
rejection); private non-record intermediates remain outside the
profile. The native failure fixture replaces the member in its first
argument and fails in the second; the prior observation and replacement
survive, no body or later operand executes, and no export is published.
Both existing formats and already admitted artifacts retain their
original bytes. Older /7 validators reject the newly admitted path
operand before execution; this is an implementation extension, not a
claim of bidirectional reading or general completion coverage.

The /8 profile uses a bounded owned prototype edge instead of a host
prototype. A lexical const initialized with `{__proto__: readyLocalRecord}`
gets one private immutable edge to a previously initialized same-module
plain allocation; the quoted property-name form is equivalent, the
computed form is not. The linker checks that the chain contains at most
four distinct records, and reconstructed execution does not trust
inspection or caller IDs. Reads walk own slots first and treat present
undefined as a shadow, not a license to continue lookup. Writes create
or update the immediate receiver's own slot in this all-writable
data-only model; no accessors, generic object factories, prototype
mutation, remote scope, host objects or builtin prototype exposure.

The same MemberCall reduction receives the originally addressed
receiver plus the inherited or own GetValue target. Native success
proves three distinct receivers can share a callable while reading
different own/inherited scalar fields, an own method shadow changes
only its receiver's descendants, and extracting drops the receiver.
The native detached control throws without publishing. A missing
statically admitted method slot, cyclic/forward or callable parent,
and dangerous computed keys fail at admission; ordinary missing data
can still be observed as undefined in the admitted scalar grammar.

The /9 profile adds private getter descriptors to the same slot and
prototype lookup; the structural lookup returns either a data slot,
a getter plus its holder, or absence. Present undefined remains a data
slot and never triggers a getter. Internal OrdinaryGet calls the
modeled getter with the original receiver, not the holder. Getter
declarations come only from a bounded object literal (one to three
distinct safe names, optional admitted prototype, no general data or
object methods in that literal). Each getter is lowered through the
existing AST expression path and ordinary evaluator with no actual
arguments. Its single optional scalar observation runs before its
numeric return or numeric throw. In a member-call argument, that
observation and preceding argument effects survive a getter throw;
no subsequent ordinary method frame or output appears. Data writes
consult the same descriptor selection without invoking a getter;
strict assignment to an own or inherited getter-only slot throws.
No writable setter, accessor object authority, descriptor flags,
prototype mutation, host getter evaluation or arbitrary callbacks.
Recursive accessor execution is capped at four active frames and
128 invoked getter bodies per run.

The /10 profile pairs a bounded numeric setter and getter in the same
private descriptor (either half can be absent). OrdinarySet evaluates
the right-hand expression once, then resolves the descriptor without
invoking its getter. It invokes the setter with one bounded numeric
parameter and the original receiver, or creates/updates ordinary own
data if the selected field is writable data/absent. A getter-only
descriptor throws without running the getter; reading a setter-only
descriptor yields undefined. The setter frame performs one checked
numeric write to an owned receiver field. A normal setter return is
discarded and assignment yields the evaluated RHS; abrupt completion
preserves the earlier own write and suppresses the assignment result.
A setter body cannot dispatch another setter through its write port.
No generic descriptor mutation, writable flags, arbitrary setter
callbacks, primitive host receivers or new transport commands.

The /11 profile adds numeric `+=` over a literal owned member Reference.
The update reduction saves the receiver/key once, performs one modeled
GetValue, evaluates the scoped RHS, adds bounded numbers via the shared
ordinary numeric operator, then performs one modeled Set on the saved
receiver/key. It propagates the first owned abrupt completion and
returns the computed sum rather than a setter return value or a reread.
The native fixture distinguishes the sum from the setter-transformed
stored value and checks both receiver identities. Separate controls
throw from the left getter, RHS getter, or setter, exposing which
preceding effects survive and which stages must be skipped. No computed
key execution, JavaScript coercion, arbitrary host RHS calls, or new
transport commands.

The /12 profile links one bounded base Class/Construct shape to this
same heap and Reference model. A lexical class declaration defines
one private prototype and one to three ordinary numeric methods.
A local const `new Class(integer)` allocates a fresh receiver with that
prototype, then runs the constructor via the shared one-argument
receiver-write frame. For admitted primitive returns, the constructed
object wins; on an abrupt constructor completion the receiver write is
observable in the journal but the receiver is not bound or published.
Method lookup uses the old prototype/MemberCall machinery, so distinct
instances share a method target and still use the actual receiver.
Verification includes bounded authored native controls and unchanged
checked TypeScript 5.9.3 emit of the same scoped class grammar. No native
constructor objects, arbitrary constructor results, derived classes,
super/private/static class machinery, prototype mutation, host objects
or new transport command. Construction must target a previously
declared same-module class with one literal bounded numeric argument.

The /13 profile supports one derived layer over an earlier same-module
base class with exactly one direct `super(numeric-expression)` and at
most one bounded own receiver write. A separate derived state starts
without `this`. The super operation calls the same base Construct helper
as ordinary Base construction, retaining the original newTarget and its
derived prototype allocation. Only successful return from the base
constructor binds derived this; the derived body can then initialize its
own field before publishing the destination binding. An early this
write throws ReferenceError before base invocation or allocation. A
base throw preserves that constructor's write journal but no this or
destination binding. The class prototype chains inherit real modeled
methods through the already checked owned OrdinaryGet/MemberCall path.
Validated unchanged TypeScript 5.9.3 emit alongside authored native
success/early-this/base-throw fixtures. No super property/method calls,
multiple inheritance levels or super invocations, constructor
substitution/object returns, eager derivation, ambient classes/host
objects, or wire command change.

The /14 profile gives bounded derived methods a private HomeObject.
A literal `super.name(args)` plan names an admitted base data method,
verified against the selected base's signature at source and linked
admission. The same MemberCall reduction starts GetValue at the
prototype of HomeObject, snapshots that base method, evaluates admitted
numeric operands and calls the target with the original receiver.
Neither looking up an override on the receiver nor substituting the
base prototype as the receiver is allowed. Extracting a derived method
retains HomeObject on the callable but not its receiver: a base
method not using this still runs; a receiver read reports TypeError.
Live ordinary frame events preserve derived enter, super Reference,
fresh base enter and return ordering without changing legacy journals.
This admits one base layer, literal owned data-method targets and
one/two bounded numeric actuals; no generic super property access,
super writes, dynamic keys, host objects, static/private methods or
wire command change.

The /15 profile admits one declared instance-private class slot with no
initializer, one bounded numeric constructor write, and finite prototype
methods which can read that field only via their lexical receiver. Base
allocation installs the class's opaque brand independently of public
own slots and prototype linkage. The shared owned ordinary frame reads
the private store via the executing method's brand and actual receiver,
never a caller-supplied field token. Borrowing an extracted method
preserves that lexical brand. A different class using the same spelling
and identical public and private scalars, or an unbranded object with
the original instance in its prototype chain, still fails with
TypeError. Private journals contain brand/receiver identity and action,
not slot values or opaque tokens; general snapshots exclude private
storage. Only explicit scalar method results are returned. Exact
checked TypeScript 5.9.3 emit preserves native private syntax. No
private reflection or in-operator, arbitrary field initialization,
private inheritance/static members/accessors, ambient host private
objects or new transport command.

The /16 profile composes the same Construct and owned private brand
operations for one derived layer. Private storage on a receiver is
now a bounded two-entry map keyed by opaque, class-specific tokens.
Base construction installs and writes Base's brand/slot on the
receiver allocated with original newTarget. After successful Base
return and derived this binding, derived instance initialization
installs its distinct brand before the derived body writes. Both
classes may use the same spelling without sharing values; lexical
reads through `super`, ordinary calls and borrowed methods still use
the method's own brand on the actual receiver. A throw in Base leaves
only Base's private install/write journal, with no Derived brand,
derived this or destination bind. Authored native catch independently
checks the failed receiver's two brand predicates; the portable model
never exposes that receiver. A Base-only instance rejects a borrowed
Derived method even when scalar values match. Unchanged native
private syntax from checked TypeScript 5.9.3 also passes. No general
private reflection, independent field initializers, multiple derived
levels, synthetic brand grants, or new wire command.

The /17 profile adds a reusable internal PropertyKey domain across
owned heap Get/Set and the existing MemberCall Reference reduction:
exact strings, canonical number-to-string aliases for admitted integer
keys, and registered-in-this-run local Symbol identities. The Values
prototype at 04ce3e8 uses run-local object identity with
`{mode:'local',id,description}`; this shared key module preserves its
identity model but keeps metadata private and does not admit its
separate registry behavior. Journals expose only inert symbol-key
numbers, not actual tokens or descriptions; each new evaluation
allocates fresh private identities, and previous inspection cannot
supply a key. No host Symbol identity or coercion of arbitrary values.

The native fixture uses two same-description Symbols as separate data
and method keys, shows that numeric 1 and string '1' alias one slot,
and changes the computed-key binding during argument evaluation. The
in-flight MemberCall retains the original key/target; the next call
uses the replacement binding and therefore a different method. The
scope checks allow only same-module declared symbols, one literal
description each and bounded local mutable aliases: all candidate
methods must accept the same arity. Symbols cannot be exported or
observed as scalars. No Symbol.for, well-known symbol/host methods,
arbitrary key conversions, proxy hooks or new wire command.

The /18 profile uses an OrdinaryOwnPropertyKeys helper over the owned
heap's slot creation order. Canonical decimal array-index names
(0 through 2^32−2) sort numerically; other strings retain creation
order, then owned Symbol identities retain creation order. Numeric
writes canonicalize to their exact string aliases. Overwrite does not
recreate a slot; deleting a direct own configurable scalar data slot
and reinserting gives it a new creation position. Inherited slots
never enter this list. The only source-facing query is bounded
`Reflect.ownKeys(record)[literalIndex] === expectedKnownKey`,
lowered to a Boolean comparison in the private model, not host
reflection. The authored native fixture separately runs actual
Reflect.ownKeys, including boundaries 4294967294 and 4294967295,
noncanonical '01', same-description Symbols and delete/reinsert.
No key array, raw identity, arbitrary host reflection, accessor
descriptors, object-valued own slots, prototype mutation, or new
wire command.

The /19 profile takes a locally authored literal data descriptor in
`Object.defineProperty(owned, key, {...})` and lowers it to canonical
closed data fields, not an executable host object. The owned heap uses
one data-only ValidateAndApplyPropertyDescriptor transition. For new
slots, omitted values/flags default to undefined/false; on existing
slots omitted fields are preserved. A nonconfigurable slot cannot
regain configurability or change enumerability, and a nonwritable
nonconfigurable slot accepts a value only if SameValue succeeds. A
nonconfigurable writable slot can update and relinquish writability.
Strict Set rejects nonwritable slots (even the same value); strict
delete rejects nonconfigurable own slots. DefineOwnProperty on a child
addresses its own slot, not an inherited descriptor. Boolean queries
of the three own flags and Reflect.ownKeys compare with native controls.
Inspection carries inert explicit attributes so replay reconstruction
can check them. No accessor descriptor definitions, external Object
implementation or hooks, generic descriptor inspection, host authority
or new wire command.

The /20 profile adds a private ordinary [[Extensible]] flag per owned
allocation, observed only by a bounded Boolean `Object.isExtensible`
projection. `Object.preventExtensions` changes this one receiver,
blocking creation from ordinary assignment, assignment through
inherited writable data, DefineOwnProperty, and owned child/method
creation. Existing writes, allowed redefinitions and configurable
deletions still work; deletion does not restore the ability to create
that name. `Object.seal` and `Object.freeze` feed that same flag plus
ordered own scalar-data keys into ValidateAndApply. Seal clears
configurability, freeze also clears writability; neither modifies
enumerability, values, or inherited slots. The bounded data
profile qualifies all slots before integrity processing; no
transaction/rollback semantics are added to the actual transitions.
Existing SameValue redefinitions still work after freeze. Native
success and independent failure fixtures cover prior observable effects
and scopes; replay reconstructs flags/slot data. No accessor/object-valued
integrity generalization, unfreeze, ambient Object/proxy or wire
command change.

The /21 profile connects bounded ESM array allocations and ordinary
reference/descriptor operations through the owned heap. An array uses
the same scalar slot descriptor carrier plus a non-enumerable,
non-configurable own `length` data slot. Indexed creation extends
length or rejects when locked; holes are absent slots, not an
undefined value. Only literal bounded arrays, scalar indexed fields
or `length`, local aliases and bounded descriptor operations are
admitted. No host array/prototype, coercion of general length inputs,
species, spread/iterator, accessor/nonscalar array elements or wire
command.

The shared pure ArraySetLength helper extracts the Values
d992ea7/aa39d3b descending-delete and deferred-lock recurrence into
the owned data-descriptor carrier. Its independent comparison with
the pinned Values wrapper matches all four Reflect/Object
by lock/no-lock overlapping cases. The older narrow wrapper rejects
all locked-length operations; the shared implementation distinguishes
allowed SameValue Define from strict Set or growth on locked length.
This follows the pinned [ECMA-262 2026 ArraySetLength](https://tc39.es/ecma262/2026/multipage/ordinary-and-exotic-objects-behaviours.html#sec-arraysetlength)
and array exotic DefineOwnProperty stages. A protected index leaves
successful high-index deletions committed, settles length at the
protected index plus one, and honors the requested lock. Native
Reflect returns false and can observe the partial array; Object.defineProperty
throws without rolling back and suppresses publication. An independent
native matrix and real sparse growth/shrink fixtures verify both the
pure reduction and linked replays.

### Owned array iteration and ordinary call composition

The optional `ownedRecords: 'array-spread'` profile lowers literal arrays
with spread and calls to admitted lexical functions into the same checked,
linked Program (`portable-linked-module-owned-record/22`). It uses the
Values cursor from `aa39d3b` through a trusted length/index Get port over
the same private heap and index descriptors as /21. The old cursor ABI still
uses its default own-slot reader. The Array is obtained from the checked
source cell or its already initialized local alias, not from a receipt or
a raw caller handle. Each visit reads length then its current index; holes
produce undefined. Copy spread creates actual data slots for those values,
whereas a literal's elisions remain absent. Trailing literal or checked owned
property call arguments evaluate after spread, and abrupt argument evaluation
occurs before any callee frame starts. No transport command or effect right
was added.

Admission is deliberately closed: no custom iterators, inherited indexed
properties, proxies, arbitrary receivers, native callbacks or coercion;
direct-call frames still accept only their pre-existing 1–2 bounded numeric
arguments. Undefined produced by sparse spread is supported by the cursor and
copy, not by this numeric invocation profile. Dense spread exceeding the
private array capacity, or actuals outside that call frame, is a profile
refusal, not a modeled JavaScript exception. The native controls distinguish
hole vs own undefined, mutation and truncation through an alias, leading
vs trailing argument position, and an abrupt later accessor effect. Replay
and local Cap’n Web dispatch consume the same artifact. This is a bounded
integration of ECMA-262 procedures, not proof of general iterator semantics.
See [Array Iterator Objects](https://tc39.es/ecma262/2026/multipage/indexed-collections.html#sec-array-iterator-objects)
and [ArgumentListEvaluation](https://tc39.es/ecma262/2026/multipage/ecmascript-language-expressions.html#sec-runtime-semantics-argumentlistevaluation).

The opt-in `ownedRecords: 'array-spread-defaults'` profile (`/23`)
connects the same cursor to the ordinary parameter initializer. Its
checked named functions have exactly two numeric parameter defaults:
first a literal, second a literal or first formal plus a literal. A
present spread hole is an undefined actual, not a missing argument.
The VM keeps raw argc and dense actuals unchanged while initializing
formals; a real source `arguments.length` can observe that distinction.
Zero is present and never gets defaulted. Earlier argument observations
precede frame entry. Real undefined is internally mapped to the ordinary
frame's existing tag and no private marker is serialized. The TypeScript
fixture uses unchanged checked ES2022 ESM emit (5.9.3, pinned explicit emit
profile from `f0eec2223fef24ecba4c4e7d729d17e9a365402b`) plus native
comparison. Older profiles do not start accepting this descriptor. No new
transport command, host authority, arbitrary default expression, rest
behavior or parameter object is implied.

The opt-in `ownedRecords: 'array-binding'` profile (`/24`) also
admits flat `const [x, , y = 7, ...rest] = alias` patterns over a
previously initialized owned array or alias. A versioned binding
instruction checks all destination cells and prior-binding references.
At runtime one cursor consumes items left to right. An elision advances
without allocating a cell; rest drains into a new dense owned Array.
Missing values use the same lazy undefined-default selection as formal
parameters; zero is a present value. Scalar bindings initialize in order
through the normal module cell operation. Primitive literal defaults
and bounded integer addition over one earlier binding in that same
pattern are admitted. Patterns have at most eight slots, with at most
one terminal rest; no nested/assignment patterns, arbitrary default
expressions, custom iterators or observable iterator closing. The
built-in finite owned cursor has no user-defined `return` method. Native
fixtures distinguish sparse from dense rest, distinguish consumed holes
from exhaustion, and leave the input and its length untouched. No new
wire commands or source authority.
The relevant language operation is
[IteratorBindingInitialization](https://tc39.es/ecma262/2026/multipage/ecmascript-language-statements-and-declarations.html#sec-runtime-semantics-iteratorbindinginitialization).

The optional `ownedRecords: 'array-for-of'` profile (`/25`) runs
`for (const value of ownedArray)` with the same admitted private Array
cursor as spread and destructuring. The cursor rereads length before
each visit and reads the current indexed value, not a snapshot. One
fresh immutable lexical value is scoped to each body run. Bounded
blocks admit observation, owned-array data assignment (the existing
Set path), strict-equality branch, and unlabelled break/continue
(using ordinary Completion tags). Body execution precedes the next
cursor advance; break does not fetch a later slot. Native controls
include alias write to an upcoming index, shrink to stop earlier,
growth with a new hole/value, actual break, and zero iterations.
A bounded syntax check and the 16-element array cap bound execution.
No nested loops, user-defined iterator, observable IteratorClose,
async iteration, arbitrary body execution or host authority enters via
this profile. See [ForIn/OfBodyEvaluation](https://tc39.es/ecma262/2026/multipage/ecmascript-language-statements-and-declarations.html#sec-runtime-semantics-forin-div-ofbodyevaluation-lhs-stmt-iteratorrecord-iterationkind-lhskind-labelset).

The opt-in `ownedRecords:'owned-iterator'` profile (`/26`) permits a
closed private object with a real source `[Symbol.iterator]()` method.
Each call opens a fresh record with one bounded lexical counter and
captures the admitted `next` method. The returned iterator object is
represented by checked data-only `next` and `return` method bodies:
bounded integer locals, assignment, observation, conditional, yield/done,
object completion and numeric throw. Records, receiver and the closing
method never escape as public handles or per-run credentials.

The existing `for...of` executes over that record and the ordinary
Completion tags. A body break or modeled abrupt completion consults
`return` once; neither natural exhaustion nor failure of `next`
consults it. Close can replace break with its own throw, but cannot
replace a pending throw; the close effect still occurs. This matches
ECMA-262's [IteratorClose](https://tc39.es/ecma262/2026/multipage/abstract-operations.html#sec-iteratorclose)
precedence and the Values close relation at `e1cdff1`. Native controls
also distinguish body strict Set TypeError, source-authored numeric
throw, and next failure. The same compiler artifact reaches private
portable replay and in-process Cap’n Web. No custom mutation of method
properties, user getters/proxies, arbitrary IteratorResult objects or
coercions, general factory functions, iterator suspension, or policy
abort-to-language-error conversion is admitted.

The opt-in `ownedRecords:'owned-generator-iterator'` profile (`/27`)
also admits a private authored `function*` with one numeric parameter
and two yields, a bounded scalar return and non-yielding
`finally { observe(parameter) }`. Its declaration is hoisted; each
`for (const value of declaredGenerator(number))` gets a fresh owned
frame. The ESM compiler emits the same `portable-generator/1` plan as
the Values lowerer for the admitted common fragment. Execution uses the
unmodified local Values generator kernel, operators, and regression
tests from `9e8b4b1ce81140789143d294da41082cfe0e67a7`, not a new host
generator or deterministic trace replay substitute. The adapter sends
normal next controls, and submits exactly one return, not throw, on close.
Natural exhaustion runs cleanup once through normal transition; break
runs it once through return; a pending body throw survives cleanup.
Control journal and internal frame remain private. The kernel verifies
its own input snapshot mechanically, while the linked replay accepts only
checks against its own regenerated trace, not caller authority.

Scope is deliberately narrower than the upstream local generator reader:
no assignment of the result of yield, no yielding/throwing cleanup, no
catch, delegation, arbitrary generator/iterator handles, ambient I/O or
async generator. Because neither argument to .next/.return is observable
under this grammar, the legacy nullable control payload encodes absence
internally. That placeholder may not be reused to admit observable
resumption values without a distinct undefined carrier. No new wire
commands or general ECMAScript claim.

The opt-in `ownedRecords:'owned-generator-direct'` profile (`/28`)
adds a private named generator instance and bounded source-authored
`.next([value])` / `.return([value])` controls with private result
cells. Only result `.done` or `.value` is exposed as a scalar. Instance
references, results, suspension state, and controls cannot be exported
or supplied by a caller. The same Values kernel now accepts independently
versioned `portable-generator/2`, `portable-generator-control/2`, and
`portable-generator-state/2`: a closed data tag represents undefined
at rest and never conflates it with null. The legacy plan/control/state
readers and previous loop adapter retain their original behavior.
Missing arguments and explicit undefined both normalize to the exact
undefined tag; `next` on a fresh frame ignores its input as required.
Closed next/return and return before start make no finally observation;
suspended return executes finally once and returns the requested payload.
The data-only checkpoint test rejects substituted null for undefined and
mixed dialects. Direct generators keep a bounded two-yield structure,
allow assigning resumed yield values to their one local, and restrict
their expressions to that local or numeric literals. Unsupported coercion,
arbitrary dynamic dispatch, throw controls at the source boundary,
yielding finally, and public generator handles remain outside scope.
No change to transport commands or effect authority.

The opt-in `ownedRecords:'owned-async-generator'` profile (`/29`)
bridges a real source `async function*` and one module-level
`for await (const value of values(9))` to the linked job queue. The
admitted generator first assigns a pristine `await Promise.resolve(N)`,
has two bounded yields and non-yielding `finally { observe(parameter) }`.
The consumer observes the first delivered value and exits with an
explicit break or numeric throw. It cannot request a second value in this
profile. One optional bounded source chain of intrinsic Promise reactions
observes independent queue turns, without host Promise execution.

The Values kernel from `41000d5` retains its fixture reader unchanged in
behavior. Its new internal-only `portable-async-generator/2` / state v2
derives the intrinsic await payload solely from its admitted source plan;
it cannot accept fixture replies. The linked FIFO owns pristine await,
yield reaction, consumer continuation, awaited return, and close
continuation. Bookkeeping ticks that settle the generator's request
promise are collapsed into their settling turn rather than counted as an
extra microtask. Native pulse controls discriminate those boundaries:
on break, observations occur in order `1,10,11,12,4,13,4,14,50,15`;
a pending body throw still runs final cleanup and prevents publishing 50
or the export. The internal scalar next/return placeholders are not
visible to this source grammar. This is not a model of general
async-generator queues, exhaustion, external promises, multiple modules
or importers, thenables, arbitrary callbacks, or new wire authority.
See [AsyncGeneratorUnwrapYieldResumption](https://tc39.es/ecma262/2026/multipage/control-abstraction-objects.html#sec-asyncgeneratorunwrapyieldresumption)
and [AsyncIteratorClose](https://tc39.es/ecma262/2026/multipage/abstract-operations.html#sec-asynciteratorclose).

The `ownedRecords:'owned-async-generator-completion'` capability
(`/30`) uses the same linked FIFO and permits observation-only loop
bodies to complete normally or use terminal continue, in addition to
return-based early close. Two ordinary next requests deliver the two
yields; a third next reaches the generator's return expression. The
Values v3 plan/state schedules a distinct intrinsic natural-return
reaction before finally, then settles the done result; the consumer
does not call iterator return when that result arrives. Its cleanup
runs exactly once. Native pulse controls discriminate second yield,
ordinary terminal await, cleanup, and consumer resumption:
`1,10,11,12,4,13,14,5,15,4,16,50,17`. Explicit close still uses
the prior awaited-return path. The existing kernel and linked /29
readers keep their early-close behavior. No host promises or receipts,
external callbacks, concurrent requests, general async loops, or
additional modules are admitted.

The `ownedRecords:'owned-async-generator-direct'` capability (`/31`)
admits one private actual `async function*` instance with source
`next(number)`, `return(number)`, and a following `next(number)`
submitted before awaiting their distinct results. A shared source/receiver
admission automaton checks that exact request and await order. Private
awaited result cells expose only scalar `.done` and `.value`;
publication waits for authored awaits and handles never leave the module.
The Values v4 dialect admits three simultaneously pending requests.
The linked FIFO handles literal intrinsic resume, first yield settlement,
queued return's await/cleanup, and closed next settlement. Consuming even
an already settled result creates a distinct queued reaction. The closed
next cannot resume the abandoned second yield. Its undefined result is
tagged separately from the numeric return result. Native Promise pulse
controls distinguish all three settlements from consumer delivery:
`1,10,11,12,4,false,4,13,23,true,14,undefined,true,50,15`.
Both Node and the portable path run cleanup exactly once.
No arbitrary number/order of controls, thenables, external receipts,
runtime host promises, new RPC commands or multi-module grants follow
from this admission.

The `ownedRecords:'owned-async-generator-queue'` successor (`/32`)
admits a first next and three total controls, with exactly two nexts and
one return. It retains /31's private instance, ordinal await order,
bounded scalar arguments, and exact single-module scope. Source linking
and receiver admission derive admissibility from the cardinality and
remaining quotas, not from an enumerated tape. The shared Values v4
scheduler now advances immediate steps off the current pending machine
job and schedules a linked turn only for an await/yield/return reaction.
Both /31 and /32 use that scheduler and the same async declaration
lowerer as /30. The /31 reader still requires its original next,return,next
tape.

Native eight-pulse evidence for next,next,return distinguishes the
second yield, queued return await, one finally, and eventual consumer
delivery. For next,return,next, the same runtime settles the closed
next in the return reaction. No change to the Values artifact format,
transport commands, external authority, or admitted receiver count.

### Intrinsic TLA shared by independent dynamic importers

The opt-in `dynamic:'intrinsic-branches'` profile extends the existing
branch-import evaluation and namespace/error cache with one internal
intrinsic module-await reaction. Two independent modules in the static
entry graph (not ordered by an edge between them) await the same known
literal deferred target. After both settle, entry makes a late import of
that target. Source link and linked receiver both derive the same
bounded topology from actual dependencies. The target is not on the
entry's static path, has no static requests, and owns exactly one
fulfilled literal pristine `Promise.resolve` await. Resume is an
internal linked FIFO job, not a fixture receipt. The target can throw a
bounded intrinsic Error after suspension; only the cached opaque error
identity is visible, not an Error object or property access.

The importer may initialize a private inter-module identity binding
from the caught import and compare it by strict identity, but cannot
read it as a scalar or expose it through the export port. Successful
imports share the existing module namespace cache. On failure three
caught imports share the original opaque identity, no namespace is
published, and an uninitialized target scalar stays uninitialized.
This is checked with separate authored Node success/failure cases,
literal late cache hit, checked replay, and in-process Cap’n Web,
including one target observation, one resume, and an unstarted unused
bundle module. No general dynamic resolver, path loading, external
thenable, host receipt, new wire command, or general async import
semantics is implied. See [GetModuleNamespace](https://tc39.es/ecma262/2026/multipage/ecmascript-language-scripts-and-modules.html#sec-getmodulenamespace).

The `dynamic:'intrinsic-dag-branches'` capability extends the deferred
target to a bounded closed intrinsic dependency DAG. Source linker and
receiver derive the existing intrinsic readiness shape over only the
target's reachable static requests. The outer static importers cannot
share a module with this subtree; two Promise-chain owners must be
serial with one initially ready and at most two scalar reaction stages
each. The selected transitive fixture is target → relay → leaf. A forged
eager entry edge into the subtree is refused. This profile admits no
SCC, parallel/competing subtree or outer TLA owners, and no dynamic
import inside the subtree.

The deferred subtree executes the same `createIntrinsicDependencyStepper`
and scalar body transition as the static intrinsic dependency reader.
The outer linked FIFO steps its intrinsic jobs and latches only the
completed subtree outcome before notifying the independent importers.
The original rejection scalar and origin propagate from the leaf;
relay and target bodies do not start after that rejection, and no
target namespace or scalar publishes. A later literal import reuses
the previously settled namespace or rejection. Static and deferred
forms of the same source subtree have identical ordered kernel jobs
and subtree trace; native fixtures verify success and rejection while
checked replay and local Cap’n Web use the linked envelope. No host
loader, receipt, ambient Promise, or new transport command is required.

### Two distinct deferred roots with one intrinsic evaluation DAG

`dynamic: 'shared-intrinsic-dag'` admits two independent static importers
requesting distinct closed bundle targets concurrently, followed by a late
cached request. The two target roots have exactly one common direct
dependency, whose bounded DAG contains two serial intrinsic chains. The
normal readiness checker validates their union (a virtual root is used only
to characterize the graph). Runtime starts actual roots in import request
order, on a single DFS/evaluation table and intrinsic FIFO. The second root
joins the already-active shared dependency via a separate parent edge. It does
not replay code or launch another subtree machine. On success two distinct
namespace objects expose their own cells; a later import returns the existing
namespace for its requested target. A shared rejection retains the same source
owner and value through both target records and publishes no target namespace.
Caches/continuations remain scoped to the run. No new Cap’n Web commands,
external deliveries, early independent target publication, or host loading.

Static DAG/condensation and single-/dual-root deferred adapters share
`createIntrinsicModuleEvaluation`: ordered linked requests and stable
body instruction indexes lower to one scheduler record format. Both
consume the same per-module cursor, pending-parent, DFS and queue model.
The adapters intentionally retain distinct outward records. Static exports
belong to the linked graph; the deferred adapter maps internal completion
into importer reactions and a per-run namespace/error cache. Neither
transport options nor a serialized readiness view supplies scheduler inputs.

`dynamic: 'intrinsic-condensation'` admits one deferred target containing
a closed two-member SCC and a separate intrinsic await, disjoint from the
static importer graph. The target's ordered requests (not the outer
entry's DFS, which cannot reach it statically) determine CycleRoot.
The existing condensation readiness query validates the selected graph;
`createIntrinsicModuleEvaluation` receives the original cyclic requests
and executes the same jobs and transitions as static condensation.
Reversing just the target's first request can change the cyclic import
read from TDZ to a ready lexical cell. A failed target never initializes
its own later export and shares one cached ReferenceError identity across
concurrent/late importers, while successful importers share the published
namespace. Public replay retains its existing bounded prefix/next-step
contract, and no host fixture reply or module resolver is introduced.

`dynamic: 'eager-deferred-intrinsic'` admits an importer that requests a
closed bundle target and an eager sibling that statically requests the
target's same dependency. Initial source-order traversal starts the eager
root's intrinsic evaluation; the separately queued import attaches the
deferred root to that **active** evaluation before its first reaction
drains. Both roots use one owner table, scalar store and internal FIFO,
but retain separate body/export scopes. The eager consumer releases
first, and a later import exposes the deferred target's already-cached
namespace. Shared rejection keeps the leaf origin and exact reason for
both paths, without either body publishing exports. The native control
compares observable order, result, and both failure values; it does not
inspect Node's nonstandard module-loading microtasks. The checked
reference history separately establishes active parent attachment.
Admission intentionally limits this to one joined eager/deferred root
pair with two serial intrinsic owners; no general graph or loader policy.

### Bounded owned thenable resolution

`asyncDag: 'owned-thenable-dag'` admits a lexical await binding from
`Promise.resolve({value: n, then(resolve, reject) { … }})` beside one
other bounded intrinsic job owner. The compiler emits a private method
recipe, not a source string or a serialized callback. Its receiver and
ordinary own data method are captured during the synchronous Get("then")
phase. The existing FIFO invokes the saved method via the shared
owned-member reduction on a later job; only in-memory fixture observation,
private scalar resolving functions, and numeric throw are admitted.
Resolve and Reject share one local AlreadyResolved cell. A throw before
settlement rejects; a throw after either settlement, or a second call
through either resolver, does not replace it. The await continuation
initializes the lexical cell only in a subsequent resume job. Rejected
results retain the original module and scalar, and the entry does not
publish. This slice does not claim then accessors, noncallable then fields,
escaping or async resolving functions, self-resolution, browser/Node
thenable invocation, or general object/Promise parity.

`asyncDag: 'owned-then-property-dag'` selects the v2 property variant of
the same thenable evaluation path. The ordinary descriptor getter
dispatch is shared with owned record lookup. A getter's observations are
synchronous, before the sibling's synchronous body. A throw during Get
rejects the resolution without installing a then call. A returned bounded
ordinary callable is saved and invoked later with the original receiver.
Numeric noncallable `then` fulfills with the original private object:
only source `(await Promise.resolve({...})).value` is admitted. The
receiver remains machine-local until that scalar projection at resume;
neither it nor the callable/resolvers are wire-visible. The old own-data
method reader and its step history are unchanged. No general lookup,
prototype mutation, getter body, host object, or object export is admitted.

`asyncDag: 'owned-nested-thenable-dag'` admits one level of owned thenable
adoption in the same resolution engine. The initial method's first
resolver invocation takes the latch, then performs the inner Get("then")
synchronously inside the callback. If callable, the saved inner method
queues a new internal job at the FIFO tail. The outer callback may
continue observing values, but its late reject or throw cannot settle
the owner. A throwing inner Get rejects without enqueueing a call; an
inner callback may resolve or reject the original awaiting module.
Neither private receiver nor resolver crosses the wire. Scope is a
fresh inline acyclic literal, one nesting edge, an inner scalar
completion or numeric throw, and no generalized Promise adoption,
self-resolution, escaping callbacks, or host thenables.

### Intrinsic Promise.all with independently progressing inputs

`asyncDag: 'computed-all-dag'` admits two source-authored bounded scalar
Promise chains in an actual `(await Promise.all([...]))[0|1]` initializer,
plus one ordinary intrinsic sibling. Each input starts from a pristine
resolve/reject and has its own selected handler and stage jobs on the
shared module FIFO. The scheduler delegates scalar effects to the same
intrinsic reaction transition, and delegates aggregate settlement to the
same indexed accumulator used for pending inputs. Input reactions are
scheduled only when their individual chains finish; this lane accepts no
outside replies. A fast input can settle first while the final success
payload remains ordered by original index. A first rejection persists,
but the already active losing chain still runs and records its reaction.
Only the selected integer projection is bound on successful await resume;
there is no outward array object, arbitrary iterable, or host Promise access.

#### Computed aggregation without per-method schedulers

The existing settled-input reducer accepts a known list and advances its
input-order prefix (legacy all/race/allSettled/any). The indexed pending
reducer accepts reaction arrivals separately from input order (already
shared by the four pending modes). Computed all, allSettled and race now
feed that indexed reducer from the same internal scalar-chain jobs, not
the external delivery entry point. Old computed all retains its artifact
and inspection names. AllSettled and race use one new profile,
`asyncDag: 'computed-aggregate-dag'`; mode and bounded projection are
verified from the lowered operation. AllSettled waits for both outcomes,
keeps input order, and publishes a numeric own `.value` or `.reason`
or the Boolean result of `.status === 'fulfilled'`. Race latches either
outcome of the first reaction; losing active work still drains without
overwriting it. The export reader receives only the approved scalar, not
the result array or its records. Computed any, arbitrary iterable/host
Promise inputs and record escapes remain out of profile.

The same computed-aggregate profile also admits `Promise.any` over two
bounded intrinsic chains. A rejection records its slot but does not
settle the result; the first fulfillment wins. When both computed
inputs reject, the shared accumulator builds an internal AggregateError
record ordered by input index, not reaction arrival. Source must use a
bounded `.catch(error => error.errors[0|1])` or
`.catch(error => error.name === 'AggregateError')` projection for this
all-rejected form. The catch runs as a separate queued reaction before
the await resumes. The error object and reasons array do not pass across
the result port; only the verified Number or Boolean does. Raw errors,
arbitrary Error introspection/callbacks and host deliveries are excluded.

Computed allSettled and any chains may include one bounded source
`.finally` stage. Settlement is the same pure retention/override rule used
by the original standalone intrinsic finalizer: ordinary cleanup return
or already-fulfilled intrinsic cleanup keeps the original outcome;
cleanup throw or already-rejected intrinsic cleanup replaces it. For a
returning callback the existing computed scheduler owns separate cleanup
reaction, adoption, and forward jobs before the next chain stage or
aggregate arrival. A direct throw bypasses those extra turns. Fixtures
compare native sibling markers across that delay and through an existing
Promise.any catch. This does not admit arbitrary asynchronous cleanup
bodies, host thenables, or fail-open time prediction for computed race.

The computed aggregate profile can seed a bounded chain with
`new Promise((resolve, reject) => { … })`. The translated arrow executor
runs synchronously during input construction, in source order, before
the queue registers either input's chain reaction. Executor calls and
abrupt completion share the same one-shot resolving-function helper as
owned thenable jobs, but unlike a thenable method the executor is never
queued. Later resolve/reject/throw attempts do not replace the first
settlement. The constructor lane admits only immediately settling
numeric executors with optional owned observations and later admitted
intrinsic reaction stages. No pending executor, escaping resolver,
lexical receiver capture, returned host Promise, or authority crosses
the boundary.

A computed allSettled/any input may call a private nullary async arrow
whose source contains a synchronous observation prefix and genuinely
`return`s a bounded owned thenable. Execution enters that function
synchronously; its return performs the same synchronous Get("then") as
other intrinsic resolution, then queues a distinct slot-owned adoption
job. That job calls the saved method on its own receiver and only then
releases the returned async promise's attached reactions. A throwing
Get rejects without a call. A later admitted scalar catch can recover
the rejection. The ESM caller still awaits the computed result before
its observed binding changes. This is not an internal await or a
general async-function executor; arbitrary bodies/parameters, objects
escaping, host callbacks, external receipts, and race timing for this
new seed type remain outside the contract.

A private async seed can also enclose its return in one source-authored
`try/catch`. A bare `return ownedThenable` leaves that catch behind before
adoption. With `return await ownedThenable`, the model retains a live
slot-owned catch until a separate await continuation consumes the inner
outcome. A rejecting then method or synchronous Get rejects the temporary
promise, causing that later continuation to enter the local catch; a
fulfillment still incurs the distinct continuation without entering the
handler. The catch body can make one owned observation and return the
bounded numeric reason plus a literal. Snapshot catch inspection contains
only slot/phase, not a resumable authority or callback. No finally,
programmatic handler/receiver escape, or general async interpreter is
admitted by this particular return form.

Owned thenable and computed async-return adapters share the same private
phase store. The store keys captured method, optional active await frame,
and private noncallable projection by live evaluator owner and input
slot, consumes each once, and returns an action to the existing FIFO
adapter. It does not parse source, enqueue jobs, grant effects, or
serialize private values. Synchronous Promise executors still use the
same resolving functions but have no adoption or await phase to store.
A held-out module graph starts both a bare return and a return-await
before either thenable callback, verifies separate receivers and catch
ownership, and rejects an inspection with a swapped adoption slot.

### Bounded class and array/default composition

`ownedRecords: 'class-array-composition'` composes a local base-class
provider and a tuple-spread/default-argument consumer in one linked
graph. Each source module lowers through its existing parser; the
composition checker independently derives and bounds the actual operation
families in both the source and linked representations. It admits only a
scalar directed import between isolated modules. Class instances/method
references and private array/callable handles cannot cross that boundary.
The receiver revalidates class/reference and array/default operators and
rederives the reported counts rather than accepting them as authorization.
This is not general profile union: extraneous operations, non-scalar
exports, forged declarations, and cumulative cap violations are rejected.
The runtime uses the same owned heap, base Construct, array cursor, and
ordinary default/arguments logic.

The worked graph uses the unchanged 5.9.3 output of the typed front end at
`8f4e9be732bd68f029d965edb007bb59758c7617`, with the same class source
and combined consumer from its negative test. Independent native controls
and Cap’n Web/replay exercise the scalar class total and all four
array-spread default cases. Top-level await plus owned operations is
still rejected: a future composition needs owned effect instructions to
be interpreted by the same async module scheduler with a safe common
cell/heap continuation boundary, rather than adding an asynchronous flag
to this admission.

The separate v2 successor, `ownedRecords: 'class-array-local-composition'`,
does not split a module into separate profiles. Its one source module
lowers class and array/default operations into the existing shared
private heap. Independent source and linked validation walk the ordered
operations into a local typed registry: classes, instances, default
callables, ready arrays (including expanded lengths), and scalar bindings.
The registry derives whole-module limits, rejects nonlocal/uninitialized
or wrong-role operands and restricts exports to scalar cells. A spread
call can consume an own numeric class-instance property alongside a
private array, which makes the composition more than co-location.
The checked single-file TypeScript fixture proves a class-written field
feeds default initialization, distinguishes omission from a spread hole,
and uses copied sparse-array cursor semantics. The older two-module
seam and all existing profiles retain their original artifacts. Nested
modules, unbounded families, cross-module object/frame handles and
top-level await are still not admitted by this v2 shape.

The v3 successor, `ownedRecords: 'class-array-intrinsic-composition'`,
admits one closed scalar provider with a literal intrinsic Promise TLA.
It normalizes the provider into the same intrinsic module evaluator used
by the other linked DAG adapters. The owned consumer parks on a genuine
static dependency. Its existing v2 heap body is unchanged except for
the admitted scalar import/read; it cannot execute at provider resume
before the provider's separate module settlement. On rejection the
origin and scalar propagate and no constructor, array allocation, or
owned call runs. Ordinary lexical function instantiation remains distinct
from body execution. Source/receiver admission rederive the provider
lineage, sole exported numeric cell, literal await, and aggregate
operation cap independently. No fixture replies, resolver, general TLA
inside an owned heap body, or wire command is introduced.

V4 (`ownedRecords: 'class-array-imported-constructor'`) closes the
data-flow test rather than just gating an unrelated class body. The
consumer must use the awaited numeric import as an actual constructor
operand. The linker resolves that operand to the provider's defining
cell, and the runtime reads and type-checks it before allocating the
instance. The class-written field subsequently flows into the existing
array-spread/default call. Source and receiver verify import provenance
and local roles independently, and the published descriptor counts the
constructor reads. The checked TS controls distinguish imported 7 from
0 and distinguish a skipped argument from the present undefined that
array iteration creates for a hole. Undefined is not a constructor
input in this profile; its allowed effect is to select the ordinary
parameter default when it arrives through the array cursor. Rejected
provider evaluation starts no constructor or caller effect. V3's literal
constructors retain their exact envelope and history.

### Resumable owned module body (class/array composition /5)

The linked body may allocate a private ordinary instance before its own
single bounded intrinsic scalar TLA. The canonical intrinsic dependency
scheduler owns the module PC and resume/settle jobs. It invokes the existing
owned instruction evaluator by index, not by re-running the module prefix.
The checked owner/site/occurrence projection describes the queued internal
reaction; it is not a resume credential. The data-only inspection exposes no
receiver handle. On rejection, pre-await observations survive and no
post-await operation or output is published.

Admission rederives one closed module, one intrinsic await, typed instance
lifetime, an initialized numeric own field and bounded arithmetic method,
post-await write and actual field read into default/spread calls, plus all
combined operation and array bounds. The native fixture distinguishes zero
from hole/undefined and witnesses a microtask between body phases. This is
not a generic interleaving of arbitrary owned statements and TLA: additional
awaits, imports, arbitrary abrupt owned methods, and external receipts are
not admitted. Previous /1–/4 readers are unchanged.

The same source selection admits a second bounded intrinsic site under /6.
The ordered sites are derived from the normalized body. Each internal resume
consumes its current suspension, advances from that site's successor, and
either parks at the next validated PC or queues the sole module settlement.
A /6 body must carry both an allocated instance and an allocated array from
before the first site into the same actual post-second-site spread call.
Native success and both rejection PCs distinguish a fresh reaction from
prefix replay. The /5 bytes and public inspection stay unchanged.

### Owned Array cursor continuation

The bounded closed source admits a private Array `values()` cursor, one
`next().value` on each side of an intrinsic scalar TLA, and a guarded
extension of that same Array between the reads. The neutral module stepping
lane retains one actual descriptor-heap Array and one existing Array cursor.
The cursor's inspection index comes from its own state, not a trace counter.
The post-resume read uses current length and indexed Get, so it returns the
newly appended scalar (including zero). Rejection leaves the index at one
and the export uninitialized. The receiver independently checks lifetimes
and evaluates the fixed index and length constraints before execution.
This is not general for-of suspension, user-defined iteration, arbitrary
indexed mutation, or export of a cursor/Array reference.

The /2 Array continuation admits ordinary `for ... of` (not `for await
... of`) over one private dense Array with one intrinsic await in its body.
The body retains its lexical iteration value, cursor and body PC. The
intrinsic scheduler re-enters the same module instruction's live subframe,
never its prefix, and owns one module settlement even when a break skips
the syntactic await. The validated literal Array length bounds the number
of reactions; no external event/receipt can create an occurrence. Native
fixtures distinguish mutation before the next live read, break without
reading a later element, full exhaustion, skipped await, and rejection
before body continuation. The bounded body shares ordinary iterator
completion handling for break/continue and is not a general parser or
arbitrary host/iterable representation.

The /3 reader admits a single source `try/finally` around the loop body.
In a rejected intrinsic reaction the scheduler resumes that same protected
frame with a typed rejection rather than just settling the module. The
protected body suffix is skipped; the authored, bounded synchronous cleanup
is run once via the ordinary body reducer. Its normal completion preserves
pending break, continue, or rejection; an authored cleanup break can replace
a pending rejection. This is not catch support, awaited cleanup, external
delivery, or generic nested handler execution. Previously negotiated /1 and
/2 artifacts retain their existing meaning and inspection.

The /4 reader admits one intrinsic scalar await at the top level of the
protected body and one at the top level of cleanup. The pending completion
and cleanup PC remain private through suspension. A queue reaction names the
module PC, body/cleanup subsite and fresh occurrence; equal numeric offsets
in the two regions do not alias. Cleanup fulfillment resumes its suffix
before applying the original completion. Cleanup rejection skips that
suffix and replaces the prior completion, preserving its own origin in
the journal. The validated array length bounds both sites cumulatively,
and no next item is read during cleanup. No catch, nested scopes, host
receipt, public frame handle, or general Promise claim.

The /5 reader admits two explicitly nested cleanup regions in one loop
iteration: a synchronous inner finally and an outer finally with one
intrinsic await. The shared cleanup stack pops the inner region and passes
its selected typed completion to the outer region; its PC remains private
until that region's reaction. A normal inner cleanup preserves the body
outcome; inner break can replace a rejection, and a rejecting outer await
can replace that break again. The journal distinguishes inner, outer, and
body ownership, one live cursor and ordered cleanup. No awaited inner
cleanup, arbitrary nesting, separate host effect authority or new wire
command is admitted.

The /6 reader uses that same region stack when both nested cleanup regions
contain one intrinsic await. Three independently derived region sites share
the live cursor and a cumulative budget of three reactions per bounded
Array item. Inner rejection replaces the protected completion before outer
cleanup starts; outer rejection can replace it again, with exact journaled
origins. Normal cleanup preserves pending break/continue/rejection.
Native fixtures distinguish each region's prefix and suffix and reject
replayed region or occurrence substitutions. This does not admit a third
handler, multiple awaits in a region, catch, host resolution or raw frames.

The /7 reader adds a lexical numeric catch to the single-finally shape.
Only an admitted intrinsic body rejection enters that catch, through the
same typed catch selection used by ordinary completion. Its private
binding is not visible to the protected suffix or cleanup. The catch can
continue the loop or throw a bounded authored numeric value, and the
selected completion still crosses the separate awaited cleanup. A
cleanup rejection bypasses the body catch and may independently replace
the catch's completion. This does not support awaited catch, general
exception objects, caller receipts, or nested catch/finally combinations.

The /8 reader allows one intrinsic catch await. The lexical catch frame
retains its numeric binding, private PC and entry origin across that
reaction. A successful reaction resumes the same catch suffix; authored
continue or rethrow then enters the existing finally transition. A rejected
catch await skips that suffix and cannot select the same catch again;
it enters finally directly with its own region and occurrence. The
bounded module admits three declared sites, with an actual catch visit
only after body rejection. No host events or public frames are added.

### Custom IteratorRecord with suspended body

The closed custom-iterator continuation uses the same private IteratorRecord
as synchronous owned for-of and the same resumable body PC as the Array lane.
Admission bounds its finite deterministic numeric operation tape using the
portable reducer with no observation sink, not by executing authored JS.
A body await owns one intrinsic region/site/occurrence per visited item.
A late break calls the authored return once; an awaited body rejection
also closes, but its original numeric throw wins over a return throw.
Exhaustion and failure in next do not call return. The only exported value
is the typed scalar assigned inside resumed source. A TS-friendly literal
return object may carry a numeric value that IteratorClose never reads.
No externally supplied iterator, object handles, arbitrary Promise, or new
RPC method is admitted.

### Authored custom async iterator

A separate negotiated reader covers a closed numeric `Symbol.asyncIterator`
with one bounded intrinsic await in each of its authored async `next`
and `return` methods. The shared private iterator machine handles the
method bodies and counter; the existing linked async consumer FIFO schedules
the method continuation and a distinct for-await result reaction. The
async close consumer retains typed break/throw completion until the return
promise settles. A rejecting return replaces break, not a pending body
throw; next rejection and exhaustion do not close. No external thenables,
iterator handles, host schedules, or new wire commands are admitted.

The Async-from-Sync /2 reader adds adaptation of a closed authored
`Symbol.iterator` to `for await`. The shared numeric IteratorRecord
executes synchronous method effects; a distinct adapter reaction unwraps
a bounded intrinsic value Promise before the same consumer FIFO sees its
scalar. An admitted non-done rejected `next()` value synchronously closes
the underlying cursor during unwrap, preserving the value rejection. For
a body break/throw, the adapter instead awaits the return result's value;
return rejection can replace break but not body throw. Normal exhaustion
has no close. These rules follow the pinned [ECMAScript 2026
Async-from-Sync operations](https://tc39.es/ecma262/2026/#sec-async-from-sync-iterator-continuation).

Node v26.9.0 and Bun 1.3.4 agree on the five admitted native traces.
Throwing sync next is excluded: Node's control closed synchronously,
Bun's did not. The rejected-next-value plus synchronously throwing-return
control preserved rejection in Node but did not settle within the bounded
Bun probe. That combination and rejected-value close with a rejected
return value are not admitted. No host thenables, public records, external
receipts, or new command.

The /9 reader admits a bounded authored Error identity across an awaited
lexical catch. Immutable source declarations allocate opaque private
identities; the scheduler carries only a verified local reference in the
rejection record. Catch obtains that exact identity through typed completion,
retains it through its own intrinsic await, and may rethrow the same object.
Two TypeErrors with identical messages and causes remain distinct; source
identity comparisons and a held-out native outer catch check that distinction.
The model never calls a host Error constructor. Only scalar name/cause,
identity equality, a data-only trace identity label, and a public rejection
projection of name/cause are exposed. Prior rejection survives normal cleanup,
while a numerically rejected cleanup can replace it. Stack, arbitrary
properties/getters, raw Error handles, and caller receipts remain outside.

The /10 mixed completion reader admits closed tagged primitive rejection
payloads (undefined, null, booleans, and bounded nonnegative integers) and
owned Error references in the same lexical catch. The private catch uses
actual values for strict equality; present undefined is explicitly recorded,
not an absent binding. Subsequent await and cleanup retain that selected
completion. The public rejection differentiates null, false and zero,
and projects undefined as a tagged scalar rather than omitted JSON; owned
Errors retain the /9 name/cause projection. The mixed union only permits
approved equality and rethrow, not unguarded object property projection.

### Ground scalar tags versus completion envelopes

Values Scalar/4 at `64473a119b8204fa468c9af74fbf3fc7b59c9f19` and
the ESM transfer at `b71e95893020114eda13b7ce657fb0cc28f6e379` carry
negative zero in the same `number-special` data tag. Generator V2 already
uses the one-field undefined tag. Both are grounded scalar data, not
resumption or export authority. The portable special-number codec retains
the Values intern/decode and exact descriptor contract; a shared data-tag
validator also serves the generator's legacy admission options. Completion
arrays retain their /10 shape and presence rules as adapters; none of the
previous Scalar or Generator envelopes are relabeled.

The /11 catch admission adds only negative zero and approved
`Object.is` lowering. Actual compiled source and native comparison show
that both zero signs pass strict equality, while SameValue selects only
the matching sign. Negative-zero rethrow uses the same Scalar/4 tag after
catch and awaited cleanup, never an untagged JSON number. Old /8, /9 and
/10 encodings remain unchanged. No general SameValue dispatcher, BigInt,
new host calls, or raw Error output is admitted.

The /12 catch profile admits the remaining Scalar/4 Number tags:
NaN and the two infinities. It recognizes only unshadowed `NaN`,
`Infinity` and unary minus of `Infinity` at the existing bounded
completion operand sites, and reserves those bindings in this profile.
No intrinsic is called to produce them. Strict self-equality is false
only for NaN in these controls; SameValue recognizes NaN and distinguishes
opposite infinities. The already negotiated /11 still admits only the
negative-zero special payload. Ordinals and owned Error identity remain
independent of the exact Number tag. Neither profile admits raw
non-finite numbers, new caller receipts or ambient execution.

The /13 ground catch profile also carries authored bounded strings and
decimal BigInt literals. Strings use the same well-formed UTF-16/64-code-unit
check as ordinary scalar function results and pass through as string data
without normalization or specifier resolution. BigInt uses Scalar/4's
canonical decimal tag (up to 48 digits); runtime equality compares the
decoded BigInt, never an intermediate Number. No arithmetic, constructor
call, arbitrary coercion, or public object handle is admitted. /12 still
rejects these new payloads.

The /14 owned-record catch profile adds bounded one-field ordinary records.
An admitted local declaration allocates in the same owned heap as other
objects; a rejection carries a local cell reference between internal jobs,
not JSON fields or a newly allocated Error token. A checked true identity
guard admits reads of the one own numeric field, and a checked named write
to that field reaches the same allocation. Replay reconstructs the
identity from the program rather than trusting inspection. Public rejection
discloses only an opaque kind; identity labels remain diagnostic, and no
record can be returned from the export port. Prototype operations, methods,
arbitrary property access, foreign records and raw handles remain outside
this profile. The older Error projection and /13 ground encoding are
unchanged.

The /15 Symbol catch profile reuses the run-owned PropertyKey registry.
Bounded literal `Symbol(description)` source allocates private tokens,
not host Symbols. After resumption a checked equality guard permits one
actual own-slot lookup with the *caught token* as key. Equal descriptions
do not identify allocations. A rejected Program can publish only the
opaque Symbol kind; witness labels are diagnostics, not exportable handles
or resumption authority. Global/foreign Symbols, exposing descriptions,
arbitrary computed keys, and getters/prototypes remain outside the profile.

The /16 mixed catch profile uses one lexical catch for multiple payload
domains. Admission walks a finite iteration-selector tree (at most two
branch levels) over the declared array slots, which this profile cannot
rewrite. Every leaf must be reachable from a declared row and every leaf
must be an admitted rejection. The receiver re-derives exact possible
payload tags per visited row, independent of any asserted descriptor; this
does not predict whether early termination actually visits a row. Handler
projections remain guarded by the actual caught identity. The rethrow
uses only the existing catch binding; new explicit cleanup rejection may
still supersede it under normal completion rules. The profile does not
combine all JavaScript control-flow or authorize third-party values.
