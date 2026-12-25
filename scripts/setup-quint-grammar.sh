#!/usr/bin/env bash
set -euo pipefail

revision=e413b1b57849a0097478548b25fcae2f3d0171d1
source_sha=56ae2a6e33207f2785875e5b9d62c49f96f810eac906d8dbcc1a185b48c5bd22
wasm_sha=bc7778d308a9b3873fe8995a46a1f5f034b045698087e82c4b414e3672fe6ac1
output=.cache/grammars/tree-sitter-quint.wasm
# Pre-commit tests run in a fresh checkout without the project's .cache directory.
cache=${XDG_CACHE_HOME:-$HOME/.cache}/code-typing/$wasm_sha.wasm

if command -v sha256sum >/dev/null; then checksum=(sha256sum); else checksum=(shasum -a 256); fi
verify() {
  local actual
  actual=$("${checksum[@]}" < "$1") || return 1
  if [[ ${actual%% *} != "$2" ]]; then
    echo "SHA-256 mismatch for $1: expected $2, got ${actual%% *}" >&2
    return 1
  fi
}

# Concurrent Vite processes must never see a partially copied grammar.
publish() {
  local temp
  temp=$(mktemp "$2.XXXXXX")
  cp "$1" "$temp"
  mv -f "$temp" "$2"
}

mkdir -p "${output%/*}"
if [[ ${1:-} != --rebuild ]]; then
  if [[ -f $output ]] && verify "$output" "$wasm_sha"; then exit 0; fi
  if [[ -f $cache ]] && verify "$cache" "$wasm_sha"; then
    publish "$cache" "$output"
    exit 0
  fi
fi

case $(uname -s)-$(uname -m) in
  Darwin-arm64)
    cli=macos-arm64; sdk=arm64-macos
    cli_sha=8f2a04aa0c787041d4fdf82d4146a9e141df57fd3260cb6ab6e799ad398ce589
    sdk_sha=e11552913e3f99e834d7fe7da1bd081abaf764759ed76b6097a34c63fc83665e ;;
  Darwin-x86_64)
    cli=macos-x64; sdk=x86_64-macos
    cli_sha=5dd5116ee7367e1fd3d117606df6187b04c5de1ebac200650c5a96c6a47a71f0
    sdk_sha=d0de2fd3ea5c57060efa87e4356c164bec3689972f2386f0c9a89c58e10cec8d ;;
  Linux-aarch64)
    cli=linux-arm64; sdk=arm64-linux
    cli_sha=7beef62e5d2683085b87188be83b1a73c59229110a125c5f12d922ae57789a7a
    sdk_sha=052ad773397dc9e5aa99fb4cfef694175e6b1e81bb2ad1d3c8e7b3fc81441b7c ;;
  Linux-x86_64)
    cli=linux-x64; sdk=x86_64-linux
    cli_sha=2b9595064a7d9dbe208c6f09f521d73061f8039e4ffcc2fd08979d249aeabb54
    sdk_sha=87d1d1a2879d139cdc624b968efad3d4a97b8078cdff95e63ac88ecafd1a0171 ;;
  *) echo 'Unsupported platform for building the Quint grammar' >&2; exit 1 ;;
esac

work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
download() {
  curl -fsSL --retry 2 "$1" -o "$work/$2"
  verify "$work/$2" "$3"
}

echo 'Building the Quint grammar with Tree-sitter and WASI SDK...' >&2
download "https://codeload.github.com/gruhn/tree-sitter-quint/tar.gz/$revision" source.tar.gz "$source_sha"
mkdir "$work/grammar" "$work/sdk"
tar -xzf "$work/source.tar.gz" -C "$work/grammar" --strip-components=1
cmp "$work/grammar/LICENSE" public/licenses/tree-sitter-quint.txt
download "https://github.com/tree-sitter/tree-sitter/releases/download/v0.26.6/tree-sitter-$cli.gz" cli.gz "$cli_sha"
gzip -dc "$work/cli.gz" > "$work/tree-sitter"
chmod +x "$work/tree-sitter"
download "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-29/wasi-sdk-29.0-$sdk.tar.gz" sdk.tar.gz "$sdk_sha"
tar -xzf "$work/sdk.tar.gz" -C "$work/sdk" --strip-components=1
(
  cd "$work/grammar"
  TREE_SITTER_WASI_SDK_PATH="$work/sdk" "$work/tree-sitter" build --wasm
)
wasm=$work/grammar/tree-sitter-quint.wasm
verify "$wasm" "$wasm_sha"
mkdir -p "${cache%/*}"
publish "$wasm" "$cache"
publish "$wasm" "$output"
