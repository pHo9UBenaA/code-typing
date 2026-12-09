#!/usr/bin/env bash
set -euo pipefail

GOBIN="$PWD/.tools/bin" go install github.com/betterleaks/betterleaks@v1.10.0
