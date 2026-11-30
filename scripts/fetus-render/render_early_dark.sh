#!/bin/bash
# SSW 1–4 im dunklen Codex-Look, Hochformat 960x2080.
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../../outputs/fetus-weeks-final/early"
WB="${WORLD_BLEND:-/Users/janzeppenfeld/Documents/Codex/2026-11-28/schau-dir-mal-bitte-die-embryo/LottiBaby-Entwicklung-bis-SSW40.blend}"
mkdir -p "$OUT"
for w in 1 2 3 4; do
  /Applications/Blender.app/Contents/MacOS/Blender -b --python "$HERE/early.py" -- --week "$w" \
    --out "$OUT/ssw-0$w.png" --percent 100 --samples 128 --width 960 --height 2080 --world-blend "$WB" \
    > "$OUT/ssw-$w.log" 2>&1 && echo "SSW $w ok" || echo "FEHLER SSW $w"
done
echo FERTIG
