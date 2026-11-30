#!/bin/bash
# Rendert alle Wochen in voller Qualität. Aufruf: scripts/fetus-render/render_weeks.sh [von] [bis] [samples]
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../../outputs/fetus-weeks"
mkdir -p "$OUT"
B=/Applications/Blender.app/Contents/MacOS/Blender
for w in $(seq "${1:-10}" "${2:-40}"); do
  f=$(printf "%s/week-%02d.png" "$OUT" "$w")
  echo "SSW $w -> $f"
  "$B" -b --python "$HERE/fetus_mh.py" -- --out "$f" --percent 100 --samples "${3:-192}" --week "$w" > "$OUT/week-$w.log" 2>&1 || echo "FEHLER SSW $w"
done
echo FERTIG
