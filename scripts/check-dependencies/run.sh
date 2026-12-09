#!/usr/bin/env bash
set -euo pipefail

status=0
pnpm audit || status=$?
osv_status=0
bash scripts/check-dependencies/osv.sh || osv_status=$?
if (( osv_status > status )); then
  status=$osv_status
fi
exit "$status"
