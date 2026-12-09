#!/usr/bin/env bash
set -euo pipefail

usage() {
  echo "Usage: $0 [tracked | staged | history <base-sha> <head-sha>]" >&2
  exit 2
}

mode=${1:-tracked}
case "$mode" in
  tracked|staged) [[ $# -le 1 ]] || usage ;;
  history)
    [[ $# -eq 3 && $2 =~ ^([0-9a-f]{40}|[0-9a-f]{64})$ && $3 =~ ^([0-9a-f]{40}|[0-9a-f]{64})$ ]] || usage
    ;;
  *) usage ;;
esac

scanner=betterleaks
if [[ -x .tools/bin/betterleaks ]]; then
  scanner=.tools/bin/betterleaks
elif ! command -v betterleaks >/dev/null; then
  echo 'Betterleaks is required. Run pnpm setup:betterleaks.' >&2
  exit 2
fi

scan_flags=(--no-banner --redact)
scan_command=dir
help=$("$scanner" --help)
if [[ "$help" == *'filesystem (fs)'* ]]; then
  scan_command=filesystem
  if [[ "$mode" != tracked ]]; then
    echo 'Git scans require the Betterleaks version installed by pnpm setup:betterleaks.' >&2
    exit 2
  fi
fi
case "$mode" in
  staged)
    "$scanner" git "${scan_flags[@]}" --staged .
    ;;
  history)
    "$scanner" git "${scan_flags[@]}" --log-opts="--diff-merges=first-parent $2..$3" .
    ;;
  tracked)
    # Read the complete list before starting the scanner so Git failures cannot look like an empty tree.
    paths=$(mktemp)
    trap 'rm -f -- "$paths"' EXIT
    git ls-files --deduplicate -z > "$paths"
    # Passing a tracked path that is now a directory would scan untracked descendants.
    while IFS= read -r -d '' path; do
      if [[ -f "$path" && ! -L "$path" ]]; then
        printf '%s\0' "$path"
      fi
    done < "$paths" | xargs -0 -r "$scanner" "$scan_command" "${scan_flags[@]}" --
    ;;
esac
