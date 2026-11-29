#!/usr/bin/env bash
# Build or preview the bilingual documentation (Zensical).
#
#   scripts/docs.sh build          # builds site/en and site/fr (+ site/index.html language redirect)
#   scripts/docs.sh serve [en|fr]  # live preview of one language (default: en)
#
# Shared assets (images, scripts, styles) live in docs/_shared and are copied into each
# language before building (Zensical does not follow symbolic links).
set -euo pipefail
cd "$(dirname "$0")/.."
LANGS=(en fr)
ZENSICAL=${ZENSICAL:-zensical}

sync_shared() {
  for l in "${LANGS[@]}"; do
    for d in images javascripts styles; do
      rm -rf "docs/$l/$d"
      cp -r "docs/_shared/$d" "docs/$l/$d"
    done
  done
}

case "${1:-build}" in
  build)
    sync_shared
    rm -rf site
    for l in "${LANGS[@]}"; do "$ZENSICAL" build --clean -f "zensical.$l.toml"; done
    cat > site/index.html <<'HTML'
<!doctype html>
<html><head><meta charset="utf-8"><title>exaDEM-visu</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="alternate" hreflang="en" href="en/"><link rel="alternate" hreflang="fr" href="fr/">
<script>
  var l = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
  location.replace(/^fr/i.test(l) ? 'fr/' : 'en/');
</script></head>
<body><p><a href="en/">English documentation</a> · <a href="fr/">Documentation en français</a></p></body></html>
HTML
    touch site/.nojekyll
    ;;
  serve)
    sync_shared
    "$ZENSICAL" serve -f "zensical.${2:-en}.toml"
    ;;
  *) echo "usage: $0 build | serve [en|fr]" >&2; exit 1 ;;
esac
