"use strict";
function getMarketTrend(
    market,
    days
) {

    const horizon =
        market?.horizons?.[`${days}d`];

    if (
        horizon?.available !== true
    ) {
        return null;
    }


    if(horizon.trendPct===null||horizon.trendPct===undefined||horizon.trendPct==="")return null;
    const value = Number(horizon.trendPct);


    return Number.isFinite(value)
        ? value
        : null;
}


function getExternalRadarAssessment(
    marketRadar
) {

    // Alerte US 1J : indépendante du Trend Cardmarket et des horizons 14-90j.
    const oneDay = marketRadar?.tcgOneDay;
    if (oneDay?.eligible === true && Number(oneDay.currentEur) >= 5 && Number(oneDay.changePct) >= 15) {
        const pct = Number(oneDay.changePct);
        return {
            eligible: true,
            score: pct >= 50 ? 100 : pct >= 30 ? 95 : 85,
            type: oneDay.signal || "🚀 Hausse TCGplayer 1J",
            signal: oneDay.signal || "🚀 Hausse TCGplayer 1J",
            momentum: "Variation quotidienne US",
            tcgOneDayPct: pct,
            tcgOneDayDate: oneDay.date,
            tcgOneDayPriceEur: Number(oneDay.currentEur),
            cardmarketTrend: marketRadar?.cardmarket?.cardmarketTrend ?? null,
            tcg14: getMarketTrend(marketRadar?.tcg, 14),
            tcg30: getMarketTrend(marketRadar?.tcg, 30),
            tcg60: getMarketTrend(marketRadar?.tcg, 60),
            tcg90: getMarketTrend(marketRadar?.tcg, 90),
            cm14: getMarketTrend(marketRadar?.cardmarket, 14),
            cm30: getMarketTrend(marketRadar?.cardmarket, 30),
            cm60: getMarketTrend(marketRadar?.cardmarket, 60),
            cm90: getMarketTrend(marketRadar?.cardmarket, 90)
        };
    }

    const tcg =
        marketRadar?.tcg || {};

    const cardmarket =
        marketRadar?.cardmarket || {};


    const cardmarketTrend =
        Number(
            cardmarket.cardmarketTrend
        );


    if (
        !Number.isFinite(
            cardmarketTrend
        ) ||
        cardmarketTrend <= 5
    ) {

        return {
            eligible: false,
            score: 0,
            type: null
        };
    }


    const values = {

        tcg14:
            getMarketTrend(
                tcg,
                14
            ),

        tcg30:
            getMarketTrend(
                tcg,
                30
            ),

        tcg60:
            getMarketTrend(
                tcg,
                60
            ),

        tcg90:
            getMarketTrend(
                tcg,
                90
            ),

        cm14:
            getMarketTrend(
                cardmarket,
                14
            ),

        cm30:
            getMarketTrend(
                cardmarket,
                30
            ),

        cm60:
            getMarketTrend(
                cardmarket,
                60
            ),

        cm90:
            getMarketTrend(
                cardmarket,
                90
            )

    };


    const positive =
        value =>
            Number.isFinite(
                Number(value)
            ) &&
            Number(value) > 0;


    const nonNegative =
        value =>
            value!==null&&value!==undefined&&value!==""&&Number.isFinite(
                Number(value)
            ) &&
            Number(value) >= 0;


    const signal =
        marketRadar?.finalSignal ||
        "— Neutre";


    const momentum =
        marketRadar?.momentumSignal ||
        "—";


    const persistenceCount =
        [
            values.tcg30,
            values.tcg60,
            values.tcg90,
            values.cm30,
            values.cm60,
            values.cm90
        ].filter(
            positive
        ).length;


    const tcgPersistent =
        [
            values.tcg30,
            values.tcg60,
            values.tcg90
        ].filter(
            positive
        ).length;


    const cmPersistent =
        [
            values.cm30,
            values.cm60,
            values.cm90
        ].filter(
            positive
        ).length;


    const cross30 =
        positive(values.tcg30) &&
        positive(values.cm30);


    const cross60 =
        positive(values.tcg60) &&
        positive(values.cm60);


    const cross90 =
        positive(values.tcg90) &&
        positive(values.cm90);


    const persistentTrend =
        signal ===
            "🔥 Hausse confirmée" &&
        persistenceCount >= 4 &&
        tcgPersistent >= 1 &&
        cmPersistent >= 1;


    const confirmedMomentum =
        momentum ===
            "🚀 Rupture confirmée" ||
        momentum ===
            "⚡ Accélération confirmée";


    const usBreakoutConfirmed =
        momentum ===
            "🚀 Rupture US" &&
        (
            positive(values.cm14) ||
            positive(values.cm30)
        );


    const euBreakoutConfirmed =
        momentum ===
            "🚀 Rupture EU" &&
        (
            positive(values.tcg14) ||
            positive(values.tcg30)
        );


    const accelerationWithTrend =
        (
            momentum ===
                "⚡ Accélération US" ||
            momentum ===
                "⚡ Accélération EU"
        ) &&
        signal ===
            "🔥 Hausse confirmée" &&
        (
            cross30 ||
            (
                positive(values.tcg14) &&
                positive(values.cm14)
            )
        );


    const momentumAlert =
        confirmedMomentum ||
        usBreakoutConfirmed ||
        euBreakoutConfirmed ||
        accelerationWithTrend;


    const strongTcgTrend =
        signal ===
            "🇺🇸 Hausse TCG" &&
        positive(values.tcg30) &&
        positive(values.tcg60) &&
        Number(values.tcg30) >= 2 &&
        (
            nonNegative(values.cm30) ||
            nonNegative(values.cm60)
        );


    const strongCardmarketTrend =
        signal ===
            "🇪🇺 Hausse Cardmarket" &&
        positive(values.cm30) &&
        positive(values.cm60) &&
        Number(values.cm30) >= 2 &&
        (
            nonNegative(values.tcg30) ||
            nonNegative(values.tcg60)
        );


    const strongSingleMarketTrend =
        strongTcgTrend ||
        strongCardmarketTrend;


    let score = 0;


    if (
        signal ===
        "🔥 Hausse confirmée"
    ) {
        score += 30;
    }


    if (
        signal === "🇺🇸 Hausse TCG" ||
        signal === "🇪🇺 Hausse Cardmarket"
    ) {
        score += 16;
    }


    if (
        momentum ===
        "🚀 Rupture confirmée"
    ) {
        score += 25;
    }
    else if (
        momentum.includes("🚀")
    ) {
        score += 16;
    }


    if (
        momentum ===
        "⚡ Accélération confirmée"
    ) {
        score += 20;
    }
    else if (
        momentum.includes("⚡")
    ) {
        score += 10;
    }


    score +=
        persistenceCount * 3;


    if (cross30) {
        score += 10;
    }

    if (cross60) {
        score += 7;
    }

    if (cross90) {
        score += 5;
    }


    if (cardmarketTrend >= 20) {
        score += 3;
    }

    if (cardmarketTrend >= 50) {
        score += 3;
    }

    if (cardmarketTrend >= 100) {
        score += 2;
    }

    score =
    Math.min(
        100,
        score
    );


    const eligible =
        persistentTrend ||
        momentumAlert ||
        strongSingleMarketTrend;


    let type = null;


    if (persistentTrend) {
        type =
            "📈 Hausse persistante";
    }


    if (momentumAlert) {
        type =
            persistentTrend
                ? "🔥 Tendance + momentum"
                : "⚡ Momentum";
    }


    if (
        strongSingleMarketTrend &&
        !persistentTrend &&
        !momentumAlert
    ) {
        type =
            "🌍 Hausse marché";
    }


    return {
        eligible,
        score,
        type,

        cardmarketTrend,

        signal,
        momentum,

        ...values
    };
}


module.exports={getExternalRadarAssessment,getMarketTrend};
