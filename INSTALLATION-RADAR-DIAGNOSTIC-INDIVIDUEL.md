# MTG Portfolio — diagnostic individuel de rattrapage et affichage 7 jours
Correctif différentiel basé sur le ZIP radar stocks/statistiques déjà installé (22 décembre 2026). Ne remplacez pas votre projet entier.

## Installation Windows CMD
Extraire à la racine de C:\Users\sokom\Documents\mtg-portfolio2. Les fichiers existants listés dans le ZIP peuvent être remplacés ; conserver tous les autres fichiers et données.

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git status --short
git add .gitignore backend/analytics/radarCatchup.js backend/updateExternalMarketRadar.js backend/tests/radarCatchup.test.js backend/tests/summarySevenDayFallback.test.js frontend/index.html frontend/script.js frontend/style.css frontend/radar-catchup.js INSTALLATION-RADAR-DIAGNOSTIC-INDIVIDUEL.md
git diff --cached --stat
git commit -m "Add individual radar catch-up diagnostics and restore weekly display"
git pull --rebase --autostash origin main
git push origin main
```
Si le rebase signale un conflit, ne pas forcer le push. Le workflow **Daily Portfolio Update and Pages Deploy** se déclenche sur push, reconstruit le diagnostic avec les historiques Turso et récupère les taux historiques auprès de Frankfurter. Le workflow **Sync Collection from Excel** contient déjà la reconstruction Radar depuis le correctif précédent. En cas de besoin relancer le quotidien manuellement via Actions.

Le classeur uploads/collection.xlsx, les relevés de stock, le moteur NM/EX, l'apprentissage, les modèles FBB/FWB/italiens et le score ou les alertes existants ne sont pas modifiés. Le diagnostic reste indépendant. Aucun graphique supplémentaire, aucune suppression historique ou filtre de prix extrême.

## Diagnostic individuel
Dans Radar d'achat, cliquer sur le nom d'une carte ou ouvrir le volet « Diagnostic individuel — potentiel de rattrapage US/EU », puis rechercher la carte et choisir son édition. Le diagnostic général reste disponible, replié par défaut. Le nouveau fichier radar-catchup.json est généré au déploiement, ignoré par Git et chargé uniquement à la demande. Aucune saisie supplémentaire. Si le service FX est indisponible, le radar habituel reste opérationnel et le nouveau volet indique son indisponibilité ; pas de conversion historique au taux courant.

- Comparaison du Trend Cardmarket et du prix retail TCGplayer converti en euros à partir d'un taux FX historique. Dates de cotation réelles affichées.
- Écart US/EU actuel, écart médian historique de la carte, percentile, scénario de retour à la médiane (prix US constant, non une prévision), nombre de jours comparables (minimum 30 pour calculer la médiane).
- Signal fixe : prix européen ≥ 5 €, prime US ≥ 40 %, tendance US 30 j ≥ 10 %, US 14 j ≥ 0 %, Europe 30 j ≤ 5 %. Les seuils sont des hypothèses exploratoires et non optimisées, indépendantes du score existant. Ce test n'est pas appliqué aux cartes qui ne réunissent pas les conditions.
- Pour chaque horizon 14/30/60 j : signal général et signal parmi des cartes à la fois proches en prix (½–2× le prix européen de la carte) et en écart (±20 points de pourcentage de sa prime). Sensibilités optionnelles : prix seul, écart seul, même édition et bloc (Urza, Tempest, Mirage, Ice Age).
- Témoins appariés par même édition, date et prix initial entre ½ et 2×, sans signal, jusqu'à 5 autres noms, minimum 3 témoins avec issue observable. Le nom de la carte sélectionnée est exclu des signaux et des témoins, afin de séparer sa propre performance du test de comparables. Échantillonnage hebdomadaire ; les horizons doivent être complètement observables jusqu'à J+2, sans épisodes chevauchants pour une impression sur un horizon. Une langue représentative et des produits non partagés entre impressions. Les variantes douteuses et sources ambiguës ne sont pas testées.
- Nombre de cas, noms et dates, hausse médiane de la cote Europe, médiane des témoins, excès apparié médian par nom, fréquence de hausse ≥10 %, fréquence de rattrapage réel (Europe monte ET écart se réduit). IC 95 % indicatif via bootstrap par nom et test des signes bilatéral par nom (non confirmatoire, dépendances temporelles et tests multiples). Les échantillons de moins de 10 noms ou 3 dates sont signalés insuffisants, sans IC ni p-value présentés.
- Affichage facultatif de jusqu'à huit cas proches à 30 jours, sélectionnés sur les caractéristiques initiales, jamais sur le rendement futur. Historique propre de la carte : nombre d'épisodes passés terminés, médiane et dernier résultat, séparés du test des témoins. Les comparables proches, pas les seuls résultats généraux, déterminent la lecture affichée.
- Derniers relevés de stock déjà disponibles, absence de variation explicite lorsqu'il n'y en a qu'un. Ne change pas le score, ne corrige pas et n'invente pas les stocks.
- Les limites du diagnostic sont affichées : biais de sélection/survivance, chocs communs, seuils et échantillons exploratoires, pas de validation hors échantillon, pas de volumes vendus ni de frais, pas de prix NM/EX. Le scénario de retour à la médiane est conditionnel au prix US constant.

### Vérification sur les données publiées au 22/12/2026
Diagnostic exécuté localement sur external-market-history.json publié et les taux de change journaliers du même service (0,93397 EUR/USD le 21 décembre). 2 419 impressions propres et 16 signaux actifs. Pour Treachery (Urza's Destiny) : US 50,10 €, Europe 31,49 €, prime +59,1 %, médiane historique +33,0 %, percentile 94,7, scénario 37,66 € (+19,6 %). Avec exclusion du nom de la carte des signaux et témoins et maturation complète des horizons :
| Cohorte | 30 jours : cas | Excès médian | 60 jours : cas | Excès médian |
|---|---:|---:|---:|---:|
| Général | 49 | +5,4 pts | 28 | +12,1 pts |
| Proche prix et écart | 6 | -3,8 pts | 4 | -2,8 pts |

Les IC exploratoires du signal général sont [1,2 ; 9,0] à 30 jours et [2,8 ; 23,3] à 60 jours. Les échantillons proches sont insuffisants. Le signal est présent mais ne démontre PAS une hausse individuelle de Treachery. Seul un épisode propre a un résultat mature à 14 jours (-3,4 %), aucun à 30/60 j. Légères différences avec l'analyse manuelle précédente car l'algorithme final exclut le nom de Treachery des témoins et sélectionne des comparables proches à partir d'un même appariement fixé.

## Correctif du 7 jours
Contrôle des exports publics 22 décembre : aucun point au 15/12 dans portfolio-history.json ; estimated-price-history.json a également zéro observation datée du 15/12 (4 176 le 14 et 4 198 le 16). Le code de la répartition par catégorie/édition imposait exactement J−7. Le 22 décembre, J−7 est le 15, absent : toute la colonne était vide. Le backend continue de disposer de prix antérieurs. On ne peut pas savoir si des sauvegardes Turso du 15 sont récupérables sans inspecter les données privées ; aucun point de cette date n'a été reconstitué artificiellement.

Pour les deux tableaux de répartition, si J−7 existe, aucun changement ; sinon chercher un vrai point antérieur dans les 2 jours précédant J−7, et utiliser cette même date réelle pour prix historiques et périmètre. Afficher sous le pourcentage « Réf. 14/12 · 8 j » (au 22/12). Au-delà de 2 jours ou avant le démarrage du modèle, garder le tiret. Les autres horizons et le modèle de prix restent inchangés. Cette correction cible les tableaux catégories et éditions, pas une création d'un snapshot manquant ni un recalcul des autres KPI.

## Tests
```cmd
node --test backend/tests/*.test.js
```
142 tests passés, dont tests d'identités et de prix existants, diagnostic avec taux historiques et sans données inventées, clic de carte simulé, et régression 7 jours sur dates manquantes. Calcul exécuté sur l'export réel du 22 décembre. Pas de déploiement GitHub réel ni d'accès aux écritures Turso dans cet environnement.
