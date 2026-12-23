# Radar d'achat — prix NM/EX et préférence d'état

À appliquer après le radar unifié et sa présentation compacte du 23/12/2026.
Cette archive est indépendante de la mise à jour des fréquences de relevés de stock.

## Fonctionnement

L'ancien radar exigeait une identité Cardmarket concordante, une référence de la même impression, une confiance du modèle d'au moins 55/100, et une observation manuelle du grade pour publier un plafond. Des cartes disposant seulement d'estimations apparaissaient donc sans prix.

Le radar compact affiche maintenant, par impression retenue et pour une seule langue :
- les cibles NM et EX pour les grades dont une estimation exploitable ou un dernier relevé propre existe ;
- les références utilisées et le degré d'étayage ;
- la préférence NM/EX, avec l'économie EX en pourcentage du prix NM ;
- le détail des estimations et relevés par état au clic sur la carte.

La marge de cible existante (10, 15 ou 20 %, et plafond supplémentaire éventuel pour le rattrapage) est conservée. Le niveau du prix est le minimum de l'estimation propre et du dernier minimum observé si les deux existent. Si l'un manque, l'autre peut produire une cible indicative. Le marquage étayé reste réservé aux données vérifiées et observées avec confiance de modèle >=55. Un identifiant incompatible ou partagé entre impressions ne peut pas alimenter les estimations utilisées par le radar. Aucun prix proxy d'une autre impression, mais les relevés manuels propres restent utilisables en tant que références indicatives. Ne jamais substituer une autre variante ou langue. Les références trop anciennes, absentes ou non exploitables restent indisponibles avec une explication.

## Préférence d'état

On compare les deux derniers prix manuellement observés de la même langue si disponibles (ils peuvent avoir été relevés à des dates différentes), sinon les deux estimations de la même langue. On ne mélange jamais les sources entre NM et EX pour déterminer la préférence.

EX si EX <= 80 % du prix NM, NM sinon. Un écart inversé ou une paire incomplète ne produit pas de préférence. Ce seuil de 20 % d'économie est heuristique : il ne prédit ni le rendement ni la liquidité par état. Vérifier les offres et les frais réels ; les prix cibles ne sont pas des prix d'offres en direct.

L'email quotidien utilise les mêmes données et la même préférence. Le calcul des signaux du radar, les estimations du portefeuille et la gestion des stocks sont inchangés.

## Installation Windows CMD

Extraire l'archive à la racine du projet en écrasant les fichiers correspondants.

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git add backend/analytics/radarPurchase.js backend/analytics/radarPurchaseEmail.js backend/tests/radarPurchase.test.js backend/tests/radarCompactPage.test.js frontend/index.html frontend/radar-catchup.js frontend/style.css INSTALLATION-RADAR-ETATS-NM-EX.md
git diff --cached --stat
git commit -m "Show grade references and NM EX preference in radar"
git pull --rebase --autostash origin main
git push origin main
```

Si le rebase signale un conflit, résoudre avant le push. Attendre la publication GitHub Pages qui reconstruira l'export du radar, puis Ctrl+F5. L'email sera actualisé lors du prochain envoi normal.

## Validation

155 tests automatisés réussis dans la copie du projet, notamment les plafonds existants, les prix non observés, le seuil de 20 %, les identités séparées, le rendu des lignes et l'email. Pas de validation sur les données de production ni envoi d'email réel.
