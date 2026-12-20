# Portable values profile, wave 1

`portable-values/5` is an experimental pure profile. The established
TypeScript parser reads one ESM function; the compiler never evaluates source.
All bounded JSON IR nodes are validated before interpretation. The input to
the interpreter is a JSON data object, not an arbitrary live JS object.
There are no host calls, transport changes, or capabilities. Calls to bounded internal closures are supported.

Accepted: primitive literals (bounded positive decimal spelling, strings,
booleans and null); binary primitive arithmetic including remainder,
comparison and strict equality; left-to-right evaluation, operand-preserving
short circuit including nullish fallback; block scoped initialized let/const,
assignment, lexical shadowing/TDZ; if/else, return, explicit primitive
throw/try/catch/finally, including omitted catch bindings. Numeric runtime results may include NaN, infinity or negative
zero: no JSON encoding of those results is promised. The global undefined binding is available unless shadowed. Runtime unresolved/TDZ
and const-write faults are catchable as opaque, truthy, identity-bearing
values; if uncaught, they become diagnostic completion tags. Validation
and execution limits are not catchable by source programs.

Unsupported: sparse arrays, exotic objects and object-to-primitive coercions; Error properties, construction, coercion or reflection; general Function objects, dynamic this, generators, for/do loops, unary opcodes, destructuring,
modules beyond the wrapper, async, primitive literal forms outside this
profile, and host access. This is bounded conformance evidence; no ECMA-262
proof, full JS implementation, or Cap'n Web integration claim. A preservation
lemma would pair each accepted AST with a JSON IR and compare completion plus
lexical cells inductively, with pure built-in primitive coercions and a
restricted policy for abrupt completions explicit in the statement.

Run: `bun test experiments/durable-follow-up/portable-values.test.mjs` with
the RPC project's existing dependencies.

## Closure extension and preservation target

Block-bodied synchronous arrows have up to two plain positional parameters
and at most two argument expressions per call. Arrows capture the defining
lexical environment's cell references, not a copied mapping of cell values.
Calls evaluate the callee and arguments left-to-right, allocate a new
parameter frame on that captured environment, and intercept only return
completions. Explicit throws cross the call boundary. Object coercion of a
closure and crossing the Program result boundary with a closure fail closed.
A per-run 2,048-step cap, 32 active frame cap and 4,096-character result for
concatenation are explicit limits rather than ECMAScript outcomes.

For a future machine-checked lemma, relate source/reference and target
environments by a bijection of binding-cell locations preserving
initialization, mutation, and aliases. Relate closure values by translated
bodies plus captured related environments; creating a closure allocates an
identity but not new captured cells, and calling extends the captured
environment with fresh parameter cells. Induct over finite evaluation
derivations, treating a budget or frame limit as an explicit execution
boundary. This wave checks examples, not termination or full preservation.

## Bounded ordinary objects

Ordinary data-property object literals (identifier, quoted or computed keys),
named/computed reads and assignments, mutable aliasing, reference identity and
missing-property undefined are covered. Receiver/key/value expressions run
in source order, once each. Values are allocated fresh; aliases carry the
same identity, including through cells and function parameters. Primitive
computed keys use ECMAScript String conversion, including -0 to "0", with a
128-character cap. Object-to-primitive conversion and prototype-derived
names are outside this profile. No proxy/descriptor hooks, accessors, spreads,
primitive boxing, getters/setters, enumeration, delete, symbols, or prototype
mutation. Objects are not serialized as results. Each object has at most 16
properties, enforced on both literals and growth. Language null/undefined
property faults are catchable; profile and resource failures are not.

Extend the preservation relation with a heap-location bijection where every
modeled own data property has the same primitive value or related object/
closure location. Reading through an alias observes the same heap entry;
writing updates one object location without changing the bijection. Show
the receiver, key and RHS evaluation sequence before the corresponding
heap read/write. Excluded keys and unsupported object semantics do not
establish a preservation claim. Only controlled tests, no machine proof.

## Dense arrays and while loops

The array profile covers dense literals, length reads, index reads, ordinary
overwrite, and append at the current length. Explicit undefined occupies an
index; elisions and sparse writes are rejected, not treated as undefined.
Array lengths are capped at 16. Direct length writes, non-index properties,
array methods, iterator/spread, and sparse/exotic descriptor semantics are
outside scope. Instance identity and mutability use the same heap relation
as objects. Index coercion uses primitive-to-string followed by canonical
index validation (including numeric -0 mapped to "0").

While bodies are blocks and allocate fresh lexical cells each iteration.
Unlabeled break and continue resolve to the innermost loop, cannot escape a
function, and cannot be caught as exceptions. Returning or throwing crosses
loop boundaries unchanged. Every condition evaluation consumes budget even
for empty bodies; budget exhaustion is not a catchable language exception.
Authored static native cases check the dense scope; no arbitrary source
evaluation or sparse parity claim. The preservation argument adds induction
on finite loop iterations and the associated abrupt completion kinds.

## Finally and optional catch bindings

Try execution produces a normal or pending language completion. A catch
clause handles a throw only, introducing a lexical binding only when one
was declared. A normal finally leaves the pending completion unchanged;
an abrupt finally replaces it. A previously evaluated return expression
is not recomputed after cleanup: a captured primitive stays fixed, while
mutating a returned object's identity remains observable. Break/continue
remain scoped to the nearest loop even across nested try/cleanup. A
resource/validation abort stops the machine without running further source
cleanup and cannot be masked by source catch or finally.

The preservation step relates pending completion kind and value, and
compares the state and completion after cleanup. The tests use authored
native counterparts and verify normal cleanup, abrupt overrides, optional
bindings, and limits. There is no proof claim.

## Composable bounded Function port

The opt-in `lowerValues(source, {functionPort: true})` entry emits the
`portable-values-function/1` profile. An entry takes exactly one plain
scalar parameter. `runValuesFunction(plan, scalar)` yields a completion
record under `result` separately from the ordered `observations` list.
`observe(expr)` is a reserved statement-only intrinsic, not a first-class
host reference. It buffers at most 32 scalar values in memory; parsing,
lowering, admission, and interpretation dispatch no external I/O. Input,
observations and explicit returned or thrown values use the bounded JSON
scalar profile. Opaque objects, undefined and nonfinite numeric payloads
cannot silently cross this port. Runtime fault completions remain
diagnostic tags, not ordinary successful results.

The synchronous no-argument Values profile and `runValues(plan)` remain
unchanged. This seam accepts a scalar from a caller's module runner; it does
not itself link a module, run an async task, or add external authority.
