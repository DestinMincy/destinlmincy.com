#!/bin/bash
set -e
cd /root/hex; S=final; O=/root/hex/out; mkdir -p $O
L="scale=1920:1080:flags=lanczos,format=yuv420p10le"
P="crop=1080:1350:1240:0,format=yuv420p10le"
L8="scale=1920:1080:flags=lanczos,format=yuv420p"
P8="crop=1080:1350:1240:0,format=yuv420p"
ffmpeg -y -loglevel error -framerate 24 -i $S/%04d.png -vf "$L" -c:v libsvtav1 -crf 30 -preset 4 -g 240 -an $O/hero-landscape.webm
ffmpeg -y -loglevel error -framerate 24 -i $S/%04d.png -vf "$P" -c:v libsvtav1 -crf 30 -preset 4 -g 240 -an $O/hero-portrait.webm
ffmpeg -y -loglevel error -framerate 24 -i $S/%04d.png -vf "$L8" -c:v libx264 -crf 20 -preset slow -tune film -profile:v high -movflags +faststart -an $O/hero-landscape.mp4
ffmpeg -y -loglevel error -framerate 24 -i $S/%04d.png -vf "$P8" -c:v libx264 -crf 20 -preset slow -tune film -profile:v high -movflags +faststart -an $O/hero-portrait.mp4
python3 - <<'PY'
from PIL import Image
im=Image.open('/root/hex/final/0192.png').convert('RGB')
land=im.resize((1920,1080),Image.LANCZOS); port=im.crop((1240,0,2320,1350))
for name,img in (('landscape',land),('portrait',port)):
    img.save(f'/root/hex/out/hero-{name}-poster.avif',quality=62)
    img.save(f'/root/hex/out/hero-{name}-poster.jpg',quality=84,optimize=True,progressive=True)
PY
ls -la $O
