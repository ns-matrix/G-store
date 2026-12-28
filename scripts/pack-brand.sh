#!/bin/sh
set -eu
cd "$(dirname "$0")/../assets/brand"
zip -q -9 -j kit/snehfetti-brand-kit.zip kit/README.txt kit/snehfetti-*.svg kit/snehfetti-*.png kit/*.pdf kit/sta*webp snehfetti-*.png snehfetti.svg snehfetti-mark-v2.webp snehfetti-gold-v2.webp
