#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
: "${PRIMITIVES_REPO:?set PRIMITIVES_REPO to a local primitives.org.ai repository with commit bb8a779}"
fixtures=$(mktemp -d "$PWD/.wave-inputs.XXXXXX")
trap 'rm -rf -- "$fixtures"' EXIT
extract() {
  git show "$1:experiments/durable-follow-up/$2" > "$fixtures/$2"
}
extract 267f685047c34e95977abb89f5ef8e21bf5fffeb portable-values.mjs
extract 0fdb9e83f577b1b4b5798150ef252cc93f0996b9 static-esm-graph.mjs
extract 0e29c8b97f3511b551a932ba44834540e3f9291c portable-ts.mjs
extract 571b9d1200daba67677bec423cc57422bcc75ebb portable-esm.mjs
git -C "$PRIMITIVES_REPO" show bb8a779c056bcf100ac02ad636acb924cc0f44cb:experiments/inline-program/esm-profile.mjs > "$fixtures/esm-profile.mjs"
COEXISTENCE_INPUTS="$fixtures" bun test ./coexistence.test.mjs
