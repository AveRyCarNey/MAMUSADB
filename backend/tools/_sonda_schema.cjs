'use strict';
// Sonda temporal: triggers FTS, estado OCR, chunks por documento.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(path.resolve(__dirname, '..', 'mamusa_guayana.db'));

console.log('=== TRIGGERS ===');
for (const r of db.prepare("SELECT name, tbl_name, sql FROM sqlite_master WHERE type='trigger'").all()) {
  console.log(`- ${r.name} sobre ${r.tbl_name}\n${r.sql}\n`);
}

console.log('=== TABLAS ===');
for (const r of db.prepare("SELECT name, type FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_fts%' ORDER BY name").all()) {
  const n = db.prepare(`SELECT COUNT(*) c FROM "${r.name}"`).get().c;
  console.log(`${r.type} ${r.name} :: ${n} filas`);
}

console.log('\n=== documento_pedido ( esquema + filas ) ===');
try {
  console.log(db.prepare('PRAGMA table_info(documento_pedido)').all().map((c) => c.name).join(', '));
  for (const r of db.prepare('SELECT * FROM documento_pedido').all()) console.log(JSON.stringify(r));
} catch (e) { console.log('sin tabla:', e.message); }

console.log('\n=== ocr_registro ===');
try {
  console.log(db.prepare('PRAGMA table_info(ocr_registro)').all().map((c) => c.name).join(', '));
  for (const r of db.prepare('SELECT * FROM ocr_registro').all()) console.log(JSON.stringify(r));
} catch (e) { console.log('sin tabla:', e.message); }

console.log('\n=== chunks por documento (documento_pedido_id) ===');
for (const r of db.prepare('SELECT documento_pedido_id, COUNT(*) filas, MIN(indice_chunk) min_i, MAX(indice_chunk) max_i, SUM(CASE WHEN metadata_json IS NULL OR metadata_json = \'\' THEN 1 ELSE 0 END) sin_meta, SUM(CASE WHEN embedding_vector IS NULL THEN 1 ELSE 0 END) sin_emb FROM rag_document_chunk GROUP BY documento_pedido_id ORDER BY documento_pedido_id').all()) {
  console.log(JSON.stringify(r));
}

console.log('\n=== muestra metadata_json (chunks 23,24,25,26) ===');
for (const r of db.prepare('SELECT id, indice_chunk, metadata_json FROM rag_document_chunk WHERE id IN (23,24,25,26)').all()) {
  console.log(`id=${r.id} idx=${r.indice_chunk} meta=${r.metadata_json}`);
}

console.log('\n=== chunk 34 (donde vive 5925) : 400 chars ===');
console.log((db.prepare('SELECT contenido_texto FROM rag_document_chunk WHERE id=34').get().contenido_texto || '').slice(0, 400));

console.log('\n=== chunks 24 y 25: 400 chars ===');
for (const id of [24, 25]) {
  console.log(`--- id=${id} ---\n${(db.prepare('SELECT contenido_texto FROM rag_document_chunk WHERE id=?').get(id).contenido_texto || '').slice(0, 400)}`);
}
db.close();
