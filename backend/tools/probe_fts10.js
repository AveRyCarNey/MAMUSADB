'use strict';
// Inventario de códigos reales buscables + qué pasa cuando el MATCH se arma con
// el texto crudo del usuario (sin escapar) — que es lo que hacen hoy los callers.
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const tmp = path.join(__dirname, '_diag_fts10.db');
for (const f of [tmp, tmp + '-wal', tmp + '-shm']) if (fs.existsSync(f)) fs.unlinkSync(f);
fs.copyFileSync(path.join(__dirname, '..', 'mamusa_guayana.db'), tmp);
const db = new DatabaseSync(tmp);

console.log('--- codigos reales ---');
for (const t of ['tomo', 'pedido', 'documento_pedido', 'cliente', 'sucursal']) {
  const cols = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  const codCol = cols.find((c) => /codigo|numero|solicitud|nombre/.test(c)) || cols[0];
  const vals = db.prepare(`SELECT ${codCol} v FROM ${t} LIMIT 5`).all().map((r) => r.v);
  console.log(`${t}.${codCol}:`, JSON.stringify(vals));
}

console.log('--- codigos tipo MM-#### dentro de contenido_texto ---');
const hits = db
  .prepare("SELECT id, substr(contenido_texto, MAX(1, instr(contenido_texto,'MM-')-40), 90) fragmento FROM rag_document_chunk WHERE contenido_texto LIKE '%MM-%' LIMIT 6")
  .all();
for (const h of hits) console.log(`chunk ${h.id}: ${JSON.stringify(h.fragmento)}`);

console.log('--- MATCH crudo (sin escapar), como lo usan hoy los callers ---');
db.exec(`CREATE VIRTUAL TABLE fts10 USING fts5(
  contenido_texto, metadata_json,
  content='rag_document_chunk', content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
)`);
db.exec(`INSERT INTO fts10(fts10) VALUES('rebuild')`);

const consultas = [
  'MM-9999',
  'MM-5925',
  '12/03/2024',
  '32 pulgadas',
  'espirometría',
  'F-110067',
  '50732672265',
  'Dakota 2018',
  'audífonos',
  'L 3.00',
];
for (const q of consultas) {
  let crudo, escapado;
  try {
    crudo = db.prepare('SELECT COUNT(*) c FROM fts10 WHERE fts10 MATCH ?').get(q).c;
  } catch (e) {
    crudo = `ERROR: ${e.message}`;
  }
  const norm = String(q)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const terminos = norm.split(/\s+/).filter(Boolean).map((t) => `"${t}"*`);
  const match = terminos.join(' OR ');
  try {
    escapado = db.prepare('SELECT COUNT(*) c FROM fts10 WHERE fts10 MATCH ?').get(match).c;
  } catch (e) {
    escapado = `ERROR: ${e.message}`;
  }
  console.log(`consulta=${JSON.stringify(q)}  crudo=${crudo}  normalizado(${JSON.stringify(match)})=${escapado}`);
}

db.close();
for (const f of [tmp, tmp + '-wal', tmp + '-shm']) if (fs.existsSync(f)) fs.unlinkSync(f);
