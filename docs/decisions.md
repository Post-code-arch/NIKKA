# Décisions produit (écarts au PRD)

## 2026-11-26 — Storyboard : pas de « sous-graphe » au clic (PRD §10)

Le PRD prévoyait, au clic sur une carte, une vue partagée storyboard / sous-graphe du plan. Depuis le canvas unique par projet (décision ci-dessous), un plan n'a plus de sous-graphe. Le clic ouvre la **fiche du plan** à droite (caméra, références, prompt final) ; le lien avec le canvas passe par « Envoyer au plan… ».

Autre précision : l'étape Animation ne part que d'une **image clé** terminée, jamais d'un crayonné (qui sert à juger le découpage).

## 2026-11-25 — Un seul canvas par projet, 6 nodes (remplace « canvas libre par plan »)

Demande du fondateur : des nodes indépendants des séquences, avec une liaison possible au storyboard.
- **Un seul grand canvas par projet** (`projects.canvas`), sans lien obligatoire avec une séquence ou un plan.
- **Six nodes seulement** : Texte, Image, Vidéo (entrées), Texte → image, Texte → vidéo, Image → vidéo (générateurs). Les autres nodes (Référence, Prompt du plan, Sélection des vues, Extraction, Prise du plan, édition multi-réf) et les modèles de recettes sont supprimés du canvas ; ils restent dans la voie Storyboard.
- Les résultats (`node_runs`) appartiennent au projet. **« Envoyer au plan… »** (optionnel) choisit n'importe quel plan du projet ; le résultat y devient une prise (coût compté une seule fois, sur le résultat).
- Migration : les résultats des anciens canvas par plan sont rattachés à leur projet ; les anciens graphes par plan ne sont plus affichés.


## 2026-11-25 — Canvas libre par plan (PRD §1, §9) — remplacé, voir ci-dessus

Le PRD prévoyait « un seul graphe, trois vues » : le Canvas montrait le même graphe de recette que le Storyboard. À l'usage, le Canvas doublait les fonctions du Storyboard.

Décision (demande du fondateur) :
- **Storyboard** = voie rigide : fiche du plan, Image clé, Animer, prises.
- **Canvas** = **un canvas nodal libre par plan**, vide au départ, construit par l'utilisateur.
- Les résultats du canvas (`node_runs`) **restent dans le canvas**. Le bouton **« Envoyer au plan »** en fait une prise du storyboard (le coût reste compté une seule fois, sur le résultat).
- Le canvas peut **lire** le storyboard et la bible : node « Prise du plan » (prise retenue), « Prompt du plan » (descripteurs + action + caméra), références de la bible.
- Les **recettes** deviennent des **modèles insérables** dans le canvas, modifiables ensuite.

## Sidebar (règle de design, ordinateur)

Trois couches côte à côte, de la plus sombre (au fond) à la plus avancée :

1. **Rail** (64 px, sur le fond `--layer-0`) : l'emblème, les trois vues en icônes (Brief, Storyboard, Canvas : une famille d'anneaux, le point = l'idée (Brief, `CircleDot`), des plans reliés en ligne (Storyboard, `NodeChain`), des nodes reliés en boucle (Canvas, `NodeLoop`) ; la vue ouverte dans un carré qui glisse d'une icône à l'autre, badge blanc des plans à valider), un trait, Projets (`Quatrefoil` : des lobes fondus autour du point, le tout) ; en bas, Sur mobile. Libellés dans des bulles blanches au survol.
2. **Panneau de contexte** (`--panel-w`, 280 px, `--layer-1`, coin haut gauche arrondi) : en tête, une pastille avec le nom de la vue ouverte et le bouton qui masque le panneau ; dessous, le contenu propre à la vue. Brief → le brief ; Storyboard → Plans ou Bible ; Canvas → Nodes ou Modèles. Ces sections sont des lignes avec leur compteur (`SideNav`) ; la section ouverte est **cadrée** : ligne en relief et coins de viseur (`Viewfinder`), le cadre glisse d'une ligne à l'autre. Titres de section en minuscules, discrets.
3. **La vue** : une feuille en relief (bord, coins arrondis, ombre portée sur le panneau, `view-sheet`).

Chaque vue écrit son contenu dans un `SidePanel`, envoyé dans le panneau par un portail (l'état reste dans la vue). Une page sans `SidePanel` (Projets) n'a pas de panneau. Masqué, le panneau revient par l'icône de la vue ouverte ou le bouton en bas du rail (préférence retenue). `--sidebar-w` donne la largeur rail + panneau pour ce qui est placé à côté. Sur téléphone : ni rail ni panneau (barre d'onglets en bas ; le brief s'empile en carte, la bible s'ouvre en feuille).

## Icônes : angles d'intersection arrondis (règle de design globale)

Tout angle **intérieur** d'une icône est arrondi : là où deux traits se croisent ou se rejoignent (X, +, T), à l'intérieur d'un coin (chevrons, coche, cadres), au creux d'une pointe de flèche, dans les contreformes (trous). Les coins **extérieurs** et les bouts de trait restent vifs (coupés net). Plus l'angle est aigu, plus l'arrondi va loin : les pointes de flèche se fondent dans leur tige.

- Rayon **1,2** (sur la grille de 24, trait de 2), `ROUND` dans `components/icons/index.tsx`. Dans une contreforme étroite, le rayon est plafonné à 0,6 × son rayon inscrit, pour qu'elle s'arrondisse au lieu de se boucher (perforations de Film, canal de Copy). Exception par icône dans `ROUND_BY_ICON` (Wallet : 0,9, à cause des passages autour de l'onglet).
- Rien n'est dessiné à la main : `scripts/round-icons.ts` ferme l'encre de chaque icône (dilatation puis érosion du même rayon, morceau par morceau pour ne jamais souder deux formes voisines) et écrit ce que ça ajoute dans `components/icons/joins.generated.ts`, dessiné par-dessus l'icône. Après avoir modifié ou ajouté une icône : `npm run icons:joins`. Un test vérifie que le fichier généré correspond aux dessins actuels ; tant qu'il est périmé, l'icône modifiée s'affiche sans arrondis.
- Les étoiles (génération) gardent leur dessin mesuré, déjà arrondi au creux : hors règle.

## 2026-12-15 — Piloter NIKKA depuis Claude (MCP, en local d'abord)

L'utilisateur veut commander NIKKA depuis une conversation Claude. Deux routes : **A**, l'app Claude du Mac, en local (fait) ; **B**, claude.ai sur le web et le téléphone (plus tard : il faudra exposer NIKKA par un tunnel avec un accès protégé, OAuth ou équivalent).

- **Un serveur MCP dans NIKKA** (`lib/mcp/server.ts`, servi par `/api/mcp`) plutôt qu'un programme à part : il appelle les mêmes route handlers et services que l'interface (mêmes validations Zod, même garde-fous), et servira tel quel à la route B. Sans état (un serveur par requête, l'état est dans la base), réponses JSON.
- **Paiement** : rien de payant sans coût montré et accord. Le modèle est celui du MCP d'Atlas : premier appel = devis (rien n'est dépensé), second appel avec le jeton, après un nouveau message de l'utilisateur. Le jeton est à usage unique, lié aux arguments (et à la longueur du brief pour la digestion), expire en 30 min, vit en mémoire. Les générations passent par un devis même en mock (même geste que pour de vrai) ; `launchBatch` garde sa propre vérification budget/plafond, avec le montant du devis comme total confirmé : si le prix a monté entre-temps, le lancement est refusé.
- **Extension MCPB** pour l'app Claude (`.mcpb`, manifeste 0.3) plutôt qu'un fichier de config à éditer : double-clic, installé. Le pont (`claude-extension/server/index.mjs`) est sans dépendance et sans logique ; il embarque un instantané des outils pour que Claude les connaisse quand NIKKA est arrêté, et lance `NIKKA.command` au premier appel d'outil (attente 50 s, puis message « réessaie »). Non signé : l'app Claude le signale à l'installation.
- **L'interface suit Claude** par sondage léger de `/api/mcp/activity` (révision + projet à afficher, toutes les 2,5 s quand l'onglet est visible) plutôt que par un flux poussé : rien à maintenir ouvert, et ça survit aux redémarrages.
- `/api/mcp` refuse une requête portant l'en-tête Origin d'un autre site que NIKKA (localhost, `*.local`) : une page web ouverte ailleurs ne peut pas piloter NIKKA. Le reste du modèle de sécurité est inchangé (pas d'authentification ; tout appareil du Wi-Fi peut déjà ouvrir NIKKA).

## 2026-12-16 — Voix off (text to speech via Atlas)

Besoin immédiat : sortir des voix off. Un node **Voix off** dans le Canvas (texte → voix → écouter → télécharger), sans toucher au storyboard.

- **Tout passe par Atlas** (`POST /model/generateAudio`, même suivi par prédiction que l'image et la vidéo) : un seul fournisseur, une seule clé. Vérifié sur le catalogue et les pages `llms.txt` le 2026-12-16 : ElevenLabs v4 / v4 Turbo / v3, MiniMax speech 2.8, Gemini TTS, Qwen TTS, xAI TTS.
- **Prix par 1 000 caractères** (`pricing.unit: "kchar"`) pour tous les modèles de voix, même quand le catalogue ne donne pas d'unité (ElevenLabs) : vérifié sur la page publiée de chaque modèle. L'estimation lit la longueur du texte ; le prix réel s'apprend à la première facture comme ailleurs.
- **Voix** : seules celles que le schéma liste (enum + `x-enum-options`, publié en littéral Python, lu par un petit parseur sans `eval`). Un modèle dont le champ voix est libre est refusé (on ne devine pas d'identifiant). Une voix absente de la liste n'est jamais envoyée ; côté serveur, le lancement est refusé avec la raison.
- **Extraits gratuits** proxyfiés par le serveur (`/api/voices/preview`), seulement depuis `static.atlascloud.ai`, mis en cache dans `storage/voice-previews/` : le navigateur ne parle jamais à un hôte externe, et on écoute avant de payer. Les quelques extraits xAI hébergés ailleurs sont ignorés.
- Les champs requis qui ont une valeur par défaut sont envoyés avec elle (langue « auto » de xAI) ; le reste garde les réglages par défaut du modèle (stabilité, format MP3…). Pas encore de dialogue multi-voix (`inputs` d'ElevenLabs).
- Mock : un WAV synthétique (bips syllabiques, 2,4 s) par prise, et un extrait court par voix.
- Plus tard : voix par personnage de la bible, voix off envoyée aux plans et montée sur la vidéo, effets sonores et musique, lip-sync, outil MCP.
