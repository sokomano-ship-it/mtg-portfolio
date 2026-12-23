
// Symboles d'édition légers (SVG Scryfall, chargés uniquement lorsqu'affichés).
// FBB et FWB reprennent volontairement le symbole Revised.
const MTG_EDITION_CODES = Object.freeze({
  'alpha':'lea','limited edition alpha':'lea','beta':'leb','limited edition beta':'leb',
  'unlimited':'2ed','unlimited edition':'2ed','revised':'3ed','third edition':'3ed',
  'foreign black bordered':'3ed','fbb':'3ed','foreign white bordered':'3ed','fwb':'3ed',
  'fourth edition':'4ed','fifth edition':'5ed','sixth edition':'6ed',
  'seventh edition':'7ed','eighth edition':'8ed','arabian nights':'arn',
  'antiquities':'atq','legends':'leg','legends italian':'leg',
  'the dark':'drk','the dark italian':'drk','fallen empires':'fem',
  'ice age':'ice','chronicles':'chr','homelands':'hml','alliances':'all',
  'mirage':'mir','renaissance':'ren','visions':'vis','weatherlight':'wth','tempest':'tmp',
  'stronghold':'sth','exodus':'exo',"urza's saga":'usg',
  "urza's legacy":'ulg',"urza's destiny":'uds',
  'mercadian masques':'mmq','nemesis':'nem','prophecy':'pcy',
  'invasion':'inv','planeshift':'pls','apocalypse':'apc',
  'odyssey':'ody','torment':'tor','judgment':'jud',
  'onslaught':'ons','legions':'lgn','scourge':'scg',
  'mirrodin':'mrd','portal second age':'p02','unglued':'ugl'
});
function mtgCategoryLabel(category) {
  const name = String(category || 'Non classé');
  const safe = escapeHtml(name);
  const match = name.match(/^([WUBRG]{2})\b/i);
  const mana = match ? match[1].toUpperCase().split('') : [];
  const icons = mana.length === 2
    ? mana.map(c => `<img class="mtg-mana-symbol" src="https://svgs.scryfall.io/card-symbols/${c}.svg" alt="" loading="lazy" decoding="async">`).join('')
    : `<span class="mtg-binder-symbol" aria-hidden="true"><img src="assets/magic-binder-icon.png" alt="" loading="lazy" decoding="async"></span>`;
  return `<span class="mtg-category-label"><span class="mtg-category-icons">${icons}</span><span>${safe}</span></span>`;
}

function mtgEditionLabel(edition) {
  const name = String(edition || '-');
  const code = MTG_EDITION_CODES[name.trim().toLowerCase()];
  const safe = escapeHtml(name);
  if (!code) return `<span class="mtg-edition-name">${safe}</span>`;
  return `<span class="mtg-edition-label"><img class="mtg-set-symbol" src="https://svgs.scryfall.io/sets/${code}.svg" loading="lazy" decoding="async" alt="" aria-hidden="true" onerror="this.style.display='none'"><span>${safe}</span></span>`;
}

﻿let allCards = [];
let allMovers = [];
let allOpportunities = [];
let allRadarRows = [];
let radarStockStatus = "unavailable";
let radarSummary = {};
let allConvergenceRows = [];
let currentConvergenceDisplayLevel = "strong";
let allInvestmentAnalysis = [];

let selectedInvestmentCardId = null;

let currentInvestmentSort = "changeLot7d";
let currentInvestmentDirection = "desc";
let investmentVariationSortMode = "eur";
let currentInvestmentSummaryPeriod = "7d";

let investmentShowAll = false;
const INVESTMENT_TOP_BOTTOM_LIMIT = 100;

let currentMoverSort = "perf30d";
let currentMoverDirection = "desc";

let currentOpportunitySort = "opportunityScore";

let currentOpportunityDirection = "desc";
let currentOpportunityDisplayLevel = "strong";
let currentOpportunityMode = "radar";
let currentRadarDisplayLevel = "all";
let currentRadarSort = "momentum";
let currentRadarDirection = "desc";

let radarFilters = {
    card: "",
    edition: "",
    language: "",
    tcgPrice: "",
    tcg14: "",
    tcg30: "",
    cardmarketTrend: "",
    cm14: "",
    cm30: "",
    usEuPct: "",
    estimatedNM: "",
    estimatedEX: "",
    trendSignal: "",
    momentum: ""
};

let currentCollectionSort = "nomCarte";
let currentCollectionDirection = "asc";
const expandedCollectionCards = new Set();
const expandedCollectionEditions = new Set();

// Ordre de collection personnalisé : les autres éditions suivent leur date de sortie.
const COLLECTION_EDITION_ORDER = [
    'Alpha', 'Beta', 'Unlimited', 'Arabian Nights', 'Antiquities',
    'Revised', 'Foreign Black Bordered', 'Legends', 'Legends Italian', 'The Dark', 'The Dark Italian',
    'Fallen Empires', 'Foreign White Bordered', 'Fourth Edition',
    'Ice Age', 'Chronicles', 'Homelands', 'Alliances', 'Mirage',
    'Visions', 'Fifth Edition', 'Weatherlight', 'Tempest',
    'Stronghold', 'Exodus', "Urza's Saga", "Urza's Legacy",
    'Sixth Edition', "Urza's Destiny", 'Mercadian Masques',
    'Nemesis', 'Prophecy', 'Invasion', 'Planeshift',
    'Seventh Edition', 'Apocalypse', 'Odyssey', 'Torment',
    'Judgment', 'Onslaught', 'Legions', 'Scourge',
    'Eighth Edition', 'Mirrodin', 'Renaissance'
];

function collectionEditionRank(name) {
    const normalized = String(name || '').trim().toLocaleLowerCase('en');
    const aliases = {
        'limited edition alpha': 'alpha',
        'limited edition beta': 'beta',
        'unlimited edition': 'unlimited',
        'third edition': 'revised',
        '3rd edition': 'revised',
        '4th edition': 'fourth edition',
        '5th edition': 'fifth edition',
        '6th edition': 'sixth edition',
        '7th edition': 'seventh edition',
        '8th edition': 'eighth edition',
        'fbb': 'foreign black bordered',
        'fwb': 'foreign white bordered'
    };
    const canonical = aliases[normalized] || normalized;
    const index = COLLECTION_EDITION_ORDER.findIndex(
        item => item.toLocaleLowerCase('en') === canonical
    );
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
}

function compareCollectionEditions(a, b) {
    return collectionEditionRank(a) - collectionEditionRank(b) ||
        String(a).localeCompare(String(b), 'fr', { sensitivity: 'base' });
}

function toggleCollectionEdition(key) {
    if (expandedCollectionEditions.has(key)) {
        expandedCollectionEditions.delete(key);
    } else {
        expandedCollectionEditions.add(key);
    }
    filterCards();
}

let investmentChart = null;
let investmentChartPeriod = "3m";
let portfolioChart = null;
let valueBucketChart = null;

let cachedPortfolioHistory = [];
let cachedEstimatedPriceHistory = [];

let portfolioChartPeriod = "1m";
let portfolioChartFrequency = "auto";
let portfolioPerformancePeriod = 30;

let portfolioChartResizeTimer = null;
let currentPortfolioChartRenderer = null;
let selectedPortfolioCategory = "";
let selectedPortfolioEdition = "";
let selectedPortfolioCardKey = "";

let portfolioCardSuggestionMap = new Map();

const PORTFOLIO_CHART_MAX_POINTS = 500;
const PORTFOLIO_CHART_MIN_POINTS = 60;
const PORTFOLIO_CHART_PIXELS_PER_POINT = 4;
let opportunitiesLoaded = false;
let investmentLoaded = false;
let moversLoaded = false;
let collectionLoaded = false;

let opportunityFilters = {
    card: "",
    edition: "",
    language: "",
    owned: "",
    condition: "",
    confidence: "",
    score: "",
    price: "",
    gain: ""
};

const VALUE_BUCKETS = [
  { key: "under05", label: "< 0,50 €", min: -Infinity, max: 0.5 },
  { key: "05to1", label: "0,50–1 €", min: 0.5, max: 1 },
  { key: "1to25", label: "1–2,50 €", min: 1, max: 2.5 },
  { key: "25to5", label: "2,50–5 €", min: 2.5, max: 5 },
  { key: "5to10", label: "5–10 €", min: 5, max: 10 },
  { key: "10to20", label: "10–20 €", min: 10, max: 20 },
  { key: "20to50", label: "20–50 €", min: 20, max: 50 },
  { key: "50to100", label: "50–100 €", min: 50, max: 100 },
  { key: "100to250", label: "100–250 €", min: 100, max: 250 },
  { key: "250to500", label: "250–500 €", min: 250, max: 500 },
  { key: "over500", label: "≥ 500 €", min: 500, max: Infinity }
];

const VALUE_MIGRATION_THRESHOLDS = [
    0.5,
    1,
    2.5,
    5,
    10,
    20,
    50,
    100,
    250,
    500
];

/*
 * Pour ne pas surcharger le graphique,
 * on affiche les seuils les plus utiles.
 *
 * La matrice plus bas utilise bien
 * toutes les tranches.
 */
const VALUE_MIGRATION_CHART_THRESHOLDS = [
    0.5,
    1,
    2.5,
    5,
    10,
    20,
    50,
    100
];

function getValueBucket(
    price
) {

    const value =
        Number(price);


    if (!Number.isFinite(value)) {
        return null;
    }


    return VALUE_BUCKETS.find(
        bucket =>
            value >= bucket.min &&
            value < bucket.max
    ) || null;

}

const MODEL_START_DATE = "2026-09-13";
const SUMMARY_PERFORMANCE_PERIODS = [
    { key: "7d", days: 7, label: "7 j" },
    { key: "30d", days: 30, label: "30 j" },
    { key: "60d", days: 60, label: "60 j" },
    { key: "90d", days: 90, label: "90 j" },
    { key: "180d", days: 180, label: "180 j" },
    { key: "365d", days: 365, label: "1 an" },
    { key: "730d", days: 730, label: "2 ans" },
    { key: "1825d", days: 1825, label: "5 ans" }
];

document.addEventListener("DOMContentLoaded", () => {
    setupTabs();
    setupInvestmentDrawerTabs();
    setupInvestmentChartPeriodButtons();
    loadDashboard();
});

function getModelHistoryDaysAvailable() {
    const start = new Date(`${MODEL_START_DATE}T00:00:00Z`);
    const today = new Date();

    return Math.max(
        0,
        Math.floor(
            (today - start) /
            (1000 * 60 * 60 * 24)
        )
    );
}

function isModelPeriodAvailable(days) {
    return getModelHistoryDaysAvailable() >= days;
}

function formatModelPerformance(
    value,
    days
) {
    if (!isModelPeriodAvailable(days)) {
        return "-";
    }

    return formatOptionalPercent(value);
}

function getPortfolioCategories() {

    return [...new Set(

        allCards
            .map(card => String(card.categorie || "").trim())
            .filter(Boolean)

    )].sort((a,b)=>

        a.localeCompare(
            b,
            "fr",
            { sensitivity:"base" }
        )

    );

}

function getPortfolioEditions() {

    return [...new Set(

        allCards
            .map(card => String(card.edition || "").trim())
            .filter(Boolean)

    )].sort((a,b)=>

        a.localeCompare(
            b,
            "fr",
            { sensitivity:"base" }
        )

    );

}



function buildPortfolioChartFilters() {
    const categorySelect = document.getElementById(
        "portfolio-category-filter"
    );

    const editionSelect = document.getElementById(
        "portfolio-edition-filter"
    );

    if (!categorySelect || !editionSelect) {
        return;
    }

    const previousCategory =
        categorySelect.value || selectedPortfolioCategory;

    const previousEdition =
        editionSelect.value || selectedPortfolioEdition;

    categorySelect.innerHTML = `
        <option value="">
            Toutes les catégories
        </option>
    `;

    getPortfolioCategories().forEach(category => {
        const option = document.createElement("option");

        option.value = category;
        option.textContent = category;

        categorySelect.appendChild(option);
    });

    editionSelect.innerHTML = `
        <option value="">
            Toutes les éditions
        </option>
    `;

    getPortfolioEditions().forEach(edition => {
        const option = document.createElement("option");

        option.value = edition;
        option.textContent = edition;

        editionSelect.appendChild(option);
    });

    const availableCategories = [
        ...categorySelect.options
    ].map(option => option.value);

    const availableEditions = [
        ...editionSelect.options
    ].map(option => option.value);

    selectedPortfolioCategory =
        availableCategories.includes(previousCategory)
            ? previousCategory
            : "";

    selectedPortfolioEdition =
        availableEditions.includes(previousEdition)
            ? previousEdition
            : "";

    categorySelect.value =
        selectedPortfolioCategory;

    editionSelect.value =
        selectedPortfolioEdition;
}


function handlePortfolioMainFilterChange() {
    selectedPortfolioCategory =
        document.getElementById(
            "portfolio-category-filter"
        )?.value || "";

    selectedPortfolioEdition =
        document.getElementById(
            "portfolio-edition-filter"
        )?.value || "";

    selectedPortfolioCardKey = "";

    const cardSearch = document.getElementById(
        "portfolio-card-search"
    );

    const clearButton = document.getElementById(
        "portfolio-clear-card"
    );

    if (cardSearch) {
        cardSearch.value = "";
    }

    if (clearButton) {
        clearButton.hidden = true;
    }
    updatePortfolioCardPreview(null);

    rebuildPortfolioCardSuggestions();

    if (currentPortfolioChartRenderer) {
        currentPortfolioChartRenderer();
    }
    renderValueDistribution(
    cachedEstimatedPriceHistory
);
}
function updatePortfolioCardPreview(card = null) {

    const preview =
        document.getElementById(
            "portfolio-card-preview"
        );

    const image =
        document.getElementById(
            "portfolio-card-preview-image"
        );


    if (!preview || !image) {
        return;
    }


    if (!card?.imageUrl) {

        preview.hidden = true;

        image.removeAttribute("src");
        image.alt = "";

        return;
    }


    image.src =
        card.imageUrl;

    image.alt =
        card.nomCarte || "Carte Magic";

    preview.hidden = false;
}


function setupPortfolioChartFilterEvents() {
    const categorySelect = document.getElementById(
        "portfolio-category-filter"
    );

    const editionSelect = document.getElementById(
        "portfolio-edition-filter"
    );

    const cardSearch = document.getElementById(
        "portfolio-card-search"
    );

    const clearButton = document.getElementById(
        "portfolio-clear-card"
    );

    if (categorySelect) {
        categorySelect.onchange =
            handlePortfolioMainFilterChange;
    }

    if (editionSelect) {
        editionSelect.onchange =
            handlePortfolioMainFilterChange;
    }

    if (cardSearch) {
        cardSearch.oninput = () => {
            const selectedSuggestion =
                portfolioCardSuggestionMap.get(
                    cardSearch.value.trim()
                );

            selectedPortfolioCardKey =
                selectedSuggestion?.key || "";

            updatePortfolioCardPreview(
    selectedSuggestion?.card || null
);

            if (clearButton) {
                clearButton.hidden =
                    !cardSearch.value.trim();
            }

            if (currentPortfolioChartRenderer) {
                currentPortfolioChartRenderer();
            }
        };
    }

    if (clearButton) {
        clearButton.onclick = () => {

    selectedPortfolioCardKey = "";

    if (cardSearch) {
        cardSearch.value = "";
        cardSearch.focus();
    }

    clearButton.hidden = true;

    updatePortfolioCardPreview(null);

    if (currentPortfolioChartRenderer) {
        currentPortfolioChartRenderer();
    }
};
    }
}

function getCardsMatchingPortfolioFilters() {
    return allCards.filter(card => {
        const category =
            String(card.categorie || "").trim();

        const edition =
            String(card.edition || "").trim();

        const categoryMatches =
            !selectedPortfolioCategory ||
            category === selectedPortfolioCategory;

        const editionMatches =
            !selectedPortfolioEdition ||
            edition === selectedPortfolioEdition;

        return categoryMatches && editionMatches;
    });
}

function getPortfolioCardKey(card) {
    return [
        card.nomCarte || "",
        card.edition || "",
        card.langue || "",
        card.etat || ""
    ].join("||");
}

function rebuildPortfolioCardSuggestions() {
    const datalist = document.getElementById(
        "portfolio-card-suggestions"
    );

    if (!datalist) {
        return;
    }

    portfolioCardSuggestionMap.clear();
    datalist.innerHTML = "";

    const uniqueCards = new Map();

    getCardsMatchingPortfolioFilters().forEach(card => {
        const key = getPortfolioCardKey(card);

        if (!uniqueCards.has(key)) {
            uniqueCards.set(key, card);
        }
    });

    const cards = [...uniqueCards.values()].sort((a, b) => {
        const nameComparison = String(
            a.nomCarte || ""
        ).localeCompare(
            String(b.nomCarte || ""),
            "fr",
            { sensitivity: "base" }
        );

        if (nameComparison !== 0) {
            return nameComparison;
        }

        return String(a.edition || "").localeCompare(
            String(b.edition || ""),
            "fr",
            { sensitivity: "base" }
        );
    });

    cards.forEach(card => {
        const key = getPortfolioCardKey(card);

        const label = [
            card.nomCarte,
            card.edition,
            card.langue,
            card.etat
        ]
            .filter(Boolean)
            .join(" — ");

        const option = document.createElement("option");

        option.value = label;

        datalist.appendChild(option);

        portfolioCardSuggestionMap.set(label, {
            key,
            card
        });
    });
}

function setupTabs() {
    document.querySelectorAll(".tab-button").forEach(button => {
        button.addEventListener("click", () => {
            const target = button.dataset.tab;

            document.querySelectorAll(".tab-button").forEach(b => {
                b.classList.remove("active");
            });

            document.querySelectorAll(".tab-content").forEach(tab => {
                tab.classList.remove("active");
            });

            button.classList.add("active");

            const targetTab = document.getElementById(target);

            if (targetTab) {
                targetTab.classList.add("active");
            }

            if (
                target === "tab-collection" &&
                !collectionLoaded
            ) {
                collectionLoaded = true;
                filterCards();
            }

            if (
                target === "tab-opportunities" &&
                !opportunitiesLoaded
            ) {
                opportunitiesLoaded = true;
                loadOpportunities();
            }

            if (
                target === "tab-investment-analysis" &&
                !investmentLoaded
            ) {
                investmentLoaded = true;
                loadInvestmentAnalysis();
            }

            if (
                target === "tab-top-movers" &&
                !moversLoaded
            ) {
                moversLoaded = true;
                loadTopMovers();
            }
        });
    });
}

function setupInvestmentDrawerTabs() {
    document.querySelectorAll(".investment-drawer-tab").forEach(button => {
        button.addEventListener("click", () => {
            const target = button.dataset.investmentPanel;

            document.querySelectorAll(".investment-drawer-tab").forEach(tab => {
                tab.classList.remove("active");
            });

            document.querySelectorAll(".investment-drawer-panel").forEach(panel => {
                panel.classList.remove("active");
            });

            button.classList.add("active");

            const panel = document.getElementById(`investment-panel-${target}`);
            if (panel) {
                panel.classList.add("active");
            }
        });
    });
}

async function loadDashboard() {

    /*
     * On démarre immédiatement les requêtes
     * qui peuvent l'être en parallèle.
     */
    const cardsPromise =
        loadCards();

    const portfolioHistoryPromise =
        window.apiAdapter.getPortfolioHistory();

    /*
     * Les analyses ont d'abord besoin
     * de la collection actuelle.
     */
    await cardsPromise;

    /*
     * Le résumé catégorie utilise maintenant
     * les historiques mis en cache par
     * loadPortfolioHistory().
     */
    await loadPortfolioHistory(
        portfolioHistoryPromise
    );

   await Promise.all([
    loadCategorySummary(),
    loadEditionSummary()
]);
}

async function loadCards() {
    const status = document.getElementById("status");
    const totalCards = document.getElementById("total-cards");
    const totalValue = document.getElementById("total-value");

    try {
        allCards = await window.apiAdapter.getCards();

        status.textContent = `${allCards.length} cartes chargées`;
        totalCards.textContent = allCards.length;

/*
 * La valeur totale officielle du portefeuille
 * sera renseignée par loadPortfolioHistory()
 * depuis portfolio-summary.json.
 */
totalValue.textContent = "-";

        populateCategories(allCards);

buildPortfolioChartFilters();
setupPortfolioChartFilterEvents();
rebuildPortfolioCardSuggestions();

setupCollectionFilters();
setupCollectionSorting();


    } catch (error) {
        console.error(error);
        status.textContent = "Erreur : " + error.message;
    }
}

function calculateSummaryPerformance(
    days,
    type,
    name
) {

    const filteredHistory =
        cachedPortfolioHistory
            .filter(row =>
                row?.date &&
                String(row.date)
                    .slice(0, 10) >=
                    MODEL_START_DATE
            )
            .sort((a, b) =>
                String(a.date)
                    .localeCompare(
                        String(b.date)
                    )
            );

    const estimatedPriceHistory =
        cachedEstimatedPriceHistory;

    const latestRow =
        filteredHistory.length
            ? filteredHistory[
                filteredHistory.length - 1
            ]
            : null;

    if (!latestRow?.date) {
        return {
            valueChange: null,
            constantChange: null
        };
    }

    const latestDate =
        String(latestRow.date)
            .slice(0, 10);

    const requestedTargetDate = shiftIsoDate(latestDate, -days);
    let targetDate = requestedTargetDate;

    /*
     * Aucun calcul ne doit traverser
     * le changement de modèle.
     */
    if (targetDate < MODEL_START_DATE) {
        return {
            valueChange: null,
            constantChange: null
        };
    }

    /*
     * Exact J-7 when available. If one (or two) daily portfolio snapshots
     * is missing, use the preceding real snapshot, never a later one.
     * The actual elapsed days and reference date are visibly labelled.
     * Other horizons retain their existing exact-date policy.
     */
    let targetRow = filteredHistory.find(row =>
        String(row.date).slice(0, 10) === requestedTargetDate
    );
    if (!targetRow && days === 7) {
        const earliest=shiftIsoDate(requestedTargetDate,-2);
        targetRow=[...filteredHistory].reverse().find(row=>{
            const date=String(row.date).slice(0,10);
            return date<requestedTargetDate&&date>=earliest;
        });
        if(targetRow)targetDate=String(targetRow.date).slice(0,10);
    }

    if (!targetRow) {
        return {
            valueChange: null,
            constantChange: null
        };
    }

    /*
     * Évolution réelle du groupe :
     * composition incluse.
     */
    const currentValues =
        type === "edition"
            ? latestRow.editionValues
            : latestRow.categoryValues;

    const previousValues =
        type === "edition"
            ? targetRow.editionValues
            : targetRow.categoryValues;

    const currentValue =
        Number(
            currentValues?.[name]
        );

    const previousValue =
        Number(
            previousValues?.[name]
        );

    const valueChange =
        Number.isFinite(currentValue) &&
        Number.isFinite(previousValue) &&
        previousValue > 0
            ? (
                (
                    currentValue -
                    previousValue
                ) /
                previousValue
            ) * 100
            : null;

    /*
     * Exemplaires ajoutés après J-N :
     * exclus du périmètre constant.
     */
    const addedAfterTargetIds =
        new Set();

    filteredHistory
        .filter(row => {
            const date =
                String(row.date)
                    .slice(0, 10);

            return (
                date > targetDate &&
                date <= latestDate
            );
        })
        .forEach(row => {

            const added =
                Array.isArray(
                    row.collectionChanges?.added
                )
                    ? row.collectionChanges.added
                    : [];

            added.forEach(card => {

                const id =
                    card?.id ??
                    card?.cardId;

                if (
                    id !== null &&
                    id !== undefined
                ) {
                    addedAfterTargetIds.add(
                        String(id)
                    );
                }
            });
        });

    /*
     * Dernier prix disponible de chaque
     * exemplaire à la date de départ.
     */
    const historicalPricesById =
        new Map();

    estimatedPriceHistory
        .filter(row =>
            row?.cardId !== null &&
            row?.cardId !== undefined &&
            row?.date &&
            String(row.date)
                .slice(0, 10) >=
                MODEL_START_DATE &&
            String(row.date)
                .slice(0, 10) <=
                targetDate
        )
        .sort((a, b) =>
            String(a.date)
                .localeCompare(
                    String(b.date)
                )
        )
        .forEach(row => {

            historicalPricesById.set(
                String(row.cardId),
                row
            );
        });

    let previousConstantValue = 0;
    let currentConstantValue = 0;
    let comparableCards = 0;

    allCards.forEach(card => {

        const cardId =
            String(card.id);

        if (
            addedAfterTargetIds.has(
                cardId
            )
        ) {
            return;
        }

        const cardGroup =
            type === "edition"
                ? String(
                    card.edition ||
                    "Édition inconnue"
                ).trim()
                : String(
                    card.categorie ||
                    "Non classé"
                ).trim();

        if (cardGroup !== name) {
            return;
        }

        const historicalRow =
            historicalPricesById.get(
                cardId
            );

        if (!historicalRow) {
            return;
        }

        let estimatedByCondition =
            historicalRow
                .estimatedByCondition;

        if (
            typeof estimatedByCondition ===
            "string"
        ) {
            try {
                estimatedByCondition =
                    JSON.parse(
                        estimatedByCondition
                    );
            } catch {
                estimatedByCondition = {};
            }
        }

        const condition =
            String(
                card.etat || "NM"
            ).toUpperCase();

        const historicalPrice =
            Number(
                estimatedByCondition?.[
                    condition
                ] ??
                estimatedByCondition?.NM ??
                historicalRow
                    .estimatedConditionPrice ??
                historicalRow
                    .estimatedPrice
            );

        const currentPrice =
            Number(
                getEstimatedConditionPrice(
                    card
                )
            );

        if (
            !Number.isFinite(
                historicalPrice
            ) ||
            !Number.isFinite(
                currentPrice
            )
        ) {
            return;
        }

        previousConstantValue +=
            historicalPrice;

        currentConstantValue +=
            currentPrice;

        comparableCards += 1;
    });

    const constantChange =
        comparableCards > 0 &&
        previousConstantValue > 0
            ? (
                (
                    currentConstantValue -
                    previousConstantValue
                ) /
                previousConstantValue
            ) * 100
            : null;

    return {
        valueChange,
        constantChange,
        referenceDate: targetDate,
        requestedDays: days,
        actualDays: Math.round((Date.parse(latestDate)-Date.parse(targetDate))/86400000)
    };
}

async function loadCategorySummary() {

    const tbody =
        document.getElementById(
            "category-summary-body"
        );

    if (!tbody) {
        return;
    }

    try {

        /*
         * Les performances par catégorie sont
         * calculées côté backend à périmètre constant.
         */
        const categorySummary =
            await window.apiAdapter
                .getCategorySummary();

        const totalPortfolioValue =
    calculateCardsValue(allCards);

const rows =
    Array.isArray(categorySummary)
        ? categorySummary.map(row => {

            const category =
                String(
                    row.categorie ||
                    row.category ||
                    "Non classé"
                ).trim();

            /*
             * On retrouve les cartes actuelles
             * appartenant à cette catégorie.
             */
            const categoryCards =
                allCards.filter(card =>
                    String(
                        card.categorie ||
                        "Non classé"
                    ).trim() === category
                );

            const prices =
                categoryCards
                    .map(card =>
                        Number(
                            getEstimatedConditionPrice(
                                card
                            )
                        )
                    )
                    .filter(Number.isFinite);

            const totalValue =
                prices.reduce(
                    (sum, value) =>
                        sum + value,
                    0
                );

            const weight =
                totalPortfolioValue > 0
                    ? (
                        totalValue /
                        totalPortfolioValue
                    ) * 100
                    : null;

            const cardsOver20 =
                prices.filter(
                    value => value >= 20
                ).length;

            const cardsOver50 =
                prices.filter(
                    value => value >= 50
                ).length;

            const cardsOver100 =
    prices.filter(value => value >= 100).length;

const cardsOver250 =
    prices.filter(value => value >= 250).length;

            const performances =
    Object.fromEntries(
        SUMMARY_PERFORMANCE_PERIODS.map(
            period => [
                period.key,
                calculateSummaryPerformance(
                    period.days,
                    "category",
                    category
                )
            ]
        )
    );

return {
    ...row,

    category,

    cardsCount:
        categoryCards.length,

    totalValue,
    weight,
    cardsOver20,
cardsOver50,
cardsOver100,
cardsOver250,

    performances
};
        })
        : [];

        /*
         * Catégories les plus importantes
         * financièrement en premier.
         */
        rows.sort(
            (a, b) =>
                Number(b.totalValue || 0) -
                Number(a.totalValue || 0)
        );

const formatPerformanceCell = performance => {
        const total = performance?.valueChange == null || !Number.isFinite(Number(performance.valueChange))
            ? null : Number(performance.valueChange);
        const constant = performance?.constantChange == null || !Number.isFinite(Number(performance.constantChange))
            ? null : Number(performance.constantChange);
        const principal = constant !== null ? constant : total;
        const tone = value => value === null ? '' : value >= 0 ? 'score-positive' : 'score-negative';
        const strongVariation = principal !== null && Math.abs(principal) >= 10;
        const emphasis = strongVariation ? (principal >= 0 ? ' mtg-perf-strong-up' : ' mtg-perf-strong-down') : '';
        const identical = constant !== null && total !== null && Math.abs(constant - total) < 0.005;
        const actualDays = performance?.actualDays;
        const alternative = principal!==null&&Number.isInteger(actualDays)&&actualDays!==performance?.requestedDays;
        const referenceNote = alternative ? `<small class="mtg-performance-reference" title="Date cible absente ; dernier relevé réel antérieur : ${escapeHtml(performance.referenceDate)}">Réf. ${escapeHtml(performance.referenceDate.slice(8,10)+"/"+performance.referenceDate.slice(5,7))} · ${actualDays} j</small>` : "";
        return `<td class="mtg-performance-td"><div class="mtg-performance-box${emphasis}">
            <div class="mtg-performance-main ${tone(principal)}">${principal === null ? '-' : `<strong>${formatPercent(principal)}</strong>`}</div>
            ${constant !== null && total !== null && !identical ? `<small class="mtg-performance-total ${tone(total)}">Total&nbsp;${formatPercent(total)}</small>` : ''}
            ${referenceNote}
        </div></td>`;
    };
    
        tbody.innerHTML =
            rows
                .map(row => {

                    return `
                        <tr>

                            <td>
                                <strong>
                                    ${
                                        mtgCategoryLabel(
                                            row.category ||
                                            "Non classé"
                                        )
                                    }
                                </strong>
                            </td>

                            <td>
                                ${
                                    Number(
                                        row.cardsCount || 0
                                    )
                                }
                            </td>

                            <td class="price">
                                ${
                                    formatEuro(
                                        Number(
                                            row.totalValue || 0
                                        )
                                    )
                                }
                            </td>

                            <td>
                                ${
                                    formatSimplePercent(
                                        row.weight
                                    )
                                }
                            </td>

                            ${
    SUMMARY_PERFORMANCE_PERIODS
        .map(period =>
            formatPerformanceCell(
                row.performances?.[
                    period.key
                ]
            )
        )
        .join("")
}

                            <td>
                                ${
                                    Number(
                                        row.cardsOver20 || 0
                                    )
                                }
                            </td>

                            <td>
                                ${
                                    Number(
                                        row.cardsOver50 || 0
                                    )
                                }
                            </td>

                            <td>
    ${Number(row.cardsOver100 || 0)}
</td>

<td>
    ${Number(row.cardsOver250 || 0)}
</td>

                        </tr>
                    `;

                })
                .join("");

    } catch (error) {

        console.error(error);

        tbody.innerHTML = `
            <tr>
                <td colspan="12">
                    Erreur :
                    ${escapeHtml(error.message)}
                </td>
            </tr>
        `;

    }
}

async function loadEditionSummary() {

    const tbody =
        document.getElementById(
            "edition-summary-body"
        );

    if (!tbody) {
        return;
    }

    try {

        const totalPortfolioValue =
            calculateCardsValue(allCards);

        /*
         * Les éditions sont construites directement
         * depuis la collection actuelle.
         */
        const editions =
            [...new Set(
                allCards
                    .map(card =>
                        String(
                            card.edition ||
                            "Édition inconnue"
                        ).trim()
                    )
                    .filter(Boolean)
            )];

        const rows =
            editions.map(edition => {

                const editionCards =
                    allCards.filter(card =>
                        String(
                            card.edition ||
                            "Édition inconnue"
                        ).trim() === edition
                    );

                const prices =
                    editionCards
                        .map(card =>
                            Number(
                                getEstimatedConditionPrice(
                                    card
                                )
                            )
                        )
                        .filter(Number.isFinite);

                const totalValue =
                    prices.reduce(
                        (sum, value) =>
                            sum + value,
                        0
                    );

                const weight =
                    totalPortfolioValue > 0
                        ? (
                            totalValue /
                            totalPortfolioValue
                        ) * 100
                        : null;

                const cardsOver20 =
                    prices.filter(
                        value => value >= 20
                    ).length;

                const cardsOver50 =
                    prices.filter(
                        value => value >= 50
                    ).length;

                const cardsOver100 =
    prices.filter(value => value >= 100).length;

const cardsOver250 =
    prices.filter(value => value >= 250).length;

                const performances =
                    Object.fromEntries(
                        SUMMARY_PERFORMANCE_PERIODS.map(
                            period => [
                                period.key,
                                calculateSummaryPerformance(
                                    period.days,
                                    "edition",
                                    edition
                                )
                            ]
                        )
                    );

                return {
                    edition,
                    cardsCount:
                        editionCards.length,
                    totalValue,
                    weight,
cardsOver20,
cardsOver50,
cardsOver100,
cardsOver250,
performances
                };
            });

        /*
         * Éditions ayant le plus de valeur
         * en premier.
         */
        rows.sort(
            (a, b) =>
                Number(b.totalValue || 0) -
                Number(a.totalValue || 0)
        );

const formatPerformanceCell = performance => {
        const total = performance?.valueChange == null || !Number.isFinite(Number(performance.valueChange))
            ? null : Number(performance.valueChange);
        const constant = performance?.constantChange == null || !Number.isFinite(Number(performance.constantChange))
            ? null : Number(performance.constantChange);
        const principal = constant !== null ? constant : total;
        const tone = value => value === null ? '' : value >= 0 ? 'score-positive' : 'score-negative';
        const strongVariation = principal !== null && Math.abs(principal) >= 10;
        const emphasis = strongVariation ? (principal >= 0 ? ' mtg-perf-strong-up' : ' mtg-perf-strong-down') : '';
        const identical = constant !== null && total !== null && Math.abs(constant - total) < 0.005;
        const actualDays = performance?.actualDays;
        const alternative = principal!==null&&Number.isInteger(actualDays)&&actualDays!==performance?.requestedDays;
        const referenceNote = alternative ? `<small class="mtg-performance-reference" title="Date cible absente ; dernier relevé réel antérieur : ${escapeHtml(performance.referenceDate)}">Réf. ${escapeHtml(performance.referenceDate.slice(8,10)+"/"+performance.referenceDate.slice(5,7))} · ${actualDays} j</small>` : "";
        return `<td class="mtg-performance-td"><div class="mtg-performance-box${emphasis}">
            <div class="mtg-performance-main ${tone(principal)}">${principal === null ? '-' : `<strong>${formatPercent(principal)}</strong>`}</div>
            ${constant !== null && total !== null && !identical ? `<small class="mtg-performance-total ${tone(total)}">Total&nbsp;${formatPercent(total)}</small>` : ''}
            ${referenceNote}
        </div></td>`;
    };

        tbody.innerHTML =
            rows
                .map(row => `
                    <tr>

                        <td>
                            <strong>
                                ${
                                    mtgEditionLabel(row.edition || "Édition inconnue")
                                }
                            </strong>
                        </td>

                        <td>
                            ${Number(row.cardsCount || 0)}
                        </td>

                        <td class="price">
                            ${
                                formatEuro(
                                    Number(
                                        row.totalValue || 0
                                    )
                                )
                            }
                        </td>

                        <td>
                            ${
                                formatSimplePercent(
                                    row.weight
                                )
                            }
                        </td>

                        ${
                            SUMMARY_PERFORMANCE_PERIODS
                                .map(period =>
                                    formatPerformanceCell(
                                        row.performances?.[
                                            period.key
                                        ]
                                    )
                                )
                                .join("")
                        }

                        <td>
                            ${Number(row.cardsOver20 || 0)}
                        </td>

                        <td>
                            ${Number(row.cardsOver50 || 0)}
                        </td>

                        <td>
    ${Number(row.cardsOver100 || 0)}
</td>

<td>
    ${Number(row.cardsOver250 || 0)}
</td>

                    </tr>
                `)
                .join("");

    } catch (error) {

        console.error(error);

        tbody.innerHTML = `
            <tr>
                <td colspan="14">
                    Erreur :
                    ${escapeHtml(error.message)}
                </td>
            </tr>
        `;
    }
}

function getMedianValue(values) {

    const sorted =
        values
            .map(Number)
            .filter(
                Number.isFinite
            )
            .sort(
                (a, b) =>
                    a - b
            );


    if (!sorted.length) {
        return 0;
    }


    const middle =
        Math.floor(
            sorted.length / 2
        );


    if (
        sorted.length % 2 === 0
    ) {

        return (
            sorted[middle - 1] +
            sorted[middle]
        ) / 2;

    }


    return sorted[middle];

}


function formatSimplePercent(value) {

    if (
        value === null ||
        value === undefined ||
        !Number.isFinite(
            Number(value)
        )
    ) {

        return "-";

    }


    return `${
        Number(value)
            .toLocaleString(
                "fr-FR",
                {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 2
                }
            )
    } %`;

}


function calculateCurrentValueBuckets(
    cards = allCards
) {

    const buckets =
        VALUE_BUCKETS.map(
            bucket => ({
                ...bucket,
                count: 0,
                totalValue: 0
            })
        );


    cards.forEach(card => {

        const price =
            Number(
                getEstimatedConditionPrice(
                    card
                )
            );


        if (!Number.isFinite(price)) {
            return;
        }


        const bucket =
            buckets.find(
                item =>
                    price >= item.min &&
                    price < item.max
            );


        if (!bucket) {
            return;
        }


        bucket.count += 1;

        bucket.totalValue +=
            price;

    });


    return buckets;

}

function buildValuePriceSnapshots(
    estimatedPriceHistory,
    cards = allCards
) {

    const filteredEstimatedPriceHistory =
        Array.isArray(estimatedPriceHistory)
            ? estimatedPriceHistory.filter(row =>
                row?.date &&
                String(row.date).slice(0, 10) >= MODEL_START_DATE
            )
            : [];

    /*
     * On travaille uniquement avec les cartes
     * actuellement identifiables dans la collection.
     */
    const ownedCardIds =
    new Set(
        cards
                .map(card => card.id)
                .filter(
                    id =>
                        id !== null &&
                        id !== undefined
                )
                .map(String)
        );

    const rowsByDate =
        new Map();

    filteredEstimatedPriceHistory
        .filter(row =>
            row?.cardId !== null &&
            row?.cardId !== undefined
        )
        .filter(row =>
            ownedCardIds.has(
                String(row.cardId)
            )
        )
        .forEach(row => {

            const date =
                String(row.date)
                    .slice(0, 10);


            const price =
                Number(
                    row.estimatedPrice
                );


            if (!Number.isFinite(price)) {
                return;
            }


            if (!rowsByDate.has(date)) {

                rowsByDate.set(
                    date,
                    new Map()
                );

            }


            rowsByDate
                .get(date)
                .set(
                    String(row.cardId),
                    price
                );

        });


    const dates =
        [...rowsByDate.keys()]
            .sort();


    const latestPrices =
        new Map();


    return dates.map(date => {

        rowsByDate
            .get(date)
            .forEach(
                (
                    price,
                    cardId
                ) => {

                    latestPrices.set(
                        cardId,
                        price
                    );

                }
            );


        /*
         * Important :
         * une nouvelle Map est créée pour chaque date.
         */
        return {
            date,
            prices:
                new Map(
                    latestPrices
                )
        };

    });

}

function shiftIsoDate(
    isoDate,
    days
) {

    const [
        year,
        month,
        day
    ] =
        String(isoDate)
            .split("-")
            .map(Number);


    const date =
        new Date(
            Date.UTC(
                year,
                month - 1,
                day
            )
        );


    date.setUTCDate(
        date.getUTCDate() +
        days
    );


    return date
        .toISOString()
        .slice(0, 10);

}

function formatShortPortfolioDate(
    isoDate
) {

    if (!isoDate) {
        return "-";
    }


    const [
        year,
        month,
        day
    ] =
        String(isoDate)
            .slice(0, 10)
            .split("-")
            .map(Number);


    if (
        !year ||
        !month ||
        !day
    ) {
        return String(isoDate);
    }


    return new Intl.DateTimeFormat(
        "fr-FR",
        {
            day: "2-digit",
            month: "short",
            year: "numeric",
            timeZone: "UTC"
        }
    ).format(
        new Date(
            Date.UTC(
                year,
                month - 1,
                day
            )
        )
    );

}

function getValueMigrationSnapshots(
    snapshots,
    period
) {

    if (!snapshots.length) {
        return {
            start: null,
            end: null
        };
    }


    const end =
        snapshots[
            snapshots.length - 1
        ];


    if (period === "all") {

        return {
            start:
                snapshots[0],
            end
        };

    }


    const days =
        Number(period);

    if (!isModelPeriodAvailable(days)) {
    return {
        start: null,
        end
    };
}


    const targetDate =
        shiftIsoDate(
            end.date,
            -days
        );


    /*
     * Dernier snapshot disponible
     * à la date cible ou avant.
     */
    let start =
        snapshots[0];


    snapshots.forEach(snapshot => {

        if (
            snapshot.date <=
            targetDate
        ) {

            start =
                snapshot;

        }

    });


    return {
        start,
        end
    };

}
function calculateValueMigrations(
    snapshots,
    period
) {

    const {
        start,
        end
    } =
        getValueMigrationSnapshots(
            snapshots,
            period
        );


    if (!start || !end) {

        return null;

    }


    const bucketIndex =
        new Map(
            VALUE_BUCKETS.map(
                (
                    bucket,
                    index
                ) => [
                    bucket.key,
                    index
                ]
            )
        );


    const matrix =
        VALUE_BUCKETS.map(
            () =>
                VALUE_BUCKETS.map(
                    () => 0
                )
        );


    const bucketFlows =
        Object.fromEntries(
            VALUE_BUCKETS.map(
                bucket => [
                    bucket.key,
                    {
                        incoming: 0,
                        outgoing: 0,
                        net: 0
                    }
                ]
            )
        );


    const migrations =
        [];


    let comparableCards = 0;
    let stableCards = 0;
    let upwardMoves = 0;
    let downwardMoves = 0;


    /*
     * Point fondamental :
     *
     * on parcourt les cartes présentes
     * AU DÉBUT de la période.
     *
     * Si elles n'existent pas à la fin,
     * elles sont ignorées.
     *
     * Les nouvelles cartes qui n'existaient
     * pas au début ne sont donc JAMAIS comptées.
     */
    start.prices.forEach(
        (
            startPrice,
            cardId
        ) => {

            if (
                !end.prices.has(
                    cardId
                )
            ) {

                return;

            }


            const endPrice =
                end.prices.get(
                    cardId
                );


            const startBucket =
                getValueBucket(
                    startPrice
                );


            const endBucket =
                getValueBucket(
                    endPrice
                );


            if (
                !startBucket ||
                !endBucket
            ) {

                return;

            }


            comparableCards += 1;


            const fromIndex =
                bucketIndex.get(
                    startBucket.key
                );


            const toIndex =
                bucketIndex.get(
                    endBucket.key
                );


            /*
 * Même tranche :
 * ce n'est PAS une migration.
 */
if (
    startBucket.key ===
    endBucket.key
) {

    stableCards += 1;

    return;

}


/*
 * On renseigne la matrice uniquement
 * pour une vraie migration.
 */
matrix[
    fromIndex
][
    toIndex
] += 1;


            const direction =
                toIndex > fromIndex
                    ? "up"
                    : "down";


            if (direction === "up") {

                upwardMoves += 1;

            } else {

                downwardMoves += 1;

            }


            bucketFlows[
                startBucket.key
            ].outgoing += 1;


            bucketFlows[
                endBucket.key
            ].incoming += 1;


            const card =
    allCards.find(
        currentCard =>
            String(
                currentCard.id
            ) ===
            String(
                cardId
            )
    );


migrations.push({

    cardId,

    cardName:
        card?.nomCarte ||
        `Carte ${cardId}`,

    edition:
        card?.edition ||
        "",

    langue:
        card?.langue ||
        "",

    etat:
        card?.etat ||
        "",

    categorie:
        card?.categorie ||
        "",

    imageUrl:
        card?.imageUrl ||
        "",

    startPrice,
    endPrice,

    fromKey:
        startBucket.key,

    fromLabel:
        startBucket.label,

    toKey:
        endBucket.key,

    toLabel:
        endBucket.label,

    direction

});

        }
    );


    Object.values(
        bucketFlows
    ).forEach(flow => {

        flow.net =
            flow.incoming -
            flow.outgoing;

    });


    /*
     * Franchissements de seuil.
     */
    const thresholdCrossings =
        VALUE_MIGRATION_THRESHOLDS
            .map(threshold => {

                let up = 0;
                let down = 0;


                start.prices.forEach(
                    (
                        startPrice,
                        cardId
                    ) => {

                        if (
                            !end.prices.has(
                                cardId
                            )
                        ) {

                            return;

                        }


                        const endPrice =
                            end.prices.get(
                                cardId
                            );


                        if (
                            startPrice < threshold &&
                            endPrice >= threshold
                        ) {

                            up += 1;

                        }


                        if (
                            startPrice >= threshold &&
                            endPrice < threshold
                        ) {

                            down += 1;

                        }

                    }
                );


                return {
                    threshold,
                    up,
                    down,
                    net:
                        up - down
                };

            });


    return {

        start,
        end,

        comparableCards,
        stableCards,

        upwardMoves,
        downwardMoves,

        momentum:
            upwardMoves -
            downwardMoves,

        migrations,

        matrix,

        bucketFlows,

        thresholdCrossings

    };

}

function buildValueMigrationSeries(
    snapshots,
    startSnapshot
) {

    if (
        !startSnapshot ||
        !snapshots.length
    ) {

        return [];

    }


    const bucketIndex =
        new Map(
            VALUE_BUCKETS.map(
                (
                    bucket,
                    index
                ) => [
                    bucket.key,
                    index
                ]
            )
        );


    return snapshots
        .filter(snapshot =>
            snapshot.date >=
            startSnapshot.date
        )
        .map(snapshot => {

            let up = 0;
            let down = 0;
            let comparable = 0;


            startSnapshot
                .prices
                .forEach(
                    (
                        startPrice,
                        cardId
                    ) => {

                        /*
                         * Carte absente à cette date :
                         * non comparable.
                         *
                         * Les nouvelles acquisitions
                         * ne peuvent pas arriver ici.
                         */
                        if (
                            !snapshot
                                .prices
                                .has(
                                    cardId
                                )
                        ) {

                            return;

                        }


                        const currentPrice =
                            snapshot
                                .prices
                                .get(
                                    cardId
                                );


                        const startBucket =
                            getValueBucket(
                                startPrice
                            );


                        const currentBucket =
                            getValueBucket(
                                currentPrice
                            );


                        if (
                            !startBucket ||
                            !currentBucket
                        ) {

                            return;

                        }


                        comparable += 1;


                        const startIndex =
                            bucketIndex.get(
                                startBucket.key
                            );


                        const currentIndex =
                            bucketIndex.get(
                                currentBucket.key
                            );


                        if (
                            currentIndex >
                            startIndex
                        ) {

                            up += 1;

                        }


                        if (
                            currentIndex <
                            startIndex
                        ) {

                            down += 1;

                        }

                    }
                );


            return {

                date:
                    snapshot.date,

                up,
                down,
                comparable,

                momentum:
                    up - down

            };

        });

}

function renderValueDistribution(
    estimatedPriceHistory
) {

    const body =
        document.getElementById(
            "value-bucket-body"
        );


    if (!body) {
        return;
    }

        const distributionCards =
    allCards.filter(card => {

        const category =
            String(card.categorie || "").trim();

        const edition =
            String(card.edition || "").trim();

        const categoryMatches =
            !selectedPortfolioCategory ||
            category === selectedPortfolioCategory;

        const editionMatches =
            !selectedPortfolioEdition ||
            edition === selectedPortfolioEdition;

        return (
            categoryMatches &&
            editionMatches
        );
    });


    const buckets =
    calculateCurrentValueBuckets(
        distributionCards
    );

    const snapshots =
    buildValuePriceSnapshots(
        estimatedPriceHistory,
        distributionCards
    );


const periodSelect =
    document.getElementById(
        "value-migration-period"
    );


const period =
    periodSelect?.value ||
    "all";


const migrationAnalysis =
    calculateValueMigrations(
        snapshots,
        period
    );


const migrationSeries =
    migrationAnalysis
        ? buildValueMigrationSeries(
            snapshots,
            migrationAnalysis.start
        )
        : [];


    const totalCards =
        buckets.reduce(
            (sum, bucket) =>
                sum + bucket.count,
            0
        );


    const totalValue =
        buckets.reduce(
            (sum, bucket) =>
                sum + bucket.totalValue,
            0
        );





    const maxCount =
        Math.max(
            1,
            ...buckets.map(
                bucket =>
                    bucket.count
            )
        );


    body.innerHTML =
        buckets
            .map(bucket => {

                const cardsPct =
                    totalCards > 0
                        ? (
                            bucket.count /
                            totalCards
                        ) * 100
                        : 0;


                const valuePct =
                    totalValue > 0
                        ? (
                            bucket.totalValue /
                            totalValue
                        ) * 100
                        : 0;


                const flow =
    migrationAnalysis
        ?.bucketFlows
        ?.[bucket.key];


const change =
    flow
        ? flow.net
        : null;


                const changeClass =
                    change === null ||
                    change === 0

                        ? ""

                        : change > 0
                            ? "score-positive"
                            : "score-negative";


                return `
                    <div class="value-bucket-row">

                        <div class="value-bucket-label">
                            ${bucket.label}
                        </div>

                        <div>
                            <strong>
                                ${bucket.count}
                            </strong>
                        </div>

                        <div>
                            ${
                                formatSimplePercent(
                                    cardsPct
                                )
                            }
                        </div>

                        <div class="price">
                            ${
                                formatEuro(
                                    bucket.totalValue
                                )
                            }
                        </div>

                        <div>
                            ${
                                formatSimplePercent(
                                    valuePct
                                )
                            }
                        </div>

                        <div class="${changeClass}">
                            ${
                                change === null
                                    ? "-"
                                    : change > 0
                                        ? `+${change}`
                                        : String(change)
                            }
                        </div>

                        <div>

                            <div class="value-bucket-bar">

                                <span
                                    style="
                                        width:
                                        ${
                                            (
                                                bucket.count /
                                                maxCount *
                                                100
                                            ).toFixed(1)
                                        }%
                                    "
                                ></span>

                            </div>

                        </div>

                    </div>
                `;

            })
            .join("");


    renderValueDistributionKpis(
    buckets,
    distributionCards
);


    renderValueMigrationChart(
    migrationSeries
);


renderValueMigrationInsights(
    migrationAnalysis
);


renderValueMigrationRoutes(
    migrationAnalysis
);

if (
    periodSelect &&
    !periodSelect.dataset.migrationBound
) {

    periodSelect.dataset.migrationBound =
        "true";


    periodSelect.addEventListener(
        "change",
        () => {

            renderValueDistribution(
                cachedEstimatedPriceHistory
            );

        }
    );

}

}

function renderValueDistributionKpis(
    buckets,
    cards = allCards
) {

    const prices =
        cards
            .map(card =>
                Number(
                    getEstimatedConditionPrice(
                        card
                    )
                )
            )
            .filter(
                Number.isFinite
            )
            .sort(
                (a, b) =>
                    a - b
            );


    const median =
        getMedianValue(
            prices
        );


    const over50 =
        prices.filter(
            price =>
                price >= 50
        ).length;


    const over100 =
        prices.filter(
            price =>
                price >= 100
        ).length;


    const total =
        prices.length;


    const medianElement =
        document.getElementById(
            "value-bucket-median"
        );

    const over50Element =
        document.getElementById(
            "value-bucket-50"
        );

    const over100Element =
        document.getElementById(
            "value-bucket-100"
        );


    if (medianElement) {

        medianElement.textContent =
            formatEuro(
                median
            );

    }


    if (over50Element) {

        over50Element.innerHTML =
            `
                ${over50}
                <small>
                    ${
                        formatSimplePercent(
                            total
                                ? over50 /
                                    total *
                                    100
                                : 0
                        )
                    }
                </small>
            `;

    }


    if (over100Element) {

        over100Element.innerHTML =
            `
                ${over100}
                <small>
                    ${
                        formatSimplePercent(
                            total
                                ? over100 /
                                    total *
                                    100
                                : 0
                        )
                    }
                </small>
            `;

    }

}

function renderValueMigrationChart(
    series
) {

    const canvas =
        document.getElementById(
            "valueBucketChart"
        );


    if (
        !canvas ||
        !series.length
    ) {

        return;

    }


    if (valueBucketChart) {

        valueBucketChart.destroy();

        valueBucketChart =
            null;

    }


    valueBucketChart =
        new Chart(
            canvas,
            {

                type: "line",

                data: {

                    labels:
                        series.map(
                            row =>
                                row.date
                        ),

                    datasets: [

                        {

                            label:
                                "Montées de tranche",

                            data:
                                series.map(
                                    row =>
                                        row.up
                                ),

                            borderColor:
                                "#5ee38a",

                            backgroundColor:
                                "#5ee38a",

                            borderWidth:
                                2.5,

                            pointRadius:
                                0,

                            pointHoverRadius:
                                4,

                            tension:
                                0.2,

                            fill:
                                false

                        },


                        {

                            label:
                                "Baisses de tranche",

                            data:
                                series.map(
                                    row =>
                                        row.down
                                ),

                            borderColor:
                                "#ff6b6b",

                            backgroundColor:
                                "#ff6b6b",

                            borderWidth:
                                2.5,

                            pointRadius:
                                0,

                            pointHoverRadius:
                                4,

                            tension:
                                0.2,

                            fill:
                                false

                        }

                    ]

                },


                options: {

                    responsive:
                        true,

                    maintainAspectRatio:
                        false,

                    interaction: {
                        mode: "index",
                        intersect: false
                    },


                    plugins: {

                        tooltip: {

                            callbacks: {

                                afterBody(
                                    contexts
                                ) {

                                    if (
                                        !contexts.length
                                    ) {

                                        return "";

                                    }


                                    const index =
                                        contexts[0]
                                            .dataIndex;


                                    const row =
                                        series[index];


                                    const sign =
                                        row.momentum > 0
                                            ? "+"
                                            : "";


                                    return (
                                        `Solde : ${sign}` +
                                        `${row.momentum}`
                                    );

                                }

                            }

                        },


                        legend: {

                            labels: {

                                color:
                                    "#c8d0df",

                                boxWidth:
                                    10,

                                usePointStyle:
                                    true

                            }

                        }

                    },


                    scales: {

                        x: {

                            ticks: {
                                color:
                                    "#8e96a8",
                                maxTicksLimit:
                                    8
                            },

                            grid: {
                                color:
                                    "rgba(255,255,255,.04)"
                            }

                        },


                        y: {

                            beginAtZero:
                                true,

                            ticks: {
                                color:
                                    "#8e96a8",
                                precision:
                                    0
                            },

                            grid: {
                                color:
                                    "rgba(255,255,255,.06)"
                            },

                            title: {
                                display:
                                    true,

                                text:
                                    "Nombre de cartes",

                                color:
                                    "#8e96a8"
                            }

                        }

                    }

                }

            }
        );

}

function renderValueMigrationInsights(
    analysis
) {

    const container =
        document.getElementById(
            "value-bucket-insights"
        );


    if (!container) {
        return;
    }


    if (!analysis) {

        container.innerHTML =
            `
                <div class="value-insight-row">
                    Historique insuffisant
                </div>
            `;

        return;

    }


    const usefulThresholds =
        analysis
            .thresholdCrossings
            .filter(row =>
                [
                    1,
                    2,
                    5,
                    10,
                    20,
                    50,
                    100
                ].includes(
                    row.threshold
                )
            );


    container.innerHTML = `

        <div class="migration-period-summary">

            ${
                formatShortPortfolioDate(
                    analysis.start.date
                )
            }

            →

            ${
                formatShortPortfolioDate(
                    analysis.end.date
                )
            }

        </div>


        ${
            usefulThresholds
                .map(row => {

                    const cssClass =
                        row.net > 0
                            ? "score-positive"
                            : row.net < 0
                                ? "score-negative"
                                : "";


                    const sign =
                        row.net > 0
                            ? "+"
                            : "";


                    return `

                        <div class="value-insight-row">

                            <span>
                                Seuil ${row.threshold} €
                            </span>

                            <strong class="${cssClass}">

                                ${sign}${row.net}

                                <small>
                                    ${row.up} ↑ /
                                    ${row.down} ↓
                                </small>

                            </strong>

                        </div>

                    `;

                })
                .join("")
        }

    `;

}

function renderValueMigrationRoutes(
    analysis
) {

    const container =
        document.getElementById(
            "migration-routes-body"
        );


    if (
        !container ||
        !analysis
    ) {
        return;
    }


    /*
     * Regroupement :
     *
     * tranche de départ
     *   -> destinations vers le bas
     *   -> destinations vers le haut
     */
    const routesByBucket =
        new Map();


    VALUE_BUCKETS.forEach(
        bucket => {

            routesByBucket.set(
                bucket.key,
                {
                    bucket,
                    down: new Map(),
                    up: new Map()
                }
            );

        }
    );


    analysis.migrations
        .forEach(
            migration => {

                const source =
                    routesByBucket.get(
                        migration.fromKey
                    );


                if (!source) {
                    return;
                }


                const targetMap =
                    migration.direction === "up"
                        ? source.up
                        : source.down;


                if (
                    !targetMap.has(
                        migration.toKey
                    )
                ) {

                    targetMap.set(
                        migration.toKey,
                        {
                            fromKey:
                                migration.fromKey,

                            toKey:
                                migration.toKey,

                            fromLabel:
                                migration.fromLabel,

                            toLabel:
                                migration.toLabel,

                            direction:
                                migration.direction,

                            cards: []
                        }
                    );

                }


                targetMap
                    .get(
                        migration.toKey
                    )
                    .cards
                    .push(
                        migration
                    );

            }
        );


    const bucketOrder =
        new Map(
            VALUE_BUCKETS.map(
                (
                    bucket,
                    index
                ) => [
                    bucket.key,
                    index
                ]
            )
        );


    function renderDirection(
        routeMap,
        direction
    ) {

        const routes =
            [...routeMap.values()]
                .sort(
                    (a, b) =>
                        (
                            bucketOrder.get(
                                a.toKey
                            ) ?? 999
                        ) -
                        (
                            bucketOrder.get(
                                b.toKey
                            ) ?? 999
                        )
                );


        if (!routes.length) {

            return `
                <span class="migration-zero">
                    0
                </span>
            `;

        }


        return routes
            .map(route => {

                const count =
                    route.cards.length;


                const key =
                    `${route.fromKey}__${route.toKey}`;


                return `

                    <button
                        type="button"
                        class="
                            migration-route-chip
                            ${
                                direction === "up"
                                    ? "migration-route-chip-up"
                                    : "migration-route-chip-down"
                            }
                        "
                        data-migration-route="${key}"
                    >

                        → ${route.toLabel}

                        <strong>
                            ${count}
                        </strong>

                    </button>

                `;

            })
            .join("");

    }


    container.innerHTML =
        VALUE_BUCKETS
            .map(bucket => {

                const row =
                    routesByBucket.get(
                        bucket.key
                    );


                return `

                    <div class="migration-routes-row">

                        <div class="migration-start-bucket">
                            ${bucket.label}
                        </div>


                        <div class="migration-routes-cell">
                            ${
                                renderDirection(
                                    row.down,
                                    "down"
                                )
                            }
                        </div>


                        <div class="migration-routes-cell">
                            ${
                                renderDirection(
                                    row.up,
                                    "up"
                                )
                            }
                        </div>

                    </div>

                `;

            })
            .join("");


    /*
     * On reconstruit l'index utilisé
     * pour afficher les cartes au clic.
     */
    const routeIndex =
        new Map();


    routesByBucket
        .forEach(row => {

            [
                ...row.down.values(),
                ...row.up.values()
            ]
                .forEach(route => {

                    const key =
                        `${route.fromKey}__${route.toKey}`;

                    routeIndex.set(
                        key,
                        route
                    );

                });

        });


    container
        .querySelectorAll(
            "[data-migration-route]"
        )
        .forEach(button => {

            button.addEventListener(
                "click",
                () => {

                    const route =
                        routeIndex.get(
                            button.dataset
                                .migrationRoute
                        );


                    if (route) {

                        renderMigrationCardDetails(
                            route
                        );

                    }

                }
            );

        });

}

function renderMigrationCardDetails(
    group
) {

    const container =
        document.getElementById(
            "migration-card-details"
        );


    if (!container) {
        return;
    }


    /*
     * Regroupe les exemplaires strictement identiques.
     *
     * Exemple :
     * Ancient Tomb Tempest FR NM x2
     *
     * devient une seule ligne avec quantité 2.
     */
    const groupedCards =
        new Map();


    group.cards.forEach(card => {

        const key = [
            card.cardName,
            card.edition,
            card.langue,
            card.etat,
            card.categorie,
            Number(card.startPrice).toFixed(4),
            Number(card.endPrice).toFixed(4)
        ].join("||");


        if (!groupedCards.has(key)) {

            groupedCards.set(
                key,
                {
                    ...card,
                    quantity: 0
                }
            );

        }


        groupedCards.get(key)
            .quantity += 1;

    });


    const cards =
        [...groupedCards.values()]
            .sort(
                (a, b) => {

                    const changeA =
                        a.startPrice > 0
                            ? Math.abs(
                                (
                                    a.endPrice -
                                    a.startPrice
                                ) /
                                a.startPrice
                            )
                            : 0;


                    const changeB =
                        b.startPrice > 0
                            ? Math.abs(
                                (
                                    b.endPrice -
                                    b.startPrice
                                ) /
                                b.startPrice
                            )
                            : 0;


                    return (
                        changeB -
                        changeA
                    );

                }
            );


    /*
     * Seuil principal franchi.
     *
     * Montée :
     * destination.min
     *
     * Baisse :
     * tranche de départ.min
     */
    const fromBucket =
        VALUE_BUCKETS.find(
            bucket =>
                bucket.key ===
                group.fromKey
        );


    const toBucket =
        VALUE_BUCKETS.find(
            bucket =>
                bucket.key ===
                group.toKey
        );


    let threshold = null;


    if (
        group.direction === "up" &&
        Number.isFinite(
            toBucket?.min
        )
    ) {

        threshold =
            toBucket.min;

    }


    if (
        group.direction === "down" &&
        Number.isFinite(
            fromBucket?.min
        )
    ) {

        threshold =
            fromBucket.min;

    }





    container.innerHTML = `

        <div class="migration-detail-heading">

            <div>

                <strong class="${
                    group.direction === "up"
                        ? "score-positive"
                        : "score-negative"
                }">

                    ${
                        group.direction ===
                        "up"
                            ? "↑"
                            : "↓"
                    }

                    ${group.fromLabel}
                    →
                    ${group.toLabel}

                </strong>

                <span>
                    ${group.cards.length}
                    ${
                        group.cards.length > 1
                            ? "cartes"
                            : "carte"
                    }
                </span>

            </div>


            <button
                type="button"
                id="migration-detail-close"
                class="migration-detail-close"
                aria-label="Fermer"
            >
                ×
            </button>

        </div>


        <div class="migration-detail-list">

            ${
                cards
                    .map(card => {

                        const changePct =
                            card.startPrice > 0

                                ? (
                                    (
                                        card.endPrice -
                                        card.startPrice
                                    ) /
                                    card.startPrice
                                ) * 100

                                : null;


                        const changeClass =
                            changePct >= 0
                                ? "score-positive"
                                : "score-negative";


                        let thresholdText =
                            "";


                        if (
                            Number.isFinite(
                                threshold
                            )
                        ) {

                            const distance =
                                group.direction === "up"

                                    ? card.endPrice -
                                        threshold

                                    : threshold -
                                        card.endPrice;


                            thresholdText = `

                                <span
                                    class="
                                        migration-threshold-distance
                                    "
                                >

                                    ${
                                        distance >= 0
                                            ? "+"
                                            : ""
                                    }${
                                        formatEuro(
                                            distance
                                        )
                                    }

                                    ${
                                        group.direction ===
                                        "up"

                                            ? "au-dessus"

                                            : "sous"
                                    }

                                    du seuil ${
                                        formatEuro(
                                            threshold
                                        )
                                    }

                                </span>

                            `;

                        }


                        return `

                            <div class="migration-detail-card">

                                <div class="migration-detail-identity">

                                    <strong>

                                        ${
                                            escapeHtml(
                                                card.cardName
                                            )
                                        }

                                        ${
                                            card.quantity > 1
                                                ? `
                                                    <span
                                                        class="
                                                            migration-detail-qty
                                                        "
                                                    >
                                                        ×${card.quantity}
                                                    </span>
                                                `
                                                : ""
                                        }

                                    </strong>


                                    <span>

                                        ${
                                            escapeHtml(
                                                [
                                                    card.edition,
                                                    card.langue,
                                                    card.etat,
                                                    card.categorie
                                                ]
                                                    .filter(Boolean)
                                                    .join(" · ")
                                            )
                                        }

                                    </span>

                                </div>


                                <div class="migration-detail-prices">

                                    <span>
                                        ${
                                            formatEuro(
                                                card.startPrice
                                            )
                                        }
                                    </span>

                                    <span class="migration-price-arrow">
                                        →
                                    </span>

                                    <strong>
                                        ${
                                            formatEuro(
                                                card.endPrice
                                            )
                                        }
                                    </strong>

                                </div>


                                <div class="migration-detail-change">

                                    <strong class="${changeClass}">

                                        ${
                                            changePct === null
                                                ? "-"
                                                : formatPercent(
                                                    changePct
                                                )
                                        }

                                    </strong>

                                    ${thresholdText}

                                </div>

                            </div>

                        `;

                    })
                    .join("")
            }

        </div>

    `;


    document
    .getElementById(
        "migration-detail-close"
    )
    ?.addEventListener(
        "click",
        () => {

            container.innerHTML = `

                <div class="migration-selection-empty">

                    Cliquez sur une migration pour afficher
                    les cartes concernées.

                </div>

            `;

        }
    );

}



async function loadPortfolioSummary() {
    const change = document.getElementById("portfolio-change");
    const changePct = document.getElementById("portfolio-change-pct");

    if (!change || !changePct) return;

    try {
        const summary = await window.apiAdapter.getPortfolioSummary();

        change.textContent = formatSignedEuro(summary.change);
        changePct.textContent = formatPercent(summary.changePct);

        change.className = Number(summary.change) >= 0 ? "score-positive" : "score-negative";
        changePct.className = Number(summary.changePct) >= 0 ? "score-positive" : "score-negative";
    } catch (error) {
        console.error(error);
        change.textContent = "-";
        changePct.textContent = "-";
    }
}

function populateCategories(cards) {

    const categorySelect =
        document.getElementById(
            "category-filter"
        );

    const editionSelect =
        document.getElementById(
            "collection-edition-filter"
        );


    if (!categorySelect) {
        return;
    }


    /*
     * Catégories disponibles.
     */
    categorySelect.innerHTML =
        `<option value="Toutes">Toutes</option>`;


    const categories =
        [...new Set(
            cards.map(card =>
                card.categorie ||
                "Non classé"
            )
        )]
            .sort((a, b) =>
                String(a).localeCompare(
                    String(b),
                    "fr",
                    {
                        sensitivity: "base"
                    }
                )
            );


    categories.forEach(category => {

        const option =
            document.createElement(
                "option"
            );

        option.value =
            category;

        option.textContent =
            category;

        categorySelect.appendChild(
            option
        );

    });


    /*
     * Initialise les éditions.
     */
    refreshCollectionEditionFilter(
        cards
    );


    /*
     * Quand la catégorie change :
     *
     * 1. recalcul des éditions disponibles ;
     * 2. nouveau filtrage de la collection.
     */
    categorySelect.onchange = () => {

        refreshCollectionEditionFilter(
            cards
        );

        filterCards();

    };


    /*
     * Quand l'édition change :
     * nouveau filtrage.
     */
    if (editionSelect) {

        editionSelect.onchange =
            filterCards;

    }

}

function refreshCollectionEditionFilter(
    cards = allCards
) {

    const categorySelect =
        document.getElementById(
            "category-filter"
        );

    const editionSelect =
        document.getElementById(
            "collection-edition-filter"
        );


    if (!editionSelect) {
        return;
    }


    const previousEdition =
        editionSelect.value ||
        "Toutes";


    const selectedCategory =
        categorySelect?.value ||
        "Toutes";


    /*
     * Pour rendre le filtre intelligent :
     *
     * si une catégorie est sélectionnée,
     * seules ses éditions sont proposées.
     */
    const sourceCards =
        selectedCategory === "Toutes"

            ? cards

            : cards.filter(card =>
                (
                    card.categorie ||
                    "Non classé"
                ) === selectedCategory
            );


    const editions =
        [...new Set(
            sourceCards
                .map(card =>
                    String(
                        card.edition || ""
                    ).trim()
                )
                .filter(Boolean)
        )]
            .sort((a, b) =>
                a.localeCompare(
                    b,
                    "fr",
                    {
                        sensitivity: "base"
                    }
                )
            );


    editionSelect.innerHTML =
        `
            <option value="Toutes">
                Toutes les éditions
            </option>
        `;


    editions.forEach(edition => {

        const option =
            document.createElement(
                "option"
            );

        option.value =
            edition;

        option.textContent =
            edition;

        editionSelect.appendChild(
            option
        );

    });


    /*
     * Conserve l'édition choisie
     * si elle existe encore dans
     * la catégorie sélectionnée.
     */
    if (
        previousEdition !== "Toutes" &&
        editions.includes(
            previousEdition
        )
    ) {

        editionSelect.value =
            previousEdition;

    } else {

        editionSelect.value =
            "Toutes";

    }

}

function setupCollectionFilters() {
    document
        .querySelectorAll(
            ".collection-filter:not(.investment-filter)"
        )
        .forEach(input => {
            input.removeEventListener(
                "input",
                filterCards
            );

            input.addEventListener(
                "input",
                filterCards
            );
        });
}

function setupCollectionSorting() {
    document.querySelectorAll(".collection-sortable").forEach(header => {
        header.onclick = () => {
            const newSort = header.dataset.sort;

            if (newSort === currentCollectionSort) {
                currentCollectionDirection =
                    currentCollectionDirection === "asc" ? "desc" : "asc";
            } else {
                currentCollectionSort = newSort;
                currentCollectionDirection = "desc";
            }

            filterCards();
        };
    });
}

function getCollectionFilters() {
    const filters = {};

    document.querySelectorAll(".collection-filter").forEach(input => {
        const key = input.dataset.filter;
        const value = input.value.trim();

        if (key && value) {
            filters[key] = value;
        }
    });

    return filters;
}

function filterCards() {

    const categorySelect =
    document.getElementById(
        "category-filter"
    );

const editionSelect =
    document.getElementById(
        "collection-edition-filter"
    );

    const filters =
        getCollectionFilters();


    /*
     * Le filtre quantité doit être appliqué
     * APRÈS regroupement par nom de carte.
     */
    const quantityFilter =
        filters.quantity || "";

    delete filters.quantity;


    let cards =
        [...allCards];


    /*
     * Filtre catégorie.
     */
    /*
 * Filtre Catégorie.
 */
if (
    categorySelect &&
    categorySelect.value !== "Toutes"
) {

    cards =
        cards.filter(card =>
            (
                card.categorie ||
                "Non classé"
            ) === categorySelect.value
        );

}


/*
 * Filtre Édition.
 */
if (
    editionSelect &&
    editionSelect.value !== "Toutes"
) {

    cards =
        cards.filter(card =>
            String(
                card.edition || ""
            ).trim() ===
            editionSelect.value
        );

}


    /*
     * Filtres portant sur les exemplaires :
     * nom, Trend, Avg30...
     */
    cards =
        cards.filter(card =>
            Object.entries(filters)
                .every(
                    ([key, value]) =>
                        matchesCollectionFilter(
                            card,
                            key,
                            value
                        )
                )
        );


    /*
     * Filtre Qté.
     *
     * On regroupe d'abord les cartes,
     * puis on conserve uniquement les groupes
     * dont la quantité correspond au filtre.
     */
    if (quantityFilter) {

        const matchingGroups =
            groupCollectionCards(cards)
                .filter(group =>
                    matchesNumericFilter(
                        group.quantity,
                        quantityFilter
                    )
                );


        cards =
            matchingGroups.flatMap(
                group => group.cards
            );

    }


    /*
     * Le tri alphabétique continue ici.
     * Le tri Qté sera effectué après regroupement
     * dans renderCards().
     */
    const groupedSorts = [
    "quantity",
    "totalValue",
    "trendPrice",
    "avg30"
];


if (
    !groupedSorts.includes(
        currentCollectionSort
    )
) {

    sortCollectionCards(cards);

}


    updateCollectionHeaderState();

    updateCategoryStats(cards);

    renderCards(cards);

}

function sortCollectionCards(cards) {
    const numericColumns = [
    "estimatedByCondition",
    "gradeModelConfidence",
    "observationDaysCount",
    "trendPrice",
    "avg30",
    "avg7",
    "avg1",
    "lowPrice",
    "avgPrice"
];


    cards.sort((a, b) => {
        const aValue =
    currentCollectionSort === "estimatedByCondition"
        ? getEstimatedConditionPrice(a)
        : currentCollectionSort === "categorie"
            ? (a.categorie || "Non classé")
            : a[currentCollectionSort];

const bValue =
    currentCollectionSort === "estimatedByCondition"
        ? getEstimatedConditionPrice(b)
        : currentCollectionSort === "categorie"
            ? (b.categorie || "Non classé")
            : b[currentCollectionSort];

        if (aValue === null || aValue === undefined) return 1;
        if (bValue === null || bValue === undefined) return -1;

        if (numericColumns.includes(currentCollectionSort)) {
            const result = Number(aValue || 0) - Number(bValue || 0);
            return currentCollectionDirection === "asc" ? result : -result;
        }

        const result = String(aValue || "").localeCompare(
            String(bValue || ""),
            "fr",
            { sensitivity: "base" }
        );

        return currentCollectionDirection === "asc" ? result : -result;
    });
}

function updateCollectionHeaderState() {
    document.querySelectorAll(".collection-sortable").forEach(header => {
        header.classList.remove("active-sort", "sort-asc", "sort-desc");

        if (header.dataset.sort === currentCollectionSort) {
            header.classList.add("active-sort");
            header.classList.add(
                currentCollectionDirection === "asc" ? "sort-asc" : "sort-desc"
            );
        }
    });
}

function matchesCollectionFilter(card, key, value) {
    const numericKeys = [
    "estimatedByCondition",
    "gradeModelConfidence",
    "observationDaysCount",
    "trendPrice",
    "avg30",
    "avg7",
    "avg1",
    "lowPrice",
    "avgPrice"
];

    if (numericKeys.includes(key)) {
        const number =
    key === "estimatedByCondition"
        ? getEstimatedConditionPrice(card)
        : card[key];

return matchesNumericFilter(Number(number || 0), value);
    }

    const fieldValue =
        key === "categorie"
            ? String(card.categorie || "Non classé")
            : String(card[key] || "");

    return normalizeText(fieldValue).includes(normalizeText(value));
}

function matchesNumericFilter(number, filter) {
    const value = String(filter || "")
        .replace(",", ".")
        .replace("€", "")
        .trim();

    if (!value) {
        return true;
    }

    /*
     * Intervalle positif ou négatif.
     *
     * Exemples acceptés :
     * 5-10
     * -10--5
     * -5-5
     */
    const rangeMatch = value.match(
        /^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)$/
    );

    if (rangeMatch) {
        const firstValue =
            Number(rangeMatch[1]);

        const secondValue =
            Number(rangeMatch[2]);

        const minimum =
            Math.min(firstValue, secondValue);

        const maximum =
            Math.max(firstValue, secondValue);

        return (
            number >= minimum &&
            number <= maximum
        );
    }

    const greaterOrEqualMatch = value.match(
        /^>=\s*(-?\d+(?:\.\d+)?)$/
    );

    if (greaterOrEqualMatch) {
        return (
            number >=
            Number(greaterOrEqualMatch[1])
        );
    }

    const lowerOrEqualMatch = value.match(
        /^<=\s*(-?\d+(?:\.\d+)?)$/
    );

    if (lowerOrEqualMatch) {
        return (
            number <=
            Number(lowerOrEqualMatch[1])
        );
    }

    const greaterMatch = value.match(
        /^>\s*(-?\d+(?:\.\d+)?)$/
    );

    if (greaterMatch) {
        return (
            number >
            Number(greaterMatch[1])
        );
    }

    const lowerMatch = value.match(
        /^<\s*(-?\d+(?:\.\d+)?)$/
    );

    if (lowerMatch) {
        return (
            number <
            Number(lowerMatch[1])
        );
    }

    const exactNumber =
        Number(value);

    if (!Number.isNaN(exactNumber)) {
        return (
            Math.abs(number - exactNumber) <
            0.005
        );
    }

    /*
     * Une syntaxe incorrecte ne doit pas
     * masquer toutes les lignes.
     */
    return true;
}

function updateCategoryStats(cards) {

    const count =
        document.getElementById("category-count");

    const uniqueCount =
        document.getElementById("category-unique-count");

    const value =
        document.getElementById("category-value");


    if (count) {
        count.textContent =
            cards.length;
    }


    if (uniqueCount) {

        const uniqueNames =
            new Set(
                cards.map(card =>
                    normalizeText(
                        card.nomCarte || ""
                    )
                )
            );

        uniqueCount.textContent =
            uniqueNames.size;
    }


    if (value) {

        value.textContent =
            formatEuro(
                calculateCardsValue(cards)
            );

    }

}

function calculateCardsValue(cards) {
    return cards.reduce((sum, card) => {
        return sum + (Number(getEstimatedConditionPrice(card)) || 0);
    }, 0);
}

function getEstimatedConditionPrice(card) {
    const condition = String(card.etat || "").toUpperCase();

    if (
        card.estimatedByCondition &&
        typeof card.estimatedByCondition === "object"
    ) {
        return (
            card.estimatedByCondition[condition] ??
            card.estimatedByCondition.NM ??
            card.estimatedPrice ??
            card.avg30 ??
            card.trendPrice ??
            null
        );
    }

    return (
        card.estimatedByCondition ??
        card.estimatedPrice ??
        card.avg30 ??
        card.trendPrice ??
        null
    );
}

function getCollectionCanonicalName(card) {

    const name =
        String(
            card.nomCarte || ""
        ).trim();


    /*
     * Regroupe les variantes de nom du type :
     *
     * Island
     * Island (V.1)
     * Island (V.2)
     *
     * Hymn to Tourach
     * Hymn to Tourach (V.1)
     * Hymn to Tourach (V.2)
     *
     * mais ne touche pas à :
     *
     * Island Sanctuary
     */
    return name
        .replace(
            /\s*\(V\.\d+\)\s*$/i,
            ""
        )
        .trim();

}

function getCollectionVariantKey(card) {

    return [
        String(
            card.nomCarte || ""
        ).trim(),

        String(
            card.edition || ""
        ).trim(),

        String(
            card.langue || ""
        ).trim(),

        String(
            card.etat || ""
        ).trim()

    ].join("||");

}


function groupCollectionCards(cards) {

    const groupsMap =
        new Map();


    /*
     * Niveau 1 :
     * regroupement par nom de carte.
     */

    cards.forEach(card => {

        const originalName =
    String(
        card.nomCarte || ""
    ).trim();

const canonicalName =
    getCollectionCanonicalName(
        card
    );

const key =
    normalizeText(
        canonicalName
    );


        if (!groupsMap.has(key)) {

    groupsMap.set(
        key,
        {
            key,

            nomCarte:
                canonicalName,

            cards: []
        }
    );

}


        groupsMap
            .get(key)
            .cards
            .push(card);

    });


    /*
     * Niveau 2 :
     * regroupement des exemplaires
     * identiques :
     *
     * édition + langue + état.
     */

    return [...groupsMap.values()]
        .map(group => {

            const variantsMap =
                new Map();


            group.cards.forEach(card => {

                const variantKey =
                    getCollectionVariantKey(card);


                if (!variantsMap.has(variantKey)) {

                    variantsMap.set(
    variantKey,
    {
        key: variantKey,

        nomCarte:
            card.nomCarte || "-",

        edition:
            card.edition || "-",

        langue:
            card.langue || "-",

        etat:
            card.etat || "-",

        categorie:
            card.categorie ||
            "Non classé",

        cards: [],

        quantity: 0,

        totalValue: 0
    }
);

                }


                const variant =
                    variantsMap.get(
                        variantKey
                    );


                variant.cards.push(card);

                variant.quantity += 1;


                variant.totalValue +=
                    Number(
                        getEstimatedConditionPrice(
                            card
                        )
                    ) || 0;

            });


            /*
 * Variantes classées par prix unitaire décroissant.
 *
 * La version la plus chère de la carte
 * apparaît donc en premier lorsque
 * le groupe est déplié.
 */
const variants =
    [...variantsMap.values()]
        .sort((a, b) => {

            const aCard =
                a.cards[0];

            const bCard =
                b.cards[0];


            const aPrice =
                Number(
                    getEstimatedConditionPrice(
                        aCard
                    )
                );

            const bPrice =
                Number(
                    getEstimatedConditionPrice(
                        bCard
                    )
                );


            const safeAPrice =
                Number.isFinite(aPrice)
                    ? aPrice
                    : -Infinity;

            const safeBPrice =
                Number.isFinite(bPrice)
                    ? bPrice
                    : -Infinity;


            /*
             * Critère principal :
             * prix d'un exemplaire.
             */
            if (
                safeAPrice !==
                safeBPrice
            ) {

                return (
                    safeBPrice -
                    safeAPrice
                );

            }


            /*
             * Égalité de prix :
             * la variante ayant la plus
             * grande valeur de lot d'abord.
             */
            if (
                a.totalValue !==
                b.totalValue
            ) {

                return (
                    b.totalValue -
                    a.totalValue
                );

            }


            /*
             * Dernier départage :
             * édition alphabétique.
             */
            return String(
                a.edition || ""
            ).localeCompare(
                String(
                    b.edition || ""
                ),
                "fr",
                {
                    sensitivity: "base"
                }
            );

        });

            /*
 * Edition représentative :
 * on affiche l'image de l'édition
 * dont on possède le plus d'exemplaires.
 */
const editionCounts =
    new Map();

group.cards.forEach(card => {

    const edition =
        String(
            card.edition || ""
        ).trim();

    if (!editionCounts.has(edition)) {

        editionCounts.set(
            edition,
            {
                edition,
                quantity: 0,
                card
            }
        );

    }

    const editionEntry =
        editionCounts.get(edition);

    editionEntry.quantity += 1;

});


const representativeEdition =
    [...editionCounts.values()]
        .sort(
            (a, b) =>
                b.quantity -
                a.quantity
        )[0];


const representativeCard =
    representativeEdition?.card ||
    group.cards[0];


            /*
             * Valeur totale de toutes
             * les copies de cette carte.
             */

            const totalValue =
                group.cards.reduce(
                    (sum, card) => {

                        return (
                            sum +
                            (
                                Number(
                                    getEstimatedConditionPrice(
                                        card
                                    )
                                ) || 0
                            )
                        );

                    },
                    0
                );

/*
 * Valeur Trend totale de la carte.
 *
 * Chaque exemplaire contribue avec
 * le Trend de son impression.
 */
const totalTrend =
    group.cards.reduce(
        (sum, card) => {

            const trend =
                Number(
                    card.trendPrice
                );

            return (
                sum +
                (
                    Number.isFinite(trend)
                        ? trend
                        : 0
                )
            );

        },
        0
    );


/*
 * Valeur Avg30 totale.
 *
 * Même principe que Trend :
 * somme de chaque exemplaire possédé.
 */
const totalAvg30 =
    group.cards.reduce(
        (sum, card) => {

            const avg30 =
                Number(
                    card.avg30
                );

            return (
                sum +
                (
                    Number.isFinite(avg30)
                        ? avg30
                        : 0
                )
            );

        },
        0
    );
            /*
             * Confiance moyenne.
             */

            const confidenceValues =
                group.cards
                    .map(card =>
                        Number(
                            card.gradeModelConfidence
                        )
                    )
                    .filter(
                        Number.isFinite
                    );


            const confidence =
                confidenceValues.length

                    ? confidenceValues.reduce(
                        (sum, value) =>
                            sum + value,
                        0
                    ) /
                    confidenceValues.length

                    : null;


            /*
             * Trend et Avg30 :
             *
             * ils sont des indicateurs marché,
             * pas des valeurs de lot.
             *
             * On prend ici la première impression
             * uniquement pour la ligne résumé.
             *
             * Les détails exacts restent disponibles
             * dans les variantes dépliées.
             */


            /*
 * Catégories auxquelles appartient la carte.
 * Une même carte peut appartenir à plusieurs catégories.
 */
const categories =
    [...new Set(
        group.cards
            .map(card =>
                String(
                    card.categorie || "Non classé"
                ).trim()
            )
            .filter(Boolean)
    )]
    .sort((a, b) =>
        a.localeCompare(
            b,
            "fr",
            { sensitivity: "base" }
        )
    );

            const firstCard =
    representativeCard;


            return {

                key:
                    group.key,

                nomCarte:
    group.nomCarte,

categories,

cards:
    group.cards,

variants,

                quantity:
                    group.cards.length,

                variantCount:
                    variants.length,

                totalValue,

                confidence,

                imageUrl:
    representativeCard?.imageUrl ||
    null,

trendPrice:
    totalTrend,

avg30:
    totalAvg30,

firstCard:
    representativeCard

            };

        });

}



function toggleCollectionGroup(groupKey) {

    if (
        expandedCollectionCards.has(
            groupKey
        )
    ) {

        expandedCollectionCards.delete(
            groupKey
        );

    } else {

        expandedCollectionCards.add(
            groupKey
        );

    }

    filterCards();
}


function renderCards(cards) {

    const tbody =
        document.getElementById(
            "cards-body"
        );


    if (!tbody) {
        return;
    }


    /*
     * Les cartes ont déjà été filtrées
     * avant d'arriver ici.
     */

    let groups =
    groupCollectionCards(cards);


/*
 * Tri par quantité.
 *
 * Ce tri doit intervenir après regroupement,
 * puisque quantity représente le nombre
 * d'exemplaires d'une même carte.
 */
/*
 * Tris qui nécessitent le regroupement
 * préalable par nom de carte.
 */
const groupedNumericSorts = [
    "quantity",
    "totalValue",
    "trendPrice",
    "avg30"
];


if (
    groupedNumericSorts.includes(
        currentCollectionSort
    )
) {

    groups.sort(
        (a, b) => {

            const aValue =
                Number(
                    a[currentCollectionSort]
                ) || 0;

            const bValue =
                Number(
                    b[currentCollectionSort]
                ) || 0;


            const result =
                aValue -
                bValue;


            return (
                currentCollectionDirection ===
                "asc"
                    ? result
                    : -result
            );

        }
    );

}

    const rowsHtml =
        groups
            .map(group => {

                const expanded =
                    expandedCollectionCards.has(
                        group.key
                    );


                const firstCard =
                    group.firstCard;

                /*
 * Prix unitaire maximum parmi
 * toutes les variantes de la carte.
 *
 * Exemple :
 * Dark Ritual
 * FBB NM 6,40 €
 * FBB EX 4,76 €
 * Revised NM 2,06 €
 *
 * => maxUnitPrice = 6,40 €
 */
const maxUnitPrice =
    group.variants.reduce(
        (maxPrice, variant) => {

            const card =
                variant.cards[0];

            const price =
                Number(
                    getEstimatedConditionPrice(
                        card
                    )
                );

            if (!Number.isFinite(price)) {
                return maxPrice;
            }

            return Math.max(
                maxPrice,
                price
            );

        },
        0
    );


                const confidenceText =
                    group.confidence !== null

                        ? `${Math.round(
                            group.confidence
                        )} %`

                        : "-";


                const trendText =
                    group.trendPrice !== null &&
                    group.trendPrice !== undefined

                        ? formatEuro(
                            group.trendPrice
                        )

                        : "-";


                const avg30Text =
                    group.avg30 !== null &&
                    group.avg30 !== undefined

                        ? formatEuro(
                            group.avg30
                        )

                        : "-";


                /*
                 * Ligne principale.
                 */

                let html = `

                    <tr class="collection-group-row">


                        <td
                            class="collection-expand-cell"
                        >

                            <button
                                type="button"

                                class="
                                    collection-expand-button
                                    ${
                                        expanded
                                            ? "expanded"
                                            : ""
                                    }
                                "

                                onclick="toggleCollectionGroup(
    ${escapeHtml(
        JSON.stringify(group.key)
    )}
)"

                                title="Afficher les variantes"
                            >
                                ▶
                            </button>

                        </td>


                        <td>

                            ${
                                group.imageUrl

                                    ? `
                                        <img
                                            src="${
                                                escapeHtml(
                                                    group.imageUrl
                                                )
                                            }"

                                            alt="${
                                                escapeHtml(
                                                    group.nomCarte
                                                )
                                            }"

                                            class="
                                                card-image
                                                collection-group-image
                                            "

                                            loading="lazy"

                                            decoding="async"
                                        >
                                    `

                                    : `
                                        <span class="muted">
                                            -
                                        </span>
                                    `
                            }

                        </td>


                        <td>

                            <div class="collection-card-main-info">

    <button
        type="button"
        class="
            card-link-button
            collection-card-name
        "
        onclick="openCardDetail(
            ${firstCard.id}
        )"
    >
        ${escapeHtml(
            group.nomCarte
        )}
    </button>

    <div class="collection-card-categories">
        ${group.categories
            .map(category =>
                escapeHtml(category)
            )
            .join(" · ")}
    </div>

</div>

                        </td>


                        <td
    class="collection-quantity"
>
    ×${group.quantity}
</td>


<td class="price">

    <div class="collection-group-value">

        <strong>
            ${formatEuro(
                group.totalValue
            )}
        </strong>

        ${
            maxUnitPrice > 0
                ? `
                    <small>
                        max ${
                            formatEuro(
                                maxUnitPrice
                            )
                        } / carte
                    </small>
                `
                : ""
        }

    </div>

</td>


<td>
    ${trendText}
</td>


<td>
    ${avg30Text}
</td>


                    </tr>

                `;


                /*
                 * Détail des variantes.
                 */

                if (expanded) {

                    html += `

    <tr class="collection-variant-header-row">

        <td></td>
        <td></td>

        <td colspan="5">

            <div class="collection-variant-header">

                <div>Édition</div>
                <div>Langue</div>
                <div>État</div>
                <div>Qté</div>
                <div>Prix / carte</div>
                <div>Valeur</div>
                <div>Conf.</div>
                <div>Trend</div>
                <div>Avg30</div>

            </div>

        </td>

    </tr>

`;

                    const byEdition = new Map();
                    for (const variant of group.variants) {
                        const edition = String(variant.edition || 'Édition inconnue').trim();
                        if (!byEdition.has(edition)) byEdition.set(edition, []);
                        byEdition.get(edition).push(variant);
                    }

                    const sortedEditions = [...byEdition.keys()].sort(compareCollectionEditions);
                    for (const edition of sortedEditions) {
                        const editionVariants = byEdition.get(edition);
                        const editionQuantity = editionVariants.reduce((sum, v) => sum + v.quantity, 0);
                        const editionValue = editionVariants.reduce((sum, v) => sum + v.totalValue, 0);
                        const editionKey = JSON.stringify([group.key, edition]);
                        const editionOpen = expandedCollectionEditions.has(editionKey);
                        const safeEditionKey = escapeHtml(JSON.stringify(editionKey));

                        html += `
                            <tr class="collection-edition-group-row">
                                <td></td><td></td>
                                <td colspan="5">
                                    <button type="button"
                                        class="collection-edition-toggle"
                                        aria-expanded="${editionOpen}"
                                        onclick="toggleCollectionEdition(${safeEditionKey})">
                                        <span class="collection-edition-chevron">${editionOpen ? '▼' : '▶'}</span>
                                        <strong>${mtgEditionLabel(edition)}</strong>
                                        <span class="collection-edition-summary">×${editionQuantity} · ${formatEuro(editionValue)}</span>
                                    </button>
                                </td>
                            </tr>
                        `;

                        if (!editionOpen) continue;
                        for (const variant of editionVariants) {
const card = variant.cards[0];


                            const estimatedPrice =
                                getEstimatedConditionPrice(
                                    card
                                );


                            const confidence =
                                card.gradeModelConfidence !== null &&
                                card.gradeModelConfidence !== undefined

                                    ? `${
                                        card.gradeModelConfidence
                                    } %`

                                    : "-";


                            const trend =
                                card.trendPrice !== null &&
                                card.trendPrice !== undefined

                                    ? formatEuro(
                                        card.trendPrice
                                    )

                                    : "-";


                            const avg30 =
                                card.avg30 !== null &&
                                card.avg30 !== undefined

                                    ? formatEuro(
                                        card.avg30
                                    )

                                    : "-";


                            html += `

                                <tr
                                    class="
                                        collection-variant-row
                                    "
                                >

                                    <td></td>

                                    <td></td>


                                    <td colspan="5">

                                        <div
                                            class="
                                                collection-variant-content
                                            "
                                        >


                                            <div
                                                class="
                                                    collection-variant-edition
                                                "
                                            >

                                                ${escapeHtml(
    variant.nomCarte !== group.nomCarte
        ? `${variant.nomCarte} · ${variant.edition}`
        : variant.edition
)}

                                            </div>


                                            <div>
                                                ${
                                                    escapeHtml(
                                                        variant.langue
                                                    )
                                                }
                                            </div>


                                            <div>

                                                <span
                                                    class="
                                                        collection-condition
                                                    "
                                                >
                                                    ${
                                                        escapeHtml(
                                                            variant.etat
                                                        )
                                                    }
                                                </span>

                                            </div>


                                            <div
                                                class="
                                                    collection-variant-qty
                                                "
                                            >
                                                ×${
                                                    variant.quantity
                                                }
                                            </div>


                                            <div>

                                                ${
                                                    estimatedPrice !== null &&
                                                    estimatedPrice !== undefined

                                                        ? formatEuro(
                                                            estimatedPrice
                                                        )

                                                        : "-"
                                                }

                                                <span class="muted">
                                                    / carte
                                                </span>

                                            </div>


                                            <div class="price">

                                                ${
                                                    formatEuro(
                                                        variant.totalValue
                                                    )
                                                }

                                            </div>


                                            <div>

                                                ${confidence}

                                            </div>


                                            <div>

                                                ${trend}

                                            </div>


                                            <div>

                                                ${avg30}

                                            </div>


                                        </div>

                                    </td>

                                </tr>

                            `;
                        }
                    }

                }


                return html;

            })
            .join("");


    tbody.innerHTML =
        rowsHtml;

}

function getResponsiveChartPointLimit(canvas) {
    const chartWidth =
        canvas?.parentElement?.clientWidth ||
        canvas?.clientWidth ||
        window.innerWidth ||
        800;

    return Math.min(
        PORTFOLIO_CHART_MAX_POINTS,
        Math.max(
            PORTFOLIO_CHART_MIN_POINTS,
            Math.floor(
                chartWidth /
                PORTFOLIO_CHART_PIXELS_PER_POINT
            )
        )
    );
}

function getIsoWeekKey(dateString) {
    const date = new Date(
        `${String(dateString).slice(0, 10)}T12:00:00Z`
    );

    if (Number.isNaN(date.getTime())) {
        return String(dateString);
    }

    const target = new Date(date);

    const dayNumber =
        (target.getUTCDay() + 6) % 7;

    target.setUTCDate(
        target.getUTCDate() -
        dayNumber +
        3
    );

    const firstThursday = new Date(
        Date.UTC(
            target.getUTCFullYear(),
            0,
            4
        )
    );

    const firstDayNumber =
        (firstThursday.getUTCDay() + 6) % 7;

    firstThursday.setUTCDate(
        firstThursday.getUTCDate() -
        firstDayNumber +
        3
    );

    const weekNumber =
        1 +
        Math.round(
            (
                target.getTime() -
                firstThursday.getTime()
            ) /
            (
                7 *
                24 *
                60 *
                60 *
                1000
            )
        );

    return [
        target.getUTCFullYear(),
        `W${String(weekNumber).padStart(2, "0")}`
    ].join("-");
}

function getPortfolioPeriodStartDate(
    rows,
    period
) {
    if (
        !Array.isArray(rows) ||
        !rows.length ||
        period === "all"
    ) {
        return null;
    }

    const latestDate =
        String(
            rows[rows.length - 1]?.date || ""
        ).slice(0, 10);

    if (!latestDate) {
        return null;
    }

    const date = new Date(
        `${latestDate}T00:00:00Z`
    );

    const daysByPeriod = {
        "1j": 1, "7j": 7, "14j": 14,
        "1m": 30, "2m": 60, "3m": 90,
        "6m": 180, "1y": 365, "2y": 730, "5y": 1825
    };

    const days =
        daysByPeriod[period];

    if (!days) {
        return null;
    }

    date.setUTCDate(
        date.getUTCDate() - days
    );

    return date
        .toISOString()
        .slice(0, 10);
}


function filterPortfolioHistoryByPeriod(
    rows,
    period
) {
    const startDate =
        getPortfolioPeriodStartDate(
            rows,
            period
        );

    if (!startDate) {
        return [...rows];
    }

    return rows.filter(row =>
        String(row.date).slice(0, 10) >=
        startDate
    );
}


function aggregatePortfolioHistoryWeekly(
    rows
) {
    const latestRowByWeek =
        new Map();

    rows.forEach(row => {
        if (!row?.date) {
            return;
        }

        latestRowByWeek.set(
            getIsoWeekKey(row.date),
            row
        );
    });

    return [
        ...latestRowByWeek.values()
    ];
}


function aggregatePortfolioHistoryByFrequency(rows, frequency) {
    const buckets = new Map();
    rows.forEach(row => {
        if (!row?.date) return;
        const day = String(row.date).slice(0, 10);
        const key = frequency === "week"
            ? getIsoWeekKey(day)
            : day.slice(0, 7);
        if (!buckets.has(key)) {
            buckets.set(key, { last: row, added: [], removed: [], moved: [] });
        }
        const bucket = buckets.get(key);
        bucket.last = row; // Dernière valorisation disponible de la période.
        const changes = row.collectionChanges || {};
        for (const kind of ["added", "removed", "moved"]) {
            if (Array.isArray(changes[kind])) bucket[kind].push(...changes[kind]);
        }
    });
    return [...buckets.values()].map(bucket => ({
        ...bucket.last,
        collectionChanges: {
            ...(bucket.last.collectionChanges || {}),
            added: bucket.added,
            removed: bucket.removed,
            moved: bucket.moved
        }
    }));
}

function prepareResponsiveChartRows(rows, period, canvas) {
    const visibleRows = filterPortfolioHistoryByPeriod(rows, period);
    const frequency = portfolioChartFrequency === "auto"
        ? (period === "all" && visibleRows.length > 365 ? "week" : "day")
        : portfolioChartFrequency;
    if (frequency === "week" || frequency === "month") {
        return aggregatePortfolioHistoryByFrequency(visibleRows, frequency);
    }
    return visibleRows;
}

function setupPortfolioChartFrequencyButtons(renderChart) {
    document.querySelectorAll("[data-chart-frequency]").forEach(button => {
        button.onclick = () => {
            portfolioChartFrequency = button.dataset.chartFrequency || "auto";
            document.querySelectorAll("[data-chart-frequency]").forEach(item => {
                const active = item === button;
                item.classList.toggle("active", active);
                item.setAttribute("aria-pressed", String(active));
            });
            renderChart();
        };
    });
}

function formatPortfolioFreshnessDate(dateString) {
    if (!dateString) {
        return "-";
    }

    const date = new Date(
        `${String(dateString).slice(0, 10)}T12:00:00`
    );

    if (Number.isNaN(date.getTime())) {
        return String(dateString);
    }

    return new Intl.DateTimeFormat(
        "fr-FR",
        {
            day: "numeric",
            month: "long",
            year: "numeric"
        }
    ).format(date);
}

function formatPortfolioChartDate(
    dateString,
    period
) {
    const date = new Date(
        `${String(dateString).slice(0, 10)}T12:00:00`
    );

    if (Number.isNaN(date.getTime())) {
        return String(dateString);
    }

    if (
        period === "1y" ||
        period === "all"
    ) {
        return new Intl.DateTimeFormat(
            "fr-FR",
            {
                month: "short",
                year: "2-digit"
            }
        ).format(date);
    }

    if (
        period === "6m"
    ) {
        return new Intl.DateTimeFormat(
            "fr-FR",
            {
                day: "2-digit",
                month: "short"
            }
        ).format(date);
    }

    return new Intl.DateTimeFormat(
        "fr-FR",
        {
            day: "2-digit",
            month: "short"
        }
    ).format(date);
}

function setupPortfolioPerformancePeriodButtons(
    renderPortfolio
) {
    document
        .querySelectorAll(
            "[data-performance-period]"
        )
        .forEach(button => {

            button.onclick = () => {

                portfolioPerformancePeriod =
                    Number(
                        button.dataset.performancePeriod
                    ) || 30;

                document
                    .querySelectorAll(
                        "[data-performance-period]"
                    )
                    .forEach(periodButton => {

                        periodButton.classList.toggle("active", periodButton === button);
                        periodButton.setAttribute("aria-pressed", String(periodButton === button));

                    });

                renderPortfolio();
            };

        });
}

function setupPortfolioChartPeriodButtons(
    renderChart
) {
    document
        .querySelectorAll(
            "[data-portfolio-period]"
        )
        .forEach(button => {
            button.onclick = () => {
                portfolioChartPeriod = button.dataset.portfolioPeriod || "1m";
                const daysByPeriod = {"1j":1,"7j":7,"14j":14,"1m":30,"2m":60,"3m":90,"6m":180,"1y":365,"2y":730,"5y":1825};
                portfolioPerformancePeriod = daysByPeriod[portfolioChartPeriod] || 30;

                document
                    .querySelectorAll(
                        "[data-portfolio-period]"
                    )
                    .forEach(periodButton => {
                        periodButton.classList.toggle(
                            "active",
                            periodButton === button
                        );
                    });

                renderChart();
            };
        });
}

function setupPortfolioChartResize(
    renderChart
) {
    currentPortfolioChartRenderer =
        renderChart;

    if (
        window
            .__portfolioChartResizeBound
    ) {
        return;
    }

    window.__portfolioChartResizeBound =
        true;

    window.addEventListener(
        "resize",
        () => {
            clearTimeout(
                portfolioChartResizeTimer
            );

            portfolioChartResizeTimer =
                setTimeout(() => {
                    if (
                        currentPortfolioChartRenderer
                    ) {
                        currentPortfolioChartRenderer();
                    }
                }, 200);
        }
    );
}

// Classement des variations de prix par exemplaire, sur la même période que le graphique.
let portfolioMoversMode = "eur";
let portfolioMoversMinPrice = true;
let portfolioMoversHistoryIndex = new Map();

function buildPortfolioMoversHistoryIndex(rows) {
    const index = new Map();
    (Array.isArray(rows) ? rows : []).forEach(row => {
        if (row?.cardId == null || !row?.date) return;
        const date = String(row.date).slice(0, 10);
        if (date < MODEL_START_DATE) return;
        const key = String(row.cardId);
        if (!index.has(key)) index.set(key, []);
        index.get(key).push({ ...row, date });
    });
    index.forEach(history => history.sort((a, b) => a.date.localeCompare(b.date)));
    return index;
}

function portfolioMoverPrice(row, condition) {
    if (!row) return null;
    let byCondition = row.estimatedByCondition;
    if (typeof byCondition === "string") {
        try { byCondition = JSON.parse(byCondition); } catch { byCondition = null; }
    }
    const raw = byCondition?.[condition] ?? byCondition?.NM ??
        row.estimatedConditionPrice ?? row.estimatedPrice;
    if (raw === null || raw === undefined || raw === "") return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : null;
}

function portfolioMoverAtOrBefore(history, date) {
    if (!history?.length) return null;
    let lo = 0, hi = history.length - 1, found = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (history[mid].date <= date) { found = mid; lo = mid + 1; }
        else hi = mid - 1;
    }
    return found >= 0 ? history[found] : null;
}

function renderPortfolioMovers(selectedCards, chartHistory) {
    const up = document.getElementById("portfolio-movers-up");
    const down = document.getElementById("portfolio-movers-down");
    if (!up || !down) return;
    const dates = chartHistory.filter(row => row?.date);
    const lastDate = String(dates[dates.length - 1]?.date || "").slice(0, 10);
    const firstDate = String(dates[0]?.date || "").slice(0, 10);
    const startDate = getPortfolioPeriodStartDate(dates, portfolioChartPeriod) || firstDate;
    const periodLabel = {"1j":"1J","7j":"7J","14j":"14J","1m":"1M","2m":"2M","3m":"3M","6m":"6M","1y":"1A","2y":"2A","5y":"5A"}[portfolioChartPeriod] || portfolioChartPeriod;
    const periodNode = document.getElementById("portfolio-movers-period");
    if (periodNode) periodNode.textContent = `· ${periodLabel}`;
    const ranking = [];
    const seen = new Set();
    for (const card of selectedCards) {
        if (card?.id == null || seen.has(String(card.id))) continue;
        const id = String(card.id);
        seen.add(id);
        const history = portfolioMoversHistoryIndex.get(id);
        if (!history?.length || !startDate || !lastDate) continue;
        // Pas d'extrapolation: la référence doit disposer d'un prix à la date
        // de début ou avant, et d'un prix à la fin ou avant.
        const beforeRow = portfolioMoverAtOrBefore(history, startDate);
        const afterRow = portfolioMoverAtOrBefore(history, lastDate);
        if (!beforeRow || !afterRow || afterRow.date <= beforeRow.date) continue;
        const condition = String(card.etat || "NM").trim().toUpperCase();
        const before = portfolioMoverPrice(beforeRow, condition);
        const after = portfolioMoverPrice(afterRow, condition);
        if (before === null || after === null || before <= 0) continue;
        if (portfolioMoversMinPrice && before < 1) continue;
        const delta = after - before;
        if (Math.abs(delta) < 1e-9) continue;
        ranking.push({
            name: String(card.nomCarte || "Carte"),
            edition: String(card.edition || ""),
            language: String(card.langue || ""),
            condition,
            delta, pct: delta / before * 100
        });
    }
    const metric = portfolioMoversMode === "pct" ? "pct" : "delta";
    const sorted = [...ranking].sort((a, b) => b[metric] - a[metric]);
    const euro = new Intl.NumberFormat("fr-FR", { style:"currency", currency:"EUR", minimumFractionDigits:2, maximumFractionDigits:2 });
    const pct = new Intl.NumberFormat("fr-FR", { maximumFractionDigits:1, minimumFractionDigits:1 });
    function fill(target, rows, direction) {
        target.replaceChildren();
        if (!rows.length) {
            const empty = document.createElement("div");
            empty.className = "portfolio-movers-empty";
            empty.textContent = "Pas assez d'historique";
            target.appendChild(empty);
            return;
        }
        rows.forEach(item => {
            const line = document.createElement("div");
            line.className = "portfolio-movers-item";
            const name = document.createElement("span");
            name.className = "portfolio-movers-name";
            name.textContent = `${item.name}${item.edition ? ` (${item.edition})` : ""} — ${item.condition}`;
            name.title = [item.name, item.edition, item.condition, item.language].filter(Boolean).join(" · ");
            const amount = document.createElement("span");
            amount.className = `portfolio-movers-amount ${direction}`;
            const value = item[metric];
            amount.textContent = `${value > 0 ? "+" : ""}${metric === "pct" ? pct.format(value) + " %" : euro.format(value)}`;
            line.append(name, amount);
            target.appendChild(line);
        });
    }
    // Une seule entrée par carte, édition et état, indépendamment de la langue.
    // Le premier résultat du classement est conservé avant la limite de cinq.
    function uniqueTopFive(rows) {
        const keys = new Set();
        return rows.filter(item => {
            const key = JSON.stringify([item.name, item.edition, item.condition]
                .map(value => String(value).trim().toLowerCase()));
            if (keys.has(key)) return false;
            keys.add(key);
            return true;
        }).slice(0, 5);
    }
    fill(up, uniqueTopFive(sorted.filter(item => item.delta > 0)), "up");
    fill(down, uniqueTopFive(sorted.filter(item => item.delta < 0).reverse()), "down");
}

function setupPortfolioMoversControls() {
    document.querySelectorAll("[data-movers-mode]").forEach(button => {
        button.onclick = () => {
            portfolioMoversMode = button.dataset.moversMode === "pct" ? "pct" : "eur";
            document.querySelectorAll("[data-movers-mode]").forEach(b => {
                const active = b === button;
                b.classList.toggle("active", active);
                b.setAttribute("aria-pressed", String(active));
            });
            currentPortfolioChartRenderer?.();
        };
    });
    const minimum = document.getElementById("portfolio-movers-minimum");
    if (minimum) minimum.onchange = () => {
        portfolioMoversMinPrice = minimum.checked;
        currentPortfolioChartRenderer?.();
    };
}

async function loadPortfolioHistory(historyPromise = null) {
    const history = historyPromise
        ? await historyPromise
        : await window.apiAdapter.getPortfolioHistory();

    const portfolioSummary =
        await window.apiAdapter.getPortfolioSummary();

    const categorySummary =
        await window.apiAdapter.getCategorySummary();

    let estimatedPriceHistory = [];

    try {
        const response = await fetch(
            "./data/estimated-price-history.json",
            {
                cache: "no-store"
            }
        );

        if (!response.ok) {
            throw new Error(
                `HTTP ${response.status}`
            );
        }

        const loadedHistory =
            await response.json();

        estimatedPriceHistory =
            Array.isArray(loadedHistory)
                ? loadedHistory
                : [];

        cachedEstimatedPriceHistory =
    estimatedPriceHistory;
        portfolioMoversHistoryIndex = buildPortfolioMoversHistoryIndex(estimatedPriceHistory);


    } catch (error) {
        console.error(
            "Erreur chargement historique estimé :",
            error
        );
    }

    const ctx = document.getElementById("portfolioChart");

    if (!ctx) return;

    const filteredHistory = Array.isArray(history)
        ? history
            .filter(row =>
                row.date &&
                String(row.date).slice(0, 10) >= MODEL_START_DATE
            )
            .map(row => ({
    ...row,

    date:
        String(row.date).slice(0, 10),

    totalValue:
        Number(row.totalValue || 0),

        collectionChanges:
        row.collectionChanges &&
        typeof row.collectionChanges === "object"
            ? row.collectionChanges
            : null,

    categoryValues:
        row.categoryValues &&
        typeof row.categoryValues === "object"
            ? row.categoryValues
            : {},

    editionValues:
        row.editionValues &&
        typeof row.editionValues === "object"
            ? row.editionValues
            : {},

    categoryEditionValues:
        row.categoryEditionValues &&
        typeof row.categoryEditionValues === "object"
            ? row.categoryEditionValues
            : {}
}))
            .sort((a, b) =>
                String(a.date).localeCompare(String(b.date))
            )
        : [];

    cachedPortfolioHistory =
    filteredHistory;

    const today = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Paris",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).format(new Date());

    /*
 * Source de vérité pour la valeur totale :
 * portfolio-summary.json généré par le backend.
 *
 * On ne recalcule plus le portefeuille complet
 * à partir de cards.json.
 */
const backendTotal =
    Number(
        portfolioSummary?.estimatedTotalValue
    );

const currentTotal =
    Number.isFinite(backendTotal)
        ? backendTotal
        : Number(
            calculateCardsValue(allCards).toFixed(2)
        );

    const currentCategoryValues = {};
const currentEditionValues = {};
const currentCategoryEditionValues = {};

allCards.forEach(card => {
    const category =
        String(card.categorie || "Non classé").trim();

    const edition =
        String(card.edition || "Édition inconnue").trim();

    const value =
        Number(getEstimatedConditionPrice(card)) || 0;

    currentCategoryValues[category] =
        (currentCategoryValues[category] || 0) +
        value;

    currentEditionValues[edition] =
        (currentEditionValues[edition] || 0) +
        value;

    if (!currentCategoryEditionValues[category]) {
        currentCategoryEditionValues[category] = {};
    }

    currentCategoryEditionValues[category][edition] =
        (
            currentCategoryEditionValues[category][edition] ||
            0
        ) + value;
});

Object.keys(currentCategoryValues).forEach(category => {
    currentCategoryValues[category] = Number(
        currentCategoryValues[category].toFixed(2)
    );
});

Object.keys(currentEditionValues).forEach(edition => {
    currentEditionValues[edition] = Number(
        currentEditionValues[edition].toFixed(2)
    );
});

Object.values(currentCategoryEditionValues)
    .forEach(editionValues => {
        Object.keys(editionValues).forEach(edition => {
            editionValues[edition] = Number(
                editionValues[edition].toFixed(2)
            );
        });
    });

    const todayRow = filteredHistory.find(
        row => row.date === today
    );

    if (todayRow) {
    todayRow.totalValue =
        currentTotal;

    todayRow.categoryValues =
        currentCategoryValues;

    todayRow.editionValues =
        currentEditionValues;

    todayRow.categoryEditionValues =
        currentCategoryEditionValues;
} else {
    filteredHistory.push({
        date: today,

        totalValue:
            currentTotal,

        categoryValues:
            currentCategoryValues,

        editionValues:
            currentEditionValues,

        categoryEditionValues:
            currentCategoryEditionValues
    });
}

    filteredHistory.sort((a, b) =>
        String(a.date).localeCompare(String(b.date))
    );

    if (!filteredHistory.length) return;

    renderValueDistribution(
    estimatedPriceHistory
);

    const freshnessElement =
    document.getElementById(
        "portfolio-data-freshness"
    );

if (freshnessElement) {
    const firstHistoryDate =
        filteredHistory[0]?.date || null;

    const lastHistoryDate =
        filteredHistory[
            filteredHistory.length - 1
        ]?.date || null;

    freshnessElement.textContent = [
        `Dernière valorisation : ${
            formatPortfolioFreshnessDate(
                lastHistoryDate
            )
        }`,
        `Historique depuis : ${
            formatPortfolioFreshnessDate(
                firstHistoryDate
            )
        }`
    ].join(" · ");
}

    function getSelectedPortfolioCards() {
        return allCards.filter(card => {
            const category =
                String(card.categorie || "").trim();

            const edition =
                String(card.edition || "").trim();

            const categoryMatches =
                !selectedPortfolioCategory ||
                category === selectedPortfolioCategory;

            const editionMatches =
                !selectedPortfolioEdition ||
                edition === selectedPortfolioEdition;

            const cardMatches =
                !selectedPortfolioCardKey ||
                getPortfolioCardKey(card) ===
                    selectedPortfolioCardKey;

            return (
                categoryMatches &&
                editionMatches &&
                cardMatches
            );
        });
    }

    function getPortfolioSelectionLabel(selectedCards) {
        if (selectedPortfolioCardKey) {
            const card = selectedCards[0];

            if (card) {
                return [
                    card.nomCarte,
                    card.edition,
                    card.langue,
                    card.etat
                ]
                    .filter(Boolean)
                    .join(" — ");
            }
        }

        if (
            selectedPortfolioCategory &&
            selectedPortfolioEdition
        ) {
            return `${selectedPortfolioCategory} — ${selectedPortfolioEdition}`;
        }

        if (selectedPortfolioEdition) {
            return selectedPortfolioEdition;
        }

        if (selectedPortfolioCategory) {
            return selectedPortfolioCategory;
        }

        return "Portefeuille total";
    }

    function renderSelectedPortfolioChart() {
        const selectedCards =
            getSelectedPortfolioCards();
        renderPortfolioMovers(selectedCards, filteredHistory);

        const noFilters =
            !selectedPortfolioCategory &&
            !selectedPortfolioEdition &&
            !selectedPortfolioCardKey;

        const historicalBreakdownAvailable = true;

        const displayName =
            getPortfolioSelectionLabel(selectedCards);

        const kpiDisplayName =
    selectedPortfolioCardKey
        ? (
            selectedCards[0]?.nomCarte ||
            displayName
        )
        : displayName;

        const chartSelectionElement =
    document.getElementById(
        "portfolio-chart-selection"
    );

    const cardMetaElement =
    document.getElementById(
        "portfolio-chart-card-meta"
    );

    const contextCategoryElement =
    document.getElementById(
        "portfolio-chart-context-category"
    );

    if (contextCategoryElement) {

    if (
        selectedPortfolioCardKey &&
        selectedPortfolioCategory
    ) {

        contextCategoryElement.textContent =
            `📁 Catégorie : ${selectedPortfolioCategory}`;

        contextCategoryElement.hidden =
            false;

    } else {

        contextCategoryElement.textContent =
            "";

        contextCategoryElement.hidden =
            true;

    }

}

if (chartSelectionElement) {

    if (selectedPortfolioCardKey) {

        const selectedCard =
            selectedCards[0];

        if (selectedCard) {

            chartSelectionElement.textContent =
                [
                    selectedCard.nomCarte,
                    selectedCard.edition
                ]
                    .filter(Boolean)
                    .join(" — ");

        } else {

            chartSelectionElement.textContent =
                displayName;
        }

    } else {

        chartSelectionElement.textContent =
            noFilters
                ? "📊 Portefeuille total"
                : selectedPortfolioCategory &&
                  selectedPortfolioEdition
                    ? `📊 Catégorie : ${selectedPortfolioCategory} · Édition : ${selectedPortfolioEdition}`
                    : selectedPortfolioEdition
                        ? `📚 Édition : ${selectedPortfolioEdition}`
                        : `📁 Catégorie : ${selectedPortfolioCategory}`;
    }

}

if (cardMetaElement) {

    if (
        selectedPortfolioCardKey &&
        selectedCards[0]
    ) {

        const selectedCard =
            selectedCards[0];

        cardMetaElement.innerHTML = "";

        [
            selectedCard.langue,
            selectedCard.etat
        ]
            .filter(Boolean)
            .forEach(value => {

                const badge =
                    document.createElement(
                        "span"
                    );

                badge.textContent =
                    value;

                cardMetaElement.appendChild(
                    badge
                );

            });

        cardMetaElement.hidden =
            false;

    } else {

        cardMetaElement.innerHTML =
            "";

        cardMetaElement.hidden =
            true;
    }

}

        const currentCards = noFilters
            ? allCards.length
            : selectedCards.length;

        const currentValue = noFilters
            ? currentTotal
            : Number(
                calculateCardsValue(selectedCards).toFixed(2)
            );

        
/*
 * Détails de valorisation de la carte sélectionnée.
 * Les exemplaires sont regroupés par nom, édition,
 * langue et état.
 */
if (cardMetaElement && selectedPortfolioCardKey) {

    const validPrices = selectedCards
        .map(card => Number(getEstimatedConditionPrice(card)))
        .filter(Number.isFinite);

    const quantity = selectedCards.length;

    const unitPrice = validPrices.length === quantity &&
        quantity > 0
        ? validPrices.reduce((sum, price) => sum + price, 0) / quantity
        : null;

    const details = document.createElement("div");

    details.style.marginTop = "12px";
    details.style.paddingTop = "10px";
    details.style.borderTop = "1px solid rgba(255,255,255,0.10)";
    details.style.lineHeight = "1.8";
    details.style.fontSize = "13px";

    details.innerHTML = `
        <div>
            Prix estimé / carte :
            <strong style="color:#60a5fa">
                ${unitPrice === null ? "—" : formatEuro(unitPrice)}
            </strong>
        </div>
        <div>
            Quantité :
            <strong>${quantity}</strong>
        </div>
        <div>
            Valeur totale :
            <strong>${formatEuro(currentValue)}</strong>
        </div>
    `;

    cardMetaElement.appendChild(details);
}


        // Bandeau central : mêmes données que les KPI et le graphique.
        const overviewName = document.getElementById("portfolio-overview-name");
        const overviewCount = document.getElementById("portfolio-overview-count");
        const overviewValue = document.getElementById("portfolio-overview-value");
        const selectionPlaceholder = document.getElementById("portfolio-selection-placeholder");
        if (overviewName) overviewName.textContent = selectedPortfolioCardKey ? "" : displayName;
        if (overviewCount) overviewCount.textContent = String(currentCards);
        if (overviewValue) overviewValue.textContent = formatEuro(currentValue);
        if (selectionPlaceholder) selectionPlaceholder.hidden = true;
        const fusionSummary = document.querySelector(".mtg-fusion-summary");
        if (fusionSummary) fusionSummary.classList.toggle("has-card", Boolean(selectedPortfolioCardKey));

        const weightElement =
    document.getElementById(
        "portfolio-category-weight"
    );


const portfolioWeight =
    currentTotal > 0
        ? Number(
            (
                (currentValue / currentTotal) *
                100
            ).toFixed(2)
        )
        : null;

if (weightElement) {
    weightElement.textContent =
        portfolioWeight === null
            ? "-"
            : `${portfolioWeight.toLocaleString(
                "fr-FR",
                {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 2
                }
            )} %`;

    weightElement.className = "";
}

                const selectedCardIds = new Set(
            selectedCards
                .map(card => card.id)
                .filter(id =>
                    id !== null &&
                    id !== undefined
                )
                .map(id => String(id))
        );

        const selectedCardHistoryByDate =
            new Map();

        if (selectedPortfolioCardKey) {
            estimatedPriceHistory
                .filter(row =>
                    selectedCardIds.has(
                        String(row.cardId)
                    )
                )
                .filter(row =>
                    row.date &&
                    String(row.date).slice(0, 10) >=
                        MODEL_START_DATE
                )
                .forEach(row => {
                    const date =
                        String(row.date).slice(0, 10);

                    const value =
                        Number(row.estimatedPrice);

                    if (!Number.isFinite(value)) {
                        return;
                    }

                    const existingValue =
                        selectedCardHistoryByDate
                            .get(date) || 0;

                    selectedCardHistoryByDate.set(
                        date,
                        existingValue + value
                    );
                });
        }

        const totalCardsElement =
            document.getElementById("total-cards");

        const totalValueElement =
            document.getElementById("total-value");

        const changeElement =
            document.getElementById("portfolio-change");

        const changePctElement =
            document.getElementById("portfolio-change-pct");

        const totalCardsLabel =
            document.getElementById("total-cards-label");

        const totalValueLabel =
            document.getElementById("total-value-label");

        const changeLabel =
            document.getElementById("portfolio-change-label");

        const changePctLabel =
            document.getElementById(
                "portfolio-change-pct-label"
            );
        if (totalCardsElement) {
            totalCardsElement.textContent =
                currentCards.toLocaleString("fr-FR");
        }

        if (totalValueElement) {
            totalValueElement.textContent =
                formatEuro(currentValue);
        }

        if (totalCardsLabel) {
    totalCardsLabel.textContent = noFilters
        ? "Cartes totales"
        : `Cartes — ${kpiDisplayName}`;
}

if (totalValueLabel) {
    totalValueLabel.textContent = noFilters
        ? "Valeur estimée portefeuille"
        : `Valeur estimée — ${kpiDisplayName}`;
}

        if (changeLabel) {
            changeLabel.textContent = noFilters
                ? "Variation depuis hier"
                : `Variation — ${displayName}`;
        }

        if (changePctLabel) {
            changePctLabel.textContent = noFilters
                ? "Variation %"
                : `Variation % — ${displayName}`;
        }

        const getSelectedRowValue = row => {
    /*
     * Portefeuille complet.
     */
    if (noFilters) {
        return Number(row.totalValue);
    }

    /*
 * Carte individuelle :
 * historique issu de estimated-price-history.json.
 */
if (selectedPortfolioCardKey) {
    const date =
        String(row.date).slice(0, 10);

    // Le snapshot du jour provient des cartes réellement possédées.
    // Le fichier d'historique des prix peut ne pas encore inclure ce jour.
    // Utiliser exactement la même valeur pour le tracé et les KPI.
    if (date === today) {
        return Number.isFinite(Number(currentValue))
            ? Number(currentValue)
            : null;
    }

    const historicalValue = selectedCardHistoryByDate.get(date);
    if (historicalValue === null || historicalValue === undefined ||
        !Number.isFinite(Number(historicalValue))) {
        return null;
    }
    return Number(historicalValue);
}

    /*
     * Catégorie + édition.
     */
    if (
        selectedPortfolioCategory &&
        selectedPortfolioEdition
    ) {
        const value =
            row.categoryEditionValues?.[
                selectedPortfolioCategory
            ]?.[
                selectedPortfolioEdition
            ];

        if (
            value === null ||
            value === undefined ||
            Number.isNaN(Number(value))
        ) {
            return null;
        }

        return Number(value);
    }

    /*
     * Édition seule.
     */
    if (selectedPortfolioEdition) {
        const value =
            row.editionValues?.[
                selectedPortfolioEdition
            ];

        if (
            value === null ||
            value === undefined ||
            Number.isNaN(Number(value))
        ) {
            return null;
        }

        return Number(value);
    }

    /*
     * Catégorie seule.
     */
    if (selectedPortfolioCategory) {
        const value =
            row.categoryValues?.[
                selectedPortfolioCategory
            ];

        if (
            value === null ||
            value === undefined ||
            Number.isNaN(Number(value))
        ) {
            return null;
        }

        return Number(value);
    }

    return null;
};

const performanceDays =
    Number(portfolioPerformancePeriod) || 30;

const performanceKey =
    `perf${performanceDays}d`;

const performanceLabels = {
    1: "1 jour",
    7: "7 jours",
    14: "14 jours",
    30: "30 jours",
    60: "60 jours",
    90: "90 jours",
    180: "180 jours",
    365: "1 an",
    730: "2 ans",
    1825: "5 ans"
};

const performanceLabel =
    performanceLabels[performanceDays] ||
    `${performanceDays} jours`;

const valueChangeLabel =
    document.getElementById(
        "portfolio-value-change-label"
    );

const constantChangeLabel =
    document.getElementById(
        "portfolio-constant-change-label"
    );

if (valueChangeLabel) {
    valueChangeLabel.textContent =
        `Variation valeur ${performanceLabel}`;
}

if (constantChangeLabel) {
    constantChangeLabel.textContent =
        `Périmètre constant ${performanceLabel}`;
}

/*
 * 1) Variation de la valeur réelle
 *    → inclut les entrées/sorties de cartes.
 */
let selectedValueChange = null;
let selectedValueAmount = null;

const latestHistoryRow =
    filteredHistory.length
        ? filteredHistory[
            filteredHistory.length - 1
        ]
        : null;

if (latestHistoryRow?.date) {

    const latestDate =
        String(latestHistoryRow.date)
            .slice(0, 10);

    const targetDate =
        shiftIsoDate(
            latestDate,
            -performanceDays
        );

    /*
     * On ne compare jamais avec une date
     * antérieure au changement de modèle.
     */
    if (targetDate >= MODEL_START_DATE) {

        /*
         * Période stricte :
         * pas de fallback sur une autre date.
         */
        const targetHistoryRow =
            filteredHistory.find(row =>
                String(row.date)
                    .slice(0, 10) ===
                targetDate
            );

        if (targetHistoryRow) {

            const startValue =
                getSelectedRowValue(
                    targetHistoryRow
                );

            const endValue =
                getSelectedRowValue(
                    latestHistoryRow
                );

            // Une valeur absente ne doit jamais être convertie en zéro :
            // Number(null) === 0 produisait des variations artificielles de -100 %.
            if (
                startValue !== null &&
                startValue !== undefined &&
                endValue !== null &&
                endValue !== undefined &&
                Number.isFinite(Number(startValue)) &&
                Number.isFinite(Number(endValue)) &&
                Number(startValue) > 0 &&
                Number(endValue) > 0
            ) {

                selectedValueChange =
                    (
                        (
                            Number(endValue) -
                            Number(startValue)
                        ) /
                        Number(startValue)
                    ) * 100;

                selectedValueAmount =
    Number(endValue) - Number(startValue);
            }
        }
    }
}


const calculateFilteredConstantPerformance = (
    days
) => {

    selectedConstantAmount = null;

    const latestRow =
        filteredHistory.length
            ? filteredHistory[
                filteredHistory.length - 1
            ]
            : null;

    if (!latestRow?.date) {
        return null;
    }

    const latestDate =
        String(latestRow.date)
            .slice(0, 10);

    const targetDate =
        shiftIsoDate(
            latestDate,
            -days
        );

    /*
     * La période complète doit être couverte
     * par le modèle actuel.
     */
    if (targetDate < MODEL_START_DATE) {
        return null;
    }

    /*
     * On exige la date exacte.
     * Aucun fallback vers une période plus courte.
     */
    const targetRow =
        filteredHistory.find(row =>
            String(row.date)
                .slice(0, 10) ===
            targetDate
        );

    if (!targetRow) {
        return null;
    }

    /*
     * Copies ajoutées APRÈS la date de départ.
     *
     * Elles sont présentes aujourd'hui mais
     * n'étaient pas présentes au début de la période :
     * elles doivent donc être exclues du périmètre
     * constant.
     */
    const addedAfterTargetIds =
        new Set();

    filteredHistory
        .filter(row =>
            row.date > targetDate &&
            row.date <= latestDate
        )
        .forEach(row => {

            const added =
                Array.isArray(
                    row.collectionChanges?.added
                )
                    ? row.collectionChanges.added
                    : [];

            added.forEach(card => {

                const id =
                    card?.id ??
                    card?.cardId;

                if (
                    id !== null &&
                    id !== undefined
                ) {
                    addedAfterTargetIds.add(
                        String(id)
                    );
                }
            });
        });

    /*
     * Prix connus à la date exacte de départ.
     *
     * On conserve pour chaque ID le dernier prix
     * disponible jusqu'à targetDate.
     */
    const historicalPricesById =
        new Map();

    estimatedPriceHistory
        .filter(row =>
            row?.cardId !== null &&
            row?.cardId !== undefined &&
            row?.date &&
            String(row.date)
                .slice(0, 10) >=
                MODEL_START_DATE &&
            String(row.date)
                .slice(0, 10) <=
                targetDate
        )
        .sort((a, b) =>
            String(a.date)
                .localeCompare(
                    String(b.date)
                )
        )
        .forEach(row => {
            historicalPricesById.set(
                String(row.cardId),
                row
            );
        });

    let previousValue = 0;
    let currentValue = 0;
    let comparableCards = 0;

    allCards.forEach(card => {

        const cardId =
            String(card.id);

        /*
         * Carte entrée dans la collection
         * pendant la période :
         * NON comparable.
         */
        if (
            addedAfterTargetIds.has(
                cardId
            )
        ) {
            return;
        }

        const category =
            String(
                card.categorie ||
                "Non classé"
            ).trim();

        const edition =
            String(
                card.edition ||
                "Édition inconnue"
            ).trim();

        /*
         * Respect des filtres actuellement
         * sélectionnés.
         */
        if (
            selectedPortfolioCategory &&
            category !==
                selectedPortfolioCategory
        ) {
            return;
        }

        if (
            selectedPortfolioEdition &&
            edition !==
                selectedPortfolioEdition
        ) {
            return;
        }

        if (
            selectedPortfolioCardKey &&
            getPortfolioCardKey(card) !==
                selectedPortfolioCardKey
        ) {
            return;
        }

        const historicalRow =
            historicalPricesById.get(
                cardId
            );

        /*
         * Aucun prix historique exploitable
         * à la date de départ :
         * carte non comparable.
         */
        if (!historicalRow) {
            return;
        }

        let estimatedByCondition =
            historicalRow
                .estimatedByCondition;

        if (
            typeof estimatedByCondition ===
            "string"
        ) {
            try {
                estimatedByCondition =
                    JSON.parse(
                        estimatedByCondition
                    );
            } catch {
                estimatedByCondition = null;
            }
        }

        const condition =
            String(
                card.etat || ""
            ).toUpperCase();

        const previousPrice =
            Number(
                estimatedByCondition
                    ?.[condition] ??
                estimatedByCondition
                    ?.NM ??
                historicalRow
                    .estimatedConditionPrice ??
                historicalRow
                    .estimatedPrice ??
                0
            );

        const currentPrice =
            Number(
                getEstimatedConditionPrice(
                    card
                ) || 0
            );

        if (
            previousPrice <= 0 ||
            currentPrice <= 0
        ) {
            return;
        }

        previousValue +=
            previousPrice;

        currentValue +=
            currentPrice;

        comparableCards += 1;
    });

    if (
        comparableCards === 0 ||
        previousValue <= 0
    ) {
        return null;
    }

    selectedConstantAmount =
    currentValue - previousValue;

return (
    (
        currentValue -
        previousValue
    ) /
    previousValue
) * 100;
};

/*
 * 2) Variation à base constante
 *    → uniquement les cartes comparables
 *      sur toute la période.
 */
let selectedConstantChange = null;
let selectedConstantAmount = null;

if (noFilters) {

    const performance =
        portfolioSummary
            ?.performance
            ?.[performanceKey];

    selectedConstantChange =
        performance?.performance ??
        null;

} else if (
    selectedPortfolioCategory &&
    !selectedPortfolioEdition &&
    !selectedPortfolioCardKey
) {

    /*
     * Pour une catégorie seule,
     * on conserve le calcul backend existant.
     */
    const categoryRow =
        Array.isArray(categorySummary)
            ? categorySummary.find(row =>
                String(
                    row.categorie ||
                    "Non classé"
                ).trim() ===
                selectedPortfolioCategory
            )
            : null;

    selectedConstantChange =
        categoryRow?.[performanceKey] ??
        null;

} else {

    /*
     * Édition seule,
     * Catégorie + Édition,
     * ou carte précise.
     */
    selectedConstantChange =
        calculateFilteredConstantPerformance(
            performanceDays
        );
}

/*
 * Calcul du montant exact à périmètre constant
 * pour toutes les cartes ou une catégorie seule.
 * Le pourcentage existant reste inchangé.
 */
if (
    noFilters ||
    (
        selectedPortfolioCategory &&
        !selectedPortfolioEdition &&
        !selectedPortfolioCardKey
    )
) {
    calculateFilteredConstantPerformance(
        performanceDays
    );
}

/*
 * Affichage des deux KPI.
 *
 * On garde temporairement les anciens IDs HTML.
 * On les renommera proprement dans index.html
 * à l'étape suivante.
 */
const valueChangeElement =
    document.getElementById(
        "portfolio-value-change"
    );

const constantChangeElement =
    document.getElementById(
        "portfolio-constant-change"
    );

const setKpiValue = (
    element,
    value,
    unavailableText = "—"
) => {

    if (!element) {
        return;
    }

    if (
        value === null ||
        value === undefined ||
        !Number.isFinite(Number(value))
    ) {

        element.textContent =
            unavailableText;

        element.className =
            "portfolio-kpi-unavailable";

        return;
    }

    element.textContent =
        formatPercent(value);

    element.className =
        Number(value) >= 0
            ? "score-positive"
            : "score-negative";
};


setKpiValue(
    valueChangeElement,
    selectedValueChange
);

const showKpiAmount = (element, amount, approximate = false) => {
    if (!element) return;

    let amountElement =
        document.getElementById(`${element.id}-amount`);

    if (!amountElement) {
        amountElement = document.createElement("div");
        amountElement.id = `${element.id}-amount`;
        amountElement.style.fontSize = "0.82em";
        amountElement.style.marginTop = "3px";

        element.insertAdjacentElement("afterend", amountElement);
    }

    if (amount === null || !Number.isFinite(Number(amount))) {
        amountElement.textContent = "—";
        amountElement.className = "portfolio-kpi-unavailable";
        return;
    }

    amountElement.textContent =
        `${approximate ? "≈ " : ""}${formatSignedEuro(amount)}`;

    amountElement.className =
        Number(amount) >= 0
            ? "score-positive"
            : "score-negative";
};

showKpiAmount(valueChangeElement, selectedValueAmount);


showKpiAmount(
    constantChangeElement,
    selectedConstantAmount
);
setKpiValue(
    constantChangeElement,
    selectedConstantChange
);

        let previousValue = null;

        if (noFilters || historicalBreakdownAvailable) {
            for (
                let index = filteredHistory.length - 1;
                index >= 0;
                index -= 1
            ) {
                const row = filteredHistory[index];

                if (row.date >= today) {
                    continue;
                }

                const candidateValue =
                    getSelectedRowValue(row);

                if (
                    candidateValue !== null &&
                    candidateValue !== undefined &&
                    !Number.isNaN(Number(candidateValue))
                ) {
                    previousValue =
                        Number(candidateValue);

                    break;
                }
            }
        }

        const change =
            previousValue === null
                ? null
                : Number(
                    (currentValue - previousValue).toFixed(2)
                );

        const changePct =
            previousValue === null ||
            previousValue === 0
                ? null
                : Number(
                    (
                        (change / previousValue) *
                        100
                    ).toFixed(2)
                );

        if (changeElement) {
            if (change === null) {
                changeElement.textContent = "-";
                changeElement.className = "";
            } else {
                changeElement.textContent =
                    formatSignedEuro(change);

                changeElement.className =
                    change >= 0
                        ? "score-positive"
                        : "score-negative";
            }
        }

        if (changePctElement) {
            if (changePct === null) {
                changePctElement.textContent = "-";
                changePctElement.className = "";
            } else {
                changePctElement.textContent =
                    formatPercent(changePct);

                changePctElement.className =
                    changePct >= 0
                        ? "score-positive"
                        : "score-negative";
            }
        }

        function changeCardMatchesCurrentSelection(card) {
    if (!card) {
        return false;
    }

    const cardEdition =
        String(card.edition || "").trim();

    const editionMatches =
        !selectedPortfolioEdition ||
        cardEdition === selectedPortfolioEdition;

    const cardMatches =
        !selectedPortfolioCardKey ||
        getPortfolioCardKey(card) ===
            selectedPortfolioCardKey;

    return editionMatches && cardMatches;
}

function getVisibleCollectionChanges(row) {
    const changes =
        row?.collectionChanges || {};

    const added =
        Array.isArray(changes.added)
            ? changes.added.filter(card => {
                if (
                    !changeCardMatchesCurrentSelection(card)
                ) {
                    return false;
                }

                if (!selectedPortfolioCategory) {
                    return true;
                }

                return String(
                    card.categorie || "Non classé"
                ).trim() === selectedPortfolioCategory;
            })
            : [];

    const removed =
        Array.isArray(changes.removed)
            ? changes.removed.filter(card => {
                if (
                    !changeCardMatchesCurrentSelection(card)
                ) {
                    return false;
                }

                if (!selectedPortfolioCategory) {
                    return true;
                }

                return String(
                    card.categorie || "Non classé"
                ).trim() === selectedPortfolioCategory;
            })
            : [];

    const moved =
        Array.isArray(changes.moved)
            ? changes.moved.filter(card => {
                if (
                    !changeCardMatchesCurrentSelection(card)
                ) {
                    return false;
                }

                /*
                 * Dans le portefeuille total ou sur une carte
                 * individuelle, tous les déplacements pertinents
                 * peuvent être affichés.
                 */
                if (
                    !selectedPortfolioCategory
                ) {
                    return (
                        noFilters ||
                        Boolean(selectedPortfolioCardKey)
                    );
                }

                const fromCategory =
                    String(
                        card.fromCategory ||
                        "Non classé"
                    ).trim();

                const toCategory =
                    String(
                        card.toCategory ||
                        "Non classé"
                    ).trim();

                /*
                 * Le déplacement apparaît dans l'ancien
                 * et dans le nouveau classeur.
                 */
                return (
                    fromCategory ===
                        selectedPortfolioCategory ||
                    toCategory ===
                        selectedPortfolioCategory
                );
            })
            : [];

    return {
        added,
        removed,
        moved
    };
}

function rowHasVisibleCollectionChanges(row) {
    const changes =
        getVisibleCollectionChanges(row);

    return (
        changes.added.length > 0 ||
        changes.removed.length > 0 ||
        changes.moved.length > 0
    );
}

        const visibleHistory =
            prepareResponsiveChartRows(
                filteredHistory,
                portfolioChartPeriod,
                ctx
            );



        const data = visibleHistory.map(
            getSelectedRowValue
        );

        const chartLabel = noFilters
    ? "Valeur estimée du portefeuille (€)"
    : selectedPortfolioCardKey
        ? `${displayName} — valeur actuelle (€)`
        : `${displayName} (€)`;

        if (portfolioChart) {
            portfolioChart.destroy();
        }
        portfolioChart = new Chart(ctx, {
            type: "line",

            data: {
                labels: visibleHistory.map(row =>
                    formatPortfolioChartDate(
                        row.date,
                        portfolioChartPeriod
                    )
                ),

                datasets: [
    {
    label: chartLabel,

    data,

    tension:
        0.32,

    spanGaps:
        false,

    fill:
        true,

    borderColor:
        "#3ea6ff",

    borderWidth:
        2.5,

    backgroundColor(context) {

        const chart =
            context.chart;

        const {
            ctx,
            chartArea
        } = chart;


        if (!chartArea) {
    return "rgba(62, 166, 255, 0.06)";
}


        const gradient =
            ctx.createLinearGradient(
                0,
                chartArea.top,
                0,
                chartArea.bottom
            );


        gradient.addColorStop(
    0,
    "rgba(62, 166, 255, 0.17)"
);

gradient.addColorStop(
    0.55,
    "rgba(62, 166, 255, 0.045)"
);

gradient.addColorStop(
    1,
    "rgba(62, 166, 255, 0.00)"
);


        return gradient;
    },

        pointRadius(context) {
    const row =
        visibleHistory[context.dataIndex];

    if (rowHasVisibleCollectionChanges(row)) {
        return 5;
    }

    if (
    portfolioChartPeriod === "1y" ||
    portfolioChartPeriod === "all"
) {
    return 0;
}

return visibleHistory.length > 120
    ? 0
    : 2;
},

        pointHoverRadius: 6,

        segment: {
            borderDash(context) {
    const destinationRow =
        visibleHistory[
            context.p1DataIndex
        ];

    return rowHasVisibleCollectionChanges(
        destinationRow
    )
        ? [6, 5]
        : undefined;
}
        }
    }
]
            },

            options: {
                responsive: true,
                animation: false,

                interaction: {
                    mode: "index",
                    intersect: false
                },

                plugins: {
                    legend: {
    display: false
},

tooltip: {
    callbacks: {
        label(context) {
            const value = context.parsed.y;

            if (
                value === null ||
                value === undefined
            ) {
                return `${context.dataset.label} : -`;
            }

            const lines = [
                `${context.dataset.label} : ${formatEuro(value)}`
            ];

            const row =
    visibleHistory[context.dataIndex];

const changes =
    getVisibleCollectionChanges(row);

const added = changes.added;
const removed = changes.removed;
const moved = changes.moved;

if (added.length) {
    lines.push(
        `${added.length} carte${
            added.length > 1 ? "s" : ""
        } ajoutée${
            added.length > 1 ? "s" : ""
        }`
    );

    added.slice(0, 5).forEach(card => {
        lines.push(
            `+ ${[
                card.nomCarte,
                card.edition,
                card.langue,
                card.etat
            ]
                .filter(Boolean)
                .join(" — ")}`
        );
    });

    if (added.length > 5) {
        lines.push(
            `+ ${added.length - 5} autre(s)`
        );
    }
}

if (removed.length) {
    lines.push(
        `${removed.length} carte${
            removed.length > 1 ? "s" : ""
        } retirée${
            removed.length > 1 ? "s" : ""
        }`
    );

    removed.slice(0, 5).forEach(card => {
        lines.push(
            `− ${[
                card.nomCarte,
                card.edition,
                card.langue,
                card.etat
            ]
                .filter(Boolean)
                .join(" — ")}`
        );
    });

    if (removed.length > 5) {
        lines.push(
            `− ${removed.length - 5} autre(s)`
        );
    }
}

if (moved.length) {
    lines.push(
        `${moved.length} carte${
            moved.length > 1 ? "s" : ""
        } déplacée${
            moved.length > 1 ? "s" : ""
        }`
    );

    moved.slice(0, 5).forEach(card => {
        lines.push(
            `↪ ${card.nomCarte} : ${
                card.fromCategory ||
                "Non classé"
            } → ${
                card.toCategory ||
                "Non classé"
            }`
        );
    });

    if (moved.length > 5) {
        lines.push(
            `↪ ${moved.length - 5} autre(s)`
        );
    }
}



            return lines;
        }
    }
}
},
                scales: {
                    x: {
                        ticks: {
                            color: "#9da8ba",
                            autoSkip: true,
                            maxTicksLimit: 12,
                            maxRotation: 0,
                            minRotation: 0
                        },

                        grid: {
    color:
        "rgba(255,255,255,0.055)",

    drawBorder:
        false
}
                    },

                    y: {
                        beginAtZero: false,

                        ticks: {
                            color: "#9da8ba",

                            callback(value) {
                                return formatEuro(value);
                            }
                        },

                        grid: {
    color:
        "rgba(255,255,255,0.055)",

    drawBorder:
        false
}
                    }
                }
            }
        });
    }

currentPortfolioChartRenderer =
    renderSelectedPortfolioChart;

setupPortfolioMoversControls();

setupPortfolioChartPeriodButtons(
    renderSelectedPortfolioChart
);

setupPortfolioChartFrequencyButtons(renderSelectedPortfolioChart);



setupPortfolioChartResize(
    renderSelectedPortfolioChart
);

renderSelectedPortfolioChart();
}

const INVESTMENT_PERIOD_FIELDS = [
    "perf7d",
    "perf30d",
    "perf60d",
    "perf180d",
    "perf365d"
];

const INVESTMENT_PERIOD_MIN_COVERAGE = 0.20;

function hasInvestmentPerformanceValue(value) {
    return (
        value !== null &&
        value !== undefined &&
        value !== "" &&
        Number.isFinite(Number(value))
    );
}

function getAvailableInvestmentPeriods(rows) {
    const totalRows = rows.length;

    if (!totalRows) {
        return new Set();
    }

    const periodDays = {
        perf7d: 7,
        perf30d: 30,
        perf60d: 60,
        perf180d: 180,
        perf365d: 365
    };

    return new Set(
        INVESTMENT_PERIOD_FIELDS.filter(field => {

            const days = periodDays[field];

            if (!isModelPeriodAvailable(days)) {
                return false;
            }

            const availableRows = rows.filter(row =>
                hasInvestmentPerformanceValue(row[field])
            ).length;

            return (
                availableRows / totalRows >=
                INVESTMENT_PERIOD_MIN_COVERAGE
            );
        })
    );
}

function updateInvestmentPeriodColumns(rows) {
    const availablePeriods =
        getAvailableInvestmentPeriods(rows);

    document
        .querySelectorAll("[data-investment-period]")
        .forEach(element => {
            const period =
                element.dataset.investmentPeriod;

            element.hidden =
                !availablePeriods.has(period);
        });

    updateInvestmentSummaryPeriodOptions(
    availablePeriods
);

    return availablePeriods;
}

const INVESTMENT_SUMMARY_PERIOD_LABELS = {
    "7d": "7 jours",
    "30d": "30 jours",
    "60d": "60 jours",
    "180d": "180 jours",
    "365d": "365 jours"
};

function getInvestmentSummaryPeriodLabel(period) {
    return (
        INVESTMENT_SUMMARY_PERIOD_LABELS[
            period
        ] || period
    );
}

function setupInvestmentSummaryPeriodSelector() {
    const select =
        document.getElementById(
            "investment-summary-period"
        );

    if (!select) {
        return;
    }

    select.value =
        currentInvestmentSummaryPeriod;

    select.onchange = () => {
        currentInvestmentSummaryPeriod =
            select.value || "7d";

        renderInvestmentAnalysis();
    };
}

function updateInvestmentSummaryPeriodOptions(
    availablePeriods
) {
    const select =
        document.getElementById(
            "investment-summary-period"
        );

    if (!select) {
        return;
    }

    [...select.options].forEach(option => {
        const performanceField =
            `perf${option.value}`;

        option.disabled =
            !availablePeriods.has(
                performanceField
            );
    });

    const selectedOption =
        [...select.options].find(
            option =>
                option.value ===
                currentInvestmentSummaryPeriod
        );

    if (
        selectedOption &&
        !selectedOption.disabled
    ) {
        select.value =
            currentInvestmentSummaryPeriod;

        return;
    }

    const firstAvailableOption =
        [...select.options].find(
            option => !option.disabled
        );

    if (firstAvailableOption) {
        currentInvestmentSummaryPeriod =
            firstAvailableOption.value;

        select.value =
            currentInvestmentSummaryPeriod;
    }
}

function setupInvestmentFilters() {
    document
        .querySelectorAll(".investment-filter")
        .forEach(input => {
            input.oninput =
                renderInvestmentAnalysis;
        });
}

function getInvestmentFilters() {
    const filters = {};

    document
        .querySelectorAll(".investment-filter")
        .forEach(input => {
            const key =
                input.dataset.filter;

            const value =
                input.value.trim();

            if (key && value) {
                filters[key] = value;
            }
        });

    return filters;
}

function matchesInvestmentFilter(
    card,
    key,
    filterValue
) {
    const numericKeys = [
    "quantity",
    "currentEstimatedPrice",
    "lotValue",
    "perf7d",
    "perf30d",
    "perf60d",
    "perf180d",
    "perf365d",
    "changeLot7d",
    "changeLot30d",
    "changeLot60d",
    "changeLot180d",
    "changeLot365d",
    "confidence"
];

    if (numericKeys.includes(key)) {
        const value =
    String(key).startsWith("changeLot")
        ? getInvestmentSortValue(card, key)
        : card[key];

        /*
         * Une période sans historique ne doit pas
         * être considérée comme égale à zéro.
         */
        if (
            value === null ||
            value === undefined ||
            value === ""
        ) {
            return false;
        }

        return matchesNumericFilter(
            Number(value),
            filterValue
        );
    }

    return normalizeText(
        String(card[key] || "")
    ).includes(
        normalizeText(filterValue)
    );
}

function getFilteredInvestmentRows() {
    const filters =
        getInvestmentFilters();

    return allInvestmentAnalysis.filter(card =>
        Object.entries(filters).every(
            ([key, value]) =>
                matchesInvestmentFilter(
                    card,
                    key,
                    value
                )
        )
    );
}

async function loadInvestmentAnalysis() {
    const status = document.getElementById("investment-status");
    if (!status) return;

    try {
        allInvestmentAnalysis = await window.apiAdapter.getInvestmentAnalysis();

        status.textContent =
            `${allInvestmentAnalysis.length} lignes analysées`;

        updateInvestmentPeriodColumns(
    allInvestmentAnalysis
);

setupInvestmentFilters();
setupInvestmentSummaryPeriodSelector();

const variationSortSelect = document.getElementById("investment-variation-sort-mode");

if (variationSortSelect) {
    variationSortSelect.value = investmentVariationSortMode;

    variationSortSelect.onchange = () => {
        investmentVariationSortMode = variationSortSelect.value;
        renderInvestmentAnalysis();
    };
}

        document
            .querySelectorAll("#tab-investment-analysis .sortable")
            .forEach(header => {
                header.onclick = () => {
                    const newSort = header.dataset.sort;

                    if (newSort === currentInvestmentSort) {
                        currentInvestmentDirection =
                            currentInvestmentDirection === "asc" ? "desc" : "asc";
                    } else {
                        currentInvestmentSort = newSort;
                        currentInvestmentDirection = "desc";
                    }

                    renderInvestmentAnalysis();
                };
            });

        renderInvestmentAnalysis();
    } catch (error) {
        console.error(error);
        status.textContent = "Erreur : " + error.message;
    }
}

async function loadTopMovers() {
    const status = document.getElementById("movers-status");
    if (!status) return;

    try {
        allMovers = await window.apiAdapter.getTopMovers();

        status.textContent = `${allMovers.length} lignes analysées`;

        document.querySelectorAll(".sortable:not(.collection-sortable):not(.opportunity-sortable)").forEach(header => {
            header.onclick = () => {
                const newSort = header.dataset.sort;

                if (newSort === currentMoverSort) {
                    currentMoverDirection =
                        currentMoverDirection === "asc" ? "desc" : "asc";
                } else {
                    currentMoverSort = newSort;
                    currentMoverDirection = "desc";
                }

                renderTopMovers();
            };
        });

        renderTopMovers();
    } catch (error) {
        console.error(error);
        status.textContent = "Erreur : " + error.message;
    }
}

function getInvestmentPeriodChange(card, period) {
    const currentPrice =
        Number(card.currentEstimatedPrice);

    const previousPrice =
        Number(card[`price${period}`]);

    if (
    !Number.isFinite(currentPrice) ||
    !Number.isFinite(previousPrice) ||
    currentPrice < 0 ||
    previousPrice <= 0
) {
    return null;
}

    const quantity =
        Math.max(
            1,
            Number(card.quantity || 1)
        );

    const perCard =
        currentPrice - previousPrice;

    return {
        perCard,
        lot: perCard * quantity,
        quantity
    };
}

function getInvestmentSortValue(card, sortKey) {
        const periodMatch = String(sortKey || "").match(
        /^changeLot(7d|30d|60d|180d|365d)$/
    );

    if (periodMatch && investmentVariationSortMode === "pct") {
        const performance = card[`perf${periodMatch[1]}`];

        return hasInvestmentPerformanceValue(performance)
            ? Number(performance)
            : null;
    }
    const lotChangeMatch =
        String(sortKey || "").match(
            /^changeLot(7d|30d|60d|180d|365d)$/
        );

    if (lotChangeMatch) {
        const period =
            lotChangeMatch[1];

        const change =
            getInvestmentPeriodChange(
                card,
                period
            );

        return change
            ? change.lot
            : null;
    }

    return card[sortKey];
}

function formatInvestmentPeriod(card, period) {
    const performance =
        card[`perf${period}`];

    if (
        performance === null ||
        performance === undefined
    ) {
        return "-";
    }

    const change =
        getInvestmentPeriodChange(
            card,
            period
        );

    if (!change) {
        return formatOptionalPercent(
            performance
        );
    }

    const lotChange =
        change.quantity > 1
            ? `
                <div class="muted">
                    ${formatSignedEuro(change.lot)}
                    sur le lot
                </div>
            `
            : "";

    return `
        <div>
            <strong>
                ${formatOptionalPercent(performance)}
            </strong>
        </div>

        <div class="muted">
            ${formatSignedEuro(change.perCard)}
            ${
                change.quantity > 1
                    ? "par carte"
                    : ""
            }
        </div>

        ${lotChange}
    `;
}

function getInvestmentCardLabel(card) {
    return [
        card.nomCarte,
        card.edition,
        card.langue,
        card.etat,
        `Qté ${Math.max(
            1,
            Number(card.quantity || 1)
        )}`
    ]
        .filter(Boolean)
        .join(" · ");
}

function calculateInvestmentSummary(
    rows,
    period
) {
    const analyzedValue = rows.reduce(
        (total, card) =>
            total +
            Number(card.lotValue || 0),
        0
    );

    const periodDays =
    Number(
        String(period)
            .replace("d", "")
    );

if (
    !Number.isFinite(periodDays) ||
    !isModelPeriodAvailable(periodDays)
) {
    return {
        analyzedValue,
        rowsCount: rows.length,

        rowsWithHistoryCount: 0,

        periodChange: null,
        periodPerformance: null,

        positiveCount: 0,
        negativeCount: 0,
        stableCount: 0,
        coveragePct: 0,

        topContributions: [],
        worstContributions: []
    };
}

    const rowsWithHistory = rows
        .map(card => ({
            card,

            change:
                getInvestmentPeriodChange(
                    card,
                    period
                )
        }))
        .filter(row =>
            row.change !== null &&
            Number.isFinite(
                Number(row.change.lot)
            )
        );

    const currentPeriodValue =
        rowsWithHistory.reduce(
            (total, row) => {
                const currentPrice =
                    Number(
                        row.card
                            .currentEstimatedPrice
                    );

                return (
                    total +
                    currentPrice *
                        row.change.quantity
                );
            },
            0
        );

    const previousPeriodValue =
        rowsWithHistory.reduce(
            (total, row) => {
                const previousPrice =
                    Number(
                        row.card[
                            `price${period}`
                        ]
                    );

                return (
                    total +
                    previousPrice *
                        row.change.quantity
                );
            },
            0
        );

    const periodChange =
        rowsWithHistory.length
            ? currentPeriodValue -
                previousPeriodValue
            : null;

    const periodPerformance =
        previousPeriodValue > 0
            ? (
                periodChange /
                previousPeriodValue
            ) * 100
            : null;

    const topContributions = [
    ...rowsWithHistory
]
    .filter(row =>
        row.change.perCard > 0
    )
    .sort(
        (a, b) =>
            b.change.perCard -
            a.change.perCard
    )
    .slice(0, 10);

const worstContributions = [
    ...rowsWithHistory
]
    .filter(row =>
        row.change.perCard < 0
    )
    .sort(
        (a, b) =>
            a.change.perCard -
            b.change.perCard
    )
    .slice(0, 10);

    const positiveCount =
    rowsWithHistory.filter(
        row => row.change.lot > 0
    ).length;

const negativeCount =
    rowsWithHistory.filter(
        row => row.change.lot < 0
    ).length;

const stableCount =
    rowsWithHistory.filter(
        row =>
            Math.abs(row.change.lot) <
            0.005
    ).length;

const coveragePct =
    rows.length > 0
        ? (
            rowsWithHistory.length /
            rows.length
        ) * 100
        : 0;

    return {
    analyzedValue,
    rowsCount: rows.length,

    rowsWithHistoryCount:
        rowsWithHistory.length,

    periodChange,
    periodPerformance,

    positiveCount,
    negativeCount,
    stableCount,
    coveragePct,

    topContributions,
    worstContributions
};
}

function setInvestmentSummaryValue(
    element,
    value,
    className = ""
) {
    if (!element) {
        return;
    }

    element.textContent = value;
    element.className = className;
}

function renderInvestmentRanking(
    element,
    rows,
    type
) {
    if (!element) {
        return;
    }

    if (!rows.length) {
        element.innerHTML = `
            <div class="investment-ranking-empty">
                ${
                    type === "positive"
                        ? "Aucune contribution positive"
                        : "Aucune baisse sur la sélection"
                }
            </div>
        `;

        return;
    }

    element.innerHTML = rows
        .map((row, index) => {
            const card = row.card;

            const changeClass =
                row.change.lot >= 0
                    ? "score-positive"
                    : "score-negative";

            const detail = [
                card.edition,
                card.langue,
                card.etat,
                `Qté ${Math.max(
                    1,
                    Number(
                        card.quantity || 1
                    )
                )}`
            ]
                .filter(Boolean)
                .join(" · ");

            return `
                <div class="investment-ranking-row">
                    <div class="investment-ranking-position">
                        ${index + 1}
                    </div>

                    <div class="investment-ranking-card-info">
                        <strong>
                            ${escapeHtml(
                                card.nomCarte ||
                                "Carte inconnue"
                            )}
                        </strong>

                        <small>
                            ${escapeHtml(detail)}
                        </small>
                    </div>

                    <div class="${changeClass}">
                        ${formatSignedEuro(
    row.change.perCard
)}
                    </div>
                </div>
            `;
        })
        .join("");
}

function updateInvestmentSummary(rows) {
    const period =
        currentInvestmentSummaryPeriod;

    const periodLabel =
        getInvestmentSummaryPeriodLabel(
            period
        );

    const summary =
        calculateInvestmentSummary(
            rows,
            period
        );

    const valueElement =
        document.getElementById(
            "investment-summary-value"
        );

    const valueDetailElement =
        document.getElementById(
            "investment-summary-value-detail"
        );

    const performanceLabelElement =
        document.getElementById(
            "investment-summary-performance-label"
        );

    const performanceElement =
        document.getElementById(
            "investment-summary-performance"
        );

    const performanceDetailElement =
        document.getElementById(
            "investment-summary-performance-detail"
        );

    const directionLabelElement =
    document.getElementById(
        "investment-summary-direction-label"
    );

const directionElement =
    document.getElementById(
        "investment-summary-direction"
    );

const directionDetailElement =
    document.getElementById(
        "investment-summary-direction-detail"
    );

const coverageLabelElement =
    document.getElementById(
        "investment-summary-coverage-label"
    );

const coverageElement =
    document.getElementById(
        "investment-summary-coverage"
    );

const coverageDetailElement =
    document.getElementById(
        "investment-summary-coverage-detail"
    );

    const topLabelElement =
        document.getElementById(
            "investment-summary-top-label"
        );

    const topListElement =
        document.getElementById(
            "investment-summary-top-list"
        );

    const worstLabelElement =
        document.getElementById(
            "investment-summary-worst-label"
        );

    const worstListElement =
        document.getElementById(
            "investment-summary-worst-list"
        );

    setInvestmentSummaryValue(
        valueElement,
        formatEuro(summary.analyzedValue)
    );

    if (valueDetailElement) {
        valueDetailElement.textContent =
            `${summary.rowsCount} lot${
                summary.rowsCount > 1
                    ? "s"
                    : ""
            } affiché${
                summary.rowsCount > 1
                    ? "s"
                    : ""
            }`;
    }

    if (performanceLabelElement) {
        performanceLabelElement.textContent =
            `Performance ${periodLabel}`;
    }

    if (topLabelElement) {
        topLabelElement.textContent =
            `Top 10 contributions — ${periodLabel}`;
    }

    if (worstLabelElement) {
        worstLabelElement.textContent =
            `Pires 10 contributions — ${periodLabel}`;
    }

    if (directionLabelElement) {
    directionLabelElement.textContent =
        `Lots en hausse / baisse — ${periodLabel}`;
}

if (coverageLabelElement) {
    coverageLabelElement.textContent =
        `Couverture historique — ${periodLabel}`;
}

    if (
        summary.periodChange === null ||
        summary.periodPerformance === null
    ) {
        setInvestmentSummaryValue(
            performanceElement,
            "-"
        );

        if (performanceDetailElement) {
            performanceDetailElement.textContent =
                `Historique ${periodLabel} insuffisant`;
        }

        if (topListElement) {
            topListElement.innerHTML = `
                <div class="investment-ranking-empty">
                    Historique insuffisant
                </div>
            `;
        }

        if (worstListElement) {
            worstListElement.innerHTML = `
                <div class="investment-ranking-empty">
                    Historique insuffisant
                </div>
            `;
        }

        setInvestmentSummaryValue(
    directionElement,
    "-"
);

if (directionDetailElement) {
    directionDetailElement.textContent =
        `Historique ${periodLabel} insuffisant`;
}

setInvestmentSummaryValue(
    coverageElement,
    `0 / ${summary.rowsCount}`
);

if (coverageDetailElement) {
    coverageDetailElement.textContent =
        "0,0 % des lots affichés";
}

        return;
    }

    const performanceClass =
        summary.periodChange >= 0
            ? "score-positive"
            : "score-negative";

    setInvestmentSummaryValue(
        performanceElement,
        formatSignedEuro(
            summary.periodChange
        ),
        performanceClass
    );

    if (performanceDetailElement) {
        performanceDetailElement.textContent =
            `${formatPercent(
                summary.periodPerformance
            )} · ${
                summary.rowsWithHistoryCount
            } lot${
                summary.rowsWithHistoryCount > 1
                    ? "s"
                    : ""
            } avec historique`;
    }

    setInvestmentSummaryValue(
    directionElement,
    `${summary.positiveCount} / ${summary.negativeCount}`
);

if (directionDetailElement) {
    directionDetailElement.textContent =
        `${summary.positiveCount} en hausse · ` +
        `${summary.negativeCount} en baisse · ` +
        `${summary.stableCount} stable${
            summary.stableCount > 1
                ? "s"
                : ""
        }`;
}

setInvestmentSummaryValue(
    coverageElement,
    `${summary.rowsWithHistoryCount} / ${summary.rowsCount}`
);

if (coverageDetailElement) {
    coverageDetailElement.textContent =
        `${summary.coveragePct.toLocaleString(
            "fr-FR",
            {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1
            }
        )} % des lots affichés`;
}

    renderInvestmentRanking(
        topListElement,
        summary.topContributions,
        "positive"
    );

    renderInvestmentRanking(
        worstListElement,
        summary.worstContributions,
        "negative"
    );
}

function renderInvestmentAnalysis() {
    const tbody = document.getElementById("investment-analysis-body");
    if (!tbody) return;

    const availablePeriods =
    getAvailableInvestmentPeriods(
        allInvestmentAnalysis
    );

    const filteredRows =
    getFilteredInvestmentRows();

    updateInvestmentSummary(
    filteredRows
);

const sortedRows = [...filteredRows].sort(
    (a, b) => {
        return compareValues(
            getInvestmentSortValue(
                a,
                currentInvestmentSort
            ),
            getInvestmentSortValue(
                b,
                currentInvestmentSort
            ),
            currentInvestmentDirection
        );
    }
);

const status =
    document.getElementById(
        "investment-status"
    );

if (status) {
    status.textContent =
        filteredRows.length ===
        allInvestmentAnalysis.length
            ? `${allInvestmentAnalysis.length} lignes analysées`
            : `${filteredRows.length} ligne${
                filteredRows.length > 1 ? "s" : ""
            } affichée${
                filteredRows.length > 1 ? "s" : ""
            } sur ${allInvestmentAnalysis.length}`;
}


const rankingSortKey =
    /^changeLot(7d|30d|60d|180d|365d)$/.test(currentInvestmentSort)
        ? currentInvestmentSort
        : `changeLot${currentInvestmentSummaryPeriod}`;

const rankingRows =
    [...filteredRows]
        .filter(card => {
            const value =
                getInvestmentSortValue(
                    card,
                    rankingSortKey
                );

            return (
                value !== null &&
                value !== undefined &&
                Number.isFinite(Number(value))
            );
        })
        .sort((a, b) =>
            compareValues(
                getInvestmentSortValue(
                    a,
                    rankingSortKey
                ),
                getInvestmentSortValue(
                    b,
                    rankingSortKey
                ),
                "desc"
            )
        );

const topRows =
    rankingRows.slice(
        0,
        INVESTMENT_TOP_BOTTOM_LIMIT
    );

const bottomRows =
    rankingRows.slice(
        -INVESTMENT_TOP_BOTTOM_LIMIT
    );

const limitedRows = [];

const seenInvestmentIds =
    new Set();

[
    ...topRows,
    ...bottomRows
].forEach(card => {

    const key =
        String(card.id);

    if (!seenInvestmentIds.has(key)) {
        seenInvestmentIds.add(key);
        limitedRows.push(card);
    }
});

const displayedRows =
    investmentShowAll
        ? sortedRows
        : limitedRows.sort((a, b) => compareValues(
            getInvestmentSortValue(a, currentInvestmentSort),
            getInvestmentSortValue(b, currentInvestmentSort),
            currentInvestmentDirection
        ));

    tbody.innerHTML = "";

    displayedRows.forEach(card => {


        const scryfallUrl =
            card.scryfallUri ||
            (
                card.scryfallId
                    ? `https://scryfall.com/card/${card.scryfallId}`
                    : null
            );

        tbody.innerHTML += `
            <tr
                onclick="showInvestmentDetails(${card.id})"
                class="${
                    Number(selectedInvestmentCardId) === Number(card.id)
                        ? "selected-row"
                        : ""
                }"
                style="cursor:pointer;"
            >
                <td>
                    <strong>${escapeHtml(card.nomCarte || "-")}</strong>
                </td>

                <td>${mtgEditionLabel(card.edition)}</td>
                <td>${escapeHtml(card.langue || "-")}</td>
                <td>${escapeHtml(card.etat || "-")}</td>
                <td>${Number(card.quantity || 1)}</td>

                <td class="price">
                    ${formatEuro(card.currentEstimatedPrice)}
                </td>

                <td class="price">
                    <strong>${formatEuro(card.lotValue)}</strong>
                </td>

                ${availablePeriods.has("perf7d") ? `
    <td class="${performanceClass(card.perf7d)}">
        ${formatInvestmentPeriod(card, "7d")}
    </td>
` : ""}

${availablePeriods.has("perf30d") ? `
    <td class="${performanceClass(card.perf30d)}">
        ${formatInvestmentPeriod(card, "30d")}
    </td>
` : ""}

${availablePeriods.has("perf60d") ? `
    <td class="${performanceClass(card.perf60d)}">
        ${formatInvestmentPeriod(card, "60d")}
    </td>
` : ""}

${availablePeriods.has("perf180d") ? `
    <td class="${performanceClass(card.perf180d)}">
        ${formatInvestmentPeriod(card, "180d")}
    </td>
` : ""}

${availablePeriods.has("perf365d") ? `
    <td class="${performanceClass(card.perf365d)}">
        ${formatInvestmentPeriod(card, "365d")}
    </td>
` : ""}

                <td>
                    ${
                        card.confidence !== null &&
                        card.confidence !== undefined
                            ? `${Number(card.confidence).toFixed(0)} %`
                            : "-"
                    }
                </td>

                <td class="links">
                    ${
                        scryfallUrl
                            ? `
                                <a
                                    href="${escapeHtml(scryfallUrl)}"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onclick="event.stopPropagation()"
                                >
                                    Scryfall
                                </a>
                            `
                            : "-"
                    }
                </td>
            </tr>
        `;
    });

    const toggleButton =
    document.getElementById(
        "investment-toggle-all"
    );

if (toggleButton) {

    toggleButton.hidden =
    !investmentShowAll &&
    filteredRows.length <=
        displayedRows.length;

    toggleButton.textContent =
        investmentShowAll
            ? "Afficher Top 100 + Flop 100"
            : "Afficher toutes les cartes";

    toggleButton.onclick = () => {

        investmentShowAll =
            !investmentShowAll;

        renderInvestmentAnalysis();
    };
}

if (status) {

    if (investmentShowAll) {

        status.textContent =
            `${displayedRows.length} carte${
                displayedRows.length > 1
                    ? "s"
                    : ""
            } affichée${
                displayedRows.length > 1
                    ? "s"
                    : ""
            }`;

    } else {

        status.textContent =
            `${displayedRows.length} cartes affichées sur ` +
            `${filteredRows.length} — ` +
            `Top ${Math.min(100, topRows.length)} + ` +
            `Flop ${Math.min(100, bottomRows.length)} — ` +
            `${getInvestmentSummaryPeriodLabel(
                currentInvestmentSummaryPeriod
            )}`;
    }
}

    updateInvestmentHeaderState();
}

function openInvestmentDrawer() {
    const drawer = document.getElementById("investment-drawer");
    if (drawer) {
        drawer.classList.add("visible");
    }
}

function closeInvestmentDrawer() {
    const drawer = document.getElementById("investment-drawer");
    if (drawer) {
        drawer.classList.remove("visible");
    }
}

function calculateInvestmentScore(card) {
    const confidence = Number(card.confidence || 0);
    const observationDays = Number(card.observationDaysCount || 0);

    const confidenceScore = Math.min(confidence, 100);
    const observationScore = Math.min(observationDays * 10, 100);

    const performanceScore = Math.max(
        0,
        Math.min(
            100,
            50 + Number(card.perf30d || card.perf7d || 0)
        )
    );

    return Math.round(
        confidenceScore * 0.5 +
        observationScore * 0.25 +
        performanceScore * 0.25
    );
}

function formatStars(score) {
    const value = Number(score || 0);

    if (value >= 85) return "★★★★★";
    if (value >= 70) return "★★★★☆";
    if (value >= 55) return "★★★☆☆";
    if (value >= 40) return "★★☆☆☆";
    return "★☆☆☆☆";
}

function updateInvestmentDrawerHeader(card) {
    const title = document.getElementById("investment-drawer-title");
    const subtitle = document.getElementById("investment-drawer-subtitle");
    const score = document.getElementById("investment-drawer-score");

    const investmentScore = calculateInvestmentScore(card);

    if (title) {
        title.textContent = card.nomCarte || "-";
    }

    if (subtitle) {
        subtitle.textContent = `${card.edition || "-"} · ${card.langue || "-"} · ${card.etat || "-"} · Qté ${Number(card.quantity || 1)}`;
    }

    if (score) {
        score.innerHTML = `
            <strong>${formatStars(investmentScore)}</strong>
            <span>Score investissement : ${investmentScore} / 100</span>
        `;
    }
}

async function showInvestmentDetails(cardId) {
    selectedInvestmentCardId = cardId;
    renderInvestmentAnalysis();
    openInvestmentDrawer();

    const investmentCard = allInvestmentAnalysis.find(row =>
        Number(row.id) === Number(cardId)
    );

    if (!investmentCard) {
        console.error("Carte investissement introuvable :", cardId);
        return;
    }

    updateInvestmentDrawerHeader(investmentCard);

    const container = document.getElementById("investment-details");

    if (container) {
        container.innerHTML = `
            <h3>${escapeHtml(investmentCard.nomCarte || "-")}</h3>

            <p class="muted">
                ${escapeHtml(investmentCard.edition || "-")} ·
                ${escapeHtml(investmentCard.langue || "-")} ·
                ${escapeHtml(investmentCard.etat || "-")} ·
                Qté ${Number(investmentCard.quantity || 1)}
            </p>

            <div class="detail-performances">
                <span>
                    <strong>Prix modèle</strong><br>
                    ${formatEuro(investmentCard.currentEstimatedPrice)}
                </span>

                <span>
                    <strong>Valeur lot</strong><br>
                    ${formatEuro(investmentCard.lotValue)}
                </span>

                <span>
                    <strong>Confiance</strong><br>
                    ${
                        investmentCard.confidence !== null &&
                        investmentCard.confidence !== undefined
                            ? `${Number(investmentCard.confidence).toFixed(0)} %`
                            : "-"
                    }
                </span>

                <span>
                    <strong>Jours observés</strong><br>
                    ${investmentCard.observationDaysCount ?? "-"}
                </span>
            </div>

            <hr>

            <p>
    <strong>Performance :</strong><br>

    7j :
    <span class="${performanceClass(
        isModelPeriodAvailable(7)
            ? investmentCard.perf7d
            : null
    )}">
        ${formatModelPerformance(
            investmentCard.perf7d,
            7
        )}
    </span><br>

    30j :
    <span class="${performanceClass(
        isModelPeriodAvailable(30)
            ? investmentCard.perf30d
            : null
    )}">
        ${formatModelPerformance(
            investmentCard.perf30d,
            30
        )}
    </span><br>

    60j :
    <span class="${performanceClass(
        isModelPeriodAvailable(60)
            ? investmentCard.perf60d
            : null
    )}">
        ${formatModelPerformance(
            investmentCard.perf60d,
            60
        )}
    </span><br>

    180j :
    <span class="${performanceClass(
        isModelPeriodAvailable(180)
            ? investmentCard.perf180d
            : null
    )}">
        ${formatModelPerformance(
            investmentCard.perf180d,
            180
        )}
    </span><br>

    365j :
    <span class="${performanceClass(
        isModelPeriodAvailable(365)
            ? investmentCard.perf365d
            : null
    )}">
        ${formatModelPerformance(
            investmentCard.perf365d,
            365
        )}
    </span>
</p>

            <hr>

            <p>
                <strong>Modèle :</strong>
                ${escapeHtml(investmentCard.pricingModel || "-")}<br>

                <strong>Source :</strong>
                ${escapeHtml(investmentCard.gradeModelSource || "-")}
            </p>
        `;
    }

    try {
    const detail = await window.apiAdapter.getCardDetail(cardId);

    if (Number(selectedInvestmentCardId) !== Number(cardId)) {
        return;
    }

    const modelCard = detail?.card || {};

    renderInvestmentModelCards(modelCard);
    renderInvestmentChart(cardId);
} catch (error) {
    console.error("Erreur chargement détail modèle :", error);
}
}

function renderInvestmentModelCards(card) {
    if (!card) return;

    const condition =
        String(card.etat || "NM").toUpperCase();

    const priceContainer =
        document.getElementById("investment-model-price");

    const referenceContainer =
        document.getElementById("investment-model-reference");

    const weightsContainer =
        document.getElementById("investment-model-weights");

    const observationsContainer =
        document.getElementById("investment-model-observations");

    const ratiosContainer =
        document.getElementById("investment-model-ratios");

    const estimatedPrice =
        getEstimatedConditionPrice(card);

    const rawObservedPrice =
        card.observedMinByCondition?.[condition] ??
        null;

    const reliableObservedPrice =
        card.reliableObservedByCondition?.[condition] ??
        rawObservedPrice ??
        null;

    const reliability =
        card.observationReliabilityByCondition?.[condition] ??
        null;

    if (priceContainer) {
        priceContainer.innerHTML = `
            <div class="drawer-grid">
                <div>Prix estimé</div>
                <div>${formatOptionalEuro(estimatedPrice)}</div>

                <div>Trend Cardmarket</div>
                <div>${formatOptionalEuro(card.trendPrice)}</div>

                <div>Moyenne 30 jours</div>
                <div>${formatOptionalEuro(card.avg30)}</div>

                <div>Prix observé brut</div>
                <div>${formatOptionalEuro(rawObservedPrice)}</div>

                <div>Prix observé fiabilisé</div>
                <div>${formatOptionalEuro(reliableObservedPrice)}</div>

                <div>Fiabilité de l’état</div>
                <div>${formatReliability(reliability)}</div>

                <div>Confiance globale</div>
                <div>
                    ${
                        card.gradeModelConfidence !== null &&
                        card.gradeModelConfidence !== undefined
                            ? `${Number(card.gradeModelConfidence).toFixed(0)} %`
                            : "-"
                    }
                </div>
            </div>
        `;
    }

    if (referenceContainer) {
        const referenceType =
            card.usesExternalReference
                ? "Proxy externe"
                : "Même impression";

        const referenceRole =
            card.marketReferenceRole === "evolution_only"
                ? "Évolution uniquement"
                : card.marketReferenceRole === "level_and_evolution"
                    ? "Niveau et évolution"
                    : card.marketReferenceRole || "-";

        referenceContainer.innerHTML = `
            <div class="drawer-grid">
                <div>Type</div>
                <div>${escapeHtml(referenceType)}</div>

                <div>Carte</div>
                <div>${escapeHtml(card.referenceName || card.nomCarte || "-")}</div>

                <div>Édition</div>
                <div>${escapeHtml(card.referenceEdition || card.edition || "-")}</div>

                <div>Langue</div>
                <div>${escapeHtml(card.referenceLanguage || card.langue || "-")}</div>

                <div>Rôle</div>
                <div>${escapeHtml(referenceRole)}</div>

                <div>Référence trouvée</div>
                <div>${card.referenceCardFound ? "Oui" : "Non"}</div>
            </div>
        `;
    }

    if (weightsContainer) {
        const calibration = String(card.gradeModelSource || "").split(" · ").find(part => part.startsWith("Variante :"));
        weightsContainer.innerHTML =
            (calibration ? `<p class="muted">${escapeHtml(calibration)}</p>` : "") +
            renderBayesianWeights(card.bayesianWeights);
    }

    if (observationsContainer) {
        observationsContainer.innerHTML =
            renderObservationTable(card);
    }

    if (ratiosContainer) {
        ratiosContainer.innerHTML =
            renderRatioTable(card.ratioByCondition);
    }
}

function formatOptionalEuro(value) {
    if (
        value === null ||
        value === undefined ||
        Number.isNaN(Number(value))
    ) {
        return "-";
    }

    return formatEuro(value);
}

function formatReliability(value) {
    if (
        value === null ||
        value === undefined ||
        Number.isNaN(Number(value))
    ) {
        return "-";
    }

    return `${Math.round(Number(value) * 100)} %`;
}

function renderBayesianWeights(weights) {
    if (!weights || typeof weights !== "object") {
        return `<p class="muted">Pondérations indisponibles.</p>`;
    }

    const rows = [
        ["Carte", weights.card],
        ["Édition, prix comparable", weights.sameEditionValue ?? weights.edition],
        ["Langue, prix comparable", weights.sameLanguageValue ?? weights.language],
        ["Autres cartes de prix comparable", weights.valuePeer],
        ["Global", weights.global]
    ].filter(([,value])=>value!==null && value!==undefined && Number.isFinite(Number(value)));

    return rows.map(([label, value]) => {
        const percent = Math.round(Number(value) * 1000) / 10;
        const percentLabel = percent.toLocaleString("fr-FR",{maximumFractionDigits:1});

        return `
            <div class="drawer-weight-row">
                <div class="drawer-weight-header">
                    <span>${label}</span>
                    <strong>${percentLabel} %</strong>
                </div>

                <div class="drawer-progress">
                    <div
                        class="drawer-progress-bar"
                        style="width:${Math.max(0, Math.min(percent, 100))}%"
                    ></div>
                </div>
            </div>
        `;
    }).join("");
}

function renderObservationTable(card) {
    const conditions = ["NM", "EX", "GD", "LP", "PL", "PO"];

    const raw =
        card.observedMinByCondition || {};

    const reliable =
        card.reliableObservedByCondition || {};

    const reliability =
        card.observationReliabilityByCondition || {};

    const rows = conditions.map(condition => `
        <tr>
            <td><strong>${condition}</strong></td>
            <td>${formatOptionalEuro(raw[condition])}</td>
            <td>${formatOptionalEuro(reliable[condition])}</td>
            <td>${formatReliability(reliability[condition])}</td>
        </tr>
    `).join("");

    return `
        <div class="drawer-observation-summary">
            <span>
                ${Number(card.observationDaysCount || 0)}
                jour(s)
            </span>

            <span>
                ${Number(card.observationRowsCount || 0)}
                observation(s)
            </span>

            <span>
                Fiabilité moyenne :
                ${formatReliability(card.averageObservationReliability)}
            </span>
        </div>

        <div class="drawer-table-wrapper">
            <table class="drawer-table">
                <thead>
                    <tr>
                        <th>État</th>
                        <th>Brut</th>
                        <th>Fiabilisé</th>
                        <th>Fiabilité</th>
                    </tr>
                </thead>
                <tbody>
                    ${rows}
                </tbody>
            </table>
        </div>
    `;
}

function renderRatioTable(ratios) {
    if (!ratios || typeof ratios !== "object") {
        return `<p class="muted">Ratios indisponibles.</p>`;
    }

    const conditions = ["NM", "EX", "GD", "LP", "PL", "PO"];

    return `
        <div class="drawer-grid">
            ${conditions.map(condition => `
                <div>${condition}</div>
                <div>
                    ${
                        ratios[condition] !== null &&
                        ratios[condition] !== undefined
                            ? `${(Number(ratios[condition]) * 100).toFixed(1)} %`
                            : "-"
                    }
                </div>
            `).join("")}
        </div>
    `;
}

function getInvestmentChartPeriodStartDate(
    rows,
    period
) {
    if (!Array.isArray(rows) || !rows.length) {
        return null;
    }

    if (period === "all") {
        return null;
    }

    const periodDays = {
        "1m": 30,
        "3m": 90,
        "6m": 180,
        "1y": 365
    };

    const days =
        periodDays[period];

    if (!days) {
        return null;
    }

    const lastDate =
        String(
            rows[rows.length - 1].date
        ).slice(0, 10);

    return shiftIsoDate(
        lastDate,
        -(days - 1)
    );
}


function aggregateInvestmentChartRowsWeekly(
    rows
) {
    if (!Array.isArray(rows) || !rows.length) {
        return [];
    }

    const weeklyRows = [];
    let currentWeekKey = null;
    let currentWeekRow = null;

    rows.forEach(row => {
        const isoDate =
            String(row.date).slice(0, 10);

        const [
            year,
            month,
            day
        ] = isoDate
            .split("-")
            .map(Number);

        const date =
            new Date(
                Date.UTC(
                    year,
                    month - 1,
                    day
                )
            );

        /*
         * Lundi = début de semaine.
         */
        const weekday =
            date.getUTCDay();

        const daysSinceMonday =
            (weekday + 6) % 7;

        date.setUTCDate(
            date.getUTCDate() -
            daysSinceMonday
        );

        const weekKey =
            date
                .toISOString()
                .slice(0, 10);

        /*
         * On conserve la dernière observation
         * disponible de chaque semaine.
         */
        if (weekKey !== currentWeekKey) {
            if (currentWeekRow) {
                weeklyRows.push(
                    currentWeekRow
                );
            }

            currentWeekKey =
                weekKey;

            currentWeekRow =
                row;
        } else {
            currentWeekRow =
                row;
        }
    });

    if (currentWeekRow) {
        weeklyRows.push(
            currentWeekRow
        );
    }

    return weeklyRows;
}


function prepareInvestmentChartRows(
    rows,
    period = investmentChartPeriod
) {
    if (!Array.isArray(rows) || !rows.length) {
        return [];
    }

    const startDate =
        getInvestmentChartPeriodStartDate(
            rows,
            period
        );

    let visibleRows =
        startDate
            ? rows.filter(row =>
                String(row.date)
                    .slice(0, 10) >=
                startDate
            )
            : [...rows];

    /*
     * Pour "Tout", on conserve le quotidien
     * tant que l'historique ne dépasse pas un an.
     *
     * Au-delà : affichage hebdomadaire uniquement.
     * L'historique original n'est jamais modifié.
     */
    if (
        period === "all" &&
        visibleRows.length > 365
    ) {
        visibleRows =
            aggregateInvestmentChartRowsWeekly(
                visibleRows
            );
    }

    return visibleRows;
}


function setupInvestmentChartPeriodButtons() {
    const buttons =
        document.querySelectorAll(
            "[data-investment-chart-period]"
        );

    buttons.forEach(button => {
        button.onclick = () => {
            const period =
                button.dataset
                    .investmentChartPeriod;

            if (!period) {
                return;
            }

            investmentChartPeriod =
                period;

            buttons.forEach(item =>
                item.classList.toggle(
                    "active",
                    item === button
                )
            );

            if (
                selectedInvestmentCardId !== null &&
                selectedInvestmentCardId !== undefined
            ) {
                renderInvestmentChart(
                    selectedInvestmentCardId
                );
            }
        };
    });
}

async function renderInvestmentChart(cardId) {
    const ctx = document.getElementById("investmentChart");
    if (!ctx) return;

    if (investmentChart) {
        investmentChart.destroy();
    }

    try {
        const detail = await window.apiAdapter.getCardDetail(cardId);

        if (Number(selectedInvestmentCardId) !== Number(cardId)) {
    return;
}

        if (!detail) {
            investmentChart = null;
            return;
        }

        const card = detail.card || {};
        const history = Array.isArray(detail.history)
            ? detail.history
            : [];

        const estimatedHistory = Array.isArray(detail.estimatedHistory)
            ? detail.estimatedHistory
            : [];

        const condition =
            String(card.etat || "NM").toUpperCase();

        const historyByDate = new Map();

        history.forEach(row => {
            if (!row.date) return;

            historyByDate.set(row.date, {
                ...row
            });
        });

        estimatedHistory.forEach(row => {
            if (!row.date) return;

            const existing =
                historyByDate.get(row.date) || {};

            historyByDate.set(row.date, {
                ...existing,
                ...row
            });
        });

const allChartRows =
    [...historyByDate.values()]
        .filter(row =>
            row.date &&
            String(row.date)
                .slice(0, 10) >=
                MODEL_START_DATE
        )
        .sort((a, b) =>
            String(a.date)
                .localeCompare(
                    String(b.date)
                )
        );

const chartRows =
    prepareInvestmentChartRows(
        allChartRows
    );

if (!chartRows.length) {
    investmentChart = null;
    return;
}

        const getTrendPrice = row =>
            row.trendPrice ??
            null;

        const getAvg30Price = row =>
            row.avg30 ??
            null;

        const getEstimatedPrice = row =>
            row.estimatedConditionPrice ??
            row.estimatedPrice ??
            row.estimatedByCondition?.[condition] ??
            null;

        const currentBuyTarget =
            card.buyTargetByCondition?.[condition] ??
            card.buyTargetByCondition?.NM ??
            null;

        const currentReliableObservation =
            card.reliableObservedByCondition?.[condition] ??
            card.observedMinByCondition?.[condition] ??
            null;

        const datasets = [
            {
                label: "Prix modèle (€)",
                data: chartRows.map(row =>
                    getEstimatedPrice(row)
                ),
                tension: 0.3,
                spanGaps: true
            },
            {
                label: "Trend Cardmarket (€)",
                data: chartRows.map(row =>
                    getTrendPrice(row)
                ),
                tension: 0.3,
                spanGaps: true
            },
            {
                label: "Moyenne 30 jours (€)",
                data: chartRows.map(row =>
                    getAvg30Price(row)
                ),
                tension: 0.3,
                spanGaps: true
            }
        ];

        if (
            currentBuyTarget !== null &&
            currentBuyTarget !== undefined
        ) {
            datasets.push({
                label: `Achat cible ${condition} (€)`,
                data: chartRows.map(() =>
                    Number(currentBuyTarget)
                ),
                tension: 0,
                pointRadius: 0,
                borderDash: [8, 6],
                spanGaps: true
            });
        }

        if (
            currentReliableObservation !== null &&
            currentReliableObservation !== undefined
        ) {
            datasets.push({
                label: `Observation fiabilisée ${condition} (€)`,
                data: chartRows.map(() =>
                    Number(currentReliableObservation)
                ),
                tension: 0,
                pointRadius: 0,
                borderDash: [3, 5],
                spanGaps: true
            });
        }

        investmentChart = new Chart(ctx, {
            type: "line",

            data: {
                labels: chartRows.map(row => row.date),
                datasets
            },

            options: {
                responsive: true,
                maintainAspectRatio: false,

                interaction: {
                    mode: "index",
                    intersect: false
                },

                plugins: {
                    legend: {
                        labels: {
                            color: "#f5f5f5",
                            usePointStyle: true,
                            boxWidth: 10
                        }
                    },

                    tooltip: {
                        callbacks: {
                            label(context) {
                                const value = context.parsed.y;

                                if (
                                    value === null ||
                                    value === undefined
                                ) {
                                    return `${context.dataset.label}: -`;
                                }

                                return `${context.dataset.label}: ${formatEuro(value)}`;
                            }
                        }
                    }
                },

                scales: {
                    x: {
                        ticks: {
                            color: "#9da8ba",
                            maxRotation: 45,
                            minRotation: 0
                        },

                        grid: {
                            color: "rgba(255,255,255,0.1)"
                        }
                    },

                    y: {
                        beginAtZero: false,

                        ticks: {
                            color: "#9da8ba",

                            callback(value) {
                                return formatEuro(value);
                            }
                        },

                        grid: {
                            color: "rgba(255,255,255,0.1)"
                        }
                    }
                }
            }
        });

    } catch (error) {
        console.error("Erreur graphique investissement :", error);
        investmentChart = null;
    }
}

function renderTopMovers() {
    const tbody = document.getElementById("movers-body");
    if (!tbody) return;

    const sortedMovers = [...allMovers].sort((a, b) => {
        const getValue = card => {
            if (currentMoverSort === "lotValue") {
                return (Number(card.currentPrice) || 0) *
                    (Number(card.quantity) || 1);
            }

            return card[currentMoverSort];
        };

        return compareValues(
            getValue(a),
            getValue(b),
            currentMoverDirection
        );
    });

    tbody.innerHTML = "";

    sortedMovers.forEach(card => {
        const quantity = Number(card.quantity || 1);
        const lotValue = (Number(card.currentPrice) || 0) * quantity;

        tbody.innerHTML += `
            <tr>
                <td><strong>${escapeHtml(card.nomCarte)}</strong></td>
                <td>${mtgEditionLabel(card.edition)}</td>
                <td>${escapeHtml(card.etat || "-")}</td>
                <td>${quantity}</td>
                <td class="price">${formatEuro(card.currentPrice)}</td>
                <td class="price">${formatEuro(lotValue)}</td>
                <td class="${performanceClass(card.perf7d)}">${formatOptionalPercent(card.perf7d)}</td>
                <td class="${performanceClass(card.perf30d)}">${formatOptionalPercent(card.perf30d)}</td>
                <td class="${performanceClass(card.perf90d)}">${formatOptionalPercent(card.perf90d)}</td>
                <td class="${performanceClass(card.perf180d)}">${formatOptionalPercent(card.perf180d)}</td>
                <td class="${performanceClass(card.perf365d)}">${formatOptionalPercent(card.perf365d)}</td>
            </tr>
        `;
    });

    updateMoverHeaderState();
}

function updateInvestmentHeaderState() {
    document
        .querySelectorAll("#tab-investment-analysis .sortable")
        .forEach(header => {
            header.classList.remove("active-sort", "sort-asc", "sort-desc");

            if (header.dataset.sort === currentInvestmentSort) {
                header.classList.add("active-sort");
                header.classList.add(
                    currentInvestmentDirection === "asc" ? "sort-asc" : "sort-desc"
                );
            }
        });
}

function updateMoverHeaderState() {
    document
        .querySelectorAll(".sortable:not(.collection-sortable):not(.opportunity-sortable)")
        .forEach(header => {
            header.classList.remove("active-sort", "sort-asc", "sort-desc");

            if (header.dataset.sort === currentMoverSort) {
                header.classList.add("active-sort");
                header.classList.add(
                    currentMoverDirection === "asc" ? "sort-asc" : "sort-desc"
                );
            }
        });
}

function fillOpportunityFilterSelect(
    selectId,
    values
) {
    const select =
        document.getElementById(selectId);

    if (!select) {
        return;
    }

    /*
     * Conserve uniquement l'option "Toutes"
     * avant de reconstruire la liste.
     */
    select.innerHTML = `
        <option value="">Toutes</option>
    `;

    values.forEach(value => {
        const option =
            document.createElement("option");

        option.value = value;
        option.textContent = value;

        select.appendChild(option);
    });
}

function buildOpportunityFilters() {
    const editions = [
        ...new Set(
            allOpportunities
                .map(card =>
                    String(card.edition || "").trim()
                )
                .filter(Boolean)
        )
    ].sort((a, b) =>
        a.localeCompare(
            b,
            "fr",
            { sensitivity: "base" }
        )
    );

    const languages = [
        ...new Set(
            allOpportunities
                .map(card =>
                    String(card.langue || "").trim()
                )
                .filter(Boolean)
        )
    ].sort((a, b) =>
        a.localeCompare(
            b,
            "fr",
            { sensitivity: "base" }
        )
    );

    fillOpportunityFilterSelect(
        "opp-filter-edition",
        editions
    );

    fillOpportunityFilterSelect(
        "opp-filter-language",
        languages
    );
}

function getOpportunityFilterValues() {
    return {
        card:
            document.getElementById(
                "opp-filter-card"
            )?.value.trim() || "",

        edition:
            document.getElementById(
                "opp-filter-edition"
            )?.value || "",

        language:
            document.getElementById(
                "opp-filter-language"
            )?.value || "",

        owned:
            document.getElementById(
                "opp-filter-owned"
            )?.value || "",

        condition:
            document.getElementById(
                "opp-filter-condition"
            )?.value || "",

        confidence:
            document.getElementById(
                "opp-filter-confidence"
            )?.value.trim() || "",

        score:
            document.getElementById(
                "opp-filter-score"
            )?.value.trim() || "",

        price:
            document.getElementById(
                "opp-filter-price"
            )?.value.trim() || "",

        gain:
            document.getElementById(
                "opp-filter-gain"
            )?.value.trim() || ""
    };
}

function getRecommendedOpportunityMetrics(card) {
    const metrics =
        getOpportunityMetrics(card);

    const best =
        getBestOpportunityCondition(card);

    if (!best) {
        return null;
    }

    const isNm =
        best.condition === "NM";

    const marketPrice =
        isNm
            ? metrics.marketNM
            : metrics.marketEX;

    const targetPrice =
        isNm
            ? metrics.targetNM
            : metrics.targetEX;

    if (
        marketPrice === null ||
        marketPrice === undefined ||
        targetPrice === null ||
        targetPrice === undefined
    ) {
        return null;
    }

    return {
        condition: best.condition,
        marketPrice:
            Number(marketPrice),
        targetPrice:
            Number(targetPrice),
        gain:
            Number(targetPrice) -
            Number(marketPrice),
        margin:
            Number(best.discount)
    };
}

function matchesOpportunityFilters(card) {
    const filters =
        getOpportunityFilterValues();

    if (
        filters.card &&
        !normalizeText(
            card.nomCarte || ""
        ).includes(
            normalizeText(filters.card)
        )
    ) {
        return false;
    }

    if (
        filters.edition &&
        String(card.edition || "") !==
            filters.edition
    ) {
        return false;
    }

    if (
        filters.language &&
        String(card.langue || "") !==
            filters.language
    ) {
        return false;
    }

    if (
        filters.owned === "yes" &&
        !card.owned
    ) {
        return false;
    }

    if (
        filters.owned === "no" &&
        card.owned
    ) {
        return false;
    }

    const recommended =
        getRecommendedOpportunityMetrics(card);

    if (
        filters.condition &&
        recommended?.condition !==
            filters.condition
    ) {
        return false;
    }

    const confidence =
        Number(
            card.gradeModelConfidence ??
            card.pricingConfidence ??
            card.confidence ??
            0
        );

    if (
        filters.confidence &&
        !matchesNumericFilter(
            confidence,
            filters.confidence
        )
    ) {
        return false;
    }

    const score =
        calculateOpportunityScore(card);

    if (
        filters.score &&
        !matchesNumericFilter(
            score,
            filters.score
        )
    ) {
        return false;
    }

    if (filters.price) {
        if (
            !recommended ||
            !matchesNumericFilter(
                recommended.marketPrice,
                filters.price
            )
        ) {
            return false;
        }
    }

    if (filters.gain) {
        if (
            !recommended ||
            !matchesNumericFilter(
                recommended.gain,
                filters.gain
            )
        ) {
            return false;
        }
    }

    return true;
}

function setupOpportunityFilters() {
    document
        .querySelectorAll(
            ".opportunity-filter"
        )
        .forEach(element => {
            element.oninput =
                renderOpportunities;

            element.onchange =
                renderOpportunities;
        });

    const resetButton =
        document.getElementById(
            "opp-filter-reset"
        );

    if (resetButton) {
        resetButton.onclick = () => {
            document
                .querySelectorAll(
                    ".opportunity-filter"
                )
                .forEach(element => {
                    element.value = "";
                });

            renderOpportunities();
        };
    }
}

let radarDetailsLoading=null,radarDetailsReady=false;
function ensureRadarDetails(){
    if(radarDetailsReady)return Promise.resolve(true);
    if(!radarDetailsLoading)radarDetailsLoading=loadRadarDetails()
        .then(ok=>(radarDetailsReady=ok===true,ok))
        .finally(()=>{radarDetailsLoading=null;});
    return radarDetailsLoading;
}
function loadOpportunities() {
    if (typeof window.loadRadarPurchase === "function") window.loadRadarPurchase();
    const details=document.getElementById("radar-full-details");
    if (!details) return ensureRadarDetails();
    if (!details.dataset.loaderAttached) {
        details.dataset.loaderAttached="1";
        details.addEventListener("toggle",()=>{if(details.open)ensureRadarDetails();});
    }
    if (details.open) return ensureRadarDetails();
}
async function loadRadarDetails() {

    const status =
        document.getElementById(
            "opportunities-status"
        );

    if (!status) {
        return false;
    }

    try {

        const radarData =
            await window.apiAdapter.getRadar();

        allRadarRows =
            radarData?.rows || [];

        radarSummary =
            radarData?.summary || {};
        radarStockStatus = radarData?.stockStatus||"unavailable";

        const historyStartDate =
            radarData?.historyStartDate ||
            "2026-08-22";

        const historyElement =
            document.getElementById(
                "radar-history-start"
            );

        if (historyElement) {

            const [
                year,
                month,
                day
            ] =
                historyStartDate.split("-");

            historyElement.textContent =
                day && month && year
                    ? `${day}/${month}/${year}`
                    : historyStartDate;
        }

        setupRadarLevelButtons();
        setupRadarFilters();
setupRadarSorting();
        updateRadarLevelCounts();

        updateRadarLearningState(allRadarRows);

        renderRadar();
        return true;

    } catch (error) {

        console.error(error);

        status.textContent =
            "Erreur Radar : " +
            error.message;
        return false;
    }
}

function updateRadarLearningState(rows = []) {

    const banner =
        document.getElementById(
            "radar-learning-banner"
        );

    const title =
        document.getElementById(
            "radar-learning-title"
        );

    const text =
        document.getElementById(
            "radar-learning-text"
        );

    if (!banner || !title || !text) {
        return;
    }


    const radarRows =
        Array.isArray(rows)
            ? rows
            : [];


    const tcg14Count =
        radarRows.filter(row =>
            row.marketRadar
                ?.tcg
                ?.horizons
                ?.["14d"]
                ?.available === true
        ).length;


    const cardmarket14Count =
        radarRows.filter(row =>
            row.marketRadar
                ?.cardmarket
                ?.horizons
                ?.["14d"]
                ?.available === true
        ).length;


    const tcg30Count =
        radarRows.filter(row =>
            row.marketRadar
                ?.tcg
                ?.horizons
                ?.["30d"]
                ?.available === true
        ).length;


    const cardmarket30Count =
        radarRows.filter(row =>
            row.marketRadar
                ?.cardmarket
                ?.horizons
                ?.["30d"]
                ?.available === true
        ).length;


    const externalHistoryAvailable =
        tcg14Count > 0 ||
        cardmarket14Count > 0;


    if (externalHistoryAvailable) {

        title.textContent =
            "📡 Radar marchés opérationnel";

        text.textContent =
            `Historique externe disponible : ` +
            `${tcg14Count} séries TCGplayer 14j, ` +
            `${cardmarket14Count} séries Cardmarket 14j, ` +
            `${tcg30Count} séries TCGplayer 30j et ` +
            `${cardmarket30Count} séries Cardmarket 30j. ` +
            `Les horizons 14/30/60/90 jours sont utilisés lorsqu'ils sont disponibles. ` +
            `L'historique du modèle interne reste suivi depuis le 22/08/2026.`;

        return;
    }


    title.textContent =
        "🧪 Phase d'apprentissage";

    text.textContent =
        "Le Radar accumule son historique. " +
        "Les signaux de marché apparaîtront " +
        "dès que suffisamment de données seront disponibles.";
}

function buildConvergenceRows() {

    const radarGroups =
        groupRadarRows(allRadarRows);

    const radarByKey =
    new Map();

radarGroups.forEach(group => {

    const key =
        [
            group.nomCarte || "",
            group.edition || ""
        ]
            .map(normalizeText)
            .join("||");

    const existing =
        radarByKey.get(key);

    /*
     * Si plusieurs langues existent dans Radar,
     * on conserve le groupe ayant le meilleur score.
     */
    if (
        !existing ||
        Number(group.bestScore || 0) >
        Number(existing.bestScore || 0)
    ) {
        radarByKey.set(
            key,
            group
        );
    }
});


    allConvergenceRows =
        allOpportunities
            .map(opportunity => {

                const key =
    [
        opportunity.nomCarte || "",
        opportunity.edition || ""
    ]
        .map(normalizeText)
        .join("||");


                const radar =
                    radarByKey.get(key);

                if (!radar) {
                    return null;
                }


                const recommended =
                    getRecommendedOpportunityMetrics(
                        opportunity
                    );

                if (!recommended) {
                    return null;
                }


                const opportunityScore =
                    Number(
                        calculateOpportunityScore(
                            opportunity
                        ) || 0
                    );


                const radarScore =
                    Number(
                        radar.bestScore || 0
                    );


                const pricingConfidence =
                    Number(
                        opportunity.gradeModelConfidence ??
                        opportunity.pricingConfidence ??
                        opportunity.confidence ??
                        0
                    );


                /*
                 * Score principal :
                 *
                 * 50 % qualité de l'opportunité
                 * 35 % dynamique Radar
                 * 15 % confiance pricing
                 */
                let convergenceScore =
                    opportunityScore * 0.50 +
                    radarScore * 0.35 +
                    pricingConfidence * 0.15;


                /*
                 * Garde-fou :
                 * une carte sans signal Radar positif
                 * ne doit pas devenir une forte convergence.
                 */
                if (!radarGroupHasSignal(radar)) {

                    convergenceScore =
                        Math.min(
                            convergenceScore,
                            59
                        );
                }


                /*
                 * Bonus léger si le Radar atteint
                 * le niveau d'alerte strict.
                 */
                if (radarGroupHasAlert(radar)) {

                    convergenceScore += 3;
                }


                convergenceScore =
                    Math.max(
                        0,
                        Math.min(
                            100,
                            convergenceScore
                        )
                    );


                return {

                    ...opportunity,

                    convergenceScore,

                    opportunityScore,

                    radarScore,

                    pricingConfidence,

                    recommended,

                    radarGroup:
                        radar

                };

            })
            .filter(Boolean)
            .sort(
                (a, b) =>
                    b.convergenceScore -
                    a.convergenceScore
            );
}


function getConvergenceLevel(row) {

    if (
        row.convergenceScore >= 80 &&
        row.radarScore >= 75 &&
        row.opportunityScore >= 70
    ) {
        return "strong";
    }


    if (
        row.convergenceScore >= 65 &&
        row.radarScore >= 60
    ) {
        return "watch";
    }


    return "other";
}


function matchesConvergenceLevel(row) {

    if (
        currentConvergenceDisplayLevel ===
        "all"
    ) {
        return true;
    }


    return (
        getConvergenceLevel(row) ===
        currentConvergenceDisplayLevel
    );
}


function updateConvergenceCounts() {

    const strong =
        allConvergenceRows.filter(
            row =>
                getConvergenceLevel(row) ===
                "strong"
        ).length;


    const watch =
        allConvergenceRows.filter(
            row =>
                getConvergenceLevel(row) ===
                "watch"
        ).length;


    const strongElement =
        document.getElementById(
            "convergence-count-strong"
        );

    const watchElement =
        document.getElementById(
            "convergence-count-watch"
        );

    const allElement =
        document.getElementById(
            "convergence-count-all"
        );

    const modeCount =
        document.getElementById(
            "convergence-mode-count"
        );


    if (strongElement) {
        strongElement.textContent = strong;
    }

    if (watchElement) {
        watchElement.textContent = watch;
    }

    if (allElement) {
        allElement.textContent =
            allConvergenceRows.length;
    }

    if (modeCount) {
        modeCount.textContent =
            allConvergenceRows.length;
    }
}


function setupConvergenceLevelButtons() {

    document
        .querySelectorAll(
            "[data-convergence-level]"
        )
        .forEach(button => {

            button.onclick = () => {

                currentConvergenceDisplayLevel =
                    button.dataset
                        .convergenceLevel ||
                    "strong";

                updateConvergenceLevelButtonState();
                renderConvergence();
            };
        });


    updateConvergenceLevelButtonState();
}


function updateConvergenceLevelButtonState() {

    document
        .querySelectorAll(
            "[data-convergence-level]"
        )
        .forEach(button => {

            button.classList.toggle(
                "active",
                button.dataset
                    .convergenceLevel ===
                    currentConvergenceDisplayLevel
            );
        });
}

function renderConvergence() {

    const tbody =
        document.getElementById(
            "convergence-body"
        );

    if (!tbody) {
        return;
    }


    const rows =
        allConvergenceRows
            .filter(
                matchesConvergenceLevel
            );


    const status =
        document.getElementById(
            "opportunities-status"
        );


    if (status) {

        status.textContent =
            `${rows.length} convergence${
                rows.length === 1 ? "" : "s"
            } affichée${
                rows.length === 1 ? "" : "s"
            }`;
    }


    tbody.innerHTML =
        rows
            .map(row => {

                const rec =
                    row.recommended;

                const radar =
                    row.radarGroup;

                const h30 =
                    radar?.horizons?.["30d"];

                const rSquared =
                    h30?.available
                        ? Number(
                            h30.rSquared
                        )
                        : null;


                const level =
                    getConvergenceLevel(
                        row
                    );


                const badge =
                    level === "strong"
                        ? "🔥"
                        : level === "watch"
                            ? "👀"
                            : "•";


                const scoreClass =
                    row.convergenceScore >= 80
                        ? "radar-signal-strong"
                        : row.convergenceScore >= 65
                            ? "radar-signal-probable"
                            : "radar-signal-neutral";


                return `
                    <tr>

                        <td>

                            <strong>
                                ${escapeHtml(
                                    row.nomCarte || ""
                                )}
                            </strong>

                            <div class="radar-card-subline">

                                ${escapeHtml(
                                    row.edition || ""
                                )}

                                ·

                                ${escapeHtml(
                                    row.langue || ""
                                )}

                                ·

                                ${rec.condition}

                            </div>

                        </td>


                        <td class="price">

                            ${formatEuro(
                                rec.marketPrice
                            )}

                        </td>


                        <td class="price">

                            ${formatEuro(
                                rec.targetPrice
                            )}

                        </td>


                        <td>

                            ${Math.round(
                                row.opportunityScore
                            )}

                        </td>


                        <td>

                            ${Math.round(
                                row.radarScore
                            )}

                        </td>


                        <td>

                            ${
                                Number.isFinite(
                                    rSquared
                                )
                                    ? `R² ${rSquared.toFixed(2)}`
                                    : "-"
                            }

                        </td>


                        <td>

                            <span class="${scoreClass}">

                                ${badge}

                                ${Math.round(
                                    row.convergenceScore
                                )}

                            </span>

                        </td>

                    </tr>
                `;

            })
            .join("");
}

function setupOpportunityModeButtons() {

    document
        .querySelectorAll(
            "[data-opportunity-mode]"
        )
        .forEach(button => {

            button.onclick = () => {

                currentOpportunityMode =
                    button.dataset.opportunityMode ||
                    "opportunities";

                updateOpportunityModeView();
            };
        });
}


function updateOpportunityModeButtonState() {

    document
        .querySelectorAll(
            "[data-opportunity-mode]"
        )
        .forEach(button => {

            button.classList.toggle(
                "active",
                button.dataset.opportunityMode ===
                    currentOpportunityMode
            );
        });
}


function updateOpportunityModeCounts() {

    const opportunityCount =
        document.getElementById(
            "opportunity-mode-count"
        );

    const radarCount =
        document.getElementById(
            "radar-mode-count"
        );

    const convergenceCount =
        document.getElementById(
            "convergence-mode-count"
        );


    if (opportunityCount) {

        opportunityCount.textContent =
            allOpportunities.length;
    }


    if (radarCount) {

        radarCount.textContent =
            groupRadarRows(
                allRadarRows
            ).length;
    }


    if (convergenceCount) {

        convergenceCount.textContent =
            allConvergenceRows.length;
    }
}


function isRadarAlert(row) {

    const score =
        Number(
            row.convictionScore || 0
        );

    const price =
        Number(
            row.latestPrice || 0
        );

    const h30 =
        row.horizons?.["30d"];

    const rSquared =
        Number(
            h30?.rSquared
        );

    return (
        row.signalLevel ===
            "Hausse forte" &&

        score >= 80 &&

        price >= 3 &&

        h30?.available === true &&

        Number.isFinite(
            rSquared
        ) &&

        rSquared >= 0.70
    );
}

function isRadarSignal(row) {

    return (
        row.signalLevel ===
            "Hausse forte" ||

        row.signalLevel ===
            "Hausse probable" ||

        row.signalLevel ===
            "Signal précoce"
    );
}

function getRadarGroupKey(row) {

    return [
        String(
            row.nomCarte || ""
        ).trim(),

        String(
            row.edition || ""
        ).trim(),

        String(
            row.langue || ""
        ).trim()
    ]
        .map(normalizeText)
        .join("||");
}


function groupRadarRows(rows) {

    const groups =
        new Map();


    rows.forEach(row => {

        const key =
            getRadarGroupKey(row);


        if (!groups.has(key)) {

            groups.set(
                key,
                {
                    key,
                    rows: []
                }
            );
        }


        groups
            .get(key)
            .rows
            .push(row);
    });


    return [...groups.values()]
        .map(group => {

            const sorted =
                [...group.rows]
                    .sort(
                        (a, b) =>
                            Number(
                                b.convictionScore ||
                                0
                            ) -
                            Number(
                                a.convictionScore ||
                                0
                            )
                    );


            const best =
                sorted[0];


            const nm =
                sorted.find(
                    row =>
                        row.condition === "NM"
                ) || null;


            const ex =
                sorted.find(
                    row =>
                        row.condition === "EX"
                ) || null;


            return {
                ...best,

                radarRows:
                    sorted,

                nm,

                ex,

                bestCondition:
                    best.condition || "-",

                bestScore:
                    Number(
                        best.convictionScore ||
                        0
                    )
            };
        });
}

function getRadarAlertAssessment(group) {

    const values =
        getRadarGroupValues(group);

    // Signal indépendant 24h : le prix TCGplayer en EUR doit être >= 5 €.
    const spike = group.marketRadar?.tcgOneDay;
    if (spike?.available && spike?.eligible && Number(spike.currentEur) >= 5) {
        return { eligible: true, score: spike.level === 3 ? 100 : spike.level === 2 ? 90 : 75,
            priority: "🔴 Prioritaire", type: spike.signal, oneDaySpike: true };
    }

    /*
     * Filtre économique principal.
     *
     * Une carte <= 5 € sur Cardmarket
     * ne peut pas être une Alerte.
     */
    if (
        values.cardmarketTrend === null ||
        values.cardmarketTrend <= 5
    ) {

        return {
            eligible: false,
            score: 0,
            type: null
        };
    }


    const signal =
        values.trendSignal || "";

    const momentum =
        values.momentum || "";


    /*
     * Helpers.
     */
    const positive =
        value =>
            Number.isFinite(
                Number(value)
            ) &&
            Number(value) > 0;


    const nonNegative =
        value =>
            value !== null && value !== undefined && value !== "" && Number.isFinite(
                Number(value)
            ) &&
            Number(value) >= 0;


    /*
     * Persistance moyen / long terme.
     *
     * On ne donne volontairement
     * pas trop d'importance au 14j ici :
     * une grosse carte peut progresser
     * lentement et régulièrement.
     */
    const persistenceValues = [

        values.tcg30,
        values.tcg60,
        values.tcg90,

        values.cm30,
        values.cm60,
        values.cm90

    ];


    const persistenceCount =
        persistenceValues.filter(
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


    /*
     * -------------------------------------------------
     * A — HAUSSE PERSISTANTE
     * -------------------------------------------------
     *
     * Cas typique :
     * carte ancienne / chère qui grimpe
     * sans rupture brutale.
     *
     * Il faut :
     * - Hausse confirmée
     * - au moins 4 horizons positifs sur 6
     * - présence de hausse dans les deux marchés
     */
    const persistentTrend =
        signal === "🔥 Hausse confirmée" &&
        persistenceCount >= 4 &&
        tcgPersistent >= 1 &&
        cmPersistent >= 1;


    /*
     * -------------------------------------------------
     * B — MOMENTUM CONFIRMÉ
     * -------------------------------------------------
     */
    const confirmedMomentum =
        momentum ===
            "🚀 Rupture confirmée" ||
        momentum ===
            "⚡ Accélération confirmée";


    /*
     * Rupture sur un seul marché :
     * on exige au moins une confirmation
     * courte de l'autre marché.
     */
    const usBreakoutConfirmed =
        momentum === "🚀 Rupture US" &&
        (
            positive(values.cm14) ||
            positive(values.cm30)
        );


    const euBreakoutConfirmed =
        momentum === "🚀 Rupture EU" &&
        (
            positive(values.tcg14) ||
            positive(values.tcg30)
        );


    /*
     * Accélération non confirmée :
     * elle n'est retenue que si la tendance
     * globale est déjà confirmée.
     */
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


    /*
     * -------------------------------------------------
     * C — HAUSSE FORTE SUR UN MARCHÉ
     * -------------------------------------------------
     *
     * Important pour ne pas rater une grosse carte
     * lorsque US et EU ne bougent pas exactement
     * au même moment.
     *
     * Le marché leader doit monter sur 30 + 60j,
     * et l'autre marché ne doit pas être clairement
     * en opposition.
     */
    const strongTcgTrend =
        signal === "🇺🇸 Hausse TCG" &&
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


    /*
     * -------------------------------------------------
     * SCORE DE PRIORITÉ
     * -------------------------------------------------
     *
     * Le score ne décide pas seul de l'alerte.
     * Il sert surtout à classer les alertes.
     */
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


    /*
     * Une carte financièrement significative
     * reçoit un petit bonus, sans permettre
     * au prix de dominer le signal.
     */
    if (
        values.cardmarketTrend >= 20
    ) {
        score += 3;
    }

    if (
        values.cardmarketTrend >= 50
    ) {
        score += 3;
    }

    if (
        values.cardmarketTrend >= 100
    ) {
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

    let priority = "🟢 Normale";

if (score >= 75) {
    priority = "🔴 Prioritaire";
}
else if (score >= 60) {
    priority = "🟠 Forte";
}
else if (score >= 45) {
    priority = "🟡 Intéressante";
}


    return {
        eligible,
        score,
        priority,
    type,

        persistentTrend,
        momentumAlert,
        strongSingleMarketTrend,

        persistenceCount
    };
}


function radarGroupHasAlert(group) {

    return getRadarAlertAssessment(
        group
    ).eligible;
}


function radarGroupHasSignal(group) {

    return group.radarRows.some(row => {

        const signal =
            row.marketRadar?.finalSignal;

        return (
            row.marketRadar?.tcgOneDay?.eligible === true ||
            signal === "🔥 Hausse confirmée" ||
            signal === "🇺🇸 Hausse TCG" ||
            signal === "🇪🇺 Hausse Cardmarket"
        );
    });
}


function matchesRadarGroupLevel(group) {

    if (currentRadarDisplayLevel === "all") {
        return true;
    }

    if (currentRadarDisplayLevel === "signal") {
        return radarGroupHasSignal(group);
    }

    return radarGroupHasAlert(group);
}


function setupRadarLevelButtons() {

    document
        .querySelectorAll("[data-radar-level]")
        .forEach(button => {

            button.onclick = () => {

                currentRadarDisplayLevel =
                    button.dataset.radarLevel || "all";

                updateRadarLevelButtonState();
                renderRadar();
            };
        });

    updateRadarLevelButtonState();
}


function updateRadarLevelButtonState() {

    document
        .querySelectorAll("[data-radar-level]")
        .forEach(button => {

            button.classList.toggle(
                "active",
                button.dataset.radarLevel ===
                    currentRadarDisplayLevel
            );
        });
}


function radarPrintingCount(groups) {
    return new Set(groups.map(g => {
        const edition=normalizeText(g.edition||"");
        const canonical=({fwb:"foreign white bordered","foreign white border":"foreign white bordered",fbb:"foreign black bordered","foreign black border":"foreign black bordered"})[edition]||edition;
        return normalizeText(g.nomCarte||"")+"||"+canonical;
    })).size;
}

function radarStockLabel(stock,status=radarStockStatus) {
    if(!stock)return status==="available"?"Stock : non relevé":"Stock : indisponible";
    if(stock.count===null)return "Stock : relevé contradictoire · "+stock.date;
    const count=Number(stock.count);
    if(!Number.isSafeInteger(count)||count<0)return "Stock : indisponible";
    let label="Stock : "+count.toLocaleString("fr-FR")+" ex. · "+stock.date+" · "+stock.observations+" relevé(s)";
    if(stock.previousDate&&stock.changeCount!==null&&stock.changeCount!==undefined) {
        const change=stock.changePct!==null&&stock.changePct!==undefined?formatRadarPercent(stock.changePct):
            (stock.changeCount>0?"+":"")+stock.changeCount+" ex.";
        label+=" · "+change+" depuis "+stock.previousDate+" ("+stock.intervalDays+" j)";
    }
    if(stock.trendChangePct!==null&&stock.trendChangePct!==undefined)
        label+=" · Trend "+formatRadarPercent(stock.trendChangePct)+" ("+stock.trendPreviousDate+" → "+stock.trendDate+")";
    return label;
}
function updateRadarLevelCounts() {

    const groups =
        groupRadarRows(allRadarRows);

    const alertCount =
        radarPrintingCount(groups.filter(radarGroupHasAlert));

    const signalCount =
        radarPrintingCount(groups.filter(radarGroupHasSignal));

    const alertElement =
        document.getElementById(
            "radar-count-alert"
        );

    const signalElement =
        document.getElementById(
            "radar-count-signal"
        );

    const allElement =
        document.getElementById(
            "radar-count-all"
        );

    if (alertElement) {
        alertElement.textContent =
            alertCount;
    }

    if (signalElement) {
        signalElement.textContent =
            signalCount;
    }

    if (allElement) {
        allElement.textContent = radarPrintingCount(groups);
    }
}


function formatRadarPercent(value) {

    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return "—";
    }

    const number =
        Number(value);

    if (!Number.isFinite(number)) {
        return "—";
    }

    return (
        number >= 0 ? "+" : ""
    ) +
        number.toFixed(1) +
        " %";
}


function getRadarPerformanceClass(value) {

    if (
        value === null ||
        value === undefined ||
        value === ""
    ) {
        return "";
    }

    const number =
        Number(value);

    if (!Number.isFinite(number)) {
        return "";
    }

    if (number > 0) {
        return "score-positive";
    }

    if (number < 0) {
        return "score-negative";
    }

    return "";
}


function getRadarSignalClass(row) {

    const signal =
        row.marketRadar?.finalSignal ||
        "— Neutre";

    if (row.marketRadar?.tcgOneDay?.eligible) return "radar-signal-strong";

    switch (signal) {

        case "🔥 Hausse confirmée":
            return "radar-signal-strong";

        case "🇺🇸 Hausse TCG":
        case "🇪🇺 Hausse Cardmarket":
            return "radar-signal-probable";

        case "🧪 Apprentissage":
            return "radar-signal-learning";

        default:
            return "radar-signal-neutral";
    }
}


function getRadarMomentumClass(signal) {

    if (
        String(signal || "")
            .includes("🚀")
    ) {
        return "radar-momentum-breakout";
    }

    if (
        String(signal || "")
            .includes("⚡")
    ) {
        return "radar-momentum-acceleration";
    }

    return "radar-signal-neutral";
}


function getRadarGroupValues(group) {

    const marketRadar =
        group.marketRadar || {};

    const tcg =
        marketRadar.tcg || {};

    const cardmarket =
        marketRadar.cardmarket || {};

    function finite(value) {
        return value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value))?Number(value):null;
    }
    function price(value) {const n=finite(value);return n!==null&&n>0?n:null;}
    function horizonValue(
        market,
        days
    ) {

        const horizon =
            market.horizons?.[`${days}d`];

        return horizon?.available
            ? finite(horizon.trendPct)
            : null;
    }

    const estimatedNM=price(group.nm?.latestPrice);
    const estimatedEX=price(group.ex?.latestPrice);
    const tcgPrice=price(tcg.currentPriceEur);
    const cardmarketTrend=price(cardmarket.cardmarketTrend);
    const usEuPct=tcgPrice!==null&&cardmarketTrend!==null?finite(marketRadar.usEuPct):null;

    return {

        nomCarte:
            group.nomCarte || "",

        edition:
            group.edition || "",

        language:
            group.langue || "",

        tcgPrice:
            Number.isFinite(tcgPrice) &&
            tcgPrice > 0
                ? tcgPrice
                : null,

        tcg14:
            horizonValue(tcg, 14),

        tcg30:
            horizonValue(tcg, 30),

        tcg60:
            horizonValue(tcg, 60),

        tcg90:
            horizonValue(tcg, 90),

        cardmarketTrend:
            Number.isFinite(
                cardmarketTrend
            ) &&
            cardmarketTrend > 0
                ? cardmarketTrend
                : null,

        cm14:
            horizonValue(
                cardmarket,
                14
            ),

        cm30:
            horizonValue(
                cardmarket,
                30
            ),

        cm60:
            horizonValue(
                cardmarket,
                60
            ),

        cm90:
            horizonValue(
                cardmarket,
                90
            ),

        usEuPct:
            Number.isFinite(usEuPct)
                ? usEuPct
                : null,

        estimatedNM:
            Number.isFinite(
                estimatedNM
            )
                ? estimatedNM
                : null,

        estimatedEX:
            Number.isFinite(
                estimatedEX
            )
                ? estimatedEX
                : null,

        trendSignal:
            marketRadar.finalSignal ||
            "— Neutre",

        momentum:
            marketRadar.momentumSignal ||
            "—"
    };
}


function parseRadarNumericFilter(value) {

    const text =
        String(value || "")
            .trim()
            .replace(",", ".");

    if (!text) {
        return null;
    }

    let match =
        text.match(
            /^(>=|<=|>|<)\s*(-?\d+(?:\.\d+)?)$/
        );

    if (match) {

        return {
            type: match[1],
            value: Number(match[2])
        };
    }

    match =
        text.match(
            /^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)$/
        );

    if (match) {

        return {
            type: "range",
            min: Number(match[1]),
            max: Number(match[2])
        };
    }

    const number =
        Number(text);

    if (Number.isFinite(number)) {

        /*
         * Un nombre seul signifie :
         * valeur minimale.
         */
        return {
            type: ">=",
            value: number
        };
    }

    return null;
}


function matchesRadarNumericFilter(
    value,
    filter
) {

    if (!filter) {
        return true;
    }

    if (
        value === null ||
        value === undefined ||
        !Number.isFinite(
            Number(value)
        )
    ) {
        return false;
    }

    const number =
        Number(value);

    switch (filter.type) {

        case ">":
            return number >
                filter.value;

        case ">=":
            return number >=
                filter.value;

        case "<":
            return number <
                filter.value;

        case "<=":
            return number <=
                filter.value;

        case "range":
            return (
                number >= filter.min &&
                number <= filter.max
            );

        default:
            return true;
    }
}


function matchesRadarFilters(group) {

    const values =
        getRadarGroupValues(group);

    const cardFilter =
        normalizeText(
            radarFilters.card || ""
        );

    if (
        cardFilter &&
        !normalizeText(
            values.nomCarte
        ).includes(cardFilter)
    ) {
        return false;
    }


    const editionFilter =
        normalizeText(
            radarFilters.edition || ""
        );

    if (
        editionFilter &&
        !normalizeText(
            values.edition
        ).includes(editionFilter)
    ) {
        return false;
    }


    const languageFilter =
        normalizeText(
            radarFilters.language || ""
        );

    if (
        languageFilter &&
        !normalizeText(
            values.language
        ).includes(languageFilter)
    ) {
        return false;
    }


    const numericFields = [
        "tcgPrice",
        "tcg14",
        "tcg30",
        "cardmarketTrend",
        "cm14",
        "cm30",
        "usEuPct",
        "estimatedNM",
        "estimatedEX"
    ];

    for (
        const field of numericFields
    ) {

        const filter =
            parseRadarNumericFilter(
                radarFilters[field]
            );

        if (
            filter &&
            !matchesRadarNumericFilter(
                values[field],
                filter
            )
        ) {
            return false;
        }
    }


    if (radarFilters.trendSignal) {

        const signal =
            values.trendSignal;

        switch (
            radarFilters.trendSignal
        ) {

            case "confirmed":

                if (
                    signal !==
                    "🔥 Hausse confirmée"
                ) {
                    return false;
                }

                break;


            case "tcg":

                if (
                    signal !==
                    "🇺🇸 Hausse TCG"
                ) {
                    return false;
                }

                break;


            case "cardmarket":

                if (
                    signal !==
                    "🇪🇺 Hausse Cardmarket"
                ) {
                    return false;
                }

                break;


            case "learning":

                if (
                    signal !==
                    "🧪 Apprentissage"
                ) {
                    return false;
                }

                break;


            case "neutral":

                if (
                    signal !==
                    "— Neutre"
                ) {
                    return false;
                }

                break;
        }
    }


    if (radarFilters.momentum) {

        const momentum =
            values.momentum;

        switch (
            radarFilters.momentum
        ) {

            case "breakout":

                if (
                    !momentum.includes(
                        "🚀"
                    )
                ) {
                    return false;
                }

                break;


            case "acceleration":

                if (
                    !momentum.includes(
                        "⚡"
                    )
                ) {
                    return false;
                }

                break;


            case "confirmed":

                if (
                    !momentum.includes(
                        "confirmée"
                    )
                ) {
                    return false;
                }

                break;


            case "us":

                if (
                    !momentum.includes(
                        "US"
                    )
                ) {
                    return false;
                }

                break;


            case "eu":

                if (
                    !momentum.includes(
                        "EU"
                    )
                ) {
                    return false;
                }

                break;
        }
    }


    return true;
}


function getRadarMomentumRank(
    signal
) {

    switch (signal) {

        case "🚀 Rupture confirmée":
            return 6;

        case "🚀 Rupture US":
        case "🚀 Rupture EU":
            return 5;

        case "⚡ Accélération confirmée":
            return 4;

        case "⚡ Accélération US":
        case "⚡ Accélération EU":
            return 3;

        default:
            return 0;
    }
}


function compareRadarValues(
    a,
    b
) {

    const valuesA =
        getRadarGroupValues(a);

    const valuesB =
        getRadarGroupValues(b);

    let valueA;
    let valueB;


    if (
        currentRadarSort ===
        "momentum"
    ) {

        valueA =
            getRadarMomentumRank(
                valuesA.momentum
            );

        valueB =
            getRadarMomentumRank(
                valuesB.momentum
            );

    } else {

        valueA =
            valuesA[
                currentRadarSort
            ];

        valueB =
            valuesB[
                currentRadarSort
            ];
    }


    const direction =
        currentRadarDirection ===
        "asc"
            ? 1
            : -1;


    if (
        typeof valueA === "string" ||
        typeof valueB === "string"
    ) {

        return (
            String(valueA || "")
                .localeCompare(
                    String(valueB || ""),
                    "fr",
                    {
                        sensitivity:
                            "base"
                    }
                ) *
            direction
        );
    }


    const validA =
        valueA!==null&&valueA!==undefined&&valueA!==""&&Number.isFinite(
            Number(valueA)
        );

    const validB =
        valueB!==null&&valueB!==undefined&&valueB!==""&&Number.isFinite(
            Number(valueB)
        );


    /*
     * Les valeurs absentes restent
     * toujours en bas du tableau.
     */
    if (!validA && !validB) {
        return 0;
    }

    if (!validA) {
        return 1;
    }

    if (!validB) {
        return -1;
    }


    return (
        Number(valueA) -
        Number(valueB)
    ) * direction;
}


function setupRadarFilters() {

    document
        .querySelectorAll(
            "[data-radar-filter]"
        )
        .forEach(element => {

            const field =
                element.dataset
                    .radarFilter;

            const eventName =
                element.tagName ===
                "SELECT"
                    ? "change"
                    : "input";

            element.addEventListener(
                eventName,
                () => {

                    radarFilters[field] =
                        element.value || "";

                    renderRadar();
                }
            );
        });
}


function setupRadarSorting() {

    document
        .querySelectorAll(
            "[data-radar-sort]"
        )
        .forEach(header => {

            header.addEventListener(
                "click",
                () => {

                    const field =
                        header.dataset
                            .radarSort;

                    if (
                        currentRadarSort ===
                        field
                    ) {

                        currentRadarDirection =
                            currentRadarDirection ===
                            "desc"
                                ? "asc"
                                : "desc";

                    } else {

                        currentRadarSort =
                            field;

                        currentRadarDirection =
                            field === "nomCarte"
                                ? "asc"
                                : "desc";
                    }

                    updateRadarSortIndicators();
                    renderRadar();
                }
            );
        });

    updateRadarSortIndicators();
}


function updateRadarSortIndicators() {

    document
        .querySelectorAll(
            "[data-radar-sort]"
        )
        .forEach(header => {

            const label =
                header.dataset
                    .radarBaseLabel ||
                header.textContent
                    .replace(/[▲▼]\s*$/, "")
                    .trim();

            header.dataset.radarBaseLabel =
                label;

            if (
                header.dataset
                    .radarSort ===
                currentRadarSort
            ) {

                header.textContent =
                    `${label} ${
                        currentRadarDirection ===
                        "asc"
                            ? "▲"
                            : "▼"
                    }`;

            } else {

                header.textContent =
                    label;
            }
        });
}


function renderRadar() {

    const tbody =
        document.getElementById(
            "radar-body"
        );

    if (!tbody) {
        return;
    }


    let groups =
    groupRadarRows(
        allRadarRows
    )
        .filter(
            matchesRadarGroupLevel
        )
        .filter(
            matchesRadarFilters
        );


if (
    currentRadarDisplayLevel ===
    "alert"
) {

    groups.sort(
        (a, b) => {

            const alertA =
                getRadarAlertAssessment(a);

            const alertB =
                getRadarAlertAssessment(b);


            return (
                alertB.score -
                alertA.score
            );
        }
    );

} else {

    groups.sort(
        compareRadarValues
    );
}


    const status =
        document.getElementById(
            "opportunities-status"
        );


    if (status) {

        const label =
            currentRadarDisplayLevel ===
            "alert"
                ? "alertes Radar"
                : currentRadarDisplayLevel ===
                    "signal"
                    ? "signaux Radar"
                    : "cartes Radar";

        status.textContent =
            `${radarPrintingCount(groups)} impression(s) · ${groups.length} ligne(s) par langue · ${label}`;
    }


    tbody.innerHTML =
        groups
            .map(group => {

                const values =
                    getRadarGroupValues(
                        group
                    );

                const radarClass =
                    getRadarSignalClass(
                        group
                    );

                const momentumClass =
                    getRadarMomentumClass(
                        values.momentum
                    );


                return `
                    <tr>

                        <td>
                            <button type="button" class="radar-catchup-link"
                                data-catchup-name="${escapeHtml(values.nomCarte||"")}"
                                data-catchup-edition="${escapeHtml(values.edition||"")}"
                                title="Ouvrir le diagnostic individuel">
                                ${escapeHtml(values.nomCarte||"-")}
                            </button>

                            <div class="radar-card-subline">
                                ${escapeHtml(
                                    values.edition ||
                                    "-"
                                )}
                                ·
                                ${escapeHtml(
                                    values.language ||
                                    "-"
                                )}
                            </div>
                            <div class="radar-card-subline radar-stock-info">
                                ${escapeHtml(radarStockLabel(group.marketRadar?.stock))}
                            </div>
                        </td>


                        <td class="price">
                            ${
                                values.tcgPrice !==
                                null
                                    ? formatEuro(
                                        values.tcgPrice
                                    )
                                    : "—"
                            }
                        </td>


                        <td class="${
                            getRadarPerformanceClass(
                                values.tcg14
                            )
                        }">
                            ${formatRadarPercent(
                                values.tcg14
                            )}
                        </td>


                        <td class="${
                            getRadarPerformanceClass(
                                values.tcg30
                            )
                        }">
                            ${formatRadarPercent(
                                values.tcg30
                            )}
                        </td>


                        <td class="${
                            getRadarPerformanceClass(
                                values.tcg60
                            )
                        }">
                            ${formatRadarPercent(
                                values.tcg60
                            )}
                        </td>


                        <td class="${
                            getRadarPerformanceClass(
                                values.tcg90
                            )
                        }">
                            ${formatRadarPercent(
                                values.tcg90
                            )}
                        </td>


                        <td class="price">
                            ${
                                values.cardmarketTrend !==
                                null
                                    ? formatEuro(
                                        values.cardmarketTrend
                                    )
                                    : "—"
                            }
                        </td>


                        <td class="${
                            getRadarPerformanceClass(
                                values.cm14
                            )
                        }">
                            ${formatRadarPercent(
                                values.cm14
                            )}
                        </td>


                        <td class="${
                            getRadarPerformanceClass(
                                values.cm30
                            )
                        }">
                            ${formatRadarPercent(
                                values.cm30
                            )}
                        </td>


                        <td class="${
                            getRadarPerformanceClass(
                                values.cm60
                            )
                        }">
                            ${formatRadarPercent(
                                values.cm60
                            )}
                        </td>


                        <td class="${
                            getRadarPerformanceClass(
                                values.cm90
                            )
                        }">
                            ${formatRadarPercent(
                                values.cm90
                            )}
                        </td>


                        <td class="${
                            getRadarPerformanceClass(
                                values.usEuPct
                            )
                        } radar-us-eu">
                            ${formatRadarPercent(
                                values.usEuPct
                            )}
                        </td>


                        <td class="price radar-estimate">
                            ${
                                values.estimatedNM !==
                                null
                                    ? formatEuro(
                                        values.estimatedNM
                                    )
                                    : "—"
                            }
                        </td>


                        <td class="price radar-estimate">
                            ${
                                values.estimatedEX !==
                                null
                                    ? formatEuro(
                                        values.estimatedEX
                                    )
                                    : "—"
                            }
                        </td>


                        <td>
                            <span class="${radarClass}">
                                ${escapeHtml(
                                    values.trendSignal
                                )}
                            </span>
                        </td>


                        <td>
                            <span class="${momentumClass}">
                                ${escapeHtml(
                                    values.momentum
                                )}
                            </span>
                        </td>

                    </tr>
                `;
            })
            .join("");
}

function updateOpportunityModeView() {

    updateOpportunityModeButtonState();


    const radarMode =
        currentOpportunityMode ===
        "radar";

    const convergenceMode =
        currentOpportunityMode ===
        "convergence";

    const opportunityMode =
        currentOpportunityMode ===
        "opportunities";


    const opportunityToolbar =
        document.getElementById(
            "opportunity-level-toolbar"
        );

    const radarToolbar =
        document.getElementById(
            "radar-level-toolbar"
        );

    const convergenceToolbar =
        document.getElementById(
            "convergence-level-toolbar"
        );


    const opportunityTable =
        document.getElementById(
            "opportunities-table-wrapper"
        );

    const radarTable =
        document.getElementById(
            "radar-table-wrapper"
        );

    const convergenceTable =
        document.getElementById(
            "convergence-table-wrapper"
        );


    if (opportunityToolbar) {
        opportunityToolbar.hidden =
            !opportunityMode;
    }

    if (radarToolbar) {
        radarToolbar.hidden =
            !radarMode;
    }

    if (convergenceToolbar) {
        convergenceToolbar.hidden =
            !convergenceMode;
    }


    if (opportunityTable) {
        opportunityTable.hidden =
            !opportunityMode;
    }

    if (radarTable) {
        radarTable.hidden =
            !radarMode;
    }

    if (convergenceTable) {
        convergenceTable.hidden =
            !convergenceMode;
    }


    document
        .querySelectorAll(
            ".opportunity-filter-toolbar"
        )
        .forEach(element => {

            element.hidden =
                !opportunityMode;
        });


    if (radarMode) {

        renderRadar();

    } else if (convergenceMode) {

        renderConvergence();

    } else {

        renderOpportunities();
    }
}

function setupOpportunitySorting() {
    document.querySelectorAll(".opportunity-sortable").forEach(header => {
        header.onclick = () => {
            const newSort = header.dataset.sort;

            if (newSort === currentOpportunitySort) {
                currentOpportunityDirection =
                    currentOpportunityDirection === "asc" ? "desc" : "asc";
            } else {
                currentOpportunitySort = newSort;
                currentOpportunityDirection = "desc";
            }

            renderOpportunities();
        };
    });
}



function getMomentumLabel(card) {
    const momentum = Number(card.momentumQuality || 0);
    const avg1Vs7 = Number(card.avg1Vs7 || 0);
    const trendVs30 = Number(card.trendVs30 || 0);

    if (momentum >= 80 || avg1Vs7 >= 8) return "🚀 Forte hausse";
    if (momentum >= 65 || avg1Vs7 >= 4) return "📈 Hausse";
    if (momentum >= 50 || trendVs30 >= 0) return "👀 À surveiller";

    return "➖ Neutre";
}

function getMomentumClass(card) {
    const momentum = Number(card.momentumQuality || 0);
    const avg1Vs7 = Number(card.avg1Vs7 || 0);

    if (momentum >= 80 || avg1Vs7 >= 8) return "momentum-strong";
    if (momentum >= 65 || avg1Vs7 >= 4) return "momentum-up";
    if (momentum >= 50) return "momentum-watch";

    return "momentum-neutral";
}


function formatOpportunityExplanation(value) {
    if (!value) return "-";

    if (typeof value === "string") {
        return escapeHtml(value);
    }

    if (Array.isArray(value)) {
        return value
            .map(item => {
                if (typeof item === "string") return `• ${escapeHtml(item)}`;

                if (typeof item === "object" && item !== null) {
                    return `• ${escapeHtml(
                        item.label ||
                        item.text ||
                        item.reason ||
                        item.message ||
                        JSON.stringify(item)
                    )}`;
                }

                return `• ${escapeHtml(String(item))}`;
            })
            .join("<br>");
    }

    if (typeof value === "object") {
        return escapeHtml(
            value.label ||
            value.text ||
            value.reason ||
            value.message ||
            JSON.stringify(value)
        );
    }

    return escapeHtml(String(value));
}



function getOpportunitySortValue(card, sortKey) {
    const marketNM = Number(
        card.nmPrice ??
        card.trendPriceNM ??
        card.trendPrice ??
        0
    );

    const marketEX = Number(
        card.exPrice ??
        card.trendPriceEX ??
        card.prixEtat ??
        0
    );

    const targetNM = Number(
        card.nmTargetPrice ??
        card.buyTargetByCondition?.NM ??
        0
    );

    const targetEX = Number(
        card.exTargetPrice ??
        card.buyTargetByCondition?.EX ??
        0
    );

    switch (sortKey) {
        case "nomCarte":
            return card.nomCarte || "";

        case "edition":
            return card.edition || "";

        case "langue":
            return card.langue || "";

        case "ownedLabel":
            return card.owned ? 1 : 0;

        case "nmPrice":
            return marketNM;

        case "nmTargetPrice":
            return targetNM;

        case "discountNM":
            return calculateDiscountPercent(
                marketNM,
                targetNM
            );

        case "exPrice":
            return marketEX;

        case "exTargetPrice":
            return targetEX;

        case "discountEX":
            return calculateDiscountPercent(
                marketEX,
                targetEX
            );

        case "gradeModelConfidence":
            return Number(
                card.gradeModelConfidence ??
                card.pricingConfidence ??
                card.confidence ??
                0
            );

        case "opportunityScore":
    return calculateOpportunityScore(card);

        case "buyProbability":
            return Number(card.buyProbability || 0);

        default:
            return card[sortKey] ?? null;
    }
}

function clamp(value, min = 0, max = 100) {
    return Math.max(min, Math.min(max, Number(value) || 0));
}

function optionalPositiveNumber(...values) {
    for (const value of values) {
        if (
            value !== null &&
            value !== undefined &&
            value !== "" &&
            Number.isFinite(Number(value)) &&
            Number(value) > 0
        ) {
            return Number(value);
        }
    }

    return null;
}

function getOpportunityMetrics(card) {

    /*
     * Prix réellement observés dans Administration.
     *
     * Ce sont ces valeurs qui permettent de savoir
     * si une annonce actuellement disponible est
     * sous notre prix cible.
     */
    const observedNM =
        optionalPositiveNumber(
            card.observedMinByCondition?.NM,
            card.lastObservedMinByCondition?.NM
        );

    const observedEX =
        optionalPositiveNumber(
            card.observedMinByCondition?.EX,
            card.observedExPrice,
            card.lastObservedMinByCondition?.EX
        );


    /*
     * Référence générale Cardmarket.
     *
     * Elle reste utile comme information de marché,
     * mais elle ne doit pas être considérée comme
     * une annonce réellement disponible.
     */
    const referenceNM =
        optionalPositiveNumber(
            card.nmPrice,
            card.trendPriceNM,
            card.trendPrice
        );


    const targetNM =
        optionalPositiveNumber(
            card.nmTargetPrice,
            card.buyTargetByCondition?.NM
        );

    const targetEX =
        optionalPositiveNumber(
            card.exTargetPrice,
            card.buyTargetByCondition?.EX
        );


    /*
     * Une opportunité d'achat ne peut être calculée
     * que si nous avons réellement observé un prix
     * pour cet état.
     */
    const discountNM =
        observedNM !== null
            ? calculateDiscountPercent(
                observedNM,
                targetNM
            )
            : null;

    const discountEX =
        observedEX !== null
            ? calculateDiscountPercent(
                observedEX,
                targetEX
            )
            : null;


    const confidence =
        optionalPositiveNumber(
            card.gradeModelConfidence,
            card.pricingConfidence,
            card.confidence
        ) ?? 0;


    const observationReliability =
        Number(
            card.averageObservationReliability ??
            card.observationReliability ??
            0
        );


    const reliabilityPercent =
        observationReliability <= 1
            ? observationReliability * 100
            : observationReliability;


    const momentum =
        Number(
            card.momentumQuality ?? 0
        );


    return {

        /*
         * Prix servant réellement à évaluer
         * l'opportunité.
         */
        marketNM: observedNM,
        marketEX: observedEX,

        /*
         * Conservé pour pouvoir l'afficher plus tard
         * si nécessaire.
         */
        referenceNM,

        targetNM,
        targetEX,

        discountNM,
        discountEX,

        confidence,
        reliabilityPercent,
        momentum

    };
}

function discountToScore(discount) {
    if (discount === null || discount === undefined) {
        return 0;
    }

    /*
     * 0 % sous la cible = 40 points
     * 10 % sous la cible = 70 points
     * 20 % sous la cible = 100 points
     * Au-dessus de la cible, le score diminue.
     */
    return clamp(40 + Number(discount) * 3);
}

function calculateOpportunityScore(card) {
    const metrics = getOpportunityMetrics(card);

    const availableDiscounts = [
        metrics.discountNM,
        metrics.discountEX
    ].filter(value =>
        value !== null &&
        value !== undefined &&
        Number.isFinite(Number(value))
    );

    const bestDiscount =
        availableDiscounts.length > 0
            ? Math.max(...availableDiscounts)
            : null;

    const factors = [];

    if (bestDiscount !== null) {
        factors.push({
            value: discountToScore(bestDiscount),
            weight: 0.55
        });
    }

    if (metrics.confidence > 0) {
        factors.push({
            value: clamp(metrics.confidence),
            weight: 0.20
        });
    }

    if (metrics.reliabilityPercent > 0) {
        factors.push({
            value: clamp(metrics.reliabilityPercent),
            weight: 0.15
        });
    }

    if (metrics.momentum > 0) {
        factors.push({
            value: clamp(metrics.momentum),
            weight: 0.10
        });
    }

    const totalWeight = factors.reduce(
        (sum, factor) => sum + factor.weight,
        0
    );

    if (!totalWeight) {
        return 0;
    }

    const weightedScore = factors.reduce(
        (sum, factor) =>
            sum + factor.value * factor.weight,
        0
    );

    return Math.round(
        clamp(weightedScore / totalWeight)
    );
}

function getBestOpportunityCondition(card) {
    const metrics = getOpportunityMetrics(card);

    const discountNM =
        metrics.discountNM !== null &&
        metrics.discountNM !== undefined
            ? Number(metrics.discountNM)
            : null;

    const discountEX =
        metrics.discountEX !== null &&
        metrics.discountEX !== undefined
            ? Number(metrics.discountEX)
            : null;

    if (discountNM === null && discountEX === null) {
        return null;
    }

    if (discountEX === null) {
        return {
            condition: "NM",
            discount: discountNM
        };
    }

    if (discountNM === null) {
        return {
            condition: "EX",
            discount: discountEX
        };
    }

    return discountNM >= discountEX
        ? {
            condition: "NM",
            discount: discountNM
        }
        : {
            condition: "EX",
            discount: discountEX
        };
}

function getOpportunityLevel(card) {
    const score =
        calculateOpportunityScore(card);

    const bestOpportunity =
        getBestOpportunityCondition(card);

    if (!bestOpportunity) {
        return "rejected";
    }

    const discount =
        Number(bestOpportunity.discount);

    if (!Number.isFinite(discount)) {
        return "rejected";
    }

    /*
     * Niveau le plus strict :
     * excellente marge et score élevé.
     */
    if (
        score >= 80 &&
        discount >= 15
    ) {
        return "strong";
    }

    /*
     * Candidate positive à surveiller.
     *
     * Cela regroupe les anciennes catégories :
     * - Acheter
     * - Surveiller
     */
    if (
        score >= 55 &&
        discount > 0
    ) {
        return "watch";
    }

    return "rejected";
}

function getOpportunityLevelLabel(card) {
    const level =
        getOpportunityLevel(card);

    if (level === "strong") {
        return "⭐ Forte opportunité";
    }

    if (level === "watch") {
        return "🟡 À surveiller";
    }

    return "⚪ Non retenue";
}

function getBuyingAction(card) {
    const level =
        getOpportunityLevel(card);

    const bestOpportunity =
        getBestOpportunityCondition(card);

    const condition =
        bestOpportunity?.condition || null;

    if (level === "strong") {
        return condition
            ? `⭐ Forte opportunité ${condition}`
            : "⭐ Forte opportunité";
    }

    if (level === "watch") {
        return condition
            ? `🟡 À surveiller en ${condition}`
            : "🟡 À surveiller";
    }

    return "⚪ Non retenue";
}

function getBuyingActionClass(card) {
    const level =
        getOpportunityLevel(card);

    if (level === "strong") {
        return "decision-buy";
    }

    if (level === "watch") {
        return "decision-watch";
    }

    return "decision-neutral";
}

function matchesOpportunityDisplayLevel(card) {
    const level =
        getOpportunityLevel(card);

    if (
        currentOpportunityDisplayLevel ===
        "all"
    ) {
        return true;
    }

    if (
        currentOpportunityDisplayLevel ===
        "watch"
    ) {
        return (
            level === "strong" ||
            level === "watch"
        );
    }

    /*
     * Valeur par défaut :
     * uniquement les fortes opportunités.
     */
    return level === "strong";
}

function getOpportunityLevelCounts(rows) {
    return rows.reduce(
        (counts, card) => {
            const level =
                getOpportunityLevel(card);

            counts.all += 1;

            if (level === "strong") {
                counts.strong += 1;
            }

            if (
                level === "strong" ||
                level === "watch"
            ) {
                counts.watch += 1;
            }

            return counts;
        },
        {
            strong: 0,
            watch: 0,
            all: 0
        }
    );
}

function updateOpportunityLevelCounts() {
    const counts =
        getOpportunityLevelCounts(
            allOpportunities
        );

    const strongElement =
        document.getElementById(
            "opportunity-count-strong"
        );

    const watchElement =
        document.getElementById(
            "opportunity-count-watch"
        );

    const allElement =
        document.getElementById(
            "opportunity-count-all"
        );

    if (strongElement) {
        strongElement.textContent =
            counts.strong;
    }

    if (watchElement) {
        watchElement.textContent =
            counts.watch;
    }

    if (allElement) {
        allElement.textContent =
            counts.all;
    }
}

function updateOpportunityLevelButtonState() {
    document
        .querySelectorAll(
            "[data-opportunity-level]"
        )
        .forEach(button => {
            button.classList.toggle(
                "active",
                button.dataset
                    .opportunityLevel ===
                    currentOpportunityDisplayLevel
            );
        });
}

function setupOpportunityLevelButtons() {
    document
        .querySelectorAll(
            "[data-opportunity-level]"
        )
        .forEach(button => {
            button.onclick = () => {
                currentOpportunityDisplayLevel =
                    button.dataset
                        .opportunityLevel ||
                    "strong";

                updateOpportunityLevelButtonState();
                renderOpportunities();
            };
        });

    updateOpportunityLevelButtonState();
}

function renderOpportunities() {
    const tbody =
        document.getElementById(
            "opportunities-body"
        );

    if (!tbody) {
        return;
    }

    const levelFiltered =
    allOpportunities.filter(
        matchesOpportunityDisplayLevel
    );

const filtered =
    levelFiltered.filter(
        matchesOpportunityFilters
    );

    const sorted = [...filtered].sort(
        (a, b) => {
            return compareValues(
                getOpportunitySortValue(
                    a,
                    currentOpportunitySort
                ),
                getOpportunitySortValue(
                    b,
                    currentOpportunitySort
                ),
                currentOpportunityDirection
            );
        }
    );

    const status =
        document.getElementById(
            "opportunities-status"
        );

    if (status) {
    const levelLabel =
        currentOpportunityDisplayLevel ===
        "strong"
            ? "fortes opportunités"
            : currentOpportunityDisplayLevel ===
              "watch"
                ? "fortes opportunités et candidates à surveiller"
                : "candidates";

    const hasUserFilters =
        filtered.length !==
        levelFiltered.length;

    status.textContent =
        hasUserFilters
            ? `${filtered.length} ligne${
    filtered.length === 1
        ? ""
        : "s"
} affichée${
    filtered.length === 1
        ? ""
        : "s"
} sur ${
                levelFiltered.length
            } ${levelLabel}`
            : `${filtered.length} ${levelLabel} affichée${
    filtered.length === 1
        ? ""
        : "s"
}`;
}

    tbody.innerHTML = "";

    sorted.forEach(card => {

    const metrics = getOpportunityMetrics(card);

const {
    marketNM,
    marketEX,
    targetNM,
    targetEX,
    discountNM,
    discountEX
} = metrics;

const confidence = metrics.confidence;
const opportunityScore =
    calculateOpportunityScore(card);

    const bestOpportunity =
    getBestOpportunityCondition(card);

    const scryfallUrl =
    card.scryfallUri ||
    (
        card.scryfallId
            ? `https://scryfall.com/card/${card.scryfallId}`
            : null
    );


        const reasons = Array.isArray(card.reasons)
            ? card.reasons.map(reason => "✅ " + escapeHtml(reason)).join("<br>")
            : "";

        const warnings = Array.isArray(card.warnings)
            ? card.warnings.map(warning => "⚠️ " + escapeHtml(warning)).join("<br>")
            : "";

        const details = [reasons, warnings].filter(Boolean).join("<br>");

        tbody.innerHTML += `
    <tr>
        <td>
            <button class="card-link-button" onclick="openOpportunityDetail('${escapeHtml(String(card.id))}')">
                <strong>${escapeHtml(card.nomCarte || "-")}</strong>
            </button>
            <div class="opportunity-subline">
                ${escapeHtml(card.ownedStates && card.ownedStates !== "-" ? `Possédé : ${card.ownedStates}` : "")}
            </div>
        </td>

        <td>${mtgEditionLabel(card.edition)}</td>
        <td>${escapeHtml(card.langue || "-")}</td>

        <td>
            <span class="${card.owned ? "owned-yes" : "owned-no"}">
                ${card.owned ? "Oui" : "Non"}
            </span>
        </td>

        <td>${formatOptionalEuro(marketNM)}</td>

<td>${formatOptionalEuro(targetNM)}</td>

<td>${formatDiscount(discountNM)}</td>

<td>${formatOptionalEuro(marketEX)}</td>

<td>${formatOptionalEuro(targetEX)}</td>

<td>${formatDiscount(discountEX)}</td>

<td>
    ${confidence !== null
        ? `${Number(confidence).toFixed(0)} %`
        : "-"
    }
</td>



       <td>
    <span
        class="${getBuyingActionClass(card)}"
        title="Score d'opportunité : ${opportunityScore} / 100"
    >
        ${getBuyingAction(card)}
    </span>

    <div class="opportunity-subline">
    Score ${opportunityScore} / 100
    ${
        bestOpportunity
            ? ` · Meilleure marge ${bestOpportunity.condition} :
               ${bestOpportunity.discount >= 0 ? "+" : ""}
               ${bestOpportunity.discount.toFixed(1)} %`
            : ""
    }
</div>
</td>

<td class="links">
    ${
        scryfallUrl
            ? `
                <a
                    href="${escapeHtml(scryfallUrl)}"
                    target="_blank"
                    rel="noopener noreferrer"
                    onclick="event.stopPropagation()"
                >
                    Scryfall
                </a>
            `
            : "-"
    }
</td>
    </tr>
`;
    });

    updateOpportunityHeaderState();
}

function updateOpportunityHeaderState() {
    document.querySelectorAll(".opportunity-sortable").forEach(header => {
        header.classList.remove("active-sort", "sort-asc", "sort-desc");

        if (header.dataset.sort === currentOpportunitySort) {
            header.classList.add("active-sort");
            header.classList.add(
                currentOpportunityDirection === "asc" ? "sort-asc" : "sort-desc"
            );
        }
    });
}

function compareValues(aValue, bValue, direction) {
    if (aValue === null || aValue === undefined) return 1;
    if (bValue === null || bValue === undefined) return -1;

    if (typeof aValue === "string" || typeof bValue === "string") {
        const result = String(aValue).localeCompare(
            String(bValue),
            "fr",
            { sensitivity: "base" }
        );

        return direction === "asc" ? result : -result;
    }

    const result = Number(aValue) - Number(bValue);
    return direction === "asc" ? result : -result;
}






function closeCardDetail() {
    const modal = document.getElementById("card-detail-modal");
    if (modal) {
        modal.classList.remove("visible");
    }
}


async function openCardDetail(cardId) {
    try {
        const detail = await window.apiAdapter.getCardDetail(cardId);

if (!detail) {
    throw new Error("Impossible de charger le détail de la carte");
}

        const card = detail.card;
        const history = detail.history || [];
        const estimatedHistory = detail.estimatedHistory || [];
        const performance = detail.performance || {};

        const modal = document.getElementById("card-detail-modal");
        const title = document.getElementById("detail-title");
        const image = document.getElementById("detail-image");
        const info = document.getElementById("detail-info");

        title.textContent = card.nomCarte;

        image.innerHTML = card.imageUrl
            ? `<img src="${card.imageUrl}" alt="${escapeHtml(card.nomCarte)}">`
            : "";

        info.innerHTML = `
            <p><strong>Edition :</strong> ${escapeHtml(card.edition)}</p>
            <p><strong>Etat :</strong> ${escapeHtml(card.etat)}</p>
            <p><strong>Catégorie :</strong> ${escapeHtml(card.categorie || "Non classé")}</p>
            <p><strong>Estimation état :</strong> ${formatEuro(getEstimatedConditionPrice(card))}</p>
<p><strong>Confiance :</strong> ${card.gradeModelConfidence ?? "-"} %</p>
<p><strong>Source modèle :</strong> ${escapeHtml(card.gradeModelSource || "-")}</p>
<p><strong>Jours observés :</strong> ${card.observationDaysCount ?? "-"}</p>
            <p><strong>Trend :</strong> ${formatEuro(card.trendPrice)}</p>
            <p><strong>Avg30 :</strong> ${formatEuro(card.avg30)}</p>
            <p><strong>Avg7 :</strong> ${formatEuro(card.avg7)}</p>
            <p><strong>Avg1 :</strong> ${formatEuro(card.avg1)}</p>

            <div class="detail-performances">
    <span>7j : ${formatModelPerformance(performance.perf7d, 7)}</span>
    <span>30j : ${formatModelPerformance(performance.perf30d, 30)}</span>
    <span>90j : ${formatModelPerformance(performance.perf90d, 90)}</span>
    <span>180j : ${formatModelPerformance(performance.perf180d, 180)}</span>
    <span>365j : ${formatModelPerformance(performance.perf365d, 365)}</span>
</div>
        `;

        modal.classList.add("visible");

        const historyByDate = new Map();

history.forEach(row => {
    if (!row.date) return;
    historyByDate.set(row.date, { ...row });
});

estimatedHistory.forEach(row => {
    if (!row.date) return;

    const existing = historyByDate.get(row.date) || {};

    historyByDate.set(row.date, {
        ...existing,
        ...row
    });
});

const chartHistoryWithCondition = [...historyByDate.values()]
    .map(row => ({
        ...row,
        etat: card.etat,
        estimatedByCondition: card.estimatedByCondition
    }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

    console.log("history", history);
console.log("estimatedHistory", estimatedHistory);
console.log("chartHistoryWithCondition", chartHistoryWithCondition);
console.table(chartHistoryWithCondition);

window.debugChartHistory = chartHistoryWithCondition;

renderCardDetailChart(chartHistoryWithCondition);

    } catch (error) {
        console.error(error);
        alert(error.message);
    }
}

function openOpportunityDetail(opportunityId) {
    const card = allOpportunities.find(row => String(row.id) === String(opportunityId));

    if (!card) {
        alert("Impossible de charger le détail de l'opportunité");
        return;
    }

    const modal = document.getElementById("card-detail-modal");
    const title = document.getElementById("detail-title");
    const image = document.getElementById("detail-image");
    const info = document.getElementById("detail-info");

    title.textContent = card.nomCarte;

    image.innerHTML = card.imageUrl
        ? `<img src="${card.imageUrl}" alt="${escapeHtml(card.nomCarte)}">`
        : "";

    info.innerHTML = `
        <p><strong>Édition :</strong> ${escapeHtml(card.edition || "-")}</p>
        <p><strong>Langue :</strong> ${escapeHtml(card.langue || "-")}</p>
        <p><strong>Possédé :</strong> ${escapeHtml(card.ownedLabel || "Non")}</p>
        <p><strong>États possédés :</strong> ${escapeHtml(card.ownedStates || "-")}</p>

        <hr>

        <p><strong>Prix marché :</strong> ${formatEuro(card.nmPrice || card.trendPrice)}</p>
        <p><strong>Prix max NM :</strong> ${formatEuro(card.nmTargetPrice)}</p>
        <p><strong>Prix max EX :</strong> ${formatEuro(card.exTargetPrice)}</p>

        <hr>

        <p><strong>Trend :</strong> ${formatEuro(card.trendPrice)}</p>
        <p><strong>Avg1 :</strong> ${formatEuro(card.avg1)}</p>
        <p><strong>Avg7 :</strong> ${formatEuro(card.avg7)}</p>
        <p><strong>Avg30 :</strong> ${formatEuro(card.avg30)}</p>
        <p><strong>Trend vs Avg30 :</strong> ${formatPercent(card.trendVs30)}</p>
        <p><strong>Avg1 vs Avg7 :</strong> ${formatPercent(card.avg1Vs7)}</p>

        <hr>

        <p><strong>Momentum :</strong> ${getMomentumLabel(card)} (${Number(card.momentumQuality || 0)} %)</p>
        <p><strong>Tendance :</strong> ${Number(card.trendQuality || 0)} %</p>
        <p><strong>Timing :</strong> ${Number(card.timingScore || 0)} %</p>
        <p><strong>Potentiel :</strong> ${Number(card.remainingPotential || 0)} %</p>
        <p><strong>Risque :</strong> ×${Number(card.riskMultiplier || 0)}</p>
        <p><strong>Score achat :</strong> ${Number(card.buyProbability || 0)} %</p>

        <hr>

        <p><strong>Action :</strong> ${getBuyingAction(card)}</p>
        <p><strong>Explication :</strong><br>${formatOpportunityExplanation(card.explanation)}</p>
    `;

    modal.classList.add("visible");

    const history = Array.isArray(card.historical?.history)
        ? deduplicateHistoryByDate(card.historical.history)
        : [];

    renderCardDetailChart(history);
}

let cardDetailChart = null;


function renderCardDetailChart(history) {
    const ctx = document.getElementById("cardDetailChart");
    if (!ctx) return;

    if (cardDetailChart) {
        cardDetailChart.destroy();
    }

    if (!Array.isArray(history) || history.length === 0) {
        cardDetailChart = null;
        return;
    }

    history = history
        .filter(row =>
            row.date &&
            String(row.date).slice(0, 10) >= MODEL_START_DATE
        )
        .sort((a, b) =>
            String(a.date).localeCompare(String(b.date))
        );

    if (history.length === 0) {
        cardDetailChart = null;
        return;
    }

    const getMarketStatePrice = row =>
        row.prixEtat ??
        row.trendPrice ??
        row.avg30 ??
        null;

    const getEstimatedStatePrice = row =>
        row.estimatedConditionPrice ??
        row.estimatedPrice ??
        getEstimatedConditionPrice(row) ??
        null;

    const latestRow = history[history.length - 1];
    const latestEstimated = getEstimatedStatePrice(latestRow);
    const latestMarket = getMarketStatePrice(latestRow);

    const modelRatio =
        latestEstimated && latestMarket
            ? latestEstimated / latestMarket
            : 1;

    const hasMarketHistory = history.some(row =>
        getMarketStatePrice(row) !== null &&
        getMarketStatePrice(row) !== undefined
    );

    const datasets = [
        {
            label: "Estimation état (€)",
            data: history.map(row => {
                const market = getMarketStatePrice(row);

                if (market) {
                    return Number((market * modelRatio).toFixed(2));
                }

                return getEstimatedStatePrice(row);
            }),
            tension: 0.3
        }
    ];

    if (hasMarketHistory) {
        datasets.push({
            label: "Trend marché état (€)",
            data: history.map(row => getMarketStatePrice(row)),
            tension: 0.3
        });
    }

    cardDetailChart = new Chart(ctx, {
        type: "line",
        data: {
            labels: history.map(row => row.date),
            datasets
        },
        options: {
            responsive: true,
            plugins: {
                legend: {
                    labels: {
                        color: "#f5f5f5"
                    }
                }
            },
            scales: {
                x: {
                    ticks: {
                        color: "#9da8ba"
                    },
                    grid: {
                        color: "rgba(255,255,255,0.1)"
                    }
                },
                y: {
                    ticks: {
                        color: "#9da8ba"
                    },
                    grid: {
                        color: "rgba(255,255,255,0.1)"
                    }
                }
            }
        }
    });
}

function deduplicateHistoryByDate(history) {
    const byDate = new Map();

    history.forEach(row => {
        if (!row.date) return;
        byDate.set(row.date, row);
    });

    return [...byDate.values()].sort((a, b) =>
        String(a.date).localeCompare(String(b.date))
    );
}




function performanceClass(value) {
    if (value === null || value === undefined) return "muted";
    return Number(value) >= 0 ? "score-positive" : "score-negative";
}

function getSignalClass(signal) {
    if (!signal) {
        return "muted";
    }

    signal = String(signal);

    if (signal.includes("Conviction achat")) {
        return "signal-strong";
    }

    if (signal.includes("Achat sélectif")) {
        return "signal-up";
    }

    if (
        signal.includes("À surveiller") ||
        signal.includes("Surveillance") ||
        signal.includes("surveiller")
    ) {
        return "signal-watch";
    }

    if (signal.includes("Neutre")) {
        return "muted";
    }

    return "muted";
}

function getConfidenceClass(score) {
    const value = Number(score || 0);

    if (value >= 80) {
        return "signal-strong";
    }

    if (value >= 60) {
        return "signal-up";
    }

    if (value >= 40) {
        return "muted";
    }

    return "score-negative";
}

function formatEuro(value) {
    return new Intl.NumberFormat("fr-FR", {
        style: "currency",
        currency: "EUR"
    }).format(Number(value) || 0);
}

function formatSignedEuro(value) {
    const number = Number(value) || 0;
    const formatted = formatEuro(Math.abs(number));

    return `${number >= 0 ? "+" : "-"}${formatted}`;
}

function formatPercent(value) {
    const number = Number(value) || 0;
    return `${number >= 0 ? "+" : ""}${number.toFixed(2)} %`;
}

function formatOptionalPercent(value) {
    if (value === null || value === undefined) return "-";
    return formatPercent(value);
}
function calculateDiscountPercent(
    marketPrice,
    targetPrice
) {

    /*
     * Une absence de prix marché ne doit surtout
     * pas être convertie en 0 €, sinon elle produit
     * artificiellement une décote de +100 %.
     */
    if (
        marketPrice === null ||
        marketPrice === undefined ||
        marketPrice === "" ||
        targetPrice === null ||
        targetPrice === undefined ||
        targetPrice === ""
    ) {
        return null;
    }

    const market =
        Number(marketPrice);

    const target =
        Number(targetPrice);

    if (
        !Number.isFinite(market) ||
        !Number.isFinite(target) ||
        market <= 0 ||
        target <= 0
    ) {
        return null;
    }

    return (
        (target - market) /
        target
    ) * 100;
}

function formatDiscount(value) {
    if (value === null || value === undefined) {
        return `<span class="muted">-</span>`;
    }

    const cssClass =
        value >= 10
            ? "score-positive"
            : value > 0
                ? "signal-watch"
                : "score-negative";

    return `
        <span class="${cssClass}">
            ${value >= 0 ? "+" : ""}${Number(value).toFixed(1)} %
        </span>
    `;
}

function normalizeText(value) {
    return String(value || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();
}

function escapeHtml(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}