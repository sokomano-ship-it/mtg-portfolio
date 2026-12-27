const fs = require("fs");
const path = require("path");
const https = require("https");
const zlib = require("zlib");
const db = require("./turso");
const {loadStocks,stockKey}=require("./marketStockStore");
const {stockSummaries,enrichStock,priorities}=require("./analytics/radarStock");
const {exactVariant,reconcile,safeEntry}=require("./analytics/radarIdentity");
const {backtest}=require("./analytics/radarBacktest");
const {buildCatchupReport,fetchFxHistory}=require("./analytics/radarCatchup");
const {attachPurchase,compactPurchase}=require("./analytics/radarPurchase");
const {buildStockValidation}=require("./analytics/stockValidation");
const { parser } = require("stream-json");
const { pick } = require("stream-json/filters/pick.js");
const { streamObject } = require("stream-json/streamers/stream-object.js");

const ROOT = path.join(__dirname, "..");
const RADAR_PATH = path.join(ROOT, "frontend", "data", "radar.json");
const HISTORY_PATH = path.join(
    ROOT,
    "frontend",
    "data",
    "external-market-history.json"
);
const REBUILD_ONLY =
    process.argv.includes(
        "--rebuild-only"
    );

const HORIZONS = [14, 30, 60, 90];

const WEIGHTS = {
    14: 0.35,
    30: 0.30,
    60: 0.20,
    90: 0.15
};

const CM_PRODUCTS =
    "https://downloads.s3.cardmarket.com/productCatalog/productList/products_singles_1.json";

const CM_PRICES =
    "https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_1.json";

const MTGJSON_SETLIST =
    "https://mtgjson.com/api/v5/SetList.json";

const MTGJSON_ALL =
    "https://mtgjson.com/api/v5/AllPrices.json.gz";

const MTGJSON_TODAY =
    "https://mtgjson.com/api/v5/AllPricesToday.json.gz";

const FX_URL =
    "https://api.frankfurter.dev/v2/rate/USD/EUR?providers=ECB";


/*
 * Le catalogue public Cardmarket ne contient
 * pas le nom de l'extension.
 *
 * Fallback uniquement lorsque MTGJSON ne
 * permet pas d'identifier l'impression.
 *
 * IMPORTANT :
 * on ne remplace jamais FWB par Revised.
 */
const CM_EXPANSION_FALLBACK = {
    "foreign white border": 73,
    "foreign white bordered": 73,
    "fwb": 73,

    "foreign black border": 57,
    "foreign black bordered": 57,
    "fbb": 57
};


const SET_ALIASES = {
    "revised": "3ED",
    "revised edition": "3ED",

    "unlimited": "2ED",
    "unlimited edition": "2ED",

    "arabian nights": "ARN",
    "antiquities": "ATQ",
    "legends": "LEG",
    "the dark": "DRK",
    "fallen empires": "FEM",
    "ice age": "ICE",
    "alliances": "ALL",
    "mirage": "MIR",
    "visions": "VIS",
    "weatherlight": "WTH",
    "tempest": "TMP",
    "stronghold": "STH",
    "exodus": "EXO",

    "urza's saga": "USG",
    "urzas saga": "USG",

    "urza's legacy": "ULG",
    "urza's destiny": "UDS",

    "foreign white border": "FWB",
    "foreign white bordered": "FWB",
    "fwb": "FWB",

    "foreign black border": "FBB",
    "foreign black bordered": "FBB",
    "fbb": "FBB"
};


function normalize(value) {

    return String(value || "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[’‘`]/g, "'")
        .replace(/[^a-z0-9']+/g, " ")
        .trim();
}

function splitCardVariant(name) {

    const value =
        String(name || "").trim();

    const match =
        value.match(
            /\s*\(V\.\s*(\d+)\)\s*$/i
        );

    return {
        baseName:
            match
                ? value
                    .slice(0, match.index)
                    .trim()
                : value,

        variant:
            match
                ? Number(match[1])
                : null
    };
}

function normalizeLanguage(value) {

    const normalized =
        normalize(value);

    const aliases = {
        en: "english",
        eng: "english",
        english: "english",

        fr: "french",
        fra: "french",
        fre: "french",
        french: "french",

        de: "german",
        ger: "german",
        deu: "german",
        german: "german",

        it: "italian",
        ita: "italian",
        italian: "italian",

        es: "spanish",
        spa: "spanish",
        spanish: "spanish"
    };

    return aliases[normalized] || normalized;
}


function keyOf(row) {

    return [
        row.nomCarte,
        row.edition,
        row.langue
    ]
        .map(normalize)
        .join("||");
}


function round(value, digits = 2) {

    return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value))
        ? Number(Number(value).toFixed(digits))
        : null;
}


function readJson(file, fallback) {

    try {
        return JSON.parse(
            fs.readFileSync(file, "utf8")
        );
    } catch {
        return fallback;
    }
}


function writeJson(file, value) {

    fs.mkdirSync(
        path.dirname(file),
        { recursive: true }
    );

    fs.writeFileSync(
        file,
        JSON.stringify(value, null, 2),
        "utf8"
    );
}

async function loadExternalHistoryFromTurso() {

    const history = {
        version: 1,
        cards: {},
        tcgBackfillCompleted: false,
        updatedAt: null,
        usdEur: null,
        cardmarketMetric: null,
        cardmarketTrendBackfillCompleted: false
    };


    const cardResult =
        await db.execute(`
            SELECT
                card_key,
                nom_carte,
                edition,
                langue,
                mapping_json,
                cardmarket_current_json
            FROM external_market_cards
            ORDER BY card_key
        `);


    for (const row of cardResult.rows) {

        history.cards[row.card_key] = {
            nomCarte:
                row.nom_carte,

            edition:
                row.edition,

            langue:
                row.langue,

            mapping:
                row.mapping_json
                    ? JSON.parse(
                        row.mapping_json
                    )
                    : null,

            cardmarketCurrent:
                row.cardmarket_current_json
                    ? JSON.parse(
                        row.cardmarket_current_json
                    )
                    : null,

            tcg: [],
            cardmarket: []
        };
    }


const HISTORY_PAGE_SIZE = 5000;

let historyOffset = 0;
let historyRowsLoaded = 0;

while (true) {

    const priceResult =
        await db.execute({
            sql: `
                SELECT
                    card_key,
                    source,
                    date,
                    price
                FROM external_market_history
                ORDER BY
                    card_key,
                    source,
                    date
                LIMIT ?
                OFFSET ?
            `,
            args: [
                HISTORY_PAGE_SIZE,
                historyOffset
            ]
        });


    const rows =
        priceResult.rows || [];


    if (!rows.length) {
        break;
    }


    for (const row of rows) {

        if (!history.cards[row.card_key]) {

            history.cards[row.card_key] = {
                nomCarte: null,
                edition: null,
                langue: null,
                mapping: null,
                cardmarketCurrent: null,
                tcg: [],
                cardmarket: []
            };
        }


        const point = {
            date: row.date,
            price: Number(row.price)
        };


        if (row.source === "tcg") {

            history.cards[
                row.card_key
            ].tcg.push(
                point
            );

        } else if (
            row.source === "cardmarket"
        ) {

            history.cards[
                row.card_key
            ].cardmarket.push(
                point
            );
        }
    }


    historyRowsLoaded +=
        rows.length;


    if (
        rows.length <
        HISTORY_PAGE_SIZE
    ) {
        break;
    }


    historyOffset +=
        rows.length;
}


console.log(
    `Historique externe Turso : ${historyRowsLoaded} points chargés`
);


    const metadataResult =
        await db.execute(`
            SELECT
                key,
                value
            FROM storage_metadata
            WHERE key LIKE 'external_market.%'
        `);


    const metadata =
        Object.fromEntries(
            metadataResult.rows.map(
                row => [
                    row.key,
                    row.value
                ]
            )
        );


    function parseMetadata(
        key,
        fallback
    ) {

        const raw =
            metadata[key];

        if (
            raw === undefined ||
            raw === null
        ) {
            return fallback;
        }

        try {
            return JSON.parse(raw);
        } catch {
            return raw;
        }
    }


    history.version =
        parseMetadata(
            "external_market.version",
            1
        );

    history.tcgBackfillCompleted =
        parseMetadata(
            "external_market.tcgBackfillCompleted",
            false
        );

    history.updatedAt =
        parseMetadata(
            "external_market.updatedAt",
            null
        );

    history.usdEur =
        parseMetadata(
            "external_market.usdEur",
            null
        );

    history.cardmarketMetric =
        parseMetadata(
            "external_market.cardmarketMetric",
            null
        );

    history.cardmarketTrendBackfillCompleted =
        parseMetadata(
            "external_market.cardmarketTrendBackfillCompleted",
            false
        );


    console.log(
        `Historique externe chargé depuis Turso : ${Object.keys(history.cards).length} cartes`
    );


    return history;
}


async function saveExternalHistoryToTurso(
    history
) {

    const DRY_RUN =
        process.argv.includes(
            "--dry-run"
        );


    /*
     * ==========================================================
     * ÉTAT ACTUEL DANS TURSO
     * ==========================================================
     *
     * On lit d'abord l'état distant afin de n'écrire que :
     *
     * - les nouvelles cartes
     * - les cartes réellement modifiées
     * - les nouveaux points historiques
     * - les points historiques dont le prix a réellement changé
     * - les metadata réellement modifiées
     *
     * Les points identiques ne génèrent plus aucun UPSERT.
     */


    const remoteCardsResult =
        await db.execute(`
            SELECT
                card_key,
                nom_carte,
                edition,
                langue,
                mapping_json,
                cardmarket_current_json
            FROM external_market_cards
        `);


    const remoteCards =
        new Map();

    for (
        const row of
        remoteCardsResult.rows || []
    ) {

        remoteCards.set(
            String(
                row.card_key
            ),
            {
                nomCarte:
                    row.nom_carte == null
                        ? null
                        : String(
                            row.nom_carte
                        ),

                edition:
                    row.edition == null
                        ? null
                        : String(
                            row.edition
                        ),

                langue:
                    row.langue == null
                        ? null
                        : String(
                            row.langue
                        ),

                mappingJson:
                    row.mapping_json == null
                        ? null
                        : String(
                            row.mapping_json
                        ),

                cardmarketCurrentJson:
                    row.cardmarket_current_json == null
                        ? null
                        : String(
                            row.cardmarket_current_json
                        )
            }
        );
    }


    const remotePrices =
    new Map();

const REMOTE_HISTORY_PAGE_SIZE = 5000;

let remoteHistoryOffset = 0;


while (true) {

    const remoteHistoryResult =
        await db.execute({
            sql: `
                SELECT
                    card_key,
                    source,
                    date,
                    price
                FROM external_market_history
                ORDER BY
                    card_key,
                    source,
                    date
                LIMIT ?
                OFFSET ?
            `,
            args: [
                REMOTE_HISTORY_PAGE_SIZE,
                remoteHistoryOffset
            ]
        });


    const rows =
        remoteHistoryResult.rows || [];


    if (!rows.length) {
        break;
    }


    for (const row of rows) {

        const key =
            [
                String(row.card_key),
                String(row.source),
                String(row.date)
            ].join("|");


        remotePrices.set(
            key,
            Number(row.price)
        );
    }


    if (
        rows.length <
        REMOTE_HISTORY_PAGE_SIZE
    ) {
        break;
    }


    remoteHistoryOffset +=
        rows.length;
}


    const remoteMetadataResult =
        await db.execute(`
            SELECT
                key,
                value
            FROM storage_metadata
            WHERE key LIKE 'external_market.%'
        `);


    const remoteMetadata =
        new Map();

    for (
        const row of
        remoteMetadataResult.rows || []
    ) {

        remoteMetadata.set(
            String(
                row.key
            ),
            row.value == null
                ? null
                : String(
                    row.value
                )
        );
    }


    /*
     * ==========================================================
     * CARTES
     * ==========================================================
     */


    const cardStatements = [];

    let cardsNew = 0;
    let cardsModified = 0;
    let cardsUnchanged = 0;


    for (
        const [cardKey, entry]
        of Object.entries(
            history.cards || {}
        )
    ) {

        const localCard = {

            nomCarte:
                entry.nomCarte ?? null,

            edition:
                entry.edition ?? null,

            langue:
                entry.langue ?? null,

            mappingJson:
                entry.mapping
                    ? JSON.stringify(
                        entry.mapping
                    )
                    : null,

            cardmarketCurrentJson:
                entry.cardmarketCurrent
                    ? JSON.stringify(
                        entry.cardmarketCurrent
                    )
                    : null
        };


        const remoteCard =
            remoteCards.get(
                cardKey
            );


        const same =
            remoteCard &&
            remoteCard.nomCarte ===
                localCard.nomCarte &&
            remoteCard.edition ===
                localCard.edition &&
            remoteCard.langue ===
                localCard.langue &&
            remoteCard.mappingJson ===
                localCard.mappingJson &&
            remoteCard.cardmarketCurrentJson ===
                localCard.cardmarketCurrentJson;


        if (same) {

            cardsUnchanged++;
            continue;
        }


        if (remoteCard) {
            cardsModified++;
        } else {
            cardsNew++;
        }


        cardStatements.push({
            sql: `
                INSERT INTO external_market_cards (
                    card_key,
                    nom_carte,
                    edition,
                    langue,
                    mapping_json,
                    cardmarket_current_json
                )
                VALUES (?, ?, ?, ?, ?, ?)

                ON CONFLICT(card_key)

                DO UPDATE SET
                    nom_carte =
                        excluded.nom_carte,
                    edition =
                        excluded.edition,
                    langue =
                        excluded.langue,
                    mapping_json =
                        excluded.mapping_json,
                    cardmarket_current_json =
                        excluded.cardmarket_current_json
            `,
            args: [
                cardKey,
                localCard.nomCarte,
                localCard.edition,
                localCard.langue,
                localCard.mappingJson,
                localCard.cardmarketCurrentJson
            ]
        });
    }


    /*
     * ==========================================================
     * HISTORIQUE DES PRIX
     * ==========================================================
     */


    const priceStatements = [];

    let pricesNew = 0;
    let pricesModified = 0;
    let pricesUnchanged = 0;


    function preparePricePoint(
        cardKey,
        source,
        point
    ) {

        if (
            !point?.date ||
            !Number.isFinite(
                Number(
                    point.price
                )
            )
        ) {
            return;
        }


        const date =
            String(
                point.date
            );

        const price =
            Number(
                point.price
            );


        const key =
            [
                cardKey,
                source,
                date
            ].join("|");


        const hasRemote =
            remotePrices.has(
                key
            );


        const remotePrice =
            remotePrices.get(
                key
            );


        if (
            hasRemote &&
            Number(remotePrice) ===
                price
        ) {

            pricesUnchanged++;
            return;
        }


        if (hasRemote) {
            pricesModified++;
        } else {
            pricesNew++;
        }


        priceStatements.push({
            sql: `
                INSERT INTO external_market_history (
                    card_key,
                    source,
                    date,
                    price
                )
                VALUES (?, ?, ?, ?)

                ON CONFLICT(
                    card_key,
                    source,
                    date
                )

                DO UPDATE SET
                    price =
                        excluded.price
            `,
            args: [
                cardKey,
                source,
                date,
                price
            ]
        });
    }


    for (
        const [cardKey, entry]
        of Object.entries(
            history.cards || {}
        )
    ) {

        for (
            const point
            of entry.tcg || []
        ) {

            preparePricePoint(
                cardKey,
                "tcg",
                point
            );
        }


        for (
            const point
            of entry.cardmarket || []
        ) {

            preparePricePoint(
                cardKey,
                "cardmarket",
                point
            );
        }
    }


    /*
     * ==========================================================
     * METADATA
     * ==========================================================
     */


    const metadata = {

        "external_market.version":
            history.version ?? 1,

        "external_market.tcgBackfillCompleted":
            history.tcgBackfillCompleted ??
            false,

        "external_market.updatedAt":
            history.updatedAt ?? null,

        "external_market.usdEur":
            history.usdEur ?? null,

        "external_market.cardmarketMetric":
            history.cardmarketMetric ?? null,

        "external_market.cardmarketTrendBackfillCompleted":
            history.cardmarketTrendBackfillCompleted ??
            false
    };


    const metadataStatements = [];

    let metadataModified = 0;
    let metadataUnchanged = 0;


    for (
        const [key, value]
        of Object.entries(
            metadata
        )
    ) {

        const serialized =
            value === null
                ? null
                : JSON.stringify(
                    value
                );


        const hasRemote =
            remoteMetadata.has(
                key
            );


        const remoteValue =
            hasRemote
                ? remoteMetadata.get(
                    key
                )
                : undefined;


        if (
            hasRemote &&
            remoteValue ===
                serialized
        ) {

            metadataUnchanged++;
            continue;
        }


        metadataModified++;


        metadataStatements.push({
            sql: `
                INSERT INTO storage_metadata (
                    key,
                    value,
                    updated_at
                )
                VALUES (
                    ?,
                    ?,
                    CURRENT_TIMESTAMP
                )

                ON CONFLICT(key)

                DO UPDATE SET
                    value =
                        excluded.value,
                    updated_at =
                        CURRENT_TIMESTAMP
            `,
            args: [
                key,
                serialized
            ]
        });
    }


    /*
     * ==========================================================
     * RÉSUMÉ
     * ==========================================================
     */


    console.log("");
    console.log(
        "Sauvegarde historique externe Turso :"
    );

    console.log(
        `Cartes : ` +
        `+${cardsNew} nouvelles | ` +
        `~${cardsModified} modifiées | ` +
        `=${cardsUnchanged} inchangées`
    );

    console.log(
        `Points : ` +
        `+${pricesNew} nouveaux | ` +
        `~${pricesModified} modifiés | ` +
        `=${pricesUnchanged} inchangés`
    );

    console.log(
        `Metadata : ` +
        `${metadataModified} modifiée(s) | ` +
        `${metadataUnchanged} inchangée(s)`
    );


    const allStatements = [
        ...cardStatements,
        ...priceStatements,
        ...metadataStatements
    ];


    console.log(
        `Écritures Turso prévues : ${allStatements.length}`
    );


    /*
     * ==========================================================
     * DRY RUN
     * ==========================================================
     */


    if (DRY_RUN) {

        console.log(
            "✅ DRY-RUN externe : aucune écriture Turso."
        );

        return;
    }


    /*
     * ==========================================================
     * ÉCRITURE
     * ==========================================================
     */


    const BATCH_SIZE = 100;


    for (
        let i = 0;
        i < allStatements.length;
        i += BATCH_SIZE
    ) {

        await db.batch(
            allStatements.slice(
                i,
                i + BATCH_SIZE
            ),
            "write"
        );
    }


    console.log(
        `Historique externe sauvegardé dans Turso : ` +
        `${cardStatements.length} carte(s) écrite(s), ` +
        `${priceStatements.length} point(s) écrit(s), ` +
        `${metadataStatements.length} metadata`
    );
}

function getBuffer(url) {

    return new Promise((resolve, reject) => {

        https.get(
            url,
            {
                headers: {
                    "User-Agent": "mtg-portfolio/1.0"
                }
            },
            response => {

                if (
                    response.statusCode >= 300 &&
                    response.statusCode < 400 &&
                    response.headers.location
                ) {

                    response.resume();

                    return getBuffer(
                        new URL(
                            response.headers.location,
                            url
                        ).href
                    ).then(resolve, reject);
                }

                if (response.statusCode !== 200) {

                    return reject(
                        new Error(
                            `HTTP ${response.statusCode}: ${url}`
                        )
                    );
                }

                const chunks = [];

                response.on(
                    "data",
                    chunk => chunks.push(chunk)
                );

                response.on(
                    "end",
                    () => resolve(
                        Buffer.concat(chunks)
                    )
                );
            }
        ).on("error", reject);
    });
}


async function getJson(url) {

    return JSON.parse(
        (
            await getBuffer(url)
        ).toString("utf8")
    );
}


function extractRows(object) {

    if (Array.isArray(object)) {
        return object;
    }

    for (
        const key of [
            "products",
            "prices",
            "priceGuide",
            "priceGuides",
            "data",
            "result",
            "results"
        ]
    ) {

        if (Array.isArray(object?.[key])) {
            return object[key];
        }
    }

    return [];
}


function setCodeFor(edition, setList) {

    const normalized =
        normalize(edition);

    if (SET_ALIASES[normalized]) {
        return SET_ALIASES[normalized];
    }

    const exact =
        setList.find(
            set =>
                normalize(set.name) === normalized ||
                normalize(set.code) === normalized
        );

    return exact?.code || null;
}


async function buildMappings(
    printings,
    products
) {

    const setList =
        (
            await getJson(
                MTGJSON_SETLIST
            )
        )?.data || [];

    const setCache =
        new Map();

    const byName =
        new Map();


    for (const product of products) {

        const name =
            normalize(product.name);

        if (!byName.has(name)) {
            byName.set(name, []);
        }

        byName
            .get(name)
            .push(product);
    }


    const mappings =
        new Map();


    for (const printing of printings) {

        const key =
            keyOf(printing);

        const code =
            setCodeFor(
                printing.edition,
                setList
            );

        let card = null;
        let variant = exactVariant(printing,[]);


        if (code) {

            if (!setCache.has(code)) {

                try {

                    const data =
                        await getJson(
                            `https://mtgjson.com/api/v5/${code}.json`
                        );

                    setCache.set(
                        code,
                        data?.data?.cards || []
                    );

                } catch {

                    setCache.set(
                        code,
                        []
                    );
                }
            }


            const printingVariant =
    splitCardVariant(
        printing.nomCarte
    );


const matches =
    setCache
        .get(code)
        .filter(
            candidate =>
                normalize(candidate.name) ===
                normalize(
                    printingVariant.baseName
                )
        );


            variant = exactVariant(printing,matches);
            const wantedLanguage =
    normalizeLanguage(
        printing.langue
    );


card =
    matches.find(
        candidate =>
            normalizeLanguage(
                candidate.language
            ) === wantedLanguage
    ) ||
    matches.find(
        candidate =>
            normalizeLanguage(
                candidate.language
            ) === "english"
    ) ||
    matches[0] ||
    null;

    const normalizedEdition =
    normalize(
        printing.edition
    );


const isForeignBorderSet =
    [
        "fbb",
        "foreign black border",
        "foreign black bordered",
        "fwb",
        "foreign white border",
        "foreign white bordered"
    ].includes(
        normalizedEdition
    );


if (
    isForeignBorderSet &&
    matches.length
) {

    /*
     * FBB/FWB :
     * on peut utiliser un produit TCGplayer
     * commun à l'impression seulement
     * lorsqu'il n'y a pas de variante explicite.
     *
     * Pour V.1 / V.2 / V.3, on préfère
     * ne pas attribuer un mauvais produit.
     */

    if (
        printingVariant.variant === null
    ) {

        card =
            matches.find(
                candidate =>
                    candidate?.identifiers
                        ?.tcgplayerProductId
            ) ||
            card;

    } else {

        card = null;
    }
}
        }


        if (variant) card=variant.card;
        let mcmId = variant ? variant.productId : (card?.identifiers?.mcmId || null);


        /*
         * FWB/FBB :
         *
         * si MTGJSON ne fournit pas la carte,
         * on recherche le produit Cardmarket
         * dans l'extension exacte.
         *
         * Aucun fallback vers Revised.
         */
        if (!mcmId && (!variant || CM_EXPANSION_FALLBACK[normalize(printing.edition)])) {

            const expansionId =
                CM_EXPANSION_FALLBACK[
                    normalize(printing.edition)
                ];


            if (expansionId) {

                const candidates =
                    (
                        byName.get(
                            normalize(
                                printing.nomCarte
                            )
                        ) || []
                    ).filter(
                        product =>
                            Number(
                                product.idExpansion
                            ) === expansionId
                    );


                if (candidates.length === 1) {

                    mcmId =
                        String(
                            candidates[0].idProduct
                        );
                    if(variant){variant.verified=true;variant.proof="exact-cm-catalogue";}

                }
            }
        }


        mappings.set(
            key,
            {
                mtgjsonUuid:
                    card?.uuid || null,

                cardmarketProductId:
                    mcmId
                        ? String(mcmId)
                        : null,

                tcgplayerProductId:
                    card?.identifiers
                        ?.tcgplayerProductId ||
                    null,

                radarIdentityVersion:2,
                ...(variant?{variantVerified:variant.verified,variantProof:variant.proof||null,collectorNumber:variant.collectorNumber||null}:{}),
                setCode:
                    code,
                mappingStatus:
    !card
        ? "no-mtgjson-card"
        : !card?.identifiers
            ?.tcgplayerProductId
            ? "no-tcgplayer-product"
            : "mapped"
            }
        );
    }


    return mappings;
}


async function selectedMtgjsonPrices(
    url,
    wanted
) {

    if (!wanted.size) {
        return new Map();
    }


    const compressed =
        await getBuffer(url);


    const input =
        require("stream")
            .Readable
            .from(compressed);


    const gunzip =
        zlib.createGunzip();

    const jsonParser =
        parser.asStream();

    const dataPicker =
        pick.asStream({
            filter: "data"
        });

    const objectStreamer =
        streamObject.asStream();


    input
        .pipe(gunzip)
        .pipe(jsonParser)
        .pipe(dataPicker)
        .pipe(objectStreamer);


    const result =
        new Map();


    await new Promise(
        (resolve, reject) => {

            objectStreamer.on(
                "data",
                ({ key, value }) => {

                    if (wanted.has(key)) {
                        result.set(
                            key,
                            value
                        );
                    }
                }
            );


            objectStreamer.on(
                "end",
                resolve
            );


            objectStreamer.on(
                "error",
                reject
            );


            gunzip.on(
                "error",
                reject
            );
        }
    );


    return result;
}

function cardmarketTrendSeries(object) {

    const source =
        object
            ?.paper
            ?.cardmarket
            ?.retail
            ?.normal;

    if (
        !source ||
        typeof source !== "object"
    ) {
        return [];
    }

    return Object
        .entries(source)
        .map(
            ([date, price]) => ({
                date,
                price: Number(price)
            })
        )
        .filter(
            row =>
                /^\d{4}-\d{2}-\d{2}$/
                    .test(row.date) &&
                Number.isFinite(row.price) &&
                row.price > 0
        )
        .sort(
            (a, b) =>
                a.date.localeCompare(b.date)
        );
}


function tcgSeries(object) {

    const source =
        object
            ?.paper
            ?.tcgplayer
            ?.retail
            ?.normal;


    if (
        !source ||
        typeof source !== "object"
    ) {
        return [];
    }


    return Object
        .entries(source)
        .map(
            ([date, price]) => ({
                date,
                price: Number(price)
            })
        )
        .filter(
            row =>
                /^\d{4}-\d{2}-\d{2}$/
                    .test(row.date) &&
                Number.isFinite(row.price) &&
                row.price > 0
        )
        .sort(
            (a, b) =>
                a.date.localeCompare(b.date)
        );
}


function mergeSeries(
    existing,
    incoming
) {

    const map =
        new Map(
            (existing || [])
                .map(
                    row => [
                        row.date,
                        row
                    ]
                )
        );


    for (const row of incoming || []) {

        map.set(
            row.date,
            row
        );
    }


    return [
        ...map.values()
    ]
        .sort(
            (a, b) =>
                a.date.localeCompare(b.date)
        )
        .slice(-100);
}


function regression(rows) {

    if (rows.length < 2) {
        return null;
    }


    const firstTimestamp =
        new Date(
            rows[0].date +
            "T12:00:00Z"
        ).getTime();


    const points =
        rows.map(
            row => ({
                x:
                    (
                        new Date(
                            row.date +
                            "T12:00:00Z"
                        ).getTime() -
                        firstTimestamp
                    ) /
                    86400000,

                y: row.price
            })
        );


    const count =
        points.length;


    const averageX =
        points.reduce(
            (sum, point) =>
                sum + point.x,
            0
        ) / count;


    const averageY =
        points.reduce(
            (sum, point) =>
                sum + point.y,
            0
        ) / count;


    let covariance = 0;
    let varianceX = 0;


    for (const point of points) {

        covariance +=
            (
                point.x -
                averageX
            ) *
            (
                point.y -
                averageY
            );


        varianceX +=
            (
                point.x -
                averageX
            ) ** 2;
    }


    if (!varianceX) {
        return null;
    }


    const slope =
        covariance /
        varianceX;


    const intercept =
        averageY -
        slope * averageX;


    let totalVariation = 0;
    let residualVariation = 0;


    for (const point of points) {

        const predicted =
            intercept +
            slope * point.x;


        totalVariation +=
            (
                point.y -
                averageY
            ) ** 2;


        residualVariation +=
            (
                point.y -
                predicted
            ) ** 2;
    }


    const rSquared =
        totalVariation < 1e-12
            ? 0
            : Math.max(
                0,
                Math.min(
                    1,
                    1 -
                    residualVariation /
                    totalVariation
                )
            );


    const start =
        intercept;


    const end =
        intercept +
        slope *
        points[
            points.length - 1
        ].x;


    return {
        trendPct:
            start > 0
                ? (
                    (
                        end -
                        start
                    ) /
                    start
                ) * 100
                : null,

        rSquared,

        slope
    };
}


function percentile(values, p) {

    const clean =
        values
            .filter(Number.isFinite)
            .sort((a, b) => a - b);

    if (!clean.length) {
        return null;
    }

    const index =
        Math.floor(
            (clean.length - 1) * p
        );

    return clean[index];
}


function accelerationMetrics(series) {

    if (
        !Array.isArray(series) ||
        series.length < 30
    ) {
        return {
            available: false
        };
    }


    const clean =
        series
            .filter(
                row =>
                    /^\d{4}-\d{2}-\d{2}$/
                        .test(row.date) &&
                    Number.isFinite(
                        Number(row.price)
                    ) &&
                    Number(row.price) > 0
            )
            .map(
                row => ({
                    date: row.date,
                    price: Number(row.price)
                })
            )
            .sort(
                (a, b) =>
                    a.date.localeCompare(b.date)
            );


    if (clean.length < 30) {
        return {
            available: false
        };
    }


    const DAY = 86400000;

    const latestTime =
        new Date(
            clean.at(-1).date +
            "T12:00:00Z"
        ).getTime();


    /*
     * Les trois horizons ne sont plus
     * en concurrence.
     *
     * 14j = mouvement ACTUEL
     * 21j = confirmation intermédiaire
     * 30j = tendance de fond
     */
    const windows = {};


    for (const days of [14, 21, 30]) {

        const start =
            latestTime -
            (days - 1) * DAY;


        const rows =
            clean.filter(row => {

                const time =
                    new Date(
                        row.date +
                        "T12:00:00Z"
                    ).getTime();

                return (
                    time >= start &&
                    time <= latestTime
                );
            });


        const minimumPoints =
            Math.max(
                8,
                Math.floor(days * 0.60)
            );


        if (
            rows.length < minimumPoints
        ) {

            windows[days] = {
                available: false,
                observations:
                    rows.length
            };

            continue;
        }


        const reg =
            regression(rows);


        if (!reg) {

            windows[days] = {
                available: false,
                observations:
                    rows.length
            };

            continue;
        }


        const average =
            rows.reduce(
                (sum, row) =>
                    sum + row.price,
                0
            ) /
            rows.length;


        const slopePctPerDay =
            average > 0
                ? (
                    reg.slope /
                    average
                ) * 100
                : null;


        windows[days] = {

            available: true,

            trendPct:
                round(
                    reg.trendPct,
                    2
                ),

            slopePctPerDay:
                round(
                    slopePctPerDay,
                    3
                ),

            rSquared:
                round(
                    reg.rSquared,
                    3
                ),

            observations:
                rows.length
        };
    }


    const h14 =
        windows[14];

    const h21 =
        windows[21];

    const h30 =
        windows[30];


    if (
        !h14?.available ||
        !h21?.available ||
        !h30?.available
    ) {

        return {
            available: false,
            windows
        };
    }


    /*
     * Accélération actuelle :
     *
     * on compare la pente 14j à une
     * référence constituée des tendances
     * plus longues.
     */
    const referenceSlope =
        (
            h21.slopePctPerDay +
            h30.slopePctPerDay
        ) / 2;


    const accelerationPctPerDay =
        h14.slopePctPerDay -
        referenceSlope;


    /*
     * Ratio de maintien :
     *
     * proche de 1 :
     * le mouvement 14j reste cohérent
     * avec le 21j.
     *
     * très inférieur à 1 :
     * essoufflement.
     */
    const continuationRatio =
        h21.trendPct > 0
            ? h14.trendPct /
                h21.trendPct
            : null;


    return {

        available: true,

        windows,

        trend14:
            h14.trendPct,

        trend21:
            h21.trendPct,

        trend30:
            h30.trendPct,

        slope14:
            h14.slopePctPerDay,

        slope21:
            h21.slopePctPerDay,

        slope30:
            h30.slopePctPerDay,

        accelerationPctPerDay:
            round(
                accelerationPctPerDay,
                3
            ),

        continuationRatio:
            continuationRatio === null
                ? null
                : round(
                    continuationRatio,
                    2
                ),

        rSquared14:
            h14.rSquared
    };
}


function classifyAcceleration(
    metrics,
    thresholds
) {

    if (
        !metrics?.available ||
        !thresholds
    ) {

        return {
            ...metrics,
            signal: "—",
            level: 0
        };
    }


    const {
        trend14,
        trend21,
        trend30,
        slope14,
        accelerationPctPerDay,
        continuationRatio,
        rSquared14
    } = metrics;


    /*
     * 🚀 RUPTURE
     *
     * - mouvement dans les ~3 % les
     *   plus forts du marché
     * - minimum absolu
     * - pente actuelle positive
     * - accélération réelle
     * - mouvement statistiquement
     *   suffisamment propre
     * - pas d'essoufflement récent
     */
    const breakout =
        trend14 >= thresholds.p97 &&
        trend14 >= thresholds.breakoutFloor &&
        slope14 > 0 &&
        accelerationPctPerDay >=
            thresholds.breakoutAcceleration &&
        rSquared14 >= 0.45 &&
        (
            continuationRatio === null ||
            continuationRatio >= 0.85
        );


    /*
     * ⚡ ACCÉLÉRATION
     *
     * P90 + accélération positive.
     */
    const accelerating =
        trend14 >= thresholds.p90 &&
        trend14 >= thresholds.accelerationFloor &&
        slope14 > 0 &&
        accelerationPctPerDay >=
            thresholds.accelerationMinimum &&
        rSquared14 >= 0.30 &&
        (
            continuationRatio === null ||
            continuationRatio >= 0.45
        );


    /*
     * ↘ ESSOUFFLEMENT
     *
     * Le mouvement moyen/long était
     * positif mais le 14j a fortement
     * perdu de sa vigueur.
     */
    const fading =
        trend21 >= thresholds.accelerationFloor &&
        trend30 > 0 &&
        (
            trend14 <= trend21 * 0.40 ||
            accelerationPctPerDay < 0
        );


    /*
     * ↗ HAUSSE INSTALLÉE
     *
     * Les trois horizons restent
     * positifs sans nouvelle rupture.
     */
    const established =
        trend14 > 0 &&
        trend21 > 0 &&
        trend30 > 0 &&
        rSquared14 >= 0.20;


    let signal = "—";
    let level = 0;


    if (breakout) {

        signal =
            "🚀 Rupture";

        level = 2;

    } else if (accelerating) {

        signal =
            "⚡ Accélération";

        level = 1;

    } else if (fading) {

        signal =
            "↘ Essoufflement";

        level = -2;

    } else if (established) {

        signal =
            "↗ Hausse installée";

        level = -1;
    }


    return {
        ...metrics,
        signal,
        level
    };
}

// Compare les deux derniers jours calendaires disponibles, sans extrapoler une hausse 7j.
function detectTcgOneDaySpike(series, fx) {
    const valid = (series || []).filter(p => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isFinite(Number(p.price)) && Number(p.price) > 0).sort((a,b) => a.date.localeCompare(b.date));
    if (valid.length < 2) return { available: false, reason: "insufficient_history" };
    const last = valid[valid.length - 1];
    const prev = valid[valid.length - 2];
    const days = Math.round((Date.parse(last.date + "T00:00:00Z") - Date.parse(prev.date + "T00:00:00Z")) / 86400000);
    if (days !== 1) return { available: false, reason: "missing_previous_day", date: last.date };
    // Ne pas renvoyer une ancienne explosion comme une nouvelle alerte.
    const ageDays = Math.floor((Date.now() - Date.parse(last.date + "T00:00:00Z")) / 86400000);
    if (ageDays > 2) return { available: false, reason: "stale_data", date: last.date };
    const currentEur = Number.isFinite(fx) && fx > 0 ? Number(last.price) * fx : null;
    const changePct = (Number(last.price) / Number(prev.price) - 1) * 100;
    const eligible = currentEur !== null && currentEur >= 5 && changePct >= 15;
    const level = eligible ? (changePct >= 50 ? 3 : changePct >= 30 ? 2 : 1) : 0;
    return { available: true, date: last.date, previousDate: prev.date, previousUsd: round(Number(prev.price)), currentUsd: round(Number(last.price)), currentEur: round(currentEur), changePct: round(changePct, 1), eligible, level, signal: level === 3 ? "🔥 Explosion majeure 1J US" : level === 2 ? "🚀 Explosion 1J US" : level === 1 ? "⚡ Hausse rapide 1J US" : "—" };
}

function analyzeMarket(
    series,
    sparse = false
) {

    const horizons = {};

    let weighted = 0;
    let weightUsed = 0;


    for (const days of HORIZONS) {

        const latest =
            series.at(-1);


        if (!latest) {

            horizons[
                `${days}d`
            ] = {
                available: false
            };

            continue;
        }


        const cutoff =
            new Date(
                latest.date +
                "T12:00:00Z"
            ).getTime() -
            (
                days - 1
            ) *
            86400000;


        const rows =
            series.filter(
                row =>
                    new Date(
                        row.date +
                        "T12:00:00Z"
                    ).getTime() >=
                    cutoff
            );


        const span =
            rows.length > 1
                ? Math.round(
                    (
                        new Date(
                            rows.at(-1).date
                        ) -
                        new Date(
                            rows[0].date
                        )
                    ) /
                    86400000
                )
                : 0;


        const minimumPoints =
            sparse
                ? Math.max(
                    4,
                    Math.ceil(
                        days * 0.25
                    )
                )
                : Math.max(
                    5,
                    Math.ceil(
                        days * 0.6
                    )
                );


        const available =
            rows.length >=
                minimumPoints &&
            span >=
                Math.floor(
                    (
                        days - 1
                    ) *
                    0.8
                );


        if (!available) {

            horizons[
                `${days}d`
            ] = {
                available: false,
                observations:
                    rows.length,
                spanDays:
                    span
            };

            continue;
        }


        const reg =
            regression(rows);


        const raw =
            (
                (
                    rows.at(-1).price -
                    rows[0].price
                ) /
                rows[0].price
            ) *
            100;


        horizons[
            `${days}d`
        ] = {
            available: true,

            observations:
                rows.length,

            spanDays:
                span,

            rawPct:
                round(raw),

            trendPct:
                round(
                    reg?.trendPct
                ),

            rSquared:
                round(
                    reg?.rSquared,
                    3
                )
        };


        const normalizeScore =
            value =>
                Math.max(
                    0,
                    Math.min(
                        100,
                        (
                            (
                                value + 2
                            ) /
                            7
                        ) *
                        100
                    )
                );


        const activity =
            Math.min(
                100,
                (
                    rows.length /
                    days
                ) *
                100
            );


        const horizonScore =
            0.40 *
                normalizeScore(
                    reg?.trendPct || 0
                ) +
            0.25 *
                normalizeScore(
                    raw
                ) +
            0.20 *
                (
                    reg?.rSquared || 0
                ) *
                100 +
            0.15 *
                activity;


        weighted +=
            horizonScore *
            WEIGHTS[days];


        weightUsed +=
            WEIGHTS[days];
    }


    const score =
        weightUsed
            ? round(
                weighted /
                weightUsed,
                1
            )
            : null;


    const h14 =
        horizons["14d"];

    const h30 =
        horizons["30d"];

    const h60 =
        horizons["60d"];


    const shortPositive =
        (
            h14?.available &&
            h14.trendPct >= 1
        ) ||
        (
            h30?.available &&
            h30.trendPct >= 2
        );


    const mediumPositive =
        h60?.available &&
        h60.trendPct >= 3;


    const rising =
        score !== null &&
        score >= 55 &&
        (
            shortPositive ||
            mediumPositive
        );


    return {
        score,
        rising,
        horizons
    };
}


async function main() {

    const radar =
        readJson(
            RADAR_PATH,
            null
        );


    if (!radar?.rows) {

        throw new Error(
            "radar.json introuvable ou invalide"
        );
    }


    const history =
    await loadExternalHistoryFromTurso();


    history.cards ||= {};

    let fx =
    Number(
        history.usdEur
    );

if (
    !Number.isFinite(fx) ||
    fx <= 0
) {
    fx = null;
}

let mappedCardmarket =
    0;

let mappedTcg =
    0;

        /*
     * Migration AVG1 -> Trend.
     *
     * Les anciennes observations Cardmarket
     * contiennent des AVG1. Elles ne doivent
     * jamais être mélangées à la nouvelle
     * série Trend.
     */
    if (history.cardmarketMetric !== "TREND") {

        for (
            const entry of
            Object.values(history.cards)
        ) {
            entry.cardmarket = [];
        }

        history.cardmarketMetric =
            "TREND";

        history.cardmarketTrendBackfillCompleted =
            false;
    }


    // Univers automatique : cartes suivies dans Administration + cartes possédées.
    // La liste Administration est synchronisée depuis Turso en début de workflow.
    const tracked = readJson(path.join(ROOT, "backend", "data", "trackedMarketCards.json"), []);
    const inventoryData = readJson(path.join(ROOT, "frontend", "data", "cards.json"), {});
    const ownedCards = Array.isArray(inventoryData) ? inventoryData : (inventoryData.cards || []);
    const monitoredPrintings = [
        ...(Array.isArray(tracked) ? tracked : []),
        ...ownedCards.filter(card => card && card.isActive !== 0 && !card.removedAt)
    ].filter(row => row && row.nomCarte && row.edition && row.langue);

    const ownedKeys = new Set(ownedCards.map(keyOf));
    const existingPrintings = new Set(radar.rows.map(keyOf));
    let added = 0;
    for (const printing of monitoredPrintings) {
        const key = keyOf(printing);
        if (existingPrintings.has(key)) continue;
        existingPrintings.add(key);
        added++;
        radar.rows.push({
            printingKey: [normalize(printing.nomCarte), normalize(printing.edition), "", normalize(printing.langue)].join("|"),
            nomCarte: printing.nomCarte,
            edition: printing.edition,
            langue: printing.langue,
            version: printing.version || null,
            condition: "NM",
            historySource: "external-watch",
            owned: ownedKeys.has(key),
            latestPrice: null,
            radarEligible: false,
            convictionScore: 0,
            signalLevel: "En apprentissage",
            externalOnly: true
        });
    }
    console.log(`[Radar coverage] administration=${Array.isArray(tracked) ? tracked.length : 0}, owned=${ownedCards.length}, added=${added}, total=${radar.rows.length}`);

    const printings =
        [
            ...new Map(
                radar.rows.map(
                    row => [
                        keyOf(row),
                        row
                    ]
                )
            ).values()
        ];


    console.log(
        `Marchés externes : ${printings.length} impressions à traiter`
    );

if (!REBUILD_ONLY) {

    const [
        productsJson,
        pricesJson
    ] =
        await Promise.all([
            getJson(CM_PRODUCTS),
            getJson(CM_PRICES)
        ]);

    let fxJson = null;

    try {

        fxJson =
            await getJson(
                FX_URL
            );

    } catch (error) {

        if (
            Number.isFinite(fx) &&
            fx > 0
        ) {

            console.warn(
                `⚠️ Taux USD/EUR indisponible (${error.message}). ` +
                `Utilisation du dernier taux sauvegardé : ${fx}`
            );

        } else {

            throw new Error(
                `Impossible de récupérer le taux USD/EUR et aucun taux historique valide n'est disponible. ` +
                `Erreur originale : ${error.message}`
            );
        }
    }

    const products =
        extractRows(
            productsJson
        );


    const prices =
        extractRows(
            pricesJson
        );


    const priceMap =
        new Map(
            prices.map(
                price => [
                    String(
                        price.idProduct
                    ),
                    price
                ]
            )
        );


    const mappings =
        await buildMappings(
            printings,
            products
        );


    const uuids =
        new Set(
            [
                ...mappings.values()
            ]
                .map(
                    mapping =>
                        mapping.mtgjsonUuid
                )
                .filter(Boolean)
        );


/*
 * Backfill MTGJSON.
 *
 * Le flag global ne suffit pas :
 * une impression ajoutée au Radar après le premier
 * backfill doit elle aussi pouvoir récupérer son
 * historique disponible dans AllPrices.
 *
 * On considère qu'une impression nécessite un
 * backfill lorsqu'elle possède un UUID MTGJSON mais
 * n'a pas encore une couverture historique d'au
 * moins 71 jours (minimum nécessaire au Radar 90j).
 */
const needsHistoricalBackfill =
    [...mappings.entries()].some(
        ([key, mapping]) => {

            if (!mapping?.mtgjsonUuid) {
                return false;
            }

            const entry =
                history.cards[key];

            const series = [
                ...(entry?.tcg || []),
                ...(entry?.cardmarket || [])
            ];

            if (!series.length) {
                return true;
            }

            const dates =
                series
                    .map(row => row?.date)
                    .filter(
                        date =>
                            /^\d{4}-\d{2}-\d{2}$/.test(
                                String(date || "")
                            )
                    )
                    .sort();

            if (dates.length < 2) {
                return true;
            }

            const first =
                new Date(
                    dates[0] + "T12:00:00Z"
                ).getTime();

            const last =
                new Date(
                    dates.at(-1) + "T12:00:00Z"
                ).getTime();

            const spanDays =
                Math.round(
                    (last - first) /
                    86400000
                );

            return spanDays < 71;
        }
    );


const useFullHistory =
    !history.tcgBackfillCompleted ||
    !history.cardmarketTrendBackfillCompleted ||
    needsHistoricalBackfill;


console.log(
    useFullHistory
        ? "Marchés externes : backfill historique MTGJSON"
        : "Marchés externes : mise à jour quotidienne MTGJSON"
);


const mtgPrices =
    await selectedMtgjsonPrices(
        useFullHistory
            ? MTGJSON_ALL
            : MTGJSON_TODAY,
        uuids
    );


    if (fxJson) {

    const newFx =
        Number(
            fxJson?.rate ||
            fxJson?.rates?.EUR ||
            0
        );

    if (
        Number.isFinite(newFx) &&
        newFx > 0
    ) {

        fx = newFx;

        console.log(
            `Taux USD/EUR mis à jour : ${fx}`
        );

    } else if (
        Number.isFinite(fx) &&
        fx > 0
    ) {

        console.warn(
            `⚠️ Réponse FX invalide. ` +
            `Utilisation du dernier taux sauvegardé : ${fx}`
        );

    } else {

        throw new Error(
            "Réponse FX invalide et aucun taux historique USD/EUR valide n'est disponible."
        );
    }
}


    const today =
        new Date()
            .toISOString()
            .slice(0, 10);


mappedCardmarket = 0;
mappedTcg = 0;


    for (const printing of printings) {

        const key =
            keyOf(printing);


        const mapping =
            mappings.get(key);


        let entry =
            history.cards[key] ||
            {
                nomCarte:
                    printing.nomCarte,

                edition:
                    printing.edition,

                langue:
                    printing.langue,

                tcg: [],

                cardmarket: []
            };


        entry = reconcile(entry,mapping,today,printing);


        if (mapping?.mtgjsonUuid) {

            const mtgPriceObject =
                mtgPrices.get(
                    mapping.mtgjsonUuid
                );


            const incomingTcg =
                tcgSeries(
                    mtgPriceObject
                );


            entry.tcg =
                mergeSeries(
                    entry.tcg,
                    incomingTcg
                );


            /*
             * MTGJSON conserve également
             * l'historique Cardmarket Trend.
             *
             * Au premier backfill, cela permet
             * d'obtenir immédiatement environ
             * 90 jours de Trend Cardmarket.
             */
            const incomingCardmarket =
                cardmarketTrendSeries(
                    mtgPriceObject
                );


            entry.cardmarket =
                mergeSeries(
                    entry.cardmarket,
                    incomingCardmarket
                );


            if (entry.tcg.length) {
                mappedTcg += 1;
            }
        }

        if (
            mapping
                ?.cardmarketProductId
        ) {

            const cardmarket =
                priceMap.get(
                    String(
                        mapping
                            .cardmarketProductId
                    )
                );


                        const trend =
                Number(
                    cardmarket?.trend
                );


            if (
                Number.isFinite(trend) &&
                trend > 0
            ) {

                /*
                 * Cardmarket Trend est la métrique
                 * principale du Radar européen.
                 *
                 * Si MTGJSON fournit un historique
                 * pour cette impression, il est
                 * fusionné plus bas.
                 *
                 * Le Price Guide Cardmarket fournit
                 * toujours le point Trend du jour.
                 */
                entry.cardmarket =
                    mergeSeries(
                        entry.cardmarket,
                        [
                            {
                                date:
                                    today,

                                price:
                                    trend
                            }
                        ]
                    );


                mappedCardmarket += 1;
            }
                entry.cardmarketCurrent =
                cardmarket
                    ? {
                        avg1:
                            round(
                                cardmarket.avg1
                            ),

                        avg7:
                            round(
                                cardmarket.avg7
                            ),

                        avg30:
                            round(
                                cardmarket.avg30
                            ),

                        trend:
                            round(
                                cardmarket.trend
                            )
                    }
                    : null;
        }


        history.cards[key] = safeEntry(printing,entry);
    }


    history.tcgBackfillCompleted =
        true;
    history.cardmarketTrendBackfillCompleted =
    true;


    history.updatedAt =
        new Date()
            .toISOString();


    history.usdEur =
        Number.isFinite(fx) &&
        fx > 0
            ? fx
            : null;


    await saveExternalHistoryToTurso(
    history
);

writeJson(
    HISTORY_PATH,
    history
);
} else {

    console.log(
        "Radar : reconstruction depuis l'historique externe existant."
    );

    mappedCardmarket =
        printings.filter(
            printing =>
                (
                    history.cards[
                        keyOf(printing)
                    ]?.cardmarket || []
                ).length > 0
        ).length;

    mappedTcg =
        printings.filter(
            printing =>
                (
                    history.cards[
                        keyOf(printing)
                    ]?.tcg || []
                ).length > 0
        ).length;
}


// On push-only rebuilds, never use legacy variant mappings or pre-correction dates.
const asOf=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date());
const validHistory={...history,cards:{}};
for(const row of printings) {
    const key=keyOf(row);
    if(history.cards[key]) validHistory.cards[key]=safeEntry(row,history.cards[key]);
}
let stockData=null,rawStockRows=null;
try {rawStockRows=await loadStocks(db);stockData=stockSummaries(rawStockRows,asOf);}
catch(error){console.warn("Radar stock indisponible :",error.message);}
/*
 * =========================================================
 * MOMENTUM V2
 *
 * Les seuils sont recalculés quotidiennement
 * séparément pour TCGplayer et Cardmarket.
 * =========================================================
 */

const tcgMetricsByKey=new Map(), cardmarketMetricsByKey=new Map();
const tcg14Values=[],cardmarket14Values=[];
for(const [source,field,map,values] of [
    ["tcg","tcgplayerProductId",tcgMetricsByKey,tcg14Values],
    ["cardmarket","cardmarketProductId",cardmarketMetricsByKey,cardmarket14Values]
]) {
    const samples=new Map();
    for(const row of printings) {
        const key=keyOf(row), entry=validHistory.cards[key]||{};
        const series=entry[source]||[], metrics=accelerationMetrics(series);
        map.set(key,metrics);
        const id=entry.mapping?.[field];
        if(!id||!metrics.available||!Number.isFinite(metrics.trend14))continue;
        const previous=samples.get(String(id));
        if(!previous||series.length>previous.length)samples.set(String(id),{length:series.length,value:metrics.trend14});
    }
    values.push(...[...samples.values()].map(s=>s.value));
}

const tcgMomentumThresholds = {

    p90:
        percentile(
            tcg14Values,
            0.90
        ),

    p97:
        percentile(
            tcg14Values,
            0.97
        ),

    accelerationFloor:
        5,

    breakoutFloor:
        10,

    accelerationMinimum:
        0.05,

    breakoutAcceleration:
        0.10
};


const cardmarketMomentumThresholds = {

    p90:
        percentile(
            cardmarket14Values,
            0.90
        ),

    p97:
        percentile(
            cardmarket14Values,
            0.97
        ),

    accelerationFloor:
        12,

    breakoutFloor:
        25,

    accelerationMinimum:
        0.10,

    breakoutAcceleration:
        0.20
};


console.log(
    "Momentum TCG :",
    tcgMomentumThresholds
);


console.log(
    "Momentum Cardmarket :",
    cardmarketMomentumThresholds
);

    radar.rows =
        radar.rows.map(row => {

            const entry =
                validHistory.cards[keyOf(row)] || {};


            const tcgOneDay = detectTcgOneDaySpike(entry.tcg || [], fx);

            const tcg =
                analyzeMarket(
                    entry.tcg || [],
                    false
                );


                       /*
             * Cardmarket Trend :
             * série historique utilisée pour
             * mesurer le momentum européen.
             */
            const cardmarket =
                analyzeMarket(
                    entry.cardmarket || [],
                    false
                );


            const latestUsd =
                entry.tcg
                    ?.at(-1)
                    ?.price ||
                null;


                        const cardmarketTrend =
                entry
                    .cardmarketCurrent
                    ?.trend ??
                null;


                const momentumKey = keyOf(row);


const tcgMomentum =
    classifyAcceleration(
        tcgMetricsByKey.get(
            momentumKey
        ),
        tcgMomentumThresholds
    );


const cardmarketMomentum =
    classifyAcceleration(
        cardmarketMetricsByKey.get(
            momentumKey
        ),
        cardmarketMomentumThresholds
    );


const tcgPriceEur =
    latestUsd &&
    fx
        ? latestUsd * fx
        : null;


const datesComparable=entry.tcg?.length&&entry.cardmarket?.length&&
    Math.abs(Date.parse(entry.tcg.at(-1).date)-Date.parse(entry.cardmarket.at(-1).date))<=3*86400000&&
    [entry.tcg.at(-1).date,entry.cardmarket.at(-1).date].every(d=>Date.parse(asOf)-Date.parse(d)<=7*86400000&&d<=asOf);
const usEuPct =
    datesComparable && Number.isFinite(tcgPriceEur) &&
    tcgPriceEur > 0 &&
    Number.isFinite(
        Number(cardmarketTrend)
    ) &&
    Number(cardmarketTrend) > 0

        ? (
            (
                tcgPriceEur -
                Number(cardmarketTrend)
            ) /
            Number(cardmarketTrend)
        ) * 100

        : null;


/*
 * Momentum global.
 *
 * Une rupture simultanée sur les deux
 * marchés constitue le signal maximal.
 */
let momentumSignal = "—";


if (
    tcgMomentum.level === 2 &&
    cardmarketMomentum.level === 2
) {

    momentumSignal =
        "🚀 Rupture confirmée";

} else if (
    tcgMomentum.level === 2
) {

    momentumSignal =
        "🚀 Rupture US";

} else if (
    cardmarketMomentum.level === 2
) {

    momentumSignal =
        "🚀 Rupture EU";

} else if (
    tcgMomentum.level === 1 &&
    cardmarketMomentum.level === 1
) {

    momentumSignal =
        "⚡ Accélération confirmée";

} else if (
    tcgMomentum.level === 1
) {

    momentumSignal =
        "⚡ Accélération US";

} else if (
    cardmarketMomentum.level === 1
) {

    momentumSignal =
        "⚡ Accélération EU";
}


            let finalSignal =
                "— Neutre";


            if (
                tcg.rising &&
                cardmarket.rising
            ) {

                finalSignal =
                    "🔥 Hausse confirmée";

            } else if (tcg.rising) {

                finalSignal =
                    "🇺🇸 Hausse TCG";

            } else if (
                cardmarket.rising
            ) {

                finalSignal =
                    "🇪🇺 Hausse Cardmarket";

                        } else if (
                !cardmarket
                    .horizons
                    ?.["14d"]
                    ?.available
            ) {

                finalSignal =
                    "🧪 Apprentissage";
            }


            return {
                ...row,

                marketRadar: {

    stock: enrichStock(stockData?.get(stockKey(row))||null,entry.cardmarket||[]),
    finalSignal: tcgOneDay.eligible ? tcgOneDay.signal : finalSignal,
    underlyingTrendSignal: finalSignal,
    tcgOneDay,

    momentumSignal,

    usEuPct:
        round(
            usEuPct,
            1
        ),

    momentum: {
        tcg:
            tcgMomentum,

        cardmarket:
            cardmarketMomentum
    },

    tcg: {
                        ...tcg,
                        latestDate: entry.tcg?.at(-1)?.date||null,

                        currentPriceUsd:
                            round(
                                latestUsd
                            ),

                        currentPriceEur:
    round(
        tcgPriceEur
    ),

                        observations:
                            entry.tcg
                                ?.length ||
                            0
                    },

                    cardmarket: {
                        ...cardmarket,
                        latestDate: entry.cardmarket?.at(-1)?.date||null,

                        cardmarketTrend,

                        avg7:
                            entry
                                .cardmarketCurrent
                                ?.avg7 ??
                            null,

                        avg30:
                            entry
                                .cardmarketCurrent
                                ?.avg30 ??
                            null,

                        trend:
                            entry
                                .cardmarketCurrent
                                ?.trend ??
                            null,

                        observations:
                            entry.cardmarket
                                ?.length ||
                            0
                    },

                    mapping:
                        entry.mapping ||
                        null
                }
            };
        });


    radar.externalMarkets = {

        updatedAt:
    REBUILD_ONLY
        ? (
            history.updatedAt ||
            null
        )
        : new Date()
            .toISOString(),

        usdEur:
            history.usdEur,

        tcgBackfillCompleted:
            true,

        cardmarketMetric:
            "Cardmarket Trend",

        tcgMetric:
            "MTGJSON paper.tcgplayer.retail.normal"
    };


    radar.summary ||= {};
    radar.summary.total = radar.rows.length;
    radar.summary.tcgOneDayAlerts = new Set(radar.rows.filter(row => row.marketRadar?.tcgOneDay?.eligible).map(stockKey)).size;
    radar.summary.externalOnly = radar.rows.filter(row => row.externalOnly).length;

    radar.stockStatus=stockData===null?"unavailable":"available";
    radar.stockAsOf=asOf;
    writeJson(path.join(ROOT,"frontend","data","radar-stock-priorities.json"),priorities(radar.rows,asOf));
    if(REBUILD_ONLY) {
        try {
            const radarStocks=stockData===null?null:new Map(printings.map(row=>[stockKey(row),stockData.get(stockKey(row))]).filter(([,stock])=>stock));
            const report=backtest(validHistory,{stockSummaries:radarStocks});
            writeJson(path.join(ROOT,"frontend","data","radar-backtest.json"),report);
        } catch(error) {
            console.warn("Backtest Radar indisponible :",error.message);
            writeJson(path.join(ROOT,"frontend","data","radar-backtest.json"),{error:"Calcul indisponible"});
        }
    }
    // Build the unified shortlist before daily SMTP and for Pages, even if FX fails.
    let catchupReport;
    try {
        const rates=await fetchFxHistory(asOf);
        catchupReport=buildCatchupReport(validHistory,rates,{asOf,printings,stockSummaries:stockData});
    } catch(error) {
        console.warn("Diagnostic individuel indisponible :",error.message);
        catchupReport={version:1,asOf,error:"Historique de prix ou de taux de change indisponible pour le diagnostic individuel.",cards:{},stockStatus:stockData===null?"unavailable":"available"};
    }
    // Independent validation from every real stock measurement, not just the latest pair.
    try {
        const panel=readJson(path.join(ROOT,"frontend","data","stock-reference-panel.json"),{cards:[]});
        const validation=buildStockValidation(validHistory,printings,rawStockRows,asOf,panel);
        writeJson(path.join(ROOT,"frontend","data","stock-validation.json"),validation);
    } catch (error) {
        console.warn("Validation stock/prix indisponible :",error.message);
        writeJson(path.join(ROOT,"frontend","data","stock-validation.json"),{version:1,asOf,status:"error"});
    }
    attachPurchase(catchupReport,readJson(path.join(ROOT,"frontend","data","watchlist.json"),{}),radar.rows);
    writeJson(path.join(ROOT,"frontend","data","radar-purchase.json"),compactPurchase(catchupReport));
    writeJson(path.join(ROOT,"frontend","data","radar-catchup.json"),catchupReport);
    console.log("Radar unifié :",catchupReport.purchase.shortlist.length,"impressions retenues.");
    writeJson(
        RADAR_PATH,
        radar
    );


        console.log(
        `Cardmarket mappé avec Trend : ${mappedCardmarket}/${printings.length}`
    );

    console.log(
        `TCGplayer avec historique : ${mappedTcg}/${printings.length}`
    );

    console.log(
        `Radar enrichi : ${RADAR_PATH}`
    );
}


main().catch(error => {

    console.error(error);

    process.exit(1);
});