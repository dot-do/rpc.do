# From a business requirement to a durable RPC program

**rpc.do/programs · 0.1.0 · Design proposal · 19 December 2026**

An author should be able to describe a capability once, discover where it already exists, and run it against the graph. A call that needs a year to finish should survive the client, the deployment and the model that started it.

The proposal makes the **Program a versioned Digital Object**. A compiler turns a supported TypeScript function into a portable plan. The caller can inspect that plan, send it to an RPC target, or use it to find a compatible capability. A separate **Action** records each execution. The graph connects the original requirement to the definition, the chosen provider, the run and its evidence.

This is a proposed extension to [rpc.do](../README.md). All example APIs and identifiers below are illustrative. The [offline observations](#what-the-experiments-established) distinguish the tested pieces from the proposed contract.

## One sentence from a founder

```ts
Startup({
  vision: 'Help sales teams remember when a buyer asked them to come back.'
})
```

Startup Builder can propose a Product, its audience, and a measurable requirement. The Product inherits the Startup's audience and problem unless it specializes them. A team can also add this capability to an existing Product.

> When a buyer asks us to reconnect on a particular day, open one review task on that day if the opportunity is still open and contact is permitted. An uncertain request goes to a reviewer. A task never sends a message.

The last sentence is a constraint of this example. Another business might authorize delivery as a separate Verb. Business-as-Code records the trigger, responsible role, applicable policy, expected outcome and acceptance check. An editor can inspect those terms before choosing an implementation.

### Discovery across G3, G4 and G5

Start with the Requirement. Follow permitted relationships to candidate Programs, capabilities, services and existing work. An incoming relationship can identify a candidate even if it has no document. A useful answer might be a reference, a binding to an offer, or a pending Action that can already do the work.

| Stage | What the graph can find | What an authorized miss can create |
| --- | --- | --- |
| G3 · reusable definition | A date extractor, a durable wait and a review task capability that together pass the requirement | Compose those definitions into a versioned Program. Propose a missing Function and its checks only if necessary. |
| G4 · branded business and offer | An existing sales product that provides this capability under acceptable terms | Bind the Program to the business's own offer, or propose an offer for the authorized owner to adopt. |
| G5 · tenant operation | The private follow-up for this tenant, opportunity and buyer request, even if it is waiting | Under the tenant's authority, start one Action for a real request. Create the review task only when its conditions hold. |

These stages distinguish the reusable definition, the commercial offering and a particular customer’s work. Shared infrastructure can serve all three stages. A business plan alone supplies no evidence of a customer, an order or a tenant instruction.

**DISC-1 · Suitability and identity.** Search by the required outcome, inputs, authority, cost and evidence. A model can rank candidates. Verify compatibility against the requester's pinned criteria before reuse. Record why a candidate was selected or deferred. Two programs can satisfy the same requirement and remain distinct. A reminder that sends an email fails the example even if its name matches perfectly.

**DISC-2 · Atomic creation.** Once the correct stage, owner and identity rule are known, use `findOrCreate()` at that boundary. One exact match returns `found`, a confirmed absence with permission to create can return `created`, and ambiguous identity returns `held` for resolution. Concurrent requests for the same key converge. An unavailable index, restricted result or incomplete search leaves discovery unresolved. Preserve unmet requirements and revisit them as new candidates appear. A read alone cannot mint a binding.

**DISC-3 · Composition.** Apply the same discovery procedure to missing dependencies. Detect cycles, limit depth and breadth, and charge all descendants against the enclosing budget. Reuse can satisfy several requirements. Preserve a separate link from each requirement to the selected revision. A public G3 definition can serve two competing G4 offers without revealing either one's G5 activity.

## From an arbitrary AI question to a Function

An author could start with a single question.

```ts
const { decision, day, evidence } =
  ai`When did the buyer ask us to reconnect in ${note}?`
```

An unnamed question can run once. Naming the operation, for example `ai.reconnectRequest({ note })`, gives discovery a candidate to search for and an author a definition to refine. A missing definition can start privately with examples and a proposed result schema. Promotion to a reusable definition requires the appropriate owner's decision. Private examples stay in their original scope.

For this business the result distinguishes `dated`, `declined` and `uncertain`. A dated answer needs a supported date and a reference to the buyer's words. “Maybe next budget cycle” supplies no day. A deterministic parser, a model, an agent or a human can supply the decision where the contract permits it. Preserve the implementation revision, input revision, evidence, uncertainty, cost and latency when available. Record missing evidence explicitly.

An inferred schema can guide an exploratory answer. A declared contract governs a known decision even when the caller selects one field. Generated Nouns, properties, relationships and Verbs remain inspectable, versioned graph definitions.

## The program an author could read

```ts
const followUp = rpc.program(async ($, request) => {
  const answer = await $.ai.reconnectRequest({ note: request.note })
  if (answer.decision === 'declined') return { state: 'closed' }
  if (answer.decision !== 'dated') return $.review.ambiguous(request.id)

  await $.until(answer.day, request.timeZone)
  const opportunity = await $.opportunities.current(request.opportunityId)
  if (opportunity.closed || !opportunity.contactAllowed) {
    return { state: 'suppressed' }
  }
  return $.tasks.findOrCreate(
    { kind: 'reconnect', opportunity: request.opportunityId, request: request.id },
    { evidence: answer.evidence, assignee: opportunity.owner },
    { ifCurrent: opportunity.revision, requirePolicy: 'contactAllowed' },
  )
})
```

The operating context supplies the tenant, grant and business calendar. `current` explicitly requests a fresh observation after the wait. The fixture has one writer for the opportunity, contact policy and tasks. It checks the revision, eligibility and current policy in the same transaction that admits the task. On a conflict the program repeats the eligibility check with fresh data and preserves the original date decision. Separate owners need equivalent coordination to promise this guarantee. The current read must return a definitive policy answer or suspend the attempt. Missing authority also suspends the attempt.

The RPC client can submit the whole program in one call and receive an Action reference. A worker may complete it immediately or checkpoint and release every live connection. A second client with authority can follow the same Action.

## What crosses the RPC boundary

**PLAN-1 · Capture the graph.** A proxy can collect paths through unresolved values. A dependency can refer to a prior result by stable Action key and field path. Within a plan it can refer to a local step. A session's import slot expires with the session.

```ts
const { title, slug, content } = startup.blog.posts[3]
const card = await Promise.all([title, slug])
```

The two consumed paths share a prefix. Resolve the selected post against a pinned ordering and save its identity. A later reorder must leave the reference intact. A title and slug may already be available on a relationship. Render the card from that evidence. Opening `content` later can trigger the authorized generation of one article. An inspection, a retry or an unused binding should add no model work.

The same rule applies through a collection. For `products.map(p => p.competitors.map(c => c.website.technologies))`, combine compatible website reads across products while preserving result order and multiplicity. Resolve existing facts first. Derive, observe or generate only the missing dependencies permitted by the schema. A page can be rendered from links before the graph stores a document. A materialized document keeps the same identity and source revisions.

**PLAN-2 · Compile control flow.** JavaScript observes a proxy as truthy. A `get` trap sees the path and cannot see the untaken arm of an ordinary `if`. A compiler can read the syntax before execution and emit both arms as instructions. The target evaluates the condition once and executes only the selected arm. Apply the same rule to short-circuit expressions. An unknown judgment takes an explicit uncertainty path. Preserve order, exceptions and data dependencies. Parallelize only independent work.

For example, the decision above could lower to the following fragment. The branch targets denote deferred blocks. Evaluating every argument to a remote `choose` call before making the choice would run the wrong effects.

```json
{
  "input": "answer.decision",
  "cases": {
    "declined": "close",
    "dated": "waitForDay"
  },
  "otherwise": "reviewAmbiguity"
}
```

**PLAN-3 · Make a portable artifact.** Keep the Program identity, immutable revision, plan format and version, exact artifact bytes, compiler revision, typed inputs and outputs, declared effects, stable step labels, source locations and dependency pins. Encode captures as approved values or scoped references. Resolve credentials at execution time. Never persist live closures, bearer tokens or RPC stubs as the continuation.

An initial instruction set could include value operations, paths, calls, branch, map, loop, join, return, timer and event wait. Data-dependent loops with mutable state allow programs whose length is unknown at submission. Turing completeness is a goal for the language under idealized unbounded resources. Every live execution has finite limits.

**PLAN-4 · Negotiate explicitly.** Keep ordinary RPC calls and existing Cap'n Web batches available. A target can advertise a versioned `run(plan, key)` capability over the existing transport. A future batch extension could carry the same instructions. Validate the complete program, supported instructions, declared capabilities and inputs before dispatch. Reject unsupported semantics before effects. The caller can choose another compatible runtime. No silent local execution or speculative dispatch of unchosen branches.

Three operations should have distinct promises to the caller.

| Operation | What it can do |
| --- | --- |
| Plan | Explain selected paths, alternatives, dependencies and cost bounds using supplied inputs and permitted catalogs. Mark unresolved costs and decisions. No business effects. |
| Execute or resume | Admit work under current authority, persist decisions and perform permitted effects. Return an Action reference and its known state. |
| Replay | Reconstruct the recorded outcome up to a chosen position with no live provider calls, new judgments or business writes. Report missing evidence. |

## How a run survives a year

**Synthetic fixture · follow-up@1.** On 19 December 2026 a buyer writes, “We're frozen through 2027. Please pick this up on 17 January 2028.” The tenant schedules reviews at 09:00 UTC. Opportunity O7 is open. The delivery of buyer request R4 is retried twice.

| Time | Durable evidence | What a replacement worker does |
| --- | --- | --- |
| 19 Dec 2026 | Action A7 pins the Program and R4 revision. The accepted judgment cites the sentence and records 17 Jan 2028. | Recover A7 on either retry. Reuse the recorded decision even if a model has changed. |
| Before suspending | Store the step position, live values or recoverable references, chosen branch, absolute wake time, wake key, open obligations and remaining budget. | Recover the wake obligation after a crash between committing the wait and registering the timer. |
| Jun 2027 | The business adopts a new Program revision. The original artifact and compatible reader remain available. | Keep A7 on its original revision. A migration needs an explicit mapping of state, completed steps and pending effects. |
| 17 Jan 2028 | Two wake notifications arrive. A7 records one accepted wake and a fresh check of O7, the grant and the business policy. | Resume once. If eligible, commit one review task. If O7 closed in 2027, record suppression. If authority was withdrawn, stop before accessing protected data. |
| After completion | A7 links the chosen definition, original request, judgment, wake, later observation and task receipt. | Replay the recorded history without contacting the model, writing a second task or rechecking today's opportunity. |

**RUN-1 · Distinguish identity from reuse.** A Program revision identifies executable meaning. A plan fingerprint can help compare candidate computations. An Action key identifies one intended invocation. A step occurrence includes that key, stable step label and branch, iteration or item occurrence. Retries reuse it. A new buyer request with identical text can require a new Action. A later deliberate experiment gets its own occurrence.

Before dispatch the sender saves the invocation key with its outgoing request. The owner atomically binds the tenant, trigger and R4 identity to A7 and its original input revision before acknowledging or starting work. The same key and inputs recover A7 even after a lost reply. Changed inputs under that key conflict. A correction is a separate event with an explicit relationship to R4.

**RUN-2 · Recover effects.** Persist intent and a stable child key before dispatch. Commit local state, receipts and pending delivery obligations together at the owning writer. Fence stale workers. For external effects reuse the provider's idempotency key or reconcile a receipt. If a provider may have accepted a request and cannot resolve its outcome, mark the step uncertain and hold it for reconciliation. A crash never proves failure.

**RUN-3 · Bound work.** Share pending work across independent calls only when the Function explicitly permits reuse. Atomically claim the work within an authorized scope. Include the operation revision, effective inputs, source versions, freshness and intentional variant. Each caller still needs permission.

Reserve the cost of each billable attempt before dispatch, including retries and fallbacks. Two readers joining that attempt share one upstream charge. Keep an uncertain charge reserved until reconciliation. Enforce step, time, memory, concurrency, fan-out, external call and monetary limits across nested programs. A pause or restart cannot reset those limits.

**RUN-4 · Retain meaning.** Journal nondeterministic inputs, results, clock observations, randomness and ordering choices that affect execution. Retain the plan, compatible runtime, schemas, evidence and recovery data through the promised horizon under the applicable retention rules. Persist cancellation and deduplicate wake events. If a pin, grant or required input becomes unavailable, surface the blocked dependency. Never silently substitute today's definition, repeat an old decision or promise indefinite retention.

## Who owns each decision

| Owner | Responsibility |
| --- | --- |
| Startup Builder | Turn a vision into a proposed business, select or compose offers, and relate each unmet need to possible solutions. |
| Business-as-Code | Define the role, trigger, policy, lifecycle and outcomes that make a Program suitable for a business. |
| GraphDL and Digital Objects | Describe the Nouns, relationships and Verbs. Give definitions, Actions and recorded Events distinct identities. |
| ai-database | Resolve the requested graph, reuse relationships, and materialize permitted missing data with provenance. |
| ai-functions | Supply or propose typed Functions for steps that need computation, generation, judgment or review. A deterministic Program can run without a model. |
| rpc.do and its compiler | Capture paths, compile supported control flow, describe effects, negotiate capabilities and submit a pinned plan. Keep ordinary clients usable without the compiler. |
| ai-workflows and the runtime | Coordinate durable waits, step results, execution grants, scheduling, receipts and recovery. Platform.do can host this responsibility. |
| digital-specs and an independent verifier | Express the requester's checks. The verifier chooses approved revisions, examines outcomes and reports evidence. A candidate cannot choose an easier test. |

## Acceptance across implementations

**Proposed test · follow-up@1.** Give two independent executors the same serialized plan, source pins, tenant-scoped fixture, virtual clock and deterministic test providers. Have an observer outside both executors count provider calls, task writes and receipts. Compare logical outcomes and step identities even if the executors use different storage.

```gherkin
Feature: Resume a buyer-requested follow-up after a deployment
  Scenario: The original judgment survives, while eligibility is checked again
    Given tenant North submitted R4 three times for opportunity O7
    And A7 recorded one dated judgment and a wake for 2028-01-17T09:00:00Z
    When the first executor is discarded and the default model is replaced
    And a second executor receives the same wake twice after O7 closed
    Then A7 records suppression under the original Program revision
    And the judgment provider has one call across both executors
    And no review task or outbound message exists
```

| Additional check | Expected observation |
| --- | --- |
| DISC-1–3 · Two brands need follow-up and two tenants both use R4 | One eligible reusable definition, separate offer bindings and private Actions. Ambiguous identity holds. A returned match cannot authorize another tenant's work. |
| PLAN-1 · Request the card, then open one article twice concurrently | No body generation for the card. One authorized generation for the two opens. Preserve each legitimate read separately from delivery retries. |
| PLAN-2–4 · Send both branches and a false predicate | Only the false arm runs. A recorder that tests a truthy proxy and always executes the first arm fails. An unsupported instruction produces zero calls. |
| RUN-1–2 · O7 stays eligible and the worker dies after the write | One task and one logical receipt after recovery. An unconfirmed external outcome with no reconciliation mechanism stays uncertain. |
| RUN-3 · Exhaust the budget, restore the checkpoint and attempt another billable step | The restored balance remains zero. The runtime stops before dispatch. The provider sees no call. |
| RUN-4 · Replay the history, then repeat with the original plan reader unavailable | Replay makes no provider calls. The second attempt reports the missing reader and stops. |

## What the experiments established

Offline checks on 19 December 2026 used synthetic data and in-memory transports. These are observations of individual mechanisms. The combined acceptance test above remains unexecuted.

- [AIPromise](https://github.com/dot-org-ai/primitives.org.ai/blob/8729f2f35d9d4626517d06cbccb3b2c17f4f3cf5/packages/ai-functions/src/ai-promise.ts#L617-L676) captured matching nested paths from destructuring and direct access. [DBPromise](https://github.com/dot-org-ai/primitives.org.ai/blob/8729f2f35d9d4626517d06cbccb3b2c17f4f3cf5/packages/ai-database/src/ai-promise-db.ts#L309-L319) shared one parent execution. The raw RPC getter ran twice for two sibling selections in a separate probe.
- [Cap'n Web map](https://github.com/dot-do/capnweb/blob/67f3d68931794d00d95e76bfe6444355f93c8ef3/src/map.ts#L315-L345) skipped null inputs. A target helper returned an active value for one arm and null for the other. A second helper combined the results. One HTTP batch carried both alternatives for two records. Only the selected calls ran. A plain JavaScript ternary over the placeholder chose the first arm for both records.
- A separate experiment paired a prototype compiler and interpreter behind an in-memory RPC target. Three runs traveled in one batch. A loop refreshed an unknown profitability value. True selected growth, false selected runway, and persistent uncertainty stopped at the 80-step budget. This exercised a separate `run` method over the existing protocol.
- The existing [Function kinds](https://github.com/dot-org-ai/primitives.org.ai/blob/8729f2f35d9d4626517d06cbccb3b2c17f4f3cf5/packages/ai-functions/README.md#L366-L401) and [durable execution adapter](https://github.com/dot-org-ai/primitives.org.ai/blob/8729f2f35d9d4626517d06cbccb3b2c17f4f3cf5/packages/ai-workflows/src/durable-execution.ts#L43-L67) supply useful conventions. Neither experiment established durable cross-provider recovery or multi-year retention.

**First design decision for review.** Should the caller be able to submit a one-off plan by value and let the runtime make it durable automatically? The proposed default is to persist the plan before the first consequential step or wait, whichever comes first. Registering a discoverable reusable Program remains a separate decision.
