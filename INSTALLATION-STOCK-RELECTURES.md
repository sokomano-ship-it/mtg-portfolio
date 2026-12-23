# Relectures de stock — fréquence adaptée

Conçu pour le projet avec radar unifié V2 (23/12/2026). Mise à jour indépendante du radar compact.

Le premier relevé de chaque impression éligible reste prioritaire. Après couverture complète, l'administration propose cinq impressions arrivées à échéance selon les règles suivantes, dans l'ordre :

| Règle | Délai depuis le dernier relevé réel |
|---|---:|
| Impression retenue dans le radar unifié (priorité, alerte rapide, potentiel, marché) | 15 jours |
| Prix de référence strictement supérieur à 5 € et dernier stock strictement inférieur à 50 exemplaires (0 inclus) | 30 jours |
| Prix de référence supérieur ou égal à 100 € | 60 jours |
| Autres impressions du périmètre existant | 365 jours |

La première règle arrivée à échéance dans cet ordre s'applique. Une observation suffit. La baisse de stock déjà constatée n'est plus un critère indépendant de sélection, mais reste disponible dans l'historique et les autres modules. Une nouvelle saisie redémarre le délai. En cas d'absence ou de péremption de l'export unifié (plus de 7 jours), les signaux de prix historiques récents sont utilisés en secours et l'administration l'indique. En leur absence, les trois autres règles restent actives.

Aucune modification de la base Turso, des prix, des stocks déjà saisis, de la logique FWB, de l'email ou de la présentation du radar. La saisie se fait avec le bouton existant.

## Installation Windows CMD

Extraire l'archive à la racine du projet en écrasant les fichiers correspondants.

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git add frontend/admin.html backend/tests/marketStockPages.test.js INSTALLATION-STOCK-RELECTURES.md
git diff --cached --stat
git commit -m "Schedule stock observations by radar scarcity and value"
git pull --rebase --autostash origin main
git push origin main
```

Si le rebase signale un conflit, le résoudre avant le push. Attendre la publication GitHub Pages et actualiser la page Administration (Ctrl+F5).

## Validation

153 tests automatisés réussis, dont les tests de seuils, du premier relevé, de la distinction des variantes, du radar unifié et du redémarrage des délais après une saisie. Testé sur la copie du projet et non sur les données de production.
