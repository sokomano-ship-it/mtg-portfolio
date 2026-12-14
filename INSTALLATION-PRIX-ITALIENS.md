# Correctif indépendant — Legends Italian / The Dark Italian

Ce correctif ne remplace pas la V6 de valorisation relative. Il intervient à
la source des estimations quotidiennes, exclusivement pour ces deux éditions
(y compris les anciennes désignations Legends ou The Dark + langue Italian).
Il ne change ni FWB/Revised, ni Serendib Efreet, ni FBB, ni la base de stocks.

## Principe

- Le produit Cardmarket anglais peut fournir **un indice d'évolution**, pas
  le niveau absolu du prix italien. Pour chaque observation italienne, le
  prix est projeté par le rapport du dernier Trend anglais vérifiable au
  Trend anglais à la date de l'observation (au plus sept jours auparavant).
  La référence doit correspondre au même nom, édition anglaise et variante.
- Si aucune référence historique suffisamment proche n'existe, l'observation
  italienne est utilisée à son niveau propre. Aucun ratio forfaitaire IT/EN.
- Les valeurs propres à chaque état sont agrégées avec la pondération
  temporelle existante (observations du même jour dédupliquées). Les grades
  non observés sont déduits à partir des rapports relatifs existants ; un
  ajustement monotone prévient des contradictions entre grades.
- Le dernier point anglais vérifié et les ancres utilisées pour les
  observations sont conservés dans un petit fichier dédié :
  `backend/data/italianPricingState.json`. Ainsi la disparition temporaire
  de la référence ne modifie pas arbitrairement le prix. Une évolution
  réelle de la référence peut modifier les estimations : elle reste un
  proxy, pas une mesure en direct du marché italien.
- Les cartes possédées **et** suivies sont traitées ; aucune observation
  italienne = prix par grade indisponible (null, confiance 0 ; le champ
  scalaire historique vaut 0 pour empêcher le fallback vers l'anglais).
  Les règles manuelles explicites déjà configurées sont conservées.
- La sauvegarde dédiée est intégrée aux deux workflows par un patch minimal,
  sans sauvegarder quotidiennement la totalité de pricingModels.json.
  L'export lors d'un push protège aussi contre les anciennes simulations
  anglaises. Avant le premier recalcul quotidien, il utilise les observations
  italiennes disponibles sans proxy si aucun état dédié n'existe.

## Installation dans CMD

Télécharger ce ZIP dans Documents. Vérifier d'abord l'état du dépôt.

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git status --short
tar -xf ..\mtg-portfolio-correctif-prix-italiens.zip
git apply --ignore-space-change --check INTEGRATION-PRIX-ITALIENS.patch
git apply --ignore-space-change INTEGRATION-PRIX-ITALIENS.patch
node --test backend\tests\*.test.js
git add backend/pricingEngine/italianPricing.js backend/pricingEngine/italianPricingState.js backend/pricingEngine/modelTrainer.js backend/pricingEngine/simulatePricing.js backend/referenceCatalog/buildScryfallReferenceCatalog.js backend/exportPortfolioJson.js backend/tests/italianPricing.test.js .github/workflows/daily-pages-update.yml .github/workflows/sync-collection.yml INSTALLATION-PRIX-ITALIENS.md
git diff --cached --stat
git commit -m "Isolate Italian edition pricing and preserve FWB models"
git status --short
```

Arrêter si le patch ou les tests échouent. En cas de modification non
enregistrée de uploads/collection.xlsx, faire :
```cmd
git stash push -m "Sauvegarde Excel" -- uploads/collection.xlsx
```
Puis, lorsqu'il ne reste pas de modifications suivies non enregistrées :
```cmd
git pull --rebase origin main
git push origin main
```
Restaurer uniquement le stash Excel créé ci-dessus après le push réussi.
Ne pas utiliser de push forcé. Ne pas lancer de Sync Excel pour ce correctif.

Dans GitHub Actions, lancer manuellement **Daily Portfolio Update and Pages
Deploy** (workflow_dispatch), une fois le push terminé. Un push seul ne lance
pas le calcul complet dans la configuration actuelle. Le recalcul normal
actualise le prix courant ; il ne réécrit pas les dates historiques anciennes.

## Validation

- 73 tests automatisés réussis, dont 13 nouveaux tests IT.
- Sur une simulation contrôlée à observations et références identiques :
  les 343 lignes FWB, dont 333 exemplaires de la collection et 10 cartes
  suivies non possédées, ont des résultats strictement identiques avant/après.
  Cela comprend les cinq exemplaires de Serendib Efreet FWB. Comparaison
  de trois modèles d'entraînement FWB (Serendib, Lord of Atlantis, Crusade)
  et du modèle global : identiques à données et date fixées.
- Cas de régression Vaevictis : observation italienne EX de 3,01 €,
  référence anglaise passée de 29,40 à 31,72 € : estimation EX 3,25 €.
  Si la référence ou son historique disparaît le lendemain, 3,25 €
  est conservé. Ces valeurs sont un cas de test contrôlé, pas une nouvelle
  cotation live Cardmarket.
- Le fichier local marketObservations.json est un ancien export ; les
  observations complètes doivent être synchronisées depuis Turso pendant
  le workflow. Les estimations réelles seront calculées sur ces données.
- Aucun appel à Turso de production ni modification d'historique n'a été
  effectué ici. Les pics erronés déjà enregistrés restent à auditer et
  corriger séparément avec sauvegarde, de manière ciblée.
