# ♠♥ La Capote

Belote en ligne **compétitive** : parties classées en temps réel, cote **Glicko-2** par variante, rangs, classement, profils, historique et statistiques détaillées. Une seule base de code pour le **web**, l'**appli installable (PWA)** et les **applis Android / iOS (Capacitor)**.

## Ce qui est déjà là

**Le jeu**
- Belote classique à 4, en 2 équipes. Retourne et 2 tours d'enchères, puis distribution 3+2 / 3.
- Règles officielles du jeu de la carte : fournir, monter à l'atout, couper, surcouper ou sous-couper, défausse libre si le partenaire est maître.
- Belote-rebelote annoncée automatiquement, dix de der, capot (252), dedans, litige (points en suspens pour la donne suivante).
- **Belote coinchée** : 8 cartes chacun, enchères de 80 à 160 puis Capot, atout à la couleur, **Tout Atout** ou **Sans Atout**, coinche (×2) et surcoinche (×4).
  - Tout Atout : V 14, 9 9, A 6, 10 5, R 3, D 1. Sans Atout : A 19, 10 10, R 4, D 3, V 2. Chaque couleur vaut 38, soit 162 avec le dix de der.
  - En Tout Atout, on fournit et on monte dans la couleur demandée. En Sans Atout, on fournit. On ne coupe jamais.
  - **Annonces** déclarées en posant sa première carte, si tu le veux : l'appli te montre ce que tu as, avec les cartes en miniature et la hauteur (« Tierce au roi +20 »), et tu choisis toi-même *Annoncer* ou *Non* (rien n'est coché d'avance, la carte ne part pas tant que tu n'as pas choisi). Valeurs : tierce 20, cinquante 50, cent 100, carré de valets 200, de 9 150, d'as, de 10, de rois ou de dames 100. Seule l'équipe qui a la meilleure annonce marque. Les annonces comptent pour faire le contrat ; en cas de chute, elles vont à la défense.
  - Pendant les enchères, une seule ligne dit **qui a fait la dernière enchère** (partenaire ou adversaire) et laquelle ; la bulle de chaque joueur rappelle ce qu'il a dit.
  - Distribution animée par paquets, en arc et sans à-coup ; ta main s'étale depuis le centre au fil des paquets (3-2-3, 3-3-2 ou 2-3-3 en coinche, 3-2 ou 2-3 puis le complément en belote). Le serveur attend la fin de l'animation.
  - Contrat réussi si l'attaque, belote et annonces comprises, atteint son contrat et fait plus que la défense (capot annoncé : tous les plis). Réussi : contrat + points faits. Coinché : contrat × 2 (ou × 4) + 160. Chuté : la défense marque 160 + contrat × multiplicateur.
- IA qui compte les cartes, déduit les coupes et « charge » son partenaire maître. Sa force se règle par un Elo de 200 à 2000 : en dessous, elle joue des cartes au hasard, oublie les plis passés, ne repère pas les coupes et se trompe aux enchères.

**La compétition**
- **Glicko-2**, un algorithme de classement éprouvé : cote, fiabilité (RD) et volatilité. Il est adapté au 2 contre 2 (écart moyen entre les deux équipes, mais ampleur personnelle selon ton RD).
- Une cote pour la belote, une pour la coinche, quelle que soit la longueur de la partie. Toujours **15 s par coup** : Belote en **501**, **1001** ou **2001 points** ; Coinche en **701**, **1501** ou **3001 points**.
- Cote provisoire « ? » au début. Le RD remonte en cas d'inactivité.
- 9 rangs, de Bois à Légende, avec barre de progression, promotions et rétrogradations.
- Avant chaque partie classée, l'aperçu « +X / −Y » s'affiche : ce que tu gagnes ou perds.
- File d'attente par nombre de points, appariement par cote avec une fenêtre qui s'élargit (±100, puis +20 par seconde). Les équipes sont équilibrées : le plus fort joue avec le plus faible.
- Anti-abandon : quitter une partie classée compte comme une défaite, et le partenaire ne perd pas de points.
- Classement par variante, profils avec courbe de cote, record, % de contrats réussis, capots, belotes, plis par donne et dernières parties.

**La fluidité**
- **Styles de cartes** au choix (roue dentée) : *Classique*, avec des figures dessinées en portrait double (Roi à l'épée, Dame à la fleur, Valet à la hallebarde, couleurs rouge, bleu et or), ou *Épuré*. **4 couleurs** par défaut (pique noir, cœur rouge, carreau bleu, trèfle vert) pour ne plus confondre pique/trèfle et cœur/carreau, ou rouge et noir classique. Les boutons d'enchères et le contrat affichent aussi le nom de la couleur. Trois dos de cartes. Tous les dessins sont originaux, générés en SVG dans `apps/web/src/game/cardArt.ts`.
- **Points de la donne en direct, en couleurs** : *Nous* en vert, *Eux* en corail, et en jaune ce qu'il manque au preneur (« Il nous manque 65 »), plus les points encore en jeu.
- **Dernier pli** en grand dans le coin de la table : les 4 cartes en croix, chacune du côté du joueur qui l'a jouée (toi en bas, ton partenaire en haut), la gagnante encadrée d'or, le gagnant et les points. Un toucher ouvre le détail. Comme dans les règles, **seul le dernier pli se regarde** : le serveur n'envoie plus les cartes des plis précédents (on garde le gagnant et les points).
- **Annonces des autres bien visibles** : grande fenêtre au centre (« Marcel · adversaire — Tierce »), puis une étiquette à côté du joueur, avec ses cartes en miniature quand l'annonce compte.
- **Ambiance casino** : table verte vive au liseré doré, fond bleu nuit, couleurs d'équipe partout. Musique d'ambiance originale (swing jazzy, composée et jouée en direct par l'appli), coupable dans Réglages, et sons de jetons quand ton équipe ramasse un pli.
- **Dernière carte jouée automatiquement** : il n'y a plus le choix, elle part toute seule dès que c'est ton tour.
- Atouts mis en surbrillance dans la main et dans le pli. Un fil d'événements dit ce qui vient de se passer (« Marcel annonce 90 ♠ », « Pli pour Josette (+24) », « Annonces pour nous : Tierce (+20) »).
- Cartes animées (motion) : chaque carte part de la main du joueur et se pose sur le tas au centre, un peu décalée vers lui et légèrement de travers, comme sur une vraie table. Au ramassage, les 4 cartes se resserrent en un paquet qui glisse vers le gagnant.
- **Pré-sélection** : touche une carte avant ton tour, elle part dès que c'est à toi.
- Chrono visuel autour de l'avatar, sons synthétisés, vibration à ton tour, raccourcis clavier (1-8, Espace).
- Reconnexion automatique : tu retrouves ta table après une coupure. En cas d'absence, l'IA joue pour toi et le bouton « Je suis là » te rend la main.
- **Amis** : ajoute un joueur par son pseudo ou depuis son profil, accepte ou refuse les demandes, vois qui est en ligne ou en partie.
- **Parties entre amis** : invite un ami en un clic (variante et nombre de points au choix) ; il reçoit une invitation à rejoindre ta table privée. Depuis une table privée, tu peux aussi inviter tes amis en ligne.
- Tables privées avec code à 5 lettres. L'hôte choisit **amicale** (l'IA complète les places vides, pas d'ELO) ou **classée** (4 joueurs inscrits, sans IA : l'ELO de chacun compte, quitter en cours de partie = défaite).
- Entraînement contre l'IA, **sans toucher à ta cote** (elle ne bouge qu'en multijoueur classé) :
  - dix personnages illustrés, de Léo (250) au Professeur (2000) ;
  - tu règles l'Elo de chacun des trois autres joueurs, partenaire compris (par exemple partenaire à 1200, adversaires à 300 et 600) ;
  - le profil montre un « niveau estimé contre l'IA », calculé comme un Elo, et ton bilan contre chaque personnage.
- Profil : courbe de cote interactive (7 j, 30 j, 3 mois, tout), avec rangs en couleur, record, plus bas et variation.
- Interface claire : barre latérale, gros boutons verts en relief, cartes de joueur avec pendule (case blanche pour celui qui joue, rouge sous 5 s), et sur grand écran un panneau qui liste les plis comme une liste de coups.
- Le jeu tourne dans le sens des aiguilles d'une montre : après toi, c'est le joueur à ta gauche.

**La sécurité**
- Le serveur fait autorité : un client ne reçoit **que sa propre main** et le dernier pli (jamais les plis d'avant), et toutes les actions sont validées côté serveur.
- Les donnes sont tirées avec un aléa cryptographique (`crypto.randomInt`) : impossible de prédire le paquet.
- Mots de passe hachés avec scrypt, jetons signés HMAC, limitation des tentatives de connexion.

## Démarrer en local

Il faut Node.js 22.13 ou plus récent (SQLite est intégré à Node, aucune base à installer).

```bash
npm install
```

```bash
npm run dev
```

L'appli s'ouvre sur http://localhost:5173 (API et temps réel sur le port 3001).

Pour tester le classé seul, ouvre 4 onglets en navigation privée avec 4 comptes, ou lance `npm test`, qui joue une partie classée complète entre 4 clients.

```bash
npm test            # 27 tests : règles, scores, Glicko-2, serveur de bout en bout
npm run simulate    # statistiques de 500 parties entre IA (taux de prise, de réussite, de capots…)
npm run build       # build de production (web + serveur)
npm start           # sert tout sur http://localhost:3001
npm run build:demo  # une seule page HTML autonome (jeu contre l'IA, sans serveur)
```

## Architecture

```
packages/engine   Moteur pur en TypeScript, partagé serveur et client : règles, scores, IA, Glicko-2, types réseau
apps/server       Node + Express + Socket.IO + SQLite (node:sqlite) : comptes, files, tables, cotes
apps/web          React + Vite + motion : interface, PWA, configuration Capacitor
```

- Le **même moteur** tourne sur le serveur, qui fait autorité, et dans le navigateur pour l'entraînement hors-ligne.
- L'état d'une partie est un objet JSON sérialisable : il pourra servir pour les rejeux, les sauvegardes et l'analyse.
- Les parties en cours vivent en mémoire. **Déploie une seule instance** du serveur, ou ajoute Redis et l'adaptateur Socket.IO pour passer à plusieurs.

## Mettre en ligne

Une image Docker sert tout (API, temps réel, site).

**Fly.io** (recommandé, websockets et disque persistant) :

```bash
fly launch --no-deploy
```

```bash
fly volumes create belote_data --size 1 --region cdg
```

```bash
fly secrets set APP_SECRET=$(openssl rand -hex 32)
```

```bash
fly deploy
```

**Render** : « New » → « Blueprint » → choisis ce dépôt, et `render.yaml` est lu tout seul. Un disque persistant demande l'offre payante.

Variables d'environnement : `PORT` (3001), `DB_FILE` (`/data/belote.db`), `APP_SECRET` (signature des jetons ; générée et gardée à côté de la base si absente), `WEB_DIST`, `PUBLIC_URL` (adresse publique du site, par ex. `https://belote-arena.fr` ; sert au référencement, sinon déduite de la requête).

### alwaysdata (gratuit, sans carte bancaire)

L'offre gratuite d'alwaysdata (hébergeur français) fait tourner le serveur Node.js avec le temps réel et garde la base SQLite sur son disque. Le workflow « Mise en ligne alwaysdata » envoie le site à chaque mise à jour de `main` et le redémarre.

1. Crée un compte gratuit sur alwaysdata. Ton site sera `https://<compte>.alwaysdata.net`.
2. *Accès distant → SSH* : donne un mot de passe à l'utilisateur SSH et autorise la connexion par mot de passe.
3. *Web → Sites → Ajouter un site* : type **Node.js**, adresse `<compte>.alwaysdata.net`. Commande et variables :

   - Commande : `node --disable-warning=ExperimentalWarning --max-old-space-size=160 server.js`
   - Répertoire de travail : `capot` (le workflow le règle aussi tout seul s'il est vide)
   - Environnement : `NODEJS_VERSION=22 NODE_ENV=production WEB_DIST=web PUBLIC_URL=https://<compte>.alwaysdata.net`

4. *Profil → Gestion des jetons* : crée un jeton d'API.
5. Sur GitHub, *Settings → Secrets and variables → Actions*, ajoute `ALWAYSDATA_ACCOUNT` (nom du compte), `ALWAYSDATA_PASSWORD` (mot de passe SSH), `ALWAYSDATA_API_TOKEN` et `ALWAYSDATA_SITE_ID` (numéro du site, visible dans l'adresse de sa page d'administration). `ALWAYSDATA_SSH_HOST` est facultatif (par défaut `ssh-<compte>.alwaysdata.net`).
6. Dans l'onglet *Actions*, relance « Mise en ligne alwaysdata ». Après le redémarrage, il vérifie que le site répond ; sinon, son journal affiche le diagnostic (réglages du site, lancement d'essai, journaux d'alwaysdata).

### Oracle Cloud « Always Free » (gratuit)

À chaque envoi sur `main`, GitHub construit l'image du serveur (`ghcr.io/zerkot/belote-arena`, pour processeurs Intel et ARM). Le serveur Oracle la récupère et se met à jour tout seul toutes les 10 minutes.

1. Rends l'image publique une fois : GitHub → ton profil → *Packages* → `belote-arena` → *Package settings* → *Change visibility* → *Public*. Elle ne contient que le site et le serveur compilés, aucune donnée ni secret.
2. Crée une machine Ubuntu 24.04 « Always Free » (forme `VM.Standard.A1.Flex`, ou `VM.Standard.E2.1.Micro`), puis ouvre les ports 80 et 443 dans sa *Security List*.
3. Crée une adresse gratuite sur [duckdns.org](https://www.duckdns.org) qui pointe vers l'IP publique de la machine.
4. Connecte-toi en SSH, copie `deploy/oracle/setup.sh` sur la machine et lance-le :

```bash
bash setup.sh ton-nom.duckdns.org
```

Le script installe Docker, ouvre le pare-feu de la machine, lance le jeu derrière [Caddy](https://caddyserver.com), qui fournit le HTTPS automatiquement, et programme les mises à jour. Les comptes et les cotes restent dans un volume Docker (`belote-arena_data`).

### Être trouvé sur Google

Le site est prêt pour les moteurs de recherche : titre et description, aperçu pour les partages (`og.png`), données structurées « jeu vidéo », `robots.txt` et `sitemap.xml` générés par le serveur avec l'adresse publique.

1. Mets le site en ligne (ci-dessus) et règle `PUBLIC_URL` sur son adresse.
2. Facultatif : achète un nom de domaine et relie-le à Fly.io (`fly certs add capot.fr`) ou à Render (« Custom Domains »).
3. Ouvre [Google Search Console](https://search.google.com/search-console), ajoute le site, valide-le, puis envoie `https://ton-adresse/sitemap.xml` dans « Sitemaps ».
4. Fais de même sur [Bing Webmaster Tools](https://www.bing.com/webmasters) (Bing alimente aussi DuckDuckGo et Ecosia).

Il faut en général quelques jours avant d'apparaître dans les résultats. Des liens vers le site (réseaux sociaux, forums de belote, annuaires de jeux) aident à remonter.

## Statistiques de fréquentation

Une page **Stats** (visible seulement par toi) montre :
- les joueurs connectés en ce moment ;
- les joueurs et visiteurs du jour, de la semaine et du mois, et combien sont revenus ;
- les inscriptions et les parties, avec un graphique sur 30 jours.

Tout est calculé par ton serveur, sans outil extérieur.

Pour y avoir accès : sur GitHub, *Settings → Secrets and variables → Actions*, onglet **Variables** → *New repository variable* : nom `ADMIN_USERS`, valeur ton pseudo sur le site (plusieurs pseudos possibles, séparés par des virgules). Le déploiement suivant l'active ; reconnecte-toi pour voir l'onglet « Stats ».

## Appli téléphone

L'appli iOS (et Android) embarque le site et parle au serveur en ligne (`apps/web/.env.mobile`) : **mêmes comptes, mêmes cotes, mêmes amis** que sur le web. On se connecte avec le même pseudo et on retrouve tout.

- **PWA** (déjà prête) : ouvre le site sur ton téléphone, puis « Ajouter à l'écran d'accueil ».
- **iOS natif (App Store)** : le projet Xcode est dans `apps/web/ios` (Capacitor, Swift Package Manager). Pas besoin de Mac : le workflow « Appli iOS » compile l'appli sur un Mac de GitHub.
  - À chaque mise à jour de l'appli, il vérifie qu'elle compile (simulateur).
  - Lancé à la main avec les clés Apple, il signe l'appli et l'envoie sur **TestFlight**, puis tu la soumets à l'App Store.

### Publier sur l'App Store

1. Inscris-toi au **Apple Developer Program** (99 $ par an) : https://developer.apple.com/programs/
2. Sur **App Store Connect** → *Apps* → **+** → *Nouvelle app* : plateforme iOS, nom « La Capote », langue français, identifiant de lot **`fr.lacapote.app`** (s'il n'est pas proposé, crée-le dans *Certificates, Identifiers & Profiles* → *Identifiers*), SKU au choix (par exemple `lacapote`).
3. App Store Connect → *Utilisateurs et accès* → *Intégrations* → *Clés d'API App Store Connect* → **+** : accès **Admin**. Note l'**ID de l'émetteur** (Issuer ID) et l'**ID de la clé**, et télécharge le fichier `.p8` (une seule fois possible).
4. Ton **Team ID** : https://developer.apple.com/account → *Membership details*.
5. Sur GitHub, *Settings → Secrets and variables → Actions*, ajoute :
   - `APPLE_TEAM_ID` : le Team ID ;
   - `ASC_KEY_ID` : l'ID de la clé ;
   - `ASC_ISSUER_ID` : l'ID de l'émetteur ;
   - `ASC_KEY_P8` : tout le contenu du fichier `.p8`, de `-----BEGIN PRIVATE KEY-----` à `-----END PRIVATE KEY-----`.
6. Onglet *Actions* → « Appli iOS » → **Run workflow**. Le build arrive dans TestFlight 10 à 30 minutes plus tard : installe l'appli TestFlight sur ton iPhone pour l'essayer.
7. Dans App Store Connect, remplis la fiche (description, captures d'écran, catégorie *Jeux → Cartes*, âge), l'adresse de confidentialité **`https://lacapote.alwaysdata.net/confidentialite.html`**, choisis le build et clique sur *Soumettre pour vérification*.

Ce qu'Apple vérifie et qui est déjà en place : suppression du compte dans l'appli (*Réglages → Compte*), page de confidentialité, pas de chiffrement spécial (`ITSAppUsesNonExemptEncryption = NO`), icône et écran de lancement.

Pour travailler sur un Mac : `npm run cap:ios -w apps/web` ouvre le projet dans Xcode.

## Pistes pour la suite

- Saisons avec remise à zéro douce et récompenses de rang
- Rejeu des parties et analyse coup par coup (« meilleur coup » calculé par simulation)
- Chat rapide, spectateurs, tournois Arena
- IA « Grand Maître » par simulation Monte-Carlo
- Détection de collusion en classé (paires de joueurs qui se retrouvent trop souvent)
