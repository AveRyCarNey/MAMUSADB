'use strict';
/**
 * Sonda temporal (no forma parte de la batería de tests).
 *   node tools/_sonda_contenido.cjs
 *
 * Sirve para ver qué hay realmente dentro de los chunks y por qué MATCH no encuentra nada.
 */
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync('mamusa_guayana.db', { readOnly: true });

console.log('journal_mode:', db.prepare('PRAGMA journal_mode').get().journal_mode);

for (const r of db.prepare(`
  SELECT id, tomo_id, pedido_id, documento_pedido_id, indice_chunk,
         LENGTH(contenido_texto) AS len,
         LENGTH(COALESCE(metadata_json, '')) AS meta_len,
         metadata_json
    FROM rag_document_chunk
   ORDER BY id
`).all()) {
  const texto = db.prepare('SELECT contenido_texto FROM rag_document_chunk WHERE id = ?').get(r.id).contenido_texto;
  console.log(
    `#${r.id} tomo=${r.tomo_id} pedido=${r.pedido_id} doc=${r.documento_pedido_id} idx=${r.indice_chunk} len=${r.len} meta=${r.meta_len}`
  );
  console.log('   meta:', String(r.metadata_json || '').slice(0, 120));
  console.log('   texto:', JSON.stringify(String(texto).slice(0, 200)));
}

console.log('\n--- tokens de ejemplo ---');
for (const r of db.prepare(`SELECT rowid, SUBSTR(contenido_texto,1,60) s FROM rag_document_chunk_fts LIMIT 5`).all()) {
  console.log(r.rowid, JSON.stringify(r.s));
}

console.log('\n--- pruebas MATCH ---');
const pruebas = ['espirometrica', 'espirometr', 'espirom*', 'volumen', 'orinoco', 'pedido', 'pedido NEAR despachar', '"pedido de"'];
for (const q of pruebas) {
  try {
    const filas = db.prepare(`SELECT rowid, bm25(rag_document_chunk_fts) b FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ? ORDER BY b LIMIT 5`).all(q);
    console.log(`MATCH ${JSON.stringify(q)} -> ${filas.length}`, filas.map((f) => `${f.rowid}(${f.b.toFixed(2)})`).join(' '));
  } catch (err) {
    console.log(`MATCH ${JSON.stringify(q)} -> ERROR ${err.message}`);
  }
}

console.log('\n--- LIKE ---');
for (const s of ['espirom', 'volumen', 'Orinoco']) {
  console.log(s, db.prepare('SELECT COUNT(*) c FROM rag_document_chunk WHERE contenido_texto LIKE ?').get(`%${s}%`).c);
}

db.close();
