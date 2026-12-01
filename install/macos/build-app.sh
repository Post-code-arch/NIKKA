#!/bin/bash
# Builds NIKKA.app (and NIKKA-mac.zip) into dist/. Runs on macOS or Linux.
# Usage: install/macos/build-app.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$ROOT/dist"
APP="$OUT/NIKKA.app"
VERSION="$(cd "$ROOT" && git rev-parse --short HEAD 2>/dev/null || echo dev)"

rm -rf "$APP" "$OUT/NIKKA-mac.zip"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

cp "$ROOT/install/macos/bootstrap.sh" "$APP/Contents/MacOS/NIKKA"
chmod 755 "$APP/Contents/MacOS/NIKKA"

# Icon: the emblem as .icns (Pillow writes every size macOS needs).
python3 - "$ROOT/public/nikka-icon.png" "$APP/Contents/Resources/NIKKA.icns" <<'PY'
import sys
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGBA").resize((1024, 1024))
im.save(dst, format="ICNS", sizes=[(16, 16), (32, 32), (64, 64), (128, 128), (256, 256), (512, 512), (1024, 1024)])
PY

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>NIKKA</string>
  <key>CFBundleDisplayName</key><string>NIKKA</string>
  <key>CFBundleIdentifier</key><string>studio.nikka.app</string>
  <key>CFBundleVersion</key><string>${VERSION}</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>NIKKA</string>
  <key>CFBundleIconFile</key><string>NIKKA</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppleEventsUsageDescription</key><string>NIKKA affiche ses messages et ouvre ton navigateur.</string>
</dict>
</plist>
PLIST

cat > "$OUT/LISEZ-MOI.txt" <<'TXT'
NIKKA pour Mac

1. Glisse NIKKA.app dans ton dossier Applications.
2. Premier lancement : clic droit sur NIKKA.app → Ouvrir → Ouvrir
   (l'app n'est pas signée par Apple ; ensuite le double-clic suffit).
3. NIKKA installe ce qu'il faut dans ~/NIKKA, te demande le mode
   (test gratuit, ou réel avec ta clé Atlas), puis s'ouvre dans ton navigateur.
   La première fois : quelques minutes. Ensuite : quelques secondes.

Rouvrir NIKKA.app quand il tourne : « Ouvrir » ou « Arrêter NIKKA ».
Les mises à jour arrivent toutes seules à chaque ouverture.
Prérequis : Node.js (LTS) et un accès GitHub au dépôt Post-code-arch/NIKKA.
Journal en cas de souci : ~/Library/Logs/NIKKA.log
TXT

(cd "$OUT" && zip -qry NIKKA-mac.zip NIKKA.app LISEZ-MOI.txt)
echo "✓ $APP"
echo "✓ $OUT/NIKKA-mac.zip"
