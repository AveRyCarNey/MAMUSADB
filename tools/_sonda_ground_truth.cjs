'use strict';
// Sonda de ground truth: ¿está realmente el texto en rag_document_chunk?
// Compara LIKE sobre la tabla base contra MATCH sobre el índice FTS5.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const ORIGEN = path.join(__dirname, '..', 'backend', 'mamusa_guayana.db');
const COPIA = path.join(__dirname, '_q_groundtruth.db');
for (const f of [COPIA, COPIA + '-wal', COPIA + '-shm']) if (fs.existsSync(f)) fs.unlinkSync(f);
fs.copyFileSync(ORIGEN, COPIA);

const db = new DatabaseSync(COPIA);
db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS vocab USING fts5vocab('rag_document_chunk_fts', 'col')`);

const TERMINOS = [
  'espirometalica',
  'espirometalic',
  'junta',
  'directiva',
  '2018',
  '2016',
  'mm',
  '5925',
  '18587',
  '12337',
  '8693',
  '32',
  'pulgadas',
  'cliente',
  'carbonorca',
  'ferrominera',
  'sidor',
  'bauxilum',
  'orinoco',
  'pendiente',
  'despachar',
];

console.log('=== GROUND TRUTH: LIKE en la tabla base ===');
console.log('termino            LIKE_contenido  LIKE_metadata  vocabFTS');
for (const t of TERMINOS) {
  const c = db
    .prepare(`SELECT COUNT(*) c FROM rag_document_chunk WHERE LOWER(contenido_texto) LIKE ?`)
    .get(`%${t}%`).c;
  const m = db
    .prepare(`SELECT COUNT(*) c FROM rag_document_chunk WHERE LOWER(IFNULL(metadata_json,'')) LIKE ?`)
    .get(`%${t}%`).c;
  const v = db.prepare(`SELECT COUNT(*) c FROM vocab WHERE term = ?`).get(t).c;
  console.log(
    t.padEnd(18),
    String(c).padStart(14),
    String(m).padStart(14),
    String(v).padStart(9)
  );
}

console.log('\n=== MUESTRA DE CHUNKS (qué hay realmente indexado) ===');
for (const r of db
  .prepare(
    `SELECT id, tomo_id,LENGTH(contenido_texto) len, substr(contenido_texto,1,110) s
       FROM rag_document_chunk ORDER BY id LIMIT 36`
  )
  .all()) {
  console.log(`#${String(r.id).padStart(2)} tomo=${r.tomo_id} len=${String(r.len).padStart(5)} ${r.s.replace(/\s+/g, ' ')}`);
}

console.log('\n=== TOP 40 TERMINOS MAS FRECUENTES ===');
console.log(
  db
    .prepare(`SELECT term, phrase_count, doc_count FROM vocab ORDER BY doc_count DESC, term LIMIT 40`)
    .all()
    .map((r) => `${r.term}(${r.doc_count})`)
    .join('  ')
);

db.close();
console.log('\ncopia:', COPIA);
