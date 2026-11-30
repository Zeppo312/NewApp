#!/bin/bash
# Rendert SSW 1–4 (early.py) und SSW 5–10 (embryo.py) in voller Qualität nach outputs/fetus-weeks/.
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../../outputs/fetus-weeks"
mkdir -p "$OUT"
B=/Applications/Blender.app/Contents/MacOS/Blender
S="${1:-192}"
for w in 1 2 3 4; do
  f=$(printf "%s/week-%02d.png" "$OUT" "$w"); echo "SSW $w -> $f"
  "$B" -b --python "$HERE/early.py" -- --week "$w" --out "$f" --percent 100 --samples "$S" > "$OUT/week-$w.log" 2>&1 || echo "FEHLER SSW $w"
done
for w in 5 6 7 8 9 10; do
  f=$(printf "%s/week-%02d.png" "$OUT" "$w"); echo "SSW $w -> $f"
  "$B" -b --python "$HERE/embryo.py" -- --week "$w" --out "$f" --percent 100 --samples "$S" > "$OUT/week-$w.log" 2>&1 || echo "FEHLER SSW $w"
done
echo FERTIG
