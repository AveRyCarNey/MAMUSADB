'use strict';
const { DatabaseSync } = require('node:sqlite');
const lex = require('../services/busquedaLexica');

console.log('match construido:', JSON.stringify(lex.construirMatch('MM-5925')));

const d = new DatabaseSync(':memory:');
console.log('registro funcion:', d.function('mamusa_lex', { directOnly: false }, lex.normalizarParaLexico));

d.exec(`CREATE TABLE rag_document_chunk (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contenido_texto TEXT NOT NULL,
  metadata_json TEXT
)`);
d.exec(`CREATE VIRTUAL TABLE rag_document_chunk_fts USING fts5(
  texto_lexico,
  titulo_lexico UNINDEXED,
  content='rag_document_chunk',
  content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
)`);
d.prepare('INSERT INTO rag_document_chunk (contenido_texto) VALUES (?)').run('Junta Espirometalica de 32" para tanque MM-5925');

try {
  d.exec(`INSERT INTO rag_document_chunk_fts(rowid, texto_lexico, titulo_lexico)
          SELECT c.id, mamusa_lex(c.contenido_texto), mamusa_lex(c.contenido_texto) FROM rag_document_chunk c`);
  console.log('INSERT SELECT con funcion: OK');
} catch (e) {
  console.log('INSERT SELECT con funcion ERR:', e.message);
}

try {
  console.log('count fts:', JSON.stringify(d.prepare('SELECT COUNT(*) c FROM rag_document_chunk_fts').get()));
} catch (e) {
  console.log('count ERR:', e.message);
}

try {
  console.log('contenido fts:', JSON.stringify(d.prepare('SELECT rowid, texto_lexico FROM rag_document_chunk_fts').all()));
} catch (e) {
  console.log('select contenido ERR:', e.message);
}

for (const m of ['"5925"', '"mm" "5925"', '"5925"*', '"espirometalica"']) {
  try {
    console.log(m, '->', JSON.stringify(d.prepare(`SELECT rowid, bm25(rag_document_chunk_fts,1.0,0.2) crude FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?`).all(m)));
  } catch (e) {
    console.log(m, 'ERR:', e.message);
  }
}

// trigger con funcion
try {
  d.exec(`CREATE TRIGGER rag_chunk_lex_ai AFTER INSERT ON rag_document_chunk BEGIN
    INSERT INTO rag_document_chunk_fts(rowid, texto_lexico, titulo_lexico)
    VALUES (new.id, mamusa_lex(new.contenido_texto), mamusa_lex(new.contenido_texto));
  END`);
  console.log('trigger: OK');
  d.prepare('INSERT INTO rag_document_chunk (contenido_texto) VALUES (?)').run('Otro chunk Bauxilum 101155');
  console.log('tras trigger count:', JSON.stringify(d.prepare('SELECT COUNT(*) c FROM rag_document_chunk_fts').get()));
  console.log('match bauxilum:', JSON.stringify(d.prepare(`SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"bauxilum"'`).all()));
} catch (e) {
  console.log('trigger ERR:', e.message);
}
