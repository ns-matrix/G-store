#!/bin/sh
set -eu
cd "$(dirname "$0")/../assets/brand"
zip -q -9 -j -FS kit/g-store-brand-kit.zip kit/README.txt kit/g-store-*.png kit/*.pdf kit/g-store-stationery.webp favicon-v2-*.png g-store-mail-v2.png g-store-mark-v2.webp g-store-gold-v2.webp g-store-banner.webp g-store-social-v2.webp
