#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
: "${PRIMITIVES_REPO:?set PRIMITIVES_REPO to a local primitives.org.ai repository with commit bb8a779}"
fixtures=$(mktemp -d "$PWD/.wave-inputs.XXXXXX")
trap 'rm -rf -- "$fixtures"' EXIT
while IFS=$'\t' read -r owner commit path target; do
  case "$owner" in
    rpc) repo=$PWD ;;
    primitives) repo=$PRIMITIVES_REPO ;;
    *) echo "Unrecognized fixture owner: $owner" >&2; exit 1 ;;
  esac
  destination="$fixtures/${target:-${path##*/}}"
  mkdir -p "$(dirname -- "$destination")"
  git -C "$repo" show "$commit:$path" > "$fixtures/${target:-${path##*/}}"
done < coexistence-revisions.tsv
COEXISTENCE_INPUTS="$fixtures" bun test ./coexistence.test.mjs
