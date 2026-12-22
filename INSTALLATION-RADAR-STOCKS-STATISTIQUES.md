# Radar d'achat — corrections, relevés de disponibilité et diagnostic statistique
Version du projet fournie le 22 décembre 2026. ZIP différentiel : il ne remplace que les fichiers indiqués ci-dessous.

## Installation (Windows CMD)
Fermer Excel si le classeur est ouvert. Vérifier git status et extraire le ZIP à la racine de C:\Users\sokom\Documents\mtg-portfolio2 en acceptant de remplacer les fichiers listés. Ne pas supprimer le dossier, la base, le classeur, ni les autres changements locaux.

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git status --short
git add .gitignore .github/workflows/sync-collection.yml backend/analytics/radarStock.js backend/analytics/radarIdentity.js backend/analytics/radarBacktest.js backend/updateExternalMarketRadar.js backend/sendAlerts.js backend/tests/marketStockPages.test.js backend/tests/radarEnhancement.test.js frontend/admin.html frontend/api-adapter.js frontend/index.html frontend/script.js frontend/style.css frontend/radar-backtest.js INSTALLATION-RADAR-STOCKS-STATISTIQUES.md
git diff --cached --stat
git commit -m "Add sparse stock tracking and radar statistical diagnostics"
git pull --rebase --autostash origin main
git push origin main
```

Si le pull/rebase échoue ou signale un conflit, **ne pas lancer le push** ni de push forcé. Résoudre le conflit ou demander assistance. Le classeur uploads/collection.xlsx n'est pas ajouté par ces commandes ; l'autostash permet de conserver les modifications locales non commitées.

Le push déclenche le workflow Pages. Lancer ensuite manuellement **Daily Portfolio Update and Pages Deploy** via GitHub > Actions > Run workflow (pas seulement une reconstruction sur push) : le premier passage complet rétablit les identités des variantes depuis MTGJSON/Cardmarket. Attendre la fin avant de rafraîchir le site. Le workflow Sync Collection from Excel reconstruit désormais aussi l'enrichissement en lecture seule avant son déploiement, sans écraser un radar enrichi par un radar vide.

## 1. Saisie 1c, sans nouvelle interface
- Première phase stricte : toutes les impressions explicitement suivies dans Administration, quel que soit leur prix ou s'il manque, + impressions possédées dont la référence est > 5 €. Une même impression multilingue n'est comptée qu'une fois ; les V.1/V.2/etc. dans les noms restent distinctes. Les cartes de collection non suivies sous le seuil ne font pas partie du premier recensement. Les premiers relevés commencent par les références les plus chères. S'il en reste moins de cinq, ne pas compléter avec des relectures.
- Quand le premier recensement est terminé : signal américain précédant l'Europe, hausse US 1j ou hausse soutenue, hausse européenne forte ou hausse des deux marchés (relevé précédent ≥ 30 j); priorité particulière à US avant Europe. Les cartes ordinaires sans signal ne reviennent pas automatiquement. Baisse réelle entre deux derniers stocks d'au moins 20 % ET 3 exemplaires : relecture au plus tôt 60 j après le dernier relevé. Carte de référence ≥ 100 € : au plus tôt tous les 180 j, même sans signal. Si les signaux ne sont pas publiés ou sont trop anciens (>7 jours), seules les autres règles restent possibles. Prix de référence inchangé : Trend propre si disponible, règles FWB existantes et estimation/observation propre pour les cartes sans Trend.
- Les seuils 30/60/180 j, 100 €, 20 % et 3 ex. sont des choix modifiables de planification de saisie, pas un modèle de prix ou une recommandation d'achat. Une variation réelle de stock peut résulter de ventes, retraits d'offres, nouvelles offres ou corrections de saisie.
- Cinq cartes maximum, pas de nouveau bouton, plus besoin de saisie périodique universelle. La file de saisie des prix (3 cartes) ne change pas. Un zéro de stock réellement saisi compte comme relevé.

## 2. Radar
Ligne de texte sous la carte : dernier stock, date réelle, nombre de dates distinctes. Si deux dates : variation entre elles et durée. Si le départ est zéro, variation absolue en exemplaires (pas de pourcentage). Si Trend propre disponible au plus 7 j avant chacun des deux relevés, afficher aussi le changement de Trend et ses dates. Pas de graphique ajouté, pas de stock inventé, pas de changement du score ou du prix estimé. La page Valorisation relative conserve l'analyse historique déjà existante.

Les données sont rafraîchies au déploiement, pas instantanément après une saisie. Les deux derniers relevés et leurs variations (pas l'historique stock complet ni les identifiants Turso) sont publiés dans radar.json sur GitHub Pages comme les autres données du radar; la saisie reste protégée par le mot de passe.

Correctifs : données manquantes affichées par un tiret (NM/EX, écarts US/EU, horizons) ; écart US/EU exige deux marchés avec des données proches et récentes ; valeurs absentes ne comptent pas comme tendances neutres ou dans le tri. Compteurs et alertes email dédupliqués par impression, tout en conservant les lignes de prix propres à chaque langue. Seuils de momentum calculés sans dupliquer un produit et métriques propres à la langue/source réelle. Référence Cardmarket/TCGplayer des V.n vérifiée via le registre existant, sans choisir la première illustration; FBB/FWB avec variante explicite seulement catalogue exact si disponible. Si non vérifiable, pas de substitution. Si une ancienne identité change, les points antérieurs ne sont plus utilisés dans le radar et son diagnostic ; les lignes historiques Turso ne sont pas effacées ou réétiquetées. Les autres vues historiques existantes gardent leurs séries archivées et peuvent contenir les anciens points ; le moteur de prix NM/EX, ses données et les règles de cotation FWB, FBB et italiennes ne sont pas modifiés. Aucun filtre d'anomalies ou de prix extrêmes ajouté.

## 3. Diagnostic statistique (sans graphique)
Ouvrir le volet « Diagnostic statistique — efficacité historique des signaux » dans Radar d'achat. Recalcul au déploiement en lecture seule depuis Turso, au plus 365 jours. Les règles testées sont des hypothèses explicites (pas une réplication complète du score Radar ni des percentiles momentum calculés en temps réel) :
- Hausse US avant Europe : pente 30j US ≥ 10 %, 14j US ≥ 0 %, pente 30j Europe ≤ 5 %.
- Hausse confirmée : 30j US et Europe ≥ 5 %.
- Hausse Europe ≥ 15 % sur 30j.
- Hausse US soutenue : 30j ≥ 20 % et 14j ≥ 5 %.
- Hausse TCGplayer ≥15 % sur un jour calendaire avec Trend EUR initial ≥ 5 €.
- Hausse ≥10 % (30j) d'une autre édition du même nom, parmi les cartes dont une autre édition est effectivement documentée.

Progression future du Trend européen à 14, 30, 60 jours (point à date cible ou dans les 2 jours suivants). Règles évaluées chaque semaine, 1J chaque jour, uniquement avec prix disponibles à la date ou avant (2j max de décalage). Couverture des pentes identique à la régression de prix Radar. Un seul signal par impression/règle sur une fenêtre d'au moins horizon + 2 jours afin de limiter les chevauchements. Appariement aux cartes sans ce signal dans la même édition, même date et prix initial entre 0,5 et 2 fois celui de la carte (jusqu'à 5 témoins distincts les plus proches en prix, ≥ 3 témoins exploitables, sélection avant les prix futurs). Variantes historiques non vérifiées et produits associés à plusieurs impressions distinctes exclus. Une seule langue représentative par impression (EN puis FR puis autres). Pas de taux FX historique dans les archives : l'écart de niveau USD/EUR et le seuil EUR exact du signal US 1J ne sont pas testés.

Affichage cas éligibles, cas finalement analysables, noms distincts, dates, rendements médians, part progressant de 10 %, excès de variation face au témoin par nom de carte et intervalle bootstrap exploratoire par nom (500 tirages, non un test causal et corrélations entre dates non neutralisées). Moins de 10 noms ou moins de 3 dates : échantillon insuffisant. Effet de sélection lié à l'univers suivi actuel, pas de frais de transaction ni de prix par état. Ne pas utiliser ces résultats comme probabilité garantie ou automatiser des seuils d'achat. Le stock, trop irrégulier, ne fait pas l'objet d'un test prédictif à ce stade ; nombre d'impressions disposant d'au moins un ou deux relevés affiché.

### Résultat exploratoire hors production (archive disponible du 08/06 au 16/09/2026)

Le ZIP de décembre ne contient pas l'historique externe Turso. Un ancien export disponible localement, daté du 16/09/2026, a permis de tester 732 impressions distinctes avec Trend exploitable. Résultats à 30 jours (l'excès médian est la médiane des différences appariées, regroupées par nom, non la simple différence des deux médianes) :

| Hypothèse | Cas analysés | Noms | Excès médian | Intervalle descriptif |
|---|---:|---:|---:|---:|
| US avant Europe | 13 |12| +6,2 pts | +0,5 à +13,0 |
| Hausse des deux marchés | 29 |27| -0,9 pt | -7,2 à +4,8 |
| Hausse Europe ≥15 % | 83 |76| -11,4 pts | -13,9 à -6,4 |
| US soutenue | 10 |8| -6,6 pts | insuffisant |
| US 1J ≥15 % | 2 |2| -7,9 pts | insuffisant |
| Autre édition en hausse |22|15| -3,9 pts | -7,8 à +6,9 |

US avant Europe : progression future médiane +5,6 % contre +0,8 % pour les témoins ; 38,5 % des cas gagnent ≥ 10 % (contre 25,6 % des témoins, en moyenne par cas). La hausse européenne déjà acquise est associée à un résultat relatif négatif dans cet échantillon. Seulement cinq dates pour US avant Europe, pas de validation hors échantillon et pas de résultats de décembre ; à vérifier avant toute conclusion.

## Tests locaux
```cmd
node --test backend/tests/*.test.js
```
131 tests réussis, y compris les tests existants de prix FWB/italiens, variantes, prix faibles, administration et valorisation relative. Tests de syntaxe Node. Pas de lancement contre Turso/GitHub Pages réel dans cet environnement et pas d'envoi d'email réel ; le déploiement reste à faire. Pour exécuter le diagnostic sur un export historique local (facultatif) :
```cmd
node backend/analytics/radarBacktest.js frontend/data/external-market-history.json radar-backtest-local.json
```
