'use strict';
// Sonda decisiva (version dinamica): MATCH vs LIKE, prefijos, frases, rebuild.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const ORIGEN = path.join(__dirname, '..', 'backend', 'mamusa_guayana.db');
const COPIA = path.join(__dirname, '_q_match.db');
for (const f of [COPIA, COPIA + '-wal', COPIA + '-shm']) if (fs.existsSync(f)) fs.unlinkSync(f);
fs.copyFileSync(ORIGEN, COPIA);

const db = new DatabaseSync(COPIA);

db.exec(`CREATE VIRTUAL TABLE vcol USING fts5vocab('rag_document_chunk_fts','col')`);
db.exec(`CREATE VIRTUAL TABLE vinst USING fts5vocab('rag_document_chunk_fts','instance')`);
const colsOf = (t) => db.prepare(`SELECT * FROM ${t} LIMIT 0`).columns().map((c) => c.name);
const COLS = { vcol: colsOf('vcol'), vinst: colsOf('vinst') };
console.log('vcol :', COLS.vcol.join(', '));
console.log('vinst:', COLS.vinst.join(', '));

// Normaliza acceso: localiza columna de documento y de ocurrencias
function pick(cols, prefer) {
  for (const p of prefer) if (cols.includes(p)) return p;
  return cols[0];
}
const VC = {
  doc: pick(COLS.vcol, ['doc', 'documents']),
  cnt: pick(COLS.vcol, ['cnt', 'occurrences', 'phrase_count']),
};
const VI = {
  doc: pick(COLS.vinst, ['doc', 'documents']),
  cnt: pick(COLS.vinst, ['cnt', 'occurrences', 'phrase_count']),
};

const TERMINOS = ['espirometalica', 'junta', '2018', 'mm', '5925', '18587', 'cliente', '32', 'despachar', 'sidor', 'orinoco', 'comprobante', 'pedido', 'proppants', 'fibranova', 'venalum'];

console.log('\ntermino          LIKE_base  LIKE_meta  MATCH_fts  vocab_col  vocab_inst');
for (const t of TERMINOS) {
  const like = db.prepare(`SELECT COUNT(*) c FROM rag_document_chunk WHERE LOWER(contenido_texto) LIKE ?`).get(`%${t}%`).c;
  const likeMeta = db.prepare(`SELECT COUNT(*) c FROM rag_document_chunk WHERE LOWER(IFNULL(metadata_json,'')) LIKE ?`).get(`%${t}%`).c;
  const match = db.prepare(`SELECT COUNT(*) c FROM rag_document_chunk_fts WHERE contenido_texto MATCH ?`).get(t).c;
  const vc = db.prepare(`SELECT ${VC.doc} d, ${VC.cnt} n FROM vcol WHERE term=? AND col='contenido_texto'`).get(t);
  const vi = db.prepare(`SELECT ${VI.doc} d, ${VI.cnt} n FROM vinst WHERE term=?`).get(t);
  console.log(
    t.padEnd(15),
    String(like).padStart(10),
    String(likeMeta).padStart(10),
    String(match).padStart(10),
    `   ${vc ? vc.d + '/' + vc.n : '-'}`.padEnd(12),
    `  ${vi ? vi.d + '/' + vi.cnt : '-'}`
  );
}

console.log('\n=== PREFIJO token* (sin comillas) ===');
for (const p of ['espirometalic*', 'espiromet*', 'client*', 'comprob*', 'despacha*', 'mm*', 'venalu*']) {
  const rows = db.prepare(`SELECT rowid FROM rag_document_chunk_fts WHERE contenido_texto MATCH ?`).all(p);
  console.log(p.padEnd(16), '->', String(rows.length).padStart(3), 'filas  ', rows.map((r) => r.rowid).join(','));
}

console.log('\n=== FRASE + PREFIJO y combinaciones AND ===');
for (const m of [
  '"mm 5925"*',
  '"18587 2018"*',
  '"cliente 2018"*',
  '"mm"* AND "5925"*',
  'mm* AND 5925*',
  'mm* 5925*',
  '"comprobante pedido"*',
  'comprobante* AND pedido* AND 2018*',
  '"8693 6434"',
  '8693*',
]) {
  try {
    const rows = db
      .prepare(`SELECT rowid, bm25(rag_document_chunk_fts, 1.0, 0.15) crude FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ? ORDER BY crude`)
      .all(m);
    console.log(m.padEnd(34), '->', String(rows.length).padStart(3), 'filas  ', rows.map((r) => `${r.rowid}(${r.crude.toFixed(2)})`).join(' '));
  } catch (e) {
    console.log(m.padEnd(34), '-> ERROR:', e.message);
  }
}

console.log('\n=== REBUILD en copia ===');
try {
  const antes = db.prepare(`SELECT COUNT(*) c, SUM(${VI.cnt}) o FROM vinst`).get();
  db.prepare(`INSERT INTO rag_document_chunk_fts(rag_document_chunk_fts) VALUES('rebuild')`).run();
  const despues = db.prepare(`SELECT COUNT(*) c, SUM(${VI.cnt}) o FROM vinst`).get();
  console.log('vocab antes :', JSON.stringify(antes));
  console.log('vocab despues:', JSON.stringify(despues));
  for (const t of ['espirometalica', '2018', 'cliente', 'mm']) {
    const match = db.prepare(`SELECT COUNT(*) c FROM rag_document_chunk_fts WHERE contenido_texto MATCH ?`).get(t).c;
    const vi = db.prepare(`SELECT ${VI.doc} d, ${VI.cnt} n FROM vinst WHERE term=?`).get(t);
    console.log(`  rebuild ${t.padEnd(15)} MATCH=${match} vocab=${vi ? vi.d + '/' + vi.n : '-'}`);
  }
} catch (e) {
  console.log('rebuild ERROR:', e.message);
}

db.close();
