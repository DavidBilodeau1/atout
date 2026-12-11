# Fiche App Store — Atout 1.0

Tout ce qu'il faut entrer dans App Store Connect pour la version 1.0 (les 6 jeux, sans achat
intégré). Les textes sont prêts à copier ; les longueurs respectent les limites d'Apple
(vérifiées le 10 décembre 2026).

Langue principale : **Français (Canada)**. Deuxième langue : **Anglais (États-Unis)**.
Recommandé : ajouter aussi **Français (France)** avec le texte français, et **Anglais
(Canada)** et **Anglais (Royaume-Uni)** avec le texte anglais. Sinon, certains pays affichent
la langue principale (le français) aux anglophones.

**Remplissage automatique** : `store/asc.mjs` envoie tout ce qui suit (textes des 5 langues,
captures, catégorie, âge, prix, pays, notes pour la revue) depuis `store/listing.json`, par
l'API d'App Store Connect. Rien de privé n'est dans le dépôt (il est public) : le fichier
`.p8` est dans `~/.appstoreconnect/private_keys`, et ses identifiants (`ASC_KEY_ID`,
`ASC_ISSUER_ID`) ainsi que le contact pour la revue (`ASC_CONTACT_FIRST`, `_LAST`, `_PHONE`,
`_EMAIL`, jamais publié par Apple) sont dans `~/.appstoreconnect/atout.env`.

```bash
node store/asc.mjs check   # lecture seule
node store/asc.mjs fill    # écrit la fiche ; peut être relancé (remplace les captures)
node store/asc.mjs beta    # TestFlight externe : infos de test, groupe « Amis », revue bêta
```

Fait le 10 décembre 2026. L'API ne couvre pas la confidentialité de l'app ni le statut de
commerçant dans l'UE : ceux-là se font à la main.

---

## 1. Créer l'app (une seule fois)

1. Sur developer.apple.com → *Certificates, Identifiers & Profiles* → *Identifiers* → **+**
   → *App IDs* → *App* : description `Atout`, identifiant explicite **`app.atout.cards`**.
   Si Apple refuse cet identifiant (il a déjà servi avec ton équipe gratuite), prends
   `com.thegrimoireapp.atout` et dis-le-moi pour que je change l'app.
2. App Store Connect → *Apps* → **+** → *Nouvelle app* :
   - Plateformes : iOS
   - Nom : `Atout: Jeux de cartes`
   - Langue principale : Français (Canada)
   - Identifiant de lot : celui de l'étape 1
   - SKU : `atout-ios`
   - Accès utilisateur : Accès complet

## 2. Informations sur l'app

| Champ | Français (Canada) | Anglais (États-Unis) |
| --- | --- | --- |
| Nom (30) | `Atout: Jeux de cartes` | `Atout: Card Games` |
| Sous-titre (30) | `Six jeux entre amis, sans pub` | `Six games with friends, no ads` |
| Politique de confidentialité | `https://atout.thegrimoireapp.com/confidentialite/` | `https://atout.thegrimoireapp.com/en/privacy/` |

- **Catégorie** : principale *Jeux*, sous-catégories *Cartes* et *Famille*. Pas de catégorie
  secondaire.
- **Droits sur le contenu** : *Non, l'app ne contient ni ne montre de contenu de tiers*
  (illustrations originales ; polices sous licence libre OFL, intégrées).
- **Classement par âge** : répondre *Non* ou *Aucun* partout. Résultat attendu : **4+**.
  - Contrôles parentaux, vérification de l'âge : non.
  - Accès Web sans restriction : non.
  - Contenu généré par les utilisateurs : non (les inconnus ne voient jamais un texte écrit
    par un joueur : noms générés dans les parties publiques).
  - Messagerie, clavardage : non (seulement quelques émojis prédéfinis).
  - Publicités : non.
  - Jeux de hasard simulés, concours, coffres à butin : non (on joue pour des points, sans
    mise).
  - Violence, horreur, langage, alcool, drogues, contenu sexuel, thèmes médicaux : aucun.
- **Jeux pour enfants (Kids)** : non.

## 3. Prix et disponibilité

- Prix : **Gratuit**.
- Disponibilité : tous les pays et régions, **sauf la Chine continentale** (un jeu y exige
  une licence d'État, le numéro GameISBN).
- **Statut de commerçant dans l'UE** (*Digital Services Act*, dans *Business*) : déclarer
  **non-commerçant** pour la 1.0, puisque rien n'est vendu. À revoir avant l'achat intégré de
  la 1.1 (un commerçant doit alors afficher son adresse, son téléphone et son courriel).

## 4. Confidentialité de l'app

- *Collecte de données* : **Non, nous ne collectons pas de données depuis cette app.**
  C'est exact au sens d'Apple. Les données envoyées en ligne (surnom, avatar, coups) ne
  servent qu'à la partie en temps réel et sont effacées quand la table se ferme. Ni
  statistiques, ni pub, ni SDK de tiers, et pas de suivi (pas de demande ATT).
- URL de la politique : voir le tableau ci-dessus.

## 5. Version 1.0

| Champ | Français (Canada) | Anglais (États-Unis) |
| --- | --- | --- |
| Texte promotionnel (170) | voir ci-dessous | voir ci-dessous |
| Mots-clés (100) | `rami,rummy,multijoueur,famille,amis,société,classique,robots,course,joker,brelan,suite,soirée` | `rummy,multiplayer,family,friends,party,classic,bots,race,joker,crazy eights,deck,board,solo,road` |
| URL d'assistance | `https://atout.thegrimoireapp.com/soutien/` | `https://atout.thegrimoireapp.com/en/support/` |
| URL marketing | `https://atout.thegrimoireapp.com/` | `https://atout.thegrimoireapp.com/en/` |

- Droits d'auteur : `2026 David Bilodeau`
- Captures : iPhone 6,9 po (1320 × 2868), dans `store/screenshots/fr` et `store/screenshots/en`,
  dans l'ordre des noms de fichiers. Apple les réduit lui-même pour les plus petits iPhone.
- Pas d'iPad (l'app est pour iPhone seulement ; sur iPad, elle s'ouvre en mode iPhone).
- Pas de Game Center. Pas d'achat intégré dans cette version.
- Chiffrement : déjà déclaré dans l'app (`ITSAppUsesNonExemptEncryption = false`), donc pas
  de question à l'envoi.
- Publication : **manuelle** (*Publier manuellement cette version*), pour la sortir en même
  temps que la version Android.
- Infos pour la revue : tes coordonnées (nom, téléphone, courriel), **connexion non
  requise**, et la note ci-dessous (en anglais, pour l'équipe de revue).

### Texte promotionnel

FR :

> Six jeux de cartes à jouer seul contre des robots ou entre amis, avec un simple code. Gratuit, sans pub et sans compte : rien n’est collecté.

EN :

> Six card games to play alone against bots or with friends, using a simple code. Free, with no ads and no account: nothing is collected.

### Description — français

```
Six jeux de cartes dans une seule app, à jouer seul contre des robots ou en ligne avec tes amis. Pas de compte, pas de pub, et rien n’est collecté.

Les jeux

• Quitte ou Double : retourne des cartes et accumule les points… mais un seul doublon, et tu perds tout. Jusqu’où oseras-tu aller ?
• Dernière carte : vide ta main avant les autres. Gare aux +2, aux +4 et aux changements de couleur !
• La Grande Route : mille kilomètres jusqu’à l’arrivée. Fais rouler ta voiture et mets des bâtons dans les roues des autres : crevaisons, pannes d’essence, feux rouges… Seul ou en équipes.
• Rami Mission : chacun reçoit une mission secrète, des brelans, des suites… Réussis-la avant les autres. Les 2 et les jokers remplacent n’importe quelle carte.
• L’Escalier : monte les marches de 1 à 12 et sois le premier à vider ton talon.
• Paquet voleur : ramasse les cartes du centre… ou vole le paquet des autres !

Entre amis, en un instant

• Crée une table et partage son code : tes amis la rejoignent en quelques secondes.
• Envie de jouer tout de suite ? « En ligne » te place à une table publique du jeu de ton choix, ou « Partie rapide » à la première table ouverte, peu importe le jeu. Après 30 secondes, les places libres se remplissent de robots.
• Seul ? Joue contre des robots faciles, moyens ou difficiles, même sans réseau.
• De 2 à 8 joueurs selon le jeu.

Soigné jusqu’au bout des cartes

• Des cartes dessinées avec soin, des animations, des sons et des vibrations.
• Chaque jeu explique ses règles, et La Grande Route te dit à quoi sert chaque carte d’une simple touche.
• Une table claire, ou une table sombre pour jouer le soir.
• En français et en anglais.

Respectueux de ta vie privée

Atout est gratuit, sans publicité et sans compte. Ton surnom reste sur ton téléphone, et les inconnus ne voient jamais ce que tu écris : dans les parties publiques, chacun joue sous un nom d’animal. Aucune statistique, aucun pisteur.
```

### Description — anglais

```
Six card games in one app, to play alone against bots or online with your friends. No account, no ads, and nothing is collected.

The games

• Double or Nothing: flip cards and rack up points… but one duplicate and you lose it all. How far will you push your luck?
• Last Card: empty your hand before everyone else. Watch out for +2s, +4s and colour changes!
• The Open Road: a thousand kilometres to the finish. Keep your car rolling and throw a spanner in everyone else’s works: flat tires, empty tanks, red lights… Alone or in teams.
• Mission Rummy: everyone gets a secret mission, sets, runs… Complete yours before the others. 2s and jokers stand for any card.
• Staircase: climb the steps from 1 to 12 and be the first to empty your stock.
• Steal the Pile: pick up cards from the middle… or steal everyone else’s pile!

With friends, in a moment

• Create a table and share its code: your friends join in seconds.
• Want to play right now? “Online” seats you at a public table of the game you pick, or “Quick game” at the first open table, whatever the game. After 30 seconds, empty seats fill with bots.
• On your own? Play against easy, medium or hard bots, even offline.
• 2 to 8 players, depending on the game.

Polished down to the last card

• Carefully drawn cards, animations, sounds and haptics.
• Every game explains its rules, and The Open Road tells you what each card does with a single tap.
• A light table, or a dark one for evening games.
• In English and French.

Respectful of your privacy

Atout is free, with no ads and no account. Your nickname stays on your phone, and strangers never see what you type: in public games, everyone plays under an animal name. No analytics, no trackers.
```

### Note pour la revue (App Review Information → Notes)

```
Atout is a collection of six card games with original names and artwork, based on classic card-game mechanics. There is no account, no sign-in, no in-app purchase and no advertising.

How to test:
1. Launch the app and enter any nickname (it stays on the device).
2. "Play solo": pick a game, then "Start the game" to play against bots.
3. Online play can be tested by one person:
   - "Online": pick a game, or "Quick game" at the top for the first open table of any game; you are seated at a public table. After 30 seconds, empty seats fill with bots and the game starts.
   - "Create": opens a private table with a code that friends enter with "Join". You can add bots and start right away.
4. Each game's rules: the "Rules" link on its card in the game picker.

Online games go through our WebSocket game server (Cloudflare). It keeps a table only while it exists and stores nothing afterwards. Strangers never see player-typed text: in public games, players appear under generated animal names, and the only messages are a few preset emojis.
```

---

## Ce qui reste à faire avant d'envoyer en revue

Déjà fait le 10 décembre 2026 : le site est en ligne, la fiche est remplie par
`store/asc.mjs` (l'app a été créée sous le nom « Atout: Jeux de cartes », équipe XU5C3PMXMP),
le contact pour la revue est entré, atout@thegrimoireapp.com fait suivre les courriels (Email
Routing de Cloudflare, gratuit), et le build 2 est en revue bêta pour le groupe externe
« Amis » (lien public : https://testflight.apple.com/join/9fuWVhjs, actif après l'approbation).

1. **À la main dans App Store Connect** : la confidentialité de l'app (« Aucune donnée
   collectée »). Le statut de non-commerçant dans l'UE est déclaré (10 décembre 2026) ; pour
   la 1.1 avec l'achat intégré, passer Atout en commerçant (App Compliance → Digital
   Services Act).
2. **Build** : archiver puis téléverser avec `xcodebuild -exportArchive` (méthode
   app-store-connect, équipe XU5C3PMXMP) **avec le compte Apple connecté dans Xcode** : la clé
   d'API n'a pas le droit de signer dans le nuage. Ne jamais effacer `ios/build` (il contient
   le code généré par l'installation des pods) : mettre l'archive ailleurs.
3. **TestFlight** : l'essayer sur ton iPhone (en mode avion aussi : la description promet
   le solo sans réseau), puis l'associer à la version 1.0.0 et *Soumettre pour la revue*.
