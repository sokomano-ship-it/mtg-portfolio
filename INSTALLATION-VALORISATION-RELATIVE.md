# Valorisation relative V6 corrigée — versions Cardmarket et découverte fiable

Mise à jour incrémentale après installation de la V5. Remplace intégralement le ZIP V6 précédent (ne pas installer les deux). Les algorithmes de
prix existants, le modèle statistique, Turso, le classeur Excel, l'API et les
workflows GitHub Actions ne sont pas modifiés.

## Installation CMD

Télécharger le ZIP dans Documents puis :

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git status --short
tar -xf ..\mtg-portfolio-valorisation-relative-v6-corrigee.zip
node --test backend\tests\relativeValuation.test.js backend\tests\relativeValuationPage.test.js backend\tests\relativeDiscovery.test.js
git add frontend/relative-valuation* frontend/data/relative-variant-map.json backend/buildRelativeDiscovery.js backend/tests/relativeValuation* backend/tests/relativeDiscovery.test.js INSTALLATION-VALORISATION-RELATIVE.md
git diff --cached --stat
git commit -m "Correct relative valuation V6 discovery variants and prices"
```

Si le classeur Excel apparaît modifié dans le statut Git, le sauvegarder
temporairement par :

```cmd
git stash push -m "Sauvegarde Excel avant V6" -- uploads/collection.xlsx
```

Puis :

```cmd
git pull --rebase origin main
git push origin main
```

Uniquement si un stash Excel a été créé, le restaurer après un push réussi
(`git stash pop`). Arrêter dès une erreur ou un conflit, éviter le push forcé.
Pas de Sync Excel, pas de patch d'intégration supplémentaire.

## Correction des suggestions à 5 € (V6 corrigée)

- Le catalogue distingue les impressions ordinaires et les impressions
  spéciales. Fire Ants (Urza's Saga #187) = 0,43 € dans l'export fourni ;
  #187s = 68,62 € pour une autre impression spéciale. La carte standard
  ne franchit donc pas le seuil.
- Les variantes promotionnelles explicitement identifiées, cartes marquées,
  numéros spéciaux non vérifiés, jetons, cartes digitales, impressions
  exclusivement foil et entrées personnalisées non vérifiées sont exclues de
  la découverte du catalogue. Les variantes ordinaires a/b/c/d et les 14
  variantes † d'Arabian Nights (V.2 vérifiées) sont conservées.
- La règle s'applique également aux anciens snapshots de découverte déjà
  publiés, même sans catégorie explicite, et au nouvel export quotidien.
  Le prix exact quotidien exige une concordance du nom, de l'identifiant et
  du numéro d'impression. Un produit Cardmarket partagé par plusieurs
  variantes distinctes d'une même édition ne déclenche plus de suggestion ;
  le prix est indiqué comme manquant, sans inventer de valeur.
- Vérification sur les exports fournis du 12 décembre : 480 suggestions avant,
  471 après, soit 9 impressions spéciales en moins (dont Fire Ants, Drudge
  Skeletons, Diabolic Servitude et Unworthy Dead). Aucune suppression de
  carte réellement possédée/suivie ni de ses données de prix ou de stock.
  Les prix ordinaires peuvent encore être indicatifs et les proxies FWB/IT
  restent explicitement à vérifier. La correction ne valide pas chaque
  cotation du catalogue contre une annonce NM/EX en direct.

## Changements V6

- La nouvelle table statique `frontend/data/relative-variant-map.json`
  contient 545 associations : les 541 associations déjà présentes dans le
  projet (`backend/edition-checklist-overrides.json`) et quatre associations
  supplémentaires vérifiées pour Mishra's Factory Antiquities via le
  catalogue CardPal (https://mycardpal.com/magic/set/antiquities).
- V.1 = 80c, V.2 = 80a, V.3 = 80b, V.4 = 80d. Strip Mine :
  V.1 = 82d, V.2 = 82b, V.3 = 82a, V.4 = 82c.
- La découverte affiche le nom complet Cardmarket avec la version (V.x)
  lorsqu'une correspondance unique est vérifiée. Le numéro Scryfall est
  affiché en l'absence de correspondance. Aucun ordre alphabétique des
  suffixes n'est utilisé pour deviner la version.
- La détection des variantes déjà suivies utilise la version explicite dans
  le nom ou le champ version, plutôt que l'identifiant Scryfall partagé
  par plusieurs variantes. Les huit variantes de Mishra's Factory et de
  Strip Mine d'Antiquities sont reconnues comme déjà suivies dans l'export
  transmis ; la liste réelle suit toujours les données de l'API.
- Le préremplissage Administration utilise le nom exact avec (V.x) pour
  une variante vérifiée et non suivie. Si plusieurs correspondances sont
  possibles, la variante reste à vérifier manuellement sans préremplissage
  ambigu. On peut rechercher une carte avec ou sans version.
- Le comparateur de réimpressions indique les versions vérifiées et ne
  duplique pas les variantes suivies sous leur identité Scryfall.
- L'export de découverte quotidien embarque également les associations
  actuelles du projet, pour récupérer les futures corrections de la
  table d'origine. Le snapshot statique prend le relais lorsque l'export
  quotidien est indisponible. Les associations n'affectent pas le prix,
  la détection du seuil ni les stocks. Aucune carte n'est ajoutée ou supprimée.

Les versions spéciales hors périmètre ne déclenchent plus de suggestion. Les associations
existantes n'ont pas toutes été revérifiées individuellement sur Cardmarket.
La watchlist ancienne associait plusieurs versions de Mishra's Factory et
Strip Mine au même identifiant de marché. La V6 corrige uniquement leur
identification dans la découverte et le comparateur, pas leurs estimations
de prix historiques.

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

## Vérifications V6

60 tests automatisés réussis (39 tests des modules, 21 tests d'origine).
Validation avec le catalogue et la watchlist fournis, et tests de
correspondance des variantes, d'identifiants réutilisés, d'association
contradictoire, de recherche et de préremplissage en DOM simulé.
Pas de validation des données Turso actuelles ni de rendu en navigateur
réel dans cet environnement.
