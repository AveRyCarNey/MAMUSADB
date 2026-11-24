'use strict';
// Comparación de costo: FTS5 (node:sqlite) vs escaneo JS sobre todos los chunks.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const {
  asegurarIndicesLexicos,
  buscarLexico,
} = require('../services/busquedaLexica.js');

const original = path.join(__dirname, '..', 'mamusa_guayana.db');
const copia = path.join(os.tmpdir(), `bench_lex_${Date.now()}.db`);
fs.copyFileSync(original, copia);
const db = new DatabaseSync(copia);

function normalizarTexto(v) {
  return String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

const consultas = [
  'espirometalica',
  'MM-5925',
  'junta espirometálica 32 pulgadas',
  'tanque 4',
  'CONSULTAQUENOEXISTE',
];

asegurarIndicesLexicos(db, { silencioso: true });

const filas = db.prepare(`
  SELECT rc.id, rc.contenido_texto
  FROM rag_document_chunk rc JOIN tomo t ON rc.tomo_id = t.id
`).all();
console.log(`chunks disponibles para escaneo JS: ${filas.length}`);

function escaneoJS(consulta) {
  const terminos = normalizarTexto(consulta).split(/[^a-z0-9]+/).filter(t => t.length > 2);
  const out = [];
  for (const c of filas) {
    const text = normalizarTexto(c.contenido_texto);
    let lexico = 0;
    for (const t of terminos) if (text.includes(t)) lexico += 3;
    if (lexico > 0) out.push({ id: c.id, lexico });
  }
  return out.sort((a, b) => b.lexico - a.lexico).slice(0, 5);
}

function medir(fn, iters = 60) {
  for (let i = 0; i < 5; i++) fn(); // calentamiento
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < iters; i++) fn();
  const t1 = process.hrtime.bigint();
  return Number(t1 - t0) / iters / 1e6; // ms
}

console.log('\nconsulta                        | FTS5 ms | escaneo JS ms | speedup');
for (const q of consultas) {
  const tFts = medir(() => buscarLexico(db, q, { limite: 5 }));
  const tJs = medir(() => escaneoJS(q));
  console.log(
    `${q.padEnd(32)} | ${tFts.toFixed(4).padStart(7)} | ${tJs.toFixed(4).padStart(13)} | ${(tJs / tFts).toFixed(0)}x`
  );
}

db.close();
fs.rmSync(copia, { force: true });
