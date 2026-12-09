#!/usr/bin/env bash
set -euo pipefail

status=0
pnpm run check:secrets staged || status=1

# Checking the working tree would let unstaged fixes hide staged violations.
snapshot=$(mktemp -d)
trap 'rm -rf -- "$snapshot"' EXIT
trap 'exit 1' HUP INT TERM
git checkout-index --all --prefix="$snapshot/"
git_environment=$(git rev-parse --local-env-vars)

# Git commands started by snapshot tests must not inherit the original index or Git directory.
if ! (
  while IFS= read -r variable; do unset "$variable"; done <<< "$git_environment"
  cd "$snapshot" &&
    pnpm install --frozen-lockfile &&
    pnpm run hook:check
); then
  status=1
fi
exit "$status"
