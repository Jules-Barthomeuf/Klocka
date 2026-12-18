#!/bin/sh
# Relie le petit programme du Mac à l'extension (une fois, sur le Mac de Jules) : Firefox, et Chrome si on donne l'id
# de l'extension (chrome://extensions, mode développeur) : ./installer.sh <id-chrome>
set -e
ICI="$(cd "$(dirname "$0")" && pwd)"
NODE="$(command -v node || true)"
[ -z "$NODE" ] && { echo "node introuvable : ouvrir un terminal où « node -v » répond, puis relancer."; exit 1; }
NOM="immo.klocka.presence"
LANCEUR="$ICI/lancer.sh"
printf '#!/bin/sh\nexec "%s" "%s/hote.mjs"\n' "$NODE" "$ICI" > "$LANCEUR"
chmod +x "$LANCEUR"

# La caméra (18 déc. 2026) : le programme du regard, en Swift (Vision d'Apple), dans une petite app (Regard.app) qui a
# sa propre case dans Réglages Système > Caméra. Il faut les outils de développement.
if command -v swiftc >/dev/null 2>&1; then
  APP="$ICI/Regard.app"
  mkdir -p "$APP/Contents/MacOS"
  swiftc -O "$ICI/regard.swift" -o "$APP/Contents/MacOS/regard"
  cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>immo.klocka.regard</string>
  <key>CFBundleName</key><string>Regard</string>
  <key>CFBundleDisplayName</key><string>Regard</string>
  <key>CFBundleExecutable</key><string>regard</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSUIElement</key><true/>
  <key>NSCameraUsageDescription</key><string>Le point de travail regarde si vous êtes devant l'écran et si vous le regardez. Aucune image n'est gardée ni envoyée.</string>
</dict></plist>
PLIST
  codesign --force -s - "$APP" && echo "Regard (caméra) compilé."
  rm -f "$ICI/regard"
else
  echo "swiftc introuvable : « xcode-select --install », puis relancer, pour la caméra."
fi

FF="$HOME/Library/Application Support/Mozilla/NativeMessagingHosts"
mkdir -p "$FF"
cat > "$FF/$NOM.json" <<JSON
{ "name": "$NOM", "description": "Klocka : l'app au premier plan", "path": "$LANCEUR", "type": "stdio",
  "allowed_extensions": ["point@klocka.immo"] }
JSON
echo "Firefox relié."

if [ -n "$1" ]; then
  for D in "Google/Chrome" "Arc/User Data" "BraveSoftware/Brave-Browser" "Microsoft Edge"; do
    if [ -d "$HOME/Library/Application Support/$D" ]; then
      mkdir -p "$HOME/Library/Application Support/$D/NativeMessagingHosts"
      cat > "$HOME/Library/Application Support/$D/NativeMessagingHosts/$NOM.json" <<JSON
{ "name": "$NOM", "description": "Klocka : l'app au premier plan", "path": "$LANCEUR", "type": "stdio",
  "allowed_origins": ["chrome-extension://$1/"] }
JSON
      echo "$D relié."
    fi
  done
fi
echo "Recharger l'extension pour qu'elle le lance."
