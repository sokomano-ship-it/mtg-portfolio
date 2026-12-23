# Saisie rapide — écarter les petites anomalies

Ce correctif concerne uniquement la section 1b d'administration, après la mise à jour des fréquences de relevés de stock et du radar du 23 décembre 2026.

Après le premier relevé, une impression est exclue des propositions automatiques de nouvelle saisie si :
- le Trend Cardmarket propre à l'impression est connu, positif et inférieur ou égal à 0,30 € ;
- tous ses derniers prix saisis par état disponibles sont eux aussi inférieurs ou égaux à 0,30 €.

Le pourcentage de variation sur une petite valeur ne peut donc plus provoquer une réobservation prioritaire. La carte revient dans la file normale si son Trend dépasse 0,30 € ou si une saisie récente par état contredit le faible Trend. Une ancienne observation élevée remplacée par une saisie faible du même état n'empêche pas l'exclusion.

Le Trend absent, les références d'autres éditions et les prix NM pris à défaut de Trend ne sont pas assimilés à un Trend propre de faible valeur. Cela évite de masquer un prix significatif à cause d'une mauvaise référence ou d'une anomalie comme War Elephant V.2. Les premiers relevés restent prioritaires et la saisie manuelle reste disponible. Les estimations, le Trend, les observations existantes, le radar et les relectures de stock ne sont pas modifiés.

## Installation dans CMD

Extraire l'archive à la racine du projet en écrasant les fichiers correspondants.

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git add frontend/admin.html backend/tests/adminPerformance.test.js INSTALLATION-PRIORITE-PRIX-FAIBLES.md
git diff --cached --stat
git commit -m "Skip low-value price reobservations"
git pull --rebase --autostash origin main
git push origin main
```

Si le rebase signale un conflit, résoudre avant de pousser. Attendre la publication GitHub Pages et actualiser la page Administration avec Ctrl+F5. Le compteur de couverture des saisies est indépendant de cette sélection.

158 tests automatisés réussis dans la copie du projet. Les données de production n'ont pas été modifiées ni vérifiées.
