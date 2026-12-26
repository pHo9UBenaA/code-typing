#!/usr/bin/env bash
set -euo pipefail

lint_only=false
format_mode=--check
lint_flags=(-c oxlint.config.mts --deny-warnings --ignore-path .gitignore)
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

bin_directory=$(pnpm bin)
cd -- "${1:-.}"

# A file-wide disable also silences lint rules that inspect comments.
if git grep --no-index --exclude-standard -nE \
  '(/\*+|//)[[:space:]]*((oxlint|eslint)-disable|(oxfmt|prettier)-ignore)' \
  -- '*.[cm]js' '*.[cm]ts' '*.js' '*.jsx' '*.ts' '*.tsx' '*.css' '*.jsonc'; then
  echo 'Remove lint and format suppression directives.' >&2
  exit 1
else
  status=$?
  [[ $status == 1 ]] || exit "$status"
fi

if [[ "$lint_only" == false ]]; then
  "$bin_directory/oxfmt" "$format_mode"
fi
"$bin_directory/oxlint" "${lint_flags[@]}"
