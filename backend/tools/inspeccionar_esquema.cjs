const { DatabaseSync } = require('node:sqlite');

const ORIGEN = process.argv[2] || 'mamusa_guayana.db';
const db = new DatabaseSync(ORIGEN, { open: true });

const tablas = db.prepare("SELECT name, type FROM sqlite_master WHERE type IN ('table','view') ORDER BY name").all();
console.log('=== OBJETOS ===');
console.log(tablas.map((t) => `${t.type}: ${t.name}`).join('\n'));

for (const nombre of ['tomo', 'pedido', 'documento_pedido']) {
  console.log(`\n=== ${nombre} ===`);
  const columnas = db.prepare(`PRAGMA table_info(${nombre})`).all();
  console.log(columnas.map((c) => `${c.name}:${c.type}${c.pk ? ' PK' : ''}`).join(', '));
}

console.log('\n=== rag_document_chunk_fts ===');
console.log(JSON.stringify(db.prepare('PRAGMA rag_document_chunk_ftsInfo').all()));

console.log('\n=== rag_vocabulario ===');
console.log(db.prepare('PRAGMA table_info(rag_vocabulario)').all().map((c) => `${c.name}:${c.type}`).join(', '));
console.log('total vocabulario:', db.prepare('SELECT COUNT(*) AS n FROM rag_vocabulario').get().n);

console.log('\n=== conteo de chunks y su metadata ===');
console.log(db.prepare('SELECT COUNT(*) AS n FROM rag_document_chunk').get().n);

console.log('\n=== tomo: filas con observaciones ===');
console.log(db.prepare('SELECT COUNT(*) AS n FROM tomo').get().n);

console.log('\n=== documentos de tomo (tomo_documento?) ===');
try {
  console.log(db.prepare('PRAGMA table_info(tomo_documento)').all().map((c) => `${c.name}:${c.type}`).join(', '));
} catch (e) {
  console.log('no existe tomo_documento:', e.message);
}

db.close();
