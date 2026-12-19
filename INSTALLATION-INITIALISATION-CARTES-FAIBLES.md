# Initialisation forfaitaire des cartes de faible valeur

Aucun fichier frontend, aucun algorithme de prix ni table de stock modifié.
Le script agit sur Turso, dans les six états de chaque référence admissible.
Le workflow distinct se lance automatiquement après une mise à jour quotidienne
ou une synchronisation Excel réussie sur main. Il n'effectue aucun déploiement
Pages ni commit de données. Le bouton GitHub Actions "Run workflow" reste
facultatif si un lancement immédiat ou une relance est nécessaire.

## Conditions

- Carte active du portefeuille ou carte encore suivie en mode automatique.
- Aucune saisie réelle ni aucun forfait déjà présent pour la même identité
  carte (variante comprise) / édition / langue.
- Référence Cardmarket propre à la même impression (pas de proxy FWB/italien,
  ni référence manquante).
- Trend, moyenne 7 jours et moyenne 30 jours strictement positifs et
  strictement inférieurs à 0,15 EUR. Les autres indicateurs disponibles
  (moyenne 1 jour, moyenne globale, prix minimum, estimation NM)
  doivent eux aussi être inférieurs au seuil.
- Une valeur manquante n'est jamais assimilée à un prix de zéro.
- Exports cartes et watchlist récents (moins de 72 h).
- Aucun filtre de prix appliqué au moteur de valorisation : ce contrôle
  concerne exclusivement l'éligibilité au forfait, pas la validité du Trend.

## Résultat

Pour chaque référence retenue, six lignes de 0,02 EUR (PO, PL, LP, GD, EX, NM)
sont enregistrées dans la table existante market_observations. Elles sont
visibles dans le panneau Administration existant. Leur source Turso est
"Forfait initialisation 0.02 EUR" ; aucun ratio d'apprentissage n'est calculé.
Le frontend n'étant pas modifié, il peut afficher ces montants comme les
autres saisies. Le moteur continue à estimer les cartes avec ses propres
données : ces lignes sont exclues de marketObservations.json au moment de la
synchronisation Turso, et ne modifient donc ni les ratios, ni les prix estimés.
Le compteur administratif considère les six lignes comme une saisie.

Si une vraie observation apparaît, ou si une référence propre confirme un
indicateur >= 0,15 EUR, les seules lignes forfaitaires sont retirées lors
du prochain passage. Toutes les vraies observations, les stocks et les
autres données sont préservés. Une carte sans relevé réel redevient éligible
à une saisie manuelle. L'algorithme de priorité de l'admin reste inchangé :
il peut éventuellement reproposer une carte déjà initialisée.

## Installation Windows CMD

Décompresser l'archive à la racine du projet existant (accepter le remplacement
de backend/syncMarketDataFromTurso.js). Puis :

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git add .github/workflows/initialize-cheap-cards.yml backend/initializeCheapCards.js backend/syncMarketDataFromTurso.js backend/tests/initializeCheapCards.test.js INSTALLATION-INITIALISATION-CARTES-FAIBLES.md
git commit -m "Initialize low-value cards without affecting pricing models"
git pull --rebase --autostash origin main
git push origin main
```

Le workflow GitHub "Initialize low-value cards" est indépendant de Pages,
et réutilise les secrets TURSO_DATABASE_URL et TURSO_AUTH_TOKEN existants.
Il est prévu de se lancer après la prochaine mise à jour/reconstruction
réussie sur main. En cas de besoin, le lancer manuellement depuis Actions.
Son journal contient le nombre de cartes et de lignes insérées/retirées.
Recharger le panneau Administration avec "Charger données" après exécution.

Pour tester localement si les identifiants Turso sont déjà configurés (ne pas
communiquer les secrets) :

```cmd
node --test backend/tests/initializeCheapCards.test.js
node backend/initializeCheapCards.js
```

Sans --apply, la commande affiche uniquement la simulation, sans écrire.
Avec --apply, elle réalise l'initialisation et l'entretien des forfaits.
Les exports du 16 décembre ont donné 290 références admissibles, soit
1 740 lignes ; le nombre réel sera calculé avec l'état de Turso et les
exports récents. Aucune saisie réelle n'est écrasée.

## Vérification

Les tests utilisent une base SQLite en mémoire : six lignes atomiques,
absence de doublons, conservation des saisies réelles, exclusion des
forfaits de l'apprentissage, distinction des variantes/langues,
exclusion de War Elephant V.2 malgré son Trend à 0,08 EUR.
Le service Turso réel n'a pas été modifié pendant la préparation de ce ZIP.
