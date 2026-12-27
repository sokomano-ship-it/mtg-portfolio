# Radar stock/prix et validation historique — V3 cumulative (27 décembre 2026)

Remplace intégralement les ZIP radar-signaux-stock V1 et V2. Base : projet après le correctif prix NM/stocks du 25 décembre. Pas besoin d'installer les ZIP précédents. Aucun changement de l'algorithme de prix, de la préférence NM/EX, des scores historiques, du traitement des variantes ou des règles FWB. Pas de nouveau graphique, de migration Turso ou de récupération de données externe supplémentaire.

## 1. Signal exploratoire de tension

Stocks réels d'une même impression, toutes langues et tous états, non-foil. Deux dates distinctes entre 7 et 180 jours ; dernier relevé datant de 30 jours maximum pour un signal actuel. Prix d'éligibilité propre indicatif ≥ 5 €.

- Baisse ≥ 5 % et ≥ 2 exemplaires, sans seuil de stock initial discontinu : 5 à moins de 10 % modérée ; 10 à moins de 20 % importante ; 20 % et plus forte.
- Trend propre aligné aux dates des stocks (au plus 7 jours avant chaque date) : hausse ≥ 5 % = tension prix/stock ; stable entre −5 % et +5 % = précurseur potentiel ; baisse ≥ 5 % en valeur absolue = surveillance, pas de signal stock autonome. Trend indisponible : la baisse reste exploratoire, mais n'est pas une confirmation prix/stock.
- Comparaison descriptive à la médiane des autres noms (au moins 5 de même édition, sinon 10 globalement, stocks initiaux de moitié à double et dates proches aux deux extrémités, même horizon). Si baisse égale ou moins forte que la médiane comparable, pas de signal stock autonome. En cas de groupe insuffisant, le signal reste exploratoire. Les autres alertes prix/momentum et rattrapage ne sont jamais supprimées ni reclassées en fonction du stock.
- Ancien stock (31–180 jours depuis le dernier relevé, intervalle ≤180 jours) : proposition de nouveau relevé si baisse admissible, pas de signal d'achat actuel. Au-delà : historique seulement.
- Le radar compact, le diagnostic et l'email conservent leurs données NM/EX et ajoutent les constats de stock. Pour un signal stock seul, le plafond indicatif conserve la marge de 15 % existante (si données propres disponibles). Aucun bonus prédictif.

## 2. Validation historique indépendante (Valorisation relative)

Le workflow existant lit tous les relevés de stocks dans Turso et le Trend Cardmarket propre historisé. Le nouveau rapport `frontend/data/stock-validation.json` est reconstruit lors des mises à jour et du déploiement, sans être commité. En cas d'erreur, les autres signaux continuent à fonctionner.

On analyse les paires consécutives réelles, avec dates valides et stock initial >0, Trend propre de même impression aux dates des relevés ou au plus 7 jours avant, Trend au second relevé ≥ 5 €. Les séries ambiguës, les produits partagés entre impressions, les observations contradictoires et les anciennes identités non validées sont écartés. Pas de proxy Revised pour FWB, de prix NM estimé ou de mélange entre langues/séries. Les résultats statistiques ne concernent donc que les impressions pour lesquelles le Trend direct est exploitable (sous-ensemble du radar). Les variations de stocks stables/haussières sont aussi incluses.

Trois durées séparées : 7–30, 31–90, 91–180 jours. Deux populations : toutes les impressions actuellement suivies avec données compatibles, ou les membres du groupe fixe depuis son début. Données avant le début exclues pour la validation prospective du groupe fixe.

- Spearman du changement relatif du stock (signe négatif quand le stock baisse) et du changement de prix sur la même période. ρ négatif indique une association inverse, pas une causalité.
- Spearman du même changement de stock avec la variation future du Trend à +30 et +60 jours. Prix futur au jour cible ou au plus 3 jours avant ; uniquement après maturité et après la date du signal. Aucun prix futur n'entre dans la sélection des signaux. Les fenêtres futures superposées pour un même nom ne sont pas cumulées.
- Test de valeur ajoutée : parmi les cartes dont le prix a déjà augmenté de ≥5 %, comparer celles dont le stock a diminué de ≥5 % et ≥2 ex. à celles dont le stock est stable (variation absolue <5 %). Même test séparé pour le cas précurseur (prix stable, variation absolue <5 %).
- Témoins choisis avant de regarder le futur : même édition, prix et stock initial entre moitié et double, hausse passée à ±5 points, dates proches au début et à la fin (7/14/30 jours selon la durée), fin du relevé témoin non postérieure au signal. Deux autres noms minimum, cinq maximum. Si un résultat futur manque, il reste manquant (pas de remplacement choisi au regard des résultats). Comparaison par rendement médian et excès médian en points, hors frais et sans présumer une vente.
- Quatre situations descriptives, médianes futures et effectifs à 30/60 j.
- Bilan mensuel par mois de fin de relevé et durée, limité aux 12 derniers mois disponibles. Un mois n'est pas une mesure de rendement mensuel ; pas de correction saisonnière calculée.
- Chaque nom a le même poids via ses médianes, y compris si plusieurs versions existent. Bootstrap indicatif par nom (500 tirages) seulement à partir de 20 noms et 5 semaines distinctes ; pour les témoins, au moins 20 noms distincts de contrôle. Conditions exploratoires décidées à l'avance, pas preuve de puissance statistique suffisante. Les dates, les contrôles partagés, les réimpressions et mouvements de marché peuvent rester corrélés. Pas de p-value confirmatoire, de probabilité de hausse ou de score appris. Les résultats doivent être revus dans le temps sur des périodes distinctes.

## 3. Échantillon de référence fixe

30 impressions (6 par tranche 5–20 / 20–50 / 50–100 / 100–250 / ≥250 €), sélectionnées de manière reproductible sur l'export watchlist disponible du 21/12/2026, indépendamment des baisses de stock et du futur. Diversification des éditions, un nom par carte, prix de stratification Trend propre, sans Alpha/Beta ni Power 9. Les variantes incertaines sont évitées dans ce panel. Le fichier `frontend/data/stock-reference-panel.json` est figé au 27/12/2026 et n'est jamais renouvelé par le workflow. Ne pas relancer le générateur chaque jour. Le panel est une référence interne stratifiée, non un échantillon aléatoire du marché entier. Une impression qui n'est plus possédée/suivie est signalée comme inactive sans remplacement automatique.

Toujours saisir les stocks des impressions sans premier relevé en priorité. Puis conserver 15 j signal de marché ; 30 j tension seule / ancienne tension à actualiser ; 30 j prix >5 € et stock <50 ; 60 j carte ≥100 € ou panel ; 365 j autres. Si un relevé du panel est arrivé à 60 j et qu'aucun membre échu du panel n'est parmi les cinq propositions, le dernier emplacement est réservé au membre échu le plus ancien. Les membres restent éligibles même si leur prix descend sous 5 €, tant qu'ils sont encore dans le périmètre saisi. Le bouton existant suffit ; aucune double saisie. Les signaux de marché continuent de pouvoir avancer l'échéance.

## Installation CMD

Décompresser les 21 fichiers à la racine du projet en écrasant les fichiers correspondants de la version déjà installée, puis :

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git add .gitignore frontend/admin.html frontend/index.html frontend/radar-catchup.js frontend/style.css frontend/relative-valuation.html frontend/stock-validation.js frontend/data/stock-reference-panel.json
git add backend/updateExternalMarketRadar.js backend/analytics/radarStock.js backend/analytics/radarPurchase.js backend/analytics/radarPurchaseEmail.js backend/analytics/stockValidation.js backend/analytics/buildStockReferencePanel.js
git add backend/tests/marketStockPages.test.js backend/tests/radarEnhancement.test.js backend/tests/radarPurchase.test.js backend/tests/radarCompactPage.test.js backend/tests/stockValidation.test.js backend/tests/stockValidationPage.test.js INSTALLATION-RADAR-SIGNAUX-STOCK-V3.md
git commit -m "Validate stock-price signals and track fixed reference panel"
git pull --rebase --autostash origin main
git push origin main
```

Attendre la réussite du workflow de déploiement, puis Ctrl+F5 dans Administration, Valorisation relative et Radar. Inutile de lancer Initialize low-value cards. Le premier calcul peut afficher beaucoup de résultats insuffisants à 30/60 jours : c'est normal. Aucun calcul à partir de valeurs fictives, aucune publication de stocks bruts supplémentaire.

## Validation

196 tests automatisés réussis, y compris analyses synthétiques, dates futures non disponibles, témoins appariés, identités contradictoires, seuils communs, panel fixe, file de saisie, affichage statistique, maintien du moteur de prix et des règles FWB. Pas de connexion authentifiée à Turso ni d'envoi SMTP réel dans cet environnement : aucune corrélation effective du portefeuille n'a été calculée et le déploiement réel reste à vérifier.
