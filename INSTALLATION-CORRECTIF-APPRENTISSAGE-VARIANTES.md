# Correctif d'apprentissage des variantes Cardmarket

Patch ciblé basé sur le ZIP `mtg-portfolio-audit-pricing.zip` fourni le 16 décembre 2026.

## Diagnostic

Le fichier local `pricingModels.json` contient encore le modèle Wyluli Wolf (V.2), Arabian Nights, English, avec un ratio NM/Trend de 3,4062. Le fichier watchlist actuel, lui, utilise le bon produit 6819 (V.2), Trend 21,76 €, NM estimé 60,04 € et EX estimé 45,57 €. L'ancien historique avait attribué 6820 (V.1) à la V.2. Le ratio calculé sur l'ancien produit continue d'être multiplié par le nouveau Trend. Les 45,57 € s'expliquent exactement par : 21,76 × [1 + (3,4062 × 1,12 − 1) × 5/8] × 0,759.

Audit du ZIP fourni (pas une interrogation de Turso) :
- 263 impressions/langues possédées ou suivies dont la variante est dans le registre vérifié ;
- 84 impressions/langues avec au moins un ancien snapshot portant un identifiant différent de celui de la variante exacte, toutes avec un ancien modèle standard ;
- seulement 47 parmi les 263 disposent d'au moins une cotation par identifiant correct dans le fichier de snapshots local (qui s'arrête au 09/09/2026). Le volume réel peut être plus important dans Turso ;
- notamment Wyluli Wolf V.2 : ancien 6820, attendu 6819 ; Rukh Egg V.2 : ancien 6832, attendu 6831 ;
- 2 impressions/langues versionnées non vérifiées dans la watchlist locale.

Les 84 cas ne sont pas 84 cartes forcément surévaluées. Ils témoignent d'une ancienne association incompatible avec le registre actuel. Les historiques réels des prix ont été corrigés récemment ; les valeurs passées ne sont pas modifiées par ce patch.

## Correctif

Pour les variantes concernées (registre existant), le trainer n'utilise plus les anciens ratios ni les lignes historiques qui ne portent pas un identifiant de produit fiable. Le nouveau modèle standard utilise les mêmes pondérations, majors NM/EX et formules de valorisation que précédemment.

1. Historique daté : une cotation peut servir à calibrer si l'impression et l'identifiant Cardmarket correspondent à la variante vérifiée. Le prix réellement récupéré est déterminé grâce au produit inscrit dans le sourceUrl du relevé Cardmarket ou à un snapshot portant le bon identifiant. Les anciennes lignes `card_price_history` et les historiques externes qui ne conservent pas le produit *de la ligne historique* ne sont pas utilisés pour calibrer les variantes. Une observation trouve la dernière cotation propre à sa date ou avant, comme auparavant.
2. Calibration initiale (bootstrap) : si aucune cotation exacte ne précède les observations d'un état, leur moyenne pondérée est rapportée à la première cotation exacte connue. La date de cette première cotation peut être postérieure aux observations : il s'agit d'une initialisation, **pas** d'une paire historique authentique ni d'un prix rétrocalculé. Le niveau de prix continue d'évoluer avec les cotations quotidiennes suivantes grâce à cette base retrouvée dans l'archive. Les associations réellement historiques deviennent prioritaires dès qu'elles sont disponibles. Ce choix permet de ne pas perdre l'information saisie sans réutiliser un mauvais ratio.
3. En absence de cotation vérifiable pour une variante, le mode existant par observations seules est utilisé avec un facteur 1 (sans substitution d'une autre impression). La source le signale. Les variantes non vérifiées, notamment Stone-Throwing Devils, n'apprennent pas depuis un prix partagé. Si la cotation propre est ancienne, sa vraie date reste connue ; elle n'est pas réarchivée comme une nouvelle cotation.
4. Les archives de prix futures de variantes suivies sont conservées dans la table existante `price_history_snapshots` avec le produit exact. Pas de nouvelle table, pas de réécriture/suppression des anciennes lignes ou des prix saisis.
5. Les clés des variantes sont exactes (notamment les apostrophes de Mishra's Factory), les variantes et langues restent indépendantes.
6. La fenêtre Modèle affiche les véritables poids bayésiens : carte, édition à prix comparable, langue à prix comparable, autres cartes à prix comparable, global. Elle indique la source de calibration de la variante, y compris si celle-ci est initiale.

Aucun filtre de magnitude, aucune protection contre une « anomalie » : par exemple le vrai Trend de Giant Tortoise V.2 à 0,02 € est conservé. Un prix contradictoire du même produit/date provenant de deux sources de même priorité n'est simplement pas une cotation unique identifiable. Les lignes brutes sont conservées.

Les traitements manuels, FWB (dont Serendib Efreet), FBB, Legends Italian, The Dark Italian et autres chemins italiens/édition_ratio ne sont pas modifiés. Le modèle global partagé historique reste inchangé pour préserver les cartes hors périmètre ; les nouvelles variantes ne réutilisent pas ses ratios absolus de secours. Les ratios relatifs entre états continuent d'utiliser le moteur bayésien général. Les anciens prix estimés archivés (et performances historiques calculées sur ceux-ci) peuvent encore refléter les anciennes associations : pas de correction rétroactive des valeurs de portefeuille.

## Tests

105 tests automatisés réussis sous Node.js 24, dont 11 nouveaux tests ciblés : identité exacte (y compris champ version séparé), exclusion des anciens produits, cohérence des dates, stabilité de l'initialisation, prix extrêmes, observation seule, protections FWB/FBB/italiens, vrai gradeEstimator avec clés à apostrophe, exécution simulée du trainer et du writer de snapshots, affichage des poids.

Test contrôlé Wyluli Wolf V.2 : à Trend 21,76 €, avec cinq dates simulées et les niveaux moyens de grade du modèle archivé, le NM passe de 60,04 € à 29,48 €, l'EX d'environ 47,09 € à 22,95 €. Ce n'est pas le résultat exact de la production : le ZIP ne contient qu'un seul jour de saisie local pour cette carte, alors que le dernier écran affiche cinq jours dans Turso. Le vrai prix sera calculé par le prochain entraînement connecté à Turso. Aucun accès à ta base de production utilisé.

## Installation Windows CMD

Extraire le contenu du ZIP à la racine du dépôt `C:\Users\sokom\Documents\mtg-portfolio2`, conserver les sous-dossiers, accepter les remplacements.

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git status --short
node --test backend/tests/*.test.js
git add backend/pricingEngine/variantCalibration.js backend/pricingEngine/modelTrainer.js backend/pricingEngine/gradeEstimator.js backend/pricingEngine/simulatePricing.js backend/pricingEngine/variantIdentity.js backend/updateTrackedMarketCardsPrices.js backend/savePriceHistorySnapshot.js frontend/script.js backend/tests/variantCalibration.test.js INSTALLATION-CORRECTIF-APPRENTISSAGE-VARIANTES.md
git commit -m "Fix historical calibration of Cardmarket variants"
git pull --rebase --autostash origin main
git push origin main
```

En cas de conflit, interrompre les commandes et résoudre le conflit avant de pousser ; ne pas faire de push forcé. Aucun fichier de données généré, historique, classeur, observation, clé API ou base n'est inclus.

**Important :** dans ce dépôt actuel, un push GitHub Pages n'exécute pas `npm run build:pages` (les étapes de collecte/entraînement sont désactivées si l'événement est push). Après le déploiement du code, ouvrir GitHub > Actions > **Daily Portfolio Update and Pages Deploy** > Run workflow, branche main. C'est l'exécution manuelle (ou la prochaine exécution planifiée) qui hydratera Turso, récupérera les cotations, entraînera les nouvelles variantes, simulera les prix et republiera le site. Pas besoin de lancer Sync Collection from Excel ni de recharger le classeur.

Dans les logs du build, rechercher :
`Calibration variantes (anciens ratios non réutilisés)`
avec les nombres de modes historical, bootstrap, market_only et observation_only. Puis, une fois le workflow terminé, actualiser la page (Ctrl+F5) et vérifier Wyluli Wolf V.2, Rukh Egg V.2, Mishra's Factory V.4, ainsi que Serendib Efreet FWB et Vaevictis Asmadi Legends Italian.
