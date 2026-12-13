# Valorisation relative V5 — graphique, regroupement des langues, diagnostic

Mise à jour incrémentale après installation réussie de la V4. Le ZIP ne contient
que les quatre fichiers du module, deux tests et ce guide. Aucun changement
aux algorithmes de prix, aux données, à l’administration, à Turso, à Vercel ni
aux workflows GitHub Actions.

## Installation Windows CMD

Placer le ZIP dans Documents. Vérifier d'abord l'état local :

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git status --short
```

Si le dépôt contient des modifications locales non liées, les sauvegarder
séparément avant extraction. Un classeur Excel modifié n'a pas besoin d'être
commité avec la V5. Après extraction :

```cmd
tar -xf ..\mtg-portfolio-valorisation-relative-v5.zip
node --test backend\tests\relativeValuation.test.js backend\tests\relativeValuationPage.test.js
git add frontend/relative-valuation* backend/tests/relativeValuation* INSTALLATION-VALORISATION-RELATIVE.md
git diff --cached --stat
git commit -m "Improve relative valuation chart and edition grouping V5"
```

Si `git status --short` montre que `uploads/collection.xlsx` est modifié,
le sauvegarder temporairement avant le rebase (ne pas stasher si le classeur
n'est pas modifié) :

```cmd
git stash push -m "Sauvegarde Excel avant V5" -- uploads/collection.xlsx
```

Puis :

```cmd
git pull --rebase origin main
git push origin main
```

Uniquement si un stash Excel a été créé et si le pull/push a réussi :

```cmd
git stash pop
```

Arrêter en cas d'erreur ou de conflit. Ne pas utiliser `git add .` ou
`git push --force`. Pas de nouveau patch à appliquer et pas de Sync Excel.

## Nouveautés V5

- Graphique directement après les filtres et les quatre indicateurs. Les
  classements et tableaux restent disponibles en dessous. Le comparateur
  d'impressions et la découverte V4 sont conservés.
- Le graphique utilise la largeur disponible (sur un grand écran, hauteur
  de référence 700 px CSS, sans le plafond CSS de 570 px). En mode automatique,
  l'axe des stocks commence juste avant le plus petit stock affiché si tous
  sont positifs. Cocher « Axe stock depuis zéro » pour revenir à l'origine.
  Lorsqu'un stock réel est égal à zéro, l'origine reste toujours zéro.
- Les deux limites de prix sont vides au chargement : aucune carte n'est
  masquée simplement parce que son prix dépasse 500 € ou est inférieur à 5 €.
  Les filtres peuvent toujours être saisis manuellement.
- Nouvelle vue « Par édition · langues regroupées ». Une impression contribue
  une seule fois, avec son stock total et un seul prix du grade choisi. Les
  variantes distinctes restent distinctes. La vue conserve une référence
  par semestre en mode historique. Prix bruts de la langue choisie : l'effet
  langue n'est pas neutralisé dans cette vue, contrairement au mode global
  ajusté. Le mode séparé par édition/langue d'origine reste disponible.
- Langue automatique : utilise en premier la langue préférée (relevé, anglais,
  français, autre langue suivie) si un prix compatible existe. Dans le cas
  contraire, utilise une autre langue possédée/suivie du même grade, de la
  même impression, avec les mêmes règles de date. Le prix et la langue réels
  restent affichés. Aucun mélange de prix, aucun nouveau calcul de prix ;
  un filtre de langue explicite n'utilise jamais de langue alternative.
- Recherche dans le graphique : les points correspondants restent visibles en
  surbrillance, les autres sont atténués. Le résultat indique le prix, le stock,
  la langue et l'édition. Une impression écartée par un filtre de prix ou de
  courbe peut être réaffichée via « Afficher » ; la recherche explique les
  exclusions pour stock absent, invalide, ancien, contradictoire, prix
  incompatible, périmètre ou qualité. Aucune donnée de stock n'est inventée.

Exemple vérifié sur la watchlist fournie du 12 décembre : Volcanic Island FBB
en français a un NM estimé de 1854,61 €. V4 l'écartait dès lors que la limite
par défaut était 500 €. V5 permet de l'afficher si un stock valide est
disponible, sans changer son prix. Ce constat ne confirme pas le stock
effectivement présent dans Turso.

## Fonctions V4 conservées

## Comparateur de la même carte

Saisir un nom anglais, par exemple Meekstone, puis sélectionner NM ou EX.
La comparaison rassemble les impressions du périmètre, qu'elles soient ou non
possédées/suivies, indépendamment des filtres du graphique. Pour les impressions
possédées/suivies, afficher le prix estimé NM/EX existant (sans recalcul), le stock
réel et sa date si disponibles, l'écart global ajusté et l'écart même carte.
Les autres impressions ont un prix de catalogue distinct, indicatif et sans
grade, ou un prix indisponible ; aucun stock n'est fabriqué.

Le signal supplémentaire compare le rapport (prix / référence globale ajustée)
de l'impression à la médiane des rapports de ses autres éditions.
L'impression elle-même et les variantes de sa propre édition sont exclues de
la référence ; chaque autre édition contribue une fois par médiane. Les stocks
doivent être à au plus 90 jours d'écart et les dates de prix à 30 jours d'écart.
Les stocks nuls, manquants ou sans référence globale ne peuvent pas être classés.
Seuil multiplicatif ×1,30 pour un signal sous/sur-coté ; faible confiance si
les relevés ont plus de 180 jours, les prix sont peu étayés ou les petits groupes
peu documentés. Un seul autre groupe donne un résultat exploratoire.
La courbe V3 ne change pas : l'écart même carte est distinct, réduit en partie
l'effet commun de la jouabilité, et ne mesure pas la demande ni la rentabilité.
Le comparateur affiche le prix estimé le plus bas parmi ceux suffisamment
étayés et, s'il existe, l'écart relatif le plus favorable non marqué fragile.

## Découverte à 5 € ou plus

- Toutes les éditions déjà présentes dans le catalogue de collection, y compris
  Legends Italian et The Dark Italian. Le script ajoute Rinascimento
  (Renaissance italienne) si le catalogue de cette édition peut être téléchargé.
- Compare au seuil les impressions non possédées et non suivies. Les variantes
  dont l'association est ambiguë sont signalées à vérifier.
- Prix indicatif non-foil, sans grade : Trend Cardmarket si Scryfall permet de
  rattacher un identifiant de produit exact à l'impression ; sinon prix EUR
  Scryfall. Les références partagées entre éditions sont signalées indirectes.
- FWB : référence Revised séparée, jamais présentée comme prix propre.
  Legends Italian/The Dark Italian : prix propre indicatif seulement si un
  identifiant de produit distinct de l'anglais est attesté dans les données ;
  sinon référence anglaise à vérifier. Un prix proxy ne constitue jamais un
  franchissement constaté. Certaines impressions italiennes peuvent rester
  sans prix propre ; une référence proxy sous 5 € peut masquer un prix propre
  plus élevé. La vue « Prix manquants / proxy sous le seuil » permet de les
  repérer pour vérification manuelle.
- Un franchissement nécessite deux relevés comparables : ancien prix positif
  strictement inférieur à 5 €, nouveau prix supérieur ou égal à 5 €, même
  impression et même source de prix directe. Le premier relevé au-dessus du
  seuil est indiqué comme « au seuil », sans inventer une date de franchissement.
  Une bascule de source n'est pas assimilée à une hausse.
- La liste se met à jour au chargement, d'après les cartes possédées et
  suivies. Aucun ajout/retrait automatique, y compris quand une carte suivie
  repasse sous 5 €. Le lien Administration préremplit la fiche lorsqu'il n'y a
  pas d'ambiguïté de variante ; il faut confirmer soi-même l'enregistrement.
  En cas de variante, le numéro du catalogue reste affiché pour vérifier la
  version Cardmarket avant de l'ajouter. Aucun prix ni stock n'est écrit.

## Vérifications V5

54 tests Node.js sur 54 réussis : 33 tests des modules de valorisation et de
découverte, 21 tests d'origine. Tests des limites de prix, de la recherche,
du regroupement des langues, du remplacement automatique par une autre
langue suivie du même grade et des diagnostics d'exclusion. Vérification du
rendu par DOM simulé ; pas de navigateur réel local (binaire Chromium absent).
Validation finale sur les stocks Turso réels à effectuer par l'utilisateur.
