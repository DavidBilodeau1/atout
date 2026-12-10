# Site d'Atout

Les pages publiques d'Atout, en français et en anglais, servies par Cloudflare
(Workers, fichiers statiques seulement) sur https://atout.thegrimoireapp.com :

| Page | Français | English |
| --- | --- | --- |
| Accueil | `/` | `/en/` |
| Confidentialité (URL de la fiche App Store / Play) | `/confidentialite/` | `/en/privacy/` |
| Soutien (URL de la fiche App Store / Play) | `/soutien/` | `/en/support/` |

Aucun script, aucun témoin, aucune police externe ; les journaux sont désactivés.

Voir en local : `npx wrangler dev -c apps/site/wrangler.jsonc` (depuis la racine du dépôt).
Publier : `npx wrangler deploy -c apps/site/wrangler.jsonc`. Le premier déploiement crée
l'enregistrement DNS du sous-domaine ; la racine thegrimoireapp.com n'est pas touchée.

Quand la politique change (par exemple à l'arrivée de l'achat intégré), changer la date
« En vigueur le » des deux pages et redéployer avant de publier la version de l'app.
