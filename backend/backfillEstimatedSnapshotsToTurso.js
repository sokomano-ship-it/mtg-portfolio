"use strict";

// Historical maintenance only. The compact frontend cache is NOT a backup.
const fs = require("node:fs");
const { encodeSnapshotJson } = require("./utils/snapshotCompression");

function prepareBackfill(history) {
    if (!Array.isArray(history) || !history.length) throw new Error("Source vide ou invalide.");
    const seen = new Set();
    return history.map(row => {
        if (!row || row.cardId == null || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
            typeof row.pricingModel !== "string" || !row.pricingModel ||
            !row.estimatedByCondition || typeof row.estimatedByCondition !== "object" ||
            Array.isArray(row.estimatedByCondition) ||
            !(row.ratioByCondition || row.reliableObservedByCondition ||
              row.bayesianWeights || row.nmBayesianWeights || row.gradeModelSource)) {
            throw new Error("Source non reconnue comme snapshot complet. Cache frontend interdit. Aucun backfill effectué.");
        }
        const key = JSON.stringify([String(row.cardId), row.date]);
        if (seen.has(key)) throw new Error("Doublon dans la source : " + key);
        seen.add(key);
        return {
            sql: `UPDATE estimated_price_history SET snapshot_json = ?
                  WHERE card_id = ? AND date = ?
                    AND (snapshot_json IS NULL OR snapshot_json = '')`,
            args: [encodeSnapshotJson(JSON.stringify(row)), String(row.cardId), row.date]
        };
    });
}

async function main() {
    const args = process.argv.slice(2);
    if (args.length !== 3 || args[0] !== "--source" || args[2] !== "--apply") {
        throw new Error("Maintenance manuelle uniquement : --source <backup-complet.json> --apply. Ne jamais utiliser le cache frontend.");
    }
    const statements = prepareBackfill(JSON.parse(fs.readFileSync(args[1], "utf8")));
    const db = require("./turso");
    let written = 0;
    try {
        for (let i = 0; i < statements.length; i += 100) {
            const results = await db.batch(statements.slice(i, i + 100), "write");
            written += results.reduce((n, r) => n + Number(r.rowsAffected), 0);
        }
        console.log(`Snapshots manquants complétés : ${written}. Snapshots existants préservés ; ${statements.length - written} lignes ignorées.`);
    } finally {
        db.close();
    }
}

if (require.main === module) main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
module.exports = { prepareBackfill };
