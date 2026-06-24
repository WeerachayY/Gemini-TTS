'use strict';
// Minimal local vector store (a JSON file) for POC. Cosine similarity in-process.
//
// PRODUCTION: replace this module with Azure AI Search (vector + hybrid keyword,
// stays in your tenant) or pgvector. Keep the same surface: upsert(records),
// query(vector, k). Callers in retriever.js / ingest/index.js won't change.
const fs = require('fs');
const path = require('path');
const config = require('../config');

const FILE = config.vectorStorePath;

function load() {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return { records: [] };
  }
}

function save(db) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(db));
}

// records: [{ id, vector, text, metadata }]
// Re-upserting the same id replaces it (so re-ingesting a file refreshes its chunks).
function upsert(records) {
  const db = load();
  const byId = new Map(db.records.map((r) => [r.id, r]));
  for (const r of records) byId.set(r.id, r);
  db.records = [...byId.values()];
  save(db);
  return db.records.length;
}

// Remove every chunk belonging to a source item (e.g. when a doc is deleted).
function deleteBySource(itemId) {
  const db = load();
  db.records = db.records.filter((r) => r.metadata.itemId !== itemId);
  save(db);
}

function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) + 1e-8);
}

function query(vector, k = 5) {
  const db = load();
  return db.records
    .map((r) => ({ ...r, score: cosine(vector, r.vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

module.exports = { upsert, deleteBySource, query };
