'use strict';
// Sonda de estado actual del índice léxico (solo lectura).
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');

const db = new DatabaseSync(path.join(__dirname, '..', 'backend', 'mamusa_guayana.db'), { readOnly: true });

for (const t of ['rag_document_chunk', 'rag_document_chunk_fts', 'rag_document_chunk_fts_docsize', 'rag_document_chunk_fts_idx', 'rag_document_chunk_fts_data', 'rag_document_chunk_fts_config']) {
  try {
    console.log(t, '=', db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c);
  } catch (e) {
    console.log(t, '= ERR', e.message);
  }
}

console.log(
  'triggers:',
  db
    .prepare("SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name")
    .all()
    .map((r) => r.name)
    .join(', ')
);

console.log(
  'chunk ids:',
  db.prepare('SELECT id FROM rag_document_chunk ORDER BY id').all().map((r) => r.id).join(',')
);

try {
  console.log(
    'docsize ids:',
    db.prepare('SELECT id FROM rag_document_chunk_fts_docsize ORDER BY id').all().map((r) => r.id).join(',')
  );
} catch (e) {
  console.log('docsize ids: ERR', e.message);
}

console.log(
  'vocab términos:',
  db.prepare('SELECT COUNT(*) c FROM rag_document_chunk_fts_vocab').get().c
);

console.log(
  'definición FTS:',
  String(db.prepare("SELECT sql FROM sqlite_master WHERE name='rag_document_chunk_fts'").get()?.sql ?? '')
);

db.close();
