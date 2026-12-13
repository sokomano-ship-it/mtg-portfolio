# Module Valorisation relative V3 — MTG Portfolio

## Installation (Windows CMD)

Ce ZIP incrémental nécessite le module V2 déjà installé. Il remplace uniquement
les quatre fichiers du module, ses deux fichiers de tests et ce guide.
Aucune page de navigation, réécriture Vercel ou donnée existante n'est remplacée.
Sauvegarder ou committer les modifications en cours avant extraction.

Placer le ZIP dans le dossier Documents puis exécuter dans CMD :

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git status --short
tar -xf ..\mtg-portfolio-valorisation-relative-v3.zip
node --test backend\tests\relativeValuation.test.js backend\tests\relativeValuationPage.test.js
git add frontend/relative-valuation.html frontend/relative-valuation.css frontend/relative-valuation-model.js frontend/relative-valuation.js backend/tests/relativeValuation.test.js backend/tests/relativeValuationPage.test.js INSTALLATION-VALORISATION-RELATIVE.md
git diff --cached --stat
git commit -m "Improve relative valuation with edition-adjusted model V3"
git pull --rebase origin main
git push origin main
```

Si des modifications sans rapport avec ce module sont déjà indexées, les traiter
séparément avant le commit. Ne pas poursuivre si les tests échouent ou si le
rebase rencontre un conflit.

Ne pas lancer un import Excel ou une migration de base pour ce module. Les workflows
existants se déclenchent normalement lors du push. Une fois GitHub Pages et Vercel
redéployés, ouvrir l'onglet « Valorisation relative ». Saisir le mot de passe
d'administration habituel si celui-ci n'est pas déjà mémorisé par le navigateur,
puis cliquer « Charger / actualiser ».

## Fichiers

Fichiers modifiés par le ZIP V3 :
- frontend/relative-valuation.html
- frontend/relative-valuation.css
- frontend/relative-valuation-model.js
- frontend/relative-valuation.js
- backend/tests/relativeValuation.test.js
- backend/tests/relativeValuationPage.test.js
- ce guide

Les boutons de navigation et les réécritures Vercel de la V2 sont conservés
sans modification.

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
  Possibilité de sélectionner une langue explicitement. Le mode intra-édition conserve une courbe par édition et langue du prix.
  Le mode global ajusté tient compte de ces effets ; les prix NM et EX ne sont
  jamais mélangés.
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
   impression est utilisable même sans observation manuelle. Une estimation publiée indirecte ou manuelle (FWB par exemple) est également
   utilisable, mais marquée comme peu étayée en l’absence d’observation propre du
   même grade/langue datant de 365 j maximum. Les prix avec score de confiance
   inférieur à 50, lorsqu’il est connu, sont aussi signalés. On peut exclure ces
   estimations de l’analyse en décochant la case correspondante.
   Aucun Trend de substitution Revised n'est utilisé directement. Les offres
   observées actuelles doivent dater de 180 jours maximum. Le prix et le stock
   sont datés, avec le décalage affiché ; l'analyse est indicative.

2. **Prix à la date du relevé** : l'historique NM/EX existant est téléchargé
   uniquement lorsqu'on sélectionne ce mode. On associe le dernier snapshot du
   même grade/impression/langue à la date du stock (ou dans les 30 jours
   précédents), jamais après. Aucun fallback vers le prix estimé générique
   ni vers un prix futur. En mode offres observées, règle de 30 jours identique.
   Les courbes sont toujours séparées par semestre ; le mode intra-édition
   les sépare également par édition et langue.
   Si aucun historique valable n'est disponible, la carte n'est pas classée dans
   ce mode ; utiliser « prix actuel » ou « offre observée » si disponible.
   Le Trend historique n'est pas proposé ici pour éviter une série de
   références non vérifiées.

## Trois modes de comparaison

- **Global ajusté, par défaut** : toutes les éditions et langues éligibles
  contribuent à une référence commune avec une pente décroissante robuste
  estimée à l'intérieur des groupes édition/langue. Puis les différences de
  niveau entre langues et éditions sont estimées à partir des résidus. L'effet
  des petits échantillons est rapproché de zéro (rétrécissement partiel,
  poids n/(n+12) pour les langues et interactions, n/(n+8) pour les éditions).
  Ces paramètres exploratoires évitent de surajuster les petites éditions.
  L'effet n'indique pas un tirage historique ni un lien causal.
  Une édition avec peu de relevés peut obtenir des signaux, avec une confiance
  limitée et uniquement si la relation commune et le support de stocks sont
  suffisants.
- **Global brut** : toutes éditions confondues sans correction. Diagnostic
  à comparer au modèle ajusté, pas un classement prioritaire.
- **Intra-édition/langue** : modèle V2 conservé.

En global ajusté, l'axe de prix affiche le prix normalisé (prix source divisé par
le facteur édition/langue). Le tableau, le détail de la carte et la référence
dans la monnaie réelle restent en euros non normalisés. Le facteur peut être
consulté ; filtrer l'affichage sur une édition ne recalcule pas le modèle.

## Indicateurs

- Classement vert/rouge si les données justifient une relation décroissante ;
  bleus dans la bande, gris non classés. Calcul robuste log-log. Minimum 10
  stocks positifs, 5 stocks distincts, amplitude de stock ≥ 2 et corrélation
  de rang ≤ -0,25 (au sein des groupes pour le modèle ajusté).
  Dans le modèle ajusté, les groupes contributifs à la pente ont au moins
  3 stocks distincts et une amplitude ≥ 1,5. La médiane pondérée des pentes
  des groupes limite l'influence des très grandes éditions.
- Bande robuste d'au moins ×1,30, ajustée à la dispersion. Au moins trois
  autres stocks comparables (entre un tiers et trois fois le stock).
  Les stocks nuls ne sont pas classés. Si la relation ajustée n'est pas
  défendable, aucun classement sur ce modèle n'est produit.
- Classement distinct de faible stock à prix comparable : au moins trois autres
  cartes à prix entre P/1,5 et P×1,5, ratio de stock ≤ 2/3 de la médiane.
  Le groupe édition/langue est privilégié ; le modèle ajusté peut emprunter
  des comparables à prix normalisé au reste de l'échantillon si nécessaire.
- Les détails affichent la source de prix, le score de confiance du prix
  lorsqu'il existe, l'ancienneté, le facteur ajusté, les effectifs de référence
  et le signal intra-édition lorsqu'il peut être calculé.
- Aucun score de demande ni prime de tirage historique inventé. Les statistiques
  de ventes, decks et tirages fiables ne sont pas présentes dans l'export transmis.
  Le signal reste une présélection de cartes, pas une recommandation d'achat ni
  une estimation de juste valeur.

Les seuils sont exploratoires et non calibrés sur les ventes réelles. Une faible
disponibilité ne prouve pas la demande ni une sous-cotation. Un stock ancien peut
ne plus refléter le marché. La date d'export de prix ne garantit pas la date de
sa dernière transaction. Les tendances de stock ne prouvent pas les ventes.

## Vérification effectuée

- 44 tests Node.js sur 44 réussis (21 tests d'origine et 23 tests du module).
- Tests du modèle, rétrécissement des petites éditions, relation intra-groupes,
  absence de confusion entre semestres, stocks et prix invalides, faibles
  estimations, conservation des prix sources et filtrage de l'interface.
- Requêtes GET uniquement, contrôles d'interface en DOM simulé.
- ZIP V3 limité aux 7 fichiers du module et de sa documentation. Aucun
  fichier d'origine de calcul de prix ni donnée modifié.
- Vérification visuelle en navigateur réel non effectuée : Chromium local absent.
- Pas de validation avec les stocks Turso en production : ils ne sont pas inclus
  dans le ZIP initial et l'accès authentifié reste chez toi. Le module utilise les
  stocks réels à l'ouverture, sans aucun stock de démonstration.
