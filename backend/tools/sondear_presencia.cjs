/**
 * sondear_presencia.cjs
 * -----------------------------------------------------------------------------
 * Solo lectura sobre mamusa_guayana.db.
 * Busca en TODAS las tablas y columnas de texto si realmente aparecen
 * "ferrominera", "5925", "espirometr" y otros términos, para separar dos
 * hipótesis distintas:
 *   (a) el término no está en rag_document_chunk (no hay nada que recuperar)
 *   (b) el término está pero el índice FTS5 no lo recupera
 */
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const BASE_REAL = path.join(__dirname, '..', 'mamusa_guayana.db');
const COPIA = path.join(__dirname, '_copia_presencia.db');
for (const s of ['', '-wal', '-shm']) {
  if (fs.existsSync(BASE_REAL + s)) fs.copyFileSync(BASE_REAL + s, COPIA + s);
}
const db = new DatabaseSync(COPIA, { open: true, readOnly: false });

const TERMINOS = ['ferrominera', 'ferro', 'minera', '5925', 'espirometr', 'carbonorca', 'bauxilum', 'guayana'];

const tablas = db
  .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_fts%' ORDER BY name`)
  .all()
  .map((r) => r.name);

console.log('=== tablas ===');
console.log('  ' + tablas.join(', '));

for (const termino of TERMINOS) {
  console.log(`\n=== término "${termino}" en tablas de contenido ===`);
  let total = 0;
  for (const t of tablas) {
    const cols = db.prepare(`PRAGMA table_info("${t}")`).all().filter((c) => /TEXT|CLOB/i.test(String(c.type || '')));
    for (const col of cols) {
      const nombre = String(col.name);
      try {
        const n = db.prepare(`SELECT COUNT(*) c FROM "${t}" WHERE LOWER("${nombre}") LIKE ?`).get(`%${termino}%`).c;
        if (n > 0) {
          total += n;
          console.log(`  ${t}.${nombre} -> ${n} filas`);
        }
      } catch (e) {
        console.log(`  ${t}.${nombre} -> error: ${e.message}`);
      }
    }
  }
  if (total === 0) console.log('  NO APARECE EN NINGUNA TABLA (texto plano)');

  // Y en FTS, para contrastar
  try {
    const fts = db
      .prepare(`SELECT rowid FROM rag_document_chunk_fts WHERE rag_document_chunk_fts MATCH ? LIMIT 5`)
      .all(`"${termino}"*`);
    console.log(`  FTS5 MATCH "${termino}"* -> ${fts.length ? fts.map((f) => f.rowid).join(',') : '0 filas'}`);
  } catch (e) {
    console.log(`  FTS5 -> error: ${e.message}`);
  }
}

console.log('\n=== texto exacto donde aparece 5925 / ferro (mostrando separadores) ===');
for (const patron of ['%erromin%', '%5925%']) {
  const filas = db
    .prepare(`SELECT id, substr(contenido_texto, max(1, instr(lower(contenido_texto), ?) - 60), 140) AS ctx FROM rag_document_chunk WHERE lower(contenido_texto) LIKE ? LIMIT 3`)
    .all(patron.replace(/%/g, ''), patron);
  for (const f of filas) console.log(`  chunk ${f.id}: ${JSON.stringify(f.ctx)}`);
  if (!filas.length) console.log(`  sin coincidencias para ${patron}`);
}

db.close();
for (const s of ['', '-wal', '-shm']) if (fs.existsSync(COPIA + s)) fs.unlinkSync(COPIA + s);
console.log('\n(copia eliminada, base real intacta)');
