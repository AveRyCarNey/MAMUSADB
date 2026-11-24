'use strict';
// Diagnóstico temporal (SOLO LECTURA): estructura real del índice FTS5.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');

const db = new DatabaseSync(path.resolve(__dirname, '..', 'mamusa_guayana.db'), { readOnly: true });
const C = 'rag_document_chunk';
const F = 'rag_document_chunk_fts';

const out = {};
out.shadow = db
  .prepare("SELECT name, type FROM sqlite_master WHERE name LIKE ? ORDER BY name")
  .all(`${F}%`);
out.triggers = db
  .prepare("SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name")
  .all();
out.base = db.prepare(`SELECT COUNT(*) c FROM ${C}`).get().c;
try {
  out.count_fts = db.prepare(`SELECT COUNT(*) c FROM ${F}`).get().c;
} catch (e) {
  out.count_fts = 'ERROR: ' + e.message;
}
for (const t of [`${F}_data`, `${F}_idx`, `${F}_docsize`, `${F}_config`]) {
  try {
    out[t] = {
      filas: db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c,
      cols: db.prepare(`SELECT * FROM ${t} LIMIT 0`).columns().map((c) => c.name),
    };
  } catch (e) {
    out[t] = 'ERROR: ' + e.message;
  }
}
try {
  out.muestra_terms = db.prepare(`SELECT rowid, term FROM ${F}_idx LIMIT 15`).all();
  out.len_terms = db.prepare(`SELECT DISTINCT length(term) l FROM ${F}_idx ORDER BY l LIMIT 10`).all();
} catch (e) {
  out.muestra_terms = 'ERROR: ' + e.message;
}
console.log(JSON.stringify(out, null, 2));
db.close();
