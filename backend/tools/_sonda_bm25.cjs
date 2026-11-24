'use strict';
// Sonda temporal: tokenización real, semántica de bm25 y casos problemáticos.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');

const DB = path.resolve(__dirname, '..', 'mamusa_guayana.db');
const db = new DatabaseSync(DB, { readOnly: true });

function tabla(db, nombre) {
  return db.prepare("SELECT name FROM sqlite_master WHERE name = ? LIMIT 1").get(nombre) ? nombre : null;
}

try {
  // --- 1. Vocabulario real (tokenización efectiva) ---------------------------
  let vocab = null;
  try {
    vocab = db.prepare(
      `SELECT term, doc, cnt FROM fts5vocab('rag_document_chunk_fts','row')`
    ).all();
  } catch (e) {
    console.log('fts5vocab() no disponible:', e.message);
  }
  if (vocab) {
    console.log('=== vocabulario: tokens que empiezan por espirom / espri ===');
    for (const v of vocab.filter((v) => /^espirom|^espir/i.test(v.term))) {
      console.log(`  ${v.term.padEnd(24)} docs=${v.doc} apariciones=${v.cnt}`);
    }
    console.log('=== tokens numéricos parecidos a códigos de pedido ===');
    for (const v of vocab.filter((v) => /5925|mm\d|^mm$|saba|^sica/.test(v.term))) {
      console.log(`  ${v.term.padEnd(24)} docs=${v.doc} apariciones=${v.cnt}`);
    }
    console.log('total tokens:', vocab.length);
  }

  // --- 2. bm25: qué significa el signo y cómo ordena -------------------------
  const consultas = [
    'espirometrica',
    'espirometria',
    'espirometric*',
    'espirometria*',
    'volumen',
    'guayana',
    '"mm 5925"',
    '5925',
    '"5925"*',
    'mm 5925',
    '"mm 5925"*',
  ];
  console.log('\n=== MATCH simples (sin prefijo, con prefijo) ===');
  for (const m of consultas) {
    try {
      const filas = db.prepare(
        `SELECT rowid, bm25(rag_document_chunk_fts, 1, 0.15) AS score,
                snippet(rag_document_chunk_fts, 0, '[', ']', '...', 12) AS snip
           FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?
          ORDER BY score LIMIT 4`
      ).all(m);
      console.log(`MATCH ${JSON.stringify(m)} -> ${filas.length} filas`, filas.map((f) => `${f.rowid}:${f.score.toFixed(2)}`).join(' '));
    } catch (e) {
      console.log(`MATCH ${JSON.stringify(m)} -> ERROR ${e.message}`);
    }
  }

  // --- 3. Los dos chunks que el escaneo JS encontraba y FTS no --------------
  console.log('\n=== chunks 24 y 25 ===');
  for (const id of [24, 25]) {
    const fila = db.prepare(
      'SELECT id, indice_chunk, contenido_texto, metadata_json FROM rag_document_chunk WHERE id = ?'
    ).get(id);
    if (!fila) { console.log(id, 'no existe'); continue; }
    const idx = db.prepare('SELECT rowid FROM rag_document_chunk_fts WHERE rowid = ?').get(id);
    console.log(`id=${id} indice=${fila.indice_chunk} indexado=${Boolean(idx)}`);
    console.log('  contenido:', String(fila.contenido_texto ?? '').slice(0, 260).replace(/\s+/g, ' '));
    console.log('  metadata :', String(fila.metadata_json ?? '').slice(0, 260));
  }

  // --- 4. Qué texto contiene realmente el término espirometr* ---------------
  console.log('\n=== LIKE espirom ===');
  for (const r of db.prepare(
    `SELECT id, substr(contenido_texto, max(1, instr(lower(contenido_texto),'espirom')-40), 120) AS trozo
       FROM rag_document_chunk WHERE lower(contenido_texto) LIKE '%espirom%' LIMIT 8`
  ).all()) {
    console.log(`  ${r.id}: ${String(r.trozo).replace(/\s+/g, ' ')}`);
  }

  console.log('\n=== versión sqlite ===', db.prepare('SELECT sqlite_version() v').get().v);
} finally {
  db.close();
}
