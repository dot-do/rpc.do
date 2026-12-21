# Portable pause/resume seam

This is a distinct profile, not a claim that the Values interpreter can
persist heap, lexical cells, module state, or pending completions. A narrow
AST compiler accepts one async entrypoint with a return expression containing
bounded integers, binary addition/subtraction and explicit await pause(label)
fixtures. It lowers left-before-right into a validated versioned stack plan.
No parser/compilation action dispatches I/O; the runner yields the requested
step and label and accepts one supplied typed result at that exact occurrence.
A rejection completes abruptly without issuing the next pause.

A JSON checkpoint records the exact serialized plan and prior replies. On
resume, bounded deterministic replay reconstructs PC and stack before accepting
a new reply. Compilation and replay make no native Promise calls, execute no
author-provided source, and dispatch no external effects. The plan pin is an
exact equality check, not identity authentication. A real owner must authenticate
and persist replies and consume each step once; possession of a checkpoint
does not confer authority, and copying it does not provide deduplication.
Resource/validation failure remains out-of-language.

The first proof seam is an induction on expression nodes (accepted bounded
numeric cases): emitted instructions produce the same value or abrupt
completion and the same ordered sequence of pause labels and step replies as
left-to-right source evaluation. Separately show that forward stepping and
deterministic replay from the same authorized history reconstruct equivalent
state at each pause. The test uses one authored native counterpart only.

To extend to Values, use explicit call/try/finally/loop frames, an identity-
preserving heap/cell snapshot or reconstructable journal, and pending
completion kinds with exact scope and source labels. Then address jobs and
microtask ordering as a separate versioned semantics. This fixture does not
support native Promise resolution, general async finally, concurrent tasks, durable
storage/ownership, deduplication, or a Cap'n Web transport change.

Run with Bun after installing the repo's existing dependencies:

```sh
bun test experiments/durable-follow-up/{portable-values,portable-pause}.test.mjs
```

## Pending completion across a cleanup pause

Version 2 accepts one protected block ending with return/throw and a straight-
line finally block containing zero or more supported expressions and an
optional final return/throw (an entirely empty finally is not yet admitted).
The body and cleanup have disjoint instruction offsets. During replay the
closed machine recomputes the body's pending completion from the prior
validated replies before resuming a paused cleanup. A normal cleanup preserves
that completion; an explicit return, throw, or rejected pause in cleanup
replaces it. Out-of-language bounds/validation failures abort before any
further cleanup. Checkpoints include both plan segments in the exact pin;
missing or shifted prior replies cannot advance to a cleanup step.

Native authored traces cover normal cleanup after return or throw, overriding
return and rejection, and cleanup ordering. The version 2 fixture had no general
try stack, catch, loops, local environments, or async scheduling semantics.

## Lexical cell and semantic unification

Version 3 allows one optional function-local `let cell` initialized to a
bounded integer literal before the protected expression. Loads and stores
are explicit stack operations and rejected if the plan declares no cell.
Assignment evaluates its RHS before writing and yields the assigned value.
The active entry invocation carries this cell through the protected and
cleanup blocks. Two independent resumptions do not share it. In this pure
fixture the immutable plan and settled reply history reconstruct it; nothing
serializes a native closure, stack, or process-local object. The plan pin
includes the initializer. This demonstrates neither nested call-frame persistence
nor captured alias identity.

Unification plan:
1. Give both frontends one IR contract for primitive values, Completion
   records (normal, return, throw, break, continue; pause is a VM outcome),
   and instruction terms. Keep the Values interpreter as a synchronous
   reference oracle while moving only agreed operations into the VM.
2. Replace recursive evaluator continuations incrementally with explicit
   frame variants: statement PC, expression operand stack, call frame and
   return destination, loop targets, protected and cleanup frames with
   pending completion. Use one dispatch for sync and bounded paused runs.
3. Store environment frames as maps from names or resolved slots to stable
   cell IDs, and heap values/closures as references, not copied objects.
   Checkpoint by serializing frames, cells, heap, next allocation IDs, pending
   completions, and reply history; define alias-preserving restore and compare
   against the existing native-authored Values cases. Keep numeric special
   values and opaque language faults explicit in the serialized model.
4. Introduce an external typed step protocol with an authenticated session,
   exact plan pin, unique occurrence and committed-once result; do not reuse
   the fixture's replay as external-effect deduplication. Only after
   pause/resume equivalence of shared instructions should async job queues
   and broader host effects receive separate semantics.

Parity targets: same completion and heap relation for synchronous executions
and finite granted replies after every paused boundary, consuming each
reply exactly once in the logical trace. The fixture tests one mutable slot
and its pending return value, not that broader claim.

Version 4 extends the fixture to one nested active frame: a statically
bound, zero-argument async helper captures the entry's one cell. Exactly
one admitted call site can await the helper. Its instructions have
nonoverlapping occurrence offsets; it cannot recurse or call another
helper. A caller operand evaluated before the call remains on the caller's
operand stack while the helper is paused; both frames and their shared
cell are reconstructed from the pinned plan and replies. A rejection
passes through the helper to the caller's cleanup. The implementation
uses bounded recursive dispatch internally, not serialized native stack
frames. The JSON checkpoint is a portable pure replay state. This is not
general async calls or a Promise scheduler, and it does not yet unify the
synchronous and resumable executors.

## Shared synchronous/resumable Function boundary

Opt into the async Function interface with
`lowerPause(source, {functionPort: true})`. Start with
`startPauseFunction(plan, integer)`; settle its paused step using
`resumePauseFunction(plan, checkpoint, answer)`. The input is a bounded
integer (narrower than the synchronous Function), and the entry has one
plain mutable parameter. Statement-only `observe(expr)` records scalars.
On completion both runners return the same `{result, observations}`
envelope through shared transitions. Pauses expose no observation tape;
pure replay rebuilds it from scratch. Checkpoints include input and replies,
not authentication or deduplication authority. Neither runner dispatches an
external callback. This reuses the Function boundary, not the evaluator.

### Zero-suspension cross-engine gate

A bounded overlap now uses the *same* synchronous source with both
frontends: `lowerValues(source,{functionPort:true})` and
`lowerPause(source,{functionPort:true,sync:true})`. Run the second with
`runStackFunction(plan,input)`, which admits the same stack VM instruction
contract but rejects every suspension instruction, including in cleanup.
No source eval is involved. The cross-engine gate compares identical
inputs, completion kind/value, and ordered observation tape with both
runners and hand-authored native controls. Covered: bounded integer input,
arithmetic and assignment, observations, returns, throws, and finally
overrides. This does not route existing general Values programs through
the stack VM; closures, objects, arrays, loops, and other forms still
require migration before replacing that evaluator.

The synchronous overlap also admits Boolean literals and operand-valued
`&&`/`||`. Each short-circuit instruction is a forward jump that preserves
the left value on the skip path; the selected RHS takes its place on
the other path. The validator requires identical stack depth at every
jump target and still admits every arm before execution. Authored tests
compare mutation and observation order across both evaluators and require
a paused RHS to remain unrequested when skipped. Older readers without the
new instructions fail admission; this fixture makes no wire compatibility
or complete JavaScript semantics claim.

The branch profile now also supports a conditional expression in either
Function frontend. The stack compiler emits a paired forward condition and
join. Admission rejects orphan jumps, crossing conditional regions,
unreachable instructions, and inconsistent incoming stack heights. A
checkpoint pins both arms exactly, even the arm not used in that run.
This is a structural match to the compiler's branch shape, not an
authentication claim that incoming bytes came from a trusted compiler.
The tests distinguish the selected pause from an unselected pause, reject
unsupported instructions even in an unselected arm before observation,
and preserve the pending return while cleanup observes the chosen mutation.

Function plans now admit one optional binding-free catch block and, in
the asynchronous profile, one statically declared helper. A selected
suspended helper may throw across its frame into that handler. The
handler's completion then flows through cleanup using the same precedence
rule as the protected block. A rejected pause is a language throw; a
bad reply or arithmetic/resource limit is not and cannot enter catch or
cleanup. The handler's instructions have disjoint offsets and are included
in plan validation and pinning even on a nonthrowing run. No catch
binding, dynamic helper, multiple helper calls, or Promise scheduler
is implemented by this profile.

## Shared completion algebra

The tree and stack evaluators share construction of language completions,
handler selection (only throw enters catch), and cleanup precedence.
The tree uses an internal wrapper to propagate a completion across its
recursive statements; the stack returns an explicit completion from a
frame. Out-of-language admission and execution errors do not become
throw completions, and pause does not enter the cleanup-combination
operation. An authored native control checks the same source in both
engines through observation, caught throw, return and cleanup. The
suspended-helper tests exercise the same transitions after replay.
This does not unify lexical, heap, frame or evaluation implementations.

The Function stack overlap and tree evaluator share pure eager operator
transitions for arithmetic, comparison, and strict equality. Evaluators
retain operand order and their own admission policy. The stack overlap
supports bounded numbers and Booleans, not string or object coercion.
NaN, infinities, and signed zero may affect internal operations but are
rejected at the shared scalar output port. Native controls compare these
distinctions and operand-order effects. The legacy paused fixture remains
addition/subtraction only.

Both AST frontends now build the same normalized eager operator term with
left and right operands lowered in that order. The tree consumes the term
as nested IR; the stack composes operand instruction fragments, relocating
their local forward branches before appending the common operator. The
held-out native control nests an assigning conditional and an assigning
short-circuit expression as the two operands of multiplication, after
a prefix observation. Results and order agree in both engines and native
JavaScript; an unrelocated jump fails admission. Lazy operators and scoped
assignment remain separately lowered. This is one mechanical compiler seam
toward common lowering, not a full shared frontend.

## Individually stepped portable state

`portable-step-state.mjs` is an independently stepped executable model
for a strict intersection of the existing stack plan. Each step consumes
one instruction or performs the cleanup boundary; waiting consumes
nothing. The JSON state exposes phase and program counter, operand stack,
one mutable entry cell, observation tape, pending completion, exact plan
pin, and settled reply history. Out-of-language errors abort. Restoring
replays a bounded prefix and structurally compares the snapshot; reordered
JSON object keys do not matter, but changed cells, frames, observations,
or pending completions fail. Input and replies still require a trustworthy
owner; replay validation is neither authority nor external deduplication.

The independent model and regular paused Function agree on the full
observation and completion for the same qualified plan. The model initially had no
jumps/nested frames, helper, catch, special numeric values, or transport.
It shares only the agreed language transitions, not the regular dispatch.

The reducer also has an opt-in physical route: call
`startSteppedPauseFunction(plan, integer)` and then
`resumeSteppedPauseFunction(plan, checkpoint, reply)` in
`portable-step-state.mjs`. A trusted local state drains directly through
the reducer between pauses; restore checks exactly one bounded prefix per
resume. It uses its own versioned checkpoint, not the older Function
checkpoint. Version 2 admits only matched forward `&&` and `||` jumps
with a consistent operand height. The qualified route and the older
interpreter agree on both pause occurrences and result/observation order;
a skipped awaited operand issues no pause and the pending completion is
retained as cleanup pauses. Unselected arbitrary branch/call/handler
forms remain unsupported. This is not the default route or a replacement
for the broader interpreter.

Stepped state version 3 adds one explicit optional caller frame and
binding-free handler phase. A helper pause exposes current helper PC,
caller PC and operands, and the shared entry cell separately. A helper
return pushes its value back into the caller; a helper throw clears the
caller slot and routes through the body handler or cleanup as appropriate.
The handler is pinned and independently admitted, and uses its own
occurrence offsets. The comparison exercises selected and skipped helper,
catch, then paused cleanup, and verifies both engines have identical pause
IDs and final observations. Returned checkpoints are pure data; rejecting
an incorrect reply leaves the supplied snapshot unchanged. No unrestricted
frame stack, catch binding, arbitrary conditional tree or job scheduler is
included.

The paired stack and stepped profiles now support up to two statically
bound **sequential** calls to the same helper. There is still at most one
active callee and one saved caller; each invocation starts a fresh frame
but reuses the entry's captured cell. Static call-site ranges disambiguate
the same pause label across calls without changing first-site occurrence
IDs. The second snapshot keeps the first return on its caller operand
stack, and restore rejects a reply addressed to the first call. The
authored native control mutates shared state and agrees with both runtimes.
A third call site, recursion, or concurrent calls remain outside the
profile and fail admission.

The common stack profile admits flat synchronous `while` loops with a
condition, expression-only body, and later terminal statement. Shared
shape admission pairs each condition exit with one bounded back edge;
each engine checks operand height at the loop entry and exit. Graphs that
combine loops with awaits or helper calls are rejected, not assigned
repeated pause IDs. Nested loops, labels, break/continue, and declarations
in this stack profile remain unsupported (Values alone supports more).
Each executed step consumes fuel even on a nonterminating loop; depletion
is outside source catch/finally. Authored native controls check condition
side-effect order, repeated body observations, zero iterations, and
restore mid-loop through a JSON state.

The flat stack `while` profile now also admits modeled pause inside its
condition or expression-only body. A reply addresses the static instruction
site plus the number of previously settled replies at that site, calculated
from the validated replay prefix. The first visit retains its previous
numeric ID; later iterations use separate IDs even with an identical
label. Both runners match an authored three-iteration native control and
reject a prior iteration's reply without changing the supplied checkpoint.
Execution fuel remains outside source catch/finally. Nested loops,
break/continue, and plans combining loops with helpers are still rejected.
No native Promise scheduler is involved.

Flat Function loops also accept unlabeled `break` and `continue`, either
directly or under a single-statement `if` block. Admission ties each
jump to its owning loop's exit or condition entry, with an empty operand
stack. A continued iteration does not consume a pause occurrence at a
site it never visited. Break does not skip cleanup that surrounds the
whole loop. The compiler rejects nested loops, labels, else/multi-statement
control arms, and try/finally *inside* the loop body: cleanup across a
jump has not been lowered there. Authored comparisons cover jumps before
and after a repeated pause, with exact cleanup and observation order.

A narrower nested-cleanup seam now admits `try { break; }` or
`try { continue; }` inside the flat loop, with a straight-line
`finally` that may pause, observe, or end with return/throw. The pending
loop completion and its admitted target are separate from the outer
Function completion. A normal cleanup jumps to the saved target; an
abrupt cleanup discards it and follows the outer handler/cleanup path.
Version 4 stepped snapshots retain this pending record across a pause
and reject a changed target on restore. The validator does not admit
unrelated jumps into the loop interior, nested cleanup, a loop-local
catch, multiple protected statements, or loop jumps from cleanup.
Native controls cover preserving continue/break and overriding with
return/throw; no general try nesting, labels, or job scheduling is claimed.

The while profile admits up to eight lexical loop levels, still within
the existing instruction and execution budgets. Each guard/back-edge pair
forms an interval. The admission scan maintains a stack of enclosing
intervals: it pops completed siblings and requires each new interval to
start after its immediate parent's guard and end inside its body. By
induction the full ancestry is noncrossing. A forward sweep assigns each
instruction its innermost owner; local jumps may continue at that owner's
header or break to its exit unless it names an enclosing loop. Two- and
three-level native controls exercise multiple
visits to the same pause site. Each reply identity is the static site
plus its validated visit ordinal, not a tuple of loop counters. Replayed
checkpoints reject stale replies; both runners reject forged ancestor
targets and ninth-level plans before execution.

A single label on a while loop is represented on its guard instruction.
Each labeled jump carries the source label in addition to its resolved
address. Admission reconstructs lexical ancestry from the intervals and
resolves the label again; matching a valid numeric address alone is not
enough. Duplicate active labels, unknown labels, and labeled nonloops
are rejected. Same names in disjoint scopes are independent; stacked
labels on one loop are outside this profile. The full plan pin includes
label metadata. These checks validate the executable plan's shape, not
compiler provenance for a plan supplied by an external issuer.

The narrow loop-local try/finally form can protect a labeled jump.
The guarded instruction and replayed pending record retain the label
and resolved destination while finally pauses. Normal cleanup preserves
the jump; return or throw replaces it. The shape checker resolves the
protected target from the same lexical ancestry used for direct jumps,
and stepped restore rejects any changed pending label or destination.
Jumps from the cleanup block itself, nested cleanup, and loop-local
catch remain outside this profile.

The bounded Function helper can receive one or two positional scalar
arguments (zero-argument plans keep their original instruction shape).
The compiler lowers arguments left to right into the caller's operands;
a pause during an argument does not enter the callee. The call removes
exactly its argument operands and initializes a separate callee
parameter array, leaving caller temporaries and the shared mutable
capture intact. Admission checks uniform call-site arity and bounds
parameter reads to the callee. Stepped snapshots replay the parameters
rather than trusting supplied values. Authored native controls cover
capture mutation, operand order, and pauses before and after frame entry.
Parameter assignment, recursive calls, and dynamic
targets remain unsupported.

Bounded default parameters support literal integer, boolean, and null
initializers, plus a diagnostic fixture form: an immediate, zero-argument
arrow whose only statement throws such a literal. The compiler translates
that form to a pending language throw, not runtime source evaluation.
Argument masks keep omitted and explicitly undefined arguments distinct
from explicit null. All argument expressions run first, then defaults
initialize left to right at callee entry; a thrown default prevents
body entry. Admission validates mask coverage and the ordered initializer
prefix, and snapshots pin both and replay initialized values. A default
may also directly read a helper parameter or the captured cell as it
stands after argument evaluation. All parameters shadow the capture,
but each slot is initialized only at its own turn. A self/forward read
during default initialization therefore produces a catchable
`{kind: 'throw', value: null, error: 'ReferenceError'}` completion even
when the later argument has already been evaluated. This is a stable
error tag, not a general JavaScript Error object or message contract.
Malformed references outside the formal slot list remain admission
failures, not source exceptions. General undefined values, arbitrary
initializer execution, and non-defaulted omissions remain outside
this profile.

The default initializer can also carry a bounded scalar expression tree
(24 nodes, depth six). It supports the common portable eager operators
`+`, `-`, `*`, `%`, `<`, and `===`, plus conditional expressions.
Operators use the existing common semantics, with eager operands
evaluated left to right; a conditional evaluates only its chosen arm.
Admission validates both arms even when one cannot run. Default TDZ
reads still become language throws. Out-of-profile numeric values are
host boundary failures, not catchable exceptions. Calls, assignment,
await, and other effects are not admitted inside these trees.

A final helper formal may collect up to three extra evaluated scalar
arguments in a fresh, dense, read-only frame array. This is a bounded
rest binding, not an exposed general array value. A literal
`undefined` rest operand creates a present, tagged frame entry rather
than null or a hole. Both absent and undefined entries satisfy
`r[i] === undefined`; `i in r` distinguishes them, and real null is
present and does not compare equal to undefined. A raw index read must
be present and a scalar at every static call site. Admission checks
arity, masks, counts, frame scope, and safe index reads before running;
replay reconstructs the array and rejects modified contents.
Undefined caller input/replies, direct reads of undefined or
out-of-range indices, array identity, mutation, and dynamic indexing are outside the profile.

A static helper call may spread a dense authored array literal, under
the fixture's unchanged built-in array iteration semantics. Lowering
replaces it with its ordered elements before applying fixed/default/rest
arity rules. This uses the same plan as spelling out the arguments.
Explicit undefined survives flattening as a present rest entry; caller
pauses and rejections still happen before callee entry. Holes, nested
spreads, computed iterable expressions, and custom iterators are not
modeled; the compiler rejects them and oversized flat argument lists
before producing a plan.

The stepped Function compiler optionally admits
`await Promise.resolve(value)` and `await Promise.reject(value)`
with `{functionPort: true, settledAwait: true}`. The intrinsic is
recognized from syntax, not called in the host. After evaluating the
bounded integer, boolean, or null operand, the machine parks a
serializable `resume-await` reaction on the frame. A separate internal
step delivers its resolution or language throw. Low-level stepping can
observe the two transitions; the ordinary drain runs both without a
caller reply. Replay reconstructs the job and rejects supplied replies
or altered jobs. Separate modeled host pauses keep their existing
explicit replies and occurrence IDs. This fixture has one owned pending
reaction, not a general Promise or microtask scheduler; Promise values,
thenables, constructors, and intrinsic replacement are unsupported.
The older host-pause-only runner rejects this opcode before execution.

The same opt-in recognizes a single fulfillment-only chain
`await Promise.resolve(integer).then(x => x + literal)` (or a rejected
base). The callback is lowered to an addition descriptor, not a callable
host value. The owned `then` reaction applies the existing shared
arithmetic semantics to fulfillment or passes rejection through unchanged;
it then schedules a distinct `resume-await` reaction. Neither job takes
an external reply. Replay recreates both jobs and their values. Captured
callbacks, custom or optional methods, additional callback arguments,
custom callback bodies, and general Promise chains remain unsupported.

One intrinsic chain can also supply both `.then(onFulfilled, onRejected)`
handlers or use `.catch(onRejected)`. A missing fulfillment handler
(`null` or `undefined` in the two-argument form) passes fulfillment
through. The owned reaction chooses exactly one handler; an absent
handler preserves the original settlement. Besides shared integer
addition, the callbacks can return a literal scalar or have one
statement that throws that scalar or the callback parameter. Recovery
fulfills the downstream reaction. Throwing re-rejects it and is
catchable at await, whereas an out-of-profile arithmetic result
terminates outside language catch. Neither case invokes arbitrary
source or introduces an external reply boundary.

Up to four sequential intrinsic attachments are admitted in the same closed
profile. Each `then` or `catch` uses the existing pure recipe and queues
the next owned reaction with its settlement; only the final
`resume-await` resumes the frame. IDs combine the static site, enqueue
step, and phase. Replay reconstructs the identities and rejects edited
phases or caller replies at those edges. The bounded callback `x => Promise.resolve(x + literal)` is lowered to
an owned adoption recipe. After the callback job, separate
`adopt-promise` and `forward-adoption` jobs precede downstream reaction
or await resumption. These use portable data, not host Promise values.
A native microtask separator checks the corresponding gap between
handlers. The equally bounded `x => Promise.reject(x + literal)` follows the
same two extra jobs but forwards a rejected settlement. A comparison
against a direct callback throw checks the three-versus-one native
microtask gap before late recovery. Arbitrary returned promises,
recursive adoption, thenables, and a fifth attachment stay unsupported.

A bounded intrinsic `.finally(() => literal)` preserves the original
settlement; `.finally(() => { throw literal; })` replaces either kind
with rejection. Both are zero-argument recipes. Normal cleanup models
an explicit ordered frontier with a restore-original thunk and
adopt-promise task. Both same-frontier records are consumed in one
step, followed by a separate forwarding step. Replay verifies their
order and admits no host intervention there. This is a closed frontier
model, not a general queue that can interleave arbitrary jobs. A native microtask pulse checks
three turns to the next handler for normal cleanup versus one for a
direct cleanup throw. Language try/finally verifies the same completion
rule without adding Promise chain reactions. Promise-valued callbacks,
custom methods, and general callback bodies remain unsupported.

The fixed aggregate profile lowers
`(await Promise.all([Promise.resolve(a), Promise.reject(b)]))[i]`
for literal index 0 or 1 and either settled intrinsic at either input.
Operands evaluate left to right without suspension. Two owned input
reactions retain input order; the first queued rejection wins. On
fulfillment, the literal projection exposes only the indexed scalar,
not the internal aggregate array. No live promises, generic iterables,
pending inputs, array identity, or escaped array are modeled.

The same fixed settled-input lowering supports `await Promise.race`.
Its first queued input records the winner immediately; the owned
loser job still drains but cannot resettle it. With both inputs already
settled, both jobs were enqueued before await resumes. This is not a
race over delays, external pauses, arbitrary iterables, or live promises.

The fixed `Promise.allSettled` form exposes only a literal projection
`(await Promise.allSettled([...]))[i].status/value/reason`. Both owned
input jobs finish even when both reject; await always fulfills with the
selected scalar. The selected input's statically known settlement must
have the requested field. Absent fields, escaped objects or arrays,
identity, and dynamic index/property access are outside the profile.

The fixed `Promise.any` variant selects the first fulfillment; a
rejection before it does not win. If both input jobs reject, await
throws a portable AggregateError completion (null scalar placeholder,
stable error tag, and both reasons in input order). A binding-free
catch can handle it; the terminal transport result exposes the data
tag and reasons only. Error object identity, reflective access, bound
catch parameters, and live inputs are not modeled.

All four modes use the pure settled-input prefix reducer from the
Modules checkpoint `3aca490`. The default admission retains that
integer-only contract; Function explicitly selects the wider existing
scalar contract. Both use the same transitions and once-only
completion. The Function adapter preserves its existing job shape and
projects only the selected result. Tests compare all ordered prefixes
on the shared corpus and check the broader Function results natively.

One body-level fixture race may expose two pending requests at once:
`await Promise.race([pause('a'), pause('b')])`. Each child has a
distinct reserved reply ID, separate from the parent edge and ordinary
pauses. The first correlated reply becomes the winner and schedules
an owned await-resume reaction. Replay retains the losing request as
detached; its late reply is not needed for progress and cannot settle
a second time or satisfy cleanup's next pause. This does not dispatch
real effects, cancel losing work, or constitute a general live Promise
scheduler. Races inside loops or helpers are not admitted.

An owner-tagged invocation can construct a separate
`startDetachedRaceDrain(plan, terminalState)` diagnostic sink from its
verified terminal checkpoint. It accepts one exact loser delivery for
that owner and returns only an audit receipt. It cannot resume either
the Function or a cleanup pause, and does not mutate their state.
Ownership tags are routing labels, not credentials; the caller must
supply the authenticated checkpoint. Duplicate rejection is local to
a single drain instance and is not a cross-process deduplication or
custody guarantee.

The same bounded two-request edge supports `await Promise.any`.
A rejection journals that child without settling the Function, and the
next edge offers only the still-active child. The first fulfillment
queues internal resumption; total rejection emits AggregateError with
reasons in original operand order, not arrival order. A previously
settled child is not eligible for the detached loser drain.

A pending two-request `Promise.all` can expose a literal scalar slot
from the completed pair. The first fulfillment keeps the other request
active, and projection uses operand order even for reverse replies.
The first rejection resumes abruptly and detaches the unfulfilled
request for the optional terminal diagnostic drain, not cancellation.

Pending `Promise.allSettled` waits for both correlated receipts and
projects only a literal slot's `.status`. Receipt order does not
alter the slot order. Unlike the statically settled form, compile time
cannot know whether `.value` or `.reason` will be present; both are
rejected in this profile rather than coercing absence.

Pending modes likewise share the pure ordered prefix reducer from
Modules checkpoint `30ca42ae`. The opt-in reducer validation accepts
the Function reply domain, while the Function boundary still validates
the actual correlated replies separately. The adapter retains its
own detachment, owner labels, terminal audit, and scalar projections;
the shared reducer does not grant admission, custody, or cancellation.

Pending request aggregates accept one to four literal fixture operands,
using the generalized Modules prefix reducer pinned at `5d585ee1`.
Two-request plan and reply IDs are unchanged; indexed projections must
fall within the requested count. The optional terminal loser diagnostic
still admits only the two-request shape. Multi-loser diagnostics and
custody are not modeled.

A Function body can contain two sequential pending aggregate sites.
The first can feed the second expression. Their reserved reply lanes
are disjoint even when labels and child indices repeat; replay retains
the first group record separately after the second accepts a reply.
There is no simultaneous ownership or loop iteration support, and the
optional terminal loser drain still admits only a single pair.

The overlapping profile recognizes a leading `const a = Promise.race(
[pause(...), pause(...)]), b = Promise.race([...])` in the Function body,
then direct ordered `await a` and `await b`. It exposes four distinct
owner-scoped fixture IDs. A future-group receipt can settle its own
record while the current await keeps its PC and writes unchanged.
Await resumes internally only when the current group has settled.
Arbitrary bindings, reversed await order, helpers, and loops are not
admitted. No real fixture effects, cancellation, or custody are implied.

An early rejection of the future overlap group stays in that group's
record. It does not throw into the current await, change local writes,
or reach catch until the Function actually awaits the rejected group.
The native test attaches an observer to avoid host unhandled-rejection
policy; no such host policy or notification is modeled by this profile.

The opt-in stepped Function also admits one plain object and one
alias in a leading `const a = {field: scalar}, b = a` declaration.
Named reads, writes, and strict equality of those bindings use a
single heap record with stable ID 0. Replay reconstructs the heap from
the plan and replies, and rejects edited object IDs, alias bindings,
or values. Objects cannot escape the frame or enter through runtime
inputs. Accessors, prototype changes, proxies, computed/member methods,
additional allocations, and general heap graphs remain unsupported.

The two-object variant admits `const a = {field: scalar}, b = {field:
scalar, link: a}, c = b`. The two stable IDs remain distinct even
when their scalar fields agree. One fixed backward own reference can
be followed for scalar reads/writes or binding-identity comparison.
The reference itself cannot be reassigned, escape, point to an unseen
object, or form a cycle. Replay reconstructs the edge and both IDs.

A single explicit statement `a.link = b` can close that two-node
graph. The heap stores two numeric edge targets, so JSON checkpoint
serialization never traverses a host cycle. Identity, scalar read,
and scalar write may follow at most two named link hops after
assignment. No other reference assignment is permitted, and the
object itself cannot escape or be imported.

A bounded computed scalar access can use a literal key or a
conditional between two literal keys. The frame captures the
numeric receiver ID, evaluates the selected key, and requires an
configured scalar field name before a write RHS starts. A suspended RHS
retains that exact target across replay. Unknown selected fields are
out-of-profile aborts, not undefined, inherited lookup, or new
property creation. Nested computed access and prototype names are
not admitted.

One bounded delete can remove the configurable own scalar field.
Literal `in` reports its presence without consulting any prototype;
aliases share the absence marker, which is distinct from a field
whose value is null. Direct reads of a deleted field abort outside
the profile rather than returning undefined. Assignment can recreate
the same configured scalar field on the same object ID, by named or
computed access. Absence persists through RHS suspension and rejection;
successful assignment installs the value, including null. Reference
fields cannot be deleted.

A separate bounded heap variant starts from one dense array of one
to three scalar entries and one alias. Literal index reads/writes,
`delete`, own index presence, and `.length` use the same numeric
identity across a pause. Deletion makes a tagged hole without changing
length; writing that slot fills it. Raw reads of a hole, initial holes,
out-of-range indices, methods, prototypes, and array escape are not
admitted.

A literal array length assignment supports lengths zero through three.
Shrinking drops tail slots and regrowth appends holes, never restoring
the deleted scalars. The array ID and aliases do not change. An
out-of-length literal presence check is false; direct reads or index
writes outside the current length remain unsupported. Dynamic length
coercion and generalized sparse methods are outside this profile.

Length assignment can also use a bounded numeric expression, including
a fixture pause result and decimal numeric literals. A negative,
noninteger, or out-of-uint32 number produces a catchable tagged
RangeError before any length or slot mutation. A valid ECMAScript
length above the profile cap is instead an out-of-profile abort.
The accepted primitive domain also converts true to one and false or
null to zero. Assignment expressions still return the original RHS.
A string RHS can be empty or canonical unsigned ASCII decimal (zero
or at most ten digits without leading zeros). Conversion preserves
the string as the assignment result. In this admitted grammar,
an out-of-uint32 result is a RangeError, but a valid value above
the fixture cap is a profile abort. Whitespace, signs, prefixes,
noncanonical digits, undefined, objects, and string ingress are not
admitted; this is not full StringNumericLiteral conformance.

The opt-in stepped fixture `await pauseBoolean('label')` advertises
`replyFormat: 'portable-boolean-reply/1'`. The matching reply is a
plain data record with that `format`, `kind: 'resolve'`, the exact
step, and a raw Boolean `value`. It is copied and frozen at admission,
then replayed without number/string coercion. Wrong formats, legacy
integer-shaped replies, accessor/proxy inputs, and typed replies to
ordinary pauses are rejected. This is the local controlled step
boundary; no RPC reader or typed rejection was added.

`await pauseScalar('label')` uses a distinct
`portable-scalar-reply/1` reply format. The same exact plain-data
envelope adds a `type` discriminator: `null`, `boolean`, or `string`
(with the canonical length-string bounds). A null payload is an
accepted value, not an unanswered request. Its raw value is retained
in the frozen reply journal and in the assignment result. Numeric
legacy and Boolean-only reply formats are unchanged. No transport
reader change is included here.

Function plans admit `??` with an explicit forward short-circuit
edge. Only nullish input evaluates the RHS; false, zero, and empty
string are preserved. Both admitted arms are checked before execution,
and reachable pauses are reconstructed on replay. Unparenthesized
mixing with `&&` or `||` is rejected.

The stepped fixture also supports one static own optional access on
an internal plain heap object or a null receiver. Missing fields and
null receivers produce an internal serializable undefined marker;
an existing null field stays null. Strict comparison to undefined
and coalescing can observe that difference, and replay rejects
substitution. The marker cannot become an external result or a
general cell/heap value. One computed optional form selects between
two static own names with an ordinary scalar condition. The receiver
is captured before evaluating the condition, which can suspend. A
null receiver bypasses that entire key region and its fixture request.
Nested computed keys, longer chains, prototype lookup, accessors,
and loop combinations remain unsupported.

For two static own accesses, `a?.b.c` skips the continuation when
the original receiver is null. `(a?.b).c` crosses the chain
boundary and throws a tagged TypeError in that case. On a present
object, a missing or null `b` likewise throws at nonoptional
`.c`; an actual internal reference can be followed. Computed
nested chains, primitive boxing, longer chains, and arbitrary
TypeError object reflection are outside the profile.

In the reverse direction, a narrow loop-local `try` may hold a pending
return or throw of a scalar literal or captured cell. A cleanup can
pause, then finish with one unlabeled break or continue to replace
that pending completion. Admission pins the cleanup jump to the
lexically owning loop; replay pins the original abrupt kind/value.
Arbitrary protected control flow and labeled jumps from cleanup
remain outside this form.

A bounded escaped-closure form recognizes a two-level arrow factory
`x => async v => { x = x + v + await pause('label'); return x; }`,
two instances and one alias to the first, and up to three direct awaited
scalar calls. The factory's only behavior is creating an isolated
captured cell and closure record. A call retains closure, environment,
cell ID, and the computed left operand across its pause; only a
successful reply updates that captured cell. The alias shares identity
and mutation, while the second allocation is independent. General
closure source bodies, arbitrary captures/escape/recursion, and host
callable values are not modeled.

A second bounded closure form recognizes an empty local collection and
exactly `for (let i = 0; i < 2; i++)` appending the same restricted
async closure body with `i` as its capture. Each iteration allocates an
independent environment and copies the current numeric binding; invocation
is delayed until after the loop, by literal slot index. A native var
control differs, but var lowering, arbitrary loop bounds, and general
function-valued arrays are unsupported.

The stepped fixture admits one-argument direct optional calls in an
await expression. A known closure ID is saved before argument
evaluation and reused for the call. A null callee skips the argument
entirely, then the enclosing await resumes internally with undefined.
A known noncallable scalar still evaluates the argument before
raising a catchable TypeError. Methods, `this`, spread, and arbitrary
callable expressions remain unsupported.

One bounded own method form is a data field initialized to
`async function(v) { return this.scalar + v; }` on an internal object.
The direct member call captures the method and receiver ID before
evaluating its argument. A separately extracted lexical alias keeps
the method identity but not the receiver; its strict-mode call
produces a tagged TypeError after argument evaluation. The method
reads the receiver field after the argument finishes, and await
resumes via an owned reaction. General method bodies, computed
members, prototype lookup, and callable escapes are outside scope.

A bounded nested block may shadow the entry cell with one initialized
`let` or `const` declaration. The lexical record exists before the
declaration as uninitialized, distinct from initialized null. A read
there raises a tagged ReferenceError; a write to initialized const
evaluates its RHS before a tagged TypeError. A pause preserves the
lexical record and outer cell independently. The authored Node control
checks the const case because Bun's transpiler rejects that source
statically. General block nesting, declarations, and cross-profile
combinations remain out of scope.

A bounded object destructuring assignment statement may read two
distinct static own names into the entry cell, each with a default.
The property reads and assignments occur left to right. A missing
field's internal undefined marker evaluates its default (which may
pause), while an own null value skips it. A default can change the
object before the next read. Computed property keys, accessors, inherited fields, and an escaping
assignment expression are not admitted.

The bounded rest target `let r; ({ name: cell = fallback, ...r } = a)`
copies remaining enumerable own fields after explicit reads/defaults.
A copied scalar is independent of later source writes; a copied internal
reference keeps its target ID. Literal presence, scalar read, and
reference-identity checks are supported on the rest record. No symbols,
prototype lookups, generic mutability, or object escape are modeled.

The bounded array destructuring form uses an internal array iterator
cursor, not property enumeration. Elisions advance it; holes and
completion supply undefined, but present null bypasses a default.
A paused default retains the array ID and cursor, and later advance
reads the then-current slot, including a preceding alias write.
A final bounded rest target `...r` drains the live remaining array
slots, turning source holes into present undefined records rather
than holes on the new array. Literal presence, length, scalar reads
of defined slots, and comparison to undefined are supported.
Arbitrary iterables and IteratorClose callbacks are not modeled.

A separate authored iterator grammar recognizes an own
`[Symbol.iterator]() { return this; }`, a finite counter-based
`next` returning a fixed scalar or undefined, and a `return` whose
only observation is a literal scalar followed by an empty record or
literal throw. The compiler lowers the methods into inert descriptors;
no user callback executes. Early destructuring calls the modeled return,
but an exhausted iterator does not. If a paused default rejects,
IteratorClose preserves that original throw even if return throws.
Generic protocol objects and arbitrary method bodies remain unsupported.

The same authored iterator can drive one bounded `for (const v of
iter)`. The body may observe the current value and suspend with
an existing fixture pause. A terminal unlabeled break closes early;
continue repeats without closing; exhaustion exits without a close.
A body throw preserves its original value even when the close recipe
throws. The iterator cursor, done/closed state, and repeated pause
occurrences are replayed. General loop bindings, labels, and async
iterator protocol are not modeled.

The separate `portable-generator/1` profile recognizes an exported
`function* run(cell)` with bounded yield statements, optional
assignment of a resumed scalar, a scalar return, and one fixed
finally observation. Each `portable-generator-control/1` request
carries the exact owned step and a scalar `next` or `return` value.
Calling return after suspension executes finally; returning before
entry does not. Terminal next returns a tagged undefined result and
does not advance state. Arbitrary callbacks remain unsupported. A
cleanup may yield once before its observation; the frame retains
the pending return or throw. A resumed next completes cleanup and
restores that completion. A new return or throw injected at the
cleanup yield instead overrides it and skips the remaining cleanup. An owned `throw`
request injects a scalar: before entry it escapes without finally;
at a yield it enters the bounded catch if present. The catch can
yield and resume with its own bound error. An uncaught injection
runs finally and escapes as a tagged throw result rather than a
host exception.

A bounded `yield* inner(scalar)` may delegate to one recognized local
generator declaration. The outer frame explicitly owns the delegate
state and forwards next/return to it. A normal delegate result becomes
the yield-star expression result; a forced delegate return that
finishes also returns from the outer generator. If the delegate's
finally yields, a forced return can instead suspend, and a subsequent
next can continue the outer body. Native controls cover each path
and cleanup order. An injected throw forwards to the known delegate:
its catch may yield, and a throw escaping the delegate flows through
outer catch/finally after inner cleanup. Missing iterator methods,
foreign iterators, recursive delegation, and dynamic method dispatch
are outside the profile.

The standalone `portable-async-generator/1` profile recognizes an
actual bounded async generator with one fixture await, one or two
scalar yields, scalar return, and a fixed finally observation. Its
owned event interface separates next enqueue, fixture resolution,
and scheduler ticks; up to two requests can be outstanding. A
competing next cannot settle before the active request. Internal
resume, yield reaction, and next settlement are distinct replayable
jobs. This is a clockless fixture scheduler, not general Promise
microtasks. Fixture rejection runs finally and settles the active
request abruptly; a later next sees the completed generator. A
numeric return request can queue behind an active next and closes a
yielding generator only after the earlier settlement. Unstarted
return skips cleanup. A bounded source catch may yield its bound
error and consume the next argument. A fixture rejection enters it
for the original next request; a separately queued throw enters it
only after the earlier next settles. Async delegation and arbitrary
await expressions are not included.
