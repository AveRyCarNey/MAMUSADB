'use strict';
// Diagnóstico temporal del vocabulario real (solo lectura).
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const db = new DatabaseSync(path.resolve(__dirname, '..', 'mamusa_guayana.db'), {
  readOnly: true,
});
const out = {};
const C = 'rag_document_chunk';
out.chunks = db.prepare(`SELECT COUNT(*) c FROM ${C}`).get().c;
out.terms = db
  .prepare(
    `SELECT DISTINCT term FROM rag_document_chunk_fts_idx
      WHERE term LIKE 'espirom%' OR term LIKE 'volumen%' OR term LIKE 'ferro%'
         OR term LIKE 'guayana%' OR term LIKE 'mm%' OR term LIKE '5925%'
      ORDER BY term LIMIT 200`
  )
  .all()
  .map((r) => r.term);
out.like = db
  .prepare(
    `SELECT
       SUM(CASE WHEN contenido_texto LIKE '%espiromet%' THEN 1 ELSE 0 END) AS espiromet_ascii,
       SUM(CASE WHEN contenido_texto LIKE '%spiromet%' THEN 1 ELSE 0 END) AS spiromet,
       SUM(CASE WHEN contenido_texto LIKE '%volumen%' THEN 1 ELSE 0 END) AS volumen,
       SUM(CASE WHEN contenido_texto LIKE '%guayana%' THEN 1 ELSE 0 END) AS guayana,
       SUM(CASE WHEN contenido_texto LIKE '%5925%' THEN 1 ELSE 0 END) AS c5925,
       SUM(CASE WHEN contenido_texto IS NULL THEN 1 ELSE 0 END) AS null_content,
       SUM(CASE WHEN length(contenido_texto)=0 THEN 1 ELSE 0 END) AS empty_content
     FROM ${C}`
  )
  .get();
out.samples = db
  .prepare(
    `SELECT id, substr(contenido_texto, max(1, instr(lower(contenido_texto),'spiromet')-120), 300) AS trozo
       FROM ${C} WHERE lower(contenido_texto) LIKE '%spiromet%' LIMIT 4`
  )
  .all();
fs.writeFileSync(path.join(__dirname, 'diag_vocab.json'), JSON.stringify(out, null, 2), 'utf8');
db.close();
console.log('ok');
