# NIKKA

Interface nodale de génération image/vidéo IA pour la préproduction (voir `PRD.md`).
App locale, mono-utilisateur, provider unique Atlas Cloud.

## Démarrage

```bash
npm install
cp .env.example .env.local   # renseigner ATLASCLOUD_API_KEY
npm run dev                   # http://localhost:3000
```

Prérequis : Node ≥ 20, `ffmpeg` dans le PATH (extraction de frames, médias factices du mode mock).

### Lanceur (macOS)

**Application Mac (recommandé)** : `NIKKA-mac.zip` contient **NIKKA.app**. Glisse-la dans Applications ; premier lancement par clic droit → Ouvrir (app non signée). Elle installe NIKKA dans `~/NIKKA`, demande le mode (test gratuit, ou réel avec la clé Atlas), prépare la version de production et ouvre le navigateur, sans fenêtre Terminal. La rouvrir quand NIKKA tourne propose « Ouvrir » ou « Arrêter NIKKA » ; une mise à jour redémarre NIKKA toute seule. Journal : `~/Library/Logs/NIKKA.log`. Reconstruire l'app : `install/macos/build-app.sh` (→ `dist/`).

Double-clique sur **`NIKKA.command`** à la racine du dossier. Il récupère la dernière version, installe les dépendances si besoin, prépare la version de production à chaque mise à jour (environ une minute, une seule fois : ensuite les pages s'ouvrent instantanément), démarre l'app et l'ouvre dans le navigateur. Ferme la fenêtre Terminal pour arrêter NIKKA.

Le mode mock est activé par défaut. Pour passer en réel (générations facturées), mets `NIKKA_MOCK_ATLAS=0` dans `.env.local`.

## Scripts

| Commande | Rôle |
|---|---|
| `npm run atlas:smoke:mock` | Smoke test Atlas sans appel réseau (`NIKKA_MOCK_ATLAS=1`) |
| `npm run atlas:smoke` | Dry run gratuit : lit le catalogue et les schémas Atlas, choisit les modèles, construit les requêtes et affiche le coût estimé, sans rien envoyer |
| `npm run atlas:smoke -- --live` | Test payant : 1 appel LLM, 1 texte → image (modèle image le moins cher), 1 image → vidéo. Arrêt si > `NIKKA_SMOKE_MAX_USD` (0,5 $ par défaut) |
| `npm run typecheck` / `npm run lint` / `npm test` | Vérifications |

## Tester sans dépenser

```bash
NIKKA_MOCK_ATLAS=1 npm run dev
```

Onglet **Storyboard** : crée un projet, une séquence et un plan, écris l'action, puis clique sur « Image clé ». Le coût estimé s'affiche avant chaque lancement. La prise passe « En file » → « En cours » → terminée, et le fichier est stocké dans `storage/assets/`. « Animer » lance ensuite une vidéo à partir de la prise retenue. En mode mock, les images et vidéos sont factices et rien n'est facturé.

### Bible et références (phase 2)

Panneau **Bible** à gauche du Storyboard :
- **+** crée un personnage, un lieu, un objet ou un look. Dans sa fiche, tu écris le descripteur (injecté tel quel dans les prompts), tu importes des images et tu étiquettes chaque vue (face, trois-quarts, profil, en pied…). Tu peux aussi ajouter des variantes (« Costume de nuit », « Blessé »).
- **Assistant pack de référence** : à partir d'une image source ou du descripteur seul, il génère les vues standard. Tu valides celles à garder, ou tu relances une vue.
- **Tester la sélection** : compare les vues envoyées au modèle pour deux échelles de plan (par exemple gros plan et plan large), avec l'angle et le nombre d'images maximum.

### Langage caméra (phase 3)

Clique sur une carte de plan pour ouvrir sa **fiche** à droite :
- l'échelle, l'angle et le mouvement se choisissent par pictos ; la vitesse, l'optique et la profondeur de champ par pastilles ;
- tu branches les références de la bible et tu choisis les modèles image clé et vidéo du projet ;
- si le modèle vidéo ne sait pas faire le mouvement choisi, une alerte propose un modèle compatible ;
- l'aperçu du **prompt final** se met à jour à chaque changement : descripteurs (jamais réécrits), action du plan, caméra, look. On voit aussi les vues de référence envoyées.

« Image clé » et « Animer » partent de ce prompt assemblé, qui reste modifiable avant le lancement.

### Canvas nodal libre (phase 4)

Le **Storyboard** reste la voie rigide (Image clé, Animer, fiche du plan). Le **Canvas** est **un seul grand canvas par projet**, indépendant des séquences et des plans, vide au départ.
- **+ Node** ou **double-clic sur le fond** ajoute l'un des nodes : **Texte**, **Image** (import), **Vidéo** (import), **Prompt enhancer**, **Texte → image**, **Texte → vidéo**, **Image → vidéo**.
- **Glisse une sortie (ou une entrée) dans le vide** : NIKKA propose aussitôt les nodes compatibles, et le nouveau node arrive déjà relié.
- **Prompt enhancer** (node LLM) : branche un Texte dessus, choisis « pour une image / une vidéo », ajoute une consigne si tu veux, puis **Améliorer**. Le prompt enrichi (modifiable) sort vers les générateurs. Si le texte d'entrée change, le node le signale ; on relance quand on veut (pas d'appel automatique). Coût LLM affiché sur le node ; instructions du LLM dans `lib/digester/prompts/enhance.md`.
- **Référence** (node) : un personnage, lieu ou objet de la bible ; sa sortie *images* (toutes ses vues) va sur l'entrée **références** d'un générateur, sa sortie *descripteur* (injecté mot pour mot) sur **prompt**. **Négatif** (node) : ce que le modèle doit éviter, sur l'entrée **négatif** (port rouge, jamais branchable sur un prompt). Image → vidéo a aussi une entrée **image de fin**.
- Ces entrées ne partent qu'aux modèles qui les acceptent : le sélecteur affiche des badges (« réf ×N », « négatif », « début + fin », lus dans le schéma de chaque modèle) et des filtres « Doit accepter ». Brancher des références ou une image de fin bascule le node sur un modèle compatible ; sinon le node prévient et la génération est refusée avec la raison.
- **Choix du modèle par node** : chaque générateur (et le Prompt enhancer pour le LLM) a son sélecteur. En mode réel, il liste les modèles activés et cherche dans tout le catalogue Atlas, avec le prix de base ; en ajouter un lit son schéma publié pour configurer l'appel (seuls les champs du schéma sont envoyés ; un modèle dont les champs requis ne sont pas compris est refusé). Une sélection recommandée s'active au premier lancement en mode réel. Liste locale : `data/models.json`.
- **Panneau de gauche** (repliable), deux onglets. **Nodes** : clic = ajouter au centre de la vue, glisser = déposer à l'endroit voulu ; recherche. **Modèles** : les modèles activés par type (prix, capacités) — clic ou glisser crée le bon node avec ce modèle déjà choisi — et, en mode réel, tout le catalogue Atlas avec un bouton **+** pour activer.
- **Références → vidéo** (node) : vidéo générée à partir d'images et/ou de vidéos de référence (Seedance 2, Kling, MiniMax, Vidu…). Les modèles qui acceptent des vidéos en référence (badge « vidéo réf ») servent aussi au node Vidéo → vidéo.
- **Créer au clavier** : T texte · I image · V vidéo · R référence · N négatif · E prompt enhancer · 1 texte→image · 2 texte→vidéo · 3 image→vidéo · 4 vidéo→vidéo · 5 références→vidéo · B détourer · D décomposer · C composition · O voix off. Le node apparaît sous la souris ; si un seul node est sélectionné, le nouveau se place à côté et se branche dessus, puis devient la sélection (T, 1, 3 = texte → image → vidéo). Tab ou / : recherche de node sous la souris ; ? : liste des raccourcis.
- **Annuler / rétablir** : ⌘/Ctrl+Z, ⌘/Ctrl+⇧+Z (ou Ctrl+Y), 100 étapes. Les résultats générés ne sont jamais annulés.
- **Vidéo → vidéo** (node) : transforme une vidéo importée ou générée (style, décor, éléments) en gardant son mouvement ; entrées prompt, références et négatif optionnels selon le modèle.
- **Sélection** : clic droit (ou Ctrl+clic sur Mac) + glisser sur le fond trace un cadre de sélection (Maj pour ajouter) ; clic droit = menu (ajouter un node ici, tout sélectionner, dupliquer, supprimer, désélectionner). Raccourcis ⌘/Ctrl+A, ⌘/Ctrl+D, Suppr, Échap. Une copie garde ses réglages et ses liens internes, pas les résultats de l'original.
- Relie les ports de même couleur (texte vert, image bleu, vidéo rose) ; les autres liens sont refusés. Plusieurs Textes sur un même prompt sont mis bout à bout. **Suppr** efface.
- Chaque node de génération a son modèle, sa durée (vidéo), son seed (avec verrou), ses variantes (confirmation du total pour tout lot) et son coût estimé. Ses **résultats restent dans le canvas** : clique sur une vignette pour choisir celle qui part vers les nodes suivants.
- Optionnel : **Envoyer au plan…** propose la liste des plans du storyboard ; le résultat devient une prise de ce plan.

### Calques (canvas)

- **Composition** (C) : superpose des images en calques. Branche des images sur « images » (la première sert de fond) et/ou la sortie « calques » d'un node Décomposer. **Éditer les calques** ouvre l'éditeur plein écran : cadre (d'origine, 9:16, 16:9, 1:1, 4:5), fond (transparent, blanc, noir), glisser pour déplacer, coins pour redimensionner (Maj : libre), flèches pour ajuster au pixel (Maj : 10), opacité, mode de fusion (produit, écran, incrustation…), miroir, remplir / ajuster / taille d'origine / centrer, ordre et visibilité des calques. **Appliquer** (ou **Rendre** sur le node) aplatit l'image côté serveur (`sharp`, local, gratuit) : chaque rendu est un nouveau résultat, envoyable au storyboard ou branchable ailleurs.
- **Détourer** (B) : le sujet d'une image sur fond transparent (Bria RMBG 2.0, ~0,02 $). Un texte sur « quoi garder » précise la découpe (« seulement le sweat ») mais Atlas le facture plus cher.
- **Décomposer en calques** (D) : un fond et des calques transparents, chacun avec sa place, son nom et sa description (Seedream 5.5). Sortie « calques » → une Composition qui reconstitue l'image et permet de tout déplacer ; sortie « calque choisi » → le calque cliqué sous le résultat, à retravailler seul. « Calques max » règle la finesse du découpage.
- Prix de la décomposition : facturée par image rendue. Tant qu'aucune facture n'a été vue, l'estimation prend le prix de la fiche du modèle (0,74 $, plus prudent que les 0,014 $ du catalogue) × le nombre maximum de calques ; la première facture réelle apprend le vrai prix.

### Voix off (canvas)

- **Voix off** (O) : tape le texte dans le node (ou branche un Texte / un Prompt enhancer sur « texte »), choisis le modèle et la voix, puis **Générer**. Chaque génération est une nouvelle prise, à écouter dans le node et à **télécharger** (MP3 en réel, WAV en mock), nommée d'après la voix (`voix-off-Laura-1.mp3`).
- **Écouter avant de payer** : dans la liste des voix, ▶ joue l'extrait gratuit publié par Atlas (récupéré par le serveur, gardé dans `storage/voice-previews/`). La liste dit homme / femme et la langue.
- Modèles : ElevenLabs v4 (le plus expressif), v4 Turbo (moitié prix) et v3 sont activés d'office ; MiniMax, Gemini, Qwen et xAI s'ajoutent depuis le sélecteur. Seules les voix prédéfinies listées dans le schéma de chaque modèle sont proposées (les voix clonées d'un compte ElevenLabs ne passent pas par Atlas).
- **Jeu** : le node rappelle les balises que le modèle comprend dans le texte : `[whispers]`, `[cheerfully]`, `[sighs]`, `[laughs]` (ElevenLabs v4), `(laughs)`, `(sighs)`, pause `<#0.5#>` (MiniMax 2.8), `[pause]`, `<whisper>…</whisper>` (xAI), le ton en clair au début (Gemini).
- **Prix** : facturé par tranche de 1 000 caractères (0,08 $ pour ElevenLabs v4), estimé sur la longueur du texte avant chaque lancement. Au-delà de 3 000 caractères le node conseille de découper (la génération peut couper) ; au-delà de 10 000 elle est refusée.
- Une voix off ne s'envoie pas encore aux prises d'un plan : elle se télécharge.

### Brief digester (phase 5)

Onglet **Brief** : colle un brief (une phrase, un concept, un découpage complet) puis **Analyser le brief**.

- **Images du brief** : glisse tes photos (produit, modèle, logo, ambiance). À l'analyse, le LLM les lit, les rattache aux références (modifiable sous chaque vignette) et écrit les descripteurs d'après elles ; en validant, elles deviennent les vues de la bible.
- **Valider et passer au storyboard** (barre du haut) : valide tous les niveaux, crée la bible et les plans, ouvre le storyboard.
- **LLM de digestion** (sélecteur au-dessus de « Analyser », mémorisé par projet) : un des LLM activés, ou cherche-en un dans le catalogue Atlas pour l'activer. Par défaut **Gemini 3.5 Flash Lite** (≈ 4× plus rapide que DeepSeek sur un brief, lit les images). Un brief complet avec images s'analyse en ~20 s.
- **Jauge de maturité** : idée → concept → traitement → découpage, avec ce qui manque à chaque niveau.
- Ce que le brief contient est **extrait** tel quel (badge gris) ; le premier niveau manquant est **proposé** (ambre). Depuis une simple idée : 2 à 3 pistes de concept, tu en choisis une.
- Chaque champ s'édite sur place (il passe en **validé**, vert). **Valider ce niveau**, **Régénérer**, **Descendre au niveau suivant**.
- Valider le **traitement** crée les références de la bible (sans images ; une référence existante n'est jamais réécrite). Valider le **découpage** crée les séquences et les plans, avec leurs références, leur caméra et leur durée. Rien n'est généré en image ou en vidéo.
- Un découpage collé tel quel est reconnu niveau 4 et peut être validé directement, sans rien inventer au-dessus.
- Les prompts du LLM sont dans `lib/digester/prompts/*.md`, modifiables sans recompiler. Sorties validées par Zod, une seule nouvelle tentative avec l'erreur.
- Mode mock : lecture par règles et propositions gabarits « [mock] », gratuites. En réel : `NIKKA_LLM_MODEL` dans `.env.local` ; le coût estimé d'un appel s'affiche sous le bouton. Exemples de sorties : `docs/digester-samples.md`.

### Storyboard (phase 6)

- **Planche** (grille par séquence) ou **Timeline** (chaque plan à sa durée réelle, règle en secondes).
- Carte de plan : prise retenue (la vidéo se lit au survol), numéro, durée, pictos échelle et mouvement, **flèche du mouvement dessinée sur l'image**, statut, badge « proposé / extrait » tant que le plan n'est pas validé, dialogue et son dépliables, coût estimé et réel, carrousel des prises (clic = prise retenue).
- **Glisser la poignée** pour réordonner, y compris vers une autre séquence. **+** entre deux cartes insère un plan ; les ciseaux **coupent un plan en deux** (durée partagée) ; la corbeille le supprime.
- **Remplissage par étapes** sur chaque séquence : **Images clés**, puis **Animation** (seulement les plans qui ont une image clé). Toujours une modale avec le coût total estimé à confirmer.
- **Production** (en haut du storyboard, et dans le brief dès que le découpage existe) : modèle d'image clé et modèle vidéo (tous les modèles activés + recherche dans le catalogue Atlas), définition des images (1K/2K/4K) et des vidéos (480p/720p/1080p), format (9:16, 16:9…), et l'estimation du storyboard entier (une image clé + une animation par plan). Ces réglages partent avec chaque génération du storyboard, aux modèles qui les proposent.
- **Budget du projet** (`settings.budgetUsd`) : toute génération qui le dépasserait est refusée avant envoi, lot entier compris.
- **Sélection multiple** : case à cocher ou ⌘/Maj-clic, puis la barre du bas lance l'étape choisie sur la sélection.
- **Filtres** par statut, personnage, lieu (le glisser-déposer est désactivé pendant un filtre).
- **Animatique** d'une séquence : enchaîne les prises retenues aux durées des plans (vidéo, ou image fixe avec zoom lent, ou texte de l'action si pas d'image). Espace = pause, Échap = fermer.

### Sidebar (ordinateur)

Trois couches, de gauche à droite. Le **rail** : les trois vues en icônes (Brief, Storyboard, Canvas), puis **Projets** et, en bas, **Piloter avec Claude** (l'extension pour l'app Claude) et **Sur mobile** (l'adresse et le QR code pour le téléphone). Le **panneau** de la vue ouverte : **Brief** (le brief), **Storyboard** (Plans : le sommaire, un clic amène au plan ; ou Bible : les références), **Canvas** (Nodes ou Modèles) ; la section ouverte est encadrée de coins de viseur. Puis la vue elle-même. L'icône en haut à droite du panneau le masque ; l'icône de la vue ouverte le fait revenir.

### Sur téléphone

NIKKA tourne sur le Mac ; le téléphone l'ouvre par le Wi-Fi, sans rien faire sur le Mac (NIKKA doit juste y être lancé). Une seule fois, sur l'iPhone : tape **`http://nikka.local:3000`** dans Safari, puis **Partager → Sur l'écran d'accueil** (un rappel s'affiche en bas de l'écran). Ensuite NIKKA s'ouvre depuis son icône, en plein écran, comme une app (sur le storyboard du dernier projet ouvert).

`nikka.local` est annoncé sur le Wi-Fi par NIKKA lui-même (Bonjour, `dns-sd` intégré à macOS) et suit l'IP du Mac quand le routeur la change. `NIKKA_BONJOUR=0` le désactive. Si un réseau bloque Bonjour, **Sur mobile** en bas de la sidebar (sur le Mac) donne l'adresse IP et son QR code (à rescanner si l'IP change). Pas de code d'accès : tout appareil du même Wi-Fi peut ouvrir NIKKA et lancer des générations (le plafond et le budget par projet restent actifs). Si le pare-feu de macOS est activé, il demande une fois d'autoriser les connexions entrantes pour « node ».

Sur téléphone : barre d'onglets en bas (Projets, Brief, Storyboard, Canvas). Brief en une colonne (photos depuis la pellicule ou l'appareil photo). Storyboard en liste verticale : bible et fiche d'un plan en plein écran, lancement des images clés et animations, animatique. Canvas en lecture (déplacer, zoomer) : son édition se fait sur ordinateur.

### Piloter NIKKA avec Claude

NIKKA se pilote depuis une conversation dans l'app Claude du Mac (aujourd'hui : en local, rien n'est exposé sur Internet). Une seule fois : **Piloter avec Claude** en bas du rail → **Télécharger l'extension** → double-clic sur `NIKKA.mcpb` → **Installer** dans l'app Claude (elle prévient que l'extension n'est pas signée : c'est normal, elle vient de ton NIKKA). Ensuite, dans une conversation : « Crée un projet NIKKA et découpe ce brief en plans », « Ajoute Lina à la bible », « Lance les crayonnés de la séquence 1 »…

- Claude lit les projets (brief digéré, bible avec ses descripteurs, séquences, plans, prises et coûts), écrit le brief, crée références, séquences et plans, règle la caméra, les modèles et le format, digère le brief et lance les générations. Il voit les images des prises (`view_take`).
- NIKKA ouvert suit en direct : ce que Claude change apparaît, le projet qu'il crée ou montre passe à l'écran, et ses liens (`/storyboard?project=…`) ouvrent le bon projet.
- **Rien de payant ne part sans ton accord** : l'outil renvoie d'abord un devis (coût estimé, rien n'est dépensé) ; Claude te le montre et s'arrête ; seul un nouveau message qui accepte ce coût lui permet de rappeler l'outil avec le jeton du devis (usage unique, lié aux mêmes arguments, valable 30 min, perdu si NIKKA redémarre). En mode mock, les générations passent aussi par un devis (au prix réel, pour répéter le geste), rien n'est facturé. Pas de retry automatique, chaque génération crée une nouvelle prise, les descripteurs ne sont jamais réécrits ; le budget et le plafond du projet restent actifs.
- NIKKA doit tourner sur le Mac. S'il est arrêté, Claude connaît quand même ses outils et, au premier appel, l'extension lance `NIKKA.command` (réglage « Dossier NIKKA » de l'extension, `~/NIKKA` par défaut). Après une mise à jour de NIKKA qui ajoute des outils, retélécharge l'extension.
- Technique : serveur MCP dans NIKKA (`/api/mcp`, Streamable HTTP sans état, réponses JSON ; refuse les pages d'autres sites). L'extension (`claude-extension/server/index.mjs`, sans dépendance) relaie stdio ↔ HTTP ; le fichier `.mcpb` est assemblé à la volée par `/api/mcp/extension`. `/api/mcp/activity` dit à l'interface ce qui a changé.
- Plus tard : la même chose depuis claude.ai et le téléphone (connecteur distant, avec un accès protégé).

### Projets

Onglet **Projets** (ou « Gérer les projets… » dans le menu du projet) : une carte par projet avec sa vignette (une image clé retenue, sinon un résultat du canvas, une image du brief ou une vue de la bible), ses séquences, plans et références, sa dépense réelle et son budget, sa date de modification. Recherche, tri (récents / nom), nouveau projet, import d'un `.nikka.zip`. Sur chaque carte : ouvrir (storyboard s'il existe, sinon brief), renommer, dupliquer (copie complète, médias compris), exporter, budget (vide = sans limite), supprimer (avec confirmation).

### Exporter / importer un projet

Menu des projets (en haut, au centre) :
- **Exporter « … »** télécharge un fichier `.nikka.zip` avec tout le projet : brief, storyboard, bible (vues comprises), canvas, prises, résultats et médias.
- **Importer un projet (.nikka.zip)…** le recrée comme un nouveau projet (nouveaux identifiants, nom suffixé « (importé) » s'il existe déjà). Les médias déjà présents (même contenu) ne sont pas dupliqués. Une génération encore en cours au moment de l'export est importée comme échouée.

Pratique pour sauvegarder un projet, le passer d'un Mac à un autre, ou récupérer des projets faits ailleurs.

## Organisation

- `lib/atlas` — client Atlas côté serveur uniquement : upload, génération, polling (backoff + timeout), téléchargement dans `storage/assets/<sha256>.<ext>`, catalogue et schémas d'entrée des modèles, LLM (SDK `openai`), mode mock.
- `db` — schéma Drizzle (PRD §5) et migrations SQLite, base dans `data/nikka.db`.
- `lib/models` — registre de modèles et adapters `mapInputs`. Les modèles Atlas réels ne sont ajoutés qu'après validation.
- `lib/generation`, `lib/jobs` — création des prises (jamais d'écrasement, coût confirmé au-dessus du seuil) et poller serveur qui télécharge les sorties dès la complétion.
- `lib/camera` — vocabulaire caméra : libellés FR, formulation anglaise par valeur, surcharges et capacités par modèle (`phrasing.ts`).
- `lib/prompt` — assemblage du prompt d'un plan (`build.ts`) et aperçu par étape (`shot.ts`).
- `lib/graph` — les 6 nodes et leurs ports (`types.ts`), moteur serveur du canvas du projet (`run.ts`) : résultats (`node_runs`) et envoi optionnel à un plan.
- `lib/digester` — digester du brief : schémas Zod, prompts en fichiers séparés, appel LLM avec une nouvelle tentative, mock par règles, création des références et des plans.
- `lib/storyboard` — déplacement, insertion et découpe des plans ; génération par lots (images clés, animation) avec coût total confirmé.
- `lib/refs` — sélection automatique des vues selon l'échelle du plan (`select.ts`, testé), assistant de pack (`pack.ts`), libellés des vues.
- `app/api` — routes CRUD projets / séquences / plans / références, génération, `/api/jobs`, `/api/assets/:id`.
- `storage/assets`, `data` — médias et base locale (non versionnés).

Avancement par phases : voir `PROMPTS.md`.
