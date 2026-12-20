# Inline GraphDL boundary experiment

This extends the restricted TypeScript AST frontend in `plan.mjs` to lower a
terminal `if/else` with one return in each arm to existing instructions. It
neither evaluates source code nor adds a wire opcode. The test uses a separate
`run` capability over existing Cap'n Web batches, not a shipped protocol
extension. Network traffic is simulated in-process; no live APIs are invoked.

Use the paired primitives review worktree and installed Bun 1.3+, TypeScript,
Cap'n Web 0.12, and YAML 2.8:

```sh
INLINE_PROGRAM_FIXTURE_ROOT=/path/to/primitives/experiments/inline-program \
INLINE_PROGRAM_YAML=/path/to/yaml/dist/index.js \
bun test experiments/durable-follow-up/inline-graphdl.test.mjs
```

The standalone reference has no transport dependency. The receiver's
closed-profile admission test is not a reusable verifier or security proof.
