#!/bin/sh
# One headless Claude Code session with the Dossier plugin and the dev MCP server.
#   run-session.sh <who> <workdir> "<prompt>"   (prints the session's JSON result)
# <who> is a dev identity (Bearer dev:<who>); the server must run with DOSSIER_AUTH=off.
set -e
who=$1 dir=$2 prompt=$3
here=$(cd "$(dirname "$0")" && pwd)
url=${DOSSIER_URL:-http://localhost:3000}
cfg=$(mktemp)
printf '{"mcpServers":{"dossier":{"type":"http","url":"%s/api/mcp","headers":{"Authorization":"Bearer dev:%s"}}}}' "$url" "$who" > "$cfg"
cd "$dir"
claude -p "$prompt" --plugin-dir "$here/../../plugin" --mcp-config "$cfg" --strict-mcp-config \
  --allowedTools "Read" "Grep" "Glob" "Edit" "Write" "Bash(npm test*)" "Bash(node *)" "Bash(for *)" "Bash(git *)" "mcp__dossier" "Skill" \
  --max-turns 40 --output-format json
rm -f "$cfg"
