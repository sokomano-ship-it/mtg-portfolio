"use strict";

// Explicit one-day migration. No schema change, no deletion, no automatic execution.
const fs = require("node:fs");
const path = require("node:path");
const { encodeSnapshotJson, decodeSnapshotJson } = require("./utils/snapshotCompression");

const PAGE_SIZE = 100;
const bytes = value => Buffer.byteLength(value, "utf8");
function validDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parseArgs(args) {
    const opts = { apply: false };
    for (let i = 0; i < args.length; i++) {
        const key = args[i];
        if (key === "--apply" || key === "--dry-run") {
            if (opts.mode) throw new Error("Choisir un seul mode.");
            opts.mode = key;
            opts.apply = key === "--apply";
        } else if (["--date", "--backup", "--restore"].includes(key)) {
            const name = key.slice(2);
            if (opts[name] || !args[i + 1] || args[i + 1].startsWith("--")) throw new Error("Argument invalide : " + key);
            opts[name] = args[++i];
        } else throw new Error("Argument inconnu : " + key);
    }
    if (opts.restore) {
        if (opts.date || opts.backup) throw new Error("--restore est incompatible avec --date et --backup.");
    } else {
        if (!validDate(opts.date)) throw new Error("--date AAAA-MM-JJ obligatoire.");
        if (opts.apply && !opts.backup) throw new Error("--backup <nouveau fichier .jsonl> obligatoire pour --apply.");
        if (!opts.apply && opts.backup) throw new Error("--backup seulement avec --apply.");
    }
    return opts;
}

function updateStatement(entry, reverse = false) {
    return {
        sql: `UPDATE estimated_price_history SET snapshot_json = ?
              WHERE card_id = ? AND date = ? AND snapshot_json = ?`,
        args: [
            reverse ? entry.before : entry.after,
            entry.cardId,
            entry.date,
            reverse ? entry.after : entry.before
        ]
    };
}

async function migrateDay(db, date, { apply = false, backup } = {}) {
    if (!validDate(date)) throw new Error("Date invalide");
    if (apply && !backup) throw new Error("Sauvegarde obligatoire");
    // Exclusive creation: never overwrite an existing backup.
    const fd = apply ? fs.openSync(backup, "wx", 0o600) : null;
    const stats = { date, scanned: 0, missing: 0, unchanged: 0, invalid: 0,
        candidates: 0, beforeBytes: 0, afterBytes: 0, updated: 0 };
    try {
        let cursor = null;
        for (;;) {
            const result = await db.execute({
                sql: `SELECT rowid AS rid, card_id, date, snapshot_json
                      FROM estimated_price_history WHERE date = ?
                      ${cursor === null ? "" : "AND rowid > ?"}
                      ORDER BY rowid LIMIT ?`,
                args: cursor === null ? [date, PAGE_SIZE] : [date, cursor, PAGE_SIZE]
            });
            if (!result.rows.length) break;
            const changes = [];
            for (const row of result.rows) {
                cursor = row.rid;
                stats.scanned++;
                if (row.snapshot_json == null || row.snapshot_json === "") {
                    stats.missing++;
                    continue;
                }
                const before = row.snapshot_json;
                if (typeof before !== "string") throw new Error("Type snapshot inattendu");
                stats.beforeBytes += bytes(before);
                let after;
                try {
                    after = encodeSnapshotJson(before);
                } catch (error) {
                    stats.invalid++;
                    stats.afterBytes += bytes(before);
                    if (apply) throw new Error(`Snapshot invalide : ${row.card_id}/${date}. Arrêt sans écraser cette ligne.`, { cause: error });
                    continue;
                }
                stats.afterBytes += bytes(after);
                if (after === before) {
                    stats.unchanged++;
                    continue;
                }
                if (decodeSnapshotJson(after) !== before) throw new Error("Contrôle sans perte échoué");
                changes.push({ cardId: String(row.card_id), date: String(row.date), before, after });
                stats.candidates++;
            }
            if (apply && changes.length) {
                // Persist the original and encoded values BEFORE each transaction.
                // The journal can include not-yet-committed rows, which restore safely ignores.
                fs.writeFileSync(fd, changes.map(entry => JSON.stringify(entry) + "\n").join(""), "utf8");
                fs.fsyncSync(fd);
                const results = await db.batch(changes.map(entry => updateStatement(entry)), "write");
                const updated = results.reduce((n, result) => n + Number(result.rowsAffected), 0);
                stats.updated += updated;
                if (updated !== changes.length) throw new Error("Modification concurrente détectée. Arrêt ; sauvegarde disponible.");
            }
        }
        return stats;
    } finally {
        if (fd !== null) fs.closeSync(fd);
    }
}

function readBackup(filename) {
    const seen = new Set();
    return fs.readFileSync(filename, "utf8").split(/\r?\n/).filter(Boolean).map(line => {
        const e = JSON.parse(line);
        if (typeof e.cardId !== "string" || !validDate(e.date) ||
            typeof e.before !== "string" || typeof e.after !== "string" ||
            e.before === e.after || decodeSnapshotJson(e.after) !== e.before ||
            bytes(e.after) >= bytes(e.before)) throw new Error("Sauvegarde invalide");
        const key = JSON.stringify([e.cardId, e.date]);
        if (seen.has(key)) throw new Error("Doublon dans sauvegarde");
        seen.add(key);
        return e;
    });
}

async function restoreBackup(db, filename, apply = false) {
    const entries = readBackup(filename);
    const stats = { candidates: entries.length, restored: 0, skipped: 0 };
    if (!apply) return stats;
    for (let i = 0; i < entries.length; i += PAGE_SIZE) {
        const chunk = entries.slice(i, i + PAGE_SIZE);
        const results = await db.batch(chunk.map(entry => updateStatement(entry, true)), "write");
        stats.restored += results.reduce((n, result) => n + Number(result.rowsAffected), 0);
    }
    stats.skipped = stats.candidates - stats.restored;
    return stats;
}

async function main() {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.backup) {
        // Backup deliberately belongs outside the repository, not in Git/Pages.
        const root = path.resolve(__dirname, "..");
        const absolute = path.resolve(opts.backup);
        const relative = path.relative(root, absolute);
        if (!relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative)) {
            throw new Error("Sauvegarder en dehors du dépôt Git.");
        }
    }
    const db = require("./turso");
    try {
        console.log(opts.apply ? "Mode écriture explicite" : "Mode simulation : aucune écriture");
        const stats = opts.restore
            ? await restoreBackup(db, opts.restore, opts.apply)
            : await migrateDay(db, opts.date, opts);
        console.log(JSON.stringify(stats, null, 2));
        if (!opts.restore) console.log("Économie JSON (octets) :", stats.beforeBytes - stats.afterBytes);
    } finally {
        db.close();
    }
}

if (require.main === module) main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
module.exports = { parseArgs, migrateDay, restoreBackup, readBackup };
