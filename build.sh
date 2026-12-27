#!/usr/bin/env bash
#
# Build an installable flux-player plugin zip.
#
# Run from the plugin repo root (where flux-player.php lives). Produces dist/flux-player.zip with a single
# top-level flux-player/ folder (what WordPress expects), excluding dev/docs files via .gitattributes.
#
set -euo pipefail
cd "$(dirname "$0")"

SLUG="flux-player"
OUT="dist"

mkdir -p "$OUT"
rm -f "$OUT/$SLUG.zip"

git archive --format=zip --prefix="$SLUG/" -o "$OUT/$SLUG.zip" HEAD

echo "Built $OUT/$SLUG.zip"
