'use strict';
// Sonda temporal: por qué chunks 24/25 no responden a "MM-5925" en FTS5.
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

const REAL = path.resolve(__dirname, '..', 'mamusa_guayana.db');
const copia = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sonda-')), 'copia.db');
fs.copyFileSync(REAL, copia);

const db = new DatabaseSync(copia);

function linea(label, valor) {
  console.log(`\n=== ${label} ===\n${typeof valor === 'string' ? valor : JSON.stringify(valor, null, 2)}`);
}

function mostrarCodigos(texto) {
  // Muestra, carácter a carácter, lo que rodea a "5925"
  const idx = texto.indexOf('5925');
  if (idx < 0) return '(sin 5925)';
  const trozo = texto.slice(Math.max(0, idx - 12), idx + 12);
  return trozo
    .split('')
    .map((c) => `${c === ' ' ? '·' : c}[U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}]`)
    .join(' ');
}

// 1) Estado del índice antes de tocar nada
linea('integrity-check (índice heredado)', db.prepare(`INSERT INTO rag_document_chunk_fts(rag_document_chunk_fts) VALUES('integrity-check')`).run() ? 'ok' : 'falla');
linea('filas fts vs base', [db.prepare('SELECT COUNT(*) c FROM rag_document_chunk_fts').get().c, db.prepare('SELECT COUNT(*) c FROM rag_document_chunk').get().c]);

// 2) Qué dice el índice para los chunks problema
for (const id of [21, 23, 24, 25, 26]) {
  const fila = db.prepare('SELECT id, contenido_texto, metadata_json FROM rag_document_chunk WHERE id = ?').get(id);
  const enIndice = db.prepare('SELECT rowid, * FROM rag_document_chunk_fts WHERE rowid = ?').get(id);
  linea(`chunk ${id} :: texto around 5925`, mostrarCodigos(fila.contenido_texto));
  console.log('metadata around 5925:', mostrarCodigos(fila.metadata_json || ''));
  console.log('en índice:', enIndice ? (enIndice.contenido_texto || '').slice(0, 60) : 'AUSENTE');
}

// 3) Cómo tokeniza realmente: MATCH por token suelto
const pruebas = [
  ['"mm"', '"mm"'],
  ['"5925"', '"5925"'],
  ['"mm 5925" (frase)', '"mm 5925"'],
  ['"mm 5925"* (frase+prefijo)', '"mm 5925"*'],
  ['"mm" AND "5925"', '"mm" AND "5925"'],
  ['"1" (token suelto)', '"1"'],
  ['"servivio"', '"servivio"'],
  ['"espirometrica"', '"espirometrica"'],
  ['"espirometric*" (prefijo)', '"espirometric"*'],
  ['"espirometalica"', '"espirometalica"'],
  ['"espirometria"', '"espirometria"'],
  ['"volumen"', '"volumen"'],
  ['"guayana"', '"guayana"'],
];
for (const [nombre, match] of pruebas) {
  try {
    const r = db.prepare(`SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ? ORDER BY rowid LIMIT 50`).all(match);
    console.log(`${String(r.length).padStart(3)} fila(s)  ${nombre.padEnd(28)} ${r.length ? `ids=${r.map((x) => x.rowid).join(',')}` : ''}`);
  } catch (e) {
    console.log(`ERR ${nombre}: ${e.message}`);
  }
}

// 4) ¿Qué tokens reales tiene el chunk 24? Prueba posicional con cadenas crecientes
const progressive = ['mm', 'mm 5925', 'mm 5925 1', 'mm 5925 1 9', '4 24'];
for (const q of progressive) {
  const r = db.prepare(`SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ? AND rowid IN (21,23,24,25,26) ORDER BY rowid`).all(q);
  console.log(`progresiva ${JSON.stringify(q).padEnd(16)} -> ids=${r.map((x) => x.rowid).join(',')} (total ${db.prepare(`SELECT COUNT(*) c FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ?`).get(q).c})`);
}

// 5) Reconstruir y volver a medir
db.exec(`INSERT INTO rag_document_chunk_fts(rag_document_chunk_fts) VALUES('rebuild')`);
linea('después de rebuild: filas', db.prepare('SELECT COUNT(*) c FROM rag_document_chunk_fts').get().c);
for (const [nombre, match] of pruebas) {
  const r = db.prepare(`SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ? ORDER BY rowid LIMIT 50`).all(match);
  console.log(`${String(r.length).padStart(3)} fila(s)  ${nombre.padEnd(28)} ${r.length ? `ids=${r.map((x) => x.rowid).join(',')}` : ''}`);
}

// 6) Presencia real del texto (sin FTS) para comparar
linea('presencia real (LIKE normalizado)', db.prepare(`
  SELECT id,
         contenido_texto LIKE '%5925%' AS texto_5925,
         metadata_json LIKE '%5925%'   AS meta_5925,
         contenido_texto LIKE '%spirom%' AS texto_spirom,
         metadata_json LIKE '%spirom%'   AS meta_spirom
    FROM rag_document_chunk
   WHERE contenido_texto LIKE '%5925%' OR metadata_json LIKE '%5925%' OR contenido_texto LIKE '%spirom%'
   ORDER BY id
`).all());

// 7) Vocabulario real vía muestra de snippets (fts5vocab no está disponible)
linea('presencia real espirom', db.prepare(`SELECT id, substr(contenido_texto, instr(contenido_texto,'spirom')-15, 45) AS trozo FROM rag_document_chunk WHERE contenido_texto LIKE '%spirom%' ORDER BY id LIMIT 10`).all());

db.close();
fs.rmSync(path.dirname(copia), { recursive: true, force: true });
