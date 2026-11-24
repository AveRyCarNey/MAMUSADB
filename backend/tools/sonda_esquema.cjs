'use strict';
// sonda_esquema.cjs — auditoría de la FTS en la base real (solo lectura).
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(path.resolve(__dirname, '..', 'mamusa_guayana.db'), { readOnly: true });

console.log('=== objetos en sqlite_master relacionados ===');
for (const r of db
  .prepare("SELECT type, name, tbl_name FROM sqlite_master WHERE name LIKE '%fts%' OR name LIKE '%lex%' OR tbl_name='rag_document_chunk' ORDER BY type, name")
  .all()) {
  console.log(`  ${r.type.padEnd(8)} ${r.name}`);
}

console.log('\n=== triggers de rag_document_chunk ===');
const trg = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger' AND tbl_name='rag_document_chunk'").all();
if (!trg.length) console.log('  (NO HAY TRIGGERS: el índice no se mantiene al insertar)');
for (const t of trg) console.log(`  ${t.name}\n    ${t.sql}`);

console.log('\n=== definición de rag_document_chunk_fts ===');
console.log(' ', db.prepare("SELECT sql FROM sqlite_master WHERE name='rag_document_chunk_fts'").get()?.sql);

console.log('\n=== sincronización índice vs tabla de contenido ===');
console.log('  filas base          =', db.prepare('SELECT COUNT(*) c FROM rag_document_chunk').get().c);
try {
  console.log('  filas en _docsize   =', db.prepare('SELECT COUNT(*) c FROM rag_document_chunk_fts_docsize').get().c);
} catch (e) { console.log('  _docsize no accesible:', e.message); }
try {
  db.prepare(`INSERT INTO rag_document_chunk_fts(rag_document_chunk_fts) VALUES('integrity-check')`).run();
  console.log('  integrity-check     = OK');
} catch (e) {
  console.log('  integrity-check     = FALLA => índice desincronizado:', e.message);
}

console.log('\n=== vocabulario: términos de interés ===');
db.exec('DROP TABLE IF EXISTS temp._v');
db.exec("CREATE VIRTUAL TABLE temp._v USING fts5vocab('main.rag_document_chunk_fts','col')");
for (const term of ['ferrominera', 'ferromineraorinoco', 'ferro', 'minera', 'bauxilum', 'espirometalica', 'clausulas', 'ano', 'carbonorca', 'carbono']) {
  const rows = db.prepare('SELECT col, doc, cnt FROM temp._v WHERE term = ?').all(term);
  console.log(`  ${term.padEnd(20)} ${rows.length ? JSON.stringify(rows) : 'NO INDEXADO'}`);
}
console.log('\n  términos que empiezan por ferro:');
console.log('   ', JSON.stringify(db.prepare("SELECT term, col, doc FROM temp._v WHERE term LIKE 'ferro%'").all()));
console.log('\n  términos que contienen mina:');
console.log('   ', JSON.stringify(db.prepare("SELECT term, col, doc FROM temp._v WHERE term LIKE '%mina%'").all()));

console.log('\n=== ¿está FERROMINERA en el contenido de los chunks? ===');
console.log(JSON.stringify(
  db.prepare("SELECT id, substr(contenido_texto, 1, 90) fragmento FROM rag_document_chunk WHERE contenido_texto LIKE '%errominera%'").all()
));
db.close();
