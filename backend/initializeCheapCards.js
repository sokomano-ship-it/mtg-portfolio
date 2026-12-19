"use strict";

// Initialisation forfaitaire des cartes de très faible valeur.
// Les lignes restent visibles dans l'administration mais ne sont pas
// synchronisées dans les véritables observations du moteur de prix.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const DEFAULT_SOURCE = "Forfait initialisation 0.02 EUR";
const DEFAULT_PRICE = 0.02;
const DEFAULT_THRESHOLD = 0.15;
const HIGH_VALUE_INDICATOR = 1;
const {validProof, strictApplies, setCode} = require("./pricingEngine/trackedPrintingIdentity");
const GRADES = Object.freeze(["PO", "PL", "LP", "GD", "EX", "NM"]);

function normalize(value) {
  return String(value ?? "").trim().toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "").replace(/\s+/g, " ");
}
function editionKey(value) {
  const text = normalize(value);
  return ({
    fwb: "foreign white bordered", "foreign white border": "foreign white bordered",
    fbb: "foreign black bordered", "foreign black border": "foreign black bordered"
  })[text] || text;
}
// Same identity as admin.html: version is part of nomCarte, languages separate.
function cardKey(c) {
  return [normalize(c.nomCarte), editionKey(c.edition), normalize(c.langue)].join("|");
}
function completeIdentity(c) {
  return Boolean(normalize(c.nomCarte) && editionKey(c.edition) && normalize(c.langue));
}
function positive(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}
function isDefault(row) { return row?.source === DEFAULT_SOURCE; }
function realObservations(rows) { return rows.filter(row => !isDefault(row)); }
function directMarket(c) {
  // An explicit conflicting set is never a usable quote for initialization.
  if (strictApplies(c) && setCode(c) && c.resolvedSet && c.resolvedSet !== setCode(c)) return false;
  return c.marketReferenceType === "same_printing_market" &&
    c.usesExternalReference === false &&
    (c.referenceCardFound === true || validProof(c)) &&
    positive(c.cardmarketId) !== null &&
    c.priceMode !== "manual";
}
function indicators(c) {
  return [c.trendPrice, c.avg7, c.avg30, c.avg1, c.avgPrice, c.lowPrice,
    c.estimatedByCondition?.NM].map(positive).filter(v => v !== null);
}
function affordable(c, threshold = DEFAULT_THRESHOLD) {
  return directMarket(c) &&
    positive(c.trendPrice) !== null &&
    positive(c.trendPrice) <= threshold &&
    !indicators(c).some(v => v >= HIGH_VALUE_INDICATOR);
}
function clearlyIneligible(c, threshold) {
  return directMarket(c) && ((positive(c.trendPrice) || 0) > threshold ||
    indicators(c).some(v => v >= HIGH_VALUE_INDICATOR));
}
function exportedObservation(c) {
  return [c.observationDaysCount, c.observationRowsCount, c.pricingObservationCount]
    .some(v => positive(v) !== null) ||
    Object.values(c.lastObservedMinByCondition || {}).some(v => positive(v) !== null);
}
function freshExport(data, now) {
  const stamp = Date.parse(data?.generatedAt);
  return Number.isFinite(stamp) && stamp <= now.getTime() + 10 * 60 * 1000 &&
    now.getTime() - stamp <= 72 * 60 * 60 * 1000;
}
function buildCards(cards, watchlist, tracked) {
  const map = new Map(), watch = new Map();
  for (const c of watchlist) {
    if (completeIdentity(c) && !watch.has(cardKey(c))) watch.set(cardKey(c), c);
  }
  for (const c of cards) {
    if (!completeIdentity(c) || c.isActive === 0 || c.isActive === false || c.removedAt) continue;
    if (!map.has(cardKey(c))) map.set(cardKey(c), {...c, priceMode: "automatic"});
  }
  for (const c of tracked) {
    if (!completeIdentity(c)) continue;
    const key = cardKey(c);
    // Turso is the authority on the presence and manual/automatic mode.
    // The exported watchlist is the authority on actual Cardmarket prices.
    const priced = map.get(key) || watch.get(key);
    if (priced) map.set(key, {...priced, priceMode: c.priceMode || "automatic"});
  }
  return map;
}

function makePlan({cards, watchlist, tracked, observations, threshold = DEFAULT_THRESHOLD}) {
  if (!Number.isFinite(threshold) || threshold <= DEFAULT_PRICE) throw Error("Seuil invalide");
  const map = buildCards(cards, watchlist, tracked);
  const actual = new Set(), defaults = new Map();
  for (const row of observations) {
    if (!completeIdentity(row)) continue;
    const key = cardKey(row);
    if (isDefault(row)) {
      if (!defaults.has(key)) defaults.set(key, []);
      defaults.get(key).push(row);
    } else actual.add(key);
  }

  const insert = [], remove = [];
  let unchangedDefaults = 0;
  for (const [key, c] of map) {
    const prior = defaults.get(key) || [];
    if (prior.length) {
      // Remove only our artificial data when a true observation appears,
      // or current exact market data makes the card ineligible.
      if (actual.has(key) || clearlyIneligible(c, threshold)) {
        remove.push(...prior);
      } else {
        unchangedDefaults++;
      }
      continue;
    }
    if (!actual.has(key) && !exportedObservation(c) && affordable(c, threshold)) {
      insert.push(c);
    }
  }
  // Also remove obsolete defaults when a user made a real observation on
  // a card no longer in the export. Never delete or alter genuine entries.
  for (const [key, rows] of defaults) {
    if (!map.has(key) && actual.has(key)) remove.push(...rows);
  }
  return {insert, remove, unchangedDefaults};
}
function insertStatement(c, now) {
  const stamp = now.toISOString();
  const date = stamp.slice(0, 10);
  const prefix = "cheap-default-" + crypto.randomUUID();
  // One SQLite statement writes all six conditions atomically, only
  // when no observation exists for the exact identity at write time.
  return {
    sql: `INSERT INTO market_observations (
      id, observation_date, card_name, edition, language, condition,
      observed_min_price, trend_price, avg_30, avg_7, avg_1,
      ratio_vs_trend, ratio_vs_avg_30, ratio_vs_avg_7, ratio_vs_avg_1,
      source, created_at, updated_at
    )
    SELECT ? || '-' || grade, ?, ?, ?, ?, grade,
      ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, ?, ?
    FROM (SELECT 'PO' AS grade UNION ALL SELECT 'PL' UNION ALL
      SELECT 'LP' UNION ALL SELECT 'GD' UNION ALL SELECT 'EX' UNION ALL SELECT 'NM')
    WHERE NOT EXISTS (
      SELECT 1 FROM market_observations
      WHERE lower(trim(card_name)) = lower(trim(?))
        AND lower(trim(edition)) = lower(trim(?))
        AND lower(trim(language)) = lower(trim(?))
    )`,
    args: [prefix, date, c.nomCarte, c.edition, c.langue,
      DEFAULT_PRICE, positive(c.trendPrice) || 0, positive(c.avg30) || 0,
      positive(c.avg7) || 0, positive(c.avg1) || 0, DEFAULT_SOURCE, stamp, stamp,
      c.nomCarte, c.edition, c.langue]
  };
}
function deleteStatement(row) {
  return {sql: "DELETE FROM market_observations WHERE id = ? AND source = ?",
    args: [row.id, DEFAULT_SOURCE]};
}
async function applyPlan(db, plan, now = new Date()) {
  let insertedRows = 0, removedRows = 0;
  // Limit each transaction to 25 statements; rerunning is safe and
  // no transaction can leave a partially inserted six-condition card.
  for (const [statements, type] of [
    [plan.remove.map(deleteStatement), "remove"],
    [plan.insert.map(c => insertStatement(c, now)), "insert"]
  ]) {
    for (let i = 0; i < statements.length; i += 25) {
      const results = await db.batch(statements.slice(i, i + 25), "write");
      const count = results.reduce((sum, r) => sum + Number(r.rowsAffected || 0), 0);
      if (type === "remove") removedRows += count;
      else insertedRows += count;
    }
  }
  return {insertedRows, removedRows};
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.some(arg => arg !== "--apply")) throw Error("Usage : node backend/initializeCheapCards.js [--apply]");
  const apply = argv.includes("--apply");
  const now = new Date();
  const read = filename => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "frontend", "data", filename), "utf8"));
  const cards = read("cards.json"), watchlist = read("watchlist.json");
  if (!Array.isArray(cards.cards) || !cards.cards.length ||
      !Array.isArray(watchlist.watchlistCards) || !watchlist.watchlistCards.length) {
    throw Error("Exports portefeuille/suivi invalides ou vides : aucune modification.");
  }
  if (!freshExport(cards, now) || !freshExport(watchlist, now)) {
    throw Error("Exports trop anciens (>72 h) ou date invalide : aucune modification.");
  }
  const db = require("./turso");
  const {loadMarketObservations, loadTrackedMarketCards} = require("./tursoMarketDataStore");
  try {
    const [observations, tracked] = await Promise.all([loadMarketObservations(), loadTrackedMarketCards()]);
    if (!Array.isArray(observations) || !Array.isArray(tracked)) throw Error("Données Turso invalides");
    const plan = makePlan({cards: cards.cards, watchlist: watchlist.watchlistCards, tracked, observations});
    console.log(JSON.stringify({
      mode: apply ? "application" : "simulation",
      seuil: DEFAULT_THRESHOLD,
      prixParEtat: DEFAULT_PRICE,
      nouvellesReferences: plan.insert.length,
      lignesForfaitairesAAjouter: plan.insert.length * GRADES.length,
      lignesForfaitairesARetirer: plan.remove.length,
      forfaitsConserves: plan.unchangedDefaults
    }, null, 2));
    if (apply) console.log(JSON.stringify(await applyPlan(db, plan, now), null, 2));
    else console.log("Simulation uniquement : aucune modification Turso.");
  } finally { db.close(); }
}

if (require.main === module) main().catch(err => {
  console.error("Initialisation forfaitaire :", err.message);
  process.exitCode = 1;
});
module.exports = {
  DEFAULT_SOURCE, DEFAULT_PRICE, DEFAULT_THRESHOLD, GRADES,
  cardKey, isDefault, realObservations, directMarket, affordable, freshExport,
  makePlan, insertStatement, deleteStatement, applyPlan
};
