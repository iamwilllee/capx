#!/bin/bash
# Run after pnpm release:build on macOS with both agent CLIs.
set -euo pipefail
sandbox=$(mktemp -d /private/tmp/cx-install.XXXXXX)
export HOME="$sandbox"
trap 'rm -rf "$sandbox"' EXIT
export CFFIXED_USER_HOME="$HOME" CODEX_HOME="$HOME/.codex" CLAUDE_CONFIG_DIR="$HOME/.claude"
export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1
export PATH="$HOME/.local/bin:$PATH"
export RELEASE="$HOME/release"
mkdir -p "$HOME/.local/bin" "$CODEX_HOME"
cp -R .output/release "$RELEASE"
cp "$RELEASE/capx.tgz" "$HOME/clean.tgz"
cat > "$HOME/.local/bin/curl" <<'MOCK'
#!/bin/bash
set -eu
while [[ $1 != https://github.com/iamwilllee/capx/releases/latest/download/* ]]; do shift; done
[[ $2 == -o ]]
cp "$RELEASE/${1##*/}" "$3"
MOCK
chmod +x "$HOME/.local/bin/curl"
cd "$HOME"
printf 'corrupt' >> "$RELEASE/capx.tgz"
if bash "$RELEASE/install.sh"; then exit 1; fi
test ! -e "$HOME/.local/bin/capx"
mv "$HOME/clean.tgz" "$RELEASE/capx.tgz"
cat "$RELEASE/install.sh" | bash
capx doctor
capx update
capx doctor
echo custom >> "$CODEX_HOME/skills/capx/SKILL.md"
capx uninstall
grep -q custom "$CODEX_HOME/skills/capx/SKILL.md"
test ! -e "$CLAUDE_CONFIG_DIR/skills/capx"
test ! -L "$HOME/.local/bin/capx"
test ! -e "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.capx.bridge.json"
test -e "$HOME/Library/Application Support/Capx/chrome-mv3/manifest.json"
echo 'PASS checksum failure, setup, update, doctor, uninstall and local changes'
