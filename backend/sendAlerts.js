const nodemailer = require("nodemailer");
const fs = require("fs");
const path = require("path");
const {stockKey}=require("./marketStockStore");
const {purchaseRows,purchaseSection}=require("./analytics/radarPurchaseEmail");

const radarPath = path.join(
    __dirname,
    "..",
    "frontend",
    "data",
    "radar.json"
);
const alertsHistoryPath = path.join(__dirname, "..", "frontend", "data", "alerts-history.json");

const {
    SMTP_HOST,
    SMTP_PORT,
    SMTP_USER,
    SMTP_PASS,
    ALERT_EMAIL_TO
} = process.env;

function formatEuro(value) {
    return new Intl.NumberFormat("fr-FR", {
        style: "currency",
        currency: "EUR"
    }).format(Number(value) || 0);
}

function formatPercent(value) {
    const n = Number(value || 0);
    return `${n >= 0 ? "+" : ""}${n.toFixed(1)} %`;
}

function formatOptionalPercent(value) {

    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return "-";
    }

    const number =
        Number(value);

    if (!Number.isFinite(number)) {
        return "-";
    }

    return formatPercent(number);
}

function todayIsoDate() {
    return new Date().toISOString().slice(0, 10);
}

function loadJson(filePath, fallback) {
    if (!fs.existsSync(filePath)) return fallback;

    try {
        return JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch {
        return fallback;
    }
}

function saveJson(filePath, data) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

function alertKey(alert) {
    return [
        alert.date,
        alert.nomCarte,
        alert.edition || "",
        alert.version || "",
        alert.langue || ""
    ].join("|");
}

function saveAlertsHistory(alerts) {
    const previous = loadJson(alertsHistoryPath, []);
    const existingKeys = new Set(previous.map(alertKey));
    const today = todayIsoDate();

    const newRows = alerts.map(card => ({
        date: today,
        nomCarte: card.nomCarte,
        edition: card.edition || "",
        version: card.version || "",
        langue: card.langue || "",
        ownedLabel: card.ownedLabel || "Non",
        quantityOwned: Number(card.quantityOwned || 0),
        ownedStates: card.ownedStates || "-",
        nmPriceAtAlert: Number(card.nmPrice || card.trendPrice || 0),
        nmTargetPrice: Number(card.nmTargetPrice || 0),
        exTargetPrice: Number(card.exTargetPrice || 0),
        buyProbability: Number(card.buyProbability || 0),
        timingScore: Number(card.timingScore || 0),
        momentumQuality: Number(card.momentumQuality || 0),
        trendQuality: Number(card.trendQuality || 0),
        remainingPotential: Number(card.remainingPotential || 0),
        trendVs30: Number(card.trendVs30 || 0),
        avg1Vs7: Number(card.avg1Vs7 || 0),
        riskMultiplier: Number(card.riskMultiplier || 0),
        decision: card.decision || "",
        reasons: card.reasons || [],
        warnings: card.warnings || []
    }));

    const merged = [...previous];

    newRows.forEach(row => {
        if (!existingKeys.has(alertKey(row))) {
            merged.push(row);
            existingKeys.add(alertKey(row));
        }
    });

    saveJson(alertsHistoryPath, merged);
}

function escapeHtml(value) {
    return String(value || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function listHtml(items, icon) {
    if (!Array.isArray(items) || items.length === 0) {
        return "<li>Aucun élément notable.</li>";
    }

    return items
        .map(item => `<li>${icon} ${escapeHtml(item)}</li>`)
        .join("");
}

function getMomentumLabel(card) {
    const momentum = Number(card.momentumQuality || 0);
    const avg1Vs7 = Number(card.avg1Vs7 || 0);
    const trendVs30 = Number(card.trendVs30 || 0);

    if (momentum >= 80 || avg1Vs7 >= 8) return "Forte hausse";
    if (momentum >= 65 || avg1Vs7 >= 4) return "Hausse";
    if (momentum >= 50 || trendVs30 >= 0) return "À surveiller";

    return "Neutre";
}

const {getExternalRadarAssessment}=require("./analytics/radarMarketAssessment");

function getRadarAlerts(radarRows) {

    const grouped =
        new Map();


    for (
        const row of radarRows || []
    ) {

        const marketRadar =
            row.marketRadar || {};


        const assessment =
            getExternalRadarAssessment(
                marketRadar
            );


        if (!assessment.eligible) {
            continue;
        }


        const key =
            row.printingKey ||
            [
                row.nomCarte || "",
                row.edition || "",
                row.version || "",
                row.langue || ""
            ].join("|");


        if (!grouped.has(key)) {

            grouped.set(
                key,
                {
                    printingKey:
                        key,

                    nomCarte:
                        row.nomCarte,

                    edition:
                        row.edition,

                    version:
                        row.version ||
                        null,

                    langue:
                        row.langue,

                    owned:
                        Boolean(
                            row.owned
                        ),

                    nmPrice:
                        null,

                    exPrice:
                        null,

                    ...assessment
                }
            );
        }


        const card =
            grouped.get(key);


        if (
            row.condition === "NM"
        ) {

            card.nmPrice =
                Number(
                    row.latestPrice || 0
                ) || null;
        }


        if (
            row.condition === "EX"
        ) {

            card.exPrice =
                Number(
                    row.latestPrice || 0
                ) || null;
        }
    }


    const distinct=new Map();
    for(const card of grouped.values()){
        const key=stockKey(card), prev=distinct.get(key);
        if(!prev||card.score>prev.score||
           (card.score===prev.score&&Number(card.owned)>Number(prev.owned)))distinct.set(key,card);
    }
    return [...distinct.values()].sort((a,b)=>b.score-a.score).slice(0,20);
}

function buildRadarCardHtml(
    card,
    index
) {

    return `
        <div style="
            border:1px solid #ddd;
            border-radius:8px;
            padding:16px;
            margin-bottom:20px;
        ">

            <h2 style="margin-top:0;">
                ${index + 1}.
                ${escapeHtml(
                    card.nomCarte
                )}
            </h2>

            <p>
                <strong>
                    ${escapeHtml(
                        card.edition || "-"
                    )}
                </strong>

                ${card.version
                    ? " • " +
                        escapeHtml(
                            card.version
                        )
                    : ""}

                • ${escapeHtml(
                    card.langue || "-"
                )}
            </p>


            <h3>🚨 Alerte Radar</h3>

            <p>
                <strong>Priorité :</strong>
                ${card.score} / 100<br>

                <strong>Type :</strong>
                ${escapeHtml(
                    card.type || "-"
                )}<br>

                <strong>Tendance :</strong>
                ${escapeHtml(
                    card.signal || "-"
                )}<br>

                <strong>Momentum :</strong>
                ${escapeHtml(
                    card.momentum || "-"
                )}
            </p>


            <h3>🇪🇺 Cardmarket</h3>

            <p>
                <strong>Trend :</strong>
                ${card.cardmarketTrend!=null&&Number(card.cardmarketTrend)>0?formatEuro(card.cardmarketTrend):"—"}<br>

                <strong>14j :</strong>
                ${formatOptionalPercent(
                    card.cm14
                )}<br>

                <strong>30j :</strong>
                ${formatOptionalPercent(
                    card.cm30
                )}<br>

                <strong>60j :</strong>
                ${formatOptionalPercent(
                    card.cm60
                )}<br>

                <strong>90j :</strong>
                ${formatOptionalPercent(
                    card.cm90
                )}
            </p>


            <h3>🇺🇸 TCGplayer</h3>

            <p>
                ${card.tcgOneDayPct != null ? `<strong>1J :</strong> ${formatPercent(card.tcgOneDayPct)} (${escapeHtml(card.tcgOneDayDate || "")})<br>` : ""}
                <strong>14j :</strong>
                ${formatOptionalPercent(
                    card.tcg14
                )}<br>

                <strong>30j :</strong>
                ${formatOptionalPercent(
                    card.tcg30
                )}<br>

                <strong>60j :</strong>
                ${formatOptionalPercent(
                    card.tcg60
                )}<br>

                <strong>90j :</strong>
                ${formatOptionalPercent(
                    card.tcg90
                )}
            </p>


            <h3>💶 Estimation modèle</h3>

            <p>
                <strong>NM :</strong>
                ${
                    card.nmPrice
                        ? formatEuro(
                            card.nmPrice
                        )
                        : "-"
                }<br>

                <strong>EX :</strong>
                ${
                    card.exPrice
                        ? formatEuro(
                            card.exPrice
                        )
                        : "-"
                }
            </p>


            <p style="font-weight:bold;">
                🔎 Action :
                vérifier les annonces Cardmarket
            </p>

        </div>
    `;
}

async function main() {


const radarData =
    loadJson(
        radarPath,
        {}
    );

const radarRows =
    radarData.rows || [];

const radarAlerts =
    getRadarAlerts(
        radarRows
    );

const purchaseDate=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date());
const purchaseReport=loadJson(path.join(path.dirname(radarPath),"radar-purchase.json"),null);
const purchases=purchaseRows(purchaseReport,purchaseDate);
if (
    purchases===null && radarAlerts.length===0
) {
    console.log(
    "Aucune alerte Radar aujourd'hui, aucun email envoyé."
);

    return;
}



    if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !ALERT_EMAIL_TO) {
        throw new Error("Secrets SMTP manquants.");
    }

    const transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port: Number(SMTP_PORT),
        secure: Number(SMTP_PORT) === 465,
        auth: {
            user: SMTP_USER,
            pass: SMTP_PASS
        }
    });


const radarCardsHtml =
    radarAlerts
        .map(buildRadarCardHtml)
        .join("");


    const html = `
    <h1>📊 MTG Portfolio — Alertes quotidiennes</h1>
    ${purchaseSection(purchaseReport,purchaseDate)}

    ${
        purchases===null && radarAlerts.length
            ? `
                <h2>📡 Alertes de secours — hausses et momentum (pas des signaux d’achat)</h2>

                <p>
                    Le Radar a identifié
                    <strong>${radarAlerts.length}</strong>
                    carte(s) présentant un signal 1J US ou une hausse persistante.
                    Ces alertes ne constituent pas une validation statistique d’achat.
                </p>

                <p>
                    Les alertes TCGplayer 1J sont indépendantes des tendances
                    14 / 30 / 60 jours et ne nécessitent pas de confirmation Cardmarket.
                </p>

                ${radarCardsHtml}
            `
            : ""
    }



    <p>
        <a href="https://sokomano-ship-it.github.io/mtg-portfolio/">
            Ouvrir le portefeuille MTG
        </a>
    </p>
`;

    await transporter.sendMail({
        from: `"MTG Portfolio Alerts" <${SMTP_USER}>`,
        to: ALERT_EMAIL_TO,
        subject:
    `📡 ${purchases===null?radarAlerts.length+" alerte(s) de secours":purchases.length+" signal(s) à examiner"} · MTG`,
        html
    });

   console.log(
    `Email envoyé : ` +
    `${purchases===null?radarAlerts.length:purchases.length} signal(s) Radar.`
);
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});