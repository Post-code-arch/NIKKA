#!/bin/bash
# NIKKA.app/Contents/MacOS/NIKKA — first thing run when the app opens.
# Makes sure Node, Git and ~/NIKKA are there and up to date, then hands over to
# install/macos/nikka-app.sh from the repo (so the app's behaviour follows updates).

REPO_URL="https://github.com/Post-code-arch/NIKKA.git"
BRANCH="claude/nikka-repository-a7d4mc"
DIR="$HOME/NIKKA"
LOG="$HOME/Library/Logs/NIKKA.log"

# Apps don't get the shell's PATH: add the usual places for Node and Homebrew.
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin:$HOME/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
if [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1; fi
command -v fnm >/dev/null 2>&1 && eval "$(fnm env 2>/dev/null)"

mkdir -p "$(dirname "$LOG")"
notify() { osascript -e "display notification \"$1\" with title \"NIKKA\"" >/dev/null 2>&1; }
alert() { osascript -e "display alert \"NIKKA\" message \"$1\" as critical" >/dev/null 2>&1; }

if ! command -v node >/dev/null 2>&1; then
  open "https://nodejs.org/fr/download"
  alert "NIKKA a besoin de Node.js. La page de téléchargement vient de s'ouvrir : installe la version LTS, puis rouvre NIKKA."
  exit 1
fi
if ! git --version >/dev/null 2>&1; then
  xcode-select --install >/dev/null 2>&1
  alert "NIKKA a besoin de Git. Accepte l'installation des outils de développement qui vient de s'ouvrir, puis rouvre NIKKA."
  exit 1
fi

if [ ! -d "$DIR/.git" ]; then
  if [ -e "$DIR" ]; then
    alert "Le dossier $DIR existe mais ne contient pas NIKKA. Renomme-le, puis rouvre NIKKA."
    exit 1
  fi
  notify "Téléchargement de NIKKA…"
  if ! { git clone --branch "$BRANCH" "$REPO_URL" "$DIR" || git clone "$REPO_URL" "$DIR"; } >>"$LOG" 2>&1; then
    alert "Téléchargement impossible. Vérifie ta connexion et ton accès GitHub au dépôt Post-code-arch/NIKKA."
    exit 1
  fi
else
  # Update. Files that tools rewrite on their own never block it; real local edits are put aside.
  (
    cd "$DIR" || exit 0
    git checkout -- package-lock.json tsconfig.json next-env.d.ts 2>/dev/null
    git diff --quiet 2>/dev/null || git stash push -q -m "NIKKA.app $(date +%F-%H%M)" 2>/dev/null
    git pull --ff-only -q
  ) >>"$LOG" 2>&1 || notify "Mise à jour impossible pour l'instant : NIKKA démarre avec la version actuelle."
fi

exec /bin/bash "$DIR/install/macos/nikka-app.sh"
