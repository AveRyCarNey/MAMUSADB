const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

// Copia temporal: una base WAL no puede abrirse en modo readOnly sin el -wal.
const ORIG = path.join(__dirname, '..', 'mamusa_guayana.db');
const COPIA = path.join(os.tmpdir(), 'mamusa_sonda_ferrominera.db');
for (const sufijo of ['', '-wal', '-shm']) {
  const origen = `${ORIG}${sufijo}`;
  if (fs.existsSync(origen)) fs.copyFileSync(origen, `${COPIA}${sufijo}`);
}
const db = new DatabaseSync(COPIA);
db.exec('PRAGMA query_only = ON;');

// 1) Dónde vive exactamente "ferrominera"
const tomo = db.prepare(`SELECT id, codigo_tomo, titulo, ano, observaciones FROM tomo WHERE LOWER(observaciones) LIKE '%ferrominera%'`).all();
console.log('== tomo.observaciones con ferrominera ==');
for (const t of tomo) console.log(JSON.stringify(t));

console.log('\n== columnas reales de rag_document_chunk ==');
console.log(db.prepare('PRAGMA table_info(rag_document_chunk)').all().map((c) => `${c.name}:${c.type}`).join(', '));
console.log('\n== columnas reales de rag_document_chunk_fts ==');
console.log(db.prepare('PRAGMA table_info(rag_document_chunk_fts)').all().map((c) => `${c.name}:${c.type}`).join(', '));

console.log('\n== filas de rag_document_chunk que contienen ferro ==');
const chunks = db.prepare(`SELECT * FROM rag_document_chunk WHERE LOWER(contenido_texto) LIKE '%ferro%' OR LOWER(metadata_json) LIKE '%ferro%'`).all();
for (const c of chunks) {
  const texto = String(c.contenido_texto ?? '');
  const idx = texto.toLowerCase().indexOf('ferro');
  console.log(`chunk ${c.id} tipo=${c.chunk_tipo ?? '-'} doc=${c.documento_pedido_id ?? '-'}`);
  console.log('   fragmento:', JSON.stringify(texto.slice(Math.max(0, idx - 60), idx + 80)));
  console.log('   metadata:', String(c.metadata_json ?? '').slice(0, 300));
}

console.log('\n== fila FTS real (rowid, contenido_texto, metadata_json) ==');
try {
  const fts = db.prepare(`SELECT rowid, contenido_texto, metadata_json FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH '"ferro"*'`).all();
  for (const f of fts) {
    console.log(`rowid=${f.rowid} contenido=${JSON.stringify(String(f.contenido_texto).slice(0, 120))}`);
    console.log(`        metadata=${JSON.stringify(String(f.metadata_json).slice(0, 120))}`);
  }
} catch (e) { console.log('   error:', e.message); }

console.log('\n== fragmento exacto (bytes) alrededor de ferro en los chunks ==');
for (const c of db.prepare(`SELECT id, contenido_texto FROM rag_document_chunk WHERE LOWER(contenido_texto) LIKE '%ferro%'`).all()) {
  const t = String(c.contenido_texto);
  const i = t.toLowerCase().indexOf('ferro');
  const seg = t.slice(i, i + 14);
  console.log(`chunk ${c.id}: ${JSON.stringify(seg)}  codepoints=[${[...seg].map((ch) => ch.codePointAt(0).toString(16)).join(' ')}]`);
}

db.close();
for (const sufijo of ['', '-wal', '-shm']) {
  try { fs.rmSync(`${COPIA}${sufijo}`); } catch { /* noop */ }
}
