#!/usr/bin/env bash
set -euo pipefail

packages=$(mktemp)
trap 'rm -f -- "$packages"' EXIT
if ! pnpm list --lockfile-only --depth Infinity --json > "$packages"; then
  echo 'OSV audit incomplete: pnpm could not list locked dependencies.' >&2
  exit 2
fi
node --permission --allow-fs-read=./package.json --allow-fs-read=./scripts/check-dependencies ./scripts/check-dependencies/osv.mts < "$packages"
