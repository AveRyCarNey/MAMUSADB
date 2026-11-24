'use strict';
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(path.join(__dirname, '..', 'mamusa_guayana.db'), { readOnly: true });
const q = (s, ...a) => db.prepare(s).all(...a);
const out = {};

out.tablas = q("SELECT name, (SELECT COUNT(*) FROM sqlite_master t2 WHERE t2.tbl_name = t1.name) refs FROM sqlite_master t1 WHERE type='table' ORDER BY name").map(t => t.name);
out.recuentos = {};
for (const t of ['tomo', 'rag_document_chunk', 'documento_pedido', 'pedido', 'cliente']) {
  out.recuentos[t] = q(`SELECT COUNT(*) n FROM ${t}`)[0].n;
}
out.columnasChunk = q('PRAGMA table_info(rag_document_chunk)').map(c => `${c.name}:${c.type}`);
out.columnasTomo = q('PRAGMA table_info(tomo)').map(c => `${c.name}:${c.type}`);

out.muestraChunks = q(`SELECT c.id, c.indice_chunk, c.pedido_id, c.documento_pedido_id, c.tomo_id,
   length(c.contenido_texto) len, substr(replace(c.contenido_texto,char(10),' '),1,90) trozo,
   substr(c.metadata_json,1,80) meta, length(c.embedding_vector) emb
  FROM rag_document_chunk c ORDER BY c.id LIMIT 12`);

out.unionesFallan = {
  chunkSinTomo: q('SELECT COUNT(*) n FROM rag_document_chunk c LEFT JOIN tomo t ON c.tomo_id=t.id WHERE t.id IS NULL')[0].n,
  chunkConDocumentoPedido: q('SELECT COUNT(*) n FROM rag_document_chunk c JOIN documento_pedido dp ON c.documento_pedido_id=dp.id')[0].n,
  documentoPedidoNull: q('SELECT COUNT(*) n FROM rag_document_chunk WHERE documento_pedido_id IS NULL')[0].n,
};

out.fasesPago = q(`SELECT id, substr(replace(contenido_texto,char(10),' '),1,110) trozo FROM rag_document_chunk
  WHERE lower(contenido_texto) LIKE '%fase% pago%' OR lower(contenido_texto) LIKE '%fase% anticipo%' ORDER BY id LIMIT 8`);

out.conteFts = q("SELECT name, sql FROM sqlite_master WHERE sql LIKE '%fts5(%'").map(r => ({ name: r.name, sql: String(r.sql).slice(0, 400) }));
db.close();
console.log(JSON.stringify(out, null, 2));
