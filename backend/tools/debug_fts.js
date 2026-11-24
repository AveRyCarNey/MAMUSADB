'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const lex = require('../services/busquedaLexica');

const SRC = path.join(__dirname, '..', 'mamusa_guayana.db');
const tmp = path.join(os.tmpdir(), `dbg_${Date.now()}.db`);
fs.copyFileSync(SRC, tmp);
const db = new DatabaseSync(tmp);

const res = lex.asegurarIndicesLexicos(db, { forzar: true });
console.log('asegurar:', res);

console.log('\nsqlite_master FTS/trigger:');
console.log(db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name LIKE 'rag_document_chunk_fts%' OR name LIKE 'rag_chunk_lex%'").all()
  .map((r) => `${r.type} ${r.name}`).join('\n'));

console.log('\ndocsize:', (() => { try { return db.prepare('SELECT COUNT(*) c FROM rag_document_chunk_fts_docsize').get().c; } catch (e) { return 'ERR ' + e.message; } })());

console.log('\nMATCH crudo sin snippet:');
try {
  console.log(JSON.stringify(db.prepare(`SELECT rowid, bm25(rag_document_chunk_fts,1.0,0.2) crude FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?`).all('"5925"')));
} catch (e) { console.log('ERR:', e.message); }

console.log('\nMATCH con snippet:');
try {
  console.log(JSON.stringify(db.prepare(`SELECT rowid, snippet(rag_document_chunk_fts,0,'[',']','...',80) s FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?`).all('"5925"')));
} catch (e) { console.log('ERR:', e.message); }

console.log('\nMATCH construido por el modulo:');
for (const q of ['MM-5925', 'espirometalica', '32 pulgadas']) {
  const m = lex.construirMatch(q);
  console.log('  consulta:', JSON.stringify(q), '-> match:', JSON.stringify(m.match));
  try {
    console.log('   filas:', JSON.stringify(db.prepare(`SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?`).all(m.match)));
  } catch (e) { console.log('   ERR:', e.message); }
}

db.close();
fs.rmSync(tmp, { force: true });
