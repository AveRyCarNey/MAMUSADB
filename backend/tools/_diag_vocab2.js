'use strict';
// Diagnóstico temporal (SOLO LECTURA) del vocabulario real de la base raíz.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');

const db = new DatabaseSync(path.resolve(__dirname, '..', 'mamusa_guayana.db'), {
  readOnly: true,
});
const C = 'rag_document_chunk';
const F = 'rag_document_chunk_fts';

const out = {};
out.chunks = db.prepare(`SELECT COUNT(*) c FROM ${C}`).get().c;
out.fts_def = db
  .prepare("SELECT sql FROM sqlite_master WHERE name=?")
  .get(F)
  ?.sql;

const raices = [
  'espirom',
  'espirado',
  'forzado',
  'volumen',
  'capacidad',
  'ferro',
  'guayan',
  'mm',
  '5925',
  'esf',
  'fenotipo',
];
out.terminos = {};
for (const r of raices) {
  out.terminos[r] = db
    .prepare(
      `SELECT DISTINCT term FROM ${F}_idx WHERE term LIKE ? ORDER BY term LIMIT 30`
    )
    .all(`${r}%`)
    .map((x) => x.term);
}

out.comparaciones = db
  .prepare(
    `SELECT
       SUM(CASE WHEN contenido_texto LIKE '%espiromet%' THEN 1 ELSE 0 END) AS like_espiromet,
       SUM(CASE WHEN contenido_texto LIKE '%spiromet%'  THEN 1 ELSE 0 END) AS like_spiromet,
       SUM(CASE WHEN contenido_texto LIKE '%Volumen%'   THEN 1 ELSE 0 END) AS like_Volumen,
       SUM(CASE WHEN contenido_texto LIKE '%volumen%'   THEN 1 ELSE 0 END) AS like_volumen_lower,
       SUM(CASE WHEN contenido_texto LIKE '%5925%'      THEN 1 ELSE 0 END) AS like_5925,
       SUM(CASE WHEN contenido_texto IS NULL THEN 1 ELSE 0 END) AS null_content,
       SUM(CASE WHEN length(contenido_texto)=0 THEN 1 ELSE 0 END) AS empty_content
     FROM ${C}`
  )
  .get();

out.fila_24_25 = db
  .prepare(`SELECT id, indice_chunk, tomo_id, substr(contenido_texto,1,240) trozo FROM ${C} WHERE id IN (24,25)`)
  .all();

out.donde_5925 = db
  .prepare(
    `SELECT id,
            (contenido_texto LIKE '%5925%') AS en_contenido,
            (metadata_json LIKE '%5925%')   AS en_metadata,
            substr(contenido_texto, max(1, instr(contenido_texto,'5925')-80), 160) trozo
       FROM ${C} WHERE contenido_texto LIKE '%5925%' OR metadata_json LIKE '%5925%' LIMIT 20`
  )
  .all();

console.log(JSON.stringify(out, null, 2));
db.close();
