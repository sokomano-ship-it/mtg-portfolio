# Historique des valorisations effectivement publiées

## Pourquoi cette correction ?

Audit 1 jour du 27 décembre 2026 : 3 613 exemplaires comparables, aucun
changement d'inventaire. Le détail individuel brut du 26 décembre totalise
32 910,83 EUR, tandis que le portefeuille publié ce même jour vaut
32 635,97 EUR. Les 86 divergences sont retrouvées dans le commit
362045fa329ef82c309c5553ff55f94e2515bbe2. Au 27 décembre, les deux sources
se réconcilient : 32 898,33 EUR. La performance publiée est donc
+262,36 EUR (+0,80 %), et non -12,50 EUR.

Le correctif conserve les simulations et observations brutes de Turso.
Il sépare les valorisations individuelles effectivement publiées de
l'historique de simulation. Une valorisation enregistrée est contrôlée
contre le total officiel de la même date. Les nouvelles publications
archivent leur détail dans Git en même temps que leur total. Une
nouvelle simulation seule ne peut donc pas réécrire cet historique.
Les vues du portefeuille et de l'analyse des investissements utilisent
les corrections vérifiées ; le radar et les prix du marché ne changent pas.

## Installation (invite de commandes Windows)

Extraire le ZIP à la racine du dépôt en acceptant de remplacer les fichiers
concernés. Ne pas supprimer ni remplacer les données existantes.

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git fetch origin main
node backend/publishedPortfolioHistory.js recover 2026-12-26 362045fa329ef82c309c5553ff55f94e2515bbe2
node backend/publishedPortfolioHistory.js capture-current
```

Ne pas continuer si une des commandes d'archivage renvoie une erreur ;
transmettre le message pour diagnostic. La première doit confirmer
32 635,97 EUR et 3 613 exemplaires. La seconde archive la dernière
valorisation validée de origin/main, qui vaut 32 898,33 EUR et concerne
3 613 exemplaires si aucune valorisation plus récente n'est publiée.

```cmd
git add .gitignore backend/publishedPortfolioHistory.js backend/data/published-portfolio-valuations backend/exportPortfolioJson.js backend/tests/publishedPortfolioHistory.test.js frontend/portfolio-performance.js frontend/api-adapter.js frontend/script.js frontend/index.html .github/workflows/daily-pages-update.yml .github/workflows/sync-collection.yml INSTALLATION-HISTORIQUE-VALORISATIONS-PUBLIEES.md
git commit -m "Reconcile portfolio history with verified published valuations"
git pull --rebase --autostash origin main
git push origin main
```

Si le rebase échoue, ne pas forcer le push. Attendre la fin du workflow
Daily Portfolio Update and Pages Deploy déclenché par le push, puis
rafraîchir la page avec Ctrl+F5. Inutile de lancer un recalcul manuel.
Avec le même dernier relevé que l'audit, sur 1J la variation totale et
la variation à périmètre constant doivent toutes deux être +262,36 EUR
(+0,80 %), la somme des contributions doit coïncider.

## Vérification et limites

- 218 tests Node réussis dans la copie du projet.
- Test complémentaire : les 86 lignes divergentes du rapport fourni sont
  corrigées exactement (-274,86 EUR sur le détail du 26 décembre).
- Le correctif ne modifie ni le catalogue de cartes, ni les prix bruts,
  ni les modèles de prix, ni les observations ou les stocks.
- Les dates antérieures non réconciliées ne sont pas corrigées à
  l'aveugle. Il faudrait identifier le commit correspondant à chaque
  ancienne publication et vérifier ses totaux si d'autres écarts apparaissent.
- L'ancien script d'audit lit intentionnellement les simulations brutes.
  Il peut toujours retrouver les divergences historiques ; elles ne
  doivent plus affecter les statistiques du portefeuille corrigées.
- Les fichiers de valorisations publiées sont conservés dans le dépôt
  Git, pas publiés en bloc sur Pages. Un cache clairsemé est généré
  pour les seules corrections nécessaires aux historiques du portefeuille.
- Aucun déploiement n'a été exécuté depuis cette copie du projet.
