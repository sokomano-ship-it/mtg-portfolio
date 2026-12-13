# Module Valorisation relative V2 — MTG Portfolio

## Installation (Windows CMD)

Ce ZIP de mise à jour **remplace le ZIP V1**. Il est autonome : il n'est pas nécessaire
d'installer la V1. Extraire à la racine du projet mtg-portfolio2. Il a été préparé
à partir du ZIP d'origine transmis le 13 décembre 2026. Si les cinq fichiers
existants listés ci-dessous ont changé depuis, comparer les différences avant de
les remplacer. Sauvegarder ou committer les modifications en cours.

Placer le ZIP dans le dossier Documents puis exécuter :

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git status --short
tar -xf ..\mtg-portfolio-valorisation-relative-v2.zip
node --test backend\tests\relativeValuation.test.js backend\tests\relativeValuationPage.test.js
git add frontend/relative-valuation.html frontend/relative-valuation.css frontend/relative-valuation-model.js frontend/relative-valuation.js frontend/index.html frontend/admin.html frontend/market-observations.html frontend/edition-checklist.html vercel.json backend/tests/relativeValuation.test.js backend/tests/relativeValuationPage.test.js INSTALLATION-VALORISATION-RELATIVE.md
git diff --cached --stat
git commit -m "Add independent relative valuation module V2"
git pull --rebase origin main
git push origin main
```

Ne pas lancer un import Excel ou une migration de base pour ce module. Les workflows
existants se déclenchent normalement lors du push. Une fois GitHub Pages et Vercel
redéployés, ouvrir l'onglet « Valorisation relative ». Saisir le mot de passe
d'administration habituel si celui-ci n'est pas déjà mémorisé par le navigateur,
puis cliquer « Charger / actualiser ».

## Fichiers

Nouveaux :
- frontend/relative-valuation.html
- frontend/relative-valuation.css
- frontend/relative-valuation-model.js
- frontend/relative-valuation.js
- backend/tests/relativeValuation.test.js
- backend/tests/relativeValuationPage.test.js
- ce guide

Existants, changements ciblés uniquement :
- frontend/index.html, frontend/admin.html, frontend/edition-checklist.html : bouton de navigation.
- frontend/market-observations.html : bouton de navigation et présélection facultative
  d'une carte par lien. Les observations sont chargées par le bouton habituel.
- vercel.json : quatre nouvelles réécritures de fichiers statiques.

Aucun changement apporté aux fichiers de prix, scripts de valorisation, moteur
Bayes, données JSON, base SQLite, classeur Excel, code d'API, workflows ou stockage Turso.
Le module effectue deux GET authentifiés via l'API existante (stocks et observations /
cartes suivies) et lit data/watchlist.json. En mode historique, il lit en plus, à la
demande, les caches existants data/estimated-price-history.json et
data/tracked-price-history.json. Aucun POST, nouvel endpoint, nouvelle table,
nouvelle saisie manuelle ni dépendance. Les GET utilisent l'API telle qu'elle existe déjà.

## Périmètre et valeurs par défaut

- Cartes de la collection et cartes suivies dans l'administration. La liste suivie
  est lue en direct via l'API. Une observation de stock seule ne suffit pas si la
  carte n'est plus suivie ni possédée.
- Éditions dans la période d'Unlimited à Urza's Destiny, y compris les rééditions
  et éditions annexes de cette période si présentes dans les cartes suivies.
  Alpha, Beta, Power 9 exclus. Éditions italiennes désactivées par défaut.
- Prix estimé NM existant par défaut, EX accessible. OFFRES observées NM/EX et
  Trend direct de l'impression sont des modes secondaires.
- Stock total déclaré, toutes langues et tous états, sans foil ; un seul stock
  par impression. Aucun inventaire NM/EX n'est fabriqué.
- Langue automatique : langue sélectionnée lors du relevé lorsqu'elle est
  possédée/suivie ; sinon anglais, puis français, puis autre langue suivie.
  Possibilité de sélectionner une langue explicitement. Une courbe par édition
  **et langue du prix** ; les prix NM et EX ne sont jamais mélangés.
- Prix affichés de 5 à 500 € par défaut (modifiables). Échantillon de référence
  indépendant du filtre de prix et de l'affichage de la collection.

## Stocks semestriels (ou moins fréquents)

L'ancienneté maximale du stock est de 365 jours par défaut ; le filtre permet
90/180/270/365 jours. Le dernier stock est utilisé tel quel, jamais interpolé
ou augmenté/diminué en fonction des prix ou de la date. La confiance indicative
est affichée : 100 % jusqu'à 90 j, 80 % jusqu'à 180 j, 50 % jusqu'à 270 j,
25 % au-delà. Ces coefficients ne sont pas des probabilités et ne modifient ni
le stock ni le prix. Un stock de plus de 180 jours est marqué comme ancien dans
le graphique et son âge figure dans les classements.

Deux temporalités :

1. **Prix actuel / dernier stock** : le prix publié est lu dans la watchlist
   existante (export datant de 14 j maximum). Une estimation directe d'une
   impression est utilisable même sans observation manuelle. Pour une référence
   indirecte ou manuelle (FWB par exemple), une observation propre du même grade
   et de la même langue datant au plus de 365 j est nécessaire.
   Aucun Trend de substitution Revised n'est utilisé directement. Les offres
   observées actuelles doivent dater de 180 jours maximum. Le prix et le stock
   sont datés, avec le décalage affiché ; l'analyse est indicative.

2. **Prix à la date du relevé** : l'historique NM/EX existant est téléchargé
   uniquement lorsqu'on sélectionne ce mode. On associe le dernier snapshot du
   même grade/impression/langue à la date du stock (ou dans les 30 jours
   précédents), jamais après. Aucun fallback vers le prix estimé générique
   ni vers un prix futur. En mode offres observées, règle de 30 jours identique.
   La courbe est séparée par semestre en plus de l'édition et de la langue.
   Si aucun historique valable n'est disponible, la carte n'est pas classée dans
   ce mode ; utiliser « prix actuel » ou « offre observée » si disponible.
   Le Trend historique n'est pas proposé ici pour éviter une série de
   références non vérifiées.

## Indicateurs

- Classement vert/rouge si les données justifient une relation décroissante ;
  points bleus dans la bande, gris non classés. Au moins dix stocks positifs et des
  conditions de variation et de corrélation sont nécessaires. Calcul robuste Theil–Sen
  log-log ; bande multiplicative d'au moins ×1,30, ajustée à la dispersion.
- Classement séparé de faible stock à prix comparable : au moins trois autres cartes
  de la même cohorte, prix entre P/1,5 et P×1,5. Ratio inférieur ou égal à 2/3 du
  stock médian. Ce ratio est utile même si aucune courbe n'est défendable.
- Les points / lignes ouvrent un détail avec prix/source/date, stock/date, écart
  des dates, précédent relevé s'il existe, et accès au module Observations Marché.
- Aucun score de demande ni prime de tirage historique inventé. Les statistiques de
  ventes, decks et tirages fiables ne sont pas présentes dans l'export transmis.
  L'intégration éventuelle d'un indicateur de demande indépendant est à traiter
  après validation de sources vérifiables. Le signal actuel reste une présélection
  de cartes, pas une recommandation d'achat ni une juste valeur.

Les seuils sont exploratoires et non calibrés sur les ventes réelles. Une faible
disponibilité ne prouve pas la demande ni une sous-cotation. Un stock ancien peut
ne plus refléter le marché. La date d'export de prix ne garantit pas la date de
sa dernière transaction. Les tendances de stock ne prouvent pas les ventes.

## Vérification effectuée

- 39 tests Node.js sur 39 réussis (21 tests déjà présents + 18 nouveaux tests).
- Les tests couvrent le modèle, le stock zéro, les données manquantes, la séparation
  des langues/éditions, les prix de substitution, le périmètre exact des cartes
  suivies/possédées, les stocks anciens, l'absence de prix futur en mode historique,
  les requêtes GET uniquement et les contrôles d'interface en DOM simulé.
- Comparaison binaire des fichiers du ZIP initial : seuls les quatre pages et
  vercel.json ont été modifiés ; aucun autre fichier d'origine n'a changé.
- Vérification visuelle en navigateur réel non effectuée : Chromium local absent.
- Pas de validation avec les stocks Turso en production : ils ne sont pas inclus
  dans le ZIP initial et l'accès authentifié reste chez toi. Le module utilise les
  stocks réels à l'ouverture, sans aucun stock de démonstration.
