# ♠♥ Belote Arena

Belote en ligne **compétitive**, pensée comme une plateforme d'échecs : parties classées en temps réel, cote **Glicko-2** par cadence, rangs, classement, profils, historique et statistiques détaillées. Une seule base de code pour le **web**, l'**appli installable (PWA)** et les **applis Android / iOS (Capacitor)**.

## Ce qui est déjà là

**Le jeu**
- Belote classique à 4, en 2 équipes. Retourne et 2 tours d'enchères, puis distribution 3+2 / 3.
- Règles officielles du jeu de la carte : fournir, monter à l'atout, couper, surcouper ou sous-couper, défausse libre si le partenaire est maître.
- Belote-rebelote annoncée automatiquement, dix de der, capot (252), dedans, litige (points en suspens pour la donne suivante).
- IA qui compte les cartes, déduit les coupes et « charge » son partenaire maître (deux niveaux de jeu, trois profils d'enchères).

**La compétition**
- **Glicko-2**, l'algorithme utilisé par les grands sites d'échecs : cote, fiabilité (RD) et volatilité. Il est adapté au 2 contre 2 (écart moyen entre les deux équipes, mais ampleur personnelle selon ton RD).
- Une cote par cadence : **Blitz** (501 pts, 8 s par coup), **Rapide** (1001 pts, 15 s), **Classique** (1001 pts, 30 s).
- Cote provisoire « ? » au début. Le RD remonte en cas d'inactivité.
- 9 rangs, de Bois à Légende, avec barre de progression, promotions et rétrogradations.
- Avant chaque partie classée, l'aperçu « +X / −Y » s'affiche, comme aux échecs.
- File d'attente par cadence, appariement par cote avec une fenêtre qui s'élargit (±100, puis +20 par seconde). Les équipes sont équilibrées : le plus fort joue avec le plus faible.
- Anti-abandon : quitter une partie classée compte comme une défaite, et le partenaire ne perd pas de points.
- Classement par cadence, profils avec courbe de cote, record, % de contrats réussis, capots, belotes, plis par donne et dernières parties.

**La fluidité**
- Cartes animées (motion) : la carte part de ta main vers le pli, les plis sont ramassés vers le gagnant, les donnes sont distribuées.
- **Pré-sélection** (comme un pré-coup aux échecs) : touche une carte avant ton tour, elle part dès que c'est à toi.
- Chrono visuel autour de l'avatar, sons synthétisés, vibration à ton tour, raccourcis clavier (1-8, Espace).
- Reconnexion automatique : tu retrouves ta table après une coupure. En cas d'absence, l'IA joue pour toi et le bouton « Je suis là » te rend la main.
- Tables privées avec code à 5 lettres, complétées par l'IA si besoin.
- Entraînement hors-ligne contre l'IA, avec sa propre cote d'entraînement.

**La sécurité**
- Le serveur fait autorité : un client ne reçoit **que sa propre main**, et toutes les actions sont validées côté serveur.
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

Variables d'environnement : `PORT` (3001), `DB_FILE` (`/data/belote.db`), `APP_SECRET` (signature des jetons ; générée et gardée à côté de la base si absente), `WEB_DIST`.

## Appli téléphone

1. **PWA** (déjà prête) : ouvre le site sur ton téléphone, puis « Ajouter à l'écran d'accueil ». L'appli est plein écran, avec son icône et un chargement hors-ligne.
2. **Android / iOS natifs (Capacitor)**, pour le Play Store et l'App Store :

```bash
cd apps/web
```

```bash
VITE_SERVER_URL=https://ton-serveur.fly.dev npx vite build
```

```bash
npx cap add android
```

```bash
npx cap sync android && npx cap open android
```

Côté iOS, c'est la même chose avec `ios`, mais il faut un Mac avec Xcode.

## Pistes pour la suite

- Coinche / contrée (enchères 80 à 160, coinche, surcoinche) avec une cote séparée
- Annonces (tierce, cinquante, cent, carrés)
- Saisons avec remise à zéro douce et récompenses de rang
- Rejeu des parties et analyse coup par coup (« meilleur coup » calculé par simulation)
- Amis, chat rapide, spectateurs, tournois Arena
- IA « Grand Maître » par simulation Monte-Carlo
- Détection de collusion en classé (paires de joueurs qui se retrouvent trop souvent)
