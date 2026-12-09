# Atout

Jeux de cartes entre amis, sur un paquet classique (A, 2–10, J, Q, K, jokers).
Application mobile iOS + Android, sans compte : parties en ligne entre amis (code de salle) ou avec
n'importe qui (« En ligne »), et en solo contre des bots.

Quatre jeux :

- **Quitte ou Double** — on retourne des cartes une à une ; un doublon et on perd tout.
- **Dernière carte** — on vide sa main en suivant la sorte ou la valeur ; les figures font mal.
- **L'Escalier** — on monte des escaliers de l'As à la Dame pour vider son talon.
- **Paquet voleur** — on ramasse les cartes du centre, ou on vole le paquet des autres.

Dernière carte et L'Escalier sont des versions libres de droits de jeux connus, jouées avec un paquet
ordinaire : les cartes spéciales portent un symbole dessiné par l'app.

## Principes

- **Aucune donnée utilisateur.** Pas de compte, pas de courriel, pas d'analytics, pas de rapports de plantage.
  Le profil (nom, avatar, réglages) reste sur le téléphone. Le serveur ne garde que l'état des salles en cours :
  une salle est effacée 3 min après le départ du dernier joueur, 30 min après la dernière déconnexion,
  ou après 6 h sans activité. Les journaux Cloudflare sont désactivés.
  Pour les parties publiques, le serveur ne connaît que les tables ouvertes : code, jeu, nombre de places et heure.
  À une table publique, personne ne voit le surnom des autres : chacun apparaît sous le nom de son avatar
  (« Renard corail »), le serveur n'envoie jamais les surnoms.
- **100 % gratuit.** Aucun achat, aucune pub. Le serveur tient dans l'offre gratuite de Cloudflare.
- **Hors-ligne en solo.** Contre les bots, la partie tourne sur le téléphone, sans réseau.
- Polices et sons sont inclus dans l'app : rien n'est téléchargé à l'exécution.

## Structure

```
packages/engine   Moteur commun (TypeScript pur) : cartes, hasard, contrat d'un jeu,
                  protocole client/serveur, RoomHost (salle, sièges, bots, minuteries)
packages/games    Les règles de chaque jeu (une implémentation de GameDefinition)
apps/server       Serveur Cloudflare Workers + Durable Objects (une instance par salle)
apps/mobile       App Expo (React Native) : écrans, animations, sons, FR/EN
```

Le même `RoomHost` fait tourner une salle en ligne (dans le Durable Object) et une partie solo
(dans le téléphone, via `LocalConnection`). Les règles d'un jeu ne savent rien du réseau.

Le serveur fait autorité : il mélange, valide chaque action, joue les bots et n'envoie à chacun
que ce qu'il a le droit de voir. Chaque action produit une suite d'**étapes** (`{event, view}`) que
l'app rejoue une à une, chacune le temps de son animation.

## Développer

Prérequis : Node 22 ou plus récent ; pour construire l'app iOS soi-même, Xcode 26.4 ou plus récent (exigence d'Expo SDK 58).

```bash
npm install
npm test            # règles, bots, salles (vitest)
npm run typecheck   # tous les paquets

npm run server      # serveur local, port 8787, visible sur le réseau local (wrangler dev)
npm run mobile      # Expo : i = simulateur iOS, a = émulateur Android, w = navigateur
```

En développement, l'app trouve le serveur sur la même machine que Metro (port 8787).
Un téléphone physique (avec Expo Go) doit être sur le même réseau Wi-Fi.

Autres vérifications utiles :

```bash
cd apps/mobile && npx expo lint && npx expo-doctor
```

## Ajouter un jeu

1. **Règles** — `packages/games/src/<mon-jeu>/` : implémenter `GameDefinition`
   (`packages/engine/src/game.ts`) : `setup`, `start`, `awaiting`, `validate`, `apply`, `view`,
   `bot`, `eventDuration`, `isOver`, `standings`… Choisir le paquet avec `buildDeck`
   (rangs, couleurs, jokers, cartes bonus propres au jeu). Écrire des tests avec un paquet truqué
   (voir `quitte-ou-double/rules.test.ts`) et une simulation de parties entières entre bots.
2. **Enregistrer** le jeu dans `packages/games/src/index.ts` (`GAMES`). Le serveur le connaît alors.
3. **Interface** — `apps/mobile/src/games/<mon-jeu>/` : un `GameUI` (`apps/mobile/src/games/types.ts`)
   avec la table, les règles, les options de salle et, si besoin, des emblèmes pour les cartes spéciales.
   L'ajouter à `apps/mobile/src/games/registry.ts`. Textes FR/EN dans un `strings.ts`.

Les composants communs sont dans `apps/mobile/src/components` (cartes avec dos et retournement,
boutons, feuilles, avatars, effets) et les jetons de design dans `apps/mobile/src/theme/tokens.ts`.

## Mettre en ligne

### Serveur (Cloudflare, gratuit)

En production : `https://atout-server.atout-server.workers.dev`. Pour publier une nouvelle version :

```bash
cd apps/server
npx wrangler deploy
```

### App

L'app lit l'adresse du serveur dans `EXPO_PUBLIC_SERVER_URL` au moment de la construction :
les builds de production la prennent dans `apps/mobile/.env.production` (non versionné) ; en développement,
l'app utilise le serveur local. Pour un nouveau clone :

```bash
echo "EXPO_PUBLIC_SERVER_URL=https://atout-server.atout-server.workers.dev" > apps/mobile/.env.production
```

Installer une version Release sur un iPhone en mode développeur (branché ou sur le même Wi-Fi) :

```bash
cd apps/mobile
npx expo prebuild -p ios        # régénère ios/ (jamais modifié à la main)
cd ios
xcodebuild -workspace Atout.xcworkspace -scheme Atout -configuration Release \
  -destination "id=<UDID de l'iPhone>" -derivedDataPath build -allowProvisioningUpdates build
xcrun devicectl device install app --device <UDID> build/Build/Products/Release-iphoneos/Atout.app
```

(`xcrun devicectl list devices` donne l'UDID.) La première fois, il faut faire confiance au profil
de développeur sur l'iPhone (Réglages > Général > VPN et gestion de l'appareil).
Avec un compte Apple gratuit, l'app installée expire au bout de 7 jours : il suffit de la réinstaller.
Pour les magasins, `npx eas build` (offre gratuite d'Expo) construit dans le nuage.

Publier sur les magasins demande un compte développeur : Apple (99 $ US/an) et Google Play
(25 $ US une fois). L'app elle-même reste gratuite.

Pour les fiches des magasins : l'app ne collecte aucune donnée (« Data Not Collected » sur l'App Store,
aucune donnée collectée ni partagée sur Google Play). Elle ne demande aucune autorisation à l'utilisateur.

## Quitte ou Double — règles

Paquet de 66 cartes, où chaque valeur a autant d'exemplaires que de points : un 1, deux 2,
trois 3… dix 10, plus trois cartes de chaque effet (Retourne 3, Gel, Seconde chance) et deux Doubles.
Les cartes sont affichées sans sortes : un chiffre de 1 à 10, chaque valeur dans sa couleur ; les cartes
spéciales ne portent que leur symbole. (Sous le capot ce sont As–10, Valets, Dames, Rois et Jokers.)

- À son tour, on **retourne** une carte ou on **s'arrête** et on garde ses points de la manche.
- Un **doublon** (deux cartes de même valeur) : on saute et on marque 0 pour la manche.
- **7 valeurs différentes** : la manche s'arrête aussitôt, +15 points.
- **Retourne 3** (Valet) : le joueur choisi doit retourner 3 cartes d'un coup.
- **Gel** (Dame) : le joueur choisi s'arrête tout de suite et garde ses points.
- **Seconde chance** (Roi) : annule un doublon (une seule à la fois).
- **Double** (Joker) : double les points de la manche (deux jokers : ×4).
- Le premier à atteindre l'objectif (200 par défaut) à la fin d'une manche gagne.

## Dernière carte — règles

2 à 8 joueurs, 7 cartes chacun. Un paquet de 54 cartes jusqu'à 4 joueurs, deux paquets (108) à partir de 5.
Les sortes sont affichées comme des **couleurs**, sans leurs symboles : rouge (cœurs), bleu (carreaux),
vert (trèfles), jaune (piques). Les cartes 2–10 montrent leur chiffre ; les cartes spéciales, leur symbole.

- À son tour, on joue une carte de la **même couleur** ou du **même chiffre ou symbole** que le dessus de la défausse.
  Sinon (ou si on préfère), on **pioche** une carte ; si elle se joue, on peut la poser tout de suite.
- **Passe** (Valet) : le joueur suivant passe son tour.
- **Demi-tour** (Dame) : le sens du jeu s'inverse (à deux, on rejoue).
- **+2** (Roi) : le suivant pioche 2 cartes et passe son tour.
- **Change de couleur** (As) : se pose sur tout ; on choisit la couleur à jouer.
- **+4** (Joker) : se pose sur tout ; on choisit la couleur, le suivant pioche 4 cartes et passe son tour.
- Il faut annoncer **« Dernière carte ! »** en jouant son avant-dernière carte, sinon on pioche 2 cartes.
- Celui qui vide sa main marque les cartes restées chez les autres : 2–10 leur valeur, Passe, Demi-tour et +2 : 20,
  Change de couleur et +4 : 50. Le premier à l'objectif gagne : 100 points par adversaire,
  200 au minimum (réglage « Auto »), ou 100, 200, 300 ou 500 au choix dans le salon.
- **Cumul** (option du salon, désactivé par défaut) : on peut répondre à un +2 par un +2 ou un +4,
  et à un +4 par un +4 ; le premier qui ne répond pas pioche le total et passe son tour.

## L'Escalier — règles

2 à 6 joueurs, trois paquets de 54 cartes (162), affichés sans sortes : des cartes de **1 à 12**
(As = 1, Valet = 11, Dame = 12 ; douze de chaque) avec une couleur par tranche, et 18 **cartes libres ★**
(les Rois et les Jokers) qui remplacent n'importe quelle valeur.

- Chacun a un **talon** face cachée (10, 20 ou 30 cartes, au choix dans le salon ; 20 au plus
  à partir de 4 joueurs) dont seule la carte du dessus est visible.
- Au centre, jusqu'à **4 escaliers** communs : chacun commence par un 1 et monte d'une marche
  jusqu'à 12, puis disparaît.
- À son tour, on complète sa main à 5 cartes, puis on pose autant de cartes qu'on veut sur les
  escaliers : de sa main, du dessus de son talon ou d'une de ses 4 défausses. Main vide : on repioche 5.
- On finit son tour en posant une carte de sa main sur une de ses défausses.
- Le premier à vider son talon gagne.
- Si un tour de table complet passe sans qu'aucune carte ne bouge, les défausses et les escaliers
  terminés sont remélangés dans la pioche, et on reprend.

## Paquet voleur — règles

2 à 6 joueurs, un paquet de 52 cartes. 4 cartes chacun et 4 cartes face visible au centre.

- À son tour, on joue une carte :
  - même valeur qu'une ou plusieurs cartes du centre : on les ramasse toutes sur son paquet ;
  - même valeur que le dessus du paquet d'un adversaire : on lui **vole tout son paquet** ;
  - sinon, la carte reste au centre.
- Prendre est obligatoire ; si plusieurs prises sont possibles, on choisit.
- Mains vides : on redonne 4 cartes à chacun. Quand la pioche est épuisée, le plus gros paquet gagne.
