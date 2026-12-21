# Certificate for one owned awaited continuation and caller write

`verifyAsyncOwnedCertificate(source, envelope, identifiers, proof)` checks
the selected direct-owned numeric closure, its actual factory delta, and
the caller's write instruction in the existing linked namespace graph.
The proof binds capture/formal/reply names, source binding spans and actual
descriptor operand paths, the single static suspension and matching resume
location, and the caller's own result cell. Its post-resume term is checked
by induction under the newly initialized reply scope. Proof construction is
optional; the verifier does not call the proposal builder or regenerate a
row witness. Program, runtime, and transport are unchanged.

## Conditional preservation of a single activation

Assume faithful JavaScript AST, selected target, and runtime-rule
projections; admitted module/link/caller context; and a related initial
valuation of the seeded capture and actual argument in the bounded Number
domain. Assume the fixture scheduler matches the same **already owned**
active closure and its unique continuation location to an authorized
completion on both sides. This is a premise, not something the certificate
grants. The direct linked runtime uses the active module, closure and
occurrence to resolve the site's implicit location; it does not read a
caller-provided site for this profile.

1. **Open.** The source opens its sole fixed fixture await with a fresh,
   not-yet-initialized reply binding, and the target opens the only admitted
   direct suspension at its matched owner and location. Neither evaluates
   the continuation nor writes the captured or caller cell.
2. **Fulfilled resume.** The matching active continuation initializes its
   own reply slot. For every admitted scalar Number reply, structural
   induction gives the same continuation value: formal/reply reads use
   related lexical slots; exact decimal immediates agree; addition and
   comparison evaluate corresponding operands left-to-right; the Boolean
   guard selects the same single arm. The dormant arm is statically
   proved, never evaluated by this step. At most 15 expression nodes
   contribute at most 9999 per numeric leaf, plus one capture addend;
   this is within the safe-integer range. The checked expression cannot
   alter the capture as a side effect. Source compound assignment and
   target update use the same saved capture and equal Number addend.
3. **Fulfilled caller.** Return supplies that resulting Number. Only the
   later awaiting caller continuation writes it into the declared local
   result cell; the observations before and after therefore see the
   initial and updated values respectively. This is the selected module
   cell, not a claim about unrelated publishing contexts.
4. **Rejected resume.** Under the modeled owned fixture rejection rule,
   neither side binds a fulfilled reply, evaluates either branch nor
   writes either cell. The waiting caller rejects rather than publishing
   a result. Arbitrary host rejection values or exception identity are not
   part of the claim.

The certificate separates static owner and slot correspondence from
dynamic live ownership, occurrence checks, deliveries and scheduling.
It reads no callbacks, is not a receipt or permission, and is never used
to resume execution. It does not prove runtime implementation,
whole-module admission, general JavaScript or Promise semantics, external
effects, durable execution, or correspondence of unrelated modules. The
written lemma is not machine checked. Native controls and the actual linked
stepper separately check both branch paths, rejection, field and caller
write phases, and rejection of non-owned receipts. A dormant-arm mutant has
the same result for one valid delivery, but the unchanged certificate fails
because it requires preservation for every admitted scalar.
