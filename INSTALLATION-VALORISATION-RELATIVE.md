# Valorisation relative V4 — réimpressions et découverte des cartes

Mise à jour incrémentale par-dessus la V3. Aucun changement aux algorithmes
existants de prix, au radar, au classeur Excel, aux tables SQLite/Turso ou aux
saisies. Les trois modes V3 restent disponibles. Les éditions italiennes sont
activées par défaut ; Alpha, Beta et Power 9 restent exclus.

## Installation Windows (CMD)

Vérifier que les modifications locales sont sauvegardées avant de commencer :
```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git status --short
git pull --rebase origin main
```

Si Git refuse à cause de modifications locales non commitées, les sauvegarder
séparément (commit, ou stash sans perte) avant le rebase. Ne jamais forcer le push.
Placer le fichier ZIP dans Documents. Puis :

```cmd
tar -xf ..\mtg-portfolio-valorisation-relative-v4.zip
git apply --check --ignore-whitespace INTEGRATION-VALORISATION-V4.patch
git apply --ignore-whitespace INTEGRATION-VALORISATION-V4.patch
node --test backend\tests\relativeValuation.test.js backend\tests\relativeValuationPage.test.js backend\tests\relativeDiscovery.test.js
git add frontend/relative-valuation* backend/tests/relativeValuation* backend/tests/relativeDiscovery.test.js backend/buildRelativeDiscovery.js frontend/admin.html .github/workflows/daily-pages-update.yml INSTALLATION-VALORISATION-RELATIVE.md
git diff --cached --stat
git commit -m "Add reprint comparison and daily card discovery V4"
git pull --rebase origin main
git push origin main
```

Arrêter dès qu'une commande affiche une erreur. Le fichier PATCH ajoute deux
blocs ciblés dans le workflow quotidien et un préremplissage du formulaire
d'administration ; il ne remplace pas ces fichiers. Le premier `git apply --check`
valide sa compatibilité avec les fichiers réellement présents sur la machine.
Ne pas appliquer deux fois le patch. Le commit ne doit contenir que les
modifications voulues ; ne pas utiliser `git add .`.

Le push normal publie déjà l'interface avec le catalogue existant. Le premier
rafraîchissement de découverte intervient au prochain lancement programmé de
« Daily Portfolio Update and Pages Deploy », ou lors d'un lancement manuel de
ce workflow. Pas besoin de Sync Excel. Le nouveau script peut aussi être testé
localement avec `node backend/buildRelativeDiscovery.js` (connexion Internet
nécessaire). Il ne modifie que `frontend/data/relative-discovery.json`.
Si le script échoue, la publication normale continue et le fichier précédent
est conservé. Le nouveau fichier est commité dans le workflow quotidien
uniquement lorsqu'il existe.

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

## Vérifications

50 tests Node.js sur 50 réussis, dont 29 du module et de la découverte.
Tests du modèle, des réimpressions, du franchissement avec sources distinctes,
de l'interface simulée et des tests existants de prix et de stocks.
Validation du patch sur les fichiers fournis. Pas d'accès aux stocks Turso
de production, pas de validation du téléchargement réel du Price Guide/Scryfall
depuis GitHub Actions ni de test du rendu en navigateur réel. Le catalogue
quotidien est non bloquant pour cette raison.
