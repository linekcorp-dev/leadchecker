#!/usr/bin/env bash
# Składa pliki strony do katalogu, który trafia na hosting.
# Bez plików roboczych: bazy, testów, skryptów i nieużywanych dużych PNG.
#
#   scripts/przygotuj-strone.sh KATALOG
set -euo pipefail

cel="${1:?Podaj katalog docelowy}"
rm -rf "$cel"
mkdir -p "$cel/dane"

cp ./*.html robots.txt sitemap.xml "$cel/"
cp -r agencja panel css js assets "$cel/"
cp dane/miejscowosci_polska.json "$cel/dane/"

# PNG z wersją WebP zostają w repo jako oryginały, na stronę nie są potrzebne.
for png in "$cel"/assets/*.png; do
  if [ -f "${png%.png}.webp" ]; then
    rm "$png"
  fi
done
