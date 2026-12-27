const fs = require("fs");
const path = require("path");
const { key:variantModelKey } = require("./variantCalibration");
const {
    DEFAULT_GLOBAL_RATIOS,
    buildHierarchicalRatios,
    getBayesianWeights,
    blendHierarchicalLevelRatio,
    calculateBayesianConfidence,
    calculateObservationReliability,
    weightedMedian
} = require("./bayesianEngine");
const CONDITIONS = ["NM", "EX", "GD", "LP", "PL", "PO"];

const marketObservationsPath = path.join(__dirname, "..", "data", "marketObservations.json");

const pricingModelsPath = path.join(
    __dirname,
    "..",
    "data",
    "pricingModels.json"
);



const DEFAULT_BUY_DISCOUNTS = {
    NM: 0.90,
    EX: 0.88
};

function readJson(filePath, fallback) {
    if (!fs.existsSync(filePath)) return fallback;

    try {
        return JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch {
        return fallback;
    }
}
let pricingModelsCache = null;

function readPricingModels() {
    if (!pricingModelsCache) {
        pricingModelsCache = readJson(pricingModelsPath, {});
    }

    return pricingModelsCache;
}

function normalize(value) {
    return String(value || "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[’']/g, "")
        .replace(/\s+/g, " ");
}

function cardKey(card) {
    return [
        normalize(card.nomCarte || card.nomBase),
        normalize(card.edition),
        normalize(card.langue)
    ].join("|");
}

// The trainer retains apostrophes in its keys. Use its exact key for
// verified variant and followed-only standard calibration; leave the
// legacy lookup for all previously existing models unchanged.
const modelByCardCache=new WeakMap(), variantKeyCache=new WeakMap();
function cachedVariantKey(card){
    if(!variantKeyCache.has(card))variantKeyCache.set(card,variantModelKey(card));
    return variantKeyCache.get(card);
}
function getPricingModel(card) {
    if(modelByCardCache.has(card))return modelByCardCache.get(card);
    const models=readPricingModels();
    const variant=models[cachedVariantKey(card)];
    const model=(variant?.variantCalibration || variant?.trackedStandardCalibration)
        ? variant : models[cardKey(card)];
    modelByCardCache.set(card,model);
    return model;
}

function sameCard(a, b) {
    if(getPricingModel(a)?.variantCalibration){
        const identity=cachedVariantKey(a);
        return Boolean(identity && identity===cachedVariantKey(b));
    }
    return normalize(a.nomCarte) === normalize(b.nomCarte)
        && normalize(a.edition) === normalize(b.edition)
        && normalize(a.langue) === normalize(b.langue);
}

function number(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
}

function round(value, decimals = 2) {
    const factor = 10 ** decimals;
    return Math.round(number(value) * factor) / factor;
}

function getObservationDate(row) {
    return String(row.observationDate || row.date || row.createdAt || "").slice(0, 10);
}

function median(values) {
    const clean = values.map(number).filter(v => v > 0).sort((a, b) => a - b);
    if (!clean.length) return 0;

    const middle = Math.floor(clean.length / 2);
    return clean.length % 2
        ? clean[middle]
        : (clean[middle - 1] + clean[middle]) / 2;
}

function percentile(values, pct) {
    const clean = values.map(number).filter(v => v > 0).sort((a, b) => a - b);
    if (!clean.length) return 0;

    const index = Math.min(
        clean.length - 1,
        Math.max(0, Math.floor((pct / 100) * clean.length))
    );

    return clean[index];
}



function conditionMapFromObservations(rows) {
    const byCondition = {};

    CONDITIONS.forEach(condition => {
        byCondition[condition] = rows
            .filter(row => String(row.condition || "").toUpperCase() === condition)
            .map(row => number(row.observedMinPrice))
            .filter(Boolean);
    });

    return byCondition;
}

function buildReliableObservedPrices(rows, anchorPrice) {
    const reliableByCondition = {};
    const reliabilityByCondition = {};

    const rawObservedByCondition = {};

    CONDITIONS.forEach(condition => {
        const values = rows
            .filter(row =>
                String(row.condition || "").toUpperCase() === condition
            )
            .map(row => number(row.observedMinPrice))
            .filter(value => value > 0);

        rawObservedByCondition[condition] =
            percentile(values, 25) || null;
    });

    /*
     * Le NM observé définit prioritairement le niveau de la carte.
     * L'ancre marché n'est utilisée que lorsqu'aucun NM n'est disponible.
     */
    const observedNm = number(rawObservedByCondition.NM);

    const referenceNm =
        observedNm ||
        number(anchorPrice) ||
        estimateAnchorFromObservations(rawObservedByCondition);

    CONDITIONS.forEach(condition => {
        const conditionRows = rows
            .filter(row =>
                String(row.condition || "").toUpperCase() === condition
            )
            .map(row => number(row.observedMinPrice))
            .filter(value => value > 0);

        if (!conditionRows.length) {
            reliableByCondition[condition] = null;
            reliabilityByCondition[condition] = null;
            return;
        }

        const expectedPrice =
            condition === "NM"
                ? referenceNm
                : referenceNm *
                  number(DEFAULT_GLOBAL_RATIOS[condition]);

        const entries = conditionRows.map(observedPrice => {
            const reliability =
                calculateObservationReliability({
                    observedPrice,
                    expectedPrice,
                    sampleSize: conditionRows.length
                });

            return {
                value: observedPrice,
                weight: reliability
            };
        });

        /*
         * Le modèle attendu sert d'a priori.
         * Une observation atypique reste enregistrée mais ne domine pas.
         */
        entries.push({
            value: expectedPrice,
            weight: 1
        });

        reliableByCondition[condition] =
            round(weightedMedian(entries));

        reliabilityByCondition[condition] =
            round(
                entries
                    .slice(0, -1)
                    .reduce(
                        (sum, entry) => sum + entry.weight,
                        0
                    ) / conditionRows.length,
                2
            );
    });

    return {
        reliableByCondition,
        reliabilityByCondition
    };
}

function averageReliability(reliabilityByCondition) {
    const values = Object.values(reliabilityByCondition || {})
        .map(number)
        .filter(value => value > 0);

    if (!values.length) {
        return 0;
    }

    return round(
        values.reduce((sum, value) => sum + value, 0) /
        values.length,
        2
    );
}

function latestObservedByCondition(rows) {
    const output = {};

    CONDITIONS.forEach(condition => {
        const sorted = rows
            .filter(row => String(row.condition || "").toUpperCase() === condition)
            .filter(row => number(row.observedMinPrice) > 0)
            .sort((a, b) => getObservationDate(b).localeCompare(getObservationDate(a)));

        output[condition] = sorted[0] ? round(sorted[0].observedMinPrice) : null;
    });

    return output;
}

function observationDaysCount(rows) {
    const dates = new Set();

    rows.forEach(row => {
        const date = getObservationDate(row);
        if (date) dates.add(date);
    });

    return dates.size;
}

function estimateAnchorFromObservations(
    observedMinByCondition
) {
    const candidates = [];

    CONDITIONS.forEach(condition => {
        const observed =
            number(
                observedMinByCondition[
                    condition
                ]
            );

        const ratio =
            DEFAULT_GLOBAL_RATIOS[
                condition
            ];

        if (
            observed > 0 &&
            ratio > 0
        ) {
            const estimatedMarketPrice =
                estimateMeanPriceFromMin(
                    condition,
                    observed
                );

            candidates.push(
                estimatedMarketPrice /
                ratio
            );
        }
    });

    return median(candidates);
}

function estimateRatiosFromCardObservations(
    observedMinByCondition
) {
    const nmObserved =
        number(
            observedMinByCondition.NM
        );

    const nmMarketLevel =
        nmObserved > 0
            ? estimateMeanPriceFromMin(
                "NM",
                nmObserved
            )
            : estimateAnchorFromObservations(
                observedMinByCondition
            );

    const ratios = {};

    CONDITIONS.forEach(condition => {

        if (condition === "NM") {
            ratios.NM = 1;
            return;
        }

        const observed =
            number(
                observedMinByCondition[
                    condition
                ]
            );

        if (
            observed > 0 &&
            nmMarketLevel > 0
        ) {
            const conditionMarketLevel =
                estimateMeanPriceFromMin(
                    condition,
                    observed
                );

            ratios[condition] =
                Math.min(
                    1,
                    Math.max(
                        0.15,
                        conditionMarketLevel /
                        nmMarketLevel
                    )
                );
        } else {
            ratios[condition] = null;
        }
    });

    return ratios;
}

function representativeObservedPrice(rows = []) {
    if (!rows.length) {
        return 0;
    }

    /*
     * Le NM observé est la meilleure représentation
     * disponible du niveau de valeur de la carte.
     */
    const nmPrices =
        rows
            .filter(row =>
                normalize(row.condition) === "nm"
            )
            .map(row =>
                number(row.observedMinPrice)
            )
            .filter(price => price > 0);

    if (nmPrices.length) {
        return median(nmPrices);
    }

    /*
     * En l'absence de NM, on reconstruit un niveau NM
     * approximatif à partir des états disponibles.
     *
     * Cette estimation sert uniquement à sélectionner
     * les cartes comparables, pas à fixer leur prix.
     */
    const impliedNmPrices =
        rows
            .map(row => {
                const condition =
                    String(row.condition || "")
                        .toUpperCase();

                const observed =
                    number(row.observedMinPrice);

                const ratio =
                    DEFAULT_GLOBAL_RATIOS[condition];

                if (
                    observed <= 0 ||
                    !ratio ||
                    ratio <= 0
                ) {
                    return 0;
                }

                return observed / ratio;
            })
            .filter(price => price > 0);

    return impliedNmPrices.length
        ? median(impliedNmPrices)
        : 0;
}

function filterComparablePriceRange(
    rows,
    targetPrice,
    {
        minFactor = 0.50,
        maxFactor = 2.00
    } = {}
) {
    const target = number(targetPrice);

    if (target <= 0) {
        return [];
    }

    const minPrice =
        target * minFactor;

    const maxPrice =
        target * maxFactor;

    /*
     * Regroupement des observations par carte.
     *
     * La comparabilité est décidée sur le niveau
     * représentatif de la carte entière, et non
     * séparément sur chaque ligne NM/EX/GD/LP.
     */
    const rowsByCard = new Map();

    rows.forEach(row => {
        const key = [
            normalize(row.nomCarte),
            normalize(row.edition),
            normalize(row.langue)
        ].join("|");

        if (!rowsByCard.has(key)) {
            rowsByCard.set(key, []);
        }

        rowsByCard.get(key).push(row);
    });

    const comparableRows = [];

    rowsByCard.forEach(cardRows => {
        const representativePrice =
            representativeObservedPrice(
                cardRows
            );

        if (
            representativePrice >= minPrice &&
            representativePrice <= maxPrice
        ) {
            /*
             * Une carte est comparable dans son ensemble :
             * on conserve donc toutes ses observations
             * NM/EX/GD/LP/etc.
             */
            comparableRows.push(
                ...cardRows
            );
        }
    });

    return comparableRows;
}

function countDistinctCards(rows = []) {
    return new Set(
        rows.map(row =>
            [
                normalize(row.nomCarte),
                normalize(row.edition),
                normalize(row.langue)
            ].join("|")
        )
    ).size;
}

function countDistinctCardsByCondition(rows = []) {
    const counts = {};

    CONDITIONS.forEach(condition => {
        const cards = new Set();

        rows.forEach(row => {
            if (
                normalize(row.condition) !==
                normalize(condition)
            ) {
                return;
            }

            if (number(row.observedMinPrice) <= 0) {
                return;
            }

            cards.add(
                [
                    normalize(row.nomCarte),
                    normalize(row.edition),
                    normalize(row.langue)
                ].join("|")
            );
        });

        counts[condition] = cards.size;
    });

    return counts;
}

function countDirectCardEvidenceByCondition(rows = []) {
    const evidence = {
        NM: 0,
        EX: 0,
        GD: 0,
        LP: 0,
        PL: 0,
        PO: 0
    };

    /*
     * On groupe par date/snapshot afin qu'un NM ancien
     * et un EX saisi beaucoup plus tard ne constituent
     * pas artificiellement une paire directe.
     */
    const rowsBySnapshot = new Map();

    rows.forEach(row => {
        const snapshotKey =
            row.observedAt ||
            row.date ||
            row.createdAt ||
            row.timestamp ||
            "single-snapshot";

        if (!rowsBySnapshot.has(snapshotKey)) {
            rowsBySnapshot.set(
                snapshotKey,
                []
            );
        }

        rowsBySnapshot.get(snapshotKey).push(
            row
        );
    });

    rowsBySnapshot.forEach(snapshotRows => {
        const observedConditions =
            new Set(
                snapshotRows
                    .filter(row =>
                        number(
                            row.observedMinPrice
                        ) > 0
                    )
                    .map(row =>
                        String(
                            row.condition || ""
                        ).toUpperCase()
                    )
            );

        if (!observedConditions.has("NM")) {
            return;
        }

        CONDITIONS.forEach(condition => {
            if (
                observedConditions.has(
                    condition
                )
            ) {
                evidence[condition] += 1;
            }
        });
    });

    return evidence;
}

function buildValuePeerGroups(
    card,
    allObservations,
    targetPrice
) {
    const otherCardRows =
        allObservations.filter(row =>
            !sameCard(card, row)
        );

    const comparableRows =
        filterComparablePriceRange(
            otherCardRows,
            targetPrice
        );

    /*
     * Les groupes sont volontairement exclusifs.
     *
     * Priorité :
     * 1. même valeur + même édition
     * 2. même valeur + même langue, mais autre édition
     * 3. même valeur, autre édition et autre langue
     *
     * Une même carte ne contribue donc jamais
     * simultanément à plusieurs niveaux.
     */

    const sameEditionRows =
        comparableRows.filter(row =>
            normalize(row.edition) ===
                normalize(card.edition)
        );

    const sameLanguageRows =
        comparableRows.filter(row =>
            normalize(row.edition) !==
                normalize(card.edition) &&
            normalize(row.langue) ===
                normalize(card.langue)
        );

    const valueRows =
        comparableRows.filter(row =>
            normalize(row.edition) !==
                normalize(card.edition) &&
            normalize(row.langue) !==
                normalize(card.langue)
        );

    return {
        valueRows,
        sameEditionRows,
        sameLanguageRows,

        counts: {
            value:
                countDistinctCards(valueRows),

            sameEdition:
                countDistinctCards(
                    sameEditionRows
                ),

            sameLanguage:
                countDistinctCards(
                    sameLanguageRows
                ),

            total:
                countDistinctCards(
                    comparableRows
                )
        }
    };
}


function estimateValuePeerRatios(
    card,
    allObservations,
    targetPrice
) {
    /*
     * Comparables de valeur indépendamment
     * de l'édition et de la langue.
     *
     * On exclut la carte elle-même :
     * son information propre est déjà traitée
     * séparément par cardRatios.
     */
    const peerRows =
        allObservations.filter(row =>
            !sameCard(card, row)
        );

    const comparableRows =
        filterComparablePriceRange(
            peerRows,
            targetPrice
        );

    return estimateGroupRatios(
        comparableRows
    );
}

function estimateSameEditionValuePeerRatios(
    card,
    allObservations,
    targetPrice
) {
    const peerRows =
        allObservations.filter(row =>
            !sameCard(card, row) &&
            normalize(row.edition) ===
                normalize(card.edition)
        );

    const comparableRows =
        filterComparablePriceRange(
            peerRows,
            targetPrice
        );

    return estimateGroupRatios(
        comparableRows
    );
}


function estimateSameLanguageValuePeerRatios(
    card,
    allObservations,
    targetPrice
) {
    const peerRows =
        allObservations.filter(row =>
            !sameCard(card, row) &&
            normalize(row.langue) ===
                normalize(card.langue)
        );

    const comparableRows =
        filterComparablePriceRange(
            peerRows,
            targetPrice
        );

    return estimateGroupRatios(
        comparableRows
    );
}


function estimateEditionRatios(card, allObservations, targetPrice) {
    const editionRows = allObservations.filter(row =>
        normalize(row.edition) === normalize(card.edition)
    );

    const comparableRows =
        filterComparablePriceRange(
            editionRows,
            targetPrice
        );

    return estimateGroupRatios(comparableRows);
}

function estimateLanguageRatios(card, allObservations) {
    const editionLanguageRows = allObservations.filter(row =>
        normalize(row.edition) === normalize(card.edition) &&
        normalize(row.langue) === normalize(card.langue)
    );

    return estimateGroupRatios(editionLanguageRows);
}

function countGroupObservationRows(
    card,
    allObservations,
    targetPrice
) {

    function countDistinctCardDays(rows) {

        const keys = new Set();

        rows.forEach(row => {

            const date =
                getObservationDate(row);

            if (!date) {
                return;
            }

            const key = [
                normalize(row.nomCarte),
                normalize(row.edition),
                normalize(row.langue),
                date
            ].join("|");

            keys.add(key);

        });

        return keys.size;

    }


    const allEditionRows =
    allObservations.filter(row =>
        normalize(row.edition) ===
        normalize(card.edition)
    );

const editionRows =
    filterComparablePriceRange(
        allEditionRows,
        targetPrice
    );


    const languageRows =
        editionRows.filter(row =>
            normalize(row.langue) ===
            normalize(card.langue)
        );


    return {

        edition:
            countDistinctCardDays(
                editionRows
            ),

        language:
            countDistinctCardDays(
                languageRows
            ),

        global:
            countDistinctCardDays(
                allObservations
            )

    };

}

function estimateGroupRatios(rows) {

    /*
     * 1. Groupement par carte puis date.
     */
    const cardGroups =
        new Map();


    rows.forEach(row => {

        const cardKey = [
            normalize(row.nomCarte),
            normalize(row.edition),
            normalize(row.langue)
        ].join("|");


        if (!cardGroups.has(cardKey)) {

            cardGroups.set(
                cardKey,
                new Map()
            );

        }


        const date =
            getObservationDate(row);


        if (!date) {
            return;
        }


        const dateGroups =
            cardGroups.get(cardKey);


        if (!dateGroups.has(date)) {

            dateGroups.set(
                date,
                []
            );

        }


        dateGroups
            .get(date)
            .push(row);

    });


    /*
     * Chaque carte produira au maximum
     * UN ratio final par état.
     */
    const cardRatiosByCondition = {};

    CONDITIONS.forEach(condition => {

        cardRatiosByCondition[
            condition
        ] = [];

    });


    cardGroups.forEach(
        dateGroups => {

            const ratiosByDate = {};

            CONDITIONS.forEach(condition => {

                ratiosByDate[
                    condition
                ] = [];

            });


            dateGroups.forEach(
                groupRows => {

                    const observedMap =
                        latestObservedByCondition(
                            groupRows
                        );


                    const ratios =
                        estimateRatiosFromCardObservations(
                            observedMap
                        );


                    CONDITIONS.forEach(
                        condition => {

                            if (
                                condition ===
                                "NM"
                            ) {
                                return;
                            }


                            const ratio =
                                number(
                                    ratios[
                                        condition
                                    ]
                                );


                            if (ratio > 0) {

                                ratiosByDate[
                                    condition
                                ].push(
                                    ratio
                                );

                            }

                        }
                    );

                }
            );


            /*
             * Une carte = une contribution,
             * quelle que soit la quantité
             * de jours observés.
             */
            CONDITIONS.forEach(
                condition => {

                    if (
                        condition === "NM"
                    ) {
                        return;
                    }


                    const cardRatio =
                        median(
                            ratiosByDate[
                                condition
                            ]
                        );


                    if (cardRatio > 0) {

                        cardRatiosByCondition[
                            condition
                        ].push(
                            cardRatio
                        );

                    }

                }
            );

        }
    );


    const result = {
        NM: 1
    };


    CONDITIONS.forEach(
        condition => {

            if (
                condition === "NM"
            ) {
                return;
            }


            result[condition] =
                median(
                    cardRatiosByCondition[
                        condition
                    ]
                ) ||
                DEFAULT_GLOBAL_RATIOS[
                    condition
                ];

        }
    );


    return result;

}

function estimateMeanPriceFromMin(condition, observedMin) {
    const upliftByCondition = {
        NM: 1.12,
        EX: 1.18,
        GD: 1.22,
        LP: 1.25,
        PL: 1.30,
        PO: 1.35
    };

    return number(observedMin) * (upliftByCondition[condition] || 1.20);
}

function getLearnedConditionRatios(card) {
    const model = getPricingModel(card);

    if (!model) {
        return null;
    }

    let ratioField = null;

    if (model.modelType === "standard_market_anchor") {
        ratioField = "ratioToMarketAnchor";
    } else if (model.modelType === "edition_ratio") {
        ratioField = "ratioToReferenceMarketAnchor";
    } else {
        return null;
    }

    const nmRatio = number(
        model.byCondition?.NM?.[ratioField]
    );

    if (!nmRatio) {
        return null;
    }

    const learnedRatios = {
        NM: 1
    };

    CONDITIONS.forEach(condition => {
        if (condition === "NM") return;

        const conditionRatio = number(
            model.byCondition?.[condition]?.[ratioField]
        );

        if (conditionRatio > 0) {

    const rawRelativeRatio =
        conditionRatio /
        nmRatio;

    const upliftByCondition = {
        NM: 1.12,
        EX: 1.18,
        GD: 1.22,
        LP: 1.25,
        PL: 1.30,
        PO: 1.35
    };

    const upliftAdjustment =
        upliftByCondition[condition] /
        upliftByCondition.NM;

    learnedRatios[condition] =
        Math.min(
            1,
            Math.max(
                0.15,
                rawRelativeRatio *
                upliftAdjustment
            )
        );

} else {

    learnedRatios[condition] =
        null;
}
    });

    return learnedRatios;
}

function getLearnedNmMarketRatio(card) {

    const model = getPricingModel(card);

    if (!model) {
        return null;
    }

    let ratio = 0;

    if (
        model.modelType ===
        "standard_market_anchor"
    ) {
        ratio = number(
            model.byCondition?.NM
                ?.ratioToMarketAnchor
        );
    } else if (
        model.modelType ===
        "edition_ratio"
    ) {
        ratio = number(
            model.byCondition?.NM
                ?.ratioToReferenceMarketAnchor
        );
    }

    if (ratio <= 0) {
        return null;
    }

    /*
     * Le trainer travaille avec les minima observés.
     * Pour le niveau NM final, on transforme ce minimum
     * en niveau de marché estimé.
     */
    return ratio * 1.12;
}


function estimateNmMarketRatio(rows = []) {

    const byCard =
        new Map();

    rows.forEach(row => {

        if (
            normalize(row.condition) !==
            "nm"
        ) {
            return;
        }

        const observed =
            number(
                row.observedMinPrice
            );

        if (observed <= 0) {
            return;
        }

        let rawRatio =
            number(
                row.ratios
                    ?.vsTrendPrice
            );

        if (rawRatio <= 0) {

            const trend =
                number(
                    row.marketSnapshot
                        ?.trendPrice
                );

            if (trend > 0) {
                rawRatio =
                    observed / trend;
            }
        }

        if (rawRatio <= 0) {
            return;
        }

        const key = [
            normalize(row.nomCarte),
            normalize(row.edition),
            normalize(row.langue)
        ].join("|");

        if (!byCard.has(key)) {
            byCard.set(
                key,
                []
            );
        }

        /*
         * Passage du minimum NM vers le niveau
         * de marché NM estimé.
         */
        byCard.get(key).push(
            rawRatio * 1.12
        );
    });

    const cardRatios = [];

    byCard.forEach(values => {

        const ratio =
            median(values);

        if (ratio > 0) {
            cardRatios.push(ratio);
        }
    });

    return median(cardRatios);
}



function estimateCardByGrade(card, options = {}) {
    const allObservations = options.observations || readJson(marketObservationsPath, []);
    const anchorPrice = number(
        options.anchorPrice ||
        card.trendPrice ||
        card.priceEur ||
        card.estimatedPrice ||
        0
    );


    const rows = allObservations.filter(row => sameCard(card, row));
    const dayCount = observationDaysCount(rows);
    const byCondition = conditionMapFromObservations(rows);

    /*
 * Minima réels conservés pour l'historique et l'affichage.
 */
const observedMinByCondition = {};

CONDITIONS.forEach(condition => {
    observedMinByCondition[condition] =
        percentile(byCondition[condition], 25) ||
        null;
});

const lastObservedMinByCondition =
    latestObservedByCondition(rows);

/*
 * Version fiabilisée utilisée uniquement par le modèle.
 */
const {
    reliableByCondition,
    reliabilityByCondition
} = buildReliableObservedPrices(
    rows,
    anchorPrice
);

const learnedRatios =
    getLearnedConditionRatios(card);

const reliableCardRatios =
    estimateRatiosFromCardObservations(
        reliableByCondition
    );

const cardRatios = {};

CONDITIONS.forEach(condition => {

    if (condition === "NM") {
        cardRatios.NM = 1;
        return;
    }

    /*
     * Le ratio propre à la carte représente sa structure
     * de décote observée NM -> condition.
     *
     * Sa FORCE n'est plus décidée ici.
     * Elle sera déterminée dynamiquement par
     * cardEvidenceByCondition dans le moteur bayésien.
     */
    cardRatios[condition] =
        learnedRatios?.[condition] ??
        null;
});

const valuePeerGroups =
    buildValuePeerGroups(
        card,
        allObservations,
        anchorPrice
    );



const valuePeerRatios =
    estimateGroupRatios(
        valuePeerGroups.valueRows
    );

const sameEditionValueRatios =
    estimateGroupRatios(
        valuePeerGroups.sameEditionRows
    );

const sameLanguageValueRatios =
    estimateGroupRatios(
        valuePeerGroups.sameLanguageRows
    );

/*
 * Anciennes sources conservées temporairement.
 *
 * Elles sont encore nécessaires au buildHierarchicalRatios()
 * actuel. Elles seront supprimées lorsque le moteur bayésien
 * acceptera les nouveaux groupes de valeur comparable.
 */
const editionRatios =
    estimateEditionRatios(
        card,
        allObservations,
        anchorPrice
    );

const languageRatios =
    estimateLanguageRatios(
        card,
        allObservations
    );

const groupObservationCounts =
    countGroupObservationRows(
        card,
        allObservations,
        anchorPrice
    );

const reliableNmFloor =
    number(
        reliableByCondition?.NM
    );


let observedNmAnchor = 0;


if (reliableNmFloor > 0) {

    /*
     * Le minimum NM est un plancher,
     * pas le prix moyen.
     */
    const estimatedNmMarketLevel =
        estimateMeanPriceFromMin(
            "NM",
            reliableNmFloor
        );


    /*
     * Plus on possède de jours,
     * plus on autorise le minimum NM
     * transformé à relever l'ancre.
     *
     * 2 jours -> 33 %
     * 5 jours -> 56 %
     * 10 jours -> 71 %
     */
    const nmObservationStrength =
        dayCount /
        (
            dayCount + 4
        );


    observedNmAnchor =
        reliableNmFloor *
            (
                1 -
                nmObservationStrength
            ) +
        estimatedNmMarketLevel *
            nmObservationStrength;

}


/*
 * L'évolution quotidienne doit toujours être pilotée
 * par le marché Cardmarket lorsqu'il est disponible.
 *
 * Les observations par état servent à calibrer
 * les ratios et niveaux par condition, mais ne doivent
 * jamais figer l'évolution de l'ancre marché.
 */


    const cardEvidenceByCondition =
    countDirectCardEvidenceByCondition(
        rows
    );

const sameEditionValueEvidenceByCondition =
    countDistinctCardsByCondition(
        valuePeerGroups.sameEditionRows
    );

const sameLanguageValueEvidenceByCondition =
    countDistinctCardsByCondition(
        valuePeerGroups.sameLanguageRows
    );

const valuePeerEvidenceByCondition =
    countDistinctCardsByCondition(
        valuePeerGroups.valueRows
    );

const globalEvidenceByCondition =
    countDistinctCardsByCondition(
        allObservations
    );

    const pricingModel =
    getPricingModel(card);

const trainedNmMarketRatio =
    getLearnedNmMarketRatio(card);

const directObservedNmMarketRatio =
    (
        reliableNmFloor > 0 &&
        anchorPrice > 0
    )
        ? (
            estimateMeanPriceFromMin(
                "NM",
                reliableNmFloor
            ) /
            anchorPrice
        )
        : null;

const learnedNmMarketRatio =
    trainedNmMarketRatio > 0
        ? trainedNmMarketRatio
        : directObservedNmMarketRatio;

let nmLevelRatio = 1;
let nmLevelWeights = {
    card: 0,
    sameEditionValue: 0,
    sameLanguageValue: 0,
    valuePeer: 0,
    global: 1
};


/*
 * MODELE STANDARD
 *
 * Le niveau NM par rapport au Trend est lui aussi
 * régularisé par le Bayesian.
 */


  /*
 * BAYESIAN DU NIVEAU ABSOLU
 *
 * Le niveau NM d'une impression ne doit être appris
 * qu'à partir des observations propres à cette impression.
 *
 * Les autres cartes restent utiles pour apprendre
 * NM -> EX -> GD -> LP -> PL -> PO,
 * mais jamais pour déplacer le niveau absolu.
 */

const directNmEvidence =
    Number(
        cardEvidenceByCondition?.NM || 0
    );

const cardStrength =
    directNmEvidence > 0
        ? directNmEvidence /
          (directNmEvidence + 3)
        : 0;

const isEditionRatio =
    pricingModel?.modelType === "edition_ratio";


/*
 * NIVEAU NM ABSOLU
 *
 * STANDARD
 * --------
 * Trend = niveau naturel du printing.
 * Les observations propres à la carte peuvent déplacer
 * ce niveau, mais sont régularisées vers 1.
 *
 * EDITION_RATIO / FWB
 * -------------------
 * L'ancre est une AUTRE impression (ex. Revised EN).
 *
 * Le ratio FWB/Revised est précisément l'information
 * que nous cherchons à apprendre.
 *
 * Le ramener vers 1 reviendrait à supposer :
 *      FWB = Revised
 *
 * ce qui est faux et écrase notamment Serendib Efreet.
 *
 * Un ratio NM FWB n'est donc utilisé que s'il existe
 * une observation NM propre à cette impression.
 * Dans ce cas, il est appliqué tel quel.
 *
 * En absence de NM propre :
 *      ratio neutre = 1
 *
 * On n'invente PAS un niveau NM à partir de EX/GD
 * avec des ratios globaux.
 */

if (
    isEditionRatio &&
    learnedNmMarketRatio > 0 &&
    directNmEvidence > 0
) {

    /*
     * Pour une edition_ratio, une vraie mesure historique
     * FWB/reference est préférable au bootstrap.
     *
     * Mais une seule mesure historique ne doit pas déplacer
     * immédiatement 100 % du niveau du printing.
     *
     * historicalRatioCount :
     *   1 -> 50 %
     *   2 -> 67 %
     *   3 -> 75 %
     *   5 -> 83 %
     *
     * Tant qu'aucun historique réel n'existe (count = 0),
     * on conserve le ratio legacy tel quel afin de ne pas
     * déstabiliser les FWB déjà calibrées.
     */

    const historicalNmEvidence =
        Number(
            pricingModel
                ?.byCondition
                ?.NM
                ?.historicalRatioCount || 0
        );

    if (historicalNmEvidence > 0) {

        const historicalStrength =
            historicalNmEvidence /
            (
                historicalNmEvidence + 1
            );

        nmLevelRatio =
            1 +
            (
                learnedNmMarketRatio - 1
            ) *
            historicalStrength;

        nmLevelWeights = {
            card: historicalStrength,
            sameEditionValue: 0,
            sameLanguageValue: 0,
            valuePeer: 0,
            global: 1 - historicalStrength
        };

    } else {

        /*
         * Ancien ratio déjà calibré :
         * on le conserve jusqu'à ce que de vraies
         * observations historiques soient disponibles.
         */
        nmLevelRatio =
            learnedNmMarketRatio;

        nmLevelWeights = {
            card: 1,
            sameEditionValue: 0,
            sameLanguageValue: 0,
            valuePeer: 0,
            global: 0
        };
    }

} else if (
    !isEditionRatio &&
    learnedNmMarketRatio > 0 &&
    directNmEvidence > 0
) {

    nmLevelRatio =
        1 +
        (
            learnedNmMarketRatio - 1
        ) *
        cardStrength;

    nmLevelWeights = {
        card: cardStrength,
        sameEditionValue: 0,
        sameLanguageValue: 0,
        valuePeer: 0,
        global: 1 - cardStrength
    };

} else {

    nmLevelRatio = 1;

    nmLevelWeights = {
        card: 0,
        sameEditionValue: 0,
        sameLanguageValue: 0,
        valuePeer: 0,
        global: 1
    };
}

const conditionAnchor =
    anchorPrice > 0
        ? anchorPrice *
          nmLevelRatio
        : (
            observedNmAnchor ||
            estimateAnchorFromObservations(
                observedMinByCondition
            )
        );

const {
    ratios: monotonicRatios,
    weightsByCondition
} = buildHierarchicalRatios({
    cardRatios,

    sameEditionValueRatios,
    sameLanguageValueRatios,
    valuePeerRatios,

    evidence: {
        cardEvidenceByCondition,
        sameEditionValueEvidenceByCondition,
        sameLanguageValueEvidenceByCondition,
        valuePeerEvidenceByCondition,
        globalEvidenceByCondition
    }
});

/*
 * Pour compatibilité avec le reste du modèle et
 * l'affichage actuel, on expose comme poids principaux
 * ceux correspondant à l'état réel de la carte.
 */
const cardCondition =
    String(card.etat || "NM")
        .toUpperCase();

const weights =
    weightsByCondition?.[cardCondition] ||
    weightsByCondition?.NM || {
        card: 0,
        sameEditionValue: 0,
        sameLanguageValue: 0,
        valuePeer: 0,
        global: 1
    };


/*
 * L'ancre reçue ici représente toujours le niveau NM
 * de la bonne impression.
 *
 * Le moteur bayésien est seul responsable de la
 * transformation NM -> EX -> GD -> LP -> PL -> PO.
 *
 * On ne doit jamais utiliser ici un prix déjà ajusté
 * pour l'état réellement possédé, sinon le Bayesian
 * serait court-circuité ou la décote serait appliquée
 * deux fois.
 */


const estimatedByCondition = {};
const ratioByCondition = {};

CONDITIONS.forEach(condition => {
    const ratio = monotonicRatios[condition];

        ratioByCondition[condition] = round(ratio, 4);

        const ratioEstimate = conditionAnchor > 0
    ? conditionAnchor * ratio
    : 0;

    /*
 * Les observations ont déjà influencé :
 *
 * 1. le niveau NM bayésien ;
 * 2. les ratios de condition bayésiens.
 *
 * Les réinjecter directement ici compterait
 * deux fois la même information.
 */
const finalEstimate =
    ratioEstimate;

estimatedByCondition[condition] =
    finalEstimate > 0
        ? round(finalEstimate)
        : null;
});

/*
 * Sécurité finale :
 * un état inférieur ne peut jamais être estimé
 * plus cher qu'un état supérieur.
 *
 * NM >= EX >= GD >= LP >= PL >= PO
 */
for (let i = 1; i < CONDITIONS.length; i++) {

    const betterCondition =
        CONDITIONS[i - 1];

    const currentCondition =
        CONDITIONS[i];

    const betterPrice =
        Number(
            estimatedByCondition[
                betterCondition
            ] || 0
        );

    const currentPrice =
        Number(
            estimatedByCondition[
                currentCondition
            ] || 0
        );

    if (
        betterPrice > 0 &&
        currentPrice > betterPrice
    ) {
        estimatedByCondition[
            currentCondition
        ] = betterPrice;
    }
}

const buyTargetByCondition = {
        NM: estimatedByCondition.NM
            ? round(estimatedByCondition.NM * DEFAULT_BUY_DISCOUNTS.NM)
            : null,
        EX: estimatedByCondition.EX
            ? round(estimatedByCondition.EX * DEFAULT_BUY_DISCOUNTS.EX)
            : null
    };

    const confidence = calculateBayesianConfidence({
    hasAnchor:
    conditionAnchor > 0,
    cardObservationDays: dayCount,
    cardObservationRows: rows.length,
    editionObservationRows:
    groupObservationCounts.edition,

languageObservationRows:
    groupObservationCounts.language,

globalObservationRows:
    groupObservationCounts.global,
    usesExternalReference: Boolean(card.usesExternalReference),
    referenceFound: card.referenceFound !== false
});

    const sourceParts = [];

    if (anchorPrice > 0) {
    sourceParts.push("anchor");
}

if (dayCount > 0) {
    sourceParts.push(`${dayCount} observation day(s)`);
}

if (learnedRatios) {
    sourceParts.push("trained card ratios");
} else {
    sourceParts.push("global/edition ratios");
}

    return {
        anchorPrice:
    anchorPrice > 0
        ? round(anchorPrice)
        : null,

nmAnchorPrice:
    conditionAnchor > 0
        ? round(conditionAnchor)
        : null,

nmLevelRatio:
    round(
        nmLevelRatio,
        4
    ),

nmBayesianWeights: {
    card:
        round(
            nmLevelWeights.card,
            4
        ),

    sameEditionValue:
        round(
            nmLevelWeights
                .sameEditionValue,
            4
        ),

    sameLanguageValue:
        round(
            nmLevelWeights
                .sameLanguageValue,
            4
        ),

    valuePeer:
        round(
            nmLevelWeights.valuePeer,
            4
        ),

    global:
        round(
            nmLevelWeights.global,
            4
        )
},
        estimatedByCondition,
        buyTargetByCondition,
        ratioByCondition,
        bayesianWeights: {
    card:
        round(weights.card, 4),

    sameEditionValue:
        round(
            weights.sameEditionValue,
            4
        ),

    sameLanguageValue:
        round(
            weights.sameLanguageValue,
            4
        ),

    valuePeer:
        round(
            weights.valuePeer,
            4
        ),

    global:
        round(weights.global, 4)
},
        lastObservedMinByCondition,
        observedMinByCondition,
        reliableObservedByCondition:
    reliableByCondition,

observationReliabilityByCondition:
    reliabilityByCondition,

averageObservationReliability:
    averageReliability(
        reliabilityByCondition
    ),
        observationDaysCount: dayCount,
        observationRowsCount: rows.length,
        confidence: round(confidence, 0),
        source: sourceParts.join(" + ")
    };
}

module.exports = {
    CONDITIONS,
    estimateCardByGrade
};