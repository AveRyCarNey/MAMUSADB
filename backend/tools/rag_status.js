'use strict';
/**
 * Métricas de la base RAG.
 *   node tools/rag_status.js
 */
const db = require('../database');

const c = (sql, ...args) => db.prepare(sql).get(...args);

console.log('--- volumen ---');
console.log('chunks            :', c('SELECT COUNT(*) v FROM rag_document_chunk').v);
console.log('con vector        :', c(`SELECT COUNT(*) v FROM rag_document_chunk
                                      WHERE embedding_vector IS NOT NULL AND embedding_vector <> ''`).v);
console.log('sin vector        :', c(`SELECT COUNT(*) v FROM rag_document_chunk
                                      WHERE embedding_vector IS NULL OR embedding_vector = ''`).v);
console.log('caracteres totales:', c(`SELECT COALESCE(SUM(LENGTH(contenido_texto)),0) v FROM rag_document_chunk`).v);
console.log('chars promedio    :', c(`SELECT COALESCE(AVG(LENGTH(contenido_texto)),0) v FROM rag_document_chunk`).v);
console.log('chars max         :', c(`SELECT COALESCE(MAX(LENGTH(contenido_texto)),0) v FROM rag_document_chunk`).v);
console.log('chunks > 8000 chars:', c(`SELECT COUNT(*) v FROM rag_document_chunk WHERE LENGTH(contenido_texto) > 8000`).v);

console.log('\n--- por tomo ---');
for (const fila of db.prepare(`
  SELECT t.id, t.codigo AS tomo, t.titulo, COUNT(rc.id) AS chunks
    FROM rag_tomo t
    LEFT JOIN rag_document_chunk rc ON rc.tomo_id = t.id
   GROUP BY t.id, t.codigo, t.titulo
   ORDER BY t.codigo
`).all()) {
  console.log(`  ${String(fila.tomo).padEnd(10)} ${String(fila.chunks).padStart(6)}  ${fila.titulo}`);
}

console.log('\n--- FTS5 disponible en este runtime? ---');
try {
  db.exec('CREATE VIRTUAL TABLE IF NOT EXISTS _sonda_fts5 USING fts5(x)');
  db.exec('DROP TABLE IF EXISTS _sonda_fts5');
  console.log('  SÍ: fts5 funciona');
} catch (err) {
  console.log('  NO:', err.message);
}

console.log('\n--- tablas existentes ---');
for (const fila of db.prepare(`SELECT name, type FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name`).all()) {
  console.log(`  ${fila.type.padEnd(6)} ${fila.name}`);
}
