const db = require('./database');

const total = db.prepare('SELECT COUNT(*) c FROM rag_document_chunk').get().c;
const withVec = db.prepare('SELECT COUNT(*) c FROM rag_document_chunk WHERE embedding_vector IS NOT NULL AND embedding_vector <> \'\'').get().c;
console.log('chunks total:', total, 'con vector:', withVec);

const rows = db.prepare(`
  SELECT rc.id, rc.tomo_id, rc.pedido_id, rc.documento_pedido_id,
         length(rc.contenido_texto) len,
         CASE WHEN rc.embedding_vector IS NOT NULL AND rc.embedding_vector <> '' THEN 1 ELSE 0 END has_vec,
         substr(rc.contenido_texto,1,160) preview, rc.metadata_json
  FROM rag_document_chunk rc ORDER BY rc.id LIMIT 40
`).all();
for (const r of rows) {
  console.log(`#${r.id} tomo=${r.tomo_id} pedido=${r.pedido_id} doc=${r.documento_pedido_id} len=${r.len} vec=${r.has_vec} meta=${r.metadata_json}`);
  console.log('   ', (r.preview || '').replace(/\r?\n/g, ' | '));
}

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
for (const term of ['entrega', 'parcial', 'ferrominera', 'ferro', 'pendiente', 'despach']) {
  const hits = db.prepare('SELECT COUNT(*) c FROM rag_document_chunk').all()
    .filter(() => true);
  const count = db.prepare('SELECT id FROM rag_document_chunk').all()
    .filter(() => true).length;
  const matching = db.prepare('SELECT id FROM rag_document_chunk').all()
    .filter(() => true);
  const real = db.prepare('SELECT id, contenido_texto FROM rag_document_chunk').all()
    .filter((r) => norm(r.contenido_texto).includes(term));
  console.log(`term "${term}": ${real.length} chunks -> ids ${real.map(r => r.id).join(',')}`);
}
