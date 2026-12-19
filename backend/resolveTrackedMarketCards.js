const fs = require("fs");
const path = require("path");
const axios = require("axios");
const { inspectVariant, trackedIdentity, identityChanged, describe } = require("./pricingEngine/variantIdentity");
const exactPrinting = require("./pricingEngine/trackedPrintingIdentity");
const {
  buildIndexes,
  findPriceForCard,
  getProductId
} = require("./pricingEngine/cardmarketLookup");

const TRACKED_PATH = path.join(__dirname, "data", "trackedMarketCards.json");
const PRICE_GUIDE_URL =
  "https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_1.json";

const PRODUCT_CATALOG_URL =
  "https://downloads.s3.cardmarket.com/productCatalog/productList/products_singles_1.json";

function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function saveJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
}

function normalize(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}
function baseSearchName(name) {
  return String(name || "")
    .replace(/\s*\(V\.\d+\)\s*$/i, "")
    .trim();
}

function scryfallSetCode(edition) {
  const map = {
    "arabian nights": "arn",
    "antiquities": "atq",
    "legends": "leg",
    "the dark": "drk",
    "fallen empires": "fem",
    "ice age": "ice",
    "alliances": "all",
    "mirage": "mir",
    "visions": "vis",
    "weatherlight": "wth",
    "tempest": "tmp",
    "stronghold": "sth",
    "exodus": "exo",
    "urza's saga": "usg",
    "urzas saga": "usg",
    "urza's legacy": "ulg",
    "urzas legacy": "ulg",
    "urza's destiny": "uds",
    "urzas destiny": "uds",
    "revised": "3ed",
    "revised edition": "3ed",
    "fourth edition": "4ed",
    "foreign black bordered": "fbb",
    "foreign white bordered": "3ed"
  };

  return map[normalize(edition)] || null;
}

function scryfallLang(langue) {
  const map = {
    "english": "en",
    "french": "fr",
    "german": "de",
    "italian": "it"
  };

  return map[normalize(langue)] || null;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function searchScryfall(card) {
  const setCode = scryfallSetCode(card.edition);
const langCode = scryfallLang(card.langue);
const searchName = baseSearchName(card.nomCarte);

const queries = [];

if (setCode) {
  queries.push(`!"${searchName}" set:${setCode}`);
}

queries.push(`!"${searchName}"`);

  for (const q of queries) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await sleep(200);

        const response = await axios.get(
          "https://api.scryfall.com/cards/search",
          {
            params: {
              q,
              unique: "prints",
              include_multilingual: true
            },
            headers: {
              "User-Agent": "mtg-portfolio/1.0",
              "Accept": "application/json"
            },
            timeout: 20000
          }
        );

        const results = response.data.data || [];

        if (!results.length) {
          break;
        }

        let match = results[0];

        if (setCode && langCode) {
          match =
            results.find(
              c => c.set === setCode && c.lang === langCode
            ) ||
            results.find(
              c => c.set === setCode
            ) ||
            results.find(
              c => c.lang === langCode
            ) ||
            results[0];
        }

        return match;

      } catch (error) {
        const status = Number(error?.response?.status || 0);

        console.warn(
          `Scryfall ${status || "network"} : ` +
          `${card.nomCarte} | ${card.edition} | ` +
          `${card.langue} | tentative ${attempt}/3`
        );

        if (
          status === 429 ||
          status >= 500 ||
          status === 0
        ) {
          await sleep(1000 * attempt);
          continue;
        }

        break;
      }
    }
  }

  return null;
}


// Only query a known exact edition; never fall back to a general name search.
async function resolveOrdinaryPrinting(card, catalogue, request = axios.get, session = {}) {
  if (exactPrinting.validProof(card)) return card;
  const cached = exactPrinting.fromCatalogue(card, catalogue);
  if (cached) return exactPrinting.assignIdentity(card, cached);
  const set = exactPrinting.setCode(card);
  if (!set || exactPrinting.hasVariant(card)) return exactPrinting.clearIdentity(card);
  if (session.blocked) return exactPrinting.clearIdentity(card,"exact_printing_unavailable");
  const searchName = String(card.nomCarte || card.nomBase || "").trim();
  if (!searchName || searchName.includes('"')) return exactPrinting.clearIdentity(card);
  // The published exact catalogue handles the great majority of requests.
  // Localized results are preferred; same-set English is valid price identity.
  try {
    await sleep(350);
    const result = await request("https://api.scryfall.com/cards/search",{
      params:{q:`!"${searchName}" set:${set}`,unique:"prints",include_multilingual:true},
      headers:{"User-Agent":"mtg-portfolio/1.0","Accept":"application/json"},
      timeout:20000
    });
    const data=result.data;
    const printing=data && !data.has_more ? exactPrinting.fromScryfall(card,data.data) : null;
    return printing?exactPrinting.assignIdentity(card,printing):exactPrinting.clearIdentity(card);
  } catch (error) {
    const status=Number(error?.response?.status||0);
    // A transient failure must never give another edition's price.
    // 429/403 require stopping additional API searches, not repeated calls.
    if(status===429||status===403) {
      session.blocked = true;
      console.warn("Scryfall HTTP " + status + " : arrêt des recherches unitaires ; le catalogue exact reste disponible.");
    }
    return exactPrinting.clearIdentity(card,status===404?"exact_printing_not_found":"exact_printing_unavailable");
  }
}

function mergeProductsAndPrices(products, priceGuides) {
  const pricesByProductId = new Map();

  for (const price of priceGuides) {
    const idProduct = Number(price?.idProduct || 0);

    if (idProduct) {
      pricesByProductId.set(idProduct, price);
    }
  }



  return products
    .map(product => {
      const idProduct = Number(
        product?.idProduct ||
        product?.productId ||
        product?.id ||
        0
      );

      if (!idProduct) {
        return null;
      }

      return {
        ...product,
        idProduct,
        priceGuide: pricesByProductId.get(idProduct) || null
      };
    })
    .filter(Boolean);
}

async function main() {
  const trackedCards = readJson(TRACKED_PATH, []);

  console.log("TÃ©lÃ©chargement du catalogue Cardmarket...");

  const [catalogResponse, priceResponse] = await Promise.all([
    axios.get(PRODUCT_CATALOG_URL, {
      timeout: 120000,
      responseType: "json"
    }),

    axios.get(PRICE_GUIDE_URL, {
      timeout: 120000,
      responseType: "json"
    })
  ]);

  const products =
  catalogResponse.data?.products ||
  catalogResponse.data?.productList ||
  catalogResponse.data?.productsSingles ||
  [];

const priceGuides =
  priceResponse.data?.priceGuides ||
  [];

// Diagnostic temporaire
console.log(
  "Tous les produits Bayou :",
  products
    .filter(product =>
      normalize(product.name) === normalize("Bayou")
    )
    .map(product => {
      const price = priceGuides.find(
        row =>
          Number(row.idProduct) ===
          Number(product.idProduct)
      );

      return {
        idProduct: product.idProduct,
        idExpansion: product.idExpansion,
        name: product.name,
        trend: price?.trend ?? null,
        low: price?.low ?? null,
        avg30: price?.avg30 ?? null
      };
    })
);

const mergedProducts = mergeProductsAndPrices(
  products,
  priceGuides
);







  const indexes = buildIndexes(mergedProducts);

  console.log(
    `${products.length} produits dans le catalogue Cardmarket.`
  );

  console.log(
    `${priceGuides.length} prix Cardmarket chargÃ©s.`
  );

  console.log(
    `${mergedProducts.length} produits fusionnÃ©s.`
  );

  const discovery = readJson(path.join(__dirname, "..", "frontend", "data", "relative-discovery.json"), {});
  const checklist = readJson(path.join(__dirname, "..", "frontend", "data", "edition-checklist.json"), {});
  const catalogue = exactPrinting.catalogueIndex(discovery, checklist);
  let ordinaryResolved = 0, ordinaryMissing = 0;
  const ordinarySession = {};
  let resolved = 0;
  let alreadyResolved = 0;
  let skippedManual = 0;
  let missing = 0;

  const enriched = [];

  for (const card of trackedCards) {
    if (card.priceMode === "manual" || card.pricingModel?.includes("fwb")) {
      skippedManual += 1;
      enriched.push(card);
      continue;
    }

    const variant = inspectVariant(card);
    if (variant.status === "unverified") {
      console.warn("VARIANT NON VALIDÉE (suivi) : " + describe(card, variant) + " / " + variant.reason);
      enriched.push({...card,resolveStatus:"variant_unverified"});
      missing++;
      continue;
    }
    if (variant.status === "verified") {
      if(identityChanged(card,variant)) console.log("VARIANT SUIVIE CORRIGÉE : " + describe(card,variant) + " | CM " + (card.cardmarketId || "absent") + " -> " + variant.entry.cardmarketId);
      enriched.push(trackedIdentity(card,variant));
      resolved++;
      continue;
    }
    if (exactPrinting.strictApplies(card)) {
      const row = await resolveOrdinaryPrinting(card, catalogue, axios.get, ordinarySession);
      if (exactPrinting.validProof(row)) ordinaryResolved++;
      else {
        ordinaryMissing++;
        console.warn("IMPRESSION SUIVIE NON VALIDÉE : " + card.nomCarte + " | " + card.edition);
      }
      if (Number(card.cardmarketId || 0) !== Number(row.cardmarketId || 0)) {
        console.log("IMPRESSION SUIVIE CORRIGÉE : " + card.nomCarte + " | " + card.edition +
          " | CM " + (card.cardmarketId || "absent") + " -> " + (row.cardmarketId || "non résolu"));
      }
      enriched.push(row);
      continue;
    }
    // Preserve the existing special paths (FWB, FBB, Italian Legends/Dark).
    if (card.cardmarketId && card.scryfallId) {
      alreadyResolved += 1;
      enriched.push(card);
      continue;
    }

console.log(
  `RÃ©solution : ${card.nomCarte} | ${card.edition} | ${card.langue}`
);

const scryfallCard = await searchScryfall(card);

const lookupCard = {
  ...card,

  cardmarketId:
    scryfallCard?.cardmarket_id ||
    card.cardmarketId ||
    null,

  nomBase:
    card.nomBase ||
    scryfallCard?.name ||
    card.nomCarte
};

const lookupPrice = findPriceForCard(
  lookupCard,
  indexes
);



if (!lookupPrice) {
  console.warn(
    `Aucun prix Cardmarket trouvÃ© : ` +
    `${card.nomCarte} | ${card.edition} | ${card.langue} | ` +
    `Scryfall Cardmarket ID=${scryfallCard?.cardmarket_id || "absent"}`
  );
}

const resolvedCardmarketId =
  scryfallCard?.cardmarket_id ||
  (lookupPrice ? getProductId(lookupPrice) : 0) ||
  card.cardmarketId ||
  null;

if (!scryfallCard) {
  missing += 1;

  enriched.push({
    ...card,
    cardmarketId: resolvedCardmarketId,
    resolveStatus: resolvedCardmarketId
      ? "resolved_cardmarket_only"
      : "not_found",
    resolvedAt: new Date().toISOString()
  });

  continue;
}

enriched.push({
  ...card,
  cardmarketId: resolvedCardmarketId,
  scryfallId: scryfallCard.id || card.scryfallId || null,
  scryfallUri: scryfallCard.scryfall_uri || card.scryfallUri || null,
  imageUrl:
    scryfallCard.image_uris?.normal ||
    scryfallCard.image_uris?.large ||
    scryfallCard.card_faces?.[0]?.image_uris?.normal ||
    card.imageUrl ||
    null,
  resolvedName: scryfallCard.name || null,
  resolvedSet: scryfallCard.set || null,
  resolvedLang: scryfallCard.lang || null,
  resolveStatus: resolvedCardmarketId
    ? "resolved"
    : "resolved_without_cardmarket",
  resolvedAt: new Date().toISOString()
});

    resolved += 1;


  }

  saveJson(TRACKED_PATH, enriched);
  console.log(`Impressions ordinaires exactes : ${ordinaryResolved} ; non validées : ${ordinaryMissing}`);

  console.log(`Cartes suivies dÃ©jÃ  rÃ©solues : ${alreadyResolved}`);
  console.log(`Cartes suivies rÃ©solues : ${resolved}`);
  console.log(`Cartes manuelles ignorÃ©es : ${skippedManual}`);
  console.log(`Cartes non trouvÃ©es : ${missing}`);
}

if (require.main === module) main().catch(error => {
  console.error(error);
  process.exit(1);
});

module.exports = { main, resolveOrdinaryPrinting };
