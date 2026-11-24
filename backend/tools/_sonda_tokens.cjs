'use strict';
// Sonda: qué tokens reales contiene el índice para términos de prueba.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const svc = require('../services/busquedaLexica.js');

const REAL = path.resolve(__dirname, '..', 'mamusa_guayana.db');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sonda-tokens-'));
const copia = path.join(tmp, 'copia.db');
fs.copyFileSync(REAL, copia);
for (const ext of ['-wal', '-shm']) if (fs.existsSync(REAL + ext)) fs.copyFileSync(REAL + ext, copia + ext);

const db = new DatabaseSync(copia);
svc.asegurarIndicesLexicos(db, { silencioso: true });

const prefijos = ['espiro', 'espirom', 'espirome', 'espiromet', 'espirometr', 'espirometri', 'espirometrh', 'espirometric', 'espirometrhica', 'volumen', 'oxigeno', 'oxigenoter', 'oximetric', 'espirometrica', 'espirometrico'];
for (const p of prefijos) {
  const n = db.prepare(`SELECT count(*) c FROM ${svc.FTS_TABLE} WHERE ${svc.FTS_TABLE} MATCH ?`).get(`"${p}"*`).c;
  const n2 = db.prepare(`SELECT count(*) c FROM ${svc.FTS_TABLE} WHERE ${svc.FTS_TABLE} MATCH ?`).get(`"${p}"`).c;
  console.log(`${p.padEnd(16)} prefijo=${n} exacto=${n2}`);
}

// Volcado de tokens: recorte del texto donde aparece "espirom" en la tabla base.
console.log('\n--- contexto textual en rag_document_chunk');
const rows = db.prepare(`SELECT id, contenido_texto AS t, metadata_json AS m FROM ${svc.CHUNKS_TABLE}`).all();
for (const r of rows) {
  const texto = `${r.t ?? ''} ${r.m ?? ''}`;
  const bajo = texto.toLowerCase();
  let i = -1;
  while ((i = bajo.indexOf('espirom', i + 1)) >= 0) {
    console.log(`id=${r.id} ...${texto.slice(Math.max(0, i - 30), i + 40).replace(/\s+/g, ' ')}...`);
  }
}

console.log('\n--- tokens del índice (f_ts5 tokenización vía fts5vocab)');
db.exec(`CREATE VIRTUAL TABLE temp.vocab USING fts5vocab('${svc.FTS_TABLE}', 'row')`);
try {
  const toks = db.prepare("SELECT * FROM temp.vocab WHERE term LIKE 'espirom%' OR term LIKE 'ox%' OR term LIKE 'volum%' ORDER BY term LIMIT 60").all();
  for (const t of toks) console.log('   ', JSON.stringify(t));
} catch (e) {
  console.log('   fts5vocab no disponible:', e.message);
}

db.close();
fs.rmSync(tmp, { recursive: true, force: true });
