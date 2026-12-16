# Valorisation relative V7 — analyse descriptive et historique

## Ce que change cette version

- Remplace les deux classements « sous-cotations/surcotations » par les positionnements **prix faibles/élevés relativement au stock**. Référence statistique, non juste prix ; aucune preuve de sous-cotation ou de surcotation ne peut être tirée de ce seul écart. La courbe, ses calculs, sa bande, ses filtres et les comparaisons de stock et de réimpressions restent identiques. Les couleurs sont neutres (turquoise et ambre).
- Le prix le plus bas et l'écart de réimpression le plus faible ne sont plus présentés comme une recommandation d'achat. Le comparateur, la découverte ≥ 5 € et la recherche du graphique sont conservés.
- Nouvelle section **Évolution historique du prix et du stock d’une même impression**, immédiatement après le grand nuage de points. Recherche d'une impression exacte, grade NM/EX estimé ou observé, ou Trend direct lorsque l'identifiant de produit est vérifiable. Accès aussi depuis le détail du graphique et le comparateur.
- Graphique prix / stock avec deux panneaux alignés sur les mêmes dates : les stocks sont des points aux dates réellement relevées, sans interpolation ni prolongement. Les offres NM/EX observées sont également des points. Les prix quotidiens archivés ne sont reliés que pour des dates rapprochées (au plus 7 jours).
- Derniers deux relevés réels : variation du stock en exemplaires et en %, variation du prix rapproché en euros et en %, avec dates, écart en jours et direction descriptive. Le tableau contient toutes les dates de stock et les intervalles successifs, même si les relevés ont plus d'un an. Un stock zéro est un vrai zéro ; un stock manquant n'est pas zéro. Pas de pourcentage si le stock initial était zéro.
- Vue globale des impressions avec au moins deux dates de stock, filtrable par direction prix/stock ou données incomplètes ; calcul indépendant des filtres de la régression. Elle utilise la langue automatique fixe propre à chaque impression.
- Aucune estimation de demande, aucun ajustement des prix pour les anomalies, aucune suppression automatique d'un prix extrême.

## Rapprochement historique

Un prix appartient à la même impression (nom, édition, V.x), même source et même langue pendant toute la série. Par défaut : NM estimé et dernière date de prix à la date du stock ou dans les 30 jours **précédents**. Les options 7 jours et même date sont disponibles. La langue auto est choisie une seule fois (langue du dernier relevé si suivie/possédée, puis anglais, français, autre langue disponible). Le Trend n'est pas ventilé par langue/grade.

Les sources sont les fichiers déjà publiés :
- data/estimated-price-history.json : archives estimées par identifiant de carte et grade, sous réserve d'une association unique actuelle ;
- data/tracked-price-history.json : archives des cartes suivies, même impression et langue explicites ;
- offres observées : API marché existante, grade exact, minimum si plusieurs offres du même jour ;
- data/price-history-snapshots.json et data/tracked-price-history.json : Trend uniquement si le produit exact correspond à un identifiant Cardmarket propre, vérifié et non partagé.

La page lit ces archives à la demande ; aucune écriture ni nouveau traitement quotidien. Un prix manquant, trop ancien, ambigu ou contradictoire reste indisponible. Une contradiction entre deux snapshots à la même date n'est pas une anomalie statistique : il n'existe pas de valeur unique à retenir. Aucun prix postérieur au stock, proxy de réédition, estimation actuelle ou autre grade ne remplace un prix historique manquant. Si un même prix daté est réutilisé pour deux stocks, la variation de prix est indéterminée. Un seul relevé ne permet aucune variation de stock. Si aucun prix historique n'est disponible, le stock reste visible. Les historiques antérieurs aux corrections italiennes et variantes peuvent contenir des associations anciennes erronées : la V7 ne réécrit pas ces historiques.

Le stock total couvre les langues et états de l'impression, sans foil, alors que le prix NM/EX correspond à une langue et un état. Un stock peut diminuer après des ventes **ou** après des retraits d'annonces. Le prix/stock n'établit donc pas une relation causale avec la demande.

## Installation Windows CMD

Extraire le contenu de l'archive dans le dossier du dépôt existant (en conservant les sous-dossiers et en acceptant de remplacer les quatre fichiers frontend). Ce ZIP est un patch, pas un dépôt complet. Il est basé sur la dernière copie locale disponible du module relatif (V6.1 avec les correctifs de variantes). Aucun fichier de collection, de base de données, d'API, de workflow ou de moteur de prix n'est inclus.

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git status --short
node --test backend/tests/relativeValuation.test.js backend/tests/relativeValuationPage.test.js backend/tests/relativeEvolution.test.js
git add frontend/relative-valuation.html frontend/relative-valuation.css frontend/relative-valuation.js frontend/relative-valuation-model.js backend/tests/relativeValuationPage.test.js backend/tests/relativeEvolution.test.js INSTALLATION-VALORISATION-RELATIVE-V7.md
git commit -m "Add historical printing stock and price analysis V7"
git pull --rebase --autostash origin main
git push origin main
```

Si le pull/rebase indique un conflit, interrompre les commandes et vérifier le conflit avant de pousser ; ne pas utiliser de push forcé. Le paramètre --autostash met temporairement à l'abri les modifications locales suivies non commitées, puis les réapplique. Les fichiers non suivis ne sont pas ajoutés par ces commandes. Vérifier git status après le rebase.

La synchronisation du classeur Excel n'est pas nécessaire. Après le déploiement habituel de GitHub Pages, actualiser la page Valorisation relative (Ctrl+F5), charger les données puis sélectionner l'impression. Le modèle NE modifie aucune donnée dans Turso.

## Tests

94 tests automatisés du projet réussis (dont 10 nouveaux cas de tests V7 : association exacte, dates, grades/langues, stock zéro et unique, Trend propre, données absentes et contradictoires, valeurs extrêmes inchangées, chargement à la demande et terminologie).
Tests locaux basés sur la copie disponible et des données de test ; le déploiement et la base Turso authentifiée n'ont pas été testés sur le site en production.
