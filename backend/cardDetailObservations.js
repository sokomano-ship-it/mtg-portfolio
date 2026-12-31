"use strict";

// Read-only presentation data. Never feeds the pricing or radar algorithms.
const { stockKey } = require("./marketStockStore");
const { realObservations } = require("./initializeCheapCards");
const GRADES = new Set(["NM","EX","GD","LP","PL","PO"]);

function isoDay(value) {
    const day = String(value || "").slice(0,10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    const time = Date.parse(day);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0,10) === day ? day : null;
}

function priceKey(row) {
    return JSON.stringify([stockKey(row), String(row.langue || "").trim().toLowerCase()]);
}

function complete(row) {
    return row && String(row.nomCarte || "").trim() && String(row.edition || "").trim();
}

function buildDetailObservationIndex(observations, stocks) {
    const pricesByCard = new Map(), stocksByPrinting = new Map();
    if (Array.isArray(observations)) {
        for (const row of realObservations(observations.filter(Boolean))) {
            if (!complete(row) || !String(row.langue || "").trim()) continue;
            const date = isoDay(row.observationDate || row.date);
            const grade = String(row.condition || row.etat || "").toUpperCase();
            const price = Number(row.observedMinPrice);
            if (!date || !GRADES.has(grade) || !Number.isFinite(price) || price <= 0) continue;
            const key = priceKey(row);
            if (!pricesByCard.has(key)) pricesByCard.set(key,{dates:new Set(),latestByCondition:{}});
            const entry = pricesByCard.get(key);
            entry.dates.add(date);
            const prior = entry.latestByCondition[grade];
            if (!prior || date > prior.date || (date === prior.date && price < prior.price)) {
                entry.latestByCondition[grade] = {date, price};
            }
        }
    }
    if (Array.isArray(stocks)) {
        for (const row of stocks) {
            if (!complete(row)) continue;
            const date = isoDay(row.observationDate);
            const count = row.availableCount;
            if (!date || !Number.isSafeInteger(count) || count < 0) continue;
            const key = stockKey(row);
            if (!stocksByPrinting.has(key)) stocksByPrinting.set(key,new Map());
            const dates = stocksByPrinting.get(key);
            // The store has one row per printing/date. Never average conflicting counts.
            if (!dates.has(date)) dates.set(date,count);
            else if (dates.get(date) !== count) dates.set(date,null);
        }
    }
    return {
        forCard(card) {
            const price = pricesByCard.get(priceKey(card));
            const dates = [...(price?.dates || [])].sort();
            const stockHistory = [...(stocksByPrinting.get(stockKey(card)) || [])]
                .filter(([,count])=>count !== null)
                .sort(([a],[b])=>a.localeCompare(b))
                .map(([date,availableCount])=>({date,availableCount}));
            return {
                priceObservations: Array.isArray(observations) ? {
                    days: dates.length,
                    lastDate: dates.at(-1) || null,
                    latestByCondition: price?.latestByCondition || {}
                } : null,
                stockHistory: Array.isArray(stocks) ? stockHistory : null
            };
        }
    };
}

module.exports = {buildDetailObservationIndex, isoDay};
