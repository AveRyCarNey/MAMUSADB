'use strict';
// 1) integrity-check del indice external-content real  2) estructura de metadata_json
// 3) por que "espirometria"* no matchea aunque LIKE encuentra 281 chunks
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const tmp = path.join(__dirname, '_diag_fts11.db');
for (const f of [tmp, tmp + '-wal', tmp + '-shm']) if (fs.existsSync(f)) fs.unlinkSync(f);
fs.copyFileSync(path.join(__dirname, '..', 'mamusa_guayana.db'), tmp);
const db = new DatabaseSync(tmp);

console.log('--- integrity-check del indice real ---');
try {
  db.exec(`INSERT INTO rag_document_chunk_fts(rag_document_chunk_fts) VALUES('integrity-check')`);
  console.log('integrity-check: OK');
} catch (e) {
  console.log('integrity-check FALLO:', e.message);
}

console.log('\n--- metadata_json: muestra ---');
const muestra = db.prepare(`SELECT id, metadata_json FROM rag_document_chunk LIMIT 3`).all();
for (const m of muestra) console.log(`chunk ${m.id}: ${String(m.metadata_json).slice(0, 400)}`);

console.log('\n--- chunks con ESPIROMETRÍA (LIKE insensible) ---');
const esp = db
  .prepare(
    `SELECT id,
            contenido_texto LIKE '%espirometr%' AS en_contenido,
            metadata_json  LIKE '%espirometr%' AS en_metadata,
            substr(contenido_texto, MAX(1, instr(upper(contenido_texto),'ESPIROMETR')-10), 60) frag
     FROM rag_document_chunk WHERE upper(contenido_texto) LIKE '%ESPIROMETR%' LIMIT 5`
  )
  .all();
for (const e of esp) console.log(`chunk ${e.id} en_contenido=${e.en_contenido} en_metadata=${e.en_metadata} frag=${JSON.stringify(e.frag)}`);

console.log('\n--- MATCH por columna ---');
for (const q of ['contenido_texto : "espirometria"*', 'metadata_json : "espirometria"*', '"espirometria"*', 'contenido_texto : "espirometalica"*', '"troquelada"*']) {
  try {
    console.log(`${q}  =>`, db.prepare('SELECT COUNT(*) c FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?').get(q).c);
  } catch (e) {
    console.log(`${q}  => ERROR: ${e.message}`);
  }
}

console.log('\n--- fila real que coincide con "troquelada" y su tokenizacion ---');
const t = db.prepare(`SELECT id, contenido_texto FROM rag_document_chunk WHERE contenido_texto LIKE '%troquelada%' LIMIT 1`).get();
console.log('contenido:', JSON.stringify((t?.contenido_texto || '').slice(0, 200)));
console.log('metadata :', JSON.stringify(String(t?.metadata_json || '').slice(0, 300)));

console.log('\n--- conteo total y chunks con embedding ---');
console.log(db.prepare(`SELECT COUNT(*) total FROM rag_document_chunk`).get());

db.close();
for (const f of [tmp, tmp + '-wal', tmp + '-shm']) if (fs.existsSync(f)) fs.unlinkSync(f);
