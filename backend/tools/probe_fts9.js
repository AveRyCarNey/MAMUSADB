'use strict';
// Diagnóstico de calidad de ranking/normalización: por qué "MM-9999" Matchea
// chunks que no contienen ese código.
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

// Copia temporal: la tabla FTS de diagnóstico necesita escritura.
const tmp = path.join(__dirname, '_diag_fts9.db');
for (const f of [tmp, tmp + '-wal', tmp + '-shm']) if (fs.existsSync(f)) fs.unlinkSync(f);
fs.copyFileSync(path.join(__dirname, '..', 'mamusa_guayana.db'), tmp);
const db = new DatabaseSync(tmp);

console.log('--- esquema rag_document_chunk ---');
console.log(db.prepare("SELECT sql FROM sqlite_master WHERE name='rag_document_chunk'").get().sql);
console.log('--- tablas y FKs ---');
console.log(db.prepare("SELECT name, sql FROM sqlite_master WHERE type='table' ORDER BY name").all().map((t) => t.name).join(', '));

const FTS = 'diag_fts';
db.exec(`CREATE VIRTUAL TABLE ${FTS} USING fts5(
  contenido_texto, metadata_json,
  content='rag_document_chunk', content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
)`);
db.exec(`INSERT INTO ${FTS}(${FTS}) VALUES('rebuild')`);

function mostrar(q) {
  let rows;
  try {
    rows = db.prepare(`SELECT rowid, bm25(${FTS}, 1.0, 0.15) AS r FROM ${FTS} WHERE ${FTS} MATCH ? ORDER BY r LIMIT 8`).all(q);
  } catch (e) {
    console.log(`match ${JSON.stringify(q)} -> ERROR ${e.message}`);
    return;
  }
  console.log(`\nmatch ${JSON.stringify(q)} -> ${JSON.stringify(rows)}`);
  for (const row of rows) {
    const fila = db.prepare('SELECT contenido_texto, metadata_json FROM rag_document_chunk WHERE id = ?').get(row.rowid);
    const texto = fila.contenido_texto || '';
    const meta = fila.metadata_json || '';
    for (const term of ['mm', '9999', 'mm-9999']) {
      const re = new RegExp(term, 'gi');
      const hitsTexto = (texto.match(re) || []).length;
      const hitsMeta = (meta.match(re) || []).length;
      console.log(`   chunk ${row.rowid}: "${term}" texto=${hitsTexto} metadata=${hitsMeta}`);
    }
  }
}

mostrar('mm');
mostrar('9999');
mostrar('"mm 9999"');
mostrar('mm AND 9999');
mostrar('MM-9999');
mostrar('espirometal*');
mostrar('"espirometalica"');

console.log('\n--- ejemplo de chunk que matchea 9999 ---');
const ej = db.prepare(`SELECT rowid FROM ${FTS} WHERE ${FTS} MATCH '9999' LIMIT 3`).all();
for (const e of ej) {
  const fila = db.prepare('SELECT contenido_texto, metadata_json FROM rag_document_chunk WHERE id = ?').get(e.rowid);
  const idx = (fila.contenido_texto || '').toLowerCase().indexOf('9999');
  console.log(`chunk ${e.rowid}: ...${(fila.contenido_texto || '').slice(Math.max(0, idx - 80), idx + 40)}...`);
}
db.close();
for (const f of [tmp, tmp + '-wal', tmp + '-shm']) if (fs.existsSync(f)) fs.unlinkSync(f);
