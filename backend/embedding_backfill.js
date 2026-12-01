/**
 * Genera y guarda embeddings para los fragmentos RAG que aún no los tienen.
 *
 * Uso:
 *   node embedding_backfill.js              # procesa hasta 100 fragmentos
 *   node embedding_backfill.js --limit 500
 *   node embedding_backfill.js --dry        # solo cuenta pendientes
 *
 * Requiere GEMINI_API_KEY en backend/.env o en el entorno.
 * Es seguro re-ejecutarlo: omite los fragmentos que ya tienen vector.
 */
require('dotenv').config();
const db = require('./database');
const { generarEmbedding, EMBED_MODEL } = require('./services/embeddingService');

const ARGS = process.argv.slice(2);
const DRY = ARGS.includes('--dry');
const limiteArg = ARGS.indexOf('--limit');
const LIMITE = limiteArg >= 0 ? Number(ARGS[limiteArg + 1]) || 100 : 100;
const PAUSA_MS = 250;

const pendientes = db
  .prepare(
    `SELECT id, contenido_texto FROM rag_document_chunk
     WHERE embedding_vector IS NULL OR embedding_vector = ''
     ORDER BY id ASC LIMIT ?`
  )
  .all(LIMITE);

const total = db
  .prepare(
    `SELECT COUNT(*) AS c FROM rag_document_chunk
     WHERE embedding_vector IS NULL OR embedding_vector = ''`
  )
  .get().c;

console.log(`Modelo: ${EMBED_MODEL}`);
console.log(`Fragmentos sin vector: ${total}. Se procesarán: ${DRY ? 0 : pendientes.length}.`);

if (DRY) process.exit(0);

if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) {
  console.error('Falta GEMINI_API_KEY. Configúrala en backend/.env y vuelve a ejecutar.');
  process.exit(1);
}

const update = db.prepare('UPDATE rag_document_chunk SET embedding_vector = ? WHERE id = ?');

(async () => {
  let ok = 0;
  let fallidos = 0;

  for (const chunk of pendientes) {
    try {
      const vector = await generarEmbedding(chunk.contenido_texto, 'RETRIEVAL_DOCUMENT');
      if (!vector) {
        fallidos++;
        continue;
      }
      update.run(JSON.stringify(vector), chunk.id);
      ok++;
      if (ok % 10 === 0) console.log(`  ${ok}/${pendientes.length} vectorizados...`);
    } catch (err) {
      fallidos++;
      console.error(`  chunk ${chunk.id}: ${err.message}`);
      if (err.message.includes('429') || err.message.includes('RESOURCE_EXHAUSTED')) {
        console.error('Cupo agotado. Vuelve a ejecutar más tarde: los ya vectorizados se omiten.');
        break;
      }
    }
    await new Promise((r) => setTimeout(r, PAUSA_MS));
  }

  console.log(`\nVectorizados: ${ok}. Fallidos: ${fallidos}. Pendientes restantes: ${total - ok}.`);
})();
