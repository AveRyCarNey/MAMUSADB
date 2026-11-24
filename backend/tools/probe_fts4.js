'use strict';
const { DatabaseSync } = require('node:sqlite');

function nuevaBase() {
  const d = new DatabaseSync(':memory:');
  d.function('mamusa_lex', { directOnly: false }, (v) => String(v ?? '').toLowerCase());
  d.exec(`CREATE TABLE rag_document_chunk (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contenido_texto TEXT NOT NULL,
    metadata_json TEXT
  )`);
  return d;
}

function probar(titulo, ddl) {
  const d = nuevaBase();
  try {
    d.exec(ddl);
    const r = d.prepare('INSERT INTO rag_document_chunk (contenido_texto, metadata_json) VALUES (?, ?)')
      .run('Junta Espirometalica MM-5925', '{"pagina":"12"}');
    console.log(`\n== ${titulo}`);
    console.log('  lastInsertRowid tipo =', typeof r.lastInsertRowid, 'valor =', r.lastInsertRowid);
    d.exec(`INSERT INTO rag_document_chunk_fts(rowid, texto_lexico, titulo_lexico)
            SELECT id, mamusa_lex(contenido_texto), mamusa_lex(contenido_texto) FROM rag_document_chunk`);
    for (const t of ['rag_document_chunk_fts', 'rag_document_chunk_fts_docsize', 'rag_document_chunk_fts_content']) {
      try { console.log(`  COUNT ${t} =`, d.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c); }
      catch (e) { console.log(`  COUNT ${t} ERR:`, e.message); }
    }
    try {
      console.log('  match "5925" ->', JSON.stringify(d.prepare(`SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"5925"'`).all()));
    } catch (e) { console.log('  match ERR:', e.message); }
  } catch (e) {
    console.log(`\n== ${titulo}\n  ERROR: ${e.message}`);
  }
}

const BASE = `CREATE VIRTUAL TABLE rag_document_chunk_fts USING fts5(
  texto_lexico,
  %2%,
  content='rag_document_chunk',
  content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
)`;

probar('A) titulo UNINDEXED (como estaba)', BASE.replace('%2%', 'titulo_lexico UNINDEXED'));
probar('B) titulo indexada normal', BASE.replace('%2%', 'titulo_lexico'));

// C) Dos columnas indexadas con ponderación bm25
probar('C) texto + metadata indexados', `CREATE VIRTUAL TABLE rag_document_chunk_fts USING fts5(
  texto_lexico,
  metadata_lexico,
  content='rag_document_chunk',
  content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
)`);
