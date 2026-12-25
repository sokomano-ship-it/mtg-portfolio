# Stocks : seuil NM/EX et lecture de la régression — 25/12/2026

Correctif à installer **après** la V2 de rotation des prix et stocks. Il conserve son contenu.

## Cause vérifiée
Dans l'export watchlist du 21/12/2026, Wrath of God Fourth Edition est déjà possédée (2 françaises : GD et PL ; 1 anglaise : EX). La version française présente un Trend de 4,40 €, un NM estimé de 5,68 € et un dernier NM relevé de 7,95 €. Elle n'a donc pas vocation à figurer dans « Nouvelles cartes à suivre ». L'ancien code de l'administration choisissait le Trend propre en priorité absolue, ce qui excluait les cartes possédées sous le seuil de 5 € malgré leur NM. Le graphique nécessite un relevé de stock ; la capture suggère qu'il manque, mais les relevés Turso en production ne sont pas inclus dans les fichiers de travail.

## Correction
Pour les cartes possédées (hors FWB, règles particulières conservées), la sélection et la priorité de stock retiennent désormais le maximum du Trend de l'impression, des estimations NM/EX propres à cette impression et langue et étayées par des observations, et des dernières observations NM/EX de cette impression et langue datant d'au plus 180 jours. Le comportement antérieur des cartes sans Trend est conservé comme minimum. Pour les cartes explicitement suivies, il reste obligatoire de proposer un premier relevé même sans prix. Seuil des cartes possédées et cadence des relectures inchangés (>5 € ; radar 15 j, rareté 30 j, >=100 € 60 j, autres 365 j).
Le prix affiché en administration est une référence de priorité, pas une nouvelle valorisation. Les langues sont regroupées pour le stock, jamais mélangées dans les prix. Le modèle de prix, l'intégralité des historiques et les règles FWB sont inchangés.

## Graphique
Le rapport entre le prix source et la référence descriptive est affiché en multiplicateur dans les listes, tableau, détails, info-bulles et comparaison des éditions. Exemple : 1 850 € / 29,77 € = environ ×62,15 (au lieu de +6 115 %). La régression, la bande de référence, la normalisation, les classes et les écarts entre éditions d'une même carte restent inchangés. « Échantillon » qualifie la référence statistique, non sa pertinence comme cote réelle. Les évolutions de prix et de stock restent en pourcentages.

## Installation CMD
Décompresser les fichiers à la racine en écrasant les fichiers correspondants de la V2.

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git add frontend/admin.html frontend/relative-valuation.html frontend/relative-valuation.js backend/tests/marketStockPages.test.js backend/tests/relativeValuationPage.test.js INSTALLATION-PRIX-NM-STOCKS.md
git commit -m "Include grade prices in stock eligibility and clarify statistical ratios"
git pull --rebase --autostash origin main
git push origin main
```

Attendre la fin du déploiement, puis Ctrl+F5 dans Administration et Valorisation relative. Cliquer sur « Proposer 5 stocks à relever ». Si le stock de Wrath of God est effectivement absent et les prix actuels toujours admissibles, la carte rejoint les premiers relevés ; elle ne sera pas forcément dans les cinq premières. Le site et les données de production n'ont pas été modifiés.

## Validation
172 tests réussis, dont un nouveau test reproduisant Wrath of God et Shivan Dragon, l'exclusion des observations trop anciennes ou d'une autre langue/édition et la conservation des règles FWB. Pas de nouvel appel réseau.
