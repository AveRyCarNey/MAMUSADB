'use strict';
// Herramienta de diagnóstico (solo lectura): decodifica la sombra <fts>_docsize
// para saber cuántos términos hay realmente indexados por fila.
const { DatabaseSync } = require('node:sqlite');

const dbPath = process.argv[2] || 'mamusa_guayana.db';
const db = new DatabaseSync(dbPath, { readOnly: true });

function decodeVarint(buf, offset) {
  let value = 0;
  let shift = 0;
  let i = offset;
  while (i < buf.length) {
    const b = buf[i++];
    value += (b & 0x7f) * 2 ** shift;
    shift += 7;
    if ((b & 0x80) === 0) break;
  }
  return [value, i];
}

const rows = db.prepare('SELECT id, sz FROM rag_document_chunk_fts_docsize ORDER BY id').all();
for (const r of rows) {
  const buf = Buffer.from(r.sz);
  const sizes = [];
  let off = 0;
  while (off < buf.length) {
    const [v, next] = decodeVarint(buf, off);
    sizes.push(v);
    off = next;
  }
  console.log(`id=${r.id} cols=${JSON.stringify(sizes)}`);
}
db.close();
