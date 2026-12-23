# Priorité des saisies de prix — correctif V3 (23/12/2026)

Le correctif précédent excluait les cartes déjà saisies de faible valeur uniquement lorsque le Trend propre à l'impression était connu. Les Foreign White Bordered peuvent utiliser un Trend Revised en référence indirecte, qui ne constitue pas un prix propre à l'impression. Ironroot Treefolk FWB française (Trend 0,18 €, observations à 0,02 €) échappait ainsi au filtre.

La V3 reprend le correctif V2 et porte le seuil de 0,30 € à 0,50 € inclus. Elle peut être installée directement à la place de la V2, même si celle-ci n’a pas encore été déployée. Le seuil d’initialisation automatique (0,15 €) et la valeur initiale (0,02 €) restent inchangés.

## Règles de la section 1b

- Les cartes sans aucune observation restent prioritaires.
- Une carte déjà saisie n'est plus proposée lorsque tous ses derniers prix positifs par état sont au plus de 0,50 € et que le dernier Trend disponible ne dépasse pas 0,50 €.
- Sans Trend propre, il faut au moins un prix NM ou EX saisi pour appliquer cette exclusion. Un Trend indirect ne prouve pas la valeur de l'impression.
- Un dernier prix saisi supérieur à 0,50 € ou un Trend positif supérieur à 0,50 € empêche cette exclusion : la carte peut revenir dans la file ordinaire.
- Les cartes suivies sans prix dans le retour de l'API administration utilisent l'export quotidien existant si disponible, par identité carte/édition/langue. En cas d'indisponibilité, on conserve le repli sur le portefeuille et les observations.
- Les données de prix, observations existantes, algorithme de valorisation, alertes Radar, règles de stock et workflow d'initialisation ne sont pas modifiés. Aucun nouveau relevé automatique.

Le chargement de la watchlist est fait une fois par chargement des données d'administration si des cartes sont suivies, et non à chaque demande des trois cartes. Il utilise un index en mémoire.

## Installation

Décompresser les trois fichiers à la racine du projet, en conservant les sous-dossiers. Dans cmd :

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git add frontend/admin.html backend/tests/adminPerformance.test.js INSTALLATION-PRIORITE-PRIX-FAIBLES-V3.md
git commit -m "Skip price reobservations up to 0.50 EUR"
git pull --rebase --autostash origin main
git push origin main
```

Attendre le succès du déploiement GitHub Pages et faire Ctrl+F5 dans l'administration. Charger les données comme d'habitude, puis demander les trois cartes. Il n'est pas nécessaire de relancer Initialize low-value cards.

## Tests

```cmd
node --test backend/tests/adminPerformance.test.js backend/tests/marketStockPages.test.js
node --test backend/tests/*.test.js
```

Les 24 tests ciblés et les 160 tests de la suite passent sur l'instantané du projet utilisé pour le correctif. Le site déployé n'a pas été modifié ni vérifié en direct.
