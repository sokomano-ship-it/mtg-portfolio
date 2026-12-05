"use strict";

const { brotliCompressSync, brotliDecompressSync, constants } = require("node:zlib");
const { createHash } = require("node:crypto");
const { isDeepStrictEqual } = require("node:util");

const MARKER = "__mtgEstimatedSnapshotEncoding";
const FORMAT = "brotli-base64-v1";
const MAX_DECOMPRESSED_BYTES = 16 * 1024 * 1024;
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const digest = text => createHash("sha256").update(text, "utf8").digest("hex");

function parseObject(raw) {
    if (typeof raw !== "string") throw new TypeError("Snapshot JSON must be text");
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
        throw new Error("Snapshot JSON must be an object");
    }
    return obj;
}

function unwrap(raw, obj) {
    if (!own(obj, MARKER)) return raw;
    if (obj[MARKER] !== FORMAT || typeof obj.data !== "string" ||
        typeof obj.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(obj.sha256)) {
        throw new Error("Unknown or invalid compressed snapshot format");
    }
    const compressed = Buffer.from(obj.data, "base64");
    if (compressed.toString("base64") !== obj.data) throw new Error("Invalid base64");
    const decoded = brotliDecompressSync(compressed, {
        maxOutputLength: MAX_DECOMPRESSED_BYTES
    }).toString("utf8");
    if (digest(decoded) !== obj.sha256) throw new Error("Snapshot checksum mismatch");
    const full = parseObject(decoded);
    if (own(full, MARKER)) throw new Error("Unexpected nested compressed snapshot");
    if (own(obj, "estimatedByCondition") !== own(full, "estimatedByCondition") ||
        !isDeepStrictEqual(obj.estimatedByCondition, full.estimatedByCondition)) {
        throw new Error("Snapshot condition projection mismatch");
    }
    return decoded;
}

// Returns the exact original JSON string, including key order, whitespace and nulls.
function decodeSnapshotJson(raw) {
    return unwrap(raw, parseObject(raw));
}

function encodeSnapshotJson(raw) {
    const obj = parseObject(raw);
    if (own(obj, MARKER)) {
        unwrap(raw, obj); // Validate existing envelopes; never compress twice.
        return raw;
    }
    if (Buffer.byteLength(raw, "utf8") > MAX_DECOMPRESSED_BYTES) return raw;
    const data = brotliCompressSync(Buffer.from(raw, "utf8"), {
        params: { [constants.BROTLI_PARAM_QUALITY]: 5 }
    }).toString("base64");
    const envelope = JSON.stringify({
        [MARKER]: FORMAT,
        sha256: digest(raw),
        estimatedByCondition: obj.estimatedByCondition,
        data
    });
    // The old exporter can still read estimatedByCondition directly.
    if (Buffer.byteLength(envelope) >= Buffer.byteLength(raw)) return raw;
    if (decodeSnapshotJson(envelope) !== raw) throw new Error("Lossless check failed");
    return envelope;
}

// Preserve the legacy exporter's null/invalid JSON behavior for old rows.
// A damaged or unknown new envelope must fail loudly rather than silently lose prices.
function readHistorySnapshot(raw) {
    if (!raw) return null;
    let obj;
    try {
        obj = JSON.parse(String(raw));
    } catch {
        // If a recognizable compressed envelope is damaged, do not hide it.
        if (String(raw).includes(MARKER)) throw new Error("Malformed compressed snapshot JSON");
        return null;
    }
    if (obj && typeof obj === "object" && own(obj, MARKER)) {
        return JSON.parse(unwrap(String(raw), obj));
    }
    return obj;
}

module.exports = { MARKER, FORMAT, encodeSnapshotJson, decodeSnapshotJson, readHistorySnapshot };
