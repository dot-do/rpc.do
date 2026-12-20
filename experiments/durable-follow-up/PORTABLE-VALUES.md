# Portable values profile, wave 1

`portable-values/1` is an experimental pure profile. The established
TypeScript parser reads one ESM function; the compiler never evaluates source.
All bounded JSON IR nodes are validated before interpretation. The input to
the interpreter is a JSON data object, not an arbitrary live JS object.
There are no calls, callbacks, transport changes, or host capabilities.

Accepted: primitive literals (bounded positive decimal spelling, strings,
booleans and null); binary primitive arithmetic including remainder,
comparison and strict equality; left-to-right evaluation, operand-preserving
short circuit including nullish fallback; block scoped initialized let/const,
assignment, lexical shadowing/TDZ; if/else, return, explicit primitive
throw/try/catch. Numeric runtime results may include NaN, infinity or negative
zero: no JSON encoding of those results is promised. Runtime unresolved/TDZ
and const-write faults are returned as diagnostic completion tags. Catching
those faults as first-class ECMAScript Error objects is unsupported (explicit
primitive throws are the only modeled catchable completions).

Unsupported: arrays/objects and their coercions; JS Error objects; functions
as values, invocation, closure, loops, unary opcodes, finally, destructuring,
modules beyond the wrapper, async, primitive literal forms outside this
profile, and host access. This is bounded conformance evidence; no ECMA-262
proof, full JS implementation, or Cap'n Web integration claim. A preservation
lemma would pair each accepted AST with a JSON IR and compare completion plus
lexical cells inductively, with pure built-in primitive coercions and a
restricted policy for abrupt completions explicit in the statement.

Run: `bun test experiments/durable-follow-up/portable-values.test.mjs` with
the RPC project's existing dependencies.
