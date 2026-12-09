#!/usr/bin/env bash
set -euo pipefail

lint_only=false
format_mode=--check
lint_flags=(--deny-warnings --no-error-on-unmatched-pattern --ignore-path .gitignore)
while [[ $# -gt 0 ]]; do
  case "$1" in
    --fix) format_mode=--write; lint_flags+=(--fix) ;;
    --lint-only) lint_only=true ;;
    *) break ;;
  esac
  shift
done
if [[ $# -gt 1 || ${1:-} == -* ]]; then
  echo "Usage: $0 [--fix] [--lint-only] [directory]" >&2
  exit 2
fi

# Resolve tools before entering a staged snapshot, which has no installed dependencies.
bin_directory=$(pnpm bin)
cd -- "${1:-.}"
if [[ "$lint_only" == false ]]; then
  "$bin_directory/oxfmt" "$format_mode"
fi
"$bin_directory/oxlint" "${lint_flags[@]}"
