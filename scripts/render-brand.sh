#!/bin/sh
# Typeset the original ribbon-G artwork and the store name for web and print.
set -eu
cd "$(dirname "$0")/../assets/brand"
serif="../fonts/g-store-serif.ttf"
sans="../fonts/g-store-sans-bold.ttf"
# Use only the photographic half of the original wide banner.
magick giftoori-banner.webp -crop 1024x640+0+0 +repage -quality 91 g-store-banner.webp
magick -size 1600x500 xc:none \
  \( kit/g-store-logo-full.png -resize 470x470 \) -geometry +8+15 -composite \
  -fill '#782E42' -font "$serif" -pointsize 262 -annotate +525+293 'G store' \
  -fill '#292321' -font "$sans" -pointsize 47 -kerning 5 -annotate +539+395 'PERSONALISED GIFTING' \
  -trim +repage -bordercolor none -border 20 kit/g-store-wordmark.png
magick -size 1200x630 xc:'#FAF5EB' \
  \( g-store-banner.webp -resize x630 -gravity west -crop 630x630+0+0 +repage \) -gravity northwest -geometry +570+0 -composite \
  \( kit/g-store-logo-full.png -resize 210x210 \) -geometry +180+60 -composite \
  -gravity center -fill '#782E42' -font "$serif" -pointsize 110 -annotate -315+26 'G store' \
  -pointsize 34 -annotate -315+132 'Make every gift a little' -annotate -315+178 'more you.' \
  -quality 89 g-store-social-v2.webp
