'use strict';
// probe_terms.js — diagnóstico read-only: qué términos reales contiene el corpus
// y cómo los ve FTS5. Uso: node tools/probe_terms.js [substr...]
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BACKEND = path.resolve(__dirname, '..');
const ORIG = path.join(BACKEND, 'mamusa_guayana.db');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mamusa-probe-'));
const copia = path.join(dir, 'copia.db');
fs.copyFileSync(ORIG, copia);
for (const ext of ['-wal', '-shm']) if (fs.existsSync(ORIG + ext)) fs.copyFileSync(ORIG + ext, copia + ext);

const db = new DatabaseSync(copia);
const S = require('../services/busquedaLexica.js');

const filas = db.prepare('SELECT id, contenido_texto, metadata_json FROM rag_document_chunk ORDER BY id').all();
console.log('chunks:', filas.length);

const norm = S.normalizarParaLexico;
const needle = (process.argv[2] || 'espirometr').toLowerCase();

function tokens(texto) {
  return new Set(norm(texto).split(' ').filter(Boolean));
}

const vocab = new Map(); // token -> Set(ids)
for (const f of filas) {
  for (const t of tokens(`${f.contenido_texto ?? ''} ${f.metadata_json ?? ''}`)) {
    if (!vocab.has(t)) vocab.set(t, new Set());
    vocab.get(t).add(f.id);
  }
}

const relevantes = [...vocab.keys()].filter((t) => t.includes(needle)).sort();
console.log(`\ntokens del corpus que contienen "${needle}":`);
for (const t of relevantes) console.log(`  ${t}  ->  ${[...vocab.get(t)].join(',')}`);

console.log('\ncoincidencias de subcadena (JS, no token) por columna:');
for (const f of filas) {
  const c = norm(f.contenido_texto ?? '');
  const m = norm(f.metadata_json ?? '');
  if (c.includes(needle) || m.includes(needle)) {
    const donde = `${c.includes(needle) ? 'contenido' : ''}${m.includes(needle) ? ' metadata' : ''}`.trim();
    const i = Math.max(c.indexOf(needle), 0);
    console.log(`  chunk ${f.id} (${donde}) ctx: …${(c || m).slice(Math.max(0, i - 40), i + 40)}…`);
  }
}

console.log('\nMATCH queries:');
for (const q of [needle, `${needle}ia`, 'espirometrica', 'espirometricas', 'espirometria', 'forzada', 'espirometria forzada', 'volumen', 'mm 5925']) {
  const { match } = S.construirMatch(q, { prefijo: true });
  let n = -1;
  try {
    n = S.ejecutarMatch(db, match, { limite: 50 }).length;
  } catch (e) {
    n = `ERROR ${e.message}`;
  }
  console.log(`  "${q}"  prefijo  -> ${n}`);
}

db.close();
fs.rmSync(dir, { recursive: true, force: true });
