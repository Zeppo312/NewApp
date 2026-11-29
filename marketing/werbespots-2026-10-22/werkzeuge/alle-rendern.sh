#!/usr/bin/env bash
# Rendert alle Spots in allen Sprachen aus spots.json nacheinander.
set -euo pipefail
cd "$(dirname "$0")/.."
node -e 'const s=require("./spots.json");for(const p of s.spots)for(const l of p.locales)console.log(p.id+" "+l)' | while read -r SPOT LOC; do
  werkzeuge/rendern.sh "$SPOT" "$LOC" < /dev/null
done
