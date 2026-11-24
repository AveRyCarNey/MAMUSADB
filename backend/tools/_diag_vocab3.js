'use strict';
// Diagnóstico temporal: copia temporal + ftsvocab para ver el vocabulario real.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const original = path.resolve(__dirname, '..', 'mamusa_guayana.db');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mamusa-vocab-'));
const copia = path.join(dir, 'copia.db');
fs.copyFileSync(original, copia);

const db = new DatabaseSync(copia);
db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS vocab_tmp USING fts5vocab(rag_document_chunk_fts, 'row')`);
const out = {};
out.total_terminos = db.prepare('SELECT COUNT(*) c FROM vocab_tmp').get().c;
out.por_columna = db.prepare('SELECT col, COUNT(*) c, SUM(n) apariciones FROM vocab_tmp GROUP BY col').all();
out.muestra = db.prepare('SELECT col, term, n FROM vocab_tmp ORDER BY n DESC LIMIT 25').all();
out.raices = {};
for (const r of ['espirom', 'forzado', 'capacidad', 'vital', 'guayan', 'ferro', '5925', 'mm', 'empaquetadura', 'lote', 'orden']) {
  out.raices[r] = db.prepare('SELECT col, term, n FROM vocab_tmp WHERE term LIKE ? ORDER BY n DESC LIMIT 12').all(`${r}%`);
}
db.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(JSON.stringify(out, null, 2));
