const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

const {
  loadMarketObservations,
  loadAdminObservations,
  loadTrackedMarketCards,
  addMarketObservation,
  addMarketObservations,
  deleteMarketObservation,
  deleteMarketObservations,
  deleteCardObservations,
  saveTrackedCard: saveTrackedCardToTurso,
  deleteTrackedCard: deleteTrackedCardFromTurso,
  deleteTrackedCardByIdentity
} = require("../backend/tursoMarketDataStore");

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, X-Admin-Password, x-admin-password, Authorization"
  );
  res.setHeader("Access-Control-Max-Age", "86400");
}

function checkEnv() {
  return Boolean(
    ADMIN_PASSWORD &&
    process.env.TURSO_DATABASE_URL &&
    process.env.TURSO_AUTH_TOKEN
  );
}

function checkAuth(req) {
  return req.headers["x-admin-password"] === ADMIN_PASSWORD;
}


function safeRatio(numerator, denominator) {
  const num = Number(numerator || 0);
  const den = Number(denominator || 0);
  if (!num || !den) return null;
  return Number((num / den).toFixed(6));
}

function cleanObservation(body) {
  const now = new Date();

  const observedMinPrice = Number(body.observedMinPrice || 0);

  const marketSnapshot = {
    trendPrice: Number(body.marketSnapshot?.trendPrice || 0),
    avg30: Number(body.marketSnapshot?.avg30 || 0),
    avg7: Number(body.marketSnapshot?.avg7 || 0),
    avg1: Number(body.marketSnapshot?.avg1 || 0)
  };

  return {
    id: body.id || `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    observationDate: now.toISOString().slice(0, 10),

    nomCarte: String(body.nomCarte || "").trim(),
    edition: String(body.edition || "").trim(),
    langue: String(body.langue || "").trim(),
    condition: String(body.condition || "").trim(),

    observedMinPrice,
    marketSnapshot,

    ratios: {
      vsTrendPrice: safeRatio(observedMinPrice, marketSnapshot.trendPrice),
      vsAvg30: safeRatio(observedMinPrice, marketSnapshot.avg30),
      vsAvg7: safeRatio(observedMinPrice, marketSnapshot.avg7),
      vsAvg1: safeRatio(observedMinPrice, marketSnapshot.avg1)
    },

    source: "Cardmarket",
    createdAt: body.createdAt || now.toISOString(),
    updatedAt: now.toISOString()
  };
}

function cleanTrackedCard(body) {
  const now = new Date();

  return {
    id: body.id || `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    nomCarte: String(body.nomCarte || "").trim(),
    edition: String(body.edition || "").trim(),
    langue: String(body.langue || "").trim(),
    observable: Boolean(body.observable),
    priceMode: body.priceMode === "manual" ? "manual" : "automatic",
    createdAt: body.createdAt || now.toISOString(),
    updatedAt: now.toISOString()
  };
}

module.exports = async function handler(req, res) {
  // Opt-in route: stock requests never enter the existing pricing actions.
  if (req.query?.stock === "1" || new URL(req.url || "/", "https://localhost").searchParams.get("stock") === "1") {
    return require("../backend/marketStockStore").createStockHandler(
      () => require("../backend/turso"), process.env
    )(req, res);
  }

  cors(res);

  if (req.method === "OPTIONS") return res.status(204).end();

  try {
    if (!checkEnv()) {
      return res.status(500).json({ ok: false, error: "Missing environment variables" });
    }

    if (!checkAuth(req)) {
      return res.status(401).json({ ok: false, error: "Unauthorized" });
    }

    if (req.method === "GET") {
  const compact = req.query?.admin === "1" || new URL(req.url || "/", "https://localhost").searchParams.get("admin") === "1";
  const [observations, trackedCards] = await Promise.all([
    compact ? loadAdminObservations() : loadMarketObservations(),
    loadTrackedMarketCards()
  ]);

return res.status(200).json({
  ok: true,
  observations,
  trackedCards
});
}

    if (req.method === "POST") {
      const body = req.body || {};

      if (body.type === "deleteCardEverywhere") {
  const target = {
    nomCarte: String(body.nomCarte || "").trim(),
    edition: String(body.edition || "").trim(),
    langue: String(body.langue || "").trim()
  };

  await deleteTrackedCardByIdentity(target);
  await deleteCardObservations(target);

  return res.status(200).json({ ok: true });
}

      if (body.type === "addObservation") {
  const observation = cleanObservation(body);

  await addMarketObservation(observation);

  return res.status(200).json({
    ok: true,
    observation
  });
}
      if (body.type === "addConditionObservations" || body.type === "addConditionObservationBatch") {
        const cards = body.type === "addConditionObservationBatch" ? body.cards : [body];
        if (!Array.isArray(cards) || !cards.length || cards.length > 3) {
          return res.status(400).json({ok:false,error:"Invalid card batch"});
        }
        const observations = [];
        const seen = new Set();
        for (const card of cards) {
          if (!card || ![card.nomCarte,card.edition,card.langue].every(x=>typeof x==="string" && x.trim()) ||
              !Array.isArray(card.entries) || !card.entries.length || card.entries.length>6) {
            return res.status(400).json({ok:false,error:"Invalid card or entries"});
          }
          for (const entry of card.entries) {
            if (!entry || !["PO","PL","LP","GD","EX","NM"].includes(entry.condition) ||
                !Number.isFinite(Number(entry.observedMinPrice)) || Number(entry.observedMinPrice)<=0) {
              return res.status(400).json({ok:false,error:"Invalid condition or price"});
            }
            const key = JSON.stringify([card.nomCarte,card.edition,card.langue,entry.condition].map(x=>x.trim().toLowerCase()));
            if (seen.has(key)) return res.status(400).json({ok:false,error:"Duplicate condition in batch"});
            seen.add(key);
            observations.push(cleanObservation({...card,id:undefined,condition:entry.condition,observedMinPrice:entry.observedMinPrice}));
          }
        }
        await addMarketObservations(observations);
        return res.status(200).json({ok:true,count:observations.length,observations});
      }

      if (body.type === "deleteObservation") {
  await deleteMarketObservation(body.id);

  return res.status(200).json({ ok: true });
}

      if (body.type === "deleteObservations") {
  const ids = Array.isArray(body.ids)
    ? body.ids
    : [];

  await deleteMarketObservations(ids);

  return res.status(200).json({
    ok: true,
    count: ids.length
  });
}

      if (body.type === "saveTrackedCard") {
  const trackedCard = cleanTrackedCard(body);

  await saveTrackedCardToTurso(trackedCard);

  return res.status(200).json({
    ok: true,
    trackedCard
  });
}

      if (body.type === "deleteTrackedCard") {
  await deleteTrackedCardFromTurso(body.id);

  return res.status(200).json({ ok: true });
}

      return res.status(400).json({ ok: false, error: "Unknown action type" });
    }

    return res.status(405).json({ ok: false, error: "Method not allowed" });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
};