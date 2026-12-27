# Statistiques du portefeuille et analyse des investissements

## Installation

Extraire l'archive à la racine du dépôt mtg-portfolio2 en conservant l'arborescence.
Depuis CMD :

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git add frontend/portfolio-performance.js frontend/script.js frontend/index.html frontend/style.css backend/exportPortfolioJson.js backend/tests/portfolioPerformance.test.js backend/tests/summarySevenDayFallback.test.js .github/workflows/daily-pages-update.yml INSTALLATION-STATISTIQUES-INVESTISSEMENTS.md
git commit -m "Reconcile portfolio performance and add selectable investment horizons"
git pull --rebase --autostash origin main
git push origin main
```

Puis, dans GitHub Actions, lancer manuellement **Daily Portfolio Update and Pages Deploy**
sur main. Attendre la fin avant de rafraîchir la page avec Ctrl+F5.
Le push seul publie les dernières valorisations achevées ; le job complet est
nécessaire pour créer le nouvel export des performances.

## Général

- La variation en euros, le pourcentage à périmètre constant et les contributions
  calculées par exemplaire proviennent désormais du même calcul.
- Les dates de comparaison sont des dates réelles des archives. Un prix
  manquant n'est plus remplacé par le dernier prix d'une autre date.
- Les entrées, sorties et mouvements de catégorie sont pris en compte.
  Les prix d'origine restent intacts.
- La liste de variations affiche les contributions cumulées des exemplaires
  comparables ; les gains, pertes et le net sont affichés, même si les petites
  cartes sont exclues de la liste des cinq plus fortes variations.
- Si le périmètre est inchangé mais que les montants archivés ne se réconcilient
  pas avec les contributions (tolérance : 0,05 €), le site indique l'écart et
  affiche un tiret pour le KPI constant, plutôt qu'une performance trompeuse.
  Aucun historique n'est réécrit. Les précédents exports erronés peuvent donc
  encore provoquer une alerte.
- Un push de code ne crée plus une nouvelle valorisation à partir d'une ancienne
  simulation stockée dans Git. Seul un calcul complet produit une nouvelle
  valorisation.

## Analyse des investissements

- Sélecteur de résumé : 1j, 7j, 14j, 1M, 2M, 3M, 4M, 5M, 6M, 9M, 1A,
  1,5A, 2A, 3A, 4A, 5A.
- Par défaut : 7j, 14j, 1M. « Colonnes de période » permet de choisir les
  autres horizons. L'horizon du résumé est toujours affiché.
- Les anciens libellés 30j et 60j deviennent 1M et 2M. Pour conserver la
  convention actuelle, 1M = 30 jours, 2M = 60 jours, etc. 1 an = 365 jours.
- Confiance et Lien retirés du tableau, confiance conservée dans la fiche.
- Les colonnes indiquent le pourcentage et la variation totale en euros du lot
  sur ses seuls exemplaires comparables. Survol du montant : variation moyenne
  par exemplaire. Un lot partiellement comparable affiche x/y exemplaires.
- Le top 10 et le flop 10 sont en euros du lot, pas en euros par carte.
- Pas de calcul fictif sur les périodes sans historique. Le résumé indique
  le nombre réel d'exemplaires comparés sur le nombre détenu dans la sélection.
- La couverture historique commence au 13/09/2026, comme précédemment.
- Les performances des terrains FBB dans ce panneau portent sur leur propre
  valorisation détenue et archivée, non sur la variation du Trend d'une autre
  impression. Le moteur de prix FBB/FWB/italien et les observations ne changent pas.

## Vérification après exécution

Dans Général, sélectionner 1J puis 7J. Sans nouvelles entrées/sorties ni prix
manquant et avec un historique cohérent, les deux indicateurs doivent être
identiques (à l'arrondi près). Le net en euros doit correspondre au KPI.
En cas de différence des archives, transmettre le message d'écart ainsi que
les dates et la couverture ; les logs du job fournissent aussi un avertissement.

Dans Analyse des investissements, choisir 7j. Le top 10 doit afficher le même
montant que la colonne du lot. Choisir 6M puis 5A : si les dates sont absentes,
la valeur doit rester « — ».

Les données de production du 26 et 27 décembre 2026 n'ont pas été accessibles
pour vérifier individuellement l'écart de la capture. La correction est validée
sur les tests locaux, pas sur un déploiement réel.
