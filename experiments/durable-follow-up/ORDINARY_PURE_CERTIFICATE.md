# Translation certificate for one bounded pure callable

`verifyOrdinaryPureCertificate(source, envelope, {module, binding}, proof)`
checks one actual `eval-default-callable` instruction, not a reconstructed
debug expression. It uses independently checked source and target grammar
projections. The proof is a tree of named rules, source span, target operand
path, immediate and ordered premises. Each child supplies a derivation at
the actual next operand position. The verifier neither invokes the compiler
to validate the target nor regenerates an expected proof. The proof producer
is merely a convenience. This optional artifact check is not an authority
credential and changes neither a Program nor a wire format.

## Judgment and soundness lemma

Write `S ⊢ e ⇝ T ⊢ t : τ` when the checker closes the corresponding proof
term. Here `S` maps the formal and any initialized lexical const to distinct
source bindings; `T` maps them to formal slot 0 and the named initialized
target local. Agreement of valuations means that corresponding slots hold
the same JavaScript Number by SameValue, with either sign of zero permitted.
Boolean results compare by equality. The claim is restricted to the
ordinary, uncaptured one-argument mode; the initial formal is a Number
integer 0 through 3, including negative zero as the existing runtime admits
it. An extended local valuation is the actual initializer result, not an
arbitrary unbounded separately supplied Number.

For any such formal valuation, if both grammar projections are faithful and
the source and target step rules below hold, accepted source and target
produce the same Number by SameValue. When evaluating an expression in any
reachable related local valuation, sub-derivations produce equal typed
values. The evaluation order visits corresponding binary operands in
left-to-right order and visits only the corresponding selected conditional
arm. “Visit” is a relation on rule/operand positions; internal runtime
diagnostic events need not match native JavaScript.

| Rule | Source premise | Target premise | Preservation argument |
|---|---|---|---|
| literal | source decimal 0–9999 parses as a Number | number immediate | SameValue of exact values; never conflate +0 and -0 |
| formal | syntactic name resolves to the sole formal | argument slot 0 | Related input valuation |
| read-const | syntactic name resolves in the initialized scope | local named slot | Related extended valuation, not a fallback to the formal |
| add-ltr | evaluate left, then right, then Number + | add with those exact positions | Induction gives matching operands; same Number operation |
| less-ltr | evaluate left, then right, then Number < | less with those exact positions | Induction gives matching operands and equal Boolean |
| select-lazy | evaluate guard, then only the selected expression | choose with guard/true/false in that order | Equal Boolean selects the same arm, whose typed premise holds; the other arm is checked, not executed |
| bind-const | initializer cannot read the const; return expression can | let evaluates initializer before installing its local | Induct on initializer under formal-only valuations; extend both with the same Number; induct on return expression in extended scope |

The numeric guard in the implementation's `addOrdinaryNumbers` cannot
fail for this grammar and input range: at most 20 source nodes include all
literal and parameter occurrences, each of magnitude at most 9999. Bounds
are additive across the initializer and return, except that references can
reuse the initializer value. A conservative bound is
`20 × 20 × 9999 = 3,999,600`: each local reference can contribute at most
`20 × 9999`. This is below the safe-integer limit; no wrapping, Infinity,
NaN, or non-number coercion is involved. Negative zero is still covered by
using identical Number primitives on both sides. The proof is induction on
terms and applies to all admitted valuations, not to an enumerated test
matrix. Reordering even a commutative addition is not an accepted rule;
optimization would need another relation.

## Trusted boundary and evidence

The lemma assumes TypeScript's parser faithfully identifies this small
JavaScript grammar, that the projection selects the actual current
definition/instruction and emits faithful source and target positions, and
that the existing bounded runtime honors the target semantics listed above.
The checker does not establish those assumptions, surrounding module
link/admission, caller argument admission, effects outside the callable,
source provenance, or implementation security. Apply only to the exact
current source and inert emitting artifact. This is artifact translation
validation plus a written soundness argument, not a mechanically checked
theorem. The legacy row witness (including abrupt forms) is unchanged.

Tests compare the exact emitted tree with vetted native controls on both
arms and check stale proof terms, lexical-binding mistakes, reordered
operands and swapped arms, an altered literal including target negative
zero, proof data accessors, and rejected abrupt grammar. These are sanity
and negative controls, not the proof.

## Protected throw and replacement return

The separate `portable-ordinary-abrupt-certificate/1` seals an already
admitted body `const x = E; try { throw L } finally { return R }`.
Its two control rules check that the protected operand is the actual
`throw-number` instruction with an inductively checked numeric payload,
and that the cleanup return statement (including its keyword) corresponds
to the cleanup operand of `finally-return` and has a numeric proof. The
const initialization, protected throw, pending entering finally, cleanup
return, and public return transitions retain that order. The result
exposes separate checked operand paths for the pending throw and selected
return, not a single expression standing in for both. These paths are
symbolic pointers into inert IR, not reported actual runtime values.

**Extension of the lemma.** Under the same related valuations, modeled
fresh const initialization happens first and both sides get the same
initialized local. By the expression induction the left/protected
expression evaluates in matching order to equal Number `p`. Assuming
the source and target throw rules and journal surfaces are faithful, the
pending completion is `Throw(p)` on both sides before either enters the
cleanup. Only then does the cleanup evaluate; its guard is ordered before
the selected arm, and the dormant arm produces no effects. Its inductive
proof gives equal Number `q`. Each completion algebra replaces the pending
`Throw(p)` with `Return(q)`; the observable public outcome is `q`,
but equivalence also requires the earlier protected payload and evaluation
order. Equal answers with distinct pending throws therefore do not prove
interchangeability. The existing safe numeric bound also covers the
protected and cleanup expressions because all their nodes share the same
source grammar budget. These are modeled internal diagnostics, not a
claim that native external code can observe a throw overridden by finally;
native controls confirm the public result while target event tests check
the separate protected evidence. No arbitrary host effects, catch, normal
cleanup, loops, nested handlers, async work, optimization, or machine
checked runtime proof is covered.
