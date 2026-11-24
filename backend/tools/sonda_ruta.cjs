'use strict';
// sonda_ruta.cjs — compara la lógica REAL de /api/rag/buscar (server.js) con FTS5.
// No escribe en la base real.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const lexico = require('../services/busquedaLexica.js');

const db = new DatabaseSync(path.resolve(__dirname, '..', 'mamusa_guayana.db'), { readOnly: true });

console.log('=== esquema real de rag_document_chunk ===');
for (const c of db.prepare('PRAGMA table_info(rag_document_chunk)').all()) {
  console.log(`  ${c.name}  ${c.type}`);
}

console.log('\n=== integridad del JOIN a tomo (la ruta usa JOIN interior) ===');
console.log('  chunks totales =', db.prepare('SELECT COUNT(*) c FROM rag_document_chunk').get().c);
console.log(
  '  chunks con tomo_id NULL =',
  db.prepare('SELECT COUNT(*) c FROM rag_document_chunk WHERE tomo_id IS NULL').get().c
);
console.log(
  '  chunks que sobreviven el JOIN =',
  db.prepare('SELECT COUNT(*) c FROM rag_document_chunk rc JOIN tomo t ON rc.tomo_id = t.id').get().c
);
console.log(
  '  chunks que el JOIN descarta:',
  JSON.stringify(
    db.prepare(
      `SELECT rc.id, rc.tomo_id, rc.indice_chunk FROM rag_document_chunk rc
       LEFT JOIN tomo t ON rc.tomo_id = t.id WHERE t.id IS NULL`
    ).all()
  )
);

console.log('\n=== comparación ruta-JS vs FTS5 ===');

// --- réplica exacta de la ruta ---
function normalizarTexto(valor) {
  return String(valor || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}
function rutaBuscar(query) {
  const terminos = normalizarTexto(query)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2);
  const allChunks = db
    .prepare(
      `SELECT rc.*, t.titulo as tomo_titulo FROM rag_document_chunk rc JOIN tomo t ON rc.tomo_id = t.id`
    )
    .all();
  const scored = allChunks
    .map((c) => {
      const text = normalizarTexto(c.contenido_texto);
      let lexicoScore = 0;
      terminos.forEach((t) => {
        if (text.includes(t)) lexicoScore += 3;
      });
      return { id: c.id, lexico: lexicoScore };
    })
    .filter((c) => c.lexico > 0)
    .sort((a, b) => b.lexico - a.lexico)
    .slice(0, 5);
  return { terminos, ids: scored.map((s) => s.id) };
}

const consultas = [
  'espirometálica',
  'espirometalica',
  'espiro',
  'junta espirometalica 4 150 lb',
  'MM-11117001300',
  'MM-5925',
  'mm',
  '10080',
  'carbono',
  'carbones',
  'Pedidos Pendientes por Despachar 2018',
  'Bauxilum',
  'Orinoco Iron',
  'troquelada',
  'grafito',
  'año',
  'cláusulas',
];

for (const q of consultas) {
  const ruta = rutaBuscar(q);
  const { match } = lexico.construirMatch(q, { prefijo: true });
  let ftsIds = [];
  let err = '';
  try {
    if (match) {
      ftsIds = db
        .prepare(`SELECT rowid AS id FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ? ORDER BY bm25(rag_document_chunk_fts, 1.0, 0.15) LIMIT 5`)
        .all(match)
        .map((r) => r.id);
    }
  } catch (e) {
    err = e.message;
  }
  const marca = ruta.ids.length === 0 && ftsIds.length > 0 ? '  <<< RUTA VACÍA, FTS SÍ' : '';
  const marca2 = ruta.ids.length > 0 && ftsIds.length === 0 ? '  (fts vacío)' : '';
  console.log(
    `\n"${q}"\n  ruta: terminos=${JSON.stringify(ruta.terminos)} ids=${JSON.stringify(ruta.ids)}\n  fts : ${JSON.stringify(ftsIds)} MATCH=${match}${err ? ' ERROR=' + err : ''}${marca}${marca2}`
  );
}
db.close();
