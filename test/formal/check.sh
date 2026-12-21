#!/usr/bin/env bash
set -euo pipefail

version=0.35.0
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) asset=macos-arm64; digest=1d4a83e1a13d6b13a35a8b51a952ab16419e372ee7c3507b69e869abd1b0d7aa ;;
  Darwin-x86_64) asset=macos-amd64; digest=9c3ad51ef9f7baead8653bfde24d2d14bb8eaef3fd4ca819d462a3d041004bd2 ;;
  Linux-x86_64) asset=linux-amd64; digest=97168714b661bda7383383f1104e1482d2fc5bda245ac8f49d292c17464c0b39 ;;
  Linux-aarch64) asset=linux-arm64; digest=2f0cb3f6715303114b2a36f8c1fbe99bf7163929fd4caea754f5518249bd8ee4 ;;
  *) echo 'Unsupported Quint platform' >&2; exit 1 ;;
esac

traces=$(mktemp -d)
trap 'rm -rf -- "$traces"' EXIT
quint=.tools/bin/quint-$version-$asset
verify() {
  if [[ $asset == linux-* ]]; then
    printf '%s  %s\n' "$digest" "$1" | sha256sum -c -
  else
    printf '%s  %s\n' "$digest" "$1" | shasum -a 256 -c -
  fi
}
if [[ -f $quint ]]; then
  verify "$quint"
else
  mkdir -p .tools/bin
  curl -fsSL --retry 2 "https://github.com/informalsystems/quint/releases/download/v$version/quint-$asset" -o "$traces/quint"
  verify "$traces/quint"
  chmod +x "$traces/quint"
  mv "$traces/quint" "$quint"
fi

model=(test/formal/progress.qnt --backend typescript)
"$quint" test "${model[@]}" --max-samples 1 --out-itf "$traces/{test}.json"
seed=${QUINT_SEED:-42}
echo "Quint replay: QUINT_SEED=$seed pnpm run test:formal"
"$quint" run "${model[@]}" --seed "$seed" --max-steps 16 --max-samples 8 --n-traces 8 --out-itf "$traces/run-{seq}.json" --verbosity 1
QUINT_TRACES="$traces" "$@"
