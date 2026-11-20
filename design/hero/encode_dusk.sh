#!/bin/bash
# Encode dusk frames into the dark-theme hero files.
# Usage: ./encode_dusk.sh <frames_dir> <out_dir>   (needs ffmpeg with libsvtav1 and libx264, python3 + Pillow)
set -e
S=$1; O=$2; mkdir -p "$O"
L="scale=1920:1080:flags=lanczos,format=yuv420p10le"
P="crop=1080:1350:1240:0,format=yuv420p10le"
L8="scale=1920:1080:flags=lanczos,format=yuv420p"
P8="crop=1080:1350:1240:0,format=yuv420p"
ffmpeg -y -loglevel error -framerate 24 -i "$S/%04d.png" -vf "$L" -c:v libsvtav1 -crf 30 -preset 4 -g 240 -an "$O/hero-dusk-landscape.webm"
ffmpeg -y -loglevel error -framerate 24 -i "$S/%04d.png" -vf "$P" -c:v libsvtav1 -crf 30 -preset 4 -g 240 -an "$O/hero-dusk-portrait.webm"
ffmpeg -y -loglevel error -framerate 24 -i "$S/%04d.png" -vf "$L8" -c:v libx264 -crf 20 -preset slow -tune film -profile:v high -movflags +faststart -an "$O/hero-dusk-landscape.mp4"
ffmpeg -y -loglevel error -framerate 24 -i "$S/%04d.png" -vf "$P8" -c:v libx264 -crf 20 -preset slow -tune film -profile:v high -movflags +faststart -an "$O/hero-dusk-portrait.mp4"
python3 - "$S" "$O" <<'PY'
import sys
from PIL import Image
S,O=sys.argv[1],sys.argv[2]
im=Image.open(f'{S}/0192.png').convert('RGB')
for name,img in (('landscape',im.resize((1920,1080),Image.LANCZOS)),('portrait',im.crop((1240,0,2320,1350)))):
    img.save(f'{O}/hero-dusk-{name}-poster.avif',quality=62)
    img.save(f'{O}/hero-dusk-{name}-poster.jpg',quality=84,optimize=True,progressive=True)
PY
