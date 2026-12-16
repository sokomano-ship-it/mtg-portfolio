const fs = require("fs");
const path = require("path");
const db = require("../database");
const turso = require("../turso");

const MODELS_PATH = path.join(__dirname, "..", "data", "pricingModels.json");
const OUTPUT_PATH = path.join(__dirname, "..", "data", "pricingSimulation.json");
const { estimateCardByGrade } = require("./gradeEstimator");
const { italianParent, trainItalianModel, estimateItalianCard } = require("./italianPricing");
const { readItalianState, italianModelKey } = require("./italianPricingState");
const { key:variantModelKey, calibrationLabel } = require("./variantCalibration");
const REFERENCE_CATALOG_PATH = path.join(
  __dirname,
  "..",
  "data",
  "referenceCatalog.json"
);

const FALLBACK_CONDITION_RATIOS = {
  NM: 1.00,
  EX: 0.85,
  GD: 0.70,
  LP: 0.60,
  PL: 0.45,
  PO: 0.30
};

const TRACKED_MARKET_CARDS_PATH =
  path.join(
    __dirname,
    "..",
    "data",
    "trackedMarketCards.json"
  );

const CONDITIONS = ["NM", "EX", "GD", "LP", "PL", "PO"];

function readReferenceCatalog() {
  if (!fs.existsSync(REFERENCE_CATALOG_PATH)) return new Map();

  const rows = JSON.parse(
    fs.readFileSync(REFERENCE_CATALOG_PATH, "utf8")
  );

  return new Map(
    rows.map(row => [Number(row.cardId), row])
  );
}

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

let italianObservationsCache = null, italianStateCache = null;
function readItalianObservations() {
  if (!italianObservationsCache) {
    const file=path.join(__dirname,"..","data","marketObservations.json");
    italianObservationsCache=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,"utf8")):[];
  }
  return italianObservationsCache;
}

function getCards() {
  return new Promise((resolve, reject) => {
    db.all(
      `
      SELECT
        c.*,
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
      WHERE COALESCE(c.isActive, 1) = 1
      ORDER BY c.id
      `,
      [],
      (err, rows) => err ? reject(err) : resolve(rows)
    );
  });
}

function readModels() {
  if (!fs.existsSync(MODELS_PATH)) return {};
  return JSON.parse(fs.readFileSync(MODELS_PATH, "utf8"));
}

function readTrackedMarketCards() {
  if (!fs.existsSync(TRACKED_MARKET_CARDS_PATH)) {
    return [];
  }

  const rows = JSON.parse(
    fs.readFileSync(
      TRACKED_MARKET_CARDS_PATH,
      "utf8"
    )
  );

  return Array.isArray(rows)
    ? rows
    : [];
}

function estimateCard(card, model, globalConditionModel = null) {
  const condition = card.etat || "NM";
  const anchor = model?.variantCalibration
    ? Number(model.marketAnchorPrice || 0)
    : marketAnchorPrice(card);

  if (!model) {
    const ratio = FALLBACK_CONDITION_RATIOS[condition] || 1;
    return {
      estimatedPrice: Number((anchor * ratio).toFixed(2)),
      pricingModel: "missing_model_fallback",
      marketAnchorPrice: anchor,
      ratioUsed: ratio,
      confidence: anchor ? 20 : 0
    };
  }

  const conditionModel = model.byCondition?.[condition];

  if (model.modelType === "manual_only") {
  if (conditionModel?.observedPrice) {
  const baseObservedPrice =
    Number(conditionModel.observedPrice || 0);

  const syntheticMarketFactor =
    Number(model.syntheticAnchor?.factor || 1);

  const safeSyntheticMarketFactor =
    syntheticMarketFactor >= 0.85 &&
    syntheticMarketFactor <= 1.15
      ? syntheticMarketFactor
      : 1;

  const estimatedPrice =
    baseObservedPrice * safeSyntheticMarketFactor;

  const comparableCount =
    Number(
      model.syntheticAnchor?.comparableCount || 0
    );

  const baseConfidence = Math.min(
    50 +
      Number(conditionModel.observationCount || 0) * 10,
    90
  );

  const comparableBonus =
    comparableCount >= 100
      ? 5
      : comparableCount >= 30
        ? 3
        : 0;

  return {
    estimatedPrice: Number(
      estimatedPrice.toFixed(2)
    ),

    baseObservedPrice,

    rawObservedPrice:
      Number(
        conditionModel.rawObservedPrice ||
        conditionModel.observedPrice ||
        0
      ),

    pricingModel:
      "manual_synthetic_evolution",

    estimationSource:
      "direct_condition_observation_plus_synthetic_market_anchor",

    marketAnchorPrice: null,

    syntheticMarketFactor:
      safeSyntheticMarketFactor,

    syntheticMarketRawFactor:
      Number(
        model.syntheticAnchor?.rawFactor || 1
      ),

    syntheticComparableCount:
      comparableCount,

    syntheticAnchorSource:
      model.syntheticAnchor?.source ||
      "neutral_fallback",

    ratioUsed:
      safeSyntheticMarketFactor,

    confidence: Math.min(
      baseConfidence + comparableBonus,
      95
    ),

    observationCount:
      Number(
        conditionModel.observationCount || 0
      )
  };
}

  const observedConditions = Object.values(model.byCondition || {})
    .filter(row => Number(row?.observedPrice || 0) > 0);

  const totalObservationCount = observedConditions.reduce(
    (sum, row) => sum + Number(row.observationCount || 0),
    0
  );

  if (observedConditions.length > 0) {
    return {
      estimatedPrice: 0,
      pricingModel: "manual_observed",
      estimationSource: "inferred_from_other_conditions",
      marketAnchorPrice: null,
      ratioUsed: null,
      confidence: Math.min(
        35 + totalObservationCount * 5,
        80
      ),
      observationCount: totalObservationCount
    };
  }

  return {
    estimatedPrice: 0,
    pricingModel: "manual_missing_observation",
    estimationSource: "no_observation",
    marketAnchorPrice: null,
    ratioUsed: null,
    confidence: 0,
    observationCount: 0
  };
}

  if (model.modelType === "edition_ratio") {
    const referenceAnchor = Number(model.referenceMarketAnchorPrice || 0);

    if (conditionModel?.ratioToReferenceMarketAnchor && referenceAnchor) {
        const ratio = conditionModel.ratioToReferenceMarketAnchor;

        return {
            estimatedPrice: Number((referenceAnchor * ratio).toFixed(2)),
            pricingModel: "edition_observed_condition_ratio",
            marketAnchorPrice: anchor,
            referenceMarketAnchorPrice: referenceAnchor,
            ratioUsed: ratio,
            confidence: Math.min(
                50 + conditionModel.observationCount * 10,
                95
            ),
            observationCount: conditionModel.observationCount,
            referenceCardFound: model.referenceFound
        };
    }

    const fallbackRatio =
        globalConditionModel?.byCondition?.[condition]?.ratioToMarketAnchor ??
        FALLBACK_CONDITION_RATIOS[condition] ??
        1;

    const fallbackBase =
  model.referenceFound
    ? 0
    : anchor;

return {
    estimatedPrice: Number((fallbackBase * fallbackRatio).toFixed(2)),
    pricingModel: model.referenceFound
      ? "edition_missing_initial_ratio"
      : "edition_fallback_condition_ratio",
    marketAnchorPrice: anchor,
    referenceMarketAnchorPrice: referenceAnchor || null,
    ratioUsed: fallbackRatio,
    confidence: fallbackBase ? 15 : 0,
    observationCount: 0,
    referenceCardFound: model.referenceFound
};
}

  if (conditionModel?.ratioToMarketAnchor && anchor) {
    const ratio = conditionModel.ratioToMarketAnchor;

    return {
      estimatedPrice: Number((anchor * ratio).toFixed(2)),
      pricingModel: "standard_observed_condition_ratio",
      marketAnchorPrice: anchor,
      ratioUsed: ratio,
      confidence: Math.min(55 + conditionModel.observationCount * 8, 95),
      observationCount: conditionModel.observationCount
    };
  }

const fallbackRatio =
  globalConditionModel?.byCondition?.[condition]?.ratioToMarketAnchor ??
  FALLBACK_CONDITION_RATIOS[condition] ??
  1;

  return {
    estimatedPrice: Number((anchor * fallbackRatio).toFixed(2)),
    pricingModel: "standard_fallback_condition_ratio",
    marketAnchorPrice: anchor,
    ratioUsed: fallbackRatio,
    confidence: anchor ? 35 : 0,
    observationCount: 0
  };
}

function getEstimatedConditionPrice(card, estimated, gradeEstimate) {
  const condition = String(card.etat || "NM").toUpperCase();

  /*
   * Si estimateCard() dispose déjà d'un ratio observé spécifique
   * pour cette impression + langue + condition, ce prix constitue
   * le niveau de référence.
   *
   * Le gradeEstimator ne doit pas écraser cette observation
   * avec une reconstruction NM -> condition.
   */
  if (
    estimated.pricingModel === "edition_observed_condition_ratio" &&
    Number(estimated.observationCount || 0) > 0 &&
    Number(estimated.estimatedPrice || 0) > 0
  ) {
    return Number(estimated.estimatedPrice);
  }

  return Number(
    gradeEstimate?.estimatedByCondition?.[condition] ??
    estimated.estimatedPrice ??
    0
  );
}

function estimateManualConditions(model, estimated) {
  const syntheticFactor = Number(
    estimated.syntheticMarketFactor ||
    model?.syntheticAnchor?.factor ||
    1
  );

  const safeFactor =
    syntheticFactor >= 0.85 && syntheticFactor <= 1.15
      ? syntheticFactor
      : 1;

  const estimatedByCondition = {};

  const impliedNmCandidates = [];

CONDITIONS.forEach(condition => {
  if (condition === "NM") return;

  const observedPrice = Number(
    model?.byCondition?.[condition]?.observedPrice || 0
  );

  const ratio = FALLBACK_CONDITION_RATIOS[condition];

  if (observedPrice > 0 && ratio > 0) {
    impliedNmCandidates.push(observedPrice / ratio);
  }
});

const impliedNm =
  impliedNmCandidates.length > 0
    ? impliedNmCandidates.sort((a, b) => a - b)[
        Math.floor(impliedNmCandidates.length / 2)
      ]
    : 0;

  CONDITIONS.forEach(condition => {
    const observedPrice = Number(
      model?.byCondition?.[condition]?.observedPrice || 0
    );

    estimatedByCondition[condition] =
      observedPrice > 0
        ? Number((observedPrice * safeFactor).toFixed(2))
        : null;
  });CONDITIONS.forEach(condition => {
  const observedPrice = Number(
    model?.byCondition?.[condition]?.observedPrice || 0
  );

  if (observedPrice > 0) {
    estimatedByCondition[condition] =
      Number((observedPrice * safeFactor).toFixed(2));
    return;
  }

  if (impliedNm > 0) {
    const ratio = FALLBACK_CONDITION_RATIOS[condition] ?? 1;

    estimatedByCondition[condition] =
      Number((impliedNm * ratio * safeFactor).toFixed(2));
  } else {
    estimatedByCondition[condition] = null;
  }
});

  return {
    estimatedByCondition,

    buyTargetByCondition: {
      NM: estimatedByCondition.NM
        ? Number((estimatedByCondition.NM * 0.90).toFixed(2))
        : null,

      EX: estimatedByCondition.EX
        ? Number((estimatedByCondition.EX * 0.88).toFixed(2))
        : null
    },

    ratioByCondition: null,
    bayesianWeights: null,

    observationDaysCount: new Set(
      CONDITIONS.flatMap(condition => [
        model?.byCondition?.[condition]?.firstObservationDate,
        model?.byCondition?.[condition]?.lastObservationDate
      ]).filter(Boolean)
    ).size,

    observationRowsCount: CONDITIONS.reduce(
      (total, condition) =>
        total +
        Number(
          model?.byCondition?.[condition]?.observationCount || 0
        ),
      0
    ),

    lastObservedMinByCondition: Object.fromEntries(
      CONDITIONS.map(condition => [
        condition,
        Number(
          model?.byCondition?.[condition]?.rawObservedPrice ||
          model?.byCondition?.[condition]?.observedPrice ||
          0
        ) || null
      ])
    ),

    observedMinByCondition: Object.fromEntries(
      CONDITIONS.map(condition => [
        condition,
        Number(
          model?.byCondition?.[condition]?.observedPrice || 0
        ) || null
      ])
    ),

    reliableObservedByCondition: Object.fromEntries(
      CONDITIONS.map(condition => [
        condition,
        Number(
          model?.byCondition?.[condition]?.observedPrice || 0
        ) || null
      ])
    ),

    observationReliabilityByCondition: Object.fromEntries(
      CONDITIONS.map(condition => [
        condition,
        model?.byCondition?.[condition]?.observedPrice ? 1 : 0
      ])
    ),

    averageObservationReliability: 1,

    confidence: estimated.confidence,

    source:
      "manual observations by condition + synthetic market evolution"
  };
}

function stabilizeMissingPoEstimate(model, gradeEstimate) {
  if (!gradeEstimate?.estimatedByCondition) {
    return gradeEstimate;
  }

  /*
   * Une vraie observation PO existe :
   * ne rien modifier.
   */
  const poObservation =
    Number(model?.byCondition?.PO?.observedPrice || 0);

  const poObservationCount =
    Number(model?.byCondition?.PO?.observationCount || 0);

  if (
    poObservation > 0 ||
    poObservationCount > 0
  ) {
    return gradeEstimate;
  }

  /*
   * Pour extrapoler PO, on privilégie les niveaux
   * réellement appris sur cette impression :
   *
   * 1. observation fiabilisée
   * 2. observation brute/retenue
   * 3. courbe estimée
   *
   * Ainsi une reconstruction bayésienne trop haute
   * ne peut pas devenir artificiellement la base de PO.
   */
  function getBestConditionPrice(condition) {
    return Number(
      gradeEstimate
        ?.reliableObservedByCondition
        ?.[condition] ||
      gradeEstimate
        ?.observedMinByCondition
        ?.[condition] ||
      gradeEstimate
        ?.estimatedByCondition
        ?.[condition] ||
      0
    );
  }

  const plPrice =
    getBestConditionPrice("PL");

  if (plPrice <= 0) {
    return gradeEstimate;
  }

  const orderedConditions = [
    "NM",
    "EX",
    "GD",
    "LP",
    "PL"
  ];

  const localRatios = [];

  for (
    let i = 1;
    i < orderedConditions.length;
    i++
  ) {
    const previous =
      getBestConditionPrice(
        orderedConditions[i - 1]
      );

    const current =
      getBestConditionPrice(
        orderedConditions[i]
      );

    if (
      previous > 0 &&
      current > 0 &&
      current <= previous
    ) {
      const ratio =
        current / previous;

      /*
       * Ignore les transitions aberrantes.
       */
      if (
        ratio >= 0.40 &&
        ratio <= 1
      ) {
        localRatios.push(ratio);
      }
    }
  }

  /*
   * Médiane robuste des transitions connues.
   */
  let localTailRatio = null;

  if (localRatios.length > 0) {
    const sorted =
      [...localRatios]
        .sort((a, b) => a - b);

    const middle =
      Math.floor(sorted.length / 2);

    localTailRatio =
      sorted.length % 2
        ? sorted[middle]
        : (
            sorted[middle - 1] +
            sorted[middle]
          ) / 2;
  }

  /*
   * A priori structurel :
   *
   * PO / PL =
   * 0.30 / 0.45 =
   * 0.6667
   */
  const priorTailRatio =
    FALLBACK_CONDITION_RATIOS.PO /
    FALLBACK_CONDITION_RATIOS.PL;

  /*
   * Fiabilité globale des observations.
   */
  let reliability =
    Number(
      gradeEstimate
        .averageObservationReliability || 0
    );

  if (reliability > 1) {
    reliability /= 100;
  }

  reliability =
    Math.max(
      0,
      Math.min(0.75, reliability)
    );

  /*
   * Mélange :
   *
   * faible historique -> prior dominant
   * bon historique     -> pente locale dominante
   */
  let poToPlRatio =
    localTailRatio != null
      ? (
          reliability * localTailRatio +
          (1 - reliability) *
            priorTailRatio
        )
      : priorTailRatio;

  /*
   * Sécurité :
   * PO doit rester clairement inférieur à PL.
   */
  poToPlRatio =
    Math.max(
      0.55,
      Math.min(0.90, poToPlRatio)
    );

  const poPrice =
    Number(
      (plPrice * poToPlRatio)
        .toFixed(2)
    );

  gradeEstimate
    .estimatedByCondition
    .PO = poPrice;

  /*
   * Met à jour le ratio affiché par rapport
   * au meilleur NM disponible.
   */
  const nmPrice =
    getBestConditionPrice("NM");

  if (
    nmPrice > 0 &&
    gradeEstimate.ratioByCondition
  ) {
    gradeEstimate
      .ratioByCondition
      .PO =
        Number(
          (poPrice / nmPrice)
            .toFixed(4)
        );
  }

  return gradeEstimate;
}

const FBB_LAND_IDS = {
  "Forest|V.1": 15461,
  "Forest|V.2": 15462,
  "Forest|V.3": 15463,
  "Island|V.1": 15464,
  "Island|V.2": 15465,
  "Island|V.3": 15466,
  "Mountain|V.1": 15467,
  "Mountain|V.2": 15468,
  "Mountain|V.3": 15469,
  "Plains|V.1": 15470,
  "Plains|V.2": 15471,
  "Plains|V.3": 15472,
  "Swamp|V.1": 15476,
  "Swamp|V.2": 15477,
  "Swamp|V.3": 15478
};

async function applyFbbSimulationPrices(cards) {
  const result = await turso.execute(`
    SELECT tracked_id, trend_price, avg_1, avg_7, avg_30
    FROM tracked_price_history
    WHERE tracked_id LIKE 'fbb-market-%'
      AND trend_price > 0
      AND date = (
        SELECT MAX(date)
        FROM tracked_price_history
        WHERE tracked_id LIKE 'fbb-market-%'
      )
  `);

  const prices = new Map(
    result.rows.map(row => [String(row.tracked_id), row])
  );

  let updated = 0;

  for (const card of cards) {
    if (
      card.edition !== "Foreign Black Bordered" ||
      card.langue !== "French"
    ) continue;

    const match = String(card.nomCarte || "").match(
      /^(Forest|Island|Mountain|Plains|Swamp)(?: \(V\.([123])\))?$/
    );

    if (!match) continue;

    const version = match[2]
      ? `V.${match[2]}`
      : String(card.version || "").trim();

    const id = FBB_LAND_IDS[`${match[1]}|${version}`];
    if (!id) continue;

    const market = prices.get(`fbb-market-${id}`);

    if (!market) {
      throw new Error(`Prix FBB introuvable : ${match[1]} ${version}`);
    }

    card.trendPrice = Number(market.trend_price);
    card.avg1 = market.avg_1;
    card.avg7 = market.avg_7;
    card.avg30 = market.avg_30;

    updated++;
  }

  console.log(`Simulation FBB : ${updated} cartes alimentées`);
}

async function main() {
  const collectionCards =
    await getCards();
  await applyFbbSimulationPrices(collectionCards);

  const trackedCards =
    readTrackedMarketCards();

  const models =
    readModels();

  const referenceCatalog =
    readReferenceCatalog();


  /*
   * Une impression déjà possédée n'a pas besoin
   * d'une seconde simulation "tracked".
   */
  const ownedKeys =
    new Set(
      collectionCards.map(cardKey)
    );


  const trackedVirtualCards =
    trackedCards
      .filter(card =>
        !ownedKeys.has(
          cardKey(card)
        )
      )
      .map(card => ({
        ...card,

        id:
          `tracked:${card.id ||
          card.cardmarketId ||
          cardKey(card)}`,

        etat:
          card.etat || "NM",

        sourceType:
          "tracked",

        owned:
          false
      }));


  const cards = [
    ...collectionCards.map(card => ({
      ...card,
      sourceType: "collection",
      owned: true
    })),

    ...trackedVirtualCards
  ];


  const results = cards.map(card => {
    const variantModel=models[variantModelKey(card)];
    const model = variantModel?.variantCalibration?variantModel:models[cardKey(card)];
    if (italianParent(card) && model?.modelType !== "manual_only") {
      // Never enter the legacy fallback (anchorPrice || trendPrice) for IT
      // cards, even if training was skipped or an old model is on disk.
      italianStateCache ??= readItalianState();
      const ownModel = italianStateCache[italianModelKey(card)] ||
        (model?.modelType === "italian_observation_proxy" ? model
          : trainItalianModel(card,{observations:readItalianObservations()}));
      return {
        sourceType:card.sourceType||"collection",simulationKey:cardKey(card),owned:card.owned!==false,
        id:card.id,nomCarte:card.nomCarte,edition:card.edition,langue:card.langue,etat:card.etat,version:card.version||null,
        ...estimateItalianCard(card,ownModel)
      };
    }
    const marketReference =
  referenceCatalog.get(Number(card.id)) || null;
    const estimated = estimateCard(
    card,
    model,
    model?.variantCalibration?null:models.__globalConditionModel
);

const isManualOnly =
  model?.modelType === "manual_only";

let gradeEstimate;

if (isManualOnly) {
  gradeEstimate = estimateManualConditions(
    model,
    estimated
  );

} else {

  /*
   * Le gradeEstimator reçoit uniquement
   * l'ancre marché de base.
   *
   * standard :
   *   Trend de la carte
   *
   * edition_ratio :
   *   Trend de la carte de référence
   *
   * Le gradeEstimator construit ensuite :
   *   ancre marché
   *   -> niveau NM
   *   -> ratios de condition
   */
  const gradeAnchorPrice =
    model?.modelType ===
      "edition_ratio"
      ? Number(
          estimated
            .referenceMarketAnchorPrice ||
          model
            ?.referenceMarketAnchorPrice ||
          0
        )
      : Number(
          estimated
            .marketAnchorPrice ||
          0
        );

  gradeEstimate =
    estimateCardByGrade(
      card,
      {
        anchorPrice:
          gradeAnchorPrice
      }
    );
}

if (
  model?.modelType === "edition_ratio"
) {
  gradeEstimate =
    stabilizeMissingPoEstimate(
      model,
      gradeEstimate
    );
}



const estimatedConditionPrice =
  isManualOnly
    ? Number(
        gradeEstimate.estimatedByCondition?.[
          String(card.etat || "NM").toUpperCase()
        ] ||
        estimated.estimatedPrice ||
        0
      )
    : getEstimatedConditionPrice(
        card,
        estimated,
        gradeEstimate
      );


/*
 * Si aucun modèle spécifique n'existe mais que
 * le moteur bayésien dispose d'observations propres
 * à la carte, ce n'est plus un simple fallback.
 */
const finalPricingModel =
  (
    estimated.pricingModel ===
      "missing_model_fallback" &&
    Number(
      gradeEstimate?.observationDaysCount || 0
    ) > 0
  )
    ? "bayesian_observed_fallback"
    : estimated.pricingModel;


return {

  sourceType:
  card.sourceType || "collection",

simulationKey:
  cardKey(card),

owned:
  card.owned !== false,

    id: card.id,

    nomCarte: card.nomCarte,

    edition: card.edition,

    langue: card.langue,

    etat: card.etat,

    version: card.version || null,

marketReferenceType:
  marketReference?.marketReferenceType ||
  "same_printing_market",

marketReferenceRole:
  marketReference?.marketReferenceRole ||
  "level_and_evolution",

usesExternalReference:
  Boolean(marketReference?.usesExternalReference),

referenceName:
  marketReference?.referenceName ||
  card.nomCarte,

referenceEdition:
  marketReference?.referenceEdition ||
  card.edition,

referenceLanguage:
  marketReference?.referenceLanguage ||
  card.langue,

referenceVersion:
  marketReference?.referenceVersion ||
  null,

referenceCardFound:
  model?.variantCalibration
    ? model.variantCalibration.mode !== "observation_only"
    : Boolean(marketReference?.referenceFound),

      ...estimated,

    pricingModel:
      finalPricingModel,

    estimatedPrice:
      estimatedConditionPrice,

    baseEstimatedPrice:
      estimated.estimatedPrice,

    estimatedByCondition:
        gradeEstimate.estimatedByCondition,

    buyTargetByCondition:
        gradeEstimate.buyTargetByCondition,

    ratioByCondition:
        gradeEstimate.ratioByCondition,

    nmAnchorPrice:
    gradeEstimate.nmAnchorPrice,

nmLevelRatio:
    gradeEstimate.nmLevelRatio,

nmBayesianWeights:
    gradeEstimate.nmBayesianWeights,

    bayesianWeights:
    gradeEstimate.bayesianWeights,

    observationDaysCount:
        gradeEstimate.observationDaysCount,

    observationRowsCount:
        gradeEstimate.observationRowsCount,

    lastObservedMinByCondition:
        gradeEstimate.lastObservedMinByCondition,

    observedMinByCondition:
        gradeEstimate.observedMinByCondition,

    reliableObservedByCondition:
    gradeEstimate.reliableObservedByCondition,

observationReliabilityByCondition:
    gradeEstimate.observationReliabilityByCondition,

averageObservationReliability:
    gradeEstimate.averageObservationReliability,

    gradeModelConfidence:
        gradeEstimate.confidence,

    gradeModelSource:
        model?.variantCalibration?[gradeEstimate.source,calibrationLabel(model.variantCalibration)].filter(Boolean).join(" · "):gradeEstimate.source

};
  });

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(results, null, 2));

  const total = results
  .filter(row =>
    row.sourceType !== "tracked"
  )
  .reduce(
    (sum, row) =>
      sum +
      Number(
        row.estimatedPrice || 0
      ),
    0
  );

  console.log(`Simulation générée : ${OUTPUT_PATH}`);
  console.log(`Cartes simulées : ${results.length}`);
  console.log(`Valeur estimée simulée : ${total.toFixed(2)} €`);

  db.close();
}

main().catch(error => {
  console.error(error);
  db.close();
});