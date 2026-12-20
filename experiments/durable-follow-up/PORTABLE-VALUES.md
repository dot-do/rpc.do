# Portable values profile, wave 1

`portable-values/3` is an experimental pure profile. The established
TypeScript parser reads one ESM function; the compiler never evaluates source.
All bounded JSON IR nodes are validated before interpretation. The input to
the interpreter is a JSON data object, not an arbitrary live JS object.
There are no host calls, transport changes, or capabilities. Calls to bounded internal closures are supported.

Accepted: primitive literals (bounded positive decimal spelling, strings,
booleans and null); binary primitive arithmetic including remainder,
comparison and strict equality; left-to-right evaluation, operand-preserving
short circuit including nullish fallback; block scoped initialized let/const,
assignment, lexical shadowing/TDZ; if/else, return, explicit primitive
throw/try/catch. Numeric runtime results may include NaN, infinity or negative
zero: no JSON encoding of those results is promised. The global undefined binding is available unless shadowed. Runtime unresolved/TDZ
and const-write faults are catchable as opaque, truthy, identity-bearing
values; if uncaught, they become diagnostic completion tags. Validation
and execution limits are not catchable by source programs.

Unsupported: arrays, exotic objects and object-to-primitive coercions; Error properties, construction, coercion or reflection; general Function objects, dynamic this, generators, loops, unary opcodes, finally, destructuring,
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
