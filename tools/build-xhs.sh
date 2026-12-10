#!/usr/bin/env bash
# Builds the Xiaohongshu 小工具 package: dist-xhs/ and interstellar-xhs.zip.
# The container allows no network requests, no inline <script>, no ES-module importmap and no .mp3 files,
# so the game is bundled into one classic script and the audio is re-encoded and embedded as base64 (sfx.js).
# Needs: esbuild (ESBUILD=/path/to/esbuild or on PATH), ffmpeg, python3.
set -euo pipefail
cd "$(dirname "$0")/.."
ESBUILD="${ESBUILD:-esbuild}"
OUT=dist-xhs
rm -rf "$OUT" interstellar-xhs.zip && mkdir -p "$OUT"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

# 1. One IIFE bundle; __XHS__ switches audio loading to the embedded data (and drops fetch from the bundle).
"$ESBUILD" js/main.js --bundle --format=iife --minify --target=es2020 --legal-comments=none \
  --alias:three=./vendor/three/build/three.module.js \
  --alias:three/addons=./vendor/three/examples/jsm \
  --define:__XHS__=true --outfile="$OUT/game.js" --log-level=warning

# 2. Audio: mono, low bitrate (beds lower still), embedded as base64.
for f in audio/*.mp3; do
  n="$(basename "$f" .mp3)"; br=48k; [[ "$n" == bed_* ]] && br=32k
  ffmpeg -nostdin -loglevel error -i "$f" -ac 1 -ar 44100 -b:a "$br" -codec:a libmp3lame "$TMP/$n.mp3"
done
python3 - "$TMP" "$OUT/sfx.js" <<'PY'
import base64, json, sys, pathlib
d = pathlib.Path(sys.argv[1])
data = {p.stem: base64.b64encode(p.read_bytes()).decode() for p in sorted(d.glob('*.mp3'))}
pathlib.Path(sys.argv[2]).write_text('globalThis.__SFX=' + json.dumps(data, separators=(',', ':')) + ';\n')
PY

# 3. index.html: drop the importmap, move the inline boot script to boot.js, load classic scripts.
python3 - index.html "$OUT" <<'PY'
import re, sys, pathlib
src = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8'); out = pathlib.Path(sys.argv[2])
src, n = re.subn(r'<script type="importmap">.*?</script>\s*', '', src, flags=re.S); assert n == 1
m = re.search(r'<script>\n(.*?)</script>\s*<script type="module" src="js/main.js"></script>', src, re.S); assert m
(out / 'boot.js').write_text(m.group(1), encoding='utf-8')
src = src.replace(m.group(0), '<script src="./boot.js"></script>\n<script src="./game.js"></script>\n<script src="./sfx.js"></script>')
# Xiaohongshu is a phone platform (its PC simulator would otherwise count as a computer): no keyboard/mouse hints
src, n = re.subn(r'<span class="pcOnly">.*?</span>', '', src, flags=re.S); assert n == 1
assert '<script>' not in src and 'type="module"' not in src and 'http' not in src.replace('http://www.w3.org', '')
(out / 'index.html').write_text(src, encoding='utf-8')
PY

# 4. Checks from the minitool-zip-builder spec, then zip the folder contents (index.html at the zip root).
if grep -nE 'fetch\(|XMLHttpRequest|new Worker|WebSocket|eval\(|new Function|WebAssembly|requestFullscreen|window\.open' "$OUT"/*.js; then
  echo "banned API left in bundle" >&2; exit 1
fi
(cd "$OUT" && zip -qr -X ../interstellar-xhs.zip . -x '.*')
ls -l "$OUT" interstellar-xhs.zip
