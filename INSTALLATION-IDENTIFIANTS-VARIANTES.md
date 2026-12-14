# Correctif des identifiants des variantes — 14/12/2026

**Aucune modification de l'algorithme de prix, aucun filtre, aucune simulation ou protection contre les anomalies de marché.** Les six valeurs Cardmarket (Trend, Low, Avg, Avg1, Avg7, Avg30) sont importées telles quelles, avec les conversions préexistantes. Le cas Giant Tortoise V.2 à 0,02 € est conservé.

## Ce qui change

- Le suffixe V.n de la collection ou de l'Administration est résolu via la table de correspondance déjà utilisée par le checklist, et non par ordre alphabétique des numéros de collection.
- 513 correspondances de variantes ont été vérifiées à partir de Scryfall (impression exacte), du catalogue et du Price Guide officiels Cardmarket. Le catalogue de produits consulté est daté du 14/12 et le guide de prix du 12/12. La table est une référence d'identité, pas une source de prix quotidiens.
- Les 15 terrains de base Revised conservent strictement les identifiants historiques explicites déjà employés par les références FBB. Les Forest V.2/V.3 (#305/#306) avaient des IDs Cardmarket Scryfall dans une autre extension : les IDs 5813/5814 déjà validés dans le projet priment. Le prix EUR Scryfall lié à une mauvaise extension n'est pas recopié.
- Les 2 Stone-Throwing Devils Arabian Nights sont signalés comme non validés : les produits Cardmarket 6793/6794 existent et ont tous deux des prix, mais les correspondances V.1/V.2 ne sont pas établies de façon fiable et Scryfall omet les IDs. Aucune nouvelle association hasardeuse n'est créée.
- Correction des métadonnées (Scryfall, image, Cardmarket) de la collection directement lors du prochain import du Price Guide ; aucune réimportation Excel nécessaire. Les nouvelles cartes et les cartes suivies déjà résolues passent par la même table.
- En cas d'impression inconnue ou de prix officiel manquant, aucun nouveau prix d'une autre variante n'est importé. L'historique existant et les observations demeurent inchangés, ce qui signifie qu'une ancienne valeur de marché peut rester affichée jusqu'à la résolution du cas. L'audit le signale.
- Les images françaises exactes ont été recherchées pour les éditions localisées concernées dans l'export. En l'absence de langue exacte vérifiée pour une carte future, l'image anglaise correspondante est utilisée et comptabilisée dans l'audit; le prix et la langue saisie de la carte ne sont pas modifiés.
- Les produits FWB/FBB, les éditions italiennes et Renaissance/Rinascimento, ainsi que les cartes suivies en mode manuel sont explicitement hors de ce correctif. Les règles existantes ne sont pas modifiées. Les 15 ID Revised utilisés comme référence FBB sont maintenus à l'identique.
- Le module de valorisation relative utilisera les données corrigées du prochain export, sans changement de formule.
- L'audit est inclus dans `npm run build:pages`. Il est donc exécuté lors des workflows quotidiens (hors simple push de déploiement) et de synchronisation Excel, après la mise à jour des cartes suivies. Les corrections et avertissements sont consignés dans les logs GitHub Actions. Il distingue les erreurs des doublons légitimes (plusieurs exemplaires de la même impression).
- Aucun changement de base Turso, ni suppression de données, ni modification des stocks ou observations. Les mises à jour SQLite existantes persistent via le workflow habituel. Pour les cartes Administration, Turso contient les identités saisies et les métadonnées marché sont recalculées à chaque build.
- Aucun ancien Trend n'est recalculé ou réécrit rétroactivement. Le seul relevé du jour est mis à jour comme auparavant. Pour les variantes de la collection, la source du nouveau relevé contient le #idProduct utilisé. Les sauts à la date de correction peuvent donc être des effets de correction d'identifiant et non des mouvements du marché.

## Vérification sur l'export fourni du 12/12/2026

4052 lignes d'export ; 334 lignes de variantes avec association vérifiée dont 202 à corriger (154 impressions/langues distinctes), 2 lignes signalées sans association vérifiée. Dans la simulation des seules métadonnées sur une copie en mémoire : 76 groupes de variantes partageant un ID à tort avant, 0 après. Les chiffres ne préjugent pas du contenu actuel de Turso.

Exemples :
- Rukh Egg V.1 : 6832 (#43), V.2 : 6831 (#43†).
- Mishra's Factory V.1 : 6937 (#80c), V.2 : 6938 (#80a), V.3 : 6939 (#80b), V.4 : 6940 (#80d).
- Strip Mine V.1/V.2/V.3/V.4 : 6942/6943/6944/6945.
- Giant Tortoise V.2 : 6799 ; le Trend brut de 0,02 € est importé sans changement.
- 84 tests réussis, dont les 11 nouveaux tests de variantes et les tests précédents (notamment prix italiens et valorisation relative). Le test de l'import quotidien passe par une base SQLite en mémoire et un Price Guide simulé. Le dépôt distant et Turso de production n'ont pas été modifiés.

## Installation sous Windows

Décompresser le ZIP dans `C:\Users\sokom\Documents\mtg-portfolio2` et accepter le remplacement des fichiers concernés. Le ZIP est un correctif de code, il ne contient aucun fichier de collection, base, secret ou historique.

Avant le commit, si tu veux contrôler les modifications :

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git status --short
node --test backend/tests/variantIdentity.test.js
```

Les tests SQLite de ce correctif et l'audit utilisent Node.js 24 comme les workflows GitHub. Sur une version plus ancienne, effectuer les tests sur Node 24.

```cmd
git add INSTALLATION-IDENTIFIANTS-VARIANTES.md package.json backend/data/verifiedVariantIdentities.json backend/pricingEngine/variantIdentity.js backend/pricingEngine/cardmarketLookup.js backend/enrichScryfall.js backend/updateCardmarketFromPriceGuide.js backend/resolveTrackedMarketCards.js backend/updateTrackedMarketCardsPrices.js backend/auditVariantIdentities.js backend/tests/variantIdentity.test.js
git commit -m "Correct variant-specific Cardmarket and Scryfall identities"
git pull --rebase --autostash origin main
git push origin main
```

Ne pas utiliser de push forcé. Si le rebase présente des conflits, arrêter et les examiner. Les classeurs et fichiers non suivis ne sont pas ajoutés par ces commandes. Si `uploads/collection.xlsx` a lui-même changé et doit être publié, faire un commit dédié avant le rebase/push.

**Important :** le workflow déclenché automatiquement sur un push ne recalcule pas les prix. Après le push, ouvrir GitHub → Actions → *Daily Portfolio Update and Pages Deploy* → *Run workflow* (branche main). Éviter de lancer en même temps le workflow de synchronisation Excel. Une simple publication Pages ne suffit pas à corriger les valeurs.

Une fois terminé, vérifier les Trends et les illustrations Rukh Egg et Mishra's Factory, et vérifier Vaevictis Asmadi Italian / Serendib Efreet FWB. Les anciens points de l'historique ne sont pas reconstruits. Consulter le step Build portfolio et les messages VARIANT CORRIGÉE / AUDIT VARIANTES.

Audit local en lecture seule (si base SQLite locale à jour) :
```cmd
npm run audit:variants
```
Audit de l'export frontend sans accès à la base :
```cmd
node backend/auditVariantIdentities.js --watchlist
```

## Mise à jour future des correspondances

La table `backend/data/verifiedVariantIdentities.json` contient les associations de variantes vérifiées à cette date. En cas de nouvelle version non répertoriée, l'audit la signalera sans inventer d'ID. Valider l'impression exacte et le produit officiel avant d'ajouter un nouvel enregistrement. Une carte sans suffixe V.n demeure traitée par le mécanisme préexistant.
