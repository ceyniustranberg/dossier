#!/bin/sh
# PreCompact: what this prints becomes instructions for the compaction summary.
cat >/dev/null
cat <<'TXT'
If this conversation used the Dossier MCP server, keep these verbatim in the summary: the id, kind and title of every dossier opened, started or picked up; the last rev seen for each; the ids of next steps this session claimed and not yet completed; and any grant ids it created. Do not copy pairing codes (DSR-...) into the summary.
TXT
