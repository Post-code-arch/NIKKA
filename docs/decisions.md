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

Une seule sidebar à gauche, collée au bord sur toute la hauteur (`AppSidebar`, `components/shell/app-sidebar.tsx`, style `side-panel`, 320 px ; réduite : 76 px, largeur exposée en `--sidebar-w`). De haut en bas : en-tête (emblème, NIKKA, version, « réduire »), section **Menu** : les trois vues (Brief, Storyboard, Canvas), un menu plat, une ligne par vue, jamais dépliant ; la vue ouverte en pastille, badge blanc des plans à valider sur Storyboard. Puis le contenu propre à la vue ouverte, puis section **Autre** (Projets, Sur mobile). Les vues ne sont plus dans la barre du haut.

Contenu par vue, écrit dans un `SidePanel` qui l'envoie dans la sidebar par un portail (l'état reste dans la vue) : **Brief** → le brief (texte, images, LLM, analyse) ; **Canvas** → Nodes ou Modèles ; **Storyboard** → Plans (sommaire des séquences et plans, clic = aller au plan) ou Bible. Plans/Bible et Nodes/Modèles : petits onglets en capitales (`SideSwitch`) en haut de ce contenu.

Réduite, la sidebar devient une barre d'icônes : libellés dans des bulles blanches au survol, contenu de la vue masqué (préférence retenue). Sur téléphone : pas de sidebar (barre d'onglets en bas ; le brief s'empile en carte, la bible s'ouvre en feuille).
