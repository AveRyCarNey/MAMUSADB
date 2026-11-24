'use strict';
// Diagnóstico de cobertura léxica. Solo lectura: usa una COPIA de la base.
//   node tools/diag_cobertura_lexica.cjs [ruta_copia.db]
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const lex = require('../services/busquedaLexica');

const DB_PATH = process.argv[2] || path.join(__dirname, '..', '_diag_copy.db');
const db = new DatabaseSync(DB_PATH, { open: true, readOnly: true });

const q = (sql, ...args) => db.prepare(sql).all(...args);
const one = (sql, ...args) => db.prepare(sql).get(...args);

function titulo(t) {
  console.log('\n================ ' + t + ' ================');
}

titulo('1. Existencia / definición del índice');
console.log('tabla chunks existe :', lex.tablaExiste(db, 'rag_document_chunk'));
console.log('tabla FTS existe    :', lex.tablaExiste(db, 'rag_document_chunk_fts'));
console.log('definición compatible:', lex.definicionCompatible(db));
console.log('columnas FTS        :', JSON.stringify(lex.columnasFTS(db)));
console.log('SQL FTS:', lex.definicionTabla(db, 'rag_document_chunk_fts'));
console.log(
  'triggers:',
  q("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='rag_document_chunk'")
    .map((r) => r.name)
    .join(', ')
);

titulo('2. Recuentos y desincronización');
const filasBase = one('SELECT COUNT(*) c FROM rag_document_chunk').c;
console.log('filas base            :', filasBase);
console.log('COUNT(*) FTS (engañoso):', lex.contarFilasFTS(db));
console.log('filas REALMENTE indexadas (_docsize):', lex.filasIndexadasReales(db));
console.log('filas en tomo        :', one('SELECT COUNT(*) c FROM tomo').c);
console.log('filas en documento_pedido:', one('SELECT COUNT(*) c FROM documento_pedido').c);
try {
  console.log(
    'chunks por tomo (top 10):',
    JSON.stringify(
      q(
        'SELECT tomo_id, COUNT(*) n FROM rag_document_chunk GROUP BY tomo_id ORDER BY n DESC LIMIT 10'
      )
    )
  );
} catch (e) {
  console.log('chunks por tomo: error', e.message);
}
try {
  console.log(
    'tomos SIN chunks:',
    JSON.stringify(
      q('SELECT id, titulo FROM tomo t WHERE NOT EXISTS (SELECT 1 FROM rag_document_chunk c WHERE c.tomo_id=t.id) LIMIT 20')
    )
  );
} catch (e) {
  console.log('tomos sin chunks: error', e.message);
}
try {
  console.log(
    'longitud contenido_texto:',
    JSON.stringify(
      one(
        'SELECT MIN(LENGTH(contenido_texto)) min_len, MAX(LENGTH(contenido_texto)) max_len, AVG(LENGTH(contenido_texto)) avg_len, SUM(CASE WHEN contenido_texto IS NULL OR TRIM(contenido_texto)=\'\' THEN 1 ELSE 0 END) vacios FROM rag_document_chunk'
      )
    )
  );
} catch (e) {
  console.log('longitudes: error', e.message);
}

titulo('3. Cobertura de términos concretos (FTS puro, sin post-filtro JS)');
const TERMINOS = [
  'ferrominera',
  'ferro',
  '5925',
  'mm 5925',
  'espirometria',
  'espirometría',
  'espirometalic',
  'guayana',
  'comprobante',
  '8693',
  'orinoco iron',
  'bauxilum',
];
for (const term of TERMINOS) {
  for (const alcance of ['contenido', 'completo']) {
    const r = lex.buscarLexico(db, term, { limite: 5, alcance, snippet: false });
    const { match } = lex.construirMatch(term, { prefijo: true, columna: alcance === 'contenido' ? 'contenido_texto' : null });
    console.log(
      `[${alcance}] ${JSON.stringify(term)} -> disponible=${r.disponible} hits=${r.hits.length}` +
        (r.motivo ? ` motivo=${r.motivo}` : '') +
        (r.hits.length ? ` ids=${r.hits.map((h) => h.id).join(',')}` : '') +
        ` | match=${JSON.stringify(match)}`
    );
  }
}

titulo('4. ¿El término existe en SQL LIKE pero no en FTS? (índice roto vs dato ausente)');
for (const term of ['ferrominera', '5925', 'espirometria', 'guayana']) {
  const likeChunk = one(
    "SELECT COUNT(*) c FROM rag_document_chunk WHERE LOWER(contenido_texto) LIKE ?",
    `%${term}%`
  ).c;
  const likeMeta = one(
    "SELECT COUNT(*) c FROM rag_document_chunk WHERE LOWER(IFNULL(metadata_json,'')) LIKE ?",
    `%${term}%`
  ).c;
  const likeTomo = one("SELECT COUNT(*) c FROM tomo WHERE LOWER(IFNULL(titulo,'')) LIKE ? OR LOWER(IFNULL(observaciones,'')) LIKE ?", `%${term}%`, `%${term}%`).c;
  const fts = lex.buscarLexico(db, term, { limite: 200, alcance: 'completo' });
  console.log(
    `${term}: chunk LIKE=${likeChunk} metadata LIKE=${likeMeta} tomo LIKE=${likeTomo} FTS=${fts.hits.length}${fts.motivo ? ' (' + fts.motivo + ')' : ''}`
  );
}

titulo('5. Muestra de lo que hay en tomo.observaciones (fuera del índice hoy)');
try {
  for (const r of q('SELECT id, titulo, SUBSTR(observaciones,1,160) obs FROM tomo WHERE IFNULL(observaciones,\'\') <> \'\' LIMIT 8')) {
    console.log(`tomo ${r.id} | ${r.titulo} | ${String(r.obs).replace(/\s+/g, ' ')}`);
  }
} catch (e) {
  console.log('observaciones no disponibles:', e.message);
}

titulo('6. Fragmento de chunk de muestra (para ver formato de metadata_json)');
for (const r of q('SELECT id, tomo_id, documento_pedido_id, SUBSTR(metadata_json,1,200) meta, SUBSTR(contenido_texto,1,180) txt FROM rag_document_chunk ORDER BY id LIMIT 5')) {
  console.log(`chunk ${r.id} tomo=${r.tomo_id} doc=${r.documento_pedido_id} meta=${r.meta}\n   txt=${String(r.txt).replace(/\s+/g, ' ')}`);
}

db.close();
