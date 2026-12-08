"use strict";

function normalize(value) {
  return String(value || "").trim().toLowerCase().normalize("NFC")
    .replace(/[’‘`]/g, "'").replace(/\s+/g, " ");
}
function editionKey(value) {
  const s = normalize(value);
  return ({
    fwb: "foreign white bordered", "foreign white border": "foreign white bordered",
    fbb: "foreign black bordered", "foreign black border": "foreign black bordered"
  })[s] || s;
}
function stockKey(card) {
  return JSON.stringify([normalize(card.nomCarte), editionKey(card.edition)]);
}
// Match the existing external market history key, not the pricing model key.
function radarKey(card) {
  return [card.nomCarte, card.edition, card.langue].map(v =>
    String(v || "").trim().toLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/[’‘`]/g, "'")
      .replace(/[^a-z0-9']+/g, " ").trim()
  ).join("||");
}
function today() {
  return new Intl.DateTimeFormat("sv-SE", {timeZone: "Europe/Paris"}).format(new Date());
}
function cleanCard(body) {
  const card = {};
  for (const k of ["nomCarte", "edition", "langue"]) {
    if (typeof body[k] !== "string" || body[k].length > 250) throw new Error("Identité invalide.");
    card[k] = body[k].trim();
  }
  if (!card.nomCarte || !card.edition || !card.langue) throw new Error("Identité incomplète.");
  return card;
}
function cleanStock(body) {
  const card = cleanCard(body);
  const count = body.availableCount;
  if (!Number.isSafeInteger(count) || count < 0 || count > 1000000000)
    throw new Error("Le stock doit être un nombre entier positif ou nul.");
  const date = body.observationDate || today();
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date || date > today())
    throw new Error("Date de relevé invalide.");
  return {...card, availableCount: count, observationDate: date};
}
async function ensureTable(db) {
  await db.execute(`CREATE TABLE IF NOT EXISTS market_stock_observations (
    printing_key TEXT NOT NULL,
    observation_date TEXT NOT NULL,
    card_name TEXT NOT NULL,
    edition TEXT NOT NULL,
    selected_language TEXT NOT NULL,
    available_count INTEGER NOT NULL CHECK(available_count >= 0),
    PRIMARY KEY (printing_key, observation_date)
  ) WITHOUT ROWID`);
}
async function loadStocks(db) {
  await ensureTable(db);
  const result = await db.execute("SELECT * FROM market_stock_observations ORDER BY observation_date DESC");
  return result.rows.map(r => ({
    nomCarte: r.card_name, edition: r.edition, langue: r.selected_language,
    observationDate: r.observation_date, availableCount: Number(r.available_count)
  }));
}
async function saveStock(db, body) {
  const row = cleanStock(body);
  await ensureTable(db);
  // Same printing/day is a correction, never a duplicated sample.
  await db.execute({
    sql: `INSERT INTO market_stock_observations
      (printing_key, observation_date, card_name, edition, selected_language, available_count)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(printing_key, observation_date) DO UPDATE SET available_count=excluded.available_count`,
    args: [stockKey(row), row.observationDate, row.nomCarte, row.edition, row.langue, row.availableCount]
  });
  return row;
}
async function deleteStock(db, body) {
  const row = cleanStock({...body, availableCount:0});
  await ensureTable(db);
  await db.execute({sql:"DELETE FROM market_stock_observations WHERE printing_key=? AND observation_date=?",
    args:[stockKey(row), row.observationDate]});
}
async function loadTrend(db, card) {
  // Refuse old AVG1/mixed series rather than label it Trend.
  const metric = await db.execute("SELECT value FROM storage_metadata WHERE key='external_market.cardmarketMetric'");
  if (!metric.rows.length || !['TREND','"TREND"'].includes(metric.rows[0].value)) return [];
  const result = await db.execute({
    sql: `SELECT date, price FROM external_market_history
      WHERE card_key=? AND source='cardmarket' AND price>0 ORDER BY date`,
    args: [radarKey(card)]
  });
  return result.rows.map(r => ({date:r.date, price:Number(r.price)}));
}
function createStockHandler(getDb, env) {
  return async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Admin-Password");
    res.setHeader("Cache-Control", "no-store");
    if (req.method === "OPTIONS") return res.status(204).end();
    if (!env.ADMIN_PASSWORD || !env.TURSO_DATABASE_URL || !env.TURSO_AUTH_TOKEN)
      return res.status(500).json({ok:false,error:"Missing environment variables"});
    if (req.headers["x-admin-password"] !== env.ADMIN_PASSWORD)
      return res.status(401).json({ok:false,error:"Unauthorized"});
    try {
      if (req.method === "GET") return res.status(200).json({ok:true,stocks:await loadStocks(getDb())});
      if (req.method !== "POST") return res.status(405).json({ok:false,error:"Method not allowed"});
      const body = req.body || {};
      let cleaned;
      try {
        if (body.type === "trend") cleaned = cleanCard(body);
        else if (body.type === "save") cleaned = cleanStock(body);
        else if (body.type === "delete" && body.observationDate) cleaned = cleanStock({...body,availableCount:0});
        else throw new Error("Action invalide.");
      } catch (e) { return res.status(400).json({ok:false,error:e.message}); }
      const db = getDb();
      if (body.type === "trend") return res.status(200).json({ok:true,trend:await loadTrend(db,cleaned)});
      if (body.type === "delete") { await deleteStock(db,cleaned); return res.status(200).json({ok:true}); }
      return res.status(200).json({ok:true,stock:await saveStock(db,cleaned)});
    } catch (e) {
      console.error("Market stock:",e.message);
      return res.status(500).json({ok:false,error:"Stock / historique indisponible. Les prix existants ne sont pas modifiés."});
    }
  };
}
module.exports = {stockKey, radarKey, cleanStock, loadStocks, saveStock, deleteStock, loadTrend, createStockHandler};
