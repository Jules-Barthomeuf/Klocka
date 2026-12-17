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

FF="$HOME/Library/Application Support/Mozilla/NativeMessagingHosts"
mkdir -p "$FF"
cat > "$FF/$NOM.json" <<JSON
{ "name": "$NOM", "description": "Klocka : l'app au premier plan", "path": "$LANCEUR", "type": "stdio",
  "allowed_extensions": ["bloqueur@klocka.immo"] }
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
