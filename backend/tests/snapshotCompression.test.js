"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const { DatabaseSync } = require("node:sqlite");
const { MARKER, encodeSnapshotJson, decodeSnapshotJson, readHistorySnapshot } = require("../utils/snapshotCompression");
const { parseArgs, migrateDay, restoreBackup } = require("../optimizeEstimatedHistoryStorage");
const { prepareBackfill } = require("../backfillEstimatedSnapshotsToTurso");

const backend = path.resolve(__dirname, "..");
const date = "2026-12-05";
function example(id, extra = {}) {
    return { id, cardId: id, date, nomCarte: "Juzám Djinn", edition: "Arabian Nights", langue: "English",
        etat: "EX", estimatedPrice: 83.23, estimatedByCondition: { NM: 100, EX: 83.23, GD: 60, LP: 0, PL: null, PO: 30 },
        pricingModel: "bayesian", ratioByCondition: { EX: 0.8323 }, gradeModelConfidence: 55,
        provenance: "évaluation historique ".repeat(60), ...extra };
}
function fixture() {
    const sql = new DatabaseSync(":memory:");
    sql.exec(`CREATE TABLE estimated_price_history (
        card_id INTEGER NOT NULL, date TEXT NOT NULL, condition TEXT, estimated_price REAL,
        price_nm REAL, price_ex REAL, price_gd REAL, price_lp REAL, price_pl REAL, price_po REAL,
        confidence REAL, pricing_model TEXT, market_anchor_price REAL, reference_market_anchor_price REAL,
        snapshot_json TEXT, PRIMARY KEY(card_id,date)
    ); CREATE INDEX idx_estimated_price_history_date ON estimated_price_history(date);`);
    let writes = 0;
    let hook = null;
    const db = {
        async execute(statement) {
            const { sql: q, args = [] } = typeof statement === "string" ? {sql: statement} : statement;
            return { rows: sql.prepare(q).all(...args) };
        },
        async batch(statements) {
            if (hook) { const fn = hook; hook = null; fn(); }
            sql.exec("BEGIN");
            try {
                const result = statements.map(s => ({ rowsAffected: Number(sql.prepare(s.sql).run(...s.args).changes) }));
                sql.exec("COMMIT"); writes += result.reduce((n,r) => n+r.rowsAffected,0); return result;
            } catch (e) { sql.exec("ROLLBACK"); throw e; }
        },
        get writes() { return writes; },
        beforeBatch(fn) { hook = fn; }
    };
    const put = (id, raw, day = date) => sql.prepare("INSERT INTO estimated_price_history(card_id,date,estimated_price,price_nm,price_ex,snapshot_json) VALUES(?,?,?,?,?,?)").run(id,day,83.23,100,83.23,raw);
    const rows = () => sql.prepare("SELECT * FROM estimated_price_history ORDER BY date,card_id").all();
    return {sql, db, put, rows};
}

test("lossless byte-for-byte; old JSON reader sees exactly the same grades", () => {
    for (const extra of [{}, { estimatedByCondition: null }, { estimatedByCondition: undefined }, { estimatedByCondition: '{"NM":5}' }]) {
        const raw = JSON.stringify(example("tracked:test", extra), null, 2);
        const encoded = encodeSnapshotJson(raw);
        assert.equal(JSON.parse(encoded)[MARKER], "brotli-base64-v1");
        assert.equal(decodeSnapshotJson(encoded), raw);
        assert.deepEqual(JSON.parse(encoded).estimatedByCondition, JSON.parse(raw).estimatedByCondition);
        assert.deepEqual(readHistorySnapshot(encoded), JSON.parse(raw));
        assert.equal(encodeSnapshotJson(encoded), encoded);
    }
    assert.equal(encodeSnapshotJson("{}"), "{}");
    assert.equal(readHistorySnapshot(null), null);
    assert.equal(readHistorySnapshot("not JSON"), null);
});

test("corrupt envelope fails: checksum, condition projection, unknown version", () => {
    const encoded = JSON.parse(encodeSnapshotJson(JSON.stringify(example(7))));
    for (const mutation of [
        { sha256: "0".repeat(64) }, { estimatedByCondition: { NM: 0 } },
        { [MARKER]: "unknown" }, { data: "bad!" }
    ]) {
        const raw = JSON.stringify({...encoded, ...mutation});
        assert.throws(() => decodeSnapshotJson(raw));
        assert.throws(() => readHistorySnapshot(raw));
    }
});

test("actual writer and exporter produce identical SQL values and frontend history", async t => {
    const cards = [example(41), example("tracked:uuid", { estimatedByCondition: { NM: 30, EX: 0, GD: null } })];
    // Run the actual source in a sandboxed module with local SQLite and in-memory JSON IO.
    async function runScript(script, db, files) {
        const source = fs.readFileSync(path.join(backend, script), "utf8");
        const mockFs = {
            existsSync: p => files.has(p), readFileSync: p => files.get(p),
            mkdirSync() {}, writeFileSync: (p, val) => files.set(p, val)
        };
        const context = { __dirname: backend, console: { log() {}, error() {} },
            process: { exit(code) { throw new Error("Script failed, exit " + code); } },
            require(name) {
                if (name === "fs") return mockFs;
                if (name === "./turso") return db;
                if (name === "dotenv") return { config() {} };
                if (name === "./utils/snapshotCompression") return require("../utils/snapshotCompression");
                return require(name);
            }
        };
        await vm.runInNewContext(source, context, {filename: script});
    }
    const f = fixture(); t.after(() => f.sql.close());
    const sim = path.join(backend,"data","pricingSimulation.json");
    const output = path.resolve(backend,"..","frontend","data","estimated-price-history.json");
    const files = new Map([[sim,JSON.stringify(cards)]]);
    await runScript("saveEstimatedPriceSnapshot.js", f.db, files);
    const written = f.rows();
    assert.equal(written.length, cards.length);
    for (const row of written) {
        const card = cards.find(c => String(c.id) === String(row.card_id));
        assert.equal(decodeSnapshotJson(row.snapshot_json), JSON.stringify({...card, date:row.date,cardId:card.id}));
        assert.equal(row.estimated_price, card.estimatedPrice);
        assert.equal(row.price_nm, card.estimatedByCondition.NM);
        assert.equal(row.price_ex, card.estimatedByCondition.EX);
        assert.equal(row.price_gd, card.estimatedByCondition.GD ?? null);
        assert.equal(row.price_lp, card.estimatedByCondition.LP ?? null);
        assert.equal(row.price_pl, card.estimatedByCondition.PL ?? null);
        assert.equal(row.price_po, card.estimatedByCondition.PO ?? null);
        assert.equal(row.confidence, card.gradeModelConfidence);
        assert.equal(row.pricing_model, card.pricingModel);
    }
    await runScript("exportEstimatedPriceHistoryFromTurso.js", f.db, files);
    const compressedExport = files.get(output);
    // Replace with the exact original snapshots for comparison, leaving all SQL columns intact.
    for (const row of written) {
        f.sql.prepare("UPDATE estimated_price_history SET snapshot_json=? WHERE card_id=? AND date=?")
            .run(decodeSnapshotJson(row.snapshot_json),row.card_id,row.date);
    }
    await runScript("exportEstimatedPriceHistoryFromTurso.js", f.db, files);
    assert.equal(files.get(output), compressedExport);
});

test("migration dry-run, paginated apply, no price changes, idempotence and restore", async t => {
    const f = fixture(); t.after(() => f.sql.close());
    const dir = fs.mkdtempSync(path.join(os.tmpdir(),"mtg-test-")); t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
    for(let i=1;i<=205;i++) f.put(i, JSON.stringify(example(i)));
    f.put("tracked:uuid",JSON.stringify(example("tracked:uuid")));
    f.put("null",null);
    f.put("short","{}");
    f.put("old",JSON.stringify(example("old")),"2026-12-04");
    const before = f.rows();
    const preview = await migrateDay(f.db,date);
    assert.equal(preview.candidates,206);
    assert.equal(f.db.writes,0);
    assert.deepEqual(f.rows(),before);
    const backup = path.join(dir,"backup.jsonl");
    const result = await migrateDay(f.db,date,{apply:true,backup});
    assert.equal(result.updated,206);
    assert.equal(result.missing,1);
    for (const [i,row] of f.rows().entries()) {
        assert.deepEqual({...row,snapshot_json:row.snapshot_json==null?null:decodeSnapshotJson(row.snapshot_json)}, {...before[i]});
    }
    assert.equal((await migrateDay(f.db,date)).candidates,0);
    await assert.rejects(migrateDay(f.db,date,{apply:true,backup}), /EEXIST/);
    assert.equal((await restoreBackup(f.db,backup)).restored,0);
    assert.equal((await restoreBackup(f.db,backup,true)).restored,206);
    assert.deepEqual(f.rows(),before);
});

test("compare-and-swap protects updates made after migration read", async t => {
    const f = fixture(); t.after(() => f.sql.close());
    const dir = fs.mkdtempSync(path.join(os.tmpdir(),"mtg-test-")); t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
    f.put(1,JSON.stringify(example(1)));
    const newer = JSON.stringify(example(1,{estimatedPrice:110}));
    f.db.beforeBatch(() => f.sql.prepare("UPDATE estimated_price_history SET snapshot_json=? WHERE card_id=1").run(newer));
    const backup = path.join(dir,"backup.jsonl");
    await assert.rejects(migrateDay(f.db,date,{apply:true,backup}), /concurrente/);
    assert.equal(f.rows()[0].snapshot_json,newer);
    assert.equal((await restoreBackup(f.db,backup,true)).skipped,1);
    assert.equal(f.rows()[0].snapshot_json,newer);
});

test("backfill refuses compact cache and can only fill absent JSON", async t => {
    const f = fixture(); t.after(() => f.sql.close());
    const rich = example(1);
    assert.throws(() => prepareBackfill([{cardId:1,date,estimatedPrice:83,estimatedByCondition:{NM:100}}]),/Cache frontend interdit/);
    assert.throws(() => prepareBackfill([rich,rich]), /Doublon/);
    f.put(1,JSON.stringify(rich)); f.put(2,null);
    const statements = prepareBackfill([example(1,{estimatedPrice:1}),example(2)]);
    const results = await f.db.batch(statements);
    assert.deepEqual(results.map(r=>r.rowsAffected),[0,1]);
    assert.equal(f.rows()[0].snapshot_json,JSON.stringify(rich));
    assert.equal(decodeSnapshotJson(f.rows()[1].snapshot_json),JSON.stringify(example(2)));
});

test("CLI requires explicit apply, date, backup; no destructive default", () => {
    assert.equal(parseArgs(["--date",date]).apply,false);
    assert.throws(()=>parseArgs(["--apply","--date",date]), /backup/);
    assert.throws(()=>parseArgs(["--date","2026-02-30"]), /date/);
    assert.throws(()=>parseArgs(["--date",date,"--unknown"]), /inconnu/);
});

test("all real simulation cards roundtrip and keep current condition projection", t => {
    const sim = process.env.MTG_TEST_SIMULATION || path.join(backend,"data","pricingSimulation.json");
    if (!fs.existsSync(sim)) return t.skip("pricingSimulation.json not present");
    const cards = JSON.parse(fs.readFileSync(sim,"utf8"));
    let before=0, after=0, compressed=0;
    for(const card of cards) {
        const raw = JSON.stringify({...card,date,cardId:card.id});
        const encoded = encodeSnapshotJson(raw);
        assert.equal(decodeSnapshotJson(encoded),raw);
        assert.deepEqual(JSON.parse(encoded).estimatedByCondition,JSON.parse(raw).estimatedByCondition);
        assert.deepEqual(readHistorySnapshot(encoded),JSON.parse(raw));
        before += Buffer.byteLength(raw); after += Buffer.byteLength(encoded);
        compressed += Number(encoded !== raw);
    }
    console.log(JSON.stringify({cards:cards.length,compressed,before,after,reduction:1-after/before}));
    assert.ok(after<=before);
});
