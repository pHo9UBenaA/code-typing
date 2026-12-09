#!/usr/bin/env bash
set -euo pipefail

if [[ $# -gt 1 || ( $# -eq 1 && $1 != tracked ) ]]; then
  echo "Usage: $0 [tracked]" >&2
  exit 2
fi

status=0
run_check() {
  printf '\n== %s ==\n' "$1"
  if ! pnpm run "$@"; then
    status=1
  fi
}

if [[ ${1:-} == tracked ]]; then
  run_check check:secrets
fi
run_check ci
run_check test
run_check check:dependencies
run_check check:actions
run_check test:mutation
exit "$status"
