const fs = require("fs");
const path = require("path");
const db = require("../database");
const turso = require("../turso");
const { italianParent, trainItalianModel, isExactReference } = require("./italianPricing");
const { readItalianState, writeItalianState } = require("./italianPricingState");
const { inspectVariant } = require("./variantIdentity");
const { key:variantModelKey, buildVariantAnchors, trainVariantCalibration, verifiedCurrentQuote } = require("./variantCalibration");
const { verifiedTrackedStandardQuote, buildTrackedStandardAnchors, MAX_ANCHOR_AGE_DAYS } = require("./trackedStandardCalibration");
const SNAPSHOT_PATH = path.join(__dirname, "..", "..", "frontend", "data", "price-history-snapshots.json");

const OBS_PATH = path.join(__dirname, "..", "data", "marketObservations.json");
const REFERENCE_CATALOG_PATH = path.join(__dirname, "..", "data", "referenceCatalog.json");
const TRACKED_MARKET_CARDS_PATH = path.join(
  __dirname,
  "..",
  "data",
  "trackedMarketCards.json"
);
const TRACKED_MARKET_HISTORY_PATH =
    path.join(
        __dirname,
        "..",
        "data",
        "trackedMarketHistory.json"
    );
const OUTPUT_PATH = path.join(__dirname, "..", "data", "pricingModels.json");

const CONDITIONS = ["PO", "PL", "LP", "GD", "EX", "NM"];

function normalize(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function cardKey(card) {
  return [
    normalize(card.nomCarte || card.nomBase),
    normalize(card.edition),
    normalize(card.langue)
  ].join("|");
}

function daysOld(dateText) {
  if (!dateText) return 9999;
  const d = new Date(dateText);
  if (Number.isNaN(d.getTime())) return 9999;
  return Math.max(0, (Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
}

function weight(dateText) {
  const d = daysOld(dateText);
  if (d <= 30) return 1.0;
  if (d <= 90) return 0.8;
  if (d <= 180) return 0.6;
  if (d <= 365) return 0.4;
  return 0.2;
}

function weightedAverage(values) {
  let total = 0;
  let weights = 0;

  values.forEach(v => {
    const value = Number(v.value || 0);
    if (!value) return;

    const w = weight(v.date);
    total += value * w;
    weights += w;
  });

  return weights ? total / weights : null;
}

function median(values) {
  const cleanValues = values
    .map(Number)
    .filter(value => Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b);

  if (!cleanValues.length) {
    return null;
  }

  const middle = Math.floor(cleanValues.length / 2);

  if (cleanValues.length % 2 === 0) {
    return (
      cleanValues[middle - 1] +
      cleanValues[middle]
    ) / 2;
  }

  return cleanValues[middle];
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, Number(value || 0)));
}

/**
 * Construit un indice quotidien à partir des cartes disposant :
 * - d'un Trend actuel ;
 * - d'une moyenne sur 30 jours.
 *
 * Un ratio supérieur à 1 signifie que le marché récent est au-dessus
 * de sa moyenne 30 jours.
 */
function buildSyntheticMarketAnchor(cards) {
  const ratios = cards
    .map(card => {
      const currentPrice = Number(card.trendPrice || 0);
      const baselinePrice = Number(card.avg30 || 0);

      if (currentPrice <= 0 || baselinePrice <= 0) {
        return null;
      }

      const ratio = currentPrice / baselinePrice;

      // Élimine les données probablement anormales.
      if (ratio < 0.50 || ratio > 2) {
        return null;
      }

      return ratio;
    })
    .filter(Boolean);

  const rawFactor = median(ratios);

  if (!rawFactor) {
    return {
      factor: 1,
      rawFactor: 1,
      comparableCount: 0,
      source: "neutral_fallback"
    };
  }

  return {
    factor: Number(clamp(rawFactor, 0.85, 1.15).toFixed(6)),
    rawFactor: Number(rawFactor.toFixed(6)),
    comparableCount: ratios.length,
    source: "portfolio_trend_vs_avg30_median"
  };
}

function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function currentDateKey() {
    return new Date()
        .toISOString()
        .slice(0, 10);
}


function updateTrackedMarketHistory(
    trackedCards,
    previousHistory
) {

    const history =
        Array.isArray(previousHistory)
            ? [...previousHistory]
            : [];

    const today =
        currentDateKey();

    const indexByCardDate =
        new Map();

    history.forEach((row, index) => {

        const date =
            normalizeDate(row.date);

        if (!date) {
            return;
        }

        indexByCardDate.set(
            `${cardKey(row)}|${date}`,
            index
        );
    });


    trackedCards.forEach(card => {

        const anchor =
            referenceAnchorPrice(card);

        if (anchor <= 0) {
            return;
        }

        const row = {
            date: today,

            nomCarte:
                card.nomCarte ||
                card.nomBase,

            edition:
                card.edition,

            langue:
                card.langue,

            version:
                card.version || null,

            trendPrice:
                Number(
                    card.trendPrice || 0
                ),

            avgPrice:
                Number(
                    card.avgPrice || 0
                ),

            lowPrice:
                Number(
                    card.lowPrice || 0
                ),

            avg1:
                Number(
                    card.avg1 || 0
                ),

            avg7:
                Number(
                    card.avg7 || 0
                ),

            avg30:
                Number(
                    card.avg30 || 0
                )
        };

        const key =
            `${cardKey(row)}|${today}`;

        if (indexByCardDate.has(key)) {

            history[
                indexByCardDate.get(key)
            ] = row;

        } else {

            indexByCardDate.set(
                key,
                history.length
            );

            history.push(row);
        }
    });


    history.sort((a, b) => {

        const cardCompare =
            cardKey(a).localeCompare(
                cardKey(b)
            );

        if (cardCompare !== 0) {
            return cardCompare;
        }

        return String(a.date)
            .localeCompare(
                String(b.date)
            );
    });


    return history;
}



function getCards() {
  return new Promise((resolve, reject) => {
    db.all(
      `
      SELECT
        c.*,
        cp.sourceUrl AS priceSourceUrl,
        cp.date AS marketPriceDate,
        cp.trendPrice,
        cp.avgPrice,
        cp.lowPrice,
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
      ORDER BY c.id
      `,
      [],
      (err, rows) => err ? reject(err) : resolve(rows)
    );
  });
}

function getHistoricalMarketPrices() {
  return new Promise((resolve, reject) => {
    db.all(
      `
      SELECT
        h.cardId,
        h.date,
        h.trendPrice,
        h.avgPrice,
        h.lowPrice,
        c.NomCarte AS nomCarte,
        c.Edition AS edition,
        c.Langue AS langue
      FROM card_price_history h
      LEFT JOIN cards c
        ON c.id = h.cardId
      WHERE h.date IS NOT NULL
      ORDER BY h.date, h.id
      `,
      [],
      (err, rows) => err ? reject(err) : resolve(rows)
    );
  });
}

// Per-quote provenance written by the exact-product importer. Do not join
// the present cards.cardmarketId onto old card_price_history rows.
function getVerifiedVariantMarketPrices() {
  return new Promise((resolve,reject) => db.all(`
      SELECT c.nomCarte, c.edition, c.langue, c.version,
        cp.date, cp.sourceUrl, cp.trendPrice, cp.avgPrice, cp.lowPrice,
        cp.avg1, cp.avg7, cp.avg30
      FROM cardmarket_prices cp JOIN cards c ON c.id=cp.cardId
      WHERE cp.sourceUrl LIKE '%#idProduct=%'
      ORDER BY cp.date, cp.id
    `, [], (err,rows)=>err?reject(err):resolve(rows)));
}

async function getReferenceMarketHistoryFromTurso() {
  const result = await turso.execute(`
    SELECT
      c.nom_carte AS nomCarte,
      c.edition AS edition,
      c.langue AS langue,
      h.date AS date,
      h.price AS trendPrice
    FROM external_market_history h
    INNER JOIN external_market_cards c
      ON c.card_key = h.card_key
    WHERE h.source = 'cardmarket'
      AND h.date IS NOT NULL
      AND h.price IS NOT NULL
      AND h.price > 0
    ORDER BY
      c.nom_carte,
      c.edition,
      c.langue,
      h.date
  `);

  return (result.rows || []).map(row => ({
    nomCarte: row.nomCarte,
    edition: row.edition,
    langue: row.langue,
    date: row.date,
    trendPrice: Number(row.trendPrice || 0)
  }));
}

function normalizeDate(dateValue) {
  if (!dateValue) return null;

  const normalized = String(dateValue).slice(0, 10);

  return /^\d{4}-\d{2}-\d{2}$/.test(normalized)
    ? normalized
    : null;
}

function historicalMarketAnchorPrice(row) {
    if (!row) return 0;

    return (
        Number(row.trendPrice || 0) ||
        Number(row.avg30 || 0) ||
        Number(row.avg7 || 0) ||
        Number(row.avg1 || 0) ||
        Number(row.avgPrice || 0) ||
        Number(row.lowPrice || 0) ||
        0
    );
}

function buildHistoricalAnchorsByCard(rows) {
  const anchorsByCard = new Map();

  rows.forEach(row => {
    const key = cardKey(row);
    const date = normalizeDate(row.date);
    const anchor = historicalMarketAnchorPrice(row);

    if (
      !key ||
      !date ||
      anchor <= 0
    ) {
      return;
    }

    if (!anchorsByCard.has(key)) {
      anchorsByCard.set(key, []);
    }

    anchorsByCard.get(key).push({
      date,
      anchor
    });
  });

  /*
   * Plusieurs exemplaires du même printing peuvent avoir
   * une ligne historique le même jour.
   *
   * On conserve une seule ancre par date.
   */
  anchorsByCard.forEach((anchors, key) => {
    const byDate = new Map();

    anchors.forEach(row => {
      if (!byDate.has(row.date)) {
        byDate.set(row.date, []);
      }

      byDate.get(row.date).push(
        Number(row.anchor || 0)
      );
    });

    const deduplicated = Array.from(
      byDate.entries()
    )
      .map(([date, values]) => ({
        date,
        anchor: median(values)
      }))
      .filter(row => row.anchor > 0)
      .sort((a, b) =>
        String(a.date).localeCompare(
          String(b.date)
        )
      );

    anchorsByCard.set(key, deduplicated);
  });

  return anchorsByCard;
}

/**
 * Retourne la dernière ancre connue au plus tard à la date demandée.
 *
 * Une valeur postérieure à l'observation n'est jamais utilisée.
 */
function findHistoricalAnchor(
  historicalAnchorsByCard,
  card,
  observationDate,
  maxAgeDays = Infinity
) {
  const normalizedDate =
    normalizeDate(observationDate);

  const key = cardKey(card);

  const anchors =
    historicalAnchorsByCard.get(key) || [];

  if (
    !normalizedDate ||
    !anchors.length
  ) {
    return 0;
  }

  for (
    let index = anchors.length - 1;
    index >= 0;
    index -= 1
  ) {
    if (
      anchors[index].date <= normalizedDate
    ) {
      const age = (Date.parse(normalizedDate) - Date.parse(anchors[index].date)) / 86400000;
      return (maxAgeDays === Infinity || age <= maxAgeDays) ? Number(
        anchors[index].anchor || 0
      ) : 0;
    }
  }

  return 0;
}

function marketAnchorPrice(card) {
  return (
    Number(card.trendPrice || 0) ||
    Number(card.avg30 || 0) ||
    Number(card.avg7 || 0) ||
    Number(card.avg1 || 0) ||
    Number(card.avgPrice || 0) ||
    Number(card.lowPrice || 0) ||
    0
  );
}

/**
 * Corrige les prix manuels pour garantir :
 * NM >= EX >= GD >= LP >= PL >= PO
 *
 * Utilise une régression isotone simple :
 * lorsqu'une condition inférieure dépasse la précédente,
 * les deux niveaux sont regroupés à leur moyenne.
 */
function enforceMonotonicManualPrices(byCondition = {}) {
  const orderedConditions = [
    "NM",
    "EX",
    "GD",
    "LP",
    "PL",
    "PO"
  ];

  const blocks = orderedConditions
    .map(condition => {
      const row = byCondition[condition];
      const price = Number(row?.observedPrice || 0);

      if (price <= 0) {
        return null;
      }

      return {
        conditions: [condition],
        totalPrice: price,
        count: 1,
        average: price
      };
    })
    .filter(Boolean);

  let index = 0;

  while (index < blocks.length - 1) {
    const current = blocks[index];
    const next = blocks[index + 1];

    // Violation : une condition moins bonne vaut plus cher.
    if (current.average < next.average) {
      const merged = {
        conditions: [
          ...current.conditions,
          ...next.conditions
        ],
        totalPrice:
          current.totalPrice +
          next.totalPrice,
        count:
          current.count +
          next.count
      };

      merged.average =
        merged.totalPrice / merged.count;

      blocks.splice(index, 2, merged);

      if (index > 0) {
        index -= 1;
      }
    } else {
      index += 1;
    }
  }

  blocks.forEach(block => {
    const correctedPrice =
      Number(block.average.toFixed(2));

    block.conditions.forEach(condition => {
      byCondition[condition] = {
        ...byCondition[condition],

        rawObservedPrice:
          byCondition[condition].observedPrice,

        observedPrice:
          correctedPrice,

        monotonicCorrectionApplied:
          Math.abs(
            Number(
              byCondition[condition].observedPrice
            ) - correctedPrice
          ) > 0.001
      };
    });
  });

  return byCondition;
}

function enforceMonotonicRatios(
  byCondition = {},
  ratioField
) {
  /*
   * CONDITIONS est ordonné :
   * PO < PL < LP < GD < EX < NM
   *
   * Le ratio doit donc être croissant avec
   * la qualité de la carte.
   */

  const blocks = CONDITIONS
    .map(condition => {
      const row = byCondition[condition];

      if (!row) {
        return null;
      }

      const ratio =
        Number(row[ratioField] || 0);

      if (ratio <= 0) {
        return null;
      }

      const weight =
        Math.max(
          1,
          Number(row.observationCount || 1)
        );

      return {
        conditions: [condition],
        weightedTotal: ratio * weight,
        weight,
        average: ratio
      };
    })
    .filter(Boolean);

  let index = 0;

  while (index < blocks.length - 1) {
    const current = blocks[index];
    const next = blocks[index + 1];

    /*
     * Violation :
     * une condition inférieure possède
     * un ratio supérieur à la condition
     * immédiatement meilleure.
     */
    if (current.average > next.average) {
      const merged = {
        conditions: [
          ...current.conditions,
          ...next.conditions
        ],

        weightedTotal:
          current.weightedTotal +
          next.weightedTotal,

        weight:
          current.weight +
          next.weight
      };

      merged.average =
        merged.weightedTotal /
        merged.weight;

      blocks.splice(
        index,
        2,
        merged
      );

      if (index > 0) {
        index -= 1;
      }
    } else {
      index += 1;
    }
  }

  blocks.forEach(block => {
    const correctedRatio =
      Number(block.average.toFixed(4));

    block.conditions.forEach(condition => {
      const originalRatio =
        Number(
          byCondition[condition][ratioField] || 0
        );

      byCondition[condition] = {
        ...byCondition[condition],

        [`raw${ratioField[0].toUpperCase()}${ratioField.slice(1)}`]:
          originalRatio,

        [ratioField]:
          correctedRatio,

        monotonicRatioCorrectionApplied:
          Math.abs(
            originalRatio - correctedRatio
          ) > 0.0001
      };
    });
  });

  return byCondition;
}

function referenceAnchorPrice(referenceCard) {
  if (!referenceCard) return 0;

  return (
    Number(referenceCard.trendPrice || 0) ||
    Number(referenceCard.avg30 || 0) ||
    Number(referenceCard.avg7 || 0) ||
    Number(referenceCard.avg1 || 0) ||
    0
  );
}
function findTrackedReferenceCard(trackedCards, expectedReference) {
  if (!expectedReference) return null;

  return trackedCards.find(card =>
    normalize(card.nomCarte) === normalize(expectedReference.nomCarte) &&
    normalize(card.edition) === normalize(expectedReference.edition) &&
    normalize(card.langue) === normalize(expectedReference.langue) &&
    (
      !expectedReference.version ||
      normalize(card.version) === normalize(expectedReference.version)
    )
  ) || null;
}

function observationsForCard(card, observations) {
  return observations.filter(obs => cardKey(obs) === cardKey(card));
}

function trainManualModel(
  card,
  observations,
  syntheticMarketAnchor
) {
  const cardObs = observationsForCard(card, observations);
  const byCondition = {};

  CONDITIONS.forEach(condition => {
    const rows = cardObs
      .filter(
        observation =>
          normalize(observation.condition) === normalize(condition)
      )
      .map(observation => ({
        value: observation.observedMinPrice,
        date:
          observation.observationDate ||
          observation.date ||
          observation.createdAt
      }));

    const avg = weightedAverage(rows);

    if (avg) {
      const observationDates = rows
        .map(row => row.date)
        .filter(Boolean)
        .sort();

      byCondition[condition] = {
        observedPrice: Number(avg.toFixed(2)),
        observationCount: rows.length,
        firstObservationDate:
          observationDates[0] || null,
        lastObservationDate:
          observationDates[observationDates.length - 1] || null
      };
    }
  });

  const correctedByCondition =
  enforceMonotonicManualPrices(byCondition);

  return {
    modelType: "manual_only",

    syntheticAnchor: {
      factor: Number(
        syntheticMarketAnchor?.factor || 1
      ),
      rawFactor: Number(
        syntheticMarketAnchor?.rawFactor || 1
      ),
      comparableCount: Number(
        syntheticMarketAnchor?.comparableCount || 0
      ),
      source:
        syntheticMarketAnchor?.source ||
        "neutral_fallback",
      generatedAt: new Date().toISOString()
    },

    byCondition: correctedByCondition
  };
}


function trainStandardModel(
  card,
  observations,
  currentAnchor,
  historicalAnchorsByCard,
  previousModel = null,
  maxAnchorAgeDays = Infinity
) {
  const cardObs = observationsForCard(card, observations);
  const byCondition = {};

  CONDITIONS.forEach(condition => {
    const rows = cardObs
      .filter(
        observation =>
          normalize(observation.condition) === normalize(condition)
      )
      .map(observation => {
        const date =
          observation.observationDate ||
          observation.date ||
          observation.createdAt ||
          null;

        const observedPrice =
          Number(observation.observedMinPrice || 0);

        const historicalAnchor = findHistoricalAnchor(
  historicalAnchorsByCard,
  card,
  date,
  maxAnchorAgeDays
);



        return {
          observedPrice,
          date,
          historicalAnchor
        };
      })
      .filter(row => row.observedPrice > 0);

    /*
     * Prix observé moyen affiché dans le modèle.
     * Il reste calculé indépendamment du ratio.
     */
    const observedAverage = weightedAverage(
      rows.map(row => ({
        value: row.observedPrice,
        date: row.date
      }))
    );

    /*
     * Chaque observation est divisée par l'ancre qui existait
     * au moment de cette observation.
     */
    const historicalRatios = rows
      .filter(row => row.historicalAnchor > 0)
      .map(row => ({
        value:
          row.observedPrice /
          row.historicalAnchor,

        date: row.date
      }));

    const historicalRatioAverage =
      weightedAverage(historicalRatios);

    /*
     * Lorsque l'historique n'existe pas encore pour une ancienne
     * observation, on conserve le ratio généré lors du précédent
     * entraînement au lieu de le recalculer avec le Trend actuel.
     */
    const previousRatio = Number(
      previousModel?.byCondition?.[condition]
        ?.ratioToMarketAnchor || 0
    );

    const ratioToMarketAnchor =
      historicalRatioAverage ||
      previousRatio ||
      0;

    if (ratioToMarketAnchor > 0) {
      byCondition[condition] = {
        ratioToMarketAnchor: Number(
          ratioToMarketAnchor.toFixed(4)
        ),

        observedPrice: observedAverage
          ? Number(observedAverage.toFixed(2))
          : previousModel?.byCondition?.[condition]
              ?.observedPrice ??
            null,

        observationCount: rows.length,

        historicalRatioCount:
          historicalRatios.length,

        ratioSource:
          historicalRatios.length > 0
            ? "historical_market_anchor"
            : previousRatio > 0
              ? "previous_model_ratio"
              : null
      };
    }
  });

  /*
 * Les ratios absolus condition / marché restent
 * des observations statistiques brutes.
 *
 * On ne les force PAS à être monotones ici :
 * NM/Trend et EX/Trend sont deux informations distinctes.
 *
 * La monotonie sera imposée plus tard sur les ratios
 * relatifs NM -> EX -> GD -> etc. par le moteur bayésien.
 */
return {
  modelType: "standard_market_anchor",
  marketAnchorPrice: currentAnchor,
  byCondition
};
}


function trainEditionRatioModel(
  card,
  observations,
  catalogEntry,
  trackedCards,
  historicalAnchorsByCard,
  previousModel = null
) {
  const trackedReferenceCard = findTrackedReferenceCard(
    trackedCards,
    catalogEntry.expectedReference
  );

  const effectiveReferenceCard =
    catalogEntry.priceReferenceCard ||
    trackedReferenceCard ||
    null;

  const currentReferenceAnchor =
    referenceAnchorPrice(effectiveReferenceCard);

  const cardObs =
    observationsForCard(card, observations);

  const byCondition = {};

  CONDITIONS.forEach(condition => {
    const rows = cardObs
      .filter(
        observation =>
          normalize(observation.condition) ===
          normalize(condition)
      )
      .map(observation => {
        const date =
          observation.observationDate ||
          observation.date ||
          observation.createdAt ||
          null;

        const observedPrice =
          Number(
            observation.observedMinPrice || 0
          );

        const historicalReferenceAnchor =
          effectiveReferenceCard
            ? findHistoricalAnchor(
                historicalAnchorsByCard,
                effectiveReferenceCard,
                date
              )
            : 0;

        return {
          observedPrice,
          date,
          historicalReferenceAnchor
        };
      })
      .filter(
        row => row.observedPrice > 0
      );

    /*
     * Prix observé moyen de la condition.
     */
    const observedAverage =
      weightedAverage(
        rows.map(row => ({
          value: row.observedPrice,
          date: row.date
        }))
      );

    /*
     * Priorité 1 :
     * ratio calculé avec l'ancre historique réelle
     * de la carte de référence au moment de
     * l'observation.
     */
    const historicalRatios = rows
      .filter(
        row =>
          row.historicalReferenceAnchor > 0
      )
      .map(row => ({
        value:
          row.observedPrice /
          row.historicalReferenceAnchor,

        date: row.date
      }));

    const historicalRatioAverage =
      weightedAverage(historicalRatios);

    /*
     * Priorité 2 :
     * lorsqu'aucune ancre historique n'existe
     * encore, bootstrap avec la référence actuelle.
     *
     * IMPORTANT :
     * on ne réutilise PAS le ratio d'un ancien
     * pricingModels.json.
     *
     * Cela évite qu'un ratio calculé autrefois
     * contre une mauvaise référence soit
     * transporté vers la nouvelle référence.
     */
    const bootstrapRatio =
      observedAverage > 0 &&
      currentReferenceAnchor > 0
        ? observedAverage /
          currentReferenceAnchor
        : 0;

    const ratioToReferenceMarketAnchor =
      rows.length >= 2
        ? (
            historicalRatioAverage ||
            bootstrapRatio ||
            0
          )
        : 0;

    if (
      ratioToReferenceMarketAnchor > 0
    ) {
      byCondition[condition] = {
        ratioToReferenceMarketAnchor:
          Number(
            ratioToReferenceMarketAnchor
              .toFixed(4)
          ),

        observedPrice:
          observedAverage
            ? Number(
                observedAverage.toFixed(2)
              )
            : null,

        observationCount:
          rows.length,

        historicalRatioCount:
          historicalRatios.length,

        ratioSource:
          historicalRatios.length > 0
            ? "historical_reference_anchor"
            : bootstrapRatio > 0
              ? "current_reference_bootstrap"
              : null
      };
    }
  });

  return {
    modelType: "edition_ratio",

    referenceFound: Boolean(
      effectiveReferenceCard &&
      currentReferenceAnchor > 0
    ),

    referenceMarketAnchorPrice:
      currentReferenceAnchor,

    expectedReference:
      catalogEntry.expectedReference ||
      null,

    priceReferenceCard:
      effectiveReferenceCard,

    referenceSource:
      catalogEntry.priceReferenceCard
        ? "portfolio"
        : trackedReferenceCard
          ? "tracked_market_card"
          : null,

    byCondition
  };
}

function trainGlobalConditionModel(
  cards,
  observations,
  historicalAnchorsByCard,
  previousGlobalModel = null
) {
  const byCondition = {};

  CONDITIONS.forEach(condition => {
    const ratios = [];

    cards.forEach(card => {
      const cardObservations =
        observationsForCard(card, observations)
          .filter(
            observation =>
              normalize(observation.condition) ===
              normalize(condition)
          );

      cardObservations.forEach(observation => {
        const date =
          observation.observationDate ||
          observation.date ||
          observation.createdAt ||
          null;

        const observedPrice =
          Number(observation.observedMinPrice || 0);

        const historicalAnchor =
  findHistoricalAnchor(
    historicalAnchorsByCard,
    card,
    date
  );

        if (
          observedPrice <= 0 ||
          historicalAnchor <= 0
        ) {
          return;
        }

        ratios.push({
          value:
            observedPrice /
            historicalAnchor,

          date
        });
      });
    });

    const historicalAverage =
      weightedAverage(ratios);

    const previousRatio = Number(
      previousGlobalModel?.byCondition?.[condition]
        ?.ratioToMarketAnchor || 0
    );

    const ratioToMarketAnchor =
      historicalAverage ||
      previousRatio ||
      0;

    if (ratioToMarketAnchor > 0) {
      byCondition[condition] = {
        ratioToMarketAnchor: Number(
          ratioToMarketAnchor.toFixed(4)
        ),

        observationCount:
          ratios.length ||
          Number(
            previousGlobalModel?.byCondition?.[condition]
              ?.observationCount || 0
          ),

        historicalRatioCount:
          ratios.length,

        ratioSource:
          ratios.length > 0
            ? "historical_market_anchor"
            : previousRatio > 0
              ? "previous_model_ratio"
              : null
      };
    }
  });

  return {
    modelType: "global_condition_market_anchor",
    byCondition
  };
}

async function main() {

    const cards =
        await getCards();

    const trackedCards =
        readJson(
            TRACKED_MARKET_CARDS_PATH,
            []
        );

    


    const historicalMarketPrices =
        await getHistoricalMarketPrices();

    const referenceMarketHistory =
    await getReferenceMarketHistoryFromTurso();

console.log(
  `Historique références Turso : ${referenceMarketHistory.length} point(s)`
);


    /*
     * Deux sources historiques :
     *
     * 1. cartes physiques de la collection
     * 2. cartes de référence suivies automatiquement
     *
     * Elles utilisent ensuite exactement le même moteur
     * cardKey + date.
     */
    const historicalAnchorsByCard =
    buildHistoricalAnchorsByCard([
        ...historicalMarketPrices,
        ...referenceMarketHistory
    ]);

  /*
   * Lecture du modèle généré la veille avant de l'écraser.
   * Il sert de secours lorsqu'aucune ancre historique
   * n'est disponible pour une ancienne observation.
   */
  const previousModels =
    readJson(OUTPUT_PATH, {});
  const previousItalianState = readItalianState();

  const observations =
    readJson(OBS_PATH, []);
  const priceSnapshots = readJson(SNAPSHOT_PATH,[]);
  const variantAnchors = buildVariantAnchors({
    snapshots:priceSnapshots,
    directQuotes:await getVerifiedVariantMarketPrices(),
    trackedCards,
    today:currentDateKey()
  });

  const referenceCatalog =
    readJson(REFERENCE_CATALOG_PATH, []);



  const syntheticMarketAnchor =
    buildSyntheticMarketAnchor(cards);

console.log(
  "Ancre synthétique :",
  syntheticMarketAnchor.factor,
  `(${syntheticMarketAnchor.comparableCount} comparables)`
);

  const catalogByCardId = new Map(
    referenceCatalog.map(entry => [String(entry.cardId), entry])
  );

  const models = {};

  const variantObservations=new Map();
  for(const obs of observations){
    const k=variantModelKey(obs);
    if(k){if(!variantObservations.has(k))variantObservations.set(k,[]);variantObservations.get(k).push(obs);}
  }
  function trainVariant(card, tracked=false) {
    const k=variantModelKey(card);
    const model = trainVariantCalibration(card,{
      observations:variantObservations.get(k)||[],series:variantAnchors.get(k)||[],
      currentQuote:verifiedCurrentQuote(card,{tracked}),weightedAverage,today:currentDateKey()
    });
    if(model?.modelType==="manual_only"){
      // Reuse the pre-existing manual condition monotonicity rules. No
      // market proxy, and no synthetic movement without a verified product.
      model.byCondition=enforceMonotonicManualPrices(model.byCondition);
    }
    return model;
  }

  function trainItalian(card, previousModel) {
    const parent = italianParent(card);
    const references = [...cards, ...trackedCards].filter(row => isExactReference(card,row));
    // English reference history only; existing map keys include name, set
    // and language. Never use the Italian card's stored Cardmarket history.
    const identity = {nomCarte:card.nomCarte || card.nomBase,edition:parent,langue:"English",version:card.version||null};
    const history = (historicalAnchorsByCard.get(cardKey(identity)) || []).map(row=>({...row,...identity}));
    return trainItalianModel(card,{observations,references,history,previousModel:previousItalianState[cardKey(card)]||previousModel,today:currentDateKey()});
  }

  cards.forEach(card => {
  const key = cardKey(card);
  const anchor = marketAnchorPrice(card);
  const catalogEntry =
    catalogByCardId.get(String(card.id));
  if (
  catalogEntry &&
  (
    normalize(catalogEntry.nomCarte) !==
      normalize(card.nomCarte) ||

    normalize(catalogEntry.edition) !==
      normalize(card.edition) ||

    normalize(catalogEntry.langue) !==
      normalize(card.langue)
  )
) {
  throw new Error(
    `Reference catalog mismatch pour cardId ${card.id}: ` +
    `SQLite=${card.nomCarte}|${card.edition}|${card.langue} ; ` +
    `Catalog=${catalogEntry.nomCarte}|${catalogEntry.edition}|${catalogEntry.langue}`
  );
}

  const previousModel =
    previousModels[key] || null;

  if (catalogEntry?.model === "manual_only") {
    models[key] = trainManualModel(
      card,
      observations,
      syntheticMarketAnchor
    );

    return;
  }

  // Manual rules retain their priority. All other Italian cards get the
  // dedicated observation-level model even without an explicit catalog rule.
  if (italianParent(card)) {
    models[key] = trainItalian(card,previousModel);
    return;
  }

  if (catalogEntry?.model === "edition_ratio") {
    models[key] = trainEditionRatioModel(
      card,
      observations,
      catalogEntry,
      trackedCards,
      historicalAnchorsByCard,
      previousModel
    );

    return;
  }

  const variant = inspectVariant(card);
  if (["verified","unverified"].includes(variant.status)) {
    const next = trainVariant(card);
    // Duplicate owned copies share a model. An unavailable quote on a
    // duplicate must not displace a verified calibration from another copy.
    const variantKey=variantModelKey(card)||key;
    if (!models[variantKey]?.variantCalibration || models[variantKey].variantCalibration.mode==="observation_only" || next.variantCalibration.mode!=="observation_only") models[variantKey]=next;
    return;
  }

  models[key] = trainStandardModel(
    card,
    observations,
    anchor,
    historicalAnchorsByCard,
    previousModel
  );
});

// Followed Italian cards and variants retain their existing handling.
for (const card of trackedCards) {
  const key=cardKey(card);
  if (italianParent(card) && !models[key]) {
    models[key]=trainItalian(card,previousModels[key]||null);
  } else if (!models[key] && !models[variantModelKey(card)] && ["verified","unverified"].includes(inspectVariant(card).status)) {
    models[variantModelKey(card)||key]=trainVariant(card,true);
  }
}

// Ordinary followed-only cards previously never reached trainStandardModel.
// Keep the global training population and all owned/special models unchanged.
const trackedStandardAnchors = buildTrackedStandardAnchors(trackedCards, priceSnapshots, currentDateKey());
const trackedObservationsByKey = new Map();
for (const obs of observations) {
  const k=cardKey(obs);
  if(!trackedStandardAnchors.has(k))continue;
  if(!trackedObservationsByKey.has(k))trackedObservationsByKey.set(k,[]);
  trackedObservationsByKey.get(k).push(obs);
}
let trainedTrackedStandard = 0;
for (const card of trackedCards) {
  const k=cardKey(card);
  if(models[k] || models[variantModelKey(card)] || italianParent(card))continue;
  const quote=verifiedTrackedStandardQuote(card);
  if(!quote || quote.date>currentDateKey())continue;
  const ownObservations=(trackedObservationsByKey.get(k)||[]).filter(obs=>{
    const d=normalizeDate(obs.observationDate||obs.date||obs.createdAt);
    return d && d<=currentDateKey();
  });
  const model=trainStandardModel(card,ownObservations,quote.anchor,
    trackedStandardAnchors,null,MAX_ANCHOR_AGE_DAYS);
  // No usable historic pair: retain the existing untrained fallback rather
  // than invent a ratio or reuse a possibly misidentified previous model.
  if(!Object.values(model.byCondition).some(c=>c.historicalRatioCount>0))continue;
  model.trackedStandardCalibration={
    productId:quote.productId,
    verifiedQuoteCount:(trackedStandardAnchors.get(k)||[]).length,
    maxAnchorAgeDays:MAX_ANCHOR_AGE_DAYS
  };
  models[k]=model;
  trainedTrackedStandard++;
}
console.log("Cartes suivies ordinaires calibrées sur cotation propre :",trainedTrackedStandard);

models.__globalConditionModel =
  trainGlobalConditionModel(
    cards,
    observations,
    historicalAnchorsByCard,
    previousModels.__globalConditionModel || null
  );

  const historicalRatiosCount = Object.values(models)
  .filter(model => model && model.byCondition)
  .reduce(
    (total, model) =>
      total +
      Object.values(model.byCondition)
        .reduce(
          (subtotal, conditionModel) =>
            subtotal +
            Number(
              conditionModel?.historicalRatioCount || 0
            ),
          0
        ),
    0
  );

const previousRatiosCount = Object.values(models)
  .filter(model => model && model.byCondition)
  .reduce(
    (total, model) =>
      total +
      Object.values(model.byCondition)
        .filter(
          conditionModel =>
            conditionModel?.ratioSource ===
            "previous_model_ratio"
        )
        .length,
    0
  );

console.log(
  `Ratios construits avec historique : ${historicalRatiosCount}`
);

console.log(
  `Ratios conservés depuis le modèle précédent : ${previousRatiosCount}`
);
  const calibrated=Object.values(models).filter(model=>model?.variantCalibration);
  const modes=Object.fromEntries(["historical","bootstrap","market_only","observation_only"].map(mode=>[mode,calibrated.filter(m=>m.variantCalibration.mode===mode).length]));
  console.log("Calibration variantes (anciens ratios non réutilisés) :",JSON.stringify(modes));
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(models, null, 2));
  writeItalianState(models);

  console.log(`Modèles générés : ${OUTPUT_PATH}`);
  console.log(`Cartes modélisées : ${Object.keys(models).length}`);

  db.close();
}

if (require.main === module) main().catch(error => {
  console.error(error);
  db.close();
  process.exitCode = 1;
});
module.exports = { main, trainStandardModel, trainGlobalConditionModel, buildHistoricalAnchorsByCard, weightedAverage };