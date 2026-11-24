'use strict';
const { DatabaseSync } = require('node:sqlite');

const d = new DatabaseSync(':memory:');
d.function('mamusa_lex', { directOnly: false }, (v) => {
  if (v === null || v === undefined) return '';
  return String(v)
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
});

d.exec(`CREATE TABLE rag_document_chunk (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contenido_texto TEXT NOT NULL,
  metadata_json TEXT
)`);

// Opcion 1: external content con nombres de columna IGUALES a la tabla base
d.exec(`CREATE VIRTUAL TABLE rag_document_chunk_fts USING fts5(
  contenido_texto,
  metadata_json,
  content='rag_document_chunk',
  content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
)`);

d.prepare('INSERT INTO rag_document_chunk (contenido_texto, metadata_json) VALUES (?, ?)')
  .run('Junta Espirometalica de 32" para tanque MM-5925 "ESPIROMETÁLICA"', '{"tomo":"Tomo II","pagina":"12"}');

d.exec(`INSERT INTO rag_document_chunk_fts(rowid, contenido_texto, metadata_json)
        SELECT id, mamusa_lex(contenido_texto), mamusa_lex(metadata_json) FROM rag_document_chunk`);

function probar(label, sql, ...args) {
  try {
    console.log(`OK   ${label}:`, JSON.stringify(d.prepare(sql).all(...args)).slice(0, 400));
  } catch (e) {
    console.log(`FAIL ${label}: ${e.message}`);
  }
}

console.log('== external content con columnas homonimas ==');
probar('count fts', 'SELECT COUNT(*) c FROM rag_document_chunk_fts');
probar('count docsize', 'SELECT COUNT(*) c FROM rag_document_chunk_fts_docsize');
probar('select contenido_texto', 'SELECT rowid, contenido_texto FROM rag_document_chunk_fts');
probar('match + bm25', `SELECT rowid, bm25(rag_document_chunk_fts, 1.0, 0.2) s FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ? ORDER BY s LIMIT 5`, '"5925"');
probar('snippet(0)', `SELECT rowid, snippet(rag_document_chunk_fts, 0, '[', ']', '...', 20) s FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?`, '"espirometalica"');
probar('snippet(1)', `SELECT rowid, snippet(rag_document_chunk_fts, 1, '[', ']', '...', 20) s FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?`, '"tomo"');
probar('join con base', `SELECT c.id, c.contenido_texto, bm25(rag_document_chunk_fts,1.0,0.2) s FROM rag_document_chunk_fts JOIN rag_document_chunk c ON c.id = rag_document_chunk_fts.rowid WHERE rag_document_chunk_fts MATCH ?`, '"mm 5925"');
probar('highlight', `SELECT highlight(rag_document_chunk_fts, 0, '<b>', '</b>') h FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?`, '"5925"');

// trigger AFTER UPDATE con join implícito
d.exec(`CREATE TRIGGER rag_chunk_lex_ai AFTER INSERT ON rag_document_chunk BEGIN
  INSERT INTO rag_document_chunk_fts(rowid, contenido_texto, metadata_json)
  VALUES (new.id, mamusa_lex(new.contenido_texto), mamusa_lex(new.metadata_json));
END`);
d.prepare('INSERT INTO rag_document_chunk (contenido_texto, metadata_json) VALUES (?, ?)').run('Bauxilum 101155 refacción', '{"tomo":"Tomo III"}');
console.log('\ndespues de trigger:');
probar('match bauxilum', `SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?`, '"bauxilum"');
probar('docsize', 'SELECT COUNT(*) c FROM rag_document_chunk_fts_docsize');
