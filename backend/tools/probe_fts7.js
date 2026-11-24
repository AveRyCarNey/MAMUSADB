'use strict';
// Prueba de diseño definitivo para el índice léxico:
//   FTS5 AUTOSUFICIENTE (sin content=) que guarda su propio texto normalizado.
// Se valida contra una copia de la base real.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const orig = path.join(__dirname, '..', 'mamusa_guayana.db');
const tmp = path.join(__dirname, '_probe7.db');
for (const f of [tmp, tmp + '-wal', tmp + '-shm']) if (fs.existsSync(f)) fs.unlinkSync(f);
fs.copyFileSync(orig, tmp);

const db = new DatabaseSync(tmp);

function norm(v) {
  return String(v ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

db.function('mamusa_lex', { directOnly: false }, norm);

// Función que aplana metadata_json a texto buscable (sin claves).
db.function('mamusa_meta_lex', { directOnly: false }, (json) => {
  if (json == null) return '';
  let obj;
  try {
    obj = JSON.parse(String(json));
  } catch {
    return norm(String(json));
  }
  const out = [];
  const walk = (v) => {
    if (v == null) return;
    if (Array.isArray(v)) return v.forEach(walk);
    if (typeof v === 'object') return Object.values(v).forEach(walk);
    out.push(String(v));
  };
  walk(obj);
  return norm(out.join(' '));
});

// ---------------------------------------------------------------------------
// 1) FTS5 autosuficiente + triggers
// ---------------------------------------------------------------------------
db.exec(`
  CREATE VIRTUAL TABLE rag_chunk_fts7 USING fts5(
    texto_lexico,
    meta_lexico,
    rowid_ref UNINDEXED,
    tokenize='unicode61 remove_diacritics 2'
  );

  CREATE TRIGGER fts7_ai AFTER INSERT ON rag_document_chunk BEGIN
    INSERT INTO rag_chunk_fts7(rowid, texto_lexico, meta_lexico, rowid_ref)
    VALUES (new.id, mamusa_lex(new.contenido_texto), mamusa_meta_lex(new.metadata_json), new.id);
  END;

  CREATE TRIGGER fts7_ad AFTER DELETE ON rag_document_chunk BEGIN
    DELETE FROM rag_chunk_fts7 WHERE rowid = old.id;
  END;

  CREATE TRIGGER fts7_au AFTER UPDATE OF contenido_texto, metadata_json ON rag_document_chunk BEGIN
    UPDATE rag_chunk_fts7
       SET texto_lexico = mamusa_lex(new.contenido_texto),
           meta_lexico  = mamusa_meta_lex(new.metadata_json)
     WHERE rowid = new.id;
  END;
`);

const n = db
  .prepare(
    `INSERT INTO rag_chunk_fts7(rowid, texto_lexico, meta_lexico, rowid_ref)
     SELECT id, mamusa_lex(contenido_texto), mamusa_meta_lex(metadata_json), id
     FROM rag_document_chunk`
  )
  .run();
console.log('cargados en FTS:', n.changes);
console.log('filas FTS:', db.prepare('SELECT COUNT(*) c FROM rag_chunk_fts7').get().c);

function buscar(match, limite = 5) {
  const sql = `SELECT rowid,
    bm25(rag_chunk_fts7, 1.0, 0.3) AS crude,
    snippet(rag_chunk_fts7, 0, '[', ']', ' … ', 90) AS snip
    FROM rag_chunk_fts7 WHERE rag_chunk_fts7 MATCH ?
    ORDER BY crude ASC LIMIT ?`;
  try {
    return db.prepare(sql).all(match, limite);
  } catch (e) {
    return [{ error: e.message }];
  }
}

const casos = [
  'espirometali*',
  '"espirometali"*',
  '"espirometalica"',
  '"espirometali"* AND "32"',
  '"mm" AND "5925"',
  '5925',
  '"bauxilum"',
  '"32" OR "pulgadas"',
  '"8467 90 00"',
  '"manga filtrante"',
  '"orinoco" AND "2016"',
];
for (const c of casos) {
  const r = buscar(c);
  console.log('\nMATCH', c, '->', r.length, 'hits');
  for (const h of r) console.log('  ', h.error ?? `#${h.rowid} bm25=${h.crude.toFixed(2)} ${h.snip}`.slice(0, 170));
}

// ---------------------------------------------------------------------------
// 2) sincronización por triggers (insert / update / delete / cascade FK)
// ---------------------------------------------------------------------------
console.log('\n--- sincronización ---');
const count = () => db.prepare('SELECT COUNT(*) c FROM rag_chunk_fts7').get().c;
const match = (t) =>
  JSON.stringify(buscar(t, 50).map((h) => h.rowid ?? h.error));

const base = db.prepare('SELECT id, tomo_id FROM rag_document_chunk ORDER BY id DESC LIMIT 1').get();
const ins = db
  .prepare('INSERT INTO rag_document_chunk (tomo_id, indice_chunk, contenido_texto, metadata_json) VALUES (?,?,?,?)')
  .run(base.tomo_id, 999, 'Junta espirometálica de 32 pulgadas, metalmesh MM-9999', '{"cliente":"METALMESH PRUEBA"}');
const nuevoId = Number(ins.lastInsertRowid);
console.log('insert id', nuevoId, '-> fts MM-9999:', match('mm 9999'), '| metalmesh:', match('metalmesh'), '| filas:', count());

db.prepare('UPDATE rag_document_chunk SET contenido_texto = ? WHERE id = ?').run('Pieza Hidráulica VariantZ 5925', nuevoId);
console.log('tras update -> variantZ:', match('variantZ'), '| mm 9999:', match('mm 9999'), '| espirometali:', JSON.stringify(match('espirometali*').includes(nuevoId)));

db.prepare('DELETE FROM rag_document_chunk WHERE id = ?').run(nuevoId);
console.log('tras delete -> variantZ:', match('variantZ'), '| filas:', count());

const tomo = db.prepare('SELECT id FROM tomo LIMIT 1').get();
const antesBase = db.prepare('SELECT COUNT(*) c FROM rag_document_chunk WHERE tomo_id = ?').get(tomo.id).c;
db.exec('PRAGMA foreign_keys = ON;');
db.prepare('DELETE FROM tomo WHERE id = ?').run(tomo.id);
const despuesBase = db.prepare('SELECT COUNT(*) c FROM rag_document_chunk WHERE tomo_id = ?').get(tomo.id).c;
console.log(`cascade tomo ${tomo.id}: chunks ${antesBase} -> ${despuesBase}, filas FTS: ${count()}, filasBase: ${db.prepare('SELECT COUNT(*) c FROM rag_document_chunk').get().c}`);

db.close();
for (const f of [tmp, tmp + '-wal', tmp + '-shm']) if (fs.existsSync(f)) fs.unlinkSync(f);
