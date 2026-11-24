/**
 * sonda_sintaxis_fts.cjs
 * -----------------------------------------------------------------------------
 * Copia SOLO LECTURA de mamusa_guayana.db y prueba sobre ella:
 *   1) Qué formas de MATCH son sintácticamente válidas y cuántas filas devuelven.
 *   2) Qué términos reales guarda el índice (fts5vocab) para códigos y acentos.
 *   3) Por qué el escaneo JS encuentra "5925" en chunks que FTS no recupera.
 * La base real no se toca.
 */
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const BASE_REAL = path.join(__dirname, '..', 'mamusa_guayana.db');
const COPIA = path.join(__dirname, '_copia_fts.db');

// Copia (también el -wal/-shm si existen) para poder crear fts5vocab sin escribir en la real.
for (const sufijo of ['', '-wal', '-shm']) {
  const origen = BASE_REAL + sufijo;
  if (fs.existsSync(origen)) fs.copyFileSync(origen, COPIA + sufijo);
}

const db = new DatabaseSync(COPIA, { open: true, readOnly: false });
db.exec('DROP TABLE IF EXISTS _vocab');
db.exec("CREATE VIRTUAL TABLE _vocab USING fts5vocab('rag_document_chunk_fts','col')");

const CHUNKS = 'rag_document_chunk';
const FTS = 'rag_document_chunk_fts';

function ids(match, limite = 8) {
  try {
    const filas = db
      .prepare(`SELECT rowid AS id FROM ${FTS} WHERE ${FTS} MATCH ? ORDER BY bm25(${FTS}, 1.0, 0.15) LIMIT ?`)
      .all(match, limite);
    return { ok: true, n: filas.length, ids: filas.map((f) => f.id) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

console.log('=== 1. formas de MATCH sobre la base real (copia) ===');
const FORMAS = [
  'ferrominera',
  '"ferrominera"',
  'ferrominera*',
  '"ferrominera"*',
  'contenido_texto : ferrominera*',
  'contenido_texto : "ferrominera"*',
  'metadata_json : ferrominera*',
  'contenido_texto : ferrominera* OR metadata_json : ferrominera*',
  'ferrominera OR ferrominera*',
  '"mm 5925"',
  '5925',
  '5925*',
  '"5925"*',
  '"mm"*',
  'mm*',
  'mm AND 5925',
  '"mm"* AND "5925"*',
  'espirometria',
  'espirometria*',
  'espirometalica',
  'espirometalica*',
  '"espirometalica"*',
  '"10"*',
  '10*',
  '"10_080"',
  '"10" "080"',
  '"carbon_orca"',
  'carbon AND orca',
];
for (const m of FORMAS) {
  const r = ids(m);
  console.log(`  ${r.ok ? `n=${String(r.n).padStart(2)}` : 'ERROR'}  MATCH ${m}   ${r.ok ? r.ids.join(',') : r.error}`);
}

console.log('\n=== 2. vocabulario real (fts5vocab) para términos de interés ===');
const PATRONES = ['ferrominera%', '%ferrominera%', '5925%', '%5925%', 'mm', 'mm*', 'espirometr%', '%espiromet%', 'carbon%', '10%', '%_out%', '%10_080%'];
for (const p of PATRONES) {
  const filas = db.prepare('SELECT term, doc, cnt FROM _vocab WHERE term LIKE ? ORDER BY doc DESC LIMIT 12').all(p);
  console.log(`  LIKE ${p} -> ${filas.length ? filas.map((f) => `${f.term}(doc=${f.doc},cnt=${f.cnt})`).join(' ') : 'SIN TERMINOS'}`);
}

console.log('\n=== 3. por qué JS encuentra 5925 y FTS no ===');
const con5925 = db.prepare(`SELECT id, contenido_texto, metadata_json FROM ${CHUNKS} WHERE contenido_texto LIKE ? OR metadata_json LIKE ?`).all('%5925%', '%5925%');
for (const c of con5925) {
  const texto = String(c.contenido_texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const meta = String(c.metadata_json || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const tokens = new Set((texto + ' ' + meta).match(/[a-z0-9]+/g) || []);
  const tokensCon5925 = [...tokens].filter((t) => t.includes('5925'));
  const prefijo5925 = [...tokens].filter((t) => t.startsWith('5925'));
  console.log(`  chunk ${c.id}: substring='5925' SI | tokens que contienen 5925=${JSON.stringify(tokensCon5925)} | que empiezan por 5925=${JSON.stringify(prefijo5925)}`);
  const contexto = texto.match(/.{0,40}5925.{0,40}/g) || [];
  for (const k of contexto.slice(0, 2)) console.log(`      contexto: ...${k}...`);
}

console.log('\n=== 4. forma robusta candidata: prefijo por columna ===');
const CANDIDATAS = [
  'contenido_texto : "ferrominera"* OR metadata_json : "ferrominera"*',
  'contenido_texto : (ferrominera*) OR metadata_json : (ferrominera*)',
  'contenido_texto : "espirometalica"* OR metadata_json : "espirometalica"*',
  'contenido_texto : ("mm" OR "mm"*) OR metadata_json : ("mm" OR "mm"*)',
];
for (const m of CANDIDATAS) {
  const r = ids(m);
  console.log(`  ${r.ok ? `n=${String(r.n).padStart(2)}` : 'ERROR'}  MATCH ${m}   ${r.ok ? r.ids.join(',') : r.error}`);
}

db.close();
for (const sufijo of ['', '-wal', '-shm']) {
  const copia = COPIA + sufijo;
  if (fs.existsSync(copia)) fs.unlinkSync(copia);
}
console.log('\n(copia eliminada, base real intacta)');
