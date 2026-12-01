#!/bin/bash
# NIKKA.app — what happens when the app is opened (macOS, no Terminal window).
# Called by the app's bootstrap once ~/NIKKA is up to date. Lives in the repo,
# so the app's behaviour updates with the code.
#   • NIKKA already running → "Ouvrir" or "Arrêter" (restarts by itself after an update)
#   • otherwise: dependencies, first-run settings, production build, start, open the browser
# Log: ~/Library/Logs/NIKKA.log

DIR="$HOME/NIKKA"
PORT=3000
URL="http://localhost:$PORT"
LOG="$HOME/Library/Logs/NIKKA.log"
PIDFILE="$DIR/.next/nikka-server.pid"
REVFILE="$DIR/.next/nikka-running-rev"
mkdir -p "$(dirname "$LOG")"
exec >>"$LOG" 2>&1
echo ""
echo "=== $(date '+%Y-%m-%d %H:%M:%S') ouverture de NIKKA.app"

notify() { osascript -e "display notification \"$1\" with title \"NIKKA\"" >/dev/null 2>&1; }
alert() {
  osascript -e "display alert \"NIKKA\" message \"$1\" as critical buttons {\"Voir le journal\", \"OK\"} default button \"OK\"" 2>/dev/null | grep -q "Voir le journal" && open -a Console "$LOG"
}
# ask "message" "\"A\", \"B\"" "\"B\"" → the button clicked ("" if closed)
ask() { osascript -e "button returned of (display dialog \"$1\" buttons {$2} default button $3 with title \"NIKKA\" with icon note)" 2>/dev/null; }

running() { curl -s -o /dev/null -m 2 "$URL"; }

stop_server() {
  [ -f "$PIDFILE" ] && kill "$(cat "$PIDFILE")" 2>/dev/null
  for pid in $(lsof -ti "tcp:$PORT" -sTCP:LISTEN 2>/dev/null); do
    parent="$(ps -o ppid= -p "$pid" 2>/dev/null | tr -d ' ')"
    if [ -n "$parent" ] && ps -o command= -p "$parent" 2>/dev/null | grep -q "next"; then kill "$parent" 2>/dev/null; fi
    kill "$pid" 2>/dev/null
  done
  for _ in $(seq 1 15); do running || break; sleep 1; done
  rm -f "$PIDFILE"
}

cd "$DIR" || { alert "Dossier $DIR introuvable."; exit 1; }
REV="$(git rev-parse HEAD 2>/dev/null || echo none)"

# --- already running ----------------------------------------------------------------
if running; then
  if [ -f "$REVFILE" ] && [ "$(cat "$REVFILE")" != "$REV" ]; then
    notify "Nouvelle version : redémarrage de NIKKA…"
    stop_server
  else
    choice="$(ask "NIKKA est déjà ouvert." "\"Arrêter NIKKA\", \"Ouvrir\"" "\"Ouvrir\"")"
    if [ "$choice" = "Arrêter NIKKA" ]; then
      stop_server
      notify "NIKKA est arrêté."
    elif [ "$choice" = "Ouvrir" ]; then
      open "$URL/storyboard"
    fi
    exit 0
  fi
fi

# --- dependencies (only when package-lock.json changed) -----------------------------
LOCK_HASH="$(shasum package-lock.json | cut -d' ' -f1)"
if [ ! -d node_modules ] || [ "$(cat node_modules/.nikka-lock 2>/dev/null)" != "$LOCK_HASH" ]; then
  notify "Installation des composants (quelques minutes la première fois)…"
  if npm install --no-audit --no-fund; then
    echo "$LOCK_HASH" > node_modules/.nikka-lock
  else
    alert "L'installation des composants a échoué. Vérifie ta connexion puis rouvre NIKKA."
    exit 1
  fi
fi

if ! command -v ffmpeg >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    notify "Installation de ffmpeg (vidéos)…"
    brew install ffmpeg || true
  fi
  command -v ffmpeg >/dev/null 2>&1 || notify "ffmpeg manque : les vidéos ne marcheront pas (brew install ffmpeg)."
fi

# --- first run: test mode or real mode with the Atlas key ---------------------------
touch .env.local
if ! grep -q '^NIKKA_MOCK_ATLAS=' .env.local; then
  choice="$(ask "Bienvenue dans NIKKA.\n\nMode test : tout est simulé, rien n'est facturé.\nMode réel : les générations passent par Atlas Cloud avec ta clé (facturées)." "\"Mode réel (clé Atlas)\", \"Mode test (gratuit)\"" "\"Mode test (gratuit)\"")"
  if [ "$choice" = "Mode réel (clé Atlas)" ]; then
    key="$(osascript -e 'text returned of (display dialog "Colle ta clé API Atlas Cloud :" default answer "" with hidden answer with title "NIKKA" with icon note)' 2>/dev/null)"
    if [ -n "$key" ]; then
      grep -v '^ATLASCLOUD_API_KEY=' .env.local > .env.local.tmp; mv .env.local.tmp .env.local
      printf 'ATLASCLOUD_API_KEY=%s\nNIKKA_MOCK_ATLAS=0\n' "$key" >> .env.local
    else
      echo "NIKKA_MOCK_ATLAS=1" >> .env.local
    fi
  else
    echo "NIKKA_MOCK_ATLAS=1" >> .env.local
  fi
  chmod 600 .env.local
fi

# --- production build, once per version --------------------------------------------
MODE=start
if [ ! -f .next/BUILD_ID ] || [ "$(cat .next/.nikka-build 2>/dev/null)" != "$REV" ]; then
  notify "Préparation de la nouvelle version (environ une minute)…"
  if node node_modules/next/dist/bin/next build; then
    echo "$REV" > .next/.nikka-build
  else
    notify "Préparation impossible : démarrage en mode développement (plus lent)."
    MODE=dev
  fi
fi

# --- start, detached from the app ---------------------------------------------------
nohup node node_modules/next/dist/bin/next "$MODE" -p "$PORT" >>"$LOG" 2>&1 &
echo $! > "$PIDFILE"
echo "$REV" > "$REVFILE"
disown 2>/dev/null

for _ in $(seq 1 90); do
  if running; then
    open "$URL/storyboard"
    notify "NIKKA est prêt."
    exit 0
  fi
  sleep 1
done
alert "NIKKA n'a pas démarré. Le journal donne la raison."
exit 1
