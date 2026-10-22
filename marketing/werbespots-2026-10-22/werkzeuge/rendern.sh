#!/usr/bin/env bash
# Rendert einen Spot in einer Sprache: Komposition → Musik → HyperFrames-Master → Export.
# Aufruf: werkzeuge/rendern.sh <spot-id> <locale>   (alle: werkzeuge/alle-rendern.sh)
# Voraussetzung: Node ≥ 22, ffmpeg mit aac_at, Netz für den ersten npx-Aufruf.
set -euo pipefail
cd "$(dirname "$0")/.."
export HYPERFRAMES_NO_TELEMETRY=1 DO_NOT_TRACK=1 HYPERFRAMES_SKIP_SKILLS=1
SPOT=$1; LOC=${2:-de-DE}; LANG2=$(echo "${LOC%%-*}")
read -r TOTAL END_AT FORMAT < <(node werkzeuge/bauen.mjs "$SPOT" "$LOC"; echo) || true
[ -n "${FORMAT:-}" ] || { echo "Bauen fehlgeschlagen: $SPOT $LOC" >&2; exit 1; }
CALM=0; [ "$FORMAT" = store ] && CALM=1
node werkzeuge/musik.mjs "$TOTAL" "$END_AT" "$CALM"
mkdir -p export/arbeit
MASTER="export/arbeit/$SPOT-$LANG2-master.mp4"
( cd projekt && npx --yes hyperframes@0.8.159 render --quality delivery --fps 30 --video-frame-format png -o "../$MASTER" ) >/dev/null
OUT="export/lotti-baby-$SPOT-$LANG2.mp4"
if [ "$FORMAT" = store ]; then
  # Apple App Preview iPhone hochkant: 886 × 1920, 30 fps, H.264 High ≤ 4.0, ~10,5 Mbit/s, AAC 256 kbit/s, 48 kHz.
  ffmpeg -hide_banner -loglevel error -y -i "$MASTER" -i projekt/assets/audio/spot.wav \
    -filter_complex "[0:v]fps=30,scale=886:1920:flags=lanczos,setsar=1,format=yuv420p[v];[1:a]loudnorm=I=-20:TP=-2:LRA=11,aresample=48000,aformat=channel_layouts=stereo[a]" \
    -map "[v]" -map "[a]" -t "$TOTAL" -c:v libx264 -preset slow -profile:v high -level:v 4.0 -pix_fmt yuv420p \
    -b:v 10.5M -minrate 10.5M -maxrate 10.5M -bufsize 21M -x264-params nal-hrd=cbr:filler=1 -g 30 -bf 2 -r 30 \
    -color_primaries bt709 -color_trc bt709 -colorspace bt709 -c:a aac_at -aac_at_mode cbr -b:a 256k -ar 48000 -ac 2 -movflags +faststart "$OUT"
else
  # Werbeanzeigen (Reels, TikTok, Stories, Search-Ads-Video): 1080 × 1920, lautere Mischung (−16 LUFS).
  ffmpeg -hide_banner -loglevel error -y -i "$MASTER" -i projekt/assets/audio/spot.wav \
    -filter_complex "[0:v]fps=30,scale=1080:1920:flags=lanczos,setsar=1,format=yuv420p[v];[1:a]loudnorm=I=-16:TP=-1.5:LRA=9,aresample=48000,aformat=channel_layouts=stereo[a]" \
    -map "[v]" -map "[a]" -t "$TOTAL" -c:v libx264 -preset slow -profile:v high -crf 17 -pix_fmt yuv420p -r 30 \
    -c:a aac -b:a 192k -ar 48000 -ac 2 -movflags +faststart "$OUT"
fi
cp projekt/index.html "export/arbeit/$SPOT-$LANG2.html"
echo "$OUT $TOTAL"
