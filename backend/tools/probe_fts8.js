'use strict';
// Opción B: FTS5 de CONTENIDO EXTERNO, con columnas que coinciden con las reales
// (contenido_texto, metadata_json). Sin función SQL: el tokenizer unicode61
// remove_diacritics=2 ya quita acentos y mayúsculas, y separa en no-alfanumérico.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const orig = path.join(__dirname, '..', 'mamusa_guayana.db');
const tmp = path.join(__dirname, '_probe8.db');
for (const f of [tmp, tmp + '-wal', tmp + '-shm']) if (fs.existsSync(f)) fs.unlinkSync(f);
fs.copyFileSync(orig, tmp);
const db = new DatabaseSync(tmp);

console.log('metadata_json muestra:');
for (const r of db.prepare('SELECT id, metadata_json FROM rag_document_chunk LIMIT 4').all())
  console.log('  #' + r.id, String(r.metadata_json ?? '').slice(0, 220));

db.exec(`
  CREATE VIRTUAL TABLE rag_chunk_fts8 USING fts5(
    contenido_texto,
    metadata_json,
    content='rag_document_chunk',
    content_rowid='id',
    tokenize='unicode61 remove_diacritics 2'
  );

  CREATE TRIGGER fts8_ai AFTER INSERT ON rag_document_chunk BEGIN
    INSERT INTO rag_chunk_fts8(rowid, contenido_texto, metadata_json)
    VALUES (new.id, new.contenido_texto, new.metadata_json);
  END;
  CREATE TRIGGER fts8_ad AFTER DELETE ON rag_document_chunk BEGIN
    INSERT INTO rag_chunk_fts8(rag_chunk_fts8, rowid, contenido_texto, metadata_json)
    VALUES ('delete', old.id, old.contenido_texto, old.metadata_json);
  END;
  CREATE TRIGGER fts8_au AFTER UPDATE OF contenido_texto, metadata_json ON rag_document_chunk BEGIN
    INSERT INTO rag_chunk_fts8(rag_chunk_fts8, rowid, contenido_texto, metadata_json)
    VALUES ('delete', old.id, old.contenido_texto, old.metadata_json);
    INSERT INTO rag_chunk_fts8(rowid, contenido_texto, metadata_json)
    VALUES (new.id, new.contenido_texto, new.metadata_json);
  END;
`);
db.exec(`INSERT INTO rag_chunk_fts8(rag_chunk_fts8) VALUES('rebuild')`);
console.log('\nfilas FTS (COUNT con contenido externo):', db.prepare('SELECT COUNT(*) c FROM rag_chunk_fts8').get().c);
console.log('rebuild + integrity-check ok');
db.exec(`INSERT INTO rag_chunk_fts8(rag_chunk_fts8) VALUES('integrity-check')`);

function buscar(match, limite = 5) {
  const sql = `SELECT rowid,
      bm25(rag_chunk_fts8, 1.0, 0.25) AS crude,
      snippet(rag_chunk_fts8, 0, '[', ']', ' … ', 90) AS snip
    FROM rag_chunk_fts8 WHERE rag_chunk_fts8 MATCH ? ORDER BY crude ASC LIMIT ?`;
  try {
    return db.prepare(sql).all(match, limite);
  } catch (e) {
    return [{ error: e.message }];
  }
}

const casos = [
  'espirometali*',
  '"espirometalica"',
  '"espirometali"* AND "32"',
  '"mm" AND "5925"',
  '5925',
  '"mm 5925"',
  '"bauxilum"',
  '"32" AND "pulgadas"',
  '"8467 90 00"',
  '"metal mesh" OR metalmesh*',
  'cliente',
  'pagina',
];
for (const c of casos) {
  const r = buscar(c);
  console.log('\nMATCH', JSON.stringify(c), '->', r.length, 'hits');
  for (const h of r) console.log('  ', h.error ?? `#${h.rowid} bm25=${h.crude.toFixed(2)} ${h.snip}`.slice(0, 180));
}

console.log('\n--- solo columna contenido_texto (evita ruido de claves JSON) ---');
for (const c of ['cliente', 'contenido_texto:cliente', 'metadata_json:metalmesh*']) {
  const r = buscar(c);
  console.log(JSON.stringify(c), '->', r.length, r.map((h) => h.rowid ?? h.error).slice(0, 5));
}

console.log('\n--- sincronización ---');
const count = () => db.prepare('SELECT COUNT(*) c FROM rag_chunk_fts8').get().c;
const ids = (t) => buscar(t, 50).map((h) => h.rowid ?? h.error);
const base = db.prepare('SELECT tomo_id FROM rag_document_chunk ORDER BY id DESC LIMIT 1').get();
const ins = db
  .prepare('INSERT INTO rag_document_chunk (tomo_id, indice_chunk, contenido_texto, metadata_json) VALUES (?,?,?,?)')
  .run(base.tomo_id, 999, 'Junta espirometálica de 32 pulgadas, Metal Mesh MM-9999', JSON.stringify({ cliente: 'METALMESH PRUEBA', pagina: 99 }));
const id = Number(ins.lastInsertRowid);
console.log('insert', id, 'contenido:', ids('"32" AND "9999"'), 'metadata:', ids('metadata_json:metalmesh*'), 'filas:', count());

db.prepare('UPDATE rag_document_chunk SET contenido_texto = ? WHERE id = ?').run('Pieza VariantZ 5925 especial', id);
console.log('update -> variantZ:', ids('variantZ'), 'mm 9999:', ids('"mm" AND "9999"'), '32:', ids('32').includes(id));
db.exec(`INSERT INTO rag_chunk_fts8(rag_chunk_fts8) VALUES('integrity-check')`);
console.log('integrity-check tras update: ok');

db.prepare('DELETE FROM rag_document_chunk WHERE id = ?').run(id);
console.log('delete -> variantZ:', ids('variantZ'), 'filas:', count());

const tomo = db.prepare('SELECT id FROM tomo LIMIT 1').get();
db.exec('PRAGMA foreign_keys = ON;');
db.prepare('DELETE FROM tomo WHERE id = ?').run(tomo.id);
console.log(
  'cascade: filas FTS',
  count(),
  'filas base',
  db.prepare('SELECT COUNT(*) c FROM rag_document_chunk').get().c
);
db.exec(`INSERT INTO rag_chunk_fts8(rag_chunk_fts8) VALUES('integrity-check')`);
console.log('integrity-check final: ok');

db.close();
for (const f of [tmp, tmp + '-wal', tmp + '-shm']) if (fs.existsSync(f)) fs.unlinkSync(f);
