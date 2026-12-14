#!/bin/bash
# Capx for macOS. Downloads a GitHub release and checks its SHA-256 before extraction.
set -euo pipefail

main() {
  [[ "$(uname -s)" == Darwin ]] || { echo 'Capx requires macOS and Google Chrome.' >&2; exit 1; }
  if ! command -v node >/dev/null || ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||a===22&&b>=18?0:1)'; then
    echo 'Install Node.js 22.18+ from https://nodejs.org/ and try again.' >&2
    exit 1
  fi
  umask 077
  temp=$(mktemp -d "${TMPDIR:-/tmp}/capx.XXXXXXXX")
  trap 'rm -rf "$temp"' EXIT
  local base=https://github.com/iamwilllee/capx/releases/latest/download
  for file in SHA256SUMS capx.tgz; do
    curl -fsSL --retry 2 --max-time 120 --proto '=https' --proto-redir '=https' "$base/$file" -o "$temp/$file"
  done
  local expected actual
  expected=$(awk '$2=="capx.tgz" {print $1}' "$temp/SHA256SUMS")
  actual=$(shasum -a 256 "$temp/capx.tgz" | awk '{print $1}')
  if [[ ! "$expected" =~ ^[0-9a-f]{64}$ || "$actual" != "$expected" ]]; then
    echo 'Capx checksum mismatch. No installation performed.' >&2
    exit 1
  fi
  tar -xzf "$temp/capx.tgz" -C "$temp"
  node "$temp/package/cli.mjs" setup --install "$@"
}
main "$@"
