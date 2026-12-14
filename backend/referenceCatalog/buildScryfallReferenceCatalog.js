const fs = require("fs");
const path = require("path");
const db = require("../database");
const { italianReferenceRule } = require("../pricingEngine/italianPricing");

const REFERENCE_CARDS_PATH = path.join(__dirname, "..", "data", "referenceCards.json");
const OUTPUT_PATH = path.join(__dirname, "..", "data", "referenceCatalog.json");
const MISSING_PATH = path.join(__dirname, "..", "data", "missingReferences.json");

function normalize(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}
function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(rows || []);
    });
  });
}


function cardName(card) {
  return card.nomCarte || card.nomBase || card.name || "";
}
function baseCardName(card) {
  return card.nomBase || card.nomCarte || card.name || "";
}
function cardVersion(card) {
  return card.version || card.variant || null;
}

function same(value1, value2) {
  return normalize(value1) === normalize(value2);
}

function findReferenceRule(card, referenceCards) {




  // Les 15 impressions de terrains de base FBB français
  // utilisent leur propre prix Cardmarket, comme les autres FBB.
  const landName = baseCardName(card)
    .replace(/\s*\(V\.[123]\)\s*$/i, "")
    .trim();

  const version =
    cardVersion(card) ||
    cardName(card).match(/\(V\.[123]\)/i)?.[0] ||
    baseCardName(card).match(/\(V\.[123]\)/i)?.[0];

  const isFbbBasicLand =
    same(card.edition, "Foreign Black Bordered") &&
    same(card.langue, "French") &&
    ["Forest", "Island", "Mountain", "Plains", "Swamp"]
      .some(name => same(landName, name)) &&
    /^V\.[123]$/i.test(
      String(version || "").replace(/[()]/g, "")
    );

  if (isFbbBasicLand) {
    return null; // Modèle standard, référence = carte elle-même
  }

  /*
   * 1. Les règles explicites restent toujours prioritaires.
   *
   * Elles permettent de gérer les vraies exceptions :
   * manual_only, proxy particulier, version spécifique, etc.
   */
  const explicitRule =
    referenceCards.find(rule => {
      const sameIdentity =
        same(rule.nomCarte, baseCardName(card)) &&
        same(rule.displayEdition, card.edition) &&
        same(rule.displayLanguage, card.langue);

      if (!sameIdentity) return false;

      if (!rule.displayVersion) return true;

      return same(
        rule.displayVersion,
        cardVersion(card)
      );
    }) || null;

  if (explicitRule) {
    return explicitRule;
  }


  const italianRule = italianReferenceRule(card);
  if (italianRule) return italianRule;

  /*
   * 2. Règle générale FWB.
   *
   * Une carte Foreign White Bordered FR/DE/IT possède
   * son propre modèle de prix :
   *
   *   carte + FWB + langue + état
   *
   * Les observations de cette impression/langue servent
   * donc à déterminer son niveau relatif.
   *
   * En revanche son évolution quotidienne est pilotée
   * par la même carte en Revised English.
   */
  const isFwb =
    same(
      card.edition,
      "Foreign White Bordered"
    );

  const isSupportedFwbLanguage =
    [
      "French",
      "German",
      "Italian"
    ].some(language =>
      same(card.langue, language)
    );

  if (
    isFwb &&
    isSupportedFwbLanguage
  ) {
    return {
      nomCarte: baseCardName(card),

      displayEdition:
        card.edition,

      displayLanguage:
        card.langue,

      referenceName:
        baseCardName(card),

      referenceEdition:
        "Revised",

      referenceLanguage:
        "English",

      pricingModel:
        "edition_ratio",

      marketReferenceType:
        "same_card_different_printing_proxy",

      marketReferenceRole:
        "evolution_only",

      automaticRule:
        "fwb_to_revised"
    };
  }


  /*
   * 3. Aucune règle spéciale.
   */
  return null;
}

function findPortfolioCard(
  portfolio,
  name,
  edition,
  language,
  version = null
) {
  return portfolio.find(card => {
    const sameIdentity =
      same(baseCardName(card), name) &&
      same(card.edition, edition) &&
      same(card.langue, language);

    if (!sameIdentity) return false;

    if (!version) return true;

    return same(cardVersion(card), version);
  }) || null;
}

function slim(card) {
  if (!card) return null;

  return {
    nomCarte: cardName(card),
    edition: card.edition || null,
    langue: card.langue || null,
    version: cardVersion(card),
    scryfallId: card.scryfallId || card.idScryfall || card.id || null,
    scryfallUri: card.scryfallUri || card.scryfall_uri || null,
    image: card.image || card.imageUrl || card.image_uris?.normal || null,
    trendPrice: Number(card.trendPrice || 0),
    avg1: Number(card.avg1 || 0),
    avg7: Number(card.avg7 || 0),
    avg30: Number(card.avg30 || 0)
  };
}

function buildMissingReferences(catalog) {
  const missingMap = new Map();

  catalog
    .filter(x => !x.referenceFound && x.model !== "manual_only")
    .forEach(x => {
      const key = [
        normalize(x.nomCarte),
        normalize(x.edition),
        normalize(x.langue),
        normalize(x.model)
      ].join("|");

      if (!missingMap.has(key)) {
        missingMap.set(key, {
          nomCarte: x.nomCarte,
          edition: x.edition,
          langue: x.langue,
          model: x.model,
          expectedReference: x.expectedReference || null
        });
      }
    });

  return [...missingMap.values()].sort((a, b) => {
    if (a.edition !== b.edition) return a.edition.localeCompare(b.edition);
    if (a.langue !== b.langue) return a.langue.localeCompare(b.langue);
    return a.nomCarte.localeCompare(b.nomCarte);
  });
}

async function main() {
  const portfolio = await all(`
    SELECT
      c.*,
      cp.trendPrice,
      cp.lowPrice,
      cp.avgPrice,
      cp.avg1,
      cp.avg7,
      cp.avg30
    FROM cards c
    LEFT JOIN cardmarket_prices cp
      ON cp.id = (
        SELECT MAX(id)
        FROM cardmarket_prices
        WHERE cardId = c.id
      )
    WHERE c.isActive IS NULL
       OR c.isActive = 1
    ORDER BY c.id
  `);

  const referenceCards =
    readJson(REFERENCE_CARDS_PATH, []);

  console.log(
    `Collection chargée depuis SQLite/Turso : ${portfolio.length} carte(s)`
  );

  const catalog = portfolio.map(card => {
    const rule = findReferenceRule(card, referenceCards);

    let model = "standard";
    let reference = card;
    let expectedReference = null;

    if (rule) {
  model = rule.pricingModel || "standard";

  const hasExternalReference =
    Boolean(rule.referenceName) &&
    Boolean(rule.referenceEdition) &&
    Boolean(rule.referenceLanguage);

  if (model === "manual_only") {
    reference = null;
  } else if (hasExternalReference) {
    expectedReference = {
      nomCarte: rule.referenceName || rule.nomCarte,
      edition: rule.referenceEdition,
      langue: rule.referenceLanguage,
      version: rule.referenceVersion || null
    };

    reference = findPortfolioCard(
      portfolio,
      expectedReference.nomCarte,
      expectedReference.edition,
      expectedReference.langue,
      expectedReference.version
    );
  } else {
    // Carte standard : sa propre impression fournit la référence marché.
    reference = card;
  }
}

    const displaySlim = slim(card);

    return {
  cardId: card.id || null,
  nomCarte: cardName(card),
  edition: card.edition,
  langue: card.langue,
  etat: card.etat,
  model,

  marketReferenceType:
  rule?.marketReferenceType ||
  (model === "manual_only"
    ? "no_market_reference"
    : "same_printing_market"),

marketReferenceRole:
  rule?.marketReferenceRole ||
  (model === "manual_only"
    ? "observations_only"
    : "level_and_evolution"),

usesExternalReference:
  Boolean(expectedReference),

referenceName:
  expectedReference?.nomCarte ||
  cardName(card),

referenceEdition:
  expectedReference?.edition ||
  card.edition ||
  null,

referenceLanguage:
  expectedReference?.langue ||
  card.langue ||
  null,

referenceVersion:
  expectedReference?.version ||
  cardVersion(card) ||
  null,

referenceCardFound:
  Boolean(reference),

  displayCard: {
    ...displaySlim,
    image: rule?.imageUrl || displaySlim?.image || null,
    scryfallUri: rule?.scryfallUri || displaySlim?.scryfallUri || null
  },

  priceReferenceCard: slim(reference),

referenceFound: Boolean(reference),

usesExternalReference: Boolean(expectedReference),

expectedReference
};
  });

  const missing = buildMissingReferences(catalog);

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(catalog, null, 2));
  fs.writeFileSync(MISSING_PATH, JSON.stringify(missing, null, 2));

  console.log(`Reference catalog généré : ${OUTPUT_PATH}`);
  console.log(`Cartes traitées : ${catalog.length}`);
  console.log(`Références trouvées : ${catalog.filter(x => x.referenceFound).length}`);
  console.log(`Références manquantes lignes : ${catalog.filter(x => !x.referenceFound && x.model !== "manual_only").length}`);
  console.log(`Références manquantes uniques : ${missing.length}`);
  console.log(`Références manquantes exportées : ${MISSING_PATH}`);
}

main()
  .then(() => {
    db.close();
  })
  .catch(error => {
    console.error(
      "Erreur génération referenceCatalog :",
      error
    );

    db.close();
    process.exitCode = 1;
  });