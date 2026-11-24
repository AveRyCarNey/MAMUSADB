// Sondeo temporal del corpus real (para fijar expectativas del test de búsqueda léxica).
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const dbPath = path.resolve(__dirname, '..', 'mamusa_guayana.db');
const db = new DatabaseSync(dbPath, { readOnly: true });

const terminos = [
  'sidor',
  'bauxilum',
  'orinoco',
  'ferroatlantica',
  'ferroven',
  'venalum',
  'camscanner',
  '4500195572',
  '12337',
  '2014',
  '2018',
  'fibranova',
  'cliente',
  'vendedor',
];

console.log('presencia por chunk (LIKE insensible):');
const chunks = db.prepare('SELECT id, length(contenido_texto) AS len, contenido_texto FROM rag_document_chunk ORDER BY id').all();
for (const termino of terminos) {
  const ids = chunks
    .filter((c) => String(c.contenido_texto).toLowerCase().includes(termino))
    .map((c) => c.id);
  console.log(`  ${termino.padEnd(14)} -> [${ids.join(', ')}]`);
}

console.log('\nFTS5: bm25 crudo, longitud y conteo de coincidencias por término');
for (const query of ['ferroatlantica', 'sidor', 'bauxilum', '"camscanner 9-11-26"', '4500195572', 'bauxilum OR orinoco']) {
  const rows = db
    .prepare(
      `SELECT c.id, bm25(rag_chunk_fts) AS bm25, length(c.contenido_texto) AS len, snippet(rag_chunk_fts, 0, '[', ']', '...', 12) AS snip
       FROM rag_chunk_fts f JOIN rag_document_chunk c ON c.id = f.rowid
       WHERE rag_chunk_fts MATCH ? ORDER BY bm25 LIMIT 6`,
    )
    .all(query);
  console.log(`\n  consulta: ${query}`);
  for (const r of rows) console.log(`   id=${r.id} bm25=${r.bm25.toFixed(4)} len=${r.len} snip=${r.snip}`);
}

console.log('\nnormalización de metadatos (rag_metadata_clave/valor con mayúsculas/acentos):');
for (const row of db.prepare('SELECT clave, valor FROM rag_metadata_clave WHERE clave LIKE ? OR clave LIKE ? OR valor LIKE ? LIMIT 20').all('%N%', '%O%', '%O%')) {
  console.log(`  clave=${row.clave} valor=${row.valor}`);
}
console.log('  valores normalizados:', JSON.stringify(db.prepare('SELECT DISTINCT valor FROM rag_documento_valor_normalizado LIMIT 12').all()));

db.close();
