# Correction : apprentissage des cartes suivies non possédées

## Problème

Volcanic Island Unlimited, English, possédait un relevé NM à 2 150 € mais
était estimée NM à 1 680,65 €. Dans la simulation archivée, le NM avait un
poids propre de 25 % : une date de saisie, et pas de modèle standard appris
pour cette impression suivie. Le trainer ne créait de tels modèles que
pour les impressions possédées (hors chemins dédiés italien et variantes).

## Correction

- Les impressions suivies ordinaires non possédées dont la cotation de
  marché est vérifiée (identité exacte et ID produit Cardmarket de la
  cotation) passent désormais dans le modèle standard existant.
- Le ratio condition/cotation est appris à partir d'une cotation réelle
  de la même impression et langue, au plus tard à la date du relevé
  manuel (écart maximal 7 jours). Une cotation ancienne non datée,
  non vérifiée ou provenant d'un autre produit est exclue de cette
  calibration. Aucune valeur n'est écartée pour son montant.
- Les cotations vérifiées sont archivées avec leur ID produit et leur
  date réelle dans les snapshots existants (JSON/Turso, sans migration).
  Si l'ancien export watchlist contient une cotation propre vérifiée
  récente, elle peut aussi fournir une ancre datée de transition.
- S'il n'existe aucun couple historique valide, le calcul précédent
  (fallback) est conservé. Pas de reconstitution rétroactive, pas de
  recalage sur le Trend actuel pour une ancienne saisie.
- La pondération bayésienne, le modèle global, les modèles possédés,
  FWB/FBB, italiens, Renaissance, manuels et variantes restent inchangés.
  L'estimation NM n'est pas forcée à égaler un prix manuel. Le lookup des
  modèles nouvellement entraînés conserve aussi les apostrophes.
- Aucune modification du frontend, du radar, des stocks, des fichiers
  Excel ou des observations. Compatible avec les correctifs V3 de stocks
  (aucun fichier commun).

## Installation

Décompresser l'archive à la racine du projet, en conservant les chemins.
Depuis CMD :

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2

git add backend/pricingEngine/modelTrainer.js backend/pricingEngine/gradeEstimator.js backend/pricingEngine/trackedStandardCalibration.js backend/savePriceHistorySnapshot.js backend/tests/trackedStandardCalibration.test.js INSTALLATION-APPRENTISSAGE-CARTES-SUIVIES.md

git commit -m "Train standard pricing for verified followed printings"

git pull --rebase --autostash origin main

git push origin main
```

Dans Administration, refaire un vrai relevé pour Volcanic Island,
Unlimited, English, notamment NM et EX; saisir les minima réels constatés
pour l'impression/langue/état, pas des estimations. Les anciens relevés
corrects sont à conserver.

Attendre que les jobs précédents (y compris celui déclenché par le push)
soient terminés. Lancer ensuite manuellement **Daily Portfolio Update and
Pages Deploy** depuis GitHub Actions. Un simple push ne réentraîne pas le
modèle sur ce projet. Si possible, faire le nouveau relevé le jour même du
recalcul pour disposer d'une ancre contemporaine.

Dans l'étape Build portfolio, vérifier la ligne :
`Cartes suivies ordinaires calibrées sur cotation propre : ...`.
Puis contrôler le prix estimé et les observations de Volcanic Island
Unlimited, English dans le site publié.

## Validation

201 tests automatisés réussis sur la copie locale. Les tests incluent
le vrai trainer et le vrai estimateur de grades avec données synthétiques
contrôlées; identités et dates erronées, données sans provenance, absence
d'historique ancien, stabilité des autres modèles et archives, et
sensibilité au Trend. L'ancien prix est reproduit dans un cas de test :
1 680,65 €. Avec une ancre ancienne vérifiée simulée et un nouveau relevé,
le test donne 1 741,97 €; ce n'est pas une prévision de la valorisation
réelle. La base Turso de production et le guide Cardmarket du jour ne
sont pas accessibles depuis ces tests. Un nouveau relevé réel est
nécessaire pour valider l'effet sur la carte concernée.
